import { readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createKeyedLock, readJsonIfExists, resolveWithin, writeJsonAtomic, writeTextAtomic } from './fsx.js'

const LANGUAGES = new Set(['markdown', 'javascript', 'python', 'java', 'go', 'cpp', 'sql', 'rust'])
const MAX_CHARS = 100_000
const withScratchpadLock = createKeyedLock()

function withScratchpad(sessionDir, task) {
  const dir = resolve(sessionDir)
  const key = process.platform === 'win32' ? dir.toLowerCase() : dir
  return withScratchpadLock(key, () => task(
    resolveWithin(dir, 'scratchpad.md'),
    resolveWithin(dir, 'scratchpad.json'),
  ))
}

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return undefined
  }
}

function textStats(text) {
  return { chars: text.length, lines: text === '' ? 0 : text.split(/\r\n?|\n/).length }
}

export function getScratchpad(sessionDir) {
  return withScratchpad(sessionDir, async (textPath, metaPath) => {
    const [text, meta] = await Promise.all([readIfPresent(textPath), readJsonIfExists(metaPath)])
    return {
      text: text ?? '',
      language: text !== undefined && LANGUAGES.has(meta?.language) ? meta.language : 'markdown',
      updatedAt: text !== undefined && Number.isFinite(meta?.updatedAt) ? meta.updatedAt : 0,
      ...textStats(text ?? ''),
    }
  })
}

export async function saveScratchpad(sessionDir, { text, language = 'markdown' } = {}) {
  if (typeof text !== 'string') throw new Error('请提供现场演算板的文本')
  if (text.length > MAX_CHARS) throw new Error('演算板文本超过 100,000 字符，请缩短后重试')
  if (!LANGUAGES.has(language)) throw new Error('演算板语言无效，可选：' + [...LANGUAGES].join('、'))

  return withScratchpad(sessionDir, async (textPath, metaPath) => {
    const previousMeta = await readIfPresent(metaPath)
    const meta = { language, updatedAt: Date.now(), ...textStats(text) }
    // Publish the text last so a failed save leaves the previous draft available.
    await writeJsonAtomic(metaPath, meta)
    try {
      await writeTextAtomic(textPath, text)
    } catch (error) {
      try {
        if (previousMeta === undefined) await rm(metaPath, { force: true })
        else await writeTextAtomic(metaPath, previousMeta)
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], '演算板保存失败，元信息恢复失败')
      }
      throw error
    }
    return { text, ...meta }
  })
}

export function formatScratchpadForPrompt(scratchpad) {
  const text = scratchpad?.text
  if (typeof text !== 'string' || text.trim() === '') return ''

  const language = LANGUAGES.has(scratchpad.language) ? scratchpad.language : 'markdown'
  let fenceLength = 3
  for (const run of text.matchAll(/`+/g)) {
    fenceLength = Math.max(fenceLength, run[0].length + 1)
  }
  const fence = '`'.repeat(fenceLength)
  const newline = text.endsWith('\n') ? '' : '\n'
  return '\n\n### 现场演算板\n\n' + fence + language + '\n' + text + newline + fence + '\n'
}
