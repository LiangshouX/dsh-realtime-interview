import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { resolveWithin, createKeyedLock, writeJsonAtomic } from '../fsx.js'
import { resolveSecret } from './credentials.js'
import { endpointFor, joinEndpoint, resolveHttpAsr } from './http-asr.js'
import { ASR_PROVIDERS, TTS_PROVIDERS, normalizeProviderId } from './presets.js'
import { redactSecrets } from './redact.js'
import { resolveTts } from './tts.js'
import { endpointFor as minimaxEndpoint } from './tts/minimax.js'
import { VoiceWebSocket } from './ws-client.js'

const PROBE_TTL = 60_000
const PROBE_TIMEOUT = 6_000
const MAX_ENTRIES = 200
const probeCache = new Map()
const withVoicesLock = createKeyedLock()
const PROBE_HINT = '核对端点、音频模型权限和凭据；也可以先使用宿主或浏览器语音。'
const VOICES_HINT = '检查本机工作区 voices 目录的读写权限和自定义音色配置。'

async function probeSettings(service, options) {
  let config
  try { config = await service?.voiceConfig?.() } catch { /* 沿用已加载的配置 */ }
  config ??= service?.config ?? {}
  const { kind } = options
  const table = kind === 'tts' ? TTS_PROVIDERS : ASR_PROVIDERS
  const configured = normalizeProviderId(kind, config[`${kind}Provider`])
  const provider = normalizeProviderId(kind, options.provider ?? config[`${kind}Provider`])
  if (provider === 'auto' && !options.baseUrl && !options.model && !options.apiKeyEnv) {
    const scoped = { ctx: service?.ctx, config }
    return kind === 'tts' ? resolveTts(scoped) : resolveHttpAsr(scoped, config)
  }
  const id = provider === 'auto' ? 'openai' : provider
  const preset = table[id]
  if (!preset?.protocol || !(preset.baseUrl || options.baseUrl || config[`${kind}BaseUrl`])) return {}
  const sameProvider = provider === configured
  const baseUrl = options.baseUrl ?? ((!preset.locked && sameProvider && config[`${kind}BaseUrl`]) || preset.baseUrl)
  const model = options.model ?? ((sameProvider && config[`${kind}Model`]) || preset.model)
  const { value: apiKey } = preset.keyless ? { value: '' } : await resolveSecret(service?.ctx, {
    literal: !options.apiKeyEnv && sameProvider ? config[`${kind}ApiKey`] : undefined,
    envName: options.apiKeyEnv || (sameProvider && config[`${kind}ApiKeyEnv`]) || preset.apiKeyEnv,
  })
  return {
    baseUrl, model, apiKey, provider: id, protocol: preset.protocol, keyless: preset.keyless,
    groupId: config[`${kind}GroupId`],
  }
}

/** Best-effort, non-billable probe. A successful route check leaves model support unverified. */
export async function probeVoiceEndpoint(service, options = {}) {
  const { kind, signal } = options
  if (kind !== 'tts' && kind !== 'asr') return probeFailure('请选择 ASR 或 TTS 端点。')
  const timeout = AbortSignal.timeout(PROBE_TIMEOUT)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  let settings
  try {
    combined.throwIfAborted()
    settings = await withAbort(probeSettings(service, options), combined)
    if (!settings.baseUrl) return probeFailure('没有可探测的服务端音频端点。')
    const url = new URL(settings.baseUrl)
    if (url.username || url.password || url.hash || url.search || !['https:', 'http:', 'wss:', 'ws:'].includes(url.protocol)) {
      return probeFailure('端点 URL 无效，请使用无凭据、查询串或片段的 HTTP(S) 或 WebSocket URL。')
    }

    // An opaque key invalidates the cache when credentials rotate without retaining them in it.
    const key = createHash('sha256').update(JSON.stringify([
      kind, settings.provider, url.href, settings.model, settings.groupId, settings.apiKey,
    ])).digest('hex')
    const hit = probeCache.get(key)
    const cached = hit?.expires > Date.now()
    let promise = hit?.promise
    if (!cached) {
      // The per-caller signal cancels its wait. The shared probe always has its own deadline.
      promise = runProbe(kind, settings, url, timeout).catch(error => (
        probeFailure(timeout.aborted ? '语音端点预探测超时（6 秒）。'
          : redactSecrets(error.message, [settings.apiKey, settings.groupId]).slice(0, 300))
      ))
      if (probeCache.size >= MAX_ENTRIES) probeCache.delete(probeCache.keys().next().value)
      probeCache.set(key, { expires: Date.now() + PROBE_TTL, promise })
    }
    const result = await withAbort(promise, combined)
    return { ...result, models: [...result.models], cached: Boolean(cached) }
  } catch (error) {
    return probeFailure(signal?.aborted ? '语音端点预探测已取消。' : timeout.aborted
      ? '语音端点预探测超时（6 秒）。'
      : redactSecrets(error.message, [settings?.apiKey, settings?.groupId]).slice(0, 300))
  }
}

function withAbort(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
    if (signal.aborted) abort()
  })
}

