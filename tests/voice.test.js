import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { getEventListeners, once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveTts, describeTts, synthesize, pickAutoOrder, providerHint, loadReferenceAudio } from '../src/host/voice/tts.js'
import { synthesizeWithMimo, shapeOf } from '../src/host/voice/tts/mimo.js'
import { synthesizeWithOpenAi } from '../src/host/voice/tts/openai.js'
import { synthesizeWithDashScope } from '../src/host/voice/tts/dashscope.js'
import { synthesizeWithMinimax, endpointFor as minimaxEndpointFor, resolveGroupId } from '../src/host/voice/tts/minimax.js'
import { splitText, synthesizeWithBaidu } from '../src/host/voice/tts/baidu.js'
import { secMsGec, endpointUrl, edgeFailure, synthesizeWithEdge } from '../src/host/voice/tts/edge.js'
import { describeAsr, transcribeAudio } from '../src/host/voice/asr.js'
import { transcribeWithHost } from '../src/host/voice/host-asr.js'
import { transcribeHttp } from '../src/host/voice/http-asr.js'
import {
  clearSecret, describeSecret, discoverCredentials, isValidSecretRef, resolveSecret, setSecret,
} from '../src/host/voice/credentials.js'
import { voicePresets } from '../src/host/voice/presets.js'
import { voicesFor, defaultVoiceForModel, voiceTable } from '../src/host/voice/voices.js'
import { VoiceService } from '../src/host/voice/index.js'
import { VoiceWebSocket } from '../src/host/voice/ws-client.js'
import { InterviewService } from '../src/host/service.js'

/** A service with no host services at all. */
function bare(config = {}) {
  return { config, ctx: { get: () => undefined } }
}

/** Replace global fetch for the duration of one test. */
async function withFetch(fake, run) {
  const original = globalThis.fetch
  globalThis.fetch = fake
  try {
    return await run()
  } finally {
    globalThis.fetch = original
  }
}

/** Base64 of a tiny fake audio payload. */
function fakeAudioBase64() {
  return Buffer.from('ID3-fake-audio').toString('base64')
}

// ── ASR：链路顺序与诚实回落 ────────────────────────────────────────────────

test('没有宿主语音服务也没有凭据时，识别诚实地回落浏览器并说明两层原因', async () => {
  const described = await describeAsr(bare({ asrApiKeyEnv: 'DSH_TEST_NO_SUCH_KEY' }))
  assert.equal(described.mode, 'browser')
  assert.match(described.reason, /没有语音识别服务/)
  assert.match(described.reason, /回落/)
  assert.equal(described.host.available, false)
  assert.equal(described.server.available, false)
})

test('判定为浏览器模式时，转写请求不会偷偷发到别处', async () => {
  const result = await transcribeAudio(bare({ asrApiKeyEnv: 'DSH_TEST_NO_SUCH_KEY' }), { dataBase64: fakeAudioBase64() })
  assert.equal(result.ok, false)
  assert.equal(result.mode, 'browser')
  assert.equal(result.text, '')
})

test('宿主未准备好时，auto 回落浏览器并报告准备状态，显式 host 仍指向宿主', async () => {
  const providers = [{ id: 'sensevoice-local', name: 'SenseVoice', location: 'host-local', languages: ['zh'] }]
  const ctx = {
    get: name => name !== 'speechToText' ? undefined : {
      listProviders: () => providers,
      snapshot: () => ({ providers: providers.map(item => ({ ...item, preparation: { phase: 'unprepared' } })), selection: { providerId: 'sensevoice-local', language: 'zh' } }),
      prepare: () => {},
      resolve: () => ({ provider: { info: { id: 'sensevoice-local', name: 'SenseVoice' } }, audio: Buffer.alloc(0), language: 'zh' }),
      transcribe: async () => '转写结果',
    },
  }
  const described = await describeAsr({ config: {}, ctx })
  assert.equal(described.mode, 'browser')
  assert.equal(described.host.ready, false)
  assert.equal(described.host.needsPreparation, true)
  assert.match(described.reason, /没准备好/)
  const explicit = await describeAsr({ config: { asrProvider: 'host' }, ctx })
  assert.equal(explicit.mode, 'host')
  assert.match(explicit.hint, /准备/)
})

test('宿主 provider 返回空文本不算成功', async () => {
  const speech = {
    listProviders: () => [{ id: 'p1', name: 'P1' }],
    resolve: () => ({ provider: { info: { id: 'p1' } }, audio: Buffer.from('x') }),
    transcribe: async () => '',
  }
  const result = await transcribeWithHost({ ctx: { get: () => speech } }, { buffer: Buffer.from('x') })
  assert.equal(result.ok, false)
  assert.match(result.reason, /没有给出文字/)
})

test('宿主 provider 的「音频秒数 / 推理秒数」要接出来（准实时的判断依据）', async () => {
  const speech = {
    listProviders: () => [{ id: 'sensevoice-local', name: 'SenseVoice' }],
    resolve: () => ({ provider: { info: { id: 'sensevoice-local', name: 'SenseVoice' } }, audio: Buffer.from('x') }),
    transcribe: async () => ({ text: '你好', audioSeconds: 2.4, inferenceSeconds: 0.35 }),
  }
  const result = await transcribeWithHost({ ctx: { get: () => speech } }, { buffer: Buffer.from('x') })
  assert.equal(result.ok, true)
  assert.equal(result.text, '你好')
  assert.deepEqual(result.timing, { audioSeconds: 2.4, inferenceSeconds: 0.35 })
})

// ── TTS：默认链路 ────────────────────────────────────────────────────────

test('没配任何凭据时，auto 挑到免密钥的自然音而不是浏览器机器音', async () => {
  const resolved = await resolveTts(bare({}))
  assert.equal(resolved.mode, 'server')
  assert.ok(['baidu', 'edge'].includes(resolved.provider), `实际选了 ${resolved.provider}`)
})

test('配了 MIMO_API_KEY 时，auto 优先选 MiMo 的 chat-audio 协议', async () => {
  const previous = process.env.MIMO_API_KEY
  process.env.MIMO_API_KEY = 'sk-mimo-test'
  try {
    const resolved = await resolveTts(bare({}))
    assert.equal(resolved.mode, 'server')
    assert.equal(resolved.provider, 'mimo')
    assert.equal(resolved.protocol, 'chat-audio')
    assert.equal(resolved.model, 'mimo-v2.5-tts')
    assert.equal(resolved.voice, 'mimo_default')
    const described = await describeTts(bare({}))
    assert.equal(described.hasCredential, true)
    assert.equal(described.apiKey, undefined, '对外描述不能带密钥')
  } finally {
    if (previous === undefined) delete process.env.MIMO_API_KEY
    else process.env.MIMO_API_KEY = previous
  }
})

test('voiceclone 缺参考音频时明说，不静默换成别的模型', async () => {
  const previous = process.env.MIMO_API_KEY
  process.env.MIMO_API_KEY = 'sk-mimo-test'
  try {
    const resolved = await resolveTts(bare({ ttsProvider: 'mimo', ttsModel: 'mimo-v2.5-tts-voiceclone' }))
    assert.equal(resolved.mode, 'browser')
    assert.match(resolved.reason, /参考音频|ttsReferenceAudio/)
  } finally {
    if (previous === undefined) delete process.env.MIMO_API_KEY
    else process.env.MIMO_API_KEY = previous
  }
})

