import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import https from 'node:https'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { synthesizeStream, pipeTtsStream } from '../src/host/voice/stream-tts.js'
import { createRealtimeAsrSession, transcribeDashScopeSegment } from '../src/host/voice/stream-asr.js'
import { createVoiceTelemetry, manageCustomVoices, probeVoiceEndpoint } from '../src/host/voice/probe.js'

const SECRET = 'sk-wp23-credential'
const OTHER_SECRET = 'sk-wp23-other-credential'
const mockTest = (name, fn) => test(name, { timeout: 4000 }, fn)
const service = (config, ctx) => ({ config, ctx })
const openai = baseUrl => service({ ttsProvider: 'openai', ttsBaseUrl: `${baseUrl}/v1`, ttsApiKey: SECRET })

async function fixture(t, handler, onUpgrade) {
  const sockets = new Set()
  const server = http.createServer((req, res) => {
    Promise.resolve().then(() => handler(req, res)).catch(error => {
      res.destroy()
      t.diagnostic(error.stack)
      process.nextTick(() => { throw error })
    })
  })
  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  if (onUpgrade) server.on('upgrade', onUpgrade)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise(resolveClose => server.close(resolveClose))
  })
  return `http://127.0.0.1:${server.address().port}`
}

async function readJson(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString())
}

function json(res, payload, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload))
}

function serverFrame(opcode, data) {
  const payload = Buffer.from(data)
  const header = Buffer.alloc(payload.length < 126 ? 2 : 4)
  header[0] = 0x80 | opcode
  header[1] = header.length === 2 ? payload.length : 126
  if (header.length === 4) header.writeUInt16BE(payload.length, 2)
  return Buffer.concat([header, payload])
}

