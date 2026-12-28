import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveAsrConfig, joinEndpoint, endpointFor, pickProtocol, stripVersionSegment, describeAsr, transcribeAudio } from '../src/host/asr.js'

/** A fake service carrying just what the ASR resolver reads. */
function fakeService(config = {}, host = undefined) {
  return { config, ctx: host }
}

test('什么都没配时回落到浏览器识别，并说明原因', async () => {
  const settings = await resolveAsrConfig(fakeService({ asrApiKeyEnv: 'DSH_TEST_NO_SUCH_KEY' }, undefined))
  assert.equal(settings.mode, 'browser')
  assert.match(settings.reason, /回落/)
})

test('显式配了 key 与 baseUrl 就走服务端', async () => {
  const settings = await resolveAsrConfig(fakeService({
    asrProvider: 'auto',
    asrApiKey: 'sk-test',
    asrBaseUrl: 'https://api.example.com/v1',
    asrModel: 'whisper-1',
  }))
  assert.equal(settings.mode, 'server')
  assert.equal(settings.source, 'config')
  assert.equal(settings.protocol, 'openai')
  assert.equal(settings.endpoint, 'https://api.example.com/v1/audio/transcriptions')
  assert.equal(settings.model, 'whisper-1')
})

test('宿主聊天模型的端点和凭据不会被查询或用于识别', async () => {
  const requested = []
  const ctx = {
    get(key) {
      requested.push(key)
      if (key === 'llm') {
        return { listProviders: async () => [{ id: 'chat', baseUrl: 'https://chat.example/v1', apiKey: 'fake-chat-key' }] }
      }
      return undefined
    },
  }
  const settings = await resolveAsrConfig(fakeService({}, ctx))
  assert.equal(settings.mode, 'browser')
  assert.match(settings.reason, /没有拿到|未配置/)
  assert.equal(requested.includes('llm'), false)
  assert.equal(requested.includes('agentDefaultModel'), false)
})

test('显式关闭服务端识别时不回落浏览器', async () => {
  const settings = await resolveAsrConfig(fakeService({ asrProvider: 'none' }))
  assert.equal(settings.mode, 'none')
})

test('none 与 browser 不执行宿主转写或 HTTP 请求', async t => {
  let hostCalls = 0
  const speech = {
    listProviders: () => [{ id: 'test' }],
    resolve: () => ({}),
    transcribe: async () => { hostCalls++; return 'host transcript' },
  }
  const ctx = { get: name => name === 'speechToText' ? speech : undefined }
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{"text":"server transcript"}'))
  for (const mode of ['none', 'browser']) {
    const service = fakeService({ asrProvider: mode, asrApiKey: 'test-only-key', asrBaseUrl: 'https://asr.example' }, ctx)
    const result = await transcribeAudio(service, { dataBase64: 'AQID' })
    assert.equal(result.ok, false)
    assert.equal(result.mode, mode)
    assert.deepEqual(result.attempts, [])
  }
  assert.equal(hostCalls, 0)
  assert.equal(fetch.mock.callCount(), 0)
})

test('显式 ASR 只跑选中的宿主或云服务，401 不会被宿主成功掩盖', async t => {
  let hostCalls = 0
  let hostResult = 'host transcript'
  const speech = {
    listProviders: () => [{ id: 'test' }],
    resolve: () => ({}),
    transcribe: async () => { hostCalls++; return hostResult },
  }
  const ctx = { get: name => name === 'speechToText' ? speech : undefined }
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('denied', { status: 401 }))
  const config = { asrProvider: 'mimo', asrApiKey: 'test-only-key' }
  const cloud = await transcribeAudio(fakeService(config, ctx), { dataBase64: 'AQID' })
  assert.equal(cloud.ok, false)
  assert.match(cloud.reason, /401.*denied/)
  assert.deepEqual(cloud.attempts.map(item => item.provider), ['mimo'])
  assert.equal(hostCalls, 0)
  hostResult = ''
  const host = await transcribeAudio(fakeService({ ...config, asrProvider: 'host' }, ctx), { dataBase64: 'AQID' })
  assert.equal(host.ok, false)
  assert.deepEqual(host.attempts.map(item => item.mode), ['host'])
  assert.equal(hostCalls, 1)
  assert.equal(fetch.mock.callCount(), 1)
})

test('auto 跳过未就绪的宿主，宿主就绪后优先尝试并保留回落记录', async t => {
  let phase = 'unprepared'
  let hostCalls = 0
  const speech = {
    listProviders: () => [{ id: 'test', preparation: { phase } }],
    resolve: () => ({}),
    transcribe: async () => { hostCalls++; return '' },
  }
  const ctx = { get: name => name === 'speechToText' ? speech : undefined }
  const service = fakeService({ asrApiKey: 'test-only-key', asrBaseUrl: 'https://asr.example/v1' }, ctx)
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{"text":"server transcript"}'))
  for (const unavailablePhase of ['unprepared', 'failed']) {
    phase = unavailablePhase
    const status = await describeAsr(service)
    assert.equal(status.mode, 'server')
    assert.equal(status.host.ready, false)
    assert.equal(status.host.needsPreparation, true)
    const result = await transcribeAudio(service, { dataBase64: 'AQID' })
    assert.equal(result.ok, true)
    assert.deepEqual(result.attempts.map(item => item.mode), ['server'])
  }
  assert.equal(hostCalls, 0)
  phase = 'ready'
  assert.equal((await describeAsr(service)).mode, 'host')
  const result = await transcribeAudio(service, { dataBase64: 'AQID' })
  assert.equal(result.ok, true)
  assert.deepEqual(result.attempts.map(item => [item.mode, item.ok]), [['host', false], ['server', true]])
  assert.equal(hostCalls, 1)
  assert.equal(fetch.mock.callCount(), 3)
})

test('端点拼接处理斜杠与绝对地址', () => {
  assert.equal(joinEndpoint('https://a.dev/v1/', '/x/y'), 'https://a.dev/v1/x/y')
  assert.equal(joinEndpoint('https://a.dev/v1', 'x/y'), 'https://a.dev/v1/x/y')
  assert.equal(joinEndpoint('https://a.dev/v1', 'https://b.dev/z'), 'https://b.dev/z')
})

test('minimax 端点是 speech_to_text，openai 是 audio/transcriptions', () => {
  assert.equal(endpointFor('minimax', 'https://api.minimaxi.com'), 'https://api.minimaxi.com/v1/speech_to_text')
  assert.equal(endpointFor('openai', 'https://api.openai.com/v1'), 'https://api.openai.com/v1/audio/transcriptions')
})

test('聊天用的 baseUrl 带 /v1 时不会拼成 /v1/v1', () => {
  assert.equal(endpointFor('minimax', 'https://api.minimaxi.com/v1'), 'https://api.minimaxi.com/v1/speech_to_text')
  assert.equal(stripVersionSegment('https://a.dev/v1/'), 'https://a.dev')
})

test('协议按 provider 或 baseUrl 判定', () => {
  assert.equal(pickProtocol('auto', '', 'minimax', ''), 'minimax')
  assert.equal(pickProtocol('auto', 'https://api.minimaxi.com', '', ''), 'minimax')
  assert.equal(pickProtocol('auto', 'https://api.openai.com/v1', '', ''), 'openai')
  assert.equal(pickProtocol('openai', 'https://api.minimaxi.com', '', ''), 'openai')
})
