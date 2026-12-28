import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createServer, get } from 'node:http'
import { test } from 'node:test'
import { createSessionEventBus, normalizeTranscriptSeq, sliceTranscriptAfterSeq } from '../src/host/sse.js'

class Response extends EventEmitter {
  frames = []
  writableLength = 0
  writableNeedDrain = false
  writableEnded = false
  destroyed = false

  writeHead(status, headers) {
    this.status = status
    this.headers = headers
  }

  write(message) {
    this.frames.push(message)
    return !this.writableNeedDrain
  }

  end() {
    this.writableEnded = true
    this.emit('close')
  }

  destroy() {
    this.destroyed = true
    this.emit('close')
  }
}

function connect(bus, sessionId, { headers = {}, url = '/', options, res = new Response() } = {}) {
  const req = Object.assign(new EventEmitter(), { headers, url })
  bus.subscribe(sessionId, req, res, options)
  return { req, res }
}

function parseFrame(message) {
  assert.ok(message.endsWith('\n\n'))
  const lines = message.slice(0, -2).split('\n')
  const id = lines[0].startsWith('id: ') ? Number(lines.shift().slice(4)) : undefined
  assert.equal(lines.length, 2)
  assert.ok(lines[0].startsWith('event: '))
  assert.ok(lines[1].startsWith('data: '))
  return { id, event: lines[0].slice(7), data: JSON.parse(lines[1].slice(6)) }
}

function replayIds(res) {
  return res.frames.slice(1).map(message => parseFrame(message).id)
}

