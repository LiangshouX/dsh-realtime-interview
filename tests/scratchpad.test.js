import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatScratchpadForPrompt, getScratchpad, saveScratchpad } from '../src/host/scratchpad.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

async function session(t) {
  const dir = await mkdtemp(join(ROOT, '.wp25-scratchpad-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('新会话读取空演算板，保存后原样读回两个文件', async t => {
  const dir = await session(t)
  const initial = { text: '', language: 'markdown', updatedAt: 0, chars: 0, lines: 0 }
  assert.deepEqual(await getScratchpad(dir), initial)
  assert.deepEqual(await readdir(dir), [])

  const text = 'SELECT id\r\nFROM candidates\nWHERE id > 0'
  const saved = await saveScratchpad(dir, { text, language: 'sql' })
  assert.equal(saved.chars, text.length)
  assert.equal(saved.lines, 3)
  assert.ok(saved.updatedAt > 0)
  assert.deepEqual(await getScratchpad(dir), saved)
  assert.equal(await readFile(join(dir, 'scratchpad.md'), 'utf8'), text)
  const { text: ignored, ...meta } = saved
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'scratchpad.json'), 'utf8')), meta)
  assert.deepEqual((await readdir(dir)).sort(), ['scratchpad.json', 'scratchpad.md'])

  const cleared = await saveScratchpad(dir, { text: '' })
  assert.deepEqual(await getScratchpad(dir), { ...initial, updatedAt: cleared.updatedAt })
})

test('允许 100,000 字符并拒绝超限或非法输入，保留已保存草稿', async t => {
  const dir = await session(t)
  const saved = await saveScratchpad(dir, { text: '字'.repeat(100_000), language: 'rust' })
  await assert.rejects(saveScratchpad(dir, { text: '字'.repeat(100_001) }), /100,000/)
  await assert.rejects(saveScratchpad(dir, { text: 'new', language: 'invalid' }), /语言/)
  await assert.rejects(saveScratchpad(dir, { text: 42 }), /文本/)
  assert.deepEqual(await getScratchpad(dir), saved)
})

test('同一会话的并发读写以完整快照按顺序完成', async t => {
  const dir = await session(t)
  const first = saveScratchpad(dir, { text: 'print(1)\nprint(2)', language: 'python' })
  const read = getScratchpad(dir)
  const second = saveScratchpad(dir, { text: 'let x = 3', language: 'javascript' })
  const [before, snapshot, after] = await Promise.all([first, read, second])
  assert.deepEqual(snapshot, before)
  assert.deepEqual(await getScratchpad(dir), after)
})

test('正文原子写入失败时恢复上一份元信息', async t => {
  const dir = await session(t)
  const textPath = join(dir, 'scratchpad.md')
  const metaPath = join(dir, 'scratchpad.json')
  const previous = '{"language":"sql","updatedAt":42,"chars":8,"lines":1}\n'
  await writeFile(metaPath, previous)
  await mkdir(textPath)

  await assert.rejects(saveScratchpad(dir, { text: 'hello', language: 'java' }))
  assert.equal(await readFile(metaPath, 'utf8'), previous)
  assert.deepEqual((await readdir(dir)).sort(), ['scratchpad.json', 'scratchpad.md'])
})

test('独立存在的正文可读，字数和行数以正文为准', async t => {
  const dir = await session(t)
  const text = '演算\r第二行'
  await writeFile(join(dir, 'scratchpad.md'), text)
  await writeFile(join(dir, 'scratchpad.json'), '{broken')
  assert.deepEqual(await getScratchpad(dir), {
    text, language: 'markdown', updatedAt: 0, chars: text.length, lines: 2,
  })
})

test('非空演算板以带语言的独立代码围栏附到 Prompt', () => {
  assert.equal(formatScratchpadForPrompt(undefined), '')
  assert.equal(formatScratchpadForPrompt({ text: ' \r\n' }), '')
  const backticks = '\x60'.repeat(3)
  const text = '### Draft\n' + backticks + 'js\nlet x = 1\n' + backticks
  const fence = backticks + '\x60'
  assert.equal(formatScratchpadForPrompt({ text, language: 'markdown' }),
    '\n\n### 现场演算板\n\n' + fence + 'markdown\n' + text + '\n' + fence + '\n')
  assert.match(formatScratchpadForPrompt({ text: 'select 1', language: 'sql' }), /sql\nselect 1/)
})
