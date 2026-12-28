/**
 * DashScope / 千问 AI 平台 非实时语音合成适配器（tts_v2 WebSocket 协议）。
 *
 * **它和 OpenAI 兼容的 `/audio/speech` 不是一回事。** qwen-audio-3.0-tts-flash、
 * cosyvoice-v3-* 这些模型走的是 DashScope `tts_v2.SpeechSynthesizer` 的
 * **WebSocket 推理协议**（`wss://…/api-ws/v1/inference`），事件驱动：
 *
 *   连接 → run-task（配模型/音色/格式）→ 等 task-started
 *        → continue-task（送文本）→ finish-task（送完了）
 *        → 收二进制音频帧 + result-generated → task-finished（结束）
 *
 * 一次 `call(text)` 等价于「run-task → continue-task(整段) → finish-task → 收齐音频」。
 * 这里只做**一次性合成**（面试官念一个问题），不做双工实时对话——那是另一个
 * 产品类目（语音转语音 realtime），本插件不支持，见 README「已知边界」。
 *
 * **三条自律（与 edge.js 一致）：** 失败说原因（带厂商错误码原文）；只返回音频
 * 不落盘；密钥不进响应（编排层 `tts.js` 出口统一擦）。
 *
 * 协议参考：阿里云百炼 CosyVoice 客户端事件 / WebSocket 接入指南。
 */
import { randomUUID } from 'node:crypto'
import { resolveModelVoice } from '../voices.js'
import { redactSecret } from '../redact.js'
import { VoiceWebSocket } from '../ws-client.js'

/** 千问 Token Plan 中转的推理端点（QIANWEN_TOKEN_PLAN_API_KEY 在这台主机上有效）。 */
const DEFAULT_URL = 'wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/inference'

/** 一次合成最多等多久。 */
const TIMEOUT_MS = 60000

/** 默认采样率（tts_v2 官方默认 22050；Qwen3-TTS HTTP SSE 固定 24000）。 */
const SAMPLE_RATE = 22050
const QWEN3_SAMPLE_RATE = 24000
const QWEN3_MAX_CHARS = 540

/** 判断是否为走 DashScope 原生 multimodal-generation HTTP/SSE 协议的 Qwen3-TTS 模型。 */
export function isQwen3TtsModel(model) {
  const value = String(model ?? '').trim()
  return /^qwen3-tts-flash(?:$|[-_])/i.test(value) && !/realtime/i.test(value)
}

/** 从 DashScope 的 wss:// 或 https:// 基址推导 multimodal-generation HTTP 端点。 */
export function qwen3HttpEndpoint(baseUrl) {
  const raw = typeof baseUrl === 'string' && baseUrl.trim() !== ''
    ? baseUrl.trim()
    : 'https://dashscope.aliyuncs.com'
  const parsed = new URL(raw)
  if (parsed.protocol === 'wss:') parsed.protocol = 'https:'
  else if (parsed.protocol === 'ws:') parsed.protocol = 'http:'
  if (!/\/multimodal-generation\/generation\/?$/.test(parsed.pathname)) {
    parsed.pathname = '/api/v1/services/aigc/multimodal-generation/generation'
  }
  parsed.search = ''
  parsed.hash = ''
  return parsed.href
}

/** 按标点边界把长文本切成 ≤540 字的分段（Qwen3-TTS 单次请求上限 600 字符）。 */
export function splitQwen3Text(text, maxChars = QWEN3_MAX_CHARS) {
  const clean = String(text ?? '').trim()
  if (clean === '') return []
  if (clean.length <= maxChars) return [clean]
  const parts = []
  let rest = clean
  while (rest.length > maxChars) {
    const slice = rest.slice(0, maxChars)
    let cut = -1
    for (let i = slice.length - 1; i >= Math.floor(maxChars * 0.4); i -= 1) {
      if (/[。！？!?；;\n]/.test(slice[i])) { cut = i + 1; break }
    }
    if (cut === -1) {
      for (let i = slice.length - 1; i >= Math.floor(maxChars * 0.4); i -= 1) {
        if (/[,，、\s]/.test(slice[i])) { cut = i + 1; break }
      }
    }
    if (cut <= 0) cut = maxChars
    const head = rest.slice(0, cut).trim()
    if (head !== '') parts.push(head)
    rest = rest.slice(cut).trim()
  }
  if (rest !== '') parts.push(rest)
  return parts
}

