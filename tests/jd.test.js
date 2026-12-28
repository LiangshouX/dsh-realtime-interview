import { test } from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns/promises'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import https from 'node:https'
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { fetchJobDescription } from '../src/host/jd.js'

const IPV4 = { address: '93.184.216.34', family: 4 }
const IPV6 = { address: '2001:4860::1', family: 6 }
const BODY_LIMIT = 2 * 1024 * 1024
const JD_HTML = '<div class="job-detail"><div>工程师</div><div>岗位职责：负责订单与支付平台的可用性，参与架构设计、故障复盘和容量规划。</div><p>任职要求：熟悉后端开发和分布式系统。</p></div>'

function mockRequests(t, respond) {
  const calls = []
  const get = (url, options, callback) => {
    assert.equal(options.agent, false)
    let pinned
    const hostname = url.hostname.replace(/^\[|\]$/g, '')
    options.lookup(hostname, { all: true }, (error, addresses) => {
      assert.ifError(error)
      pinned = addresses
    })
    options.lookup(hostname, { all: false }, (error, address, family) => {
      assert.ifError(error)
      assert.deepEqual({ address, family }, pinned[0])
    })
    calls.push({ url: url.href, pinned })
    const { status = 200, headers = {}, chunks = [Buffer.from(JD_HTML)] } = respond(url, calls.length)
    const response = Readable.from(chunks)
    response.statusCode = status
    response.headers = headers
    queueMicrotask(() => callback(response))
    return new EventEmitter()
  }
  t.mock.method(http, 'get', get)
  t.mock.method(https, 'get', get)
  return calls
}

function assertFailure(result, reason) {
  assert.equal(result.ok, false)
  assert.match(result.error, reason)
  assert.match(result.hint, /粘贴.*上传/)
}

test('JD 拒绝环回、私网、链路本地及云元数据地址，不发 HTTP 请求', async t => {
  const lookup = t.mock.method(dns, 'lookup', async () => [])
  const calls = mockRequests(t, () => ({}))
  for (const host of [
    '127.0.0.2', '127.1', '10.1.2.3', '172.31.0.1', '192.168.0.1',
    '0.0.0.1', '169.254.169.254', '100.100.100.200', '168.63.129.16',
    '[::]', '[::1]', '[fc00::1]', '[fd00:ec2::254]', '[fe80::1]', '[fe9f::1]', '[::ffff:127.0.0.1]',
  ]) {
    assertFailure(await fetchJobDescription('http://' + host), /公网/)
  }
  assert.equal(lookup.mock.callCount(), 0)
  assert.equal(calls.length, 0)
})

test('JD 检查全部 DNS 结果，公网与私网混合时整跳拒绝', async t => {
  const lookup = t.mock.method(dns, 'lookup', async () => [IPV4, { address: 'fd00::1', family: 6 }])
  const calls = mockRequests(t, () => ({}))
  assertFailure(await fetchJobDescription('https://jobs.example'), /公网/)
  assert.deepEqual(lookup.mock.calls[0].arguments, ['jobs.example', { all: true }])
  assert.equal(calls.length, 0)
})

test('JD 逐跳解析并绑定已检查的地址，处理相对与绝对重定向', async t => {
  const lookup = t.mock.method(dns, 'lookup', async host => host === 'jobs.example' ? [IPV4, IPV6] : [IPV6])
  const calls = mockRequests(t, (_, count) => {
    if (count === 1) return { status: 302, headers: { location: '/next' } }
    if (count === 2) return { status: 307, headers: { location: 'https://careers.example/role' } }
    const bytes = Buffer.from(JD_HTML)
    return { headers: { 'content-type': 'text/html' }, chunks: [bytes.subarray(0, 26), bytes.subarray(26)] }
  })
  const result = await fetchJobDescription('https://jobs.example/start')
  assert.equal(result.ok, true)
  assert.equal(result.url, 'https://jobs.example/start')
  assert.match(result.sections.responsibilities, /参与架构设计/)
  assert.match(result.sections.requirements, /分布式系统/)
  assert.deepEqual(lookup.mock.calls.map(call => call.arguments[0]), ['jobs.example', 'jobs.example', 'careers.example'])
  assert.deepEqual(calls, [
    { url: 'https://jobs.example/start', pinned: [IPV4, IPV6] },
    { url: 'https://jobs.example/next', pinned: [IPV4, IPV6] },
    { url: 'https://careers.example/role', pinned: [IPV6] },
  ])
})

test('JD 重定向目标逐跳拒绝非公网和非 HTTP 协议', async t => {
  t.mock.method(dns, 'lookup', async host =>
    host === 'internal.example' ? [{ address: '10.0.0.1', family: 4 }] : [IPV4])
  const calls = mockRequests(t, (_, count) => ({
    status: 302,
    headers: { location: ['http://internal.example/jd', 'file:///jd.txt', 'http://169.254.169.254/'][count - 1] },
  }))
  assertFailure(await fetchJobDescription('https://jobs.example'), /公网/)
  assertFailure(await fetchJobDescription('https://jobs.example'), /协议/)
  assertFailure(await fetchJobDescription('https://jobs.example'), /公网/)
  assert.equal(calls.length, 3)
})

test('JD 接受五次重定向，第六次中止', async t => {
  t.mock.method(dns, 'lookup', async () => [IPV4])
  const calls = mockRequests(t, (url, count) => {
    if (count === 6) return {}
    return { status: 302, headers: { location: url.pathname + 'a' } }
  })
  assert.equal((await fetchJobDescription('https://jobs.example')).ok, true)
  assert.equal(calls.length, 6)
  assertFailure(await fetchJobDescription('https://jobs.example'), /重定向超过 5/)
  assert.equal(calls.length, 12)
})

test('JD 对声明大小、分块下载与解压输出应用 2 MB 上限', async t => {
  t.mock.method(dns, 'lookup', async () => [IPV4])
  const tooLarge = Buffer.alloc(BODY_LIMIT + 1, 0x41)
  let consumedAfterLimit = false
  async function* chunks() {
    yield tooLarge.subarray(0, BODY_LIMIT)
    yield tooLarge.subarray(BODY_LIMIT)
    // The producer can legally have one chunk buffered while pipeline applies backpressure.
    for (let index = 0; index < 10; index += 1) yield Buffer.from('a')
    consumedAfterLimit = true
  }
  mockRequests(t, (_, count) => {
    if (count === 1) return { headers: { 'content-length': String(tooLarge.length) } }
    if (count === 2) return { chunks: chunks() }
    if (count === 3) return { headers: { 'content-encoding': 'gzip' }, chunks: [gzipSync(tooLarge)] }
    return { chunks: [tooLarge.subarray(0, BODY_LIMIT)] }
  })
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assertFailure(await fetchJobDescription('https://jobs.example'), /超过 2 MB/)
  }
  assert.equal(consumedAfterLimit, false)
  assert.equal((await fetchJobDescription('https://jobs.example')).ok, true)
})

test('JD 超时覆盖 DNS 解析，迟到的 DNS 结果不会发起连接', async t => {
  let resolveLookup
  t.mock.method(dns, 'lookup', () => new Promise(resolve => { resolveLookup = resolve }))
  const calls = mockRequests(t, () => ({}))
  assertFailure(await fetchJobDescription('https://jobs.example', { timeoutMs: 20 }), /超时/)
  resolveLookup([IPV4])
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 0)
})