function probeFailure(reason, details = {}) {
  return { ok: false, reachable: false, modelAvailable: null, models: [], reason, hint: PROBE_HINT, ...details }
}

async function runProbe(kind, settings, url, signal) {
  const { apiKey, model, protocol, provider, groupId } = settings
  const headers = apiKey ? { authorization: `Bearer ${apiKey}` } : {}
  const qwenPlan = (kind === 'tts' ? TTS_PROVIDERS : ASR_PROVIDERS)[kind === 'tts' ? 'dashscope-token-plan' : 'qwen-token-plan']
  const isQwenPlan = provider === qwenPlan.id || url.hostname === new URL(qwenPlan.baseUrl).hostname

  if (isQwenPlan) {
    const hint = kind === 'tts' ? '使用千问 Token Plan 的 tts_v2 WebSocket 与预设 TTS 模型。'
      : '使用千问 Token Plan 的 DashScope 原生 multimodal-generation 与预设 ASR 模型。'
    if (protocol === 'openai' || /\/compatible-mode(?:\/|$)/.test(url.pathname)) {
      return probeFailure('千问 Token Plan 的 HTTP compatible-mode 未开放音频路径。', { hint })
    }
    if (model && model !== qwenPlan.model) {
      return probeFailure('目标模型不在千问 Token Plan 的音频预设内。', { models: [qwenPlan.model], modelAvailable: false, hint })
    }
  }

  const preset = (kind === 'tts' ? TTS_PROVIDERS : ASR_PROVIDERS)[provider]
  if (!apiKey && !preset?.keyless) return probeFailure('没有拿到端点凭据。')

  if (protocol === 'openai') {
    const response = await fetch(joinEndpoint(url.href, '/models'), { headers, signal, redirect: 'error' })
    if (!response.ok) {
      const raw = await response.text()
      return probeFailure(`/models 返回 HTTP ${response.status}：${redactSecrets(raw, [apiKey]).slice(0, 250)}`,
        { reachable: true, status: response.status })
    }
    const parsed = await response.json()
    if (!Array.isArray(parsed.data)) return probeFailure('/models 没有返回模型列表。', { reachable: true })
    const models = [...new Set(parsed.data.map(item => item?.id).filter(id => identifier(id) && (!apiKey || !id.includes(apiKey))))].slice(0, 200)
    if (model && !parsed.data.some(item => item?.id === model)) {
      return probeFailure('目标模型未出现在 /models 列表中。', { models, reachable: true, modelAvailable: false })
    }
    return { ok: true, reachable: true, modelAvailable: model ? true : null, models }
  }

  if (protocol === 'dashscope') {
    await probeWebSocket(url, headers, signal)
    return { ok: true, reachable: true, modelAvailable: null, models: [], reason: 'WebSocket 握手通过，可继续试听确认模型与音色。' }
  }
  if (!['dashscope-asr', 'chat-audio', 'minimax'].includes(protocol)) {
    return probeFailure('此语音协议需要使用实际试听或试录来验证。')
  }

  const target = kind === 'tts' && protocol === 'minimax' ? minimaxEndpoint(url.href, groupId)
    : endpointFor(protocol, url.href, '', groupId)
  const response = await fetch(target, { method: 'HEAD', headers, signal, redirect: 'error' })
  if (!response.ok && response.status !== 405) {
    return probeFailure(`音频路由探测返回 HTTP ${response.status}。`, { reachable: true, status: response.status })
  }
  return {
    ok: true, reachable: true, modelAvailable: null, models: [], status: response.status,
    reason: '音频端点已响应，可通过试听或试录确认模型与权限。',
  }
}

function probeWebSocket(url, headers, signal) {
  return new Promise((resolve, reject) => {
    const socket = new VoiceWebSocket(url, { headers })
    const end = error => {
      signal.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
      socket.close()
    }
    const abort = () => end(signal.reason)
    socket.addEventListener('open', () => end(), { once: true })
    socket.addEventListener('error', ({ error }) => end(error), { once: true })
    socket.addEventListener('close', ({ code }) => end(new Error(`语音端点握手中断（${code}）。`)), { once: true })
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
  })
}

const FAILURE_REASONS = [
  ['cancelled', /cancel|abort|取消/i],
  ['timeout', /timeout|timed out|超时/i],
  ['authentication', /401|403|auth|凭据/i],
  ['rate_limit', /429|quota|rate.limit|额度|限流/i],
  ['model_unavailable', /404|model.not.found|模型.*不存在/i],
  ['network', /network|connection|ECONN|ENOTFOUND|连接|网络/i],
]

function identifier(value) {
  return typeof value === 'string' && /^[\w][\w./:-]{0,127}$/.test(value)
    && !/^(?:sk-|tp-|AKIA|eyJ)|:\/\/|(?:api[_-]?key|bearer|password|token)[=:]/i.test(value)
}