/** Strip a 44-byte RIFF/WAVE header when concatenating fallback WAV URLs into raw PCM. */
function stripWavHeaderIfPresent(buf) {
  if (buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return buf.subarray(44)
  }
  return buf
}

/**
 * 通过 DashScope multimodal-generation SSE 流式获取 Qwen3-TTS 的 24 kHz 16-bit 单声道 PCM 帧。
 */
export async function* streamQwen3TtsPcmChunks(options) {
  const endpoint = qwen3HttpEndpoint(options.baseUrl)
  const segments = splitQwen3Text(options.text)
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const combinedSignal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout

  for (const segmentText of segments) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
        'X-DashScope-SSE': 'enable',
        'User-Agent': 'dsh-realtime-interview',
      },
      body: JSON.stringify({
        model: options.model,
        input: {
          text: segmentText,
          voice: options.voice,
        },
      }),
      signal: combinedSignal,
    })

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
    if (!response.ok) {
      const raw = await response.text()
      let code = ''
      let detail = raw
      try {
        const body = JSON.parse(raw)
        code = body?.code ?? body?.error?.code ?? ''
        detail = body?.message ?? body?.error?.message ?? raw
      } catch { /* raw text */ }
      const err = new Error(`DashScope 合成失败（HTTP ${response.status}${code ? ` · ${code}` : ''}）：${redactSecret(String(detail), options.apiKey).slice(0, 300)}`)
      err.hint = hintForError(code || String(response.status), String(detail))
      throw err
    }

    let yieldedInSegment = false
    let fallbackAudioUrl = ''

    const consumeJsonFrame = frameText => {
      const trimmed = frameText.trim()
      if (trimmed === '' || trimmed === '[DONE]') return undefined
      const parsed = JSON.parse(trimmed)
      if (parsed?.code) {
        const detail = parsed?.message ?? '任务失败'
        const err = new Error(`DashScope 合成失败（${parsed.code}）：${redactSecret(String(detail), options.apiKey).slice(0, 300)}`)
        err.hint = hintForError(parsed.code, String(detail))
        throw err
      }
      const audio = parsed?.output?.audio
      if (typeof audio?.url === 'string' && audio.url.trim() !== '') {
        fallbackAudioUrl = audio.url.trim()
      }
      if (typeof audio?.data === 'string' && audio.data.trim() !== '') {
        const pcm = Buffer.from(audio.data.trim(), 'base64')
        if (pcm.length > 0) return pcm
      }
      return undefined
    }

    if (contentType.includes('text/event-stream') && response.body) {
      const decoder = new TextDecoder()
      let pending = ''
      for await (const rawBytes of response.body) {
        pending += decoder.decode(rawBytes, { stream: true })
        let nl
        while ((nl = pending.indexOf('\n')) !== -1) {
          const line = pending.slice(0, nl).replace(/\r$/, '')
          pending = pending.slice(nl + 1)
          if (line.startsWith('data:')) {
            const pcm = consumeJsonFrame(line.slice(5))
            if (pcm) {
              yieldedInSegment = true
              yield pcm
            }
          }
        }
      }
      pending += decoder.decode()
      for (const tailLine of pending.split(/\r?\n/)) {
        if (tailLine.startsWith('data:')) {
          const pcm = consumeJsonFrame(tailLine.slice(5))
          if (pcm) {
            yieldedInSegment = true
            yield pcm
          }
        }
      }
    } else {
      const raw = await response.text()
      const pcm = consumeJsonFrame(raw)
      if (pcm) {
        yieldedInSegment = true
        yield pcm
      }
    }

    if (!yieldedInSegment && fallbackAudioUrl !== '') {
      const wavRes = await fetch(fallbackAudioUrl, { signal: combinedSignal })
      if (!wavRes.ok) {
        throw new Error(`DashScope 音频拉取失败（HTTP ${wavRes.status}）`)
      }
      const wavBytes = stripWavHeaderIfPresent(Buffer.from(await wavRes.arrayBuffer()))
      if (wavBytes.length > 0) {
        yieldedInSegment = true
        yield wavBytes
      }
    }

    if (!yieldedInSegment) {
      const err = new Error('DashScope 任务结束了，但没返回任何音频数据。')
      err.hint = '换一个音色或模型再试；也可改用免费神经音色继续面试。'
      throw err
    }
  }
}

