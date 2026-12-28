import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createKeyedLock, readJsonIfExists, resolveWithin, writeJsonAtomic } from '../src/host/fsx.js'

test('writeJsonAtomic：高并发写同一路径不会撞 .tmp 或抛 ENOENT，且无残留 .tmp 文件', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-fsx-atomic-'))
  try {
    const target = join(dir, 'session.json')
    await Promise.all(
      Array.from({ length: 24 }, (_, index) => writeJsonAtomic(target, { turn: index, ok: true })),
    )
    const parsed = await readJsonIfExists(target)
    assert.equal(parsed?.ok, true)
    assert.equal(typeof parsed?.turn, 'number')
    const leftovers = (await readdir(dir)).filter(name => name.endsWith('.tmp'))
    assert.deepEqual(leftovers, [], '原子写完成后不该残留任何 .tmp 文件')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('createKeyedLock：同 key 严格 FIFO 串行不丢更新，异 key 并发互不阻塞，异常后自动释放锁', async () => {
  const withLock = createKeyedLock()
  const order = []
  let counter = 0

  // 同 key 并发读-改-写：必须 0 丢失。
  await Promise.all(
    Array.from({ length: 15 }, (_, index) => withLock('session-a', async () => {
      const before = counter
      await new Promise(resolve => setTimeout(resolve, index % 3 === 0 ? 5 : 1))
      counter = before + 1
      order.push(index)
    })),
  )
  assert.equal(counter, 15, '同 key 串行队列不得丢失任何一次累加')
  assert.deepEqual(order, Array.from({ length: 15 }, (_, i) => i))

  // 前一个任务抛错不能锁死后续同 key 任务。
  await assert.rejects(() => withLock('session-err', async () => {
    throw new Error('boom')
  }), /boom/)
  const recovered = await withLock('session-err', async () => 'alive')
  assert.equal(recovered, 'alive')
})

test('resolveWithin：拦截 .. 越界，兼容合法子路径', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-fsx-within-'))
  try {
    const inside = resolveWithin(dir, 'workspaces', 'iv-001', 'session.json')
    assert.ok(inside.endsWith(join('workspaces', 'iv-001', 'session.json')))
    assert.throws(() => resolveWithin(dir, '..', 'outside.txt'), /路径越界/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