/** Bounded, in-memory telemetry. Free-form failures are reduced to fixed categories. */
export function createVoiceTelemetry({ maxEntries = MAX_ENTRIES } = {}) {
  const capacity = Number.isInteger(maxEntries) ? Math.max(1, Math.min(MAX_ENTRIES, maxEntries)) : MAX_ENTRIES
  const ring = new Array(capacity)
  let next = 0
  let size = 0
  const number = value => Number.isFinite(value) && value >= 0 ? value : 0

  function record(entry) {
    if (entry?.kind !== 'tts' && entry?.kind !== 'asr') return
    const { kind, model, voice, sessionId, provider, reason } = entry
    const safeId = value => identifier(value) && redactSecrets(value, [entry.apiKey, entry.secret]) === value ? value : ''
    const table = kind === 'tts' ? TTS_PROVIDERS : ASR_PROVIDERS
    const ok = entry.ok === true
    ring[next] = {
      at: Number.isFinite(entry.at) ? entry.at : Date.now(),
      kind, provider: typeof provider === 'string' && Object.hasOwn(table, provider) ? provider : '',
      model: safeId(model), voice: safeId(voice), sessionId: safeId(sessionId), ok,
      ms: number(entry.ms), firstByteMs: Number.isFinite(entry.firstByteMs) && entry.firstByteMs >= 0 ? entry.firstByteMs : null,
      chars: number(entry.chars), audioBytes: number(entry.audioBytes), fallbackUsed: entry.fallbackUsed === true,
      reason: ok ? '' : FAILURE_REASONS.find(([, pattern]) => typeof reason === 'string' && pattern.test(reason))?.[0] ?? 'other',
    }
    next = (next + 1) % capacity
    size = Math.min(size + 1, capacity)
  }

  function entries(sessionId) {
    const output = []
    for (let index = 0; index < size; index += 1) {
      const entry = ring[(next - size + index + capacity) % capacity]
      if (sessionId === undefined || entry.sessionId === sessionId) output.push({ ...entry })
    }
    return output
  }

  function summary(sessionId) {
    const rows = entries(sessionId)
    const latencies = rows.filter(row => row.firstByteMs !== null).map(row => row.firstByteMs).sort((a, b) => a - b)
    const percentile = fraction => latencies[Math.ceil(latencies.length * fraction) - 1] ?? null
    const total = rows.length
    const successes = rows.filter(row => row.ok).length
    return {
      total, successes, successRate: total ? successes / total : 0,
      p50FirstByteMs: percentile(0.5), p95FirstByteMs: percentile(0.95),
      chars: rows.reduce((sum, row) => sum + row.chars, 0),
      audioBytes: rows.reduce((sum, row) => sum + row.audioBytes, 0),
    }
  }

  return { record, entries, summary }
}

function voiceBinding(item) {
  if (!identifier(item?.model) || !identifier(item?.voiceId) || !['clone', 'design'].includes(item?.type)) return
  return { voiceId: item.voiceId, model: item.model, type: item.type }
}

async function readBindings(file) {
  let raw
  try { raw = await readFile(file, 'utf8') } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const data = JSON.parse(raw)
  if (!Array.isArray(data) || !data.every(voiceBinding)) throw new Error('音色注册表格式无效。')
  return data.map(voiceBinding)
}

/**
 * Manage local model/voice ID bindings with { action: 'register' | 'list' |
 * 'delete', workspaceRoot?, voiceId?, model?, type?: 'clone' | 'design' }.
 * Audio samples and prompts never enter the registry.
 */
export async function manageCustomVoices(service, options = {}) {
  const { action = 'list', voiceId, model } = options
  const fail = reason => ({ ok: false, reason, hint: VOICES_HINT })
  if (!['list', 'register', 'delete'].includes(action)) return fail('自定义音色操作无效。')
  const binding = action === 'register' ? voiceBinding(options) : undefined
  if ((model !== undefined && !identifier(model)) || (action === 'register' && !binding)
    || (action === 'delete' && !identifier(voiceId))) {
    return fail('请输入有效的模型、音色 ID 或音色类型。')
  }
  try {
    const root = options.workspaceRoot ?? await service?.effectiveRoot?.() ?? service?.config?.workspaceRoot
    if (typeof root !== 'string' || !root.trim()) return fail('没有本机工作区目录。')
    const canonical = await realpath(root).catch(error => {
      if (error.code === 'ENOENT') return root
      throw error
    })
    const file = resolveWithin(canonical, 'voices', 'custom-voices.json')
    const key = process.platform === 'win32' ? file.toLowerCase() : file
    return await withVoicesLock(key, async () => {
      const voices = await readBindings(file)
      if (action === 'list') return { ok: true, voices: voices.filter(item => model === undefined || item.model === model) }
      const matches = voices.filter(item => item.voiceId === voiceId && (model === undefined || item.model === model))
      if (action === 'register') {
        const updated = [...voices.filter(item => !matches.includes(item)), binding]
        await writeJsonAtomic(file, updated)
        return { ok: true, voice: binding }
      }
      if (matches.length > 1 && model === undefined) return fail('该音色 ID 绑定了多个模型，请指定要删除的模型。')
      if (matches.length) await writeJsonAtomic(file, voices.filter(item => !matches.includes(item)))
      return { ok: true, deleted: matches.length > 0 }
    })
  } catch {
    return fail('无法读取或更新本机自定义音色注册表。')
  }
}