/**
 * Synthesize one line of speech through the tts_v2 WebSocket protocol.
 *
 * @param {object} options
 * @param {string} options.baseUrl  wss://…/api-ws/v1/inference
 * @param {string} options.apiKey
 * @param {string} options.model
 * @param {string} options.voice    留空则按模型取默认音色
 * @param {string} options.format   mp3 | wav
 * @param {number} options.rate     0.5 ~ 2
 * @param {string} options.text
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{ok: boolean, audioBase64?: string, mimeType?: string, reason?: string, hint?: string}>}
 */
export async function synthesizeWithDashScope(options) {
  const text = String(options.text ?? '').trim()
  if (text === '') return { ok: false, reason: '没有要合成的文本。' }

  if (options.signal?.aborted) return { ok: false, reason: '语音合成已取消。' }

  const url = typeof options.baseUrl === 'string' && options.baseUrl.trim() !== '' ? options.baseUrl.trim() : DEFAULT_URL
  const model = String(options.model ?? '').trim()
  const voice = resolveModelVoice(model, options.voice)
  if (voice === '') {
    return { ok: false, reason: `模型 ${model || '(未填)'} 没有可用音色。`, hint: '在音色下拉里选一个该模型支持的音色；未知模型可手填官方音色 id。' }
  }

  if (isQwen3TtsModel(model)) {
    if (!/^(?:wss?|https?):\/\//i.test(url)) {
      return { ok: false, reason: `DashScope 端点协议无效：${url}`, hint: '请使用官方百炼默认端点或 https://dashscope.aliyuncs.com。' }
    }
    try {
      const pcmChunks = []
      for await (const chunk of streamQwen3TtsPcmChunks({
        baseUrl: url,
        apiKey: options.apiKey,
        model,
        voice,
        text,
        signal: options.signal,
      })) {
        pcmChunks.push(chunk)
      }
      const pcm = Buffer.concat(pcmChunks)
      const evenPcm = pcm.length % 2 === 0 ? pcm : pcm.subarray(0, pcm.length - 1)
      if (evenPcm.length === 0) {
        return { ok: false, reason: 'DashScope 没有返回有效 PCM 音频采样。', hint: '换一个音色或模型再试。' }
      }
      const wav = encodeWav(evenPcm, QWEN3_SAMPLE_RATE)
      return { ok: true, audioBase64: wav.toString('base64'), mimeType: 'audio/wav' }
    } catch (error) {
      if (options.signal?.aborted) return { ok: false, reason: '语音合成已取消。' }
      return {
        ok: false,
        reason: redactSecret(messageOf(error), options.apiKey),
        hint: error?.hint ?? '核对百炼凭据（DASHSCOPE_API_KEY）、模型与音色；也可切回免密钥神经音色。',
      }
    }
  }

  if (!/^wss?:\/\//i.test(url)) {
    return { ok: false, reason: `DashScope 语音要 WebSocket 端点（wss://…/api-ws/v1/inference），当前是：${url}`, hint: '这不是 HTTP /audio/speech 端点。把端点改成 wss://cn-beijing.maas.qianwenaiapi.com/api-ws/v1/inference（官方 DashScope 用 wss://dashscope.aliyuncs.com/api-ws/v1/inference）。' }
  }
  const format = options.format === 'wav' ? 'wav' : 'mp3'
  const wireFormat = format === 'wav' ? 'pcm' : format
  const rate = typeof options.rate === 'number' && Number.isFinite(options.rate) ? Math.min(2, Math.max(0.5, options.rate)) : 1
  const taskId = randomUUID()
  const header = action => ({ action, task_id: taskId, streaming: 'duplex' })

  const runTask = JSON.stringify({
    header: header('run-task'),
    payload: {
      task_group: 'audio', task: 'tts', function: 'SpeechSynthesizer',
      model, input: {},
      parameters: { text_type: 'PlainText', voice, format: wireFormat, sample_rate: SAMPLE_RATE, rate, volume: 50 },
    },
  })
  const continueTask = JSON.stringify({ header: header('continue-task'), payload: { input: { text } } })
  const finishTask = JSON.stringify({ header: header('finish-task'), payload: { input: {} } })

  const chunks = []
  return await new Promise(resolve => {
    let settled = false
    let opened = false
    let socket
    let probe
    const onAbort = () => finish({ ok: false, reason: '语音合成已取消。' })
    const finish = value => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      probe?.abort()
      socket?.close()
      resolve(value)
    }
    const timer = setTimeout(() => finish({ ok: false, reason: `DashScope 语音合成超时（${TIMEOUT_MS}ms）。`, hint: '网络慢或端点不可达：检查网络/代理与 wss 端点；也可改用百度朗读（免密钥）。' }), TIMEOUT_MS)

    try {
      socket = new VoiceWebSocket(url, { headers: { Authorization: `Bearer ${options.apiKey}`, 'User-Agent': 'dsh-realtime-interview' } })
    } catch (error) {
      finish({ ok: false, reason: `连不上 DashScope 语音服务：${messageOf(error)}`, hint: '确认端点是 wss://…/api-ws/v1/inference，凭据属于这个平台。' })
      return
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    socket.addEventListener('open', () => {
      opened = true
      try { socket.send(runTask) } catch (error) { finish({ ok: false, reason: `发送 run-task 失败：${messageOf(error)}` }) }
    })

    socket.addEventListener('message', event => {
      const data = event.data
      // 二进制帧 = 音频字节，直接攒起来。
      if (typeof data !== 'string') {
        try { chunks.push(Buffer.from(data)) } catch { /* 坏帧丢掉，不放弃整段 */ }
        return
      }
      let msg
      try { msg = JSON.parse(data) } catch { return }
      const event_ = msg?.header?.event
      if (event_ === 'task-started') {
        // 任务确认后才能送文本；一次性合成：整段送完立刻 finish。
        try { socket.send(continueTask); socket.send(finishTask) } catch (error) { finish({ ok: false, reason: `发送文本失败：${messageOf(error)}` }) }
        return
      }
      if (event_ === 'task-finished') {
        const buffer = Buffer.concat(chunks)
        if (buffer.length === 0) { finish({ ok: false, reason: 'DashScope 任务结束了，但没给音频。', hint: '换一个音色或模型再试；也可改用百度朗读（免密钥）。' }); return }
        if (format === 'wav' && buffer.length % 2 !== 0) {
          finish({ ok: false, reason: 'DashScope 返回的 PCM 音频缺少完整的 16 位采样。', hint: '重试合成，或将音频格式改为 MP3。' })
          return
        }
        const audio = format === 'wav' ? encodeWav(buffer) : buffer
        finish({ ok: true, audioBase64: audio.toString('base64'), mimeType: format === 'wav' ? 'audio/wav' : 'audio/mpeg' })
        return
      }
      if (event_ === 'task-failed') {
        const code = msg?.header?.error_code ?? msg?.payload?.error_code ?? msg?.payload?.code ?? ''
        const detail = msg?.header?.error_message ?? msg?.payload?.error_message ?? msg?.payload?.message ?? '任务失败'
        finish({ ok: false, reason: `DashScope 合成失败${code !== '' ? `（${code}）` : ''}：${detail}`, hint: hintForError(code, detail) })
        return
      }
      // result-generated / sentence-begin / sentence-end 等元数据：忽略。
    })

    const failHandshake = baseReason => {
      if (settled || probe) return
      probe = new AbortController()
      probeHandshakeError(url, options.apiKey, probe.signal).then(detail => {
        finish({
          ok: false,
          reason: detail !== '' ? `${baseReason}：${detail}` : baseReason,
          hint: '核对三件事：① 凭据属于这台主机（Token Plan key 只在 token-plan.maas.qianwenaiapi.com 有效，官方 DashScope 用 DASHSCOPE_API_KEY + dashscope.aliyuncs.com）；② 端点是 wss://…/api-ws/v1/inference；③ 模型在这个平台存在（Token Plan 中转是 tts-plus，没有 flash）。',
        })
      })
    }
    socket.addEventListener('error', ({ error }) => {
      const detail = messageOf(error)
      if (opened) finish({ ok: false, reason: `DashScope 语音连接失败：${detail}` })
      else failHandshake(`DashScope 语音服务握手失败：${detail}`)
    })
    socket.addEventListener('close', event => {
      if (settled) return
      const reason = `DashScope 在 task-finished 之前断开（code=${event.code}${event.reason ? `：${event.reason}` : ''}）。`
      if (opened || event.code === 1000) finish({ ok: false, reason })
      else failHandshake(reason)
    })
  })
}

