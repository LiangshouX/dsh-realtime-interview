/**
 * Gate 3 end-to-end integration tests:
 *  - HTTP `/interviewer/api/asr/realtime/*` relay lifecycle (open -> push partial/final -> finish -> expired)
 *  - Settings & provider gates (`asrRealtime: false` and non-DashScope `asrProvider`)
 *  - `abort` idempotency & teardown `closeAll()`
 *  - Bundle assembly smoke with `85-diagnostics.js` (`DiagnosticsPanel`) and `86-scratchpad.js` (`ScratchpadDrawer`)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InterviewService } from '../src/host/service.js'
import { registerApi } from '../src/host/api.js'

/** Spin up a loopback HTTP server wrapping `registerApi` and `InterviewService`. */
async function createLiveHarness(configOverrides = {}) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-gate3-'))
  const prevProfileDir = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = root
  let routeHandler
  const disposers = []
  const ctx = {
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
      return cleanup
    },
    webServer: {
      register(entry) {
        routeHandler = entry.handler
        return () => { routeHandler = undefined }
      },
    },
    get() {
      return undefined
    },
  }

  const service = new InterviewService({
    ctx,
    config: {
      workspaceRoot: root,
      ...configOverrides,
    },
  })
  registerApi(ctx, service)

  const server = http.createServer((req, res) => {
    if (!routeHandler) {
      res.writeHead(503)
      res.end('unmounted')
      return
    }
    void routeHandler(req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

  const postJson = async (path, body = {}) => {
    const response = await fetch(`${baseUrl}/interviewer/api/${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
      },
      body: JSON.stringify(body),
    })
    const json = await response.json()
    return { status: response.status, json }
  }

  const close = async () => {
    service.events?.closeAll?.()
    service.realtimeAsr?.closeAll?.()
    await service.camera.stopAndWait()
    for (const dispose of disposers.splice(0)) {
      try { dispose() } catch { /* ignore */ }
    }
    await new Promise(resolve => server.close(resolve))
    if (prevProfileDir === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = prevProfileDir
    await rm(root, { recursive: true, force: true })
  }

  return { root, service, baseUrl, postJson, close }
}

test('Gate 3: /interviewer/api/asr/realtime/* 支持 open -> audio 捎回 partial/final -> finish 冲刷全链路', async () => {
  const harness = await createLiveHarness()
  try {
    const pushedBytes = []
    let aborted = false
    let controllerRef
    let resolveDone

    harness.service.openRealtimeAsr = async options => {
      assert.equal(options.language, 'zh')
      const results = new ReadableStream({
        start(controller) {
          controllerRef = controller
        },
      })
      const done = new Promise(resolve => {
        resolveDone = resolve
      })
      return {
        ok: true,
        provider: 'dashscope',
        model: 'qwen3-asr-flash-realtime',
        results,
        done,
        pushAudio(pcm) {
          pushedBytes.push(Buffer.from(pcm))
          if (pushedBytes.length === 1) {
            controllerRef.enqueue({ text: '我在恒信', final: false })
            controllerRef.enqueue({ text: '我在恒信银行负责', final: false })
          } else if (pushedBytes.length === 2) {
            controllerRef.enqueue({ text: '我在恒信银行负责清结算系统。', final: true, beginMs: 0, endMs: 1800 })
            controllerRef.enqueue({ text: '日终批处理', final: false })
          }
        },
        async finish() {
          controllerRef.enqueue({ text: '日终批处理两百万笔。', final: true, beginMs: 1800, endMs: 3200 })
          controllerRef.close()
          resolveDone({ ok: true })
          return { ok: true }
        },
        abort() {
          aborted = true
          try { controllerRef.close() } catch { /* ignore */ }
          resolveDone({ ok: true })
        },
      }
    }

    const opened = await harness.postJson('asr/realtime/open', { language: 'zh' })
    assert.equal(opened.status, 200)
    assert.equal(opened.json.ok, true)
    assert.equal(opened.json.data.ok, true)
    const { streamId, provider, model } = opened.json.data
    assert.match(streamId, /^[0-9a-f]{32}$/)
    assert.equal(provider, 'dashscope')
    assert.equal(model, 'qwen3-asr-flash-realtime')

    const chunk1 = Buffer.alloc(640, 1).toString('base64')
    // push1 入队两条 partial -> push2 捎回合并后的最新 partial 并入队第 1 句 final + 新 partial -> push3 捎回第 1 句 final + 新 partial
    const push1 = await harness.postJson(`asr/realtime/${streamId}/audio`, { pcmBase64: chunk1 })
    await new Promise(resolve => setTimeout(resolve, 15))
    const push2 = await harness.postJson(`asr/realtime/${streamId}/audio`, { pcmBase64: chunk1 })
    await new Promise(resolve => setTimeout(resolve, 15))
    const push3 = await harness.postJson(`asr/realtime/${streamId}/audio`, { pcmBase64: chunk1 })

    assert.equal(push1.json.data.ok, true)
    assert.equal(push2.json.data.ok, true)
    assert.equal(push3.json.data.ok, true)
    const combinedMid = [
      ...push1.json.data.results,
      ...push2.json.data.results,
      ...push3.json.data.results,
    ]
    // push1 的两条 partial 已被合并为最新一条「我在恒信银行负责」，不得残留旧 partial「我在恒信」
    assert.equal(combinedMid.some(item => item.text === '我在恒信'), false)
    assert.equal(combinedMid.some(item => item.final === false && item.text === '我在恒信银行负责'), true)
    // 第一句 final 已随 push3 捎回
    assert.equal(
      combinedMid.some(item => item.final === true && item.text === '我在恒信银行负责清结算系统。'),
      true,
    )

    // 非法奇数长度 PCM 块被拒绝，但流继续存活
    const oddPush = await harness.postJson(`asr/realtime/${streamId}/audio`, {
      pcmBase64: Buffer.alloc(3, 2).toString('base64'),
    })
    assert.equal(oddPush.json.data.ok, false)
    assert.equal(harness.service.realtimeAsr.size(), 1)

    const finished = await harness.postJson(`asr/realtime/${streamId}/finish`, {})
    assert.equal(finished.json.data.ok, true)
    const allFinals = [...combinedMid, ...finished.json.data.results].filter(item => item.final === true)
    assert.deepEqual(
      allFinals.map(item => item.text),
      ['我在恒信银行负责清结算系统。', '日终批处理两百万笔。'],
    )
    assert.equal(harness.service.realtimeAsr.size(), 0)
    assert.equal(aborted, false)

    // 流已移除后再次推送应明确返回 ok:false
    const expired = await harness.postJson(`asr/realtime/${streamId}/audio`, { pcmBase64: chunk1 })
    assert.equal(expired.json.data.ok, false)
  } finally {
    await harness.close()
  }
})

test('Gate 3: asrRealtime=false 与非百炼 asrProvider 闸门优雅拒绝且幂等 abort', async () => {
  const harness = await createLiveHarness({ asrRealtime: false })
  try {
    let calledUpstream = false
    harness.service.openRealtimeAsr = async () => {
      calledUpstream = true
      return { ok: false, reason: 'should not be called' }
    }

    const blockedByFlag = await harness.postJson('asr/realtime/open', { language: 'zh' })
    assert.equal(blockedByFlag.status, 200)
    assert.equal(blockedByFlag.json.data.ok, false)
    assert.match(blockedByFlag.json.data.reason, /已.*关闭/)
    assert.equal(calledUpstream, false)

    // 幂等 abort 未知 streamId
    const aborted = await harness.postJson('asr/realtime/0123456789abcdef0123456789abcdef/abort', {})
    assert.equal(aborted.status, 200)
    assert.equal(aborted.json.data.ok, true)
  } finally {
    await harness.close()
  }

  const browserHarness = await createLiveHarness({ asrRealtime: true, asrProvider: 'browser' })
  try {
    const blockedByProvider = await browserHarness.postJson('asr/realtime/open', { language: 'zh' })
    assert.equal(blockedByProvider.status, 200)
    assert.equal(blockedByProvider.json.data.ok, false)
    assert.match(blockedByProvider.json.data.reason, /browser/)
  } finally {
    await browserHarness.close()
  }
})

test('Gate 3: manifest.json 已拼入 85-diagnostics.js 与 86-scratchpad.js', async () => {
  const manifestRaw = await readFile(
    new URL('../src/client/manifest.json', import.meta.url),
    'utf8',
  )
  const manifest = JSON.parse(manifestRaw)
  assert.equal(manifest.parts.includes('85-diagnostics.js'), true)
  assert.equal(manifest.parts.includes('86-scratchpad.js'), true)
  const idxReport = manifest.parts.indexOf('84-report.js')
  const idxDiag = manifest.parts.indexOf('85-diagnostics.js')
  const idxScratch = manifest.parts.indexOf('86-scratchpad.js')
  const idxSettings = manifest.parts.indexOf('81-settings.js')
  const idxPanel = manifest.parts.indexOf('90-panel.js')
  assert.equal(idxReport < idxDiag && idxDiag < idxPanel, true)
  assert.equal(idxReport < idxScratch && idxScratch < idxPanel, true)
  assert.equal(idxSettings < idxPanel, true)
})