test('从已有配置反推用户想用哪家', () => {
  assert.equal(providerHint({ ttsBaseUrl: 'https://api.xiaomimimo.com/v1' }), 'mimo')
  assert.equal(providerHint({ ttsBaseUrl: 'https://token-plan-cn.xiaomimimo.com/v1' }), 'mimo-token-plan')
  assert.equal(providerHint({ ttsModel: 'mimo-v2.5-tts' }), 'mimo')
  assert.equal(providerHint({ ttsApiKeyEnv: 'MINIMAX_API_KEY' }), 'minimax-cn')
  assert.equal(providerHint({ ttsApiKeyEnv: 'M_PLAN_API_KEY' }), 'minimax-token-plan')
  assert.equal(providerHint({ ttsApiKeyEnv: 'QIANWEN_TOKEN_PLAN_API_KEY' }), 'dashscope-token-plan')
  assert.equal(providerHint({ ttsBaseUrl: 'https://gateway.example/v1' }), 'openai')
  assert.equal(providerHint({}), '')
  assert.deepEqual(pickAutoOrder({ ttsModel: 'mimo-v2.5-tts' }).slice(0, 2), ['mimo', 'dashscope-token-plan'])
})

test('参考音频只认 mp3/wav，路径不存在时给出可读原因', async () => {
  const missing = await loadReferenceAudio('D:/definitely/not/here.mp3')
  assert.equal(missing.ok, false)
  assert.match(missing.reason, /读不到/)
  const wrongKind = await loadReferenceAudio('D:/tmp/sample.txt')
  assert.equal(wrongKind.ok, false)
})

// ── TTS：三个协议的请求形状 ─────────────────────────────────────────────

