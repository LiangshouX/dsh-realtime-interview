import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { createRealtimeAsrRelay } from '../src/host/voice/realtime-relay.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createFakeSession({
  provider = 'qwen',
  model = 'paraformer-realtime-v2',
  onPushAudio,
  onFinish,
  onAbort,
} = {}) {
  let controller
  let closed = false
  const pushed = []
  let abortCalls = 0
  let finishCalls = 0
  const done = deferred()

  const results = new ReadableStream({
    start(ctrl) {
      controller = ctrl
    },
  }, { highWaterMark: 1024 })

  function emit(item) {
    if (!closed) controller.enqueue(item)
  }

  function closeResults() {
    if (closed) return
    closed = true
    try { controller.close() } catch { /* already closed */ }
  }

  const session = {
    ok: true,
    provider,
    model,
    results,
    done: done.promise,
    pushAudio(pcm) {
      pushed.push(Buffer.from(pcm))
      return onPushAudio?.(pcm, helpers)
    },
    async finish() {
      finishCalls++
      if (onFinish) return await onFinish(helpers)
      closeResults()
      const outcome = { ok: true }
      done.resolve(outcome)
      return outcome
    },
    abort() {
      abortCalls++
      onAbort?.(helpers)
      closeResults()
      done.resolve({ ok: false, reason: '语音识别已取消。', hint: '已取消。' })
    },
  }

  const helpers = {
    session,
    pushed,
    done,
    emit,
    closeResults,
    get abortCalls() { return abortCalls },
    get finishCalls() { return finishCalls },
  }

  return helpers
}

test('normal lifecycle: open -> push chunks piggybacking partials & finals -> finish flushes & removes stream', async () => {
  let fake
  const relay = createRealtimeAsrRelay({
    openSession: async options => {
      assert.equal(options.language, 'zh')
      fake = createFakeSession({
        onPushAudio(pcm, ctx) {
          if (pcm[0] === 1) {
            ctx.emit({ text: '你', final: false, beginMs: 0 })
          } else if (pcm[0] === 2) {
            ctx.emit({ text: '你好', final: false, beginMs: 0 })
            ctx.emit({ text: '你好，面试官', final: true, beginMs: 0, endMs: 680 })
            ctx.emit({ text: '我叫', final: false, beginMs: 700 })
          }
        },
        async onFinish(ctx) {
          ctx.emit({ text: '我叫张三。', final: true, beginMs: 700, endMs: 1450 })
          ctx.closeResults()
          const outcome = { ok: true }
          ctx.done.resolve(outcome)
          return outcome
        },
      })
      return fake.session
    },
  })

  const opened = await relay.open({ language: 'zh', sessionId: 'iv-1' })
  assert.equal(opened.ok, true)
  assert.match(opened.streamId, /^[0-9a-f]{32}$/)
  assert.equal(opened.provider, 'qwen')
  assert.equal(opened.model, 'paraformer-realtime-v2')
  assert.equal(relay.size(), 1)

  const push1 = await relay.push(opened.streamId, new Uint8Array([1, 0, 1, 0]))
  assert.deepEqual(push1, {
    ok: true,
    results: [{ text: '你', final: false, beginMs: 0 }],
  })

  // Push with no new events returns empty buffer
  const pushSilent = await relay.push(opened.streamId, Buffer.from([0, 0]))
  assert.deepEqual(pushSilent, { ok: true, results: [] })

  const push2 = await relay.push(opened.streamId, Buffer.from([2, 0]))
  assert.deepEqual(push2, {
    ok: true,
    results: [
      { text: '你好，面试官', final: true, beginMs: 0, endMs: 680 },
      { text: '我叫', final: false, beginMs: 700 },
    ],
  })

  const finished = await relay.finish(opened.streamId)
  assert.deepEqual(finished, {
    ok: true,
    results: [{ text: '我叫张三。', final: true, beginMs: 700, endMs: 1450 }],
  })
  assert.equal(relay.size(), 0)
  assert.equal(fake.pushed.length, 3)

  // Subsequent push or finish on removed stream fails cleanly
  const afterPush = await relay.push(opened.streamId, Buffer.from([1, 2]))
  assert.equal(afterPush.ok, false)
  assert.deepEqual(afterPush.results, [])
  assert.match(afterPush.reason, /不存在|过期/)

  const afterFinish = await relay.finish(opened.streamId)
  assert.equal(afterFinish.ok, false)
  assert.deepEqual(afterFinish.results, [])
})