async function websocket(t, onMessage, onUpgrade = () => {}) {
  const base = await fixture(t, (_req, res) => res.writeHead(404).end(), (req, socket, head) => {
    onUpgrade(req)
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`)
    const peer = {
      send: value => socket.write(Buffer.isBuffer(value) ? serverFrame(2, value) : serverFrame(1, JSON.stringify(value))),
      closed: once(socket, 'close'),
    }
    let pending = head
    const read = chunk => {
      pending = Buffer.concat([pending, chunk])
      while (pending.length >= 2) {
        const opcode = pending[0] & 0x0f
        assert.equal(pending[1] >>> 7, 1)
        const short = pending[1] & 0x7f
        const offset = short < 126 ? 2 : short === 126 ? 4 : 10
        if (pending.length < offset + 4) return
        const length = offset === 2 ? short : offset === 4 ? pending.readUInt16BE(2) : Number(pending.readBigUInt64BE(2))
        const end = offset + 4 + length
        if (pending.length < end) return
        const payload = Buffer.from(pending.subarray(offset + 4, end))
        for (let i = 0; i < length; i++) payload[i] ^= pending[offset + i % 4]
        pending = pending.subarray(end)
        if (opcode === 8) socket.end(serverFrame(8, payload))
        else onMessage(opcode === 1 ? JSON.parse(payload.toString()) : payload, peer)
      }
    }
    socket.on('data', read)
    read(Buffer.alloc(0))
  })
  return base.replace('http:', 'ws:')
}

function rerouteHttps(t, wsBase, originalHost) {
  t.mock.method(https, 'request', (url, options) => {
    assert.equal(url.hostname, originalHost)
    return http.request(`${wsBase.replace('ws:', 'http:')}${url.pathname}${url.search}`, options)
  })
}

async function collect(stream) {
  const chunks = []
  for await (const chunk of stream) {
    assert.ok(Buffer.isBuffer(chunk))
    chunks.push(chunk)
  }
  return chunks
}

mockTest('DashScope TTS yields WS frames before task-finished and closes the socket on abort', async t => {
  let sendRest
  let closed
  let fail = false
  const ws = await websocket(t, (message, peer) => {
    const { action, task_id } = message.header
    const event = name => ({ header: { event: name, task_id } })
    if (action === 'run-task') {
      assert.equal(message.payload.function, 'SpeechSynthesizer')
      assert.equal(message.payload.parameters.voice, 'longanfengyue')
      assert.equal(message.payload.parameters.format, 'mp3')
      if (fail) {
        peer.send({ header: { event: 'task-failed', task_id, error_code: 'Rejected', error_message: SECRET } })
      } else peer.send(event('task-started'))
    }
    if (action === 'continue-task') assert.equal(message.payload.input.text, '你好')
    if (action === 'finish-task') {
      closed = peer.closed
      peer.send(Buffer.from([1, 2]))
      sendRest = () => { peer.send(Buffer.from([3, 4])); peer.send(event('task-finished')) }
    }
  }, req => {
    assert.equal(req.url, '/api-ws/v1/inference')
    assert.equal(req.headers.authorization, `Bearer ${SECRET}`)
  })
  rerouteHttps(t, ws, 'dashscope.aliyuncs.com')
  const configured = service({ ttsProvider: 'dashscope', ttsApiKey: SECRET, ttsModel: 'qwen-audio-3.0-tts-flash' })
  const input = { text: ' 你好 ', voice: 'longanfengyue' }
  const result = await synthesizeStream(configured, input)
  assert.equal(result.ok, true)
  assert.equal(result.mimeType, 'audio/mpeg')
  assert.equal(result.voice, 'longanfengyue')
  assert.deepEqual((await result.stream.next()).value, Buffer.from([1, 2]))
  sendRest()
  assert.deepEqual(await collect(result.stream), [Buffer.from([3, 4])])

  const controller = new AbortController()
  const running = await synthesizeStream(configured, { ...input, signal: controller.signal })
  await running.stream.next()
  const reading = running.stream.next()
  controller.abort(new Error(SECRET))
  await assert.rejects(reading, /取消/)
  await closed

  fail = true
  const failed = await synthesizeStream(configured, input)
  assert.equal(failed.ok, false)
  assert.match(failed.reason, /Rejected.*\*\*\*/)
  assert.ok(failed.hint)
  assert.ok(!JSON.stringify(failed).includes(SECRET))
})

mockTest('MiniMax parses fragmented CRLF SSE, skips aggregated audio, and redacts business errors', async t => {
  let sendRest
  let fail = false
  const base = await fixture(t, async (req, res) => {
    assert.equal(req.url, '/v1/t2a_v2?GroupId=mock-group')
    assert.equal(req.headers.authorization, `Bearer ${SECRET}`)
    const body = await readJson(req)
    assert.equal(body.stream, true)
    assert.equal(body.stream_options.exclude_aggregated_audio, true)
    assert.equal(body.audio_setting.format, 'wav')
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (fail) return res.end(`data: {"base_resp":{"status_code":2056,"status_msg":"Bearer ${SECRET}"}}\n\n`)
    res.write(':ping\r\ndata: {"data":{"audio":"ab')
    setImmediate(() => res.write('cd","status":1}}\r\n\r\n'))
    sendRest = () => res.end('data: {"data":{"audio":"0102","status":1}}\ndata:\n\n'
      + 'data: {"data":{"audio":"abcd0102","status":2}}\n\n')
  })
  const fetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', (url, init) => {
    const parsed = new URL(url)
    assert.equal(parsed.hostname, 'api.minimax.cn')
    return fetch(`${base}${parsed.pathname}${parsed.search}`, init)
  })
  const configured = service({ ttsProvider: 'minimax-cn', ttsApiKey: SECRET, ttsGroupId: 'mock-group', ttsFormat: 'wav' })
  const result = await synthesizeStream(configured, { text: '你好' })
  assert.equal(result.ok, true)
  assert.equal(result.mimeType, 'audio/wav')
  assert.deepEqual((await result.stream.next()).value, Buffer.from('abcd', 'hex'))
  sendRest()
  assert.deepEqual(await collect(result.stream), [Buffer.from('0102', 'hex')])
  fail = true
  const failure = await synthesizeStream(configured, { text: '试音' })
  assert.equal(failure.ok, false)
  assert.match(failure.reason, /2056.*\*\*\*/)
  assert.ok(!JSON.stringify(failure).includes(SECRET))
})

mockTest('OpenAI streams chunks through ServerResponse, rejects mislabeled JSON and handles disconnect', async t => {
  let mode = 'audio'
  let sendRest
  let upstreamClosed
  const upstream = await fixture(t, async (req, res) => {
    assert.equal(req.url, '/v1/audio/speech')
    const body = await readJson(req)
    assert.equal(body.input, '测试')
    assert.equal(body.speed, 1.25)
    assert.equal(body.voice, 'alloy')
    upstreamClosed = once(res, 'close')
    res.writeHead(200, { 'content-type': 'audio/mp3' })
    if (mode === 'json') {
      res.write(' \r\n')
      return setImmediate(() => res.end(JSON.stringify({ error: SECRET })))
    }
    res.write(Buffer.from([0xff, 0xfb]))
    sendRest = () => res.end(Buffer.from([1, 2]))
  })
  let piped
  const configured = openai(upstream)
  const input = { text: '测试', rate: 1.25 }
  const frontend = await fixture(t, (_req, res) => { piped = pipeTtsStream(configured, input, res) })
  const response = await fetch(frontend)
  assert.equal(response.headers.get('content-type'), 'audio/mpeg')
  assert.equal(response.headers.get('content-length'), null)
  const reader = response.body.getReader()
  assert.deepEqual(Buffer.from((await reader.read()).value), Buffer.from([0xff, 0xfb]))
  sendRest()
  assert.deepEqual(Buffer.from((await reader.read()).value), Buffer.from([1, 2]))
  assert.equal((await reader.read()).done, true)
  assert.equal((await piped).ok, true)

  const disconnected = await fetch(frontend)
  await disconnected.body.cancel()
  assert.equal((await piped).ok, false)
  await upstreamClosed

  mode = 'json'
  const failure = await synthesizeStream(configured, input)
  assert.equal(failure.ok, false)
  assert.match(failure.reason, /JSON/)
  assert.ok(!JSON.stringify(failure).includes(SECRET))
})

mockTest('auto honors host priority and falls back before first audio without forwarding credentials', async t => {
  const calls = []
  const base = await fixture(t, async (req, res) => {
    assert.equal(req.headers.authorization, `Bearer ${SECRET}`)
    calls.push('openai')
    await readJson(req)
    res.writeHead(200, { 'content-type': 'audio/mpeg' }).end('{"error":"gateway error"}')
  })
  const ws = await websocket(t, ({ header }, peer) => {
    if (header.action === 'run-task') peer.send({ header: { event: 'task-started' } })
    if (header.action === 'finish-task') {
      peer.send(Buffer.from([1, 2]))
      peer.send({ header: { event: 'task-finished' } })
    }
  }, req => {
    calls.push('dashscope-token-plan')
    assert.equal(req.headers.authorization, `Bearer ${OTHER_SECRET}`)
  })
  rerouteHttps(t, ws, 'token-plan.maas.qianwenaiapi.com')
  let hostOk = false
  const configured = service({ ...openai(base).config, ttsProvider: 'auto' }, {
    credentials: { resolve: () => ({ value: OTHER_SECRET }) },
    textToSpeech: { synthesize() {
      calls.push('host')
      if (!hostOk) throw new Error('host unavailable')
      return { audioBase64: Buffer.from('host audio').toString('base64'), mimeType: 'audio/mpeg' }
    } },
  })
  const result = await synthesizeStream(configured, { text: '回落' })
  assert.equal(result.provider, 'dashscope-token-plan')
  assert.deepEqual(result.attempts.map(item => item.ok), [false, false, true])
  assert.deepEqual(await collect(result.stream), [Buffer.from([1, 2])])
  hostOk = true
  const next = await synthesizeStream(configured, { text: '你好' })
  assert.equal(next.provider, 'host')
  assert.deepEqual(await collect(next.stream), [Buffer.from('host audio')])
  assert.deepEqual(calls, ['host', 'openai', 'dashscope-token-plan', 'host'])
})

for (const model of ['paraformer-realtime-v2', 'qwen3-asr-flash-realtime']) {
  mockTest(`realtime ASR duplex ${model} handles PCM, stash, final, heartbeat and finish-task`, async t => {
    let taskId
    const ws = await websocket(t, (message, peer) => {
      const send = (event, sentence) => peer.send({
        header: { task_id: taskId, event }, payload: { output: { sentence } },
      })
      if (Buffer.isBuffer(message)) {
        assert.deepEqual(message, Buffer.from([1, 2, 3, 4]))
        send('result-generated', { heartbeat: true, text: 'ignore' })
        send('result-generated', { text: '你', stash: { text: '好' }, sentence_end: false, begin_time: 0 })
        return
      }
      if (message.header.action === 'run-task') {
        taskId = message.header.task_id
        assert.equal(message.payload.model, model)
        assert.deepEqual(message.payload.parameters, { format: 'pcm', sample_rate: 16000, language_hints: ['zh'] })
        send('task-started')
      }
      if (message.header.action === 'finish-task') {
        send('result-generated', { text: `你好 ${SECRET}`, sentence_end: true, begin_time: 0, end_time: 420 })
        send('task-finished')
      }
    }, req => assert.equal(req.headers.authorization, `Bearer ${SECRET}`))
    const result = await createRealtimeAsrSession(service({ asrApiKey: SECRET }), {
      model, baseUrl: `${ws}/api-ws/v1/inference`, language: 'zh',
    })
    assert.equal(result.ok, true)
    const reader = result.results[Symbol.asyncIterator]()
    assert.throws(() => result.pushAudio(Buffer.from([0])), /16 位/)
    result.pushAudio(Buffer.from([1, 2, 3, 4]))
    assert.deepEqual((await reader.next()).value, { text: '你好', final: false, beginMs: 0 })
    const done = result.finish()
    assert.equal(result.finish(), done)
    assert.deepEqual((await reader.next()).value, { text: '你好 ***', final: true, beginMs: 0, endMs: 420 })
    assert.equal((await reader.next()).done, true)
    assert.deepEqual(await done, { ok: true })
    assert.throws(() => result.pushAudio(Buffer.from([0, 0])), /未运行/)
  })
}

mockTest('Qwen official realtime endpoint normalizes session events and Base64 PCM', async t => {
  const ws = await websocket(t, (message, peer) => {
    if (message.type === 'session.update') {
      assert.equal(message.session.sample_rate, 16000)
      assert.equal(message.session.turn_detection.type, 'server_vad')
      peer.send({ type: 'session.updated' })
    }
    if (message.type === 'input_audio_buffer.append') {
      assert.equal(message.audio, 'AAE=')
      peer.send({ type: 'conversation.item.input_audio_transcription.text', text: '你', stash: '好' })
    }
    if (message.type === 'session.finish') {
      peer.send({ type: 'conversation.item.input_audio_transcription.completed', transcript: '你好！' })
      peer.send({ type: 'session.finished' })
    }
  }, req => {
    assert.equal(req.headers['openai-beta'], 'realtime=v1')
    assert.equal(req.url, '/api-ws/v1/realtime?model=qwen3-asr-flash-realtime')
  })
  const session = await createRealtimeAsrSession(service({ asrApiKey: SECRET }), {
    baseUrl: ws, model: 'qwen3-asr-flash-realtime',
  })
  assert.equal(session.ok, true)
  const results = session.results[Symbol.asyncIterator]()
  session.pushAudio(Buffer.from([0, 1]))
  assert.deepEqual((await results.next()).value, { final: false, text: '你好' })
  const done = session.finish()
  assert.deepEqual((await results.next()).value, { final: true, text: '你好！' })
  assert.deepEqual(await done, { ok: true })
})

mockTest('ASR redacts failed starts and closes a running session on abort', async t => {
  let reject = true
  let closed
  const ws = await websocket(t, (message, peer) => {
    if (message.header?.action !== 'run-task') return
    closed = peer.closed
    peer.send({ header: {
      event: reject ? 'task-failed' : 'task-started',
      error_code: 'Unauthorized', error_message: SECRET,
    } })
  })
  const configured = service({ asrApiKey: SECRET })
  const result = await createRealtimeAsrSession(configured, { baseUrl: ws })
  assert.equal(result.ok, false)
  assert.match(result.reason, /Unauthorized.*\*\*\*/)
  assert.ok(result.hint)
  reject = false
  const controller = new AbortController()
  const session = await createRealtimeAsrSession(configured, { baseUrl: ws, signal: controller.signal })
  controller.abort(new Error(SECRET))
  assert.equal((await session.done).ok, false)
  await closed
})

mockTest('single-segment ASR handles native Qwen sync and async Paraformer and SenseVoice results', async t => {
  const submits = []
  const polls = new Map()
  const base = await fixture(t, async (req, res) => {
    if (req.url === '/result.json') {
      assert.equal(req.headers.authorization, undefined)
      return json(res, { transcripts: [{ text: '录音文件' }] })
    }
    assert.equal(req.headers.authorization, `Bearer ${SECRET}`)
    if (req.url.startsWith('/api/v1/tasks/')) {
      const task = req.url.split('/').at(-1)
      if (!polls.has(task)) {
        polls.set(task, true)
        return json(res, { output: { task_status: 'RUNNING' } })
      }
      return json(res, { output: { task_status: 'SUCCEEDED', results: [{ transcription_url: `${base}/result.json` }] } })
    }
    const body = await readJson(req)
    if (req.url.endsWith('/multimodal-generation/generation')) {
      assert.equal(body.model, 'qwen3-asr-flash')
      if (body.parameters.asr_options.language === 'en') return json(res, { code: 'Rejected', message: SECRET }, 401)
      assert.equal(body.input.messages[0].content[0].audio, 'data:audio/wav;base64,AAE=')
      return json(res, { output: { choices: [{ message: { content: [{ text: `你好 ${SECRET}` }] } }] } })
    }
    assert.equal(req.url, '/api/v1/services/audio/asr/transcription')
    assert.equal(req.headers['x-dashscope-async'], 'enable')
    assert.deepEqual(body.input.file_urls, ['https://example.test/audio.wav'])
    submits.push(body.model)
    return json(res, { output: { task_id: body.model, task_status: 'PENDING' } })
  })
  const configured = service({ asrApiKey: SECRET })
  const input = { dataBase64: 'AAE=', mimeType: 'audio/wav' }
  assert.equal((await transcribeDashScopeSegment(configured, input, { baseUrl: base })).text, '你好 ***')
  const failed = await transcribeDashScopeSegment(configured, input, { baseUrl: base, language: 'en' })
  assert.equal(failed.ok, false)
  assert.match(failed.reason, /401.*\*\*\*/)
  assert.ok(failed.hint)
  const files = await Promise.all(['paraformer-v2', 'sensevoice-v1'].map(model =>
    transcribeDashScopeSegment(configured, { audioUrl: 'https://example.test/audio.wav' }, { baseUrl: base, model })))
  assert.deepEqual(files.map(item => item.text), ['录音文件', '录音文件'])
  assert.deepEqual(submits.sort(), ['paraformer-v2', 'sensevoice-v1'])
  const missing = await transcribeDashScopeSegment(configured, input, { baseUrl: base, model: 'sensevoice-v1' })
  assert.equal(missing.ok, false)
  assert.ok(missing.hint)
})

mockTest('OpenAI probe caches /models for 60s, invalidates on key rotation and redacts failures', async t => {
  let count = 0
  const base = await fixture(t, (req, res) => {
    assert.equal(req.url, '/v1/models')
    count++
    if (req.headers.authorization === `Bearer ${OTHER_SECRET}`) return json(res, { message: OTHER_SECRET }, 401)
    json(res, { data: [{ id: 'audio-tts' }] })
  })
  const config = openai(base)
  const options = { kind: 'tts', model: 'audio-tts' }
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const first = await probeVoiceEndpoint(config, options)
  assert.equal(first.ok, true)
  assert.equal(first.modelAvailable, true)
  assert.equal(first.cached, false)
  first.models.push('caller mutation')
  now += 59_999
  const hit = await probeVoiceEndpoint(config, options)
  assert.equal(hit.cached, true)
  assert.deepEqual(hit.models, ['audio-tts'])
  assert.equal(count, 1)
  now += 2
  assert.equal((await probeVoiceEndpoint(config, options)).cached, false)
  assert.equal(count, 2)
  const missing = await probeVoiceEndpoint(config, { ...options, model: 'missing' })
  assert.equal(missing.modelAvailable, false)
  config.config.ttsApiKey = OTHER_SECRET
  const badKey = await probeVoiceEndpoint(config, options)
  assert.equal(badKey.ok, false)
  assert.match(badKey.reason, /401.*\*\*\*/)
  assert.ok(!JSON.stringify(badKey).includes(OTHER_SECRET))
  assert.equal(count, 4)
})

mockTest('Token Plan probe uses native audio paths and identifies unsupported compatible-mode and models', async t => {
  let heads = 0
  const base = await fixture(t, (req, res) => {
    assert.equal(req.method, 'HEAD')
    assert.equal(req.url, '/api/v1/services/aigc/multimodal-generation/generation')
    heads++
    res.writeHead(405).end()
  })
  const configured = service({ asrProvider: 'qwen-token-plan', asrApiKey: SECRET })
  const native = await probeVoiceEndpoint(configured, { kind: 'asr', baseUrl: base })
  assert.equal(native.reachable, true)
  assert.equal(native.modelAvailable, null)
  assert.equal(heads, 1)
  const compatible = await probeVoiceEndpoint(configured, { kind: 'asr', baseUrl: `${base}/compatible-mode/v1` })
  assert.match(compatible.reason, /未开放音频/)
  const unsupported = await probeVoiceEndpoint(configured, { kind: 'asr', baseUrl: base, model: 'qwen3-asr-flash' })
  assert.equal(unsupported.modelAvailable, false)
  assert.equal(heads, 1)

  let upgrades = 0
  const ws = await websocket(t, () => assert.fail('探测不提交合成任务'), () => upgrades++)
  const tts = service({ ttsProvider: 'dashscope-token-plan', ttsApiKey: SECRET })
  const options = { kind: 'tts', baseUrl: `${ws}/api-ws/v1/inference` }
  assert.equal((await probeVoiceEndpoint(tts, options)).reachable, true)
  assert.equal((await probeVoiceEndpoint(tts, options)).cached, true)
  assert.equal(upgrades, 1)
})

test('probe aborts a stalled endpoint within its six-second deadline', { timeout: 8500 }, async t => {
  let closed
  const base = await fixture(t, (_req, res) => { closed = once(res, 'close') })
  const before = performance.now()
  const timedOut = await probeVoiceEndpoint(openai(base), { kind: 'tts' })
  assert.equal(timedOut.ok, false)
  assert.match(timedOut.reason, /6 秒/)
  assert.ok(performance.now() - before < 7500)
  await closed
})

test('telemetry filters private data, aggregates by session, and caps the in-memory ring at 200', () => {
  const telemetry = createVoiceTelemetry({ maxEntries: 2 })
  telemetry.record({ kind: 'tts', sessionId: 'old', ok: false, chars: 900 })
  telemetry.record({
    kind: 'tts', sessionId: 's1', provider: 'openai', model: 'tts-1', voice: 'alloy',
    firstByteMs: 20, chars: 12, ok: true, audioBytes: 102, apiKey: SECRET, text: '隐私问题',
  })
  telemetry.record({
    kind: 'asr', sessionId: 's2', model: OTHER_SECRET, firstByteMs: 100, chars: 3,
    reason: `HTTP 401 Bearer ${SECRET}：候选人隐私原文`, fallbackUsed: true,
  })
  assert.deepEqual(telemetry.summary(), {
    total: 2, successes: 1, successRate: 0.5, p50FirstByteMs: 20, p95FirstByteMs: 100, chars: 15, audioBytes: 102,
  })
  assert.equal(telemetry.summary('s1').successRate, 1)
  assert.equal(telemetry.summary('s2').chars, 3)
  assert.equal(telemetry.summary('old').total, 0)
  assert.equal(telemetry.entries('s2')[0].reason, 'authentication')
  assert.doesNotMatch(JSON.stringify(telemetry.entries()), /隐私|sk-wp23/)
  telemetry.entries()[0].chars = 0
  assert.equal(telemetry.summary('s1').chars, 12)
  const capped = createVoiceTelemetry({ maxEntries: 300 })
  for (let i = 0; i < 210; i++) capped.record({ kind: 'tts', at: i })
  assert.equal(capped.entries().length, 200)
  assert.equal(capped.entries()[0].at, 10)
  assert.equal(capped.summary().p50FirstByteMs, null)
})

mockTest('custom voice registrations are model-scoped, atomic, and store only binding metadata', async t => {
  const root = await mkdtemp(resolve('.voice-stream-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const configured = { effectiveRoot: async () => root }
  const manage = options => manageCustomVoices(configured, options)
  const entries = [
    { model: 'cosyvoice-v3-flash', voiceId: 'custom-shared', type: 'clone' },
    { model: 'cosyvoice-v3-plus', voiceId: 'custom-shared', type: 'design' },
  ]
  assert.deepEqual(await manage(), { ok: true, voices: [] })
  const registered = await Promise.all(entries.map(entry => manage({
    ...entry, action: 'register', sampleAudio: 'private sample', designPrompt: 'private prompt', apiKey: SECRET,
  })))
  assert.ok(registered.every(item => item.ok))
  const file = join(root, 'voices', 'custom-voices.json')
  const persisted = await readFile(file, 'utf8')
  assert.deepEqual(JSON.parse(persisted).sort((a, b) => a.model.localeCompare(b.model)), entries)
  assert.doesNotMatch(persisted, /private|sk-wp23|sampleAudio/)
  assert.deepEqual((await manage({ model: entries[0].model })).voices, [entries[0]])
  assert.equal((await manage({ action: 'delete', voiceId: 'custom-shared' })).ok, false)
  assert.equal((await manage({ action: 'delete', ...entries[0] })).deleted, true)
  assert.equal((await manage({ action: 'delete', ...entries[0] })).deleted, false)
  assert.deepEqual((await manage()).voices, [entries[1]])
  await writeFile(file, '{invalid')
  assert.equal((await manage({ action: 'register', ...entries[0] })).ok, false)
  assert.equal(await readFile(file, 'utf8'), '{invalid')
})
