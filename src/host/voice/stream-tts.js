import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { hostService } from './host.js'
import { pickAutoOrder, providerHint, resolveTts, synthesize } from './tts.js'
import { TTS_PROVIDERS, normalizeProviderId } from './presets.js'
import { resolveModelVoice } from './voices.js'
import { redactSecrets } from './redact.js'
import { VoiceWebSocket } from './ws-client.js'
import { edgeFailure } from './tts/edge.js'
import { isQwen3TtsModel, streamQwen3TtsPcmChunks } from './tts/dashscope.js'
import { endpointFor as minimaxEndpoint } from './tts/minimax.js'
import { joinEndpoint } from './tts/openai.js'

const DEFAULT_HINT = '核对语音端点、模型、音色和凭据；也可以用浏览器音色继续面试。'
const CANCELLED = '语音合成已取消。'
const MAX_PENDING_BYTES = 4 * 1024 * 1024

/**
 * Wait for the first usable audio chunk before selecting a provider. After that
 * chunk the format is committed, so subsequent errors terminate the stream.
 */
export async function synthesizeStream(service, input = {}) {
  const text = String(input.text ?? '').trim()
  const attempts = []
  if (!text) return { ok: false, reason: '没有要合成的文本。', hint: '传入需要播报的文字。', attempts }
  if (input.signal?.aborted) return cancelled(attempts)

  const chain = candidates(service)
  try {
    return await abortable(selectStream(chain, input, text, attempts), input.signal)
  } catch {
    if (input.signal?.aborted) return cancelled(attempts)
    return { ok: false, reason: '无法读取语音配置。', hint: DEFAULT_HINT, attempts }
  }
}

async function selectStream(chain, input, text, attempts) {
  let lastFailure
  for await (const { scoped, resolved } of chain) {
    if (input.signal?.aborted) return cancelled(attempts)
    if (resolved.mode !== 'server') {
      lastFailure ??= { reason: redactSecrets(resolved.reason, [scoped?.config.ttsApiKey]), hint: DEFAULT_HINT }
      continue
    }
    const { provider, model = '', protocol } = resolved
    const requestedVoice = input.voice?.trim?.() || resolved.voice || ''
    const voice = protocol === 'dashscope' ? resolveModelVoice(model, requestedVoice) : requestedVoice
    const clean = value => redactSecrets(value, [resolved.apiKey, scoped.config.ttsApiKey]).slice(0, 500)
    let iterator
    try {
      const options = { ...resolved, voice, text, rate: input.rate ?? resolved.rate, signal: input.signal }
      const output = protocol === 'dashscope' ? streamDashScope(options)
        : protocol === 'minimax' || protocol === 'openai' ? await streamHttp(options)
          : await buffered(scoped, resolved, { ...input, text })
      iterator = output.stream[Symbol.asyncIterator]()
      const first = await iterator.next()
      if (first.done) throw new Error('语音服务没有返回音频。')
      if (input.signal?.aborted) {
        await iterator.return?.()
        return cancelled(attempts)
      }
      attempts.push({ provider, ok: true })
      return {
        ok: true, mimeType: output.mimeType, provider, model: clean(model), voice: clean(voice), attempts,
        stream: prependAudio(first, iterator, input.signal, clean),
      }
    } catch (error) {
      await iterator?.return?.().catch(() => {})
      if (input.signal?.aborted) return cancelled(attempts)
      lastFailure = { reason: clean(error?.message ?? error), hint: clean(error?.hint || DEFAULT_HINT) }
      attempts.push({ provider, ok: false, ...lastFailure })
    }
  }
  return { ok: false, ...lastFailure, attempts }
}

function cancelled(attempts) {
  return { ok: false, reason: CANCELLED, hint: '需要播报时可重新发起合成。', attempts }
}

function abortable(promise, signal) {
  if (!signal) return promise
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error(CANCELLED))
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
    if (signal.aborted) abort()
  })
}

