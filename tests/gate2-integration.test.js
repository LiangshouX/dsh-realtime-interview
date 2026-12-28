import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { deflateRawSync } from 'node:zlib'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InterviewService } from '../src/host/service.js'
import { registerApi } from '../src/host/api.js'
import { registerTools } from '../src/host/tools.js'
import { BUNDLE_DEFAULTS } from '../src/host/paths.js'

/** CRC32 helper for constructing an in-memory .yxavatar ZIP archive. */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ ((crc & 1) === 0 ? 0 : 0xedb88320)
  }
  return crc >>> 0
})

function crc32(buf) {
  let crc = 0xffffffff
  for (const byte of buf) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}

function buildZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8')
    const compressed = deflateRawSync(rawBuf)
    const checksum = crc32(rawBuf)

    const local = Buffer.alloc(30 + nameBuf.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8
    local.writeUInt16LE(8, 8) // deflate
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(rawBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(local, 30)
    locals.push(local, compressed)

    const central = Buffer.alloc(46 + nameBuf.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(rawBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)
    centrals.push(central)

    offset += local.length + compressed.length
  }
  const centralBuf = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  const count = Object.keys(entries).length
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(count, 8)
  end.writeUInt16LE(count, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, end])
}

/** Spin up an isolated temp environment with a live loopback HTTP server mounting `registerApi` + `registerTools`. */
async function withGate2Server(options, run) {
  const profileDir = await mkdtemp(join(tmpdir(), 'dsh-gate2-profile-'))
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'dsh-gate2-root-'))
  const prevProfile = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = profileDir

  let apiHandler
  const disposers = []
  const tools = new Map()
  const extraServices = options?.services ?? {}
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    get(name) {
      return extraServices[name]
    },
    webServer: {
      register(spec) {
        apiHandler = spec.handler
        return () => { apiHandler = undefined }
      },
    },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }

  const service = new InterviewService({
    config: { ...BUNDLE_DEFAULTS, workspaceRoot, ...(options?.config ?? {}) },
    ctx,
  })
  registerApi(ctx, service)
  const disposeTools = registerTools(ctx, service)

  const server = createServer((req, res) => {
    if (!apiHandler) {
      res.writeHead(503).end()
      return
    }
    Promise.resolve(apiHandler(req, res)).catch(err => {
      if (!res.headersSent) res.writeHead(500).end(err?.message ?? 'error')
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`

  try {
    return await run({ service, tools, baseUrl, port, workspaceRoot })
  } finally {
    service.events.closeAll()
    disposeTools()
    for (const dispose of disposers.reverse()) dispose()
    await new Promise(resolve => server.close(resolve))
    if (prevProfile === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = prevProfile
    await rm(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
    await rm(workspaceRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  }
}

function parseSseFrames(text) {
  const frames = []
  for (const block of text.split('\n\n')) {
    const lines = block.split('\n').filter(line => line !== '' && !line.startsWith(':'))
    if (lines.length === 0) continue
    const item = {}
    for (const line of lines) {
      if (line.startsWith('id: ')) item.id = line.slice(4)
      else if (line.startsWith('event: ')) item.event = line.slice(7)
      else if (line.startsWith('data: ')) item.data = JSON.parse(line.slice(6))
    }
    if (item.event) frames.push(item)
  }
  return frames
}

test('Gate 2 端到端：SSE 实时流、Last-Event-ID 断线重放、afterSeq 增量转录与录制时间偏移', async () => {
  await withGate2Server({}, async ({ baseUrl }) => {
    const createdRes = await fetch(`${baseUrl}/interviewer/api/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'SSE 集成场' }),
    })
    const created = await createdRes.json()
    assert.equal(created.ok, true)
    const sessionId = created.data.session.id

    // 打开长连接 SSE 订阅
    const abort1 = new AbortController()
    const sseRes1 = await fetch(`${baseUrl}/interviewer/api/sessions/${sessionId}/events`, {
      signal: abort1.signal,
    })
    assert.equal(sseRes1.status, 200)
    assert.match(sseRes1.headers.get('content-type') ?? '', /text\/event-stream/)

    const reader1 = sseRes1.body.getReader()
    const decoder = new TextDecoder()
    let raw1 = ''
    const waitFrames = async (predicate, timeoutMs = 3000) => {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const parsed = parseSseFrames(raw1)
        if (predicate(parsed)) return parsed
        const { value, done } = await reader1.read()
        if (done) break
        raw1 += decoder.decode(value, { stream: true })
      }
      return parseSseFrames(raw1)
    }

    const initialFrames = await waitFrames(frames => frames.some(f => f.event === 'connected'))
    assert.equal(initialFrames[0].event, 'connected')

    // 开启连续录制 → 锚定 recordingStartedAt，并发出 recording.updated
    const recStart = await (await fetch(`${baseUrl}/interviewer/api/sessions/${sessionId}/recording/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'audio', tag: 'gate2' }),
    })).json()
    assert.equal(recStart.ok, true)
    assert.ok(recStart.data.recordingStartedAt > 0)

    // 写入两轮对话 → SSE 实时收到 turn.appended，且带 seq 与 offsetMs
    await fetch(`${baseUrl}/interviewer/api/sessions/${sessionId}/turn`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'interviewer', text: '请讲一下分布式锁的续期机制' }),
    })
    await fetch(`${baseUrl}/interviewer/api/sessions/${sessionId}/turn`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'candidate', text: '看门狗线程定时续约并校验 owner token' }),
    })

    const liveFrames = await waitFrames(
      frames => frames.filter(f => f.event === 'turn.appended').length >= 2,
    )
    const turnFrames = liveFrames.filter(f => f.event === 'turn.appended')
    assert.equal(turnFrames.length, 2)
    assert.equal(turnFrames[0].data.turn.seq, 1)
    assert.equal(turnFrames[1].data.turn.seq, 2)
    assert.equal(typeof turnFrames[0].data.turn.offsetMs, 'number')
    const firstTurnEventId = turnFrames[0].id
    abort1.abort()

    // afterSeq=1 增量拉取只返回 seq=2 的新增行，且统计仍反映全量 2 轮
    const deltaState = await (await fetch(`${baseUrl}/interviewer/api/sessions/${sessionId}?afterSeq=1`)).json()
    assert.equal(deltaState.ok, true)
    assert.equal(deltaState.data.transcriptIncremental, true)
    assert.equal(deltaState.data.transcriptTotal, 2)
    assert.equal(deltaState.data.transcript.length, 1)
    assert.equal(deltaState.data.transcript[0].seq, 2)
    assert.equal(deltaState.data.stats.asked, 1)
    assert.equal(deltaState.data.stats.answered, 1)

    // 断线后带 Last-Event-ID 重连，应自动补发 id > firstTurnEventId 的事件
    const abort2 = new AbortController()
    const sseRes2 = await fetch(`${baseUrl}/interviewer/api/sessions/${sessionId}/events`, {
      headers: { 'Last-Event-ID': firstTurnEventId },
      signal: abort2.signal,
    })
    const reader2 = sseRes2.body.getReader()
    let raw2 = ''
    while (!parseSseFrames(raw2).some(f => f.event === 'turn.appended')) {
      const { value, done } = await reader2.read()
      if (done) break
      raw2 += decoder.decode(value, { stream: true })
    }
    abort2.abort()
    const replayed = parseSseFrames(raw2).filter(f => f.event === 'turn.appended')
    assert.equal(replayed.length, 1)
    assert.equal(replayed[0].data.turn.seq, 2)
  })
})

test('Gate 2 端到端：HTTP Range 音视频流回放（200 / 206 / 416 / HEAD / 跨端口 Referer 拦截）', async () => {
  await withGate2Server({}, async ({ baseUrl, service }) => {
    const session = await service.createSession({ title: '媒体回放场' })
    const sampleBytes = Buffer.from('0123456789ABCDEF-WEBM-AUDIO-PAYLOAD', 'utf8')
    const saved = await service.saveRecording(session.id, {
      kind: 'audio',
      filename: 'clip.webm',
      mimeType: 'audio/webm',
      dataBase64: sampleBytes.toString('base64'),
    })

    const mediaUrl = `${baseUrl}/interviewer/media/${session.id}/${saved.name}`

    // 1) HEAD 返回完整字节长度与 accept-ranges
    const headRes = await fetch(mediaUrl, { method: 'HEAD' })
    assert.equal(headRes.status, 200)
    assert.equal(headRes.headers.get('accept-ranges'), 'bytes')
    assert.equal(Number(headRes.headers.get('content-length')), sampleBytes.length)

    // 2) Range 请求返回 206 Partial Content 与精确区间字节
    const partialRes = await fetch(mediaUrl, {
      headers: { Range: 'bytes=4-9' },
    })
    assert.equal(partialRes.status, 206)
    assert.equal(partialRes.headers.get('content-range'), `bytes 4-9/${sampleBytes.length}`)
    const slice = Buffer.from(await partialRes.arrayBuffer()).toString('utf8')
    assert.equal(slice, '456789')

    // 3) 越界 Range 返回 416
    const badRange = await fetch(mediaUrl, {
      headers: { Range: 'bytes=999-1200' },
    })
    assert.equal(badRange.status, 416)

    // 4) 跨端口 Referer 盗链拦截返回 403
    const crossPort = await fetch(mediaUrl, {
      headers: { Referer: 'http://127.0.0.1:9999/evil.html' },
    })
    assert.equal(crossPort.status, 403)
  })
})

test('Gate 2 端到端：流式 TTS (/api/tts/stream)、单场音色覆盖、端点预探测、遥测统计与自定义音色注册', async () => {
  let modelsHits = 0
  let lastSpeechBody = null
  const mockTtsServer = createServer(async (req, res) => {
    if (req.url === '/v1/models' && req.method === 'GET') {
      modelsHits += 1
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'tts-1-hd' }, { id: 'cosyvoice-custom' }] }))
      return
    }
    if (req.url === '/v1/audio/speech' && req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      lastSpeechBody = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      res.writeHead(200, { 'content-type': 'audio/mpeg' })
      res.write(Buffer.from([0x49, 0x44, 0x33, 0x04]))
      res.end(Buffer.from([0x00, 0x01, 0x02, 0x03]))
      return
    }
    res.writeHead(404).end()
  })
  await new Promise(resolve => mockTtsServer.listen(0, '127.0.0.1', resolve))
  const mockBaseUrl = `http://127.0.0.1:${mockTtsServer.address().port}/v1`

  try {
    await withGate2Server({
      config: {
        ttsProvider: 'openai',
        ttsBaseUrl: mockBaseUrl,
        ttsApiKey: 'sk-test-gate2-secret',
        ttsModel: 'tts-1-hd',
        ttsVoice: 'alloy',
      },
    }, async ({ baseUrl, service }) => {
      // 1) 非计费预探测 + 60s 缓存命中
      const probe1 = await (await fetch(`${baseUrl}/interviewer/api/voice/probe?kind=tts`)).json()
      assert.equal(probe1.ok, true)
      assert.equal(probe1.data.ok, true)
      assert.equal(probe1.data.modelAvailable, true)
      assert.equal(probe1.data.cached, false)

      const probe2 = await (await fetch(`${baseUrl}/interviewer/api/voice/probe?kind=tts`)).json()
      assert.equal(probe2.data.cached, true)
      assert.equal(modelsHits, 1, '60s 内的重复探测必须走缓存')

      // 2) 单场 voicePrefs 覆盖全局音色与语速，走 /api/tts/stream 二进制音频流输出
      const session = await service.createSession({
        title: '流式语音场',
        voicePrefs: { ttsVoice: 'nova', ttsRate: 1.25 },
      })
      const streamRes = await fetch(`${baseUrl}/interviewer/api/tts/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: '你好，请做一个简短自我介绍。', sessionId: session.id }),
      })
      assert.equal(streamRes.status, 200)
      assert.equal(streamRes.headers.get('content-type'), 'audio/mpeg')
      const audioBuf = Buffer.from(await streamRes.arrayBuffer())
      assert.equal(audioBuf.length, 8)
      assert.equal(lastSpeechBody.voice, 'nova', '单场 voicePrefs.ttsVoice 必须生效')
      assert.equal(lastSpeechBody.speed, 1.25, '单场 voicePrefs.ttsRate 必须生效')

      // 3) 语音遥测自动记录首包耗时与成功率
      const telemetry = await (await fetch(`${baseUrl}/interviewer/api/voice/telemetry?session=${session.id}`)).json()
      assert.equal(telemetry.ok, true)
      assert.equal(telemetry.data.summary.total, 1)
      assert.equal(telemetry.data.summary.successes, 1)
      assert.equal(telemetry.data.summary.audioBytes, 8)
      assert.equal(typeof telemetry.data.entries[0].firstByteMs, 'number')

      // 4) 自定义音色注册表增删查
      const reg = await (await fetch(`${baseUrl}/interviewer/api/voice/custom-voices`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'register', model: 'cosyvoice-v3-plus', voiceId: 'my_interviewer_v1', type: 'clone' }),
      })).json()
      assert.equal(reg.ok, true)
      assert.equal(reg.data.ok, true)

      const listed = await (await fetch(`${baseUrl}/interviewer/api/voice/custom-voices`)).json()
      assert.equal(listed.data.voices.length, 1)
      assert.equal(listed.data.voices[0].voiceId, 'my_interviewer_v1')

      const deleted = await (await fetch(`${baseUrl}/interviewer/api/voice/custom-voices`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'delete', voiceId: 'my_interviewer_v1', model: 'cosyvoice-v3-plus' }),
      })).json()
      assert.equal(deleted.data.deleted, true)
    })
  } finally {
    await new Promise(resolve => mockTtsServer.close(resolve))
  }
})

test('Gate 2 端到端：自定义 .yxavatar 形象包导入、静态资源 ETag 服务、设置选用与删除保护', async () => {
  await withGate2Server({}, async ({ baseUrl }) => {
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    )
    const zip = buildZip({
      'mentor/avatar.json': JSON.stringify({ id: 'tech-lead', name: '技术总监形象' }),
      'mentor/rig.json': JSON.stringify({ version: 1, bones: [] }),
      'mentor/built/layers.json': JSON.stringify({ layers: [] }),
      'mentor/built/base.png': png1x1,
    })

    const imported = await (await fetch(`${baseUrl}/interviewer/api/avatars/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ filename: 'mentor.yxavatar', dataBase64: zip.toString('base64') }),
    })).json()
    assert.equal(imported.ok, true)
    assert.equal(imported.data.avatar.id, 'tech-lead')
    assert.equal(imported.data.avatar.source, 'custom')

    // 静态资源路由可直接读取导入的工作区形象，且支持 ETag 304
    const assetRes = await fetch(`${baseUrl}/interviewer/avatar/asset/avatar/tech-lead/avatar.json`)
    assert.equal(assetRes.status, 200)
    const etag = assetRes.headers.get('etag')
    assert.ok(etag)
    const cachedRes = await fetch(`${baseUrl}/interviewer/avatar/asset/avatar/tech-lead/avatar.json`, {
      headers: { 'If-None-Match': etag },
    })
    assert.equal(cachedRes.status, 304)

    // 面板设置可选用该自定义形象
    const setStyle = await (await fetch(`${baseUrl}/interviewer/api/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ interviewerStyle: 'tech-lead' }),
    })).json()
    assert.equal(setStyle.data.applied.interviewerStyle, 'tech-lead')

    // 预置形象受保护不可删
    const refuseBundled = await (await fetch(`${baseUrl}/interviewer/api/avatars/interviewer/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })).json()
    assert.equal(refuseBundled.ok, false)

    // 删除自定义形象后自动回退默认形象
    const delCustom = await (await fetch(`${baseUrl}/interviewer/api/avatars/tech-lead/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })).json()
    assert.equal(delCustom.ok, true)
    assert.equal(delCustom.data.deleted, true)
    assert.equal(delCustom.data.selected, 'interviewer')
  })
})

test('Gate 2 端到端：现场演算板、二面多轮递进继承、难度/风格/英文指令块与按角色模型路由', async () => {
  const creates = []
  const prompts = []
  const modelChanges = []
  let seq = 0
  const services = {
    llm: {
      async listModels() {
        return [
          { id: 'deepseek-chat', name: 'DeepSeek V3', supportsTools: true },
          { id: 'deepseek-reasoner-pro', name: 'DeepSeek R1 Pro', supportsTools: true },
          { id: 'plain-completion-no-tools', name: 'NoTools', supportsTools: false },
        ]
      },
    },
    sessionController: {
      async create(req) {
        seq += 1
        creates.push(req)
        return { sessionId: `host-routed-${seq}` }
      },
      async setModel(req) {
        modelChanges.push(req)
        return { ok: true }
      },
      async prompt(req) {
        prompts.push(req)
        return { accepted: true }
      },
      async state() {
        return { running: true, queue: [] }
      },
    },
  }

  await withGate2Server({
    config: {
      prepareModel: 'deepseek-reasoner-pro',
      liveModel: 'deepseek-chat',
    },
    services,
  }, async ({ baseUrl, service, tools }) => {
    // 1) 模型目录探测与无工具模型告警标记
    const catalog = await (await fetch(`${baseUrl}/interviewer/api/agent/models`)).json()
    assert.equal(catalog.ok, true)
    assert.equal(catalog.data.models.length, 3)
    const noTools = catalog.data.models.find(m => m.id === 'plain-completion-no-tools')
    assert.match(noTools.warning, /不支持工具调用/)
    assert.equal(catalog.data.roles.prepare.model, 'deepseek-reasoner-pro')
    assert.equal(catalog.data.roles.live.model, 'deepseek-chat')

    // 2) 一面落盘简历、JD、未覆盖考点与总结报告
    const round1 = await tools.get('interview_prepare').execute({
      company: 'Stripe',
      position: 'Staff Backend Engineer',
      level: 'senior',
      style: 'standard',
      language: 'en',
      resumeText: 'Built global payment ledger handling 50k TPS.',
      jdText: 'Design multi-region strongly consistent payment systems.',
    })
    assert.equal(round1.roundIndex, 1)
    assert.equal(round1.language, 'en')

    await service.saveChecklist(round1.sessionId, [
      { id: 'c1', topic: 'Idempotency key storage', level: 'core', probed: true, note: 'Solid Redis + Postgres fencing' },
      { id: 'c2', topic: 'Cross-region clock skew & Spanner TrueTime', level: 'deep', probed: false },
    ])
    await service.saveReport(round1.sessionId, '# Round 1 Summary\nStrong fundamentals; multi-region failover not yet probed.')

    // 3) 基于 parentSessionId 开启第 2 面（升级为 staff + stress），自动继承简历与 JD
    const round2 = await tools.get('interview_prepare').execute({
      parentSessionId: round1.sessionId,
      level: 'staff',
      style: 'stress',
    })
    assert.equal(round2.roundIndex, 2)
    assert.equal(round2.parentSessionId, round1.sessionId)
    assert.equal(round2.company, 'Stripe')
    assert.equal(round2.language, 'en')
    assert.ok(round2.resumeChars > 0, '二面应自动继承一面简历快照')
    assert.ok(round2.jdChars > 0, '二面应自动继承一面 JD 快照')

    // 4) 写入现场演算板代码（HTTP API + 工具均可读写）
    const savedPad = await (await fetch(`${baseUrl}/interviewer/api/sessions/${round2.sessionId}/scratchpad`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        language: 'sql',
        text: 'SELECT account_id, SUM(amount) FROM ledger_entries GROUP BY account_id FOR UPDATE;',
      }),
    })).json()
    assert.equal(savedPad.ok, true)
    assert.equal(savedPad.data.scratchpad.language, 'sql')

    const readPadTool = await tools.get('interview_scratchpad').execute({ sessionId: round2.sessionId })
    assert.match(readPadTool.scratchpad.text, /ledger_entries/)

    // 5) 准备阶段派活走 prepareModel，面试阶段派活走 liveModel，且 prompt 注入规格块 + 一面摘要 + 演算板证据
    await service.requestAgentChecklist(round2.sessionId)
    assert.equal(creates[0].model, 'deepseek-reasoner-pro')
    const prepPrompt = prompts[0].content[0].text
    assert.match(prepPrompt, /\[本场面试规格\]/)
    assert.match(prepPrompt, /职级难度：staff/)
    assert.match(prepPrompt, /面试官风格：stress/)
    assert.match(prepPrompt, /Use English throughout/)
    assert.match(prepPrompt, /第 2 面/)
    assert.match(prepPrompt, /Round 1 Summary/)
    assert.match(prepPrompt, /Cross-region clock skew/)

    await service.startSession(round2.sessionId)
    await service.lastDispatch
    assert.equal(creates[1].model, 'deepseek-chat')
    assert.ok(modelChanges.length >= 2)
    const livePrompt = prompts[1].content[0].text
    assert.match(livePrompt, /现场演算板/)
    assert.match(livePrompt, /SELECT account_id/)
  })
})