test('SSE 握手、多客户端广播、会话隔离与多行 JSON', t => {
  const bus = createSessionEventBus()
  t.after(() => bus.closeAll())
  const { res: first } = connect(bus, 'a')
  const { res: second } = connect(bus, 'a')
  const { res: other } = connect(bus, 'b')
  assert.equal(bus.subscriberCount('a'), 2)
  assert.equal(bus.subscriberCount('b'), 1)
  assert.equal(first.status, 200)
  assert.deepEqual(first.headers, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  assert.deepEqual(parseFrame(first.frames[0]), {
    id: undefined, event: 'connected', data: { sessionId: 'a', lastEventId: 0 },
  })

  const types = ['session.updated', 'turn.appended', 'checklist.updated', 'task.updated',
    'scratchpad.updated', 'recording.updated']
  const payload = { text: '一行\r\n\nid: 999\nevent: fake' }
  const ids = types.map(type => bus.publish('a', type, payload))
  assert.deepEqual(ids, [1, 2, 3, 4, 5, 6])
  assert.deepEqual(first.frames, second.frames)
  assert.deepEqual(first.frames.slice(1).map(parseFrame),
    types.map((event, index) => ({ id: ids[index], event, data: payload })))
  assert.equal(other.frames.length, 1)
  assert.throws(() => bus.publish('a', 'bad\nid: 999', {}), TypeError)
  assert.equal(bus.publish('b', 'session.updated', { status: 'ready' }), 7)
  assert.equal(first.frames.length, 7)
})

test('断连期间保留最近 64 条事件，按会话有序补发并检测超窗游标', t => {
  const bus = createSessionEventBus()
  t.after(() => bus.closeAll())
  const ids = Array.from({ length: 66 }, (_, index) => {
    bus.publish('b', 'session.updated', { index })
    return bus.publish('a', 'turn.appended', { index })
  })
  const latestId = ids.at(-1)

  const { res: header } = connect(bus, 'a', {
    headers: { 'last-event-id': String(ids[1]) },
    url: '/events?lastEventId=' + latestId,
    options: { lastEventId: latestId },
  })
  assert.deepEqual(parseFrame(header.frames[0]).data, { sessionId: 'a', lastEventId: latestId })
  assert.deepEqual(replayIds(header), ids.slice(2))

  const { res: query } = connect(bus, 'a', {
    headers: { 'last-event-id': 'invalid' },
    url: '/events?lastEventId=' + ids.at(-2),
  })
  assert.deepEqual(replayIds(query), [latestId])
  assert.deepEqual(replayIds(connect(bus, 'a', { options: { lastEventId: ids.at(-3) } }).res),
    ids.slice(-2))
  assert.deepEqual(replayIds(connect(bus, 'a', { options: String(latestId) }).res), [])
  assert.deepEqual(replayIds(connect(bus, 'a').res), [])

  for (const cursor of [ids[0], latestId + 1]) {
    const { res } = connect(bus, 'a', { options: cursor })
    assert.deepEqual(res.frames.slice(1).map(parseFrame), [
      { id: undefined, event: 'sync.required', data: { sessionId: 'a', lastEventId: latestId } },
    ])
  }
  const next = bus.publish('a', 'turn.appended', { index: 66 })
  assert.equal(replayIds(header).at(-1), next)
})

test('补发缓存有全局会话上限，正文和超大事件改发快照通知', t => {
  const bus = createSessionEventBus()
  t.after(() => bus.closeAll())
  const { res: live } = connect(bus, 'a')
  const first = bus.publish('a', 'session.updated', { status: 'ready' })
  const body = '完整简历正文'
  const resumeId = bus.publish('a', 'session.updated', { documents: { resume: body } })
  const largeId = bus.publish('a', 'turn.appended', { text: '中'.repeat(3000) })
  const { res: replay } = connect(bus, 'a', { options: first })
  for (const res of [live, replay]) {
    const messages = res.frames.slice(-2).map(parseFrame)
    assert.deepEqual(messages.map(message => [message.id, message.event]),
      [[resumeId, 'sync.required'], [largeId, 'sync.required']])
    assert.ok(!res.frames.join('').includes(body))
  }

  for (let index = 0; index < 32; index++) {
    bus.publish('session-' + index, 'session.updated', { status: 'ready' })
  }
  const { res: evicted } = connect(bus, 'a', { options: first })
  assert.deepEqual(evicted.frames.map(message => parseFrame(message).event),
    ['connected', 'sync.required'])
  const next = bus.publish('a', 'recording.updated', { status: 'running' })
  assert.ok(next > largeId)
  assert.equal(replayIds(live).at(-1), next)
})

test('每个活跃会话共用一个心跳，断连、错误和 closeAll 释放定时器与监听器', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1000 })
  const intervals = t.mock.method(globalThis, 'setInterval')
  const clears = t.mock.method(globalThis, 'clearInterval')
  const bus = createSessionEventBus({ heartbeatMs: 10 })
  t.after(() => bus.closeAll())
  const savedId = bus.publish('a', 'session.updated', { status: 'ready' })
  const first = connect(bus, 'a')
  const second = connect(bus, 'a')
  const third = connect(bus, 'b')

  assert.equal(intervals.mock.callCount(), 2)
  t.mock.timers.tick(10)
  for (const { res } of [first, second, third]) {
    assert.equal(res.frames.at(-1), ': ping 1010\n\n')
  }

  first.req.emit('close')
  assert.equal(clears.mock.callCount(), 0)
  second.res.emit('error', new Error('connection failed'))
  assert.equal(clears.mock.callCount(), 1)
  assert.equal(bus.subscriberCount('a'), 0)

  const fourth = connect(bus, 'c')
  bus.closeAll()
  bus.closeAll()
  assert.equal(clears.mock.callCount(), 3)
  assert.equal(bus.subscriberCount('b'), 0)
  assert.equal(bus.subscriberCount('c'), 0)
  assert.ok(third.res.writableEnded && fourth.res.writableEnded)
  t.mock.timers.tick(100)
  for (const [{ req, res }, writes] of [[first, 2], [second, 2], [third, 2], [fourth, 1]]) {
    assert.equal(res.frames.length, writes)
    assert.equal(req.listenerCount('close'), 0)
    assert.equal(req.listenerCount('error'), 0)
    assert.equal(res.listenerCount('close'), 0)
    assert.equal(res.listenerCount('error'), 0)
  }
  const { res } = connect(bus, 'a', { options: savedId })
  assert.deepEqual(parseFrame(res.frames[0]).data, { sessionId: 'a', lastEventId: 0 })
  assert.equal(parseFrame(res.frames[1]).event, 'sync.required')
  bus.closeAll()
})

test('摘除超出背压预算、持续阻塞或写入失败的连接，继续广播给健康连接', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1000 })
  const bus = createSessionEventBus({ heartbeatMs: 10 })
  t.after(() => bus.closeAll())
  const { res: healthy } = connect(bus, 'a')
  const { res: saturated } = connect(bus, 'a')
  const { res: stalled } = connect(bus, 'a')
  const { res: broken } = connect(bus, 'a')
  saturated.writableNeedDrain = true
  saturated.writableLength = 1024 * 1024
  stalled.writableNeedDrain = true
  stalled.writableLength = 1024
  broken.write = () => { throw new Error('write failed') }

  const id = bus.publish('a', 'session.updated', { status: 'running' })
  assert.ok(saturated.destroyed && broken.destroyed)
  assert.equal(bus.subscriberCount('a'), 2)
  assert.deepEqual(replayIds(healthy), [id])
  assert.deepEqual(replayIds(stalled), [id])

  t.mock.timers.tick(10)
  assert.ok(stalled.destroyed)
  assert.equal(bus.subscriberCount('a'), 1)
  assert.equal(healthy.frames.at(-1), ': ping 1010\n\n')
})