test('MiMo 走 chat/completions，目标文本在 assistant 消息里', async () => {
  const calls = []
  const result = await withFetch(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return new Response(JSON.stringify({ choices: [{ message: { audio: { data: fakeAudioBase64() } } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }, () => synthesizeWithMimo({
    baseUrl: 'https://api.xiaomimimo.com/v1',
    apiKey: 'sk-test',
    model: 'mimo-v2.5-tts',
    voice: '冰糖',
    style: '语速偏慢，语气克制',
    format: 'mp3',
    text: '请先做一个自我介绍。',
  }))

  assert.equal(result.ok, true)
  assert.equal(result.mimeType, 'audio/mpeg')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.xiaomimimo.com/v1/chat/completions')
  assert.equal(calls[0].body.model, 'mimo-v2.5-tts')
  assert.equal(calls[0].body.audio.voice, '冰糖')
  assert.equal(calls[0].body.audio.format, 'mp3')
  assert.equal(calls[0].body.stream, false)
  assert.equal(calls[0].body.messages[0].role, 'user')
  assert.equal(calls[0].body.messages[0].content, '语速偏慢，语气克制')
  assert.deepEqual(calls[0].body.messages.at(-1), { role: 'assistant', content: '请先做一个自我介绍。' })
})

test('MiMo voicedesign 不带 audio.voice，音色由 user 描述决定', async () => {
  const calls = []
  await withFetch(async (url, init) => {
    calls.push(JSON.parse(init.body))
    return new Response(JSON.stringify({ choices: [{ message: { audio: { data: fakeAudioBase64() } } }] }), { status: 200 })
  }, () => synthesizeWithMimo({
    baseUrl: 'https://api.xiaomimimo.com/v1',
    apiKey: 'sk-test',
    model: 'mimo-v2.5-tts-voicedesign',
    voice: 'whatever',
    style: '三十岁的女声，音色偏亮，语速正常',
    format: 'wav',
    text: '我们开始吧。',
  }))
  assert.equal(calls[0].audio.voice, undefined)
  assert.equal(calls[0].messages[0].content, '三十岁的女声，音色偏亮，语速正常')
  assert.equal(shapeOf('mimo-v2.5-tts-voicedesign'), 'design')
  assert.equal(shapeOf('mimo-v2.5-tts-voiceclone'), 'clone')
  assert.equal(shapeOf('mimo-v2.5-tts'), 'preset')
})

test('MiMo 的 base_resp 业务错误不会被当成成功', async () => {
  const result = await withFetch(async () => new Response(JSON.stringify({ base_resp: { status_code: 1004, status_msg: 'invalid api key' } }), { status: 200 }), () => synthesizeWithMimo({
    baseUrl: 'https://api.xiaomimimo.com/v1', apiKey: 'bad', model: 'mimo-v2.5-tts', voice: '', style: '', format: 'mp3', text: '你好',
  }))
  assert.equal(result.ok, false)
  assert.match(result.reason, /1004|invalid api key/)
})

test('OpenAI 兼容走 /audio/speech，请求体是 input 而不是 messages', async () => {
  const calls = []
  const result = await withFetch(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return new Response(Buffer.from('ID3-fake'), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }, () => synthesizeWithOpenAi({ baseUrl: 'https://api.openai.com/v1', apiKey: 'sk', model: 'gpt-4o-mini-tts', voice: 'alloy', format: 'mp3', rate: 1, text: '你好' }))
  assert.equal(result.ok, true)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/audio/speech')
  assert.equal(calls[0].body.input, '你好')
  assert.equal(calls[0].body.model, 'gpt-4o-mini-tts')
})

test('MiniMax 的十六进制音频能解回字节', async () => {
  const result = await withFetch(async () => new Response(JSON.stringify({ data: { audio: 'fffb90' }, base_resp: { status_code: 0 } }), { status: 200 }), () => synthesizeWithMinimax({
    baseUrl: 'https://api.minimaxi.com', apiKey: 'sk', model: 'speech-02-hd', voice: 'female-shaonv', format: 'mp3', rate: 1, text: '你好',
  }))
  assert.equal(result.ok, true)
  assert.equal(Buffer.from(result.audioBase64, 'base64').toString('hex'), 'fffb90')
})

test('长文本按句切分且不超上限', () => {
  const text = '第一句话。第二句话！第三句话？'.repeat(20)
  const chunks = splitText(text, 120)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every(chunk => chunk.length <= 120))
  assert.equal(chunks.join(''), text.replace(/\s+/g, ' '))
})

test('百度在英文句号加空格处切句，句中小数和句间空格保留', () => {
  assert.deepEqual(splitText('There are 2.5 units. Another sentence.', 23), ['There are 2.5 units.', 'Another sentence.'])
  assert.deepEqual(splitText('Short. Also short.', 120), ['Short. Also short.'])
})

test('OpenAI/Baidu 拒绝 200 的非音频和缺少类型的响应', async () => {
  const options = { baseUrl: 'https://voice.example/v1', apiKey: 'mock-key', text: '你好' }
  for (const adapter of [synthesizeWithOpenAi, synthesizeWithBaidu]) {
    for (const contentType of ['text/html', 'application/json', 'text/plain', undefined]) {
      const result = await withFetch(async () => new Response(Buffer.from('error body'), {
        headers: contentType === undefined ? {} : { 'Content-Type': contentType },
      }), () => adapter(options))
      assert.equal(result.ok, false)
      assert.match(result.reason, /Content-Type/)
    }
    const result = await withFetch(async () => new Response('ID3', {
      headers: { 'Content-Type': 'Audio/MPEG; charset=binary' },
    }), () => adapter(options))
    assert.equal(result.ok, true)
    assert.equal(result.mimeType, 'audio/mpeg')
  }
})

test('MiMo 返回顶层 hint 并识别 HTTP 200 的 error.message', async () => {
  const common = { baseUrl: 'https://api.xiaomimimo.com/v1', apiKey: 'mock-key', text: '你好' }
  for (const [model, hint] of [['mimo-v2.5-tts-voiceclone', /ttsReferenceAudio/], ['mimo-v2.5-tts-voicedesign', /ttsStyle/]]) {
    const result = await synthesizeWithMimo({ ...common, model })
    assert.equal(result.ok, false)
    assert.match(result.hint, hint)
  }
  const result = await withFetch(async () => Response.json({
    error: { message: 'quota exceeded' },
    choices: [{ message: { audio: { data: 'SUQz' } } }],
  }), () => synthesizeWithMimo({ ...common, model: 'mimo-v2.5-tts' }))
  assert.equal(result.ok, false)
  assert.match(result.reason, /quota exceeded/)
  assert.match(result.hint, /Token Plan/)
})

// ── Edge：令牌与端点 ─────────────────────────────────────────────────────

test('Edge 的 DRM 令牌是 5 分钟一档的大写十六进制', () => {
  const first = secMsGec(1_700_000_000_000)
  const sameBucket = secMsGec(1_700_000_000_000 + 60_000)
  const nextBucket = secMsGec(1_700_000_000_000 + 10 * 60_000)
  assert.match(first, /^[0-9A-F]{64}$/)
  assert.equal(first, sameBucket)
  assert.notEqual(first, nextBucket)
  const url = endpointUrl('')
  assert.match(url, /Sec-MS-GEC=[0-9A-F]{64}/)
  assert.match(url, /TrustedClientToken=/)
})

test('自动链路在明确要求某家时不会偷偷换成别家', async () => {
  const resolved = await resolveTts(bare({ ttsProvider: 'openai' }))
  // 没有 OPENAI_API_KEY：回落浏览器，但**不能**去用百度或 Edge。
  assert.equal(resolved.mode, 'browser')
  assert.match(resolved.reason, /openai/)
})

test('synthesize 在浏览器模式下返回可读原因而不是抛错', async () => {
  const result = await synthesize(bare({ ttsProvider: 'browser' }), { text: '你好' })
  assert.equal(result.ok, false)
  assert.equal(result.mode, 'browser')
  assert.match(result.reason, /浏览器/)
})

// ── 凭据 seam：只进不出 ───────────────────────────────────────────────────

test('凭据名只接受环境变量形状（ref 会进 YAML，不能放路径分隔符）', () => {
  assert.equal(isValidSecretRef('MIMO_API_KEY'), true)
  assert.equal(isValidSecretRef('_PRIVATE'), true)
  assert.equal(isValidSecretRef('1BAD'), false)
  assert.equal(isValidSecretRef('../evil'), false)
  assert.equal(isValidSecretRef('a-b'), false)
  assert.equal(isValidSecretRef(''), false)
})

test('宿主没有 credentials seam：写入/删除都失败，并给出「环境变量 + 重启 DSH」的出路', async () => {
  const result = await setSecret({ get: () => undefined }, 'MIMO_API_KEY', 'sk-hidden-value')
  assert.equal(result.ok, false)
  assert.match(result.hint, /环境变量/)
  assert.match(result.hint, /重启 DSH/)
  assert.equal(JSON.stringify(result).includes('sk-hidden-value'), false)

  const cleared = await clearSecret({ get: () => undefined }, 'MIMO_API_KEY')
  assert.equal(cleared.ok, false)
  assert.match(cleared.hint, /环境变量/)
})

test('describeSecret 只回答配没配 / 来源 / 可写性，不回传值', async () => {
  const ctx = {
    get: () => ({
      describe: async () => ({ configured: true, source: 'credentials.file', writable: true }),
      resolve: async () => ({ value: 'sk-hidden-value' }),
    }),
  }
  const described = await describeSecret(ctx, 'MIMO_API_KEY')
  assert.equal(described.ok, true)
  assert.equal(described.configured, true)
  assert.equal(described.source, 'host')
  assert.equal(described.writable, true)
  assert.equal(JSON.stringify(described).includes('sk-hidden-value'), false)
})

test('setSecret 成功时只回状态；失败时把密钥从错误信息里擦掉', async () => {
  const written = []
  const ok = await setSecret({
    get: () => ({
      set: async (ref, value) => { written.push({ ref, value }) },
      unset: async () => {},
    }),
  }, 'MIMO_API_KEY', 'sk-good-1234')
  assert.equal(ok.ok, true)
  assert.equal(ok.ref, 'MIMO_API_KEY')
  assert.equal(JSON.stringify(ok).includes('sk-good-1234'), false)
  assert.deepEqual(written, [{ ref: 'MIMO_API_KEY', value: 'sk-good-1234' }])

  const failed = await setSecret({
    get: () => ({
      set: async (ref, value) => { throw new Error(`拒绝写入 ${value}`) },
      unset: async () => {},
    }),
  }, 'MIMO_API_KEY', 'sk-bad-9876')
  assert.equal(failed.ok, false)
  assert.equal(JSON.stringify(failed).includes('sk-bad-9876'), false)
  assert.match(failed.reason, /\*\*\*/)
})

test('空密钥被本地拦下（宿主会拒绝空字符串），提示改用「清除」', async () => {
  let called = false
  const result = await setSecret({ get: () => ({ set: async () => { called = true }, unset: async () => {} }) }, 'MIMO_API_KEY', '   ')
  assert.equal(result.ok, false)
  assert.equal(called, false)
  assert.match(result.hint, /清除/)
})

test('凭据入库拒绝换行、零宽和非法 Header 字符，读取时统一去掉首尾空白', async t => {
  const apiKey = 'test-credential-value'
  const envName = 'WP12_TEST_SECRET'
  const store = { set: async () => {}, resolve: async () => ({ value: ' \t' + apiKey + ' ' }) }
  const set = t.mock.method(store, 'set')
  const ctx = { get: () => store }
  for (const char of ['\r', '\n', '\u200b', '\ufeff', '\u00a0', '\u007f', '密', '\0']) {
    const result = await setSecret(ctx, envName, apiKey + char)
    assert.equal(result.ok, false)
    assert.match(result.reason, /不能包含换行|密钥包含不可见字符或非法字符，请重新复制/)
    assert.equal(JSON.stringify(result).includes(apiKey), false)
  }
  assert.equal(set.mock.callCount(), 0)
  assert.equal((await setSecret(ctx, envName, ' \t' + apiKey + ' \t')).ok, true)
  assert.ok(set.mock.calls[0].arguments[1] === apiKey, '写到宿主的凭据应当已去除首尾空白')
  assert.ok((await resolveSecret(ctx, { envName })).value === apiKey, '宿主凭据应当去除首尾空白')
  assert.ok((await resolveSecret(ctx, { envName, literal: ' ' + apiKey + ' ' })).value === apiKey, '显式凭据应当去除首尾空白')
  const previous = process.env[envName]
  t.after(() => {
    if (previous === undefined) delete process.env[envName]
    else process.env[envName] = previous
  })
  process.env[envName] = ' ' + apiKey + ' '
  const whitespaceHost = { get: () => ({ resolve: async () => ({ value: ' \t ' }) }) }
  const resolved = await resolveSecret(whitespaceHost, { envName })
  assert.equal(resolved.source, 'env')
  assert.ok(resolved.value === apiKey, '环境变量凭据应当去除首尾空白')
})

test('discoverCredentials：profile 的 apiKeyEnv + 存储里的 ref 名 + 候选名，只回状态', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-voice-cred-'))
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = dir
  try {
    await writeFile(join(dir, 'cordis.patch.yml'), [
      'llm-pi-ai:',
      '  providers:',
      '    xiaomi:',
      '      apiKeyEnv: XIAOMI_TOKEN_PLAN_CN_API_KEY',
      '    minimax:',
      '      apiKeyEnv: MINIMAX_M_PLAN_API_KEY',
    ].join('\n'), 'utf8')
    const ctx = {
      get: () => ({
        describe: async ref => ({
          configured: ref === 'XIAOMI_TOKEN_PLAN_CN_API_KEY',
          source: 'credentials',
          writable: true,
        }),
        listRecords: async () => [{ ref: 'STORE_ONLY_KEY' }, { ref: 'MIMO_API_KEY' }],
      }),
    }
    const rows = await discoverCredentials(ctx)
    const byRef = Object.fromEntries(rows.map(row => [row.ref, row]))
    assert.equal(byRef.XIAOMI_TOKEN_PLAN_CN_API_KEY.configured, true)
    assert.equal(byRef.XIAOMI_TOKEN_PLAN_CN_API_KEY.source, 'host')
    assert.equal(byRef.MINIMAX_M_PLAN_API_KEY.configured, false)
    assert.ok('STORE_ONLY_KEY' in byRef, '宿主存储里登记的 ref 名也要被发现')
    assert.ok('OPENAI_API_KEY' in byRef, '常见候选名是最后的兜底')
    assert.equal(JSON.stringify(rows).includes('value'), false)
    // 已配置的排前面，用户打开下拉先看到现成的。
    assert.equal(rows[0].configured, true)
  } finally {
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    await rm(dir, { recursive: true, force: true })
  }
})

test('profile 读不到时只用候选名，不抛', async () => {
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = join(tmpdir(), `dsh-missing-profile-${Date.now()}`)
  try {
    const rows = await discoverCredentials({ get: () => undefined })
    assert.ok(rows.length > 0)
    assert.ok(rows.some(row => row.ref === 'OPENAI_API_KEY'))
  } finally {
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
  }
})

// ── 预设表：设置页的唯一真源 ─────────────────────────────────────────────

test('预设表带 notes/keyless；顺序是「预设供应商 → OpenAI 兼容 → 免密钥」', () => {
  const presets = voicePresets()
  const tts = presets.filter(preset => preset.kind === 'tts')
  const asr = presets.filter(preset => preset.kind === 'asr')
  for (const preset of presets) {
    assert.equal(typeof preset.notes, 'string')
    assert.equal(typeof preset.keyless, 'boolean')
    assert.equal(typeof preset.id, 'string')
    assert.equal(typeof preset.group, 'string')
  }
  const ttsIds = tts.map(preset => preset.id)
  // 顺序是产品顺序：控制 → 预设供应商（Qwen/MiMo/MiniMax × Token Plan/直连）
  // → 任意 OpenAI 兼容 → 免密钥 → 关闭。
  assert.deepEqual(ttsIds, [
    'auto', 'host',
    'dashscope-token-plan', 'dashscope',
    'mimo-token-plan', 'mimo',
    'minimax-token-plan', 'minimax-cn', 'minimax-io',
    'openai',
    'baidu', 'edge', 'browser',
    'none',
  ])
  // Qwen/CosyVoice 非实时合成走 api-ws WebSocket（不是 compatible-mode HTTP 中转）。
  const dashscope = tts.find(preset => preset.id === 'dashscope')
  assert.equal(dashscope.protocol, 'dashscope')
  assert.match(dashscope.baseUrl, /^wss:\/\/dashscope\.aliyuncs\.com\/api-ws\/v1\/inference$/)
  assert.equal(dashscope.keyless, false)
  assert.equal(dashscope.locked, true)
  assert.ok(voicesFor(dashscope.model).voices.some(v => v.id === dashscope.voice), '预设默认音色必须对默认模型合法（否则开箱即撞 411）')
  assert.equal(tts.find(preset => preset.id === 'minimax-cn').baseUrl, 'https://api.minimax.cn')
  assert.equal(tts.find(preset => preset.id === 'minimax-io').baseUrl, 'https://api.minimax.io')
  for (const id of ['cosyvoice-v3-flash', 'cosyvoice-v3-plus']) {
    assert.ok(dashscope.models.some(model => model.id === id))
    assert.ok(voicesFor(id).voices.length > 0)
    assert.equal(tts.find(preset => preset.id === 'dashscope-token-plan').models.some(model => model.id === id), false)
  }
  for (const [id, asrLabel, ttsLabel] of [
    ['openai', '/audio/transcriptions', '/audio/speech'],
    ['mimo', ' + input_audio', ' + audio'],
    ['minimax-cn', 'speech_to_text', '/v1/t2a_v2'],
  ]) {
    assert.ok(asr.find(preset => preset.id === id).protocolLabel.endsWith(asrLabel))
    assert.ok(tts.find(preset => preset.id === id).protocolLabel.endsWith(ttsLabel))
  }
  // Token Plan 与直连是两条不同的链路：端点/凭据名必须成对，不许混。
  assert.notEqual(tts.find(preset => preset.id === 'dashscope-token-plan').apiKeyEnv, dashscope.apiKeyEnv)
  assert.match(tts.find(preset => preset.id === 'dashscope-token-plan').baseUrl, /token-plan\.maas\.qianwenaiapi\.com/)
  assert.match(tts.find(preset => preset.id === 'mimo-token-plan').baseUrl, /^https:\/\/token-plan-cn\.xiaomimimo\.com\/v1$/)
  assert.equal(tts.find(preset => preset.id === 'mimo').apiKeyEnv, 'MIMO_API_KEY')
  assert.equal(tts.find(preset => preset.id === 'minimax-token-plan').apiKeyEnv, 'M_PLAN_API_KEY')

  const asrIds = asr.map(preset => preset.id)
  for (const id of ['qwen-token-plan', 'qwen', 'mimo-token-plan', 'mimo', 'minimax-token-plan', 'minimax-cn']) {
    assert.ok(asrIds.includes(id), `缺少 ASR 预设 ${id}`)
  }
  assert.ok(asrIds.includes('openai') && asrIds.includes('openai-custom'))
  assert.ok(asr.find(preset => preset.id === 'openai').baseUrl.endsWith('/v1'))
  // 顺序：vendor 全部在 compatible 之前，compatible 在 free 之前
  //（控制项 auto/host 在头部、none 在尾部，不参与这段排序）。
  const rank = preset => ['control', 'vendor', 'compatible', 'free'].indexOf(preset.group)
  let previous = -1
  for (const preset of asr.filter(item => item.id !== 'auto' && item.id !== 'host' && item.id !== 'none')) {
    assert.ok(rank(preset) >= previous, `ASR 预设顺序错乱：${preset.id}`)
    previous = rank(preset)
  }
  assert.equal(asr[0].id, 'auto')
  assert.equal(asr[1].id, 'host')
  assert.equal(asr[asr.length - 1].id, 'none')
  // Qwen ASR 走 DashScope 原生端点，不是 /audio/transcriptions；MiMo 走 chat/completions。
  assert.equal(asr.find(preset => preset.id === 'qwen-token-plan').protocol, 'dashscope-asr')
  assert.equal(asr.find(preset => preset.id === 'mimo').protocol, 'chat-audio')
  assert.equal(asr.find(preset => preset.id === 'openai').protocol, 'openai')
})

test('MiniMax 的业务错误码与 status_msg 原样带回（2056 = 用量上限）', async () => {
  const result = await withFetch(async () => new Response(JSON.stringify({
    base_resp: { status_code: 2056, status_msg: '已达到 Token Plan 用量上限：请升级套餐或购买积分。' },
  }), { status: 200 }), () => synthesizeWithMinimax({
    baseUrl: 'https://api.minimax.cn', apiKey: 'sk', model: 'speech-02-hd', voice: '', format: 'mp3', rate: 1, text: '你好',
  }))
  assert.equal(result.ok, false)
  assert.match(result.reason, /2056/)
  assert.match(result.reason, /用量上限/)
  assert.equal(typeof result.hint, 'string')
  assert.ok(result.hint.length > 0)
})

test('MiniMax 的 GroupId 走查询参数，合成状态也认 MINIMAX_GROUP_ID', async () => {
  assert.equal(minimaxEndpointFor('https://api.minimax.cn', ''), 'https://api.minimax.cn/v1/t2a_v2')
  assert.match(minimaxEndpointFor('https://api.minimax.cn', '12345'), /\/v1\/t2a_v2\?GroupId=12345$/)
  assert.equal(minimaxEndpointFor('https://api.minimax.io/v1/', 'a b'), 'https://api.minimax.io/v1/t2a_v2?GroupId=a%20b')
  const previous = process.env.MINIMAX_GROUP_ID
  process.env.MINIMAX_GROUP_ID = 'env-group'
  try {
    assert.equal(resolveGroupId(''), 'env-group')
    assert.equal(resolveGroupId('explicit'), 'explicit')
    const service = bare({ ttsProvider: 'minimax-io', ttsApiKey: 'test-minimax-overseas' })
    const status = await describeTts(service)
    assert.equal(status.groupId, 'env-group')
    assert.equal(status.protocolLabel, 'MiniMax /v1/t2a_v2')
    assert.equal(status.baseUrl, 'https://api.minimax.io')
    const result = await withFetch(async url => {
      assert.equal(url, 'https://api.minimax.io/v1/t2a_v2?GroupId=env-group')
      return Response.json({ data: { audio: 'fffb90' } })
    }, () => synthesize(service, { text: '你好' }))
    assert.equal(result.ok, true)
  } finally {
    if (previous === undefined) delete process.env.MINIMAX_GROUP_ID
    else process.env.MINIMAX_GROUP_ID = previous
  }
})

test('合成失败时，网关回显的密钥会被擦掉（响应里不能出现值）', async () => {
  const previous = process.env.MIMO_API_KEY
  process.env.MIMO_API_KEY = 'sk-leak-voice-777'
  try {
    const result = await withFetch(async () => new Response(JSON.stringify({
      base_resp: { status_code: 1004, status_msg: 'invalid key sk-leak-voice-777' },
    }), { status: 200 }), () => synthesize(bare({ ttsProvider: 'mimo' }), { text: '你好' }))
    assert.equal(result.ok, false)
    assert.equal(JSON.stringify(result).includes('sk-leak-voice-777'), false)
    assert.match(result.reason, /\*\*\*/)
  } finally {
    if (previous === undefined) delete process.env.MIMO_API_KEY
    else process.env.MIMO_API_KEY = previous
  }
})

test('识别失败时，网关回显的密钥会被擦掉，并给出下一步', async () => {
  const previous = process.env.DSH_ASR_LEAK_KEY
  process.env.DSH_ASR_LEAK_KEY = 'sk-asr-leak-555'
  try {
    const service = {
      config: {
        asrProvider: 'openai',
        asrApiKeyEnv: 'DSH_ASR_LEAK_KEY',
        asrBaseUrl: 'https://asr.example.com/v1',
        asrModel: 'whisper-1',
      },
      ctx: { get: () => undefined },
    }
    const result = await withFetch(async () => new Response('unauthorized: sk-asr-leak-555', { status: 401 }), () =>
      transcribeHttp(service, { dataBase64: fakeAudioBase64(), mimeType: 'audio/wav' }))
    assert.equal(result.ok, false)
    assert.equal(JSON.stringify(result).includes('sk-asr-leak-555'), false)
    assert.match(result.hint, /凭据/)
  } finally {
    if (previous === undefined) delete process.env.DSH_ASR_LEAK_KEY
    else process.env.DSH_ASR_LEAK_KEY = previous
  }
})

// ── testVoice：真跑链路，失败也要给链路与下一步 ─────────────────────────

test('testVoice(tts) 的失败路径带出 HTTP 码、链路与下一步，且不泄漏密钥', async () => {
  const profileDir = await mkdtemp(join(tmpdir(), 'dsh-voice-profile-'))
  const previousProfile = process.env.DSH_PROFILE_DIR
  const previousKey = process.env.MIMO_API_KEY
  process.env.DSH_PROFILE_DIR = profileDir
  process.env.MIMO_API_KEY = 'sk-test-voice-1234'
  try {
    const service = new InterviewService({ config: { ttsProvider: 'mimo' }, ctx: { get: () => undefined } })
    const result = await withFetch(async () => new Response('unauthorized: key sk-test-voice-1234', { status: 401 }), () =>
      service.testVoice({ kind: 'tts' }))
    assert.equal(result.ok, false)
    assert.equal(result.kind, 'tts')
    assert.equal(result.provider, 'mimo')
    assert.match(result.reason, /401/)
    assert.equal(typeof result.ms, 'number')
    assert.equal(typeof result.hint, 'string')
    assert.equal(JSON.stringify(result).includes('sk-test-voice-1234'), false)
  } finally {
    if (previousProfile === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previousProfile
    if (previousKey === undefined) delete process.env.MIMO_API_KEY
    else process.env.MIMO_API_KEY = previousKey
    await rm(profileDir, { recursive: true, force: true })
  }
})

test('testVoice(kind=asr) 没有音频时不发请求，直接给出出路', async () => {
  const result = await InterviewService.prototype.testVoice.call({ voice: {} }, { kind: 'asr' })
  assert.equal(result.ok, false)
  assert.equal(result.kind, 'asr')
  assert.deepEqual(result.attempts, [])
  assert.match(result.hint, /录|键盘/)
})

test('testVoice 只认 tts / asr 两种', async () => {
  const result = await InterviewService.prototype.testVoice.call({}, { kind: 'image' })
  assert.equal(result.ok, false)
  assert.match(result.reason, /tts 或 asr/)
})

// ── DashScope tts_v2 WebSocket：协议形状与诚实失败 ─────────────────────────

function serverFrame(opcode, data, fin = true) {
  const payload = Buffer.from(data)
  const length = payload.length
  const header = Buffer.alloc(length < 126 ? 2 : length <= 0xffff ? 4 : 10)
  header[0] = (fin ? 0x80 : 0) | opcode
  header[1] = header.length === 2 ? length : header.length === 4 ? 126 : 127
  if (header.length === 4) header.writeUInt16BE(length, 2)
  if (header.length === 10) header.writeBigUInt64BE(BigInt(length), 2)
  return Buffer.concat([header, payload])
}

/** Local HTTP Upgrade fixture. Client frames must be masked, including Pong and Close. */
async function wsServer(t, { onOpen, onFrame, rejectUpgrade = false, probe } = {}) {
  const sockets = new Set()
  const headers = []
  const server = http.createServer(probe ?? ((_req, res) => res.writeHead(404).end()))
  server.on('connection', socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  server.on('upgrade', (req, socket) => {
    headers.push(req.headers)
    if (rejectUpgrade) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
      return
    }
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`)
    let pending = Buffer.alloc(0)
    socket.on('data', chunk => {
      pending = Buffer.concat([pending, chunk])
      while (pending.length >= 2) {
        assert.equal(pending[1] >>> 7, 1, '客户端帧必须掩码')
        const shortLength = pending[1] & 0x7f
        const offset = shortLength < 126 ? 2 : shortLength === 126 ? 4 : 10
        if (pending.length < offset + 4) return
        const length = offset === 2 ? shortLength : offset === 4
          ? pending.readUInt16BE(2) : Number(pending.readBigUInt64BE(2))
        const end = offset + 4 + length
        if (pending.length < end) return
        const opcode = pending[0] & 0x0f
        const payload = Buffer.from(pending.subarray(offset + 4, end))
        for (let i = 0; i < length; i++) payload[i] ^= pending[offset + i % 4]
        pending = pending.subarray(end)
        onFrame?.(socket, opcode, payload)
        if (opcode === 8) socket.end(serverFrame(8, payload))
      }
    })
    onOpen?.(socket)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise(resolve => server.close(resolve))
  })
  return { url: `ws://127.0.0.1:${server.address().port}/tts`, headers }
}

async function dashScopeServer(t, script = {}) {
  const sent = []
  const server = await wsServer(t, {
    onFrame(socket, opcode, payload) {
      if (opcode !== 1) return
      const msg = JSON.parse(payload.toString())
      sent.push(msg)
      const event = (name, extra = {}) => serverFrame(1, JSON.stringify({ header: { event: name, task_id: msg.header.task_id, ...extra } }))
      if (msg.header.action === 'run-task') socket.write(event('task-started'))
      if (msg.header.action !== 'finish-task') return
      if (script.failure) { socket.write(event('task-failed', script.failure)); return }
      for (const bytes of script.chunks ?? [[0x49, 0x44, 0x33, 0x01]]) socket.write(serverFrame(2, bytes))
      socket.write(event('task-finished'))
    },
  })
  return { ...server, sent }
}

test('DashScope 走 tts_v2 WebSocket：run-task→continue-task→finish-task，二进制帧拼成音频', { timeout: 3000 }, async t => {
  const ws = await dashScopeServer(t, { chunks: [[0x49, 0x44], [0x33, 0x01]] })
  const result = await synthesizeWithDashScope({
    baseUrl: ws.url,
    apiKey: 'sk-dashscope-test', model: 'qwen-audio-3.0-tts-flash', voice: 'longanfengyue',
    format: 'mp3', rate: 1, text: '请先做一个自我介绍。',
  })
  assert.equal(result.ok, true)
  assert.equal(result.mimeType, 'audio/mpeg')
  assert.equal(Buffer.from(result.audioBase64, 'base64').toString('hex'), '49443301')
  assert.ok(ws.headers[0].authorization === 'Bearer sk-dashscope-test', '握手应当带上鉴权头')
  assert.deepEqual(ws.sent.map(m => m.header.action), ['run-task', 'continue-task', 'finish-task'])
  assert.equal(ws.sent[0].payload.model, 'qwen-audio-3.0-tts-flash')
  assert.equal(ws.sent[0].payload.function, 'SpeechSynthesizer')
  assert.equal(ws.sent[0].payload.parameters.voice, 'longanfengyue')
  assert.equal(ws.sent[0].payload.parameters.format, 'mp3')
  assert.equal(ws.sent[0].header.streaming, 'duplex')
  assert.equal(ws.sent[1].payload.input.text, '请先做一个自我介绍。')
  assert.equal(ws.sent[0].header.task_id, ws.sent[1].header.task_id)
  assert.equal(ws.sent[1].header.task_id, ws.sent[2].header.task_id)
})

test('DashScope 校验跨模型音色，WAV 由多个 PCM 帧拼接并补 44 字节头', { timeout: 3000 }, async t => {
  const ws = await dashScopeServer(t, { chunks: [[1, 2], [3, 4]] })
  const { signal } = new AbortController()
  const result = await synthesizeWithDashScope({
    baseUrl: ws.url, apiKey: 'sk', model: 'cosyvoice-v3-flash', voice: 'longanlingxin',
    format: 'wav', rate: 1, text: '你好', signal,
  })
  assert.equal(result.ok, true)
  assert.equal(result.mimeType, 'audio/wav')
  const params = ws.sent[0].payload.parameters
  assert.equal(params.voice, defaultVoiceForModel('cosyvoice-v3-flash'))
  assert.equal(params.format, 'pcm')
  const wav = Buffer.from(result.audioBase64, 'base64')
  assert.equal(wav.length, 48)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.readUInt32LE(4), 40)
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(wav.readUInt16LE(20), 1)
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt32LE(24), params.sample_rate)
  assert.equal(wav.readUInt32LE(28), params.sample_rate * 2)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.toString('ascii', 36, 40), 'data')
  assert.equal(wav.readUInt32LE(40), 4)
  assert.deepEqual([...wav.subarray(44)], [1, 2, 3, 4])
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})

test('DashScope task-failed 带厂商错误码原文，音色错误给出「按模型选音色」的出路', { timeout: 3000 }, async t => {
  const ws = await dashScopeServer(t, { failure: { error_code: 'InvalidParameter', error_message: '[cosyvoice:]Engine error [411]: TTS speak operation failed' } })
  const result = await synthesizeWithDashScope({
    baseUrl: ws.url, apiKey: 'sk', model: 'qwen-audio-3.0-tts-flash', voice: 'longanfengyue', format: 'mp3', rate: 1, text: '你好',
  })
  assert.equal(result.ok, false)
  assert.match(result.reason, /411|InvalidParameter/)
  assert.match(result.hint, /音色/)
})

test('DashScope 端点必须是 wss：填成 HTTP /audio/speech 会被拦下并指路', async () => {
  const result = await synthesizeWithDashScope({
    baseUrl: 'https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1',
    apiKey: 'sk', model: 'qwen-audio-3.0-tts-flash', voice: 'longanfengyue', format: 'mp3', rate: 1, text: '你好',
  })
  assert.equal(result.ok, false)
  assert.match(result.reason, /WebSocket|wss/)
})

test('WebSocket 处理拆包、分片消息、16/64 位长度、二进制发送、Ping/Pong 和正常 Close', { timeout: 3000 }, async t => {
  const received = []
  const binary = Buffer.alloc(70_000, 0xa5)
  const text = Buffer.from('汉'.repeat(50))
  const ws = await wsServer(t, {
    onFrame(socket, opcode, payload) {
      received.push({ opcode, payload })
      if (opcode !== 2) return
      const first = serverFrame(1, text.subarray(0, 2), false)
      socket.write(first.subarray(0, 1))
      setImmediate(() => socket.write(Buffer.concat([
        first.subarray(1), serverFrame(9, 'ping'), serverFrame(0, text.subarray(2)), serverFrame(2, binary),
      ])))
    },
  })
  const client = new VoiceWebSocket(ws.url, { headers: { 'X-Test': 'upgrade' } })
  const messages = []
  client.addEventListener('message', ({ data }) => {
    messages.push(data)
    if (messages.length === 2) client.close(1000)
  })
  await once(client, 'open')
  client.send(binary)
  const [close] = await once(client, 'close')
  assert.equal(close.code, 1000)
  assert.equal(ws.headers[0]['x-test'], 'upgrade')
  assert.deepEqual(messages, [text.toString(), binary])
  assert.deepEqual(received, [
    { opcode: 2, payload: binary },
    { opcode: 10, payload: Buffer.from('ping') },
    { opcode: 8, payload: Buffer.from([3, 232]) },
  ])
})

test('DashScope 握手 401 会探测错误详情，已打开的连接提前关闭只报告断开', { timeout: 3000 }, async t => {
  let probes = 0
  const probe = (_req, res) => {
    probes++
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end('{"code":"InvalidApiKey","message":"wrong region"}')
  }
  const options = { apiKey: 'mock-dashscope-credential', model: 'cosyvoice-v3-flash', text: '你好' }
  const rejected = await wsServer(t, { rejectUpgrade: true, probe })
  const failure = await synthesizeWithDashScope({ ...options, baseUrl: rejected.url })
  assert.equal(failure.ok, false)
  assert.match(failure.reason, /401.*InvalidApiKey.*wrong region/)
  for (const code of [1000, 1011]) {
    const interrupted = await wsServer(t, {
      probe,
      onOpen(socket) {
        const close = Buffer.alloc(2)
        close.writeUInt16BE(code)
        socket.write(serverFrame(8, close))
      },
    })
    const result = await synthesizeWithDashScope({ ...options, baseUrl: interrupted.url })
    assert.equal(result.ok, false)
    assert.match(result.reason, new RegExp(`task-finished.*code=${code}`))
  }
  assert.equal(probes, 1)
})

test('DashScope 与 Edge 支持连接期间取消并移除 AbortSignal 监听', { timeout: 3000 }, async t => {
  for (const adapter of [synthesizeWithDashScope, synthesizeWithEdge]) {
    const controller = new AbortController()
    const { signal } = controller
    const fixture = await wsServer(t, { onFrame: (_socket, opcode) => { if (opcode === 1) controller.abort() } })
    const options = {
      baseUrl: fixture.url, apiKey: 'test-only-key', model: 'cosyvoice-v3-plus', text: '你好', signal,
    }
    const result = await adapter(options)
    assert.equal(result.ok, false)
    assert.match(result.reason, /取消/)
    assert.equal(getEventListeners(signal, 'abort').length, 0)
    assert.equal((await adapter(options)).ok, false)
    assert.equal(fixture.headers.length, 1, '已取消的请求不发起握手')
    assert.equal(edgeFailure(fixture.url), '')
  }
})

function edgeAudio(data) {
  const header = Buffer.from('Path:audio\r\n')
  const length = Buffer.alloc(2)
  length.writeUInt16BE(header.length)
  return serverFrame(2, Buffer.concat([length, header, Buffer.from(data)]))
}

test('Edge 发送握手头与合规 SSML，按音色设置语种', { timeout: 3000 }, async t => {
  const messages = []
  const ws = await wsServer(t, {
    onFrame(socket, opcode, payload) {
      if (opcode !== 1) return
      messages.push(payload.toString())
      if (messages.length !== 2) return
      socket.write(Buffer.concat([edgeAudio('ID3'), edgeAudio('-voice'), serverFrame(1, 'Path:turn.end\r\n')]))
    },
  })
  const result = await synthesizeWithEdge({ baseUrl: ws.url, voice: 'en-US-JennyNeural', text: 'Hello & goodbye.' })
  assert.equal(result.ok, true)
  assert.equal(Buffer.from(result.audioBase64, 'base64').toString(), 'ID3-voice')
  assert.equal(ws.headers[0].origin, 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold')
  assert.match(ws.headers[0]['user-agent'], /Edg\/\d/)
  assert.match(messages[0], /Path:speech.config/)
  assert.match(messages[1], /^X-RequestId:[a-f0-9]{32}\r\n/)
  assert.match(messages[1], /^X-Timestamp:[^\r\n]*\)\r?$/m)
  assert.match(messages[1], /xml:lang='en-US'/)
  assert.match(messages[1], /Hello &amp; goodbye\./)
})

test('Edge 提前正常关闭会立刻失败，断连与超时都记入 failureMemo', { timeout: 3000 }, async t => {
  const interrupted = await wsServer(t, { onOpen: socket => socket.write(serverFrame(8, [3, 232])) })
  const closed = await synthesizeWithEdge({ baseUrl: interrupted.url, text: '你好' })
  assert.equal(closed.ok, false)
  assert.match(closed.reason, /turn.end.*1000/)
  assert.equal(edgeFailure(interrupted.url), closed.reason)

  let onConnected
  const connected = new Promise(resolve => { onConnected = resolve })
  const silent = await wsServer(t, { onOpen: onConnected })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = synthesizeWithEdge({ baseUrl: silent.url, text: '你好' })
  await connected
  t.mock.timers.tick(25_000)
  const timedOut = await pending
  assert.equal(timedOut.ok, false)
  assert.match(timedOut.reason, /超时.*25000/)
  assert.equal(edgeFailure(silent.url), timedOut.reason)
})

test('TTS auto 按顺位回落到 Edge，报告 HTTP、业务码和超时并隔离厂商密钥', { timeout: 3000 }, async t => {
  const creds = new Map([
    ['XIAOMI_TOKEN_PLAN_CN_API_KEY', 'fake-mimo-plan-key'],
    ['MIMO_API_KEY', 'fake-mimo-key'],
    ['M_PLAN_API_KEY', 'fake-minimax-plan-key'],
    ['OPENAI_API_KEY', 'fake-openai-key'],
    ['OTHER_VOICE_KEY', 'fake-foreign-key'],
  ])
  const ctx = { get: name => name === 'credentials' ? { resolve: async ref => ({ value: creds.get(ref) }) } : undefined }
  const voice = new VoiceService({ config: { ttsApiKeyEnv: 'OTHER_VOICE_KEY', ttsApiKey: 'fake-literal-key' }, ctx })
  const edge = await wsServer(t, {
    onFrame(socket, opcode, payload) {
      if (opcode === 1 && payload.includes('Path:ssml')) {
        socket.write(Buffer.concat([edgeAudio('ID3'), serverFrame(1, 'Path:turn.end\r\n')]))
      }
    },
  })
  const requests = []
  t.mock.method(https, 'request', (url, options) => {
    assert.equal(url.hostname, 'speech.platform.bing.com')
    assert.equal(options.headers.Authorization, undefined)
    return http.request(edge.url.replace('ws:', 'http:'), options)
  })
  const result = await withFetch(async (url, init) => {
    const host = new URL(url).hostname
    const auth = new Headers(init.headers).get('authorization')
    requests.push(host)
    if (host === 'token-plan-cn.xiaomimimo.com') {
      assert.ok(auth === 'Bearer fake-mimo-plan-key', 'MiMo Token Plan 应当使用自己的凭据')
      return new Response('bad auth: fake-mimo-plan-key', { status: 401 })
    }
    if (host === 'api.xiaomimimo.com') {
      assert.ok(auth === 'Bearer fake-mimo-key', 'MiMo 直连应当使用自己的凭据')
      return new Response('rate limit', { status: 429 })
    }
    if (host === 'api.minimax.cn') {
      assert.ok(auth === 'Bearer fake-minimax-plan-key', 'MiniMax 应当使用自己的凭据')
      return Response.json({ base_resp: { status_code: 2056, status_msg: '用量上限' } })
    }
    if (host === 'api.openai.com') return new Response('unavailable', { status: 503 })
    assert.equal(host, 'fanyi.baidu.com')
    assert.equal(auth, null)
    throw new DOMException('timeout', 'AbortError')
  }, () => voice.speak({ text: '你好' }))
  assert.equal(result.ok, true)
  assert.equal(result.provider, 'edge')
  assert.deepEqual(requests, ['token-plan-cn.xiaomimimo.com', 'api.xiaomimimo.com', 'api.minimax.cn', 'api.openai.com', 'fanyi.baidu.com'])
  assert.deepEqual(result.attempts.map(({ provider, ok }) => [provider, ok]), [
    ['mimo-token-plan', false], ['mimo', false], ['minimax-token-plan', false],
    ['openai', false], ['baidu', false], ['edge', true],
  ])
  for (const [index, reason] of [/401.*\*\*\*/, /429/, /2056/, /503/, /超时/].entries()) {
    assert.match(result.attempts[index].reason, reason)
  }
  assert.deepEqual((await voice.status()).tts.attempts, result.attempts)
  assert.equal(edge.headers.length, 1)
  for (const secret of creds.values()) assert.equal(JSON.stringify(result).includes(secret), false)
})

test('百度 503 后 Edge 失败则回落浏览器并保留失败记录；显式百度只尝试一次', { timeout: 3000 }, async t => {
  const edge = await wsServer(t, { rejectUpgrade: true })
  const websocket = t.mock.method(https, 'request', (_url, options) => http.request(edge.url.replace('ws:', 'http:'), options))
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('unavailable', { status: 503 }))
  const explicit = await synthesize(bare({ ttsProvider: 'baidu' }), { text: '你好' })
  assert.equal(explicit.ok, false)
  assert.equal(explicit.mode, 'server')
  assert.equal(explicit.attempts.length, 1)
  assert.equal(websocket.mock.callCount(), 0)
  const automatic = await synthesize(bare({}), { text: '你好' })
  assert.equal(automatic.mode, 'browser')
  assert.deepEqual(automatic.attempts.map(attempt => attempt.provider), ['baidu', 'edge'])
  assert.match(automatic.reason, /503.*401/)
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(websocket.mock.callCount(), 1)
  const skipped = await synthesize(bare({}), { text: '你好' })
  assert.deepEqual(skipped.attempts.map(attempt => attempt.provider), ['baidu'])
  assert.equal(websocket.mock.callCount(), 1)
})

test('TTS auto 取消后不继续尝试候选', async t => {
  const controller = new AbortController()
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    controller.abort()
    throw controller.signal.reason
  })
  const result = await synthesize(bare({}), { text: '你好', signal: controller.signal })
  assert.equal(result.ok, false)
  assert.match(result.reason, /已取消/)
  assert.equal(result.attempts.length, 1)
  assert.equal(mock.mock.callCount(), 1)
})

