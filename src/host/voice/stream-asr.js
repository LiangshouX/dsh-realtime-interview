import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { resolveSecret } from './credentials.js'
import { endpointFor } from './http-asr.js'
import { asrProviderOf, normalizeProviderId } from './presets.js'
import { redactSecret, redactSecrets } from './redact.js'
import { VoiceWebSocket } from './ws-client.js'

const QWEN_REALTIME = 'qwen3-asr-flash-realtime'
const PARAFORMER_REALTIME = 'paraformer-realtime-v2'
const QWEN_SEGMENT = 'qwen3-asr-flash'
const SEGMENT_MODELS = new Set([QWEN_SEGMENT, 'paraformer-v2', 'sensevoice-v1'])
const HINT = '检查百炼端点、模型与本地域的凭据；也可以切换到浏览器识别或键盘输入。'
const CANCELLED = '语音识别已取消。'

async function dashScopeSettings(service, options) {
  let config
  try { config = await service?.voiceConfig?.() } catch { /* 沿用已加载的配置 */ }
  config ??= service?.config ?? {}
  const official = asrProviderOf('qwen')
  const configured = normalizeProviderId('asr', config.asrProvider)
  const provider = asrProviderOf(options.provider ? normalizeProviderId('asr', options.provider) : configured)
  const preset = provider?.protocol === 'dashscope-asr' ? provider : official
  const sameProvider = preset.id === configured || (!options.provider && configured === 'auto')
  const baseUrl = options.baseUrl ?? ((sameProvider && config.asrBaseUrl?.trim()) || preset.baseUrl)
  const { value: apiKey } = await resolveSecret(service?.ctx, {
    literal: options.apiKeyEnv || !sameProvider ? undefined : config.asrApiKey,
    envName: options.apiKeyEnv || (sameProvider && config.asrApiKeyEnv) || preset.apiKeyEnv,
  })
  return {
    apiKey, provider: preset.id, baseUrl, model: options.model ?? config.asrModel,
    language: options.language ?? config.asrLanguage,
  }
}

/**
 * Resolve when the upstream accepts PCM16 mono at 16 kHz. Consume results as an
 * async iterable of { text, final, beginMs?, endMs? }. Partials replace the
 * current caption. Call finish() to flush final results, or abort() to discard.
 * Both finish() and done report structured success/failure.
 */
export async function createRealtimeAsrSession(service, options = {}) {
  const { signal } = options
  if (signal?.aborted) return failure(CANCELLED)
  let settings
  try {
    settings = await dashScopeSettings(service, options)
    if (signal?.aborted) return failure(CANCELLED)
    if (!settings.apiKey) return failure('没有拿到 DashScope 识别凭据。')
    const model = settings.model === QWEN_REALTIME || settings.model === PARAFORMER_REALTIME
      ? settings.model : PARAFORMER_REALTIME
    if (options.model && model !== options.model) return failure('当前模型不支持这条实时识别链路。')
    const url = new URL(options.endpoint ?? settings.baseUrl)
    if (url.protocol === 'https:') url.protocol = 'wss:'
    if (url.protocol === 'http:') url.protocol = 'ws:'
    if (url.pathname === '/') {
      url.pathname = model === QWEN_REALTIME ? '/api-ws/v1/realtime' : '/api-ws/v1/inference'
    }
    const realtime = /\/realtime\/?$/.test(url.pathname)
    if (realtime) url.searchParams.set('model', model)
    return await openSession({ ...settings, model, url, realtime, signal })
  } catch (error) {
    return failure(signal?.aborted ? CANCELLED : error.message, settings?.apiKey)
  }
}