test('partial coalescing: 5 consecutive partials keep only latest; partials after final replace properly', async () => {
  const fake = createFakeSession()
  const relay = createRealtimeAsrRelay({ openSession: async () => fake.session })
  const { streamId } = await relay.open()

  for (let i = 1; i <= 5; i++) {
    fake.emit({ text: `草稿-${i}`, final: false, beginMs: 10 * i })
  }

  const firstDrain = await relay.push(streamId, Buffer.from([1, 0]))
  assert.deepEqual(firstDrain, {
    ok: true,
    results: [{ text: '草稿-5', final: false, beginMs: 50 }],
  })

  // Emit partials -> final (clears stale partial) -> second final -> new partials
  fake.emit({ text: '旧草稿A', final: false })
  fake.emit({ text: '旧草稿B', final: false })
  fake.emit({ text: '第一句定稿', final: true, beginMs: 0, endMs: 300 })
  fake.emit({ text: '中间草稿', final: false })
  fake.emit({ text: '第二句定稿', final: true, beginMs: 310, endMs: 620 })
  fake.emit({ text: '尾随草稿1', final: false, beginMs: 630 })
  fake.emit({ text: '尾随草稿2', final: false, beginMs: 630 })

  const secondDrain = await relay.push(streamId, Buffer.from([2, 0]))
  assert.deepEqual(secondDrain, {
    ok: true,
    results: [
      { text: '第一句定稿', final: true, beginMs: 0, endMs: 300 },
      { text: '第二句定稿', final: true, beginMs: 310, endMs: 620 },
      { text: '尾随草稿2', final: false, beginMs: 630 },
    ],
  })

  await relay.finish(streamId)
})

test('PCM validation: rejects non-Uint8Array, empty, odd-length, and oversized chunks while keeping stream usable', async () => {
  const fake = createFakeSession()
  const relay = createRealtimeAsrRelay({
    openSession: async () => fake.session,
    maxChunkBytes: 8,
  })
  const { streamId } = await relay.open()

  // Pre-buffer one result to verify invalid pushes do not lose buffered results
  fake.emit({ text: '保留结果', final: true })

  for (const badPcm of [null, 'pcm', [1, 2], new ArrayBuffer(4), new Uint8Array(0), Buffer.alloc(3), Buffer.alloc(10)]) {
    const res = await relay.push(streamId, badPcm)
    assert.equal(res.ok, false)
    assert.deepEqual(res.results, [])
    assert.ok(res.reason)
    assert.ok(res.hint)
  }

  assert.equal(relay.size(), 1)
  assert.equal(fake.pushed.length, 0)

  // Valid push still works and drains previously buffered result
  const valid = await relay.push(streamId, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))
  assert.deepEqual(valid, {
    ok: true,
    results: [{ text: '保留结果', final: true }],
  })
  assert.equal(fake.pushed.length, 1)

  await relay.finish(streamId)
})