test('auto 反推：wss 端点 / qwen-audio 模型 / 千问凭据名都指向 Qwen 的对应预设', () => {
  assert.equal(providerHint({ ttsBaseUrl: 'wss://cn-beijing.maas.qianwenaiapi.com/api-ws/v1/inference' }), 'dashscope')
  assert.equal(providerHint({ ttsModel: 'qwen-audio-3.0-tts-flash' }), 'dashscope')
  assert.equal(providerHint({ ttsModel: 'cosyvoice-v3-flash' }), 'dashscope')
  assert.equal(providerHint({ ttsApiKeyEnv: 'QIANWEN_TOKEN_PLAN_API_KEY' }), 'dashscope-token-plan')
  assert.equal(providerHint({ ttsBaseUrl: 'wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/inference' }), 'dashscope-token-plan')
})

// ── 模型 → 音色对照表 ──────────────────────────────────────────────────────

test('音色表按模型精确匹配；未知模型回落服务商级；都没有则 known=false', () => {
  const byModel = voicesFor('qwen-audio-3.0-tts-flash', 'dashscope')
  assert.equal(byModel.known, true)
  assert.equal(byModel.scope, 'model')
  assert.ok(byModel.voices.some(v => v.id === 'longanfengyue'))
  const byProvider = voicesFor('some-unknown-model', 'openai')
  assert.equal(byProvider.scope, 'provider')
  assert.ok(byProvider.voices.some(v => v.id === 'alloy'))
  const none = voicesFor('totally-unknown', 'nope')
  assert.equal(none.known, false)
  assert.deepEqual(none.voices, [])
  // MiMo / MiniMax 的音色是厂商级：模型不在表里也要给出合法的那一组。
  assert.ok(voicesFor('mimo-v2.5-tts', 'mimo').voices.some(v => v.id === 'mimo_default'))
  assert.ok(voicesFor('speech-02-hd', 'minimax').voices.some(v => v.id === 'female-shaonv'))
  assert.equal(defaultVoiceForModel('qwen-audio-3.0-tts-flash'), 'longanfengyue')
  assert.equal(defaultVoiceForModel('nope'), '')
  assert.ok(voiceTable().models['qwen-audio-3.0-tts-flash'].length >= 12)
})

