import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InterviewService } from '../src/host/service.js'
import { registerApi } from '../src/host/api.js'

async function withService(run) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-wave4-concurrency-'))
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = join(root, 'profile')
  const service = new InterviewService({ config: { workspaceRoot: join(root, 'workspace') } })
  try {
    await run(service)
  } finally {
    service.events.closeAll()
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
}

async function withHttp(service, run) {
  let handler
  registerApi({
    effect: apply => apply(),
    webServer: { register(spec) { handler = spec.handler; return () => {} } },
  }, service)
  const server = createServer((req, res) => { void handler(req, res) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    await run('http://127.0.0.1:' + server.address().port + '/interviewer/api')
  } finally {
    service.events.closeAll()
    await new Promise(resolve => server.close(resolve))
  }
}

async function openEvents(url, cursor) {
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
  const headers = cursor === undefined ? {} : { 'Last-Event-ID': String(cursor) }
  const response = await fetch(url, { signal, headers })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /text\/event-stream/)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const frames = []
  let pending = ''
  return {
    async waitFor(predicate) {
      while (!predicate(frames)) {
        const { done, value } = await reader.read()
        assert.equal(done, false, 'SSE ended before the expected frame arrived')
        pending += decoder.decode(value, { stream: true })
        const blocks = pending.split('\n\n')
        pending = blocks.pop()
        for (const frame of blocks) {
          const fields = Object.fromEntries(frame.split('\n').filter(line => /^(event|id|data): /.test(line))
            .map(line => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]))
          if (fields.event) frames.push({ type: fields.event, id: Number(fields.id), data: JSON.parse(fields.data ?? '{}') })
        }
      }
      return frames
    },
    close: () => controller.abort(),
  }
}