test('unknown streamId, maxStreams limit, openSession failure/throw, truncation, and secret redaction', async () => {
  const SECRET = 'sk-super-secret-realtime-key-9999'
  let mode = 'ok'
  const sessions = []

  const relay = createRealtimeAsrRelay({
    maxStreams: 2,
    openSession: async () => {
      if (mode === 'fail-result') {
        return {
          ok: false,
          reason: `鉴权失败 (${SECRET}) ` + 'x'.repeat(400),
          hint: `检查密钥 ${SECRET}`,
        }
      }
      if (mode === 'throw') {
        throw new Error(`上游连接异常 Authorization: Bearer ${SECRET} ` + 'y'.repeat(400))
      }
      await delay(10)
      const s = createFakeSession()
      sessions.push(s)
      return s.session
    },
  })

  // Unknown streamId behavior
  const unknownPush = await relay.push('deadbeef', Buffer.from([0, 0]))
  assert.equal(unknownPush.ok, false)
  assert.match(unknownPush.reason, /不存在|过期/)
  assert.ok(unknownPush.hint)

  const unknownFinish = await relay.finish('deadbeef')
  assert.equal(unknownFinish.ok, false)

  // abort on unknown id is idempotent ok:true
  assert.deepEqual(relay.abort('deadbeef'), { ok: true })

  // openSession returning ok:false: redacts option secret and truncates reason <= 300 chars
  mode = 'fail-result'
  const failedOpen = await relay.open({ apiKey: SECRET })
  assert.equal(failedOpen.ok, false)
  assert.ok(failedOpen.reason.length <= 300)
  assert.ok(!JSON.stringify(failedOpen).includes(SECRET))
  assert.ok(failedOpen.hint)

  // openSession throwing Error: redacts option secret and truncates reason <= 300 chars
  mode = 'throw'
  const thrownOpen = await relay.open({ headers: { Authorization: `Bearer ${SECRET}` } })
  assert.equal(thrownOpen.ok, false)
  assert.ok(thrownOpen.reason.length <= 300)
  assert.ok(!JSON.stringify(thrownOpen).includes(SECRET))
  assert.ok(thrownOpen.hint)
  assert.equal(relay.size(), 0)

  // Concurrent opens beyond maxStreams=2
  mode = 'ok'
  const [o1, o2, o3] = await Promise.all([relay.open(), relay.open(), relay.open()])
  assert.equal(o1.ok, true)
  assert.equal(o2.ok, true)
  assert.equal(o3.ok, false)
  assert.match(o3.reason, /上限/)
  assert.match(o3.hint, /稍后重试|分段识别/)
  assert.equal(relay.size(), 2)

  // Freeing one slot allows opening a new stream
  assert.deepEqual(relay.abort(o1.streamId), { ok: true })
  assert.deepEqual(relay.abort(o1.streamId), { ok: true })
  assert.equal(sessions[0].abortCalls, 1)
  assert.equal(relay.size(), 1)

  const o4 = await relay.open()
  assert.equal(o4.ok, true)
  assert.equal(relay.size(), 2)

  relay.closeAll()
})

test('upstream failures: background done failure, pushAudio throw, finish failure, and final buffer overflow', async () => {
  // 1. Background done failure returns remaining results + ok:false on next push and removes stream
  {
    const fake = createFakeSession()
    const relay = createRealtimeAsrRelay({ openSession: async () => fake.session })
    const { streamId } = await relay.open()

    fake.emit({ text: '断线前最后一句', final: true, beginMs: 0, endMs: 500 })
    fake.emit({ text: '半截', final: false })
    fake.closeResults()
    fake.done.resolve({ ok: false, reason: 'DashScope 连接意外断开（1006）。', hint: '请重试或切换分段识别。' })

    const res = await relay.push(streamId, Buffer.from([1, 2]))
    assert.equal(res.ok, false)
    assert.match(res.reason, /1006/)
    assert.ok(res.hint)
    assert.deepEqual(res.results, [
      { text: '断线前最后一句', final: true, beginMs: 0, endMs: 500 },
      { text: '半截', final: false },
    ])
    assert.equal(relay.size(), 0)
  }

  // 2. pushAudio throwing returns already buffered results + ok:false and removes stream
  {
    const fake = createFakeSession({
      onPushAudio() {
        throw Object.assign(new Error('实时识别会话未运行。'), { hint: '重新打开流。' })
      },
    })
    const relay = createRealtimeAsrRelay({ openSession: async () => fake.session })
    const { streamId } = await relay.open()
    fake.emit({ text: '已缓冲文本', final: true })

    const res = await relay.push(streamId, Buffer.from([1, 2]))
    assert.equal(res.ok, false)
    assert.match(res.reason, /未运行/)
    assert.equal(res.hint, '重新打开流。')
    assert.deepEqual(res.results, [{ text: '已缓冲文本', final: true }])
    assert.equal(relay.size(), 0)
  }

  // 3. finish() returning ok:false still drains remaining results and removes stream
  {
    const fake = createFakeSession({
      async onFinish(ctx) {
        ctx.emit({ text: '冲刷残余', final: true })
        ctx.closeResults()
        const failure = { ok: false, reason: '实时识别结束超时。', hint: '改用分段识别。' }
        ctx.done.resolve(failure)
        return failure
      },
    })
    const relay = createRealtimeAsrRelay({ openSession: async () => fake.session })
    const { streamId } = await relay.open()
    const res = await relay.finish(streamId)
    assert.equal(res.ok, false)
    assert.match(res.reason, /超时/)
    assert.deepEqual(res.results, [{ text: '冲刷残余', final: true }])
    assert.equal(relay.size(), 0)
  }

  // 4. Buffered finals exceeding 512 limit fails & aborts stream
  {
    const fake = createFakeSession()
    const relay = createRealtimeAsrRelay({ openSession: async () => fake.session })
    const { streamId } = await relay.open()

    for (let i = 0; i < 520; i++) {
      fake.emit({ text: `句子-${i}`, final: true })
    }

    const res = await relay.push(streamId, Buffer.from([1, 2]))
    assert.equal(res.ok, false)
    assert.match(res.reason, /上限|缓冲/)
    assert.equal(res.results.length, 512)
    assert.equal(res.results[0].text, '句子-0')
    assert.equal(res.results[511].text, '句子-511')
    assert.equal(fake.abortCalls, 1)
    assert.equal(relay.size(), 0)
  }
})