async function openSession({ url, realtime, model, language, provider, apiKey, signal }) {
  const taskId = randomUUID()
  const headers = { Authorization: `Bearer ${apiKey}` }
  if (realtime) headers['OpenAI-Beta'] = 'realtime=v1'
  const socket = new VoiceWebSocket(url, { headers })
  const ready = deferred()
  const done = deferred()
  let state = 'starting'
  let timer = setTimeout(() => end(failure('实时识别启动超时。')), 15_000)
  let queue
  const results = new ReadableStream({
    start(controller) { queue = controller },
    cancel() { queue = undefined; abort() },
  }, { highWaterMark: 256 })

  function end(result) {
    if (state === 'closed') return
    state = 'closed'
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    queue?.close()
    socket.close()
    ready.resolve(result)
    done.resolve(result)
  }

  function abort() { end(failure(CANCELLED)) }
  function send(type, payload = {}) {
    const message = realtime ? { type, event_id: randomUUID(), ...payload }
      : { header: { action: type, task_id: taskId, streaming: 'duplex' }, payload }
    socket.send(JSON.stringify(message))
  }

  const session = {
    ok: true, provider, model, results, done: done.promise, abort,
    pushAudio(pcm) {
      if (state !== 'running') throw new Error('实时识别会话未运行。')
      if (!(pcm instanceof Uint8Array) || !pcm.length || pcm.length % 2 !== 0) {
        throw new TypeError('实时识别需要非空、对齐到 16 位采样的单声道 PCM 字节。')
      }
      try {
        if (realtime) send('input_audio_buffer.append', { audio: Buffer.from(pcm).toString('base64') })
        else socket.send(pcm)
      } catch (error) {
        const result = failure(error.message, apiKey)
        end(result)
        throw Object.assign(new Error(result.reason), { hint: result.hint })
      }
    },
    finish() {
      if (state !== 'running') return done.promise
      state = 'finishing'
      timer = setTimeout(() => end(failure('实时识别结束超时。')), 15_000)
      try {
        if (realtime) send('session.finish')
        else send('finish-task', { input: {} })
      } catch (error) { end(failure(error.message, apiKey)) }
      return done.promise
    },
  }

  socket.addEventListener('open', () => {
    try {
      if (realtime) {
        send('session.update', {
          session: {
            modalities: ['text'], input_audio_format: 'pcm', sample_rate: 16000,
            input_audio_transcription: language && language !== 'auto' ? { language } : {},
            turn_detection: { type: 'server_vad' },
          },
        })
      } else {
        const parameters = { format: 'pcm', sample_rate: 16000 }
        if (language && language !== 'auto') parameters.language_hints = [language]
        send('run-task', { task_group: 'audio', task: 'asr', function: 'recognition', model, parameters, input: {} })
      }
    } catch (error) { end(failure(error.message, apiKey)) }
  })
  socket.addEventListener('message', ({ data }) => {
    if (state === 'closed' || typeof data !== 'string') return
    let message
    try { message = JSON.parse(data) } catch { return end(failure('实时识别返回了无效 JSON。')) }
    if (!realtime && message?.header?.task_id && message.header.task_id !== taskId) return
    const event = realtime ? message?.type : message?.header?.event
    if (event === 'task-failed' || event === 'error' || event === 'conversation.item.input_audio_transcription.failed') {
      const error = realtime ? message.error : message.header
      return end(failure(`DashScope 识别失败（${error?.error_code ?? error?.code ?? '未知错误'}）：${error?.error_message ?? error?.message ?? ''}`, apiKey))
    }
    if (event === 'task-started' || event === 'session.updated') {
      if (state === 'starting') {
        clearTimeout(timer)
        state = 'running'
        ready.resolve(session)
      }
      return
    }
    if (event === 'task-finished' || event === 'session.finished') {
      return end(state === 'finishing' ? { ok: true } : failure('实时识别在收到结束指令前完成。'))
    }
    if (state === 'starting') return
    const result = transcriptEvent(event, message, apiKey)
    if (!result) return
    if (queue.desiredSize <= 0) return end(failure('实时识别结果缓冲区已满，请重试。'))
    queue.enqueue(result)
  })
  socket.addEventListener('error', ({ error }) => end(failure(`DashScope 识别连接失败：${error.message}`, apiKey)))
  socket.addEventListener('close', ({ code }) => end(failure(`DashScope 在识别完成前断开（${code}）。`)))
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()
  return ready.promise
}

function deferred() {
  let resolve
  const promise = new Promise(resolvePromise => { resolve = resolvePromise })
  return { promise, resolve }
}

function transcriptEvent(event, message, apiKey) {
  let sentence
  if (event === 'result-generated' || event === 'task-result') {
    const output = message.payload?.output
    sentence = output?.sentence ? { stash: output.stash, ...output.sentence } : output
  } else if (event === 'conversation.item.input_audio_transcription.text') {
    sentence = message
  } else if (event === 'conversation.item.input_audio_transcription.completed') {
    sentence = { text: message.transcript, sentence_end: true }
  }
  if (!sentence || sentence.heartbeat) return
  const stable = typeof sentence.text === 'string' ? sentence.text : ''
  const stash = sentence.stash?.text ?? sentence.stash
  const final = sentence.sentence_end === true || sentence.is_final === true
  const text = redactSecret(stable + (!final && typeof stash === 'string' ? stash : ''), apiKey)
  if (!text.trim()) return
  return {
    text, final,
    ...(Number.isFinite(sentence.begin_time) ? { beginMs: sentence.begin_time } : {}),
    ...(Number.isFinite(sentence.end_time) ? { endMs: sentence.end_time } : {}),
  }
}

function failure(reason, apiKey) {
  return { ok: false, reason: redactSecret(reason, apiKey).slice(0, 500), hint: HINT }
}

/**
 * Transcribe one segment. Qwen accepts dataBase64 + mimeType or audioUrl.
 * Paraformer/SenseVoice need the caller's existing HTTP(S) or oss:// audioUrl.
 */