async function* candidates(service) {
  let config
  try { config = await service?.voiceConfig?.() } catch { /* 沿用已加载的配置 */ }
  config ??= service?.config ?? {}
  const provider = normalizeProviderId('tts', config.ttsProvider)
  const auto = provider === 'auto' || !Object.hasOwn(TTS_PROVIDERS, provider)
  const order = auto ? pickAutoOrder(config) : [provider]
  if (auto && typeof hostService(service?.ctx, 'textToSpeech')?.synthesize === 'function') order.unshift('host')
  const hinted = auto ? providerHint(config) : ''
  for (const name of order) {
    const preset = TTS_PROVIDERS[name]
    const candidate = { ...config, ttsProvider: name }
    if (auto && name !== 'host') {
      // Match the legacy chain's credential and endpoint scoping before resolving
      // an individual preset. A key from one link must never reach the next link.
      if ((hinted && hinted !== name) || preset.locked) {
        delete candidate.ttsApiKey
        delete candidate.ttsApiKeyEnv
        delete candidate.ttsBaseUrl
        if (!preset.locked) delete candidate.ttsModel
      }
      if (hinted && hinted !== name && preset.protocol !== 'dashscope') delete candidate.ttsVoice
      if (preset.protocol === 'edge' && edgeFailure(candidate.ttsBaseUrl?.trim() || preset.baseUrl)) continue
    }
    const scoped = { ctx: service?.ctx, config: candidate }
    const resolved = await resolveTts(scoped)
    if (resolved.mode !== 'server' && auto) continue
    yield { scoped, resolved }
  }
  if (auto) yield { resolved: { mode: 'browser', reason: '没有可用的服务端语音合成，可切换到浏览器音色。' } }
}

async function buffered(service, resolved, input) {
  const scoped = resolved.protocol === 'host' ? {
    config: service.config,
    ctx: { textToSpeech: {
      synthesize: options => resolved.service.synthesize({ ...options, signal: input.signal }),
    } },
  } : service
  const result = await synthesize(scoped, input)
  if (!result.ok) throw Object.assign(new Error(result.reason), { hint: result.hint })
  const audio = Buffer.from(result.audioBase64 ?? '', 'base64')
  return {
    mimeType: result.mimeType,
    stream: (async function* () { if (audio.length) yield audio })(),
  }
}

function prependAudio(first, iterator, signal, clean) {
  let pending = first
  let closed = false
  return {
    [Symbol.asyncIterator]() { return this },
    async next() {
      if (closed) return { done: true }
      try {
        if (signal?.aborted) throw new Error(CANCELLED)
        if (!pending) return await iterator.next()
        const part = pending
        pending = undefined
        return part
      } catch (error) {
        await this.return()
        throw Object.assign(new Error(signal?.aborted ? CANCELLED : clean(error?.message ?? error)), {
          hint: DEFAULT_HINT,
        })
      }
    },
    async return() {
      closed = true
      pending = undefined
      await iterator.return?.().catch(() => {})
      return { done: true }
    },
  }
}

function streamingWavHeader(sampleRate = 24000) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(0x7fffffff, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(0x7fffffff - 36, 40)
  return header
}