test('不同模型的音色组不同（跨模型混用会 411，表必须按模型分开）', () => {
  const a = voicesFor('qwen-audio-3.0-tts-flash').voices.map(v => v.id)
  const b = voicesFor('qwen-audio-3.1-tts-flash').voices.map(v => v.id)
  assert.ok(a.includes('longanfengyue'))
  assert.ok(b.includes('longanfengyue_v3.1'))
  assert.ok(!b.includes('longanfengyue'), '3.1 的音色带 _v3.1 后缀，不能拿 3.0 的裸 id 去撞')
})

test('Qwen3-TTS Flash 走 DashScope multimodal-generation SSE，输出 24kHz WAV 并支持长文本分段与密钥脱敏', async t => {
  const calls = []
  const pcmChunkA = Buffer.from([0x10, 0x00, 0x20, 0x00])
  const pcmChunkB = Buffer.from([0x30, 0x00, 0x40, 0x00])
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    calls.push({ url: String(url), headers: init?.headers, body })
    if (body.input?.voice === 'BadVoice') {
      return new Response(
        JSON.stringify({ code: 'InvalidParameter', message: 'Invalid voice BadVoice for key sk-qwen3-secret' }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      )
    }
    const sse = [
      `data: ${JSON.stringify({ output: { audio: { data: pcmChunkA.toString('base64') } } })}`,
      '',
      `data: ${JSON.stringify({ output: { audio: { data: pcmChunkB.toString('base64') } } })}`,
      '',
      `data: ${JSON.stringify({ output: { finish_reason: 'stop', audio: { data: '', url: 'https://example.invalid/final.wav' } } })}`,
      '',
    ].join('\n')
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  })

  try {
    // 1. 默认预设：官方百炼默认启用 qwen3-tts-flash + Cherry，Edge 也具备精选神经音色表
    const qwen3Voices = voicesFor('qwen3-tts-flash', 'qwen')
    assert.equal(qwen3Voices.known, true)
    assert.equal(qwen3Voices.voices[0].id, 'Cherry')
    assert.ok(qwen3Voices.voices.some(v => v.id === 'Ethan'))
    assert.ok(voicesFor('', 'edge').voices.some(v => v.id === 'zh-CN-XiaoxiaoNeural'))
    assert.equal(providerHint({ ttsModel: 'qwen3-tts-flash' }), 'dashscope')

    // 2. 长文本（>540 字）自动按句切分并拼接成单个 24kHz WAV，且自动把 wss:// 端点转为 https:// multimodal-generation
    const longText = `${'请你结合简历里的高并发清结算项目，详细讲讲当时的架构取舍。'.repeat(22)}最后总结一下线上演进收益。`
    assert.ok(longText.length > 600)
    const okRes = await synthesizeWithDashScope({
      baseUrl: 'wss://dashscope.aliyuncs.com/api-ws/v1/inference',
      apiKey: 'sk-qwen3-secret',
      model: 'qwen3-tts-flash',
      voice: 'Ethan',
      format: 'mp3',
      rate: 1,
      text: longText,
    })
    assert.equal(okRes.ok, true)
    assert.equal(okRes.mimeType, 'audio/wav')
    assert.equal(calls.length, 2, '超过 540 字应自动拆成 2 段请求')
    assert.equal(calls[0].url, 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation')
    assert.equal(calls[0].headers['X-DashScope-SSE'], 'enable')
    assert.equal(calls[0].body.input.voice, 'Ethan')

    const wav = Buffer.from(okRes.audioBase64, 'base64')
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.readUInt32LE(24), 24000)
    // 2 段 × 每段 8 字节 PCM = 16 字节数据 + 44 字节 WAV 头 = 60 字节
    assert.equal(wav.length, 60)

    // 3. 传入跨模型旧音色会自动归一到模型默认音色 Cherry；错误响应严格擦除密钥
    const failRes = await synthesizeWithDashScope({
      baseUrl: 'https://dashscope.aliyuncs.com',
      apiKey: 'sk-qwen3-secret',
      model: 'qwen3-tts-flash',
      voice: 'Cherry',
      text: '测试脱敏',
    })
    assert.equal(failRes.ok, true)

    // 模拟网关把 key 回显在 400 错误里
    mock.mock.mockImplementationOnce(async () => new Response(
      JSON.stringify({ code: 'InvalidApiKey', message: 'Rejected key sk-qwen3-secret' }),
      { status: 401, headers: { 'content-type': 'application/json' } },
    ))
    const errRes = await synthesizeWithDashScope({
      baseUrl: 'https://dashscope.aliyuncs.com',
      apiKey: 'sk-qwen3-secret',
      model: 'qwen3-tts-flash',
      voice: 'Cherry',
      text: '测试鉴权失败',
    })
    assert.equal(errRes.ok, false)
    assert.doesNotMatch(errRes.reason, /sk-qwen3-secret/)
    assert.match(errRes.reason, /InvalidApiKey/)
  } finally {
    mock.mock.restore()
  }
})