export async function transcribeDashScopeSegment(service, input = {}, options = {}) {
  const callerSignal = options.signal ?? input.signal
  if (callerSignal?.aborted) return failure(CANCELLED)
  const timeout = AbortSignal.timeout(60_000)
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout
  let settings
  let audio
  try {
    settings = await dashScopeSettings(service, { ...input, ...options })
    signal.throwIfAborted()
    const requestedModel = options.model ?? input.model
    if (requestedModel && !SEGMENT_MODELS.has(requestedModel)) return failure('当前模型不支持这条单段识别链路。')
    const model = SEGMENT_MODELS.has(settings.model) ? settings.model : QWEN_SEGMENT
    if (!settings.apiKey) return failure('没有拿到 DashScope 识别凭据。')
    const origin = new URL(settings.baseUrl)
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
      return failure('DashScope 单段识别需要有效的 HTTP(S) 端点。')
    }
    audio = input.audioUrl?.trim()
    if (audio && !/^(?:https?|oss):\/\/[^/\s]+/i.test(audio)) {
      return { ...failure('音频 URL 无效。'), hint: '提供 DashScope 可下载的 HTTP(S) 或 OSS 音频链接。' }
    }
    if (!audio && model !== QWEN_SEGMENT) {
      return { ...failure('录音文件识别缺少音频 URL。'), hint: '提供已有的 HTTP(S) 或 OSS 音频链接，或用 qwen3-asr-flash 直接转写本机音频数据。' }
    }
    if (!audio) {
      const data = String(input.dataBase64 ?? '').trim()
      const mime = input.mimeType?.split(';')[0].trim() || 'audio/wav'
      if (!data || data.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
        || data.length > 10 * 1024 * 1024 || !/^audio\/[\w.+-]+$/i.test(mime)) {
        return { ...failure('单段识别音频为空、格式无效或超过大小上限。'), hint: '提供 10 MB 以内的 Base64 音频数据和有效的音频类型，或传入音频 URL。' }
      }
      audio = `data:${mime};base64,${data}`
    }

    const request = (url, init) => requestJson(url, signal, settings.apiKey, init)
    let text
    if (model === QWEN_SEGMENT) {
      const asrOptions = settings.language && settings.language !== 'auto' ? { language: settings.language } : {}
      const parsed = await request(endpointFor('dashscope-asr', origin.origin), {
        method: 'POST',
        body: JSON.stringify({
          model, input: { messages: [{ role: 'user', content: [{ audio }] }] },
          parameters: { asr_options: asrOptions },
        }),
      })
      const content = parsed.output?.choices?.[0]?.message?.content
      text = Array.isArray(content) ? content.map(item => item.text ?? '').join('') : content ?? parsed.output?.text
    } else {
      text = await transcribeFile(request, origin.origin, model, audio, signal)
    }
    if (typeof text !== 'string' || !text.trim()) return failure('DashScope 没有返回识别文本。')
    return { ok: true, text: redactSecrets(text.trim(), [settings.apiKey, audio]), provider: settings.provider, model }
  } catch (error) {
    const reason = callerSignal?.aborted ? CANCELLED
      : timeout.aborted ? 'DashScope 单段识别超时。'
        : redactSecrets(error.message, [settings?.apiKey, audio, input.dataBase64])
    return failure(reason)
  }
}

async function requestJson(url, signal, apiKey, init = {}) {
  const response = await fetch(url, {
    ...init, signal, redirect: 'error',
    headers: {
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  })
  let body
  try { body = await response.json() } catch { throw new Error(`DashScope 返回无效 JSON（HTTP ${response.status}）。`) }
  if (!response.ok || body.code) {
    throw new Error(`DashScope 返回 HTTP ${response.status}（${body.code ?? '请求失败'}）：${body.message ?? ''}`)
  }
  return body
}

async function transcribeFile(request, baseUrl, model, audioUrl, signal) {
  const submitted = await request(`${baseUrl}/api/v1/services/audio/asr/transcription`, {
    method: 'POST', headers: { 'X-DashScope-Async': 'enable' },
    body: JSON.stringify({ model, input: { file_urls: [audioUrl] }, parameters: { channel_id: [0] } }),
  })
  let task = submitted.output
  if (typeof task?.task_id !== 'string' || !task.task_id) throw new Error('DashScope 未返回转写任务 ID。')
  const taskUrl = `${baseUrl}/api/v1/tasks/${encodeURIComponent(task.task_id)}`
  while (task?.task_status === 'PENDING' || task?.task_status === 'RUNNING') {
    await delay(500, undefined, { signal })
    task = (await request(taskUrl)).output
  }
  if (task?.task_status !== 'SUCCEEDED') {
    throw new Error(`DashScope 转写任务失败（${task?.code ?? task?.task_status ?? '未知状态'}）：${task?.message ?? ''}`)
  }
  const result = task.results?.[0]
  if (!result?.transcription_url) {
    throw new Error(`DashScope 没有给出转写结果（${result?.code ?? '无结果'}）：${result?.message ?? ''}`)
  }
  // The result URL is signed separately. Never forward the DashScope credential.
  if (!/^https?:\/\//i.test(result.transcription_url)) throw new Error('DashScope 转写结果 URL 无效。')
  const body = await requestJson(result.transcription_url, signal)
  return body.transcripts?.map(item => item.text || item.sentences?.map(sentence => sentence.text).join('') || '').join('\n')
}