function streamDashScope(options) {
  const { apiKey, baseUrl, format, model, voice, text, signal } = options
  if (!voice) throw new Error('当前 DashScope 模型没有可用音色。')
  if (isQwen3TtsModel(model)) {
    const pcmStream = (async function* () {
      let headerSent = false
      for await (const pcm of streamQwen3TtsPcmChunks({ baseUrl, apiKey, model, voice, text, signal })) {
        if (!pcm || pcm.length === 0) continue
        if (!headerSent) {
          headerSent = true
          yield Buffer.concat([streamingWavHeader(24000), pcm])
        } else {
          yield pcm
        }
      }
    })()
    return { stream: pcmStream, mimeType: 'audio/wav' }
  }
  const taskId = randomUUID()
  const rate = Number.isFinite(options.rate) ? Math.min(2, Math.max(0.5, options.rate)) : 1
  let stop
  const stream = new ReadableStream({
    start(controller) {
      const ws = new VoiceWebSocket(baseUrl, { headers: { Authorization: `Bearer ${apiKey}` } })
      let started = false
      let settled = false
      const end = (error, cancelled = false) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        ws.close()
        if (cancelled) return
        if (error) controller.error(new Error(redactSecrets(error, [apiKey])))
        else controller.close()
      }
      const abort = () => end(CANCELLED)
      const timer = setTimeout(() => end('DashScope 语音合成超时。'), 60_000)
      stop = () => end(undefined, true)
      const send = (action, payload) => ws.send(JSON.stringify({
        header: { action, task_id: taskId, streaming: 'duplex' }, payload,
      }))
      ws.addEventListener('open', () => {
        try {
          send('run-task', {
            task_group: 'audio', task: 'tts', function: 'SpeechSynthesizer', model, input: {},
            parameters: { text_type: 'PlainText', voice, format, sample_rate: 22050, rate, volume: 50 },
          })
        } catch (error) { end(error.message) }
      })
      ws.addEventListener('message', ({ data }) => {
        try {
          if (typeof data !== 'string') {
            if (!started || !data.length || settled) return
            if (data.length > controller.desiredSize) return end('语音接收缓冲区已满，请重试。')
            controller.enqueue(data)
            return
          }
          const { header } = JSON.parse(data)
          if (settled || !header || (header.task_id && header.task_id !== taskId)) return
          if (header.event === 'task-started' && !started) {
            started = true
            send('continue-task', { input: { text } })
            send('finish-task', { input: {} })
          } else if (header.event === 'task-finished') end()
          else if (header.event === 'task-failed') {
            end(`DashScope 合成失败（${header.error_code ?? '未知错误'}）：${header.error_message ?? ''}`)
          }
        } catch (error) { end(error.message) }
      })
      ws.addEventListener('error', ({ error }) => end(`DashScope 语音连接失败：${error.message}`))
      ws.addEventListener('close', ({ code }) => end(`DashScope 在任务完成前断开（${code}）。`))
      signal?.addEventListener('abort', abort, { once: true })
      if (signal?.aborted) abort()
    },
    cancel() { stop?.() },
  }, { highWaterMark: MAX_PENDING_BYTES, size: chunk => chunk.length })
  return { stream, mimeType: format === 'wav' ? 'audio/wav' : 'audio/mpeg' }
}

async function streamHttp(options) {
  const { protocol, baseUrl, apiKey, model, voice, format, rate, text, groupId, signal } = options
  const minimax = protocol === 'minimax'
  const endpoint = minimax ? minimaxEndpoint(baseUrl, groupId) : joinEndpoint(baseUrl, '/audio/speech')
  const body = minimax ? {
    model, text, stream: true, stream_options: { exclude_aggregated_audio: true }, output_format: 'hex',
    voice_setting: { voice_id: voice || 'female-shaonv', speed: Math.min(2, Math.max(0.5, rate)), vol: 1, pitch: 0 },
    audio_setting: { format, sample_rate: 32000, bitrate: 128000 },
  } : { model, input: text, voice: voice || 'alloy', response_format: format }
  if (!minimax && Number.isFinite(rate) && Math.abs(rate - 1) > 0.01) body.speed = rate
  const timeout = AbortSignal.timeout(minimax ? 90_000 : 60_000)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (!response.ok || !response.body
    || (!minimax && !/^audio\/[\w.+-]+$/.test(contentType ?? ''))
    || (minimax && contentType !== 'text/event-stream')) {
    const detail = await response.text()
    const parsed = minimax ? miniMaxError(detail) : ''
    throw new Error(`${protocol} 返回 HTTP ${response.status}（${contentType || '缺少 Content-Type'}）：${parsed || detail}`)
  }
  const mimeType = minimax ? (format === 'wav' ? 'audio/wav' : 'audio/mpeg')
    : /^audio\/(?:x-)?wav(?:e)?$/.test(contentType) ? 'audio/wav'
      : contentType === 'audio/mp3' ? 'audio/mpeg' : contentType
  return { mimeType, stream: minimax ? decodeSse(response.body) : passAudio(response.body) }
}