test('真实 HTTP 流在请求读取结束后保持开启，并能一次补发超过写入高水位的窗口', {
  timeout: 5000,
}, async t => {
  const bus = createSessionEventBus()
  const ids = Array.from({ length: 64 }, () =>
    bus.publish('a', 'turn.appended', { text: '字'.repeat(2400) }))
  const server = createServer((req, res) => {
    req.resume()
    bus.subscribe('a', req, res)
    req.once('close', () => {
      bus.publish('a', 'session.updated', { status: 'running' })
    })
  })
  t.after(() => {
    bus.closeAll()
    return new Promise(resolve => server.close(resolve))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const req = get({
    hostname: '127.0.0.1', port: server.address().port,
    path: '/events?lastEventId=0', signal: t.signal,
  })
  const [res] = await once(req, 'response')
  assert.equal(res.statusCode, 200)
  let stream = ''
  for await (const chunk of res.setEncoding('utf8')) {
    stream += chunk
    if (stream.endsWith('event: session.updated\ndata: {"status":"running"}\n\n')) bus.closeAll()
  }
  const frames = stream.trimEnd().split('\n\n')
    .map(message => parseFrame(message + '\n\n'))
  assert.equal(frames[0].event, 'connected')
  assert.deepEqual(frames.slice(1, -1).map(message => message.id), ids)
  assert.deepEqual(frames.at(-1), {
    id: 65, event: 'session.updated', data: { status: 'running' },
  })
  assert.equal(bus.subscriberCount('a'), 0)
})

test('真实 HTTP 客户端主动断开后自动摘除订阅', { timeout: 5000 }, async t => {
  const bus = createSessionEventBus()
  const events = new EventEmitter()
  const server = createServer((req, res) => {
    bus.subscribe('a', req, res)
    res.once('close', () => events.emit('response-closed'))
  })
  t.after(() => {
    bus.closeAll()
    return new Promise(resolve => server.close(resolve))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const req = get({ hostname: '127.0.0.1', port: server.address().port, signal: t.signal })
  const [res] = await once(req, 'response')
  assert.equal(bus.subscriberCount('a'), 1)

  const closed = once(events, 'response-closed', { signal: t.signal })
  res.destroy()
  await closed
  assert.equal(bus.subscriberCount('a'), 0)
})

test('旧转录按行号补齐 seq，offsetMs 从首次录制起点派生且不改原行', () => {
  const rows = Object.freeze([
    Object.freeze({ ts: 999, text: '开始之前' }),
    Object.freeze({ ts: 1000, seq: 12 }),
    Object.freeze({ ts: 1240, seq: 12, offsetMs: 77 }),
    Object.freeze({ text: '无时间戳' }),
  ])
  assert.deepEqual(normalizeTranscriptSeq(rows, { recordingStartedAt: 1000 }), [
    { ts: 999, seq: 1, text: '开始之前' },
    { ts: 1000, seq: 2, offsetMs: 0 },
    { ts: 1240, seq: 3, offsetMs: 240 },
    { seq: 4, text: '无时间戳' },
  ])
  assert.deepEqual(normalizeTranscriptSeq(rows).map(row => row.offsetMs),
    [undefined, undefined, undefined, undefined])
  assert.equal(rows[2].offsetMs, 77)
})

test('afterSeq 返回完整增量与游标，旧 limit 返回尾部和截断状态', () => {
  const rows = normalizeTranscriptSeq([{ text: '一' }, { text: '二' }, { text: '三' }])
  assert.deepEqual(sliceTranscriptAfterSeq(rows, { afterSeq: '1', limit: 1 }), {
    rows: rows.slice(1), total: 3, latestSeq: 3, incremental: true,
  })
  assert.deepEqual(sliceTranscriptAfterSeq(rows, { afterSeq: 0 }), {
    rows, total: 3, latestSeq: 3, incremental: true,
  })
  assert.deepEqual(sliceTranscriptAfterSeq(rows, { afterSeq: 5 }), {
    rows: [], total: 3, latestSeq: 3, incremental: true,
  })
  assert.deepEqual(sliceTranscriptAfterSeq(rows, { limit: 2 }), {
    rows: rows.slice(1), total: 3, latestSeq: 3, truncated: true, incremental: false,
  })
  assert.deepEqual(sliceTranscriptAfterSeq(rows, { afterSeq: '', limit: Infinity }), {
    rows, total: 3, latestSeq: 3, truncated: false, incremental: false,
  })
  assert.deepEqual(sliceTranscriptAfterSeq([], { afterSeq: 0 }), {
    rows: [], total: 0, latestSeq: 0, incremental: true,
  })
  const history = normalizeTranscriptSeq(Array.from({ length: 201 }, () => ({})))
  assert.deepEqual(sliceTranscriptAfterSeq(history), {
    rows: history.slice(1), total: 201, latestSeq: 201, truncated: true, incremental: false,
  })
})