test('12 mixed writes to one session preserve turns, checklist history and both scratchpad files', () => withService(async service => {
  const { id, dir } = await service.createSession({ title: 'Concurrent interview' })
  await service.saveChecklist(id, [{ id: 'probe', topic: 'Latency' }, { id: 'update', topic: 'Caching' }])
  const before = await service.getChecklist(id)
  await Promise.all([
    ...Array.from({ length: 6 }, (_, index) => service.appendTurn(id, {
      role: index % 2 === 0 ? 'interviewer' : 'candidate', text: 'Concurrent turn ' + index,
    })),
    service.mutateChecklist(id, { op: 'add', id: 'added', topic: 'Retries' }),
    service.mutateChecklist(id, { op: 'probe', id: 'probe', note: 'Evidence retained' }),
    service.mutateChecklist(id, { op: 'update', id: 'update', topic: 'Cache invalidation' }),
    service.saveScratchpad(id, { text: 'select 1', language: 'sql' }),
    service.saveScratchpad(id, { text: 'print(1)\nprint(2)', language: 'python' }),
    service.updateSession(id, { level: 'staff', voicePrefs: { ttsRate: 1.2 } }),
  ])

  const read = name => readFile(join(dir, name), 'utf8')
  const turns = (await read('transcript.jsonl')).trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(turns.map(turn => turn.seq), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(turns.map(turn => turn.text).sort(), Array.from({ length: 6 }, (_, index) => 'Concurrent turn ' + index))
  const checklist = JSON.parse(await read('checklist.json'))
  assert.deepEqual(checklist.adjustments.slice(before.adjustments.length).map(row => row.op).sort(), ['add', 'probe', 'update'])
  const items = new Map(checklist.items.map(item => [item.id, item]))
  assert.equal(items.get('added').topic, 'Retries')
  assert.equal(items.get('probe').probed, true)
  assert.equal(items.get('probe').note, 'Evidence retained')
  assert.equal(items.get('update').topic, 'Cache invalidation')
  const meta = JSON.parse(await read('session.json'))
  assert.equal(meta.level, 'staff')
  assert.equal(meta.voicePrefs.ttsRate, 1.2)
  const scratchpad = JSON.parse(await read('scratchpad.json'))
  const text = await read('scratchpad.md')
  assert.equal(text, { sql: 'select 1', python: 'print(1)\nprint(2)' }[scratchpad.language])
  assert.equal(scratchpad.chars, text.length)
  assert.equal(scratchpad.lines, text.split('\n').length)
  assert.deepEqual((await readdir(dir, { recursive: true })).filter(name => name.endsWith('.tmp')), [])
}))

test('520 turns retain the first and last evidence in agent context and sync the exact HTTP delta', () => withService(async service => {
  const { id } = await service.createSession()
  const first = 'FIRST — candidate introduction evidence'
  const last = 'LAST — answer at turn 520'
  for (let seq = 1; seq <= 520; seq += 1) {
    await service.appendTurn(id, {
      role: seq % 2 === 0 || seq === 1 ? 'candidate' : 'interviewer',
      text: seq === 1 ? first : (seq === 520 ? last : 'Turn ' + seq),
    })
  }

  const panel = await service.getState(id)
  assert.equal(panel.transcript.length, 200)
  assert.equal(panel.transcript[0].seq, 321)
  assert.equal(panel.transcriptTotal, 520)
  assert.equal(panel.transcriptTruncated, true)
  const delta = await service.getState(id, { afterSeq: 515 })
  const sequences = [516, 517, 518, 519, 520]
  assert.deepEqual(delta.transcript.map(row => row.seq), sequences)
  assert.equal(delta.transcriptIncremental, true)

  await withHttp(service, async url => {
    const response = await fetch(url + '/sessions/' + id + '?afterSeq=515')
    assert.equal(response.status, 200)
    const { ok, data } = await response.json()
    assert.equal(ok, true)
    assert.equal(data.transcriptTotal, 520)
    assert.equal(data.transcriptIncremental, true)
    assert.deepEqual(data.transcript.map(row => row.seq), sequences)
  })
  const context = await service.getAgentContext(id)
  assert.equal(context.transcript.length, 520)
  assert.equal(context.transcript[0].text, first)
  assert.equal(context.transcript.at(-1).text, last)
}))

test('loopback SSE replays a live cursor and requires a full sync when the ring rolls over', () => withService(async service => {
  const { id } = await service.createSession()
  await withHttp(service, async base => {
    const url = base + '/sessions/' + id + '/events'
    const live = await openEvents(url)
    let cursor
    try {
      await service.appendTurn(id, { role: 'interviewer', text: 'First interview question' })
      const initial = await live.waitFor(frames => frames.some(frame => frame.type === 'turn.appended'))
      cursor = initial.find(frame => frame.type === 'turn.appended').id
    } finally {
      live.close()
    }

    await Promise.all([
      service.appendTurn(id, { role: 'candidate', text: 'Answer after disconnect' }),
      service.mutateChecklist(id, { op: 'add', topic: 'Replay buffering' }),
    ])
    const resumed = await openEvents(url, cursor)
    try {
      const events = await resumed.waitFor(frames => frames.some(frame => frame.type === 'checklist.updated'))
      const updates = events.filter(frame => Number.isFinite(frame.id) && frame.type !== 'connected')
      assert.ok(updates.every((frame, index) => frame.id > (updates[index - 1]?.id ?? cursor)))
      assert.deepEqual(updates.filter(frame => frame.type === 'turn.appended').map(frame => frame.data.turn.seq), [2])
      assert.ok(!events.some(frame => frame.type === 'sync.required'))
    } finally {
      resumed.close()
    }

    await Promise.all(Array.from({ length: 70 }, (_, index) => service.appendTurn(id, {
      role: 'candidate', text: 'Burst ' + index,
    })))
    const stale = await openEvents(url, cursor)
    try {
      const events = await stale.waitFor(frames => frames.some(frame => frame.type === 'sync.required'))
      assert.ok(events.find(frame => frame.type === 'sync.required').data.lastEventId > cursor)
      assert.ok(!events.some(frame => frame.type === 'turn.appended'))
    } finally {
      stale.close()
    }
  })
}))