/** 握手失败时 best-effort 探出厂商真实错误码（wss→https GET）。密钥由编排层出口统一擦。 */
async function probeHandshakeError(url, apiKey, signal) {
  try {
    const httpUrl = url.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:')
    const response = await fetch(httpUrl, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    })
    const text = await response.text()
    let code = ''
    let message = ''
    try {
      const body = JSON.parse(text)
      code = body?.code ?? body?.error?.code ?? body?.error?.type ?? ''
      message = body?.message ?? body?.error?.message ?? ''
    } catch {
      message = text
    }
    const detail = [code, message].filter(part => typeof part === 'string' && part !== '').join('：')
    return detail !== '' ? redactSecret(detail, apiKey).slice(0, 300) : `HTTP ${response.status}`
  } catch {
    return ''
  }
}

/** DashScope PCM is 16-bit little-endian mono at the requested sample rate. */
export function encodeWav(pcm, sampleRate = SAMPLE_RATE) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

/** 把厂商错误码翻译成人能做的下一步。 */
function hintForError(code, detail) {
  const text = `${code} ${detail}`
  if (/411|InvalidParameter|voice|音色/i.test(text)) {
    return '音色不在这个模型的支持列表里（每个模型只支持一组特定音色）。从音色下拉里选一个当前模型的音色，别跨模型混用。'
  }
  if (/401|403|Unauthorized|Forbidden|AccessDenied|api.?key/i.test(text)) {
    return '凭据被拒：确认 key 属于这个平台与地域，且已配置到对应的凭据名。'
  }
  if (/429|Throttling|rate.?limit|Requests rate limit/i.test(text)) {
    return '额度或频率被限：稍后再试，或改用百度朗读（免密钥）继续面试。'
  }
  if (/model|Model|不存在|not.?exist/i.test(text)) {
    return '模型 id 不对或这个地域不支持：核对模型名（如 qwen-audio-3.0-tts-flash）与端点地域。'
  }
  return '核对模型、音色与凭据；也可改用百度朗读（免密钥）继续面试。'
}

/** Read an error message. */
function messageOf(error) {
  if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
  return String(error)
}