async function* passAudio(body) {
  let first = true
  let prefix = Buffer.alloc(0)
  for await (const bytes of body) {
    if (!bytes.length) continue
    const chunk = Buffer.from(bytes)
    if (first) {
      const head = chunk.toString('utf8').trimStart()
      if (head.startsWith('{') || head.startsWith('[')) {
        throw new Error('OpenAI 语音端点返回了 JSON 错误体。')
      }
      // Keep whitespace chunks until the first meaningful byte identifies the body.
      if (!head) {
        if (prefix.length + chunk.length > 1024) throw new Error('OpenAI 语音端点返回了无效的音频前缀。')
        prefix = Buffer.concat([prefix, chunk])
        continue
      }
      first = false
      if (prefix.length) yield prefix
    }
    yield chunk
  }
}

function miniMaxError(value) {
  let parsed
  try { parsed = JSON.parse(value) } catch { return '' }
  const code = parsed?.base_resp?.status_code
  if (code == null || Number(code) === 0) return ''
  return `MiniMax status_code=${code}：${parsed.base_resp.status_msg ?? ''}`
}

async function* sseData(body) {
  const decoder = new TextDecoder()
  let pending = ''
  let data = []
  for await (const bytes of body) {
    pending += decoder.decode(bytes, { stream: true })
    let end
    while ((end = pending.search(/[\r\n]/)) !== -1) {
      if (pending[end] === '\r' && end === pending.length - 1) break
      const line = pending.slice(0, end)
      pending = pending.slice(end + (pending.slice(end, end + 2) === '\r\n' ? 2 : 1))
      if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      if (line === '' && data.length) {
        yield data.join('\n')
        data = []
      }
    }
  }
  pending += decoder.decode()
  if (pending.startsWith('data:')) data.push(pending.slice(5).trim())
  if (data.length) yield data.join('\n')
}

async function* decodeSse(body) {
  let sentAudio = false
  for await (const data of sseData(body)) {
    if (data === '[DONE]') return
    const error = miniMaxError(data)
    if (error) throw new Error(error)
    const event = JSON.parse(data)
    const last = Number(event?.data?.status) === 2
    const hex = event?.data?.audio
    if (hex && !(last && sentAudio)) {
      if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[\da-f]+$/i.test(hex)) {
        throw new Error('MiniMax 返回了无效的十六进制音频。')
      }
      sentAudio = true
      yield Buffer.from(hex, 'hex')
    }
    if (last) return
  }
}

/** Set headers after selection, then let Node handle backpressure and disconnects. */
export async function pipeTtsStream(service, input = {}, res) {
  const disconnected = new AbortController()
  const close = () => { if (!res.writableFinished) disconnected.abort() }
  res.once('close', close)
  const signal = input.signal ? AbortSignal.any([input.signal, disconnected.signal]) : disconnected.signal
  if (res.destroyed) close()
  try {
    const result = await synthesizeStream(service, { ...input, signal })
    if (!result.ok) {
      if (!res.destroyed) {
        res.writeHead(signal.aborted ? 499 : 502, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(result))
      }
      return result
    }
    const { stream, ...metadata } = result
    try {
      res.writeHead(200, { 'Content-Type': result.mimeType, 'Cache-Control': 'no-store' })
      await pipeline(Readable.from(stream), res, { signal })
      return metadata
    } catch (error) {
      await stream.return()
      if (!res.destroyed) res.destroy()
      return { ok: false, reason: error?.hint ? error.message : '语音流传输已中断。', hint: DEFAULT_HINT, attempts: result.attempts }
    }
  } finally {
    res.removeListener('close', close)
  }
}