test('idle timeout: expires idle streams automatically with both real timers and injected clock', async () => {
  // 1. Real timer expiration + push refresh
  {
    const fake = createFakeSession()
    const relay = createRealtimeAsrRelay({
      openSession: async () => fake.session,
      idleMs: 40,
    })
    const { streamId } = await relay.open()
    assert.equal(relay.size(), 1)

    await delay(20)
    const pushed = await relay.push(streamId, Buffer.from([1, 0]))
    assert.equal(pushed.ok, true)
    assert.equal(relay.size(), 1)

    await delay(20)
    assert.equal(relay.size(), 1)

    // Wait past idleMs without any push/finish
    await delay(55)
    assert.equal(fake.abortCalls, 1)
    assert.equal(relay.size(), 0)

    const expiredPush = await relay.push(streamId, Buffer.from([1, 0]))
    assert.equal(expiredPush.ok, false)
  }

  // 2. Injected clock expiration
  {
    let clock = 1_000
    const fake = createFakeSession()
    const relay = createRealtimeAsrRelay({
      openSession: async () => fake.session,
      idleMs: 15_000,
      now: () => clock,
    })
    const { streamId } = await relay.open()
    assert.equal(relay.size(), 1)

    clock += 10_000
    assert.equal(relay.size(), 1)
    const res = await relay.push(streamId, Buffer.from([2, 0]))
    assert.equal(res.ok, true)

    clock += 14_999
    assert.equal(relay.size(), 1)
    assert.equal(fake.abortCalls, 0)

    clock += 1
    assert.equal(relay.size(), 0)
    assert.equal(fake.abortCalls, 1)
  }
})

test('concurrent pushes on the same stream preserve strict FIFO PCM chunk ordering', async () => {
  const receivedOrder = []
  const fake = createFakeSession({
    async onPushAudio(pcm, ctx) {
      const seq = pcm[0]
      // Deliberately vary async delay so unserialized calls would scramble
      await delay((6 - seq) * 4)
      receivedOrder.push(seq)
      ctx.emit({ text: `chunk-${seq}`, final: true })
    },
  })

  const relay = createRealtimeAsrRelay({ openSession: async () => fake.session })
  const { streamId } = await relay.open()

  const tasks = [1, 2, 3, 4, 5].map(n => relay.push(streamId, Buffer.from([n, 0])))
  const finishTask = relay.finish(streamId)
  const outcomes = await Promise.all([...tasks, finishTask])

  assert.deepEqual(receivedOrder, [1, 2, 3, 4, 5])
  for (let i = 0; i < 5; i++) {
    assert.equal(outcomes[i].ok, true)
    assert.deepEqual(outcomes[i].results, [{ text: `chunk-${i + 1}`, final: true }])
  }
  assert.equal(outcomes[5].ok, true)
  assert.equal(relay.size(), 0)
})

test('closeAll aborts all active and in-flight streams and resets size() to 0', async () => {
  const created = []
  const pendingOpen = deferred()

  const relay = createRealtimeAsrRelay({
    maxStreams: 4,
    openSession: async options => {
      if (options?.slow) await pendingOpen.promise
      const fake = createFakeSession()
      created.push(fake)
      return fake.session
    },
  })

  const s1 = await relay.open()
  const s2 = await relay.open()
  assert.equal(s1.ok, true)
  assert.equal(s2.ok, true)
  assert.equal(relay.size(), 2)

  const inFlightOpen = relay.open({ slow: true })
  relay.closeAll()
  assert.equal(relay.size(), 0)
  assert.equal(created[0].abortCalls, 1)
  assert.equal(created[1].abortCalls, 1)

  // Resolve the in-flight openSession after closeAll: must be aborted immediately and not leak
  pendingOpen.resolve()
  const lateResult = await inFlightOpen
  assert.equal(lateResult.ok, false)
  assert.equal(created[2].abortCalls, 1)
  assert.equal(relay.size(), 0)
})
