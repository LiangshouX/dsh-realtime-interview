/**
 * Small filesystem helpers with **atomic writes**, **keyed locks**, and **path containment**.
 *
 * Three rules live here because getting them wrong is expensive:
 *
 *  1. **Atomic writes.** A half-written `transcript.jsonl` or `checklist.json`
 *     is a corrupted interview. Every write goes to a unique `<file>.<pid>.<seq>.tmp`
 *     and is then renamed over the target (cleaning up the temp file on failure).
 *  2. **Keyed serialization.** Concurrent read-modify-write calls on the same
 *     session/profile/settings file must run in FIFO order without blocking
 *     unrelated keys.
 *  3. **Containment.** Session ids come from the browser and from the agent.
 *     Both are untrusted: a path built by concatenation is a path traversal.
 *     `resolveWithin` refuses anything that escapes its root (including symlinks/junctions).
 */
import { existsSync, realpathSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile, readdir, stat } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'

let atomicTmpSeq = 0

/** Normalize path casing for prefix comparisons on case-insensitive platforms. */
function foldPathCase(value) {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

/**
 * Resolve `candidate` and assert it stays inside `root`.
 *
 * @param {string} root the containment root
 * @param {...string} parts path segments appended to the root
 * @returns {string} the absolute, contained path
 * @throws {Error} when the result escapes the root
 */
export function resolveWithin(root, ...parts) {
  const base = resolve(root)
  const target = resolve(base, ...parts)
  const foldedBase = foldPathCase(base)
  const foldedTarget = foldPathCase(target)
  const prefix = foldedBase.endsWith(sep) ? foldedBase : foldedBase + sep
  if (foldedTarget !== foldedBase && !foldedTarget.startsWith(prefix)) {
    throw new Error(`路径越界：${parts.join('/')} 不在 ${base} 之内`)
  }
  // When both root and target (or an existing parent inside root) exist on disk,
  // verify canonical realpath containment so symlinks / Windows junctions cannot escape.
  if (existsSync(base)) {
    let probe = target
    while (!existsSync(probe)) {
      const parent = dirname(probe)
      if (parent === probe) break
      probe = parent
    }
    if (existsSync(probe)) {
      try {
        const realBase = foldPathCase(realpathSync(base))
        const realProbe = foldPathCase(realpathSync(probe))
        const realPrefix = realBase.endsWith(sep) ? realBase : realBase + sep
        if (realProbe !== realBase && !realProbe.startsWith(realPrefix)) {
          throw new Error(`路径越界（符号链接逃逸）：${parts.join('/')} 不在 ${base} 之内`)
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('路径越界')) throw error
      }
    }
  }
  return target
}

/**
 * Create an async per-key FIFO mutex (`withLock(key, fn)`).
 *
 * Concurrent tasks sharing the same `key` run strictly sequentially;
 * tasks with different keys run in parallel. Drained keys are evicted
 * from the internal map so memory stays O(active keys).
 *
 * @returns {<T>(key: string, task: () => Promise<T> | T) => Promise<T>}
 */
export function createKeyedLock() {
  const tails = new Map()
  return async function withLock(key, task) {
    const normalizedKey = String(key ?? '')
    const previous = tails.get(normalizedKey) ?? Promise.resolve()
    let release
    const gate = new Promise(resolvePromise => { release = resolvePromise })
    const current = previous.then(() => gate)
    tails.set(normalizedKey, current)
    await previous
    try {
      return await task()
    } finally {
      release()
      if (tails.get(normalizedKey) === current) tails.delete(normalizedKey)
    }
  }
}

/**
 * Read a JSON file if it exists; `undefined` when it does not.
 *
 * A malformed file returns `undefined` rather than throwing: a corrupt
 * checklist must not take the whole plugin down. Callers that need to know
 * about corruption should use `readJsonStrict`.
 *
 * @param {string} path
 */
export async function readJsonIfExists(path) {
  try {
    const raw = await readFile(path, 'utf8')
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/**
 * Read a JSON file and report why it failed.
 *
 * @param {string} path
 * @returns {Promise<{ok: true, value: any} | {ok: false, error: string}>}
 */
export async function readJsonStrict(path) {
  try {
    const raw = await readFile(path, 'utf8')
    return { ok: true, value: JSON.parse(raw) }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { ok: false, error: '文件不存在' }
    return { ok: false, error: `JSON 解析失败：${error && error.message ? error.message : String(error)}` }
  }
}

/**
 * Read a text file if it exists; `undefined` when it does not.
 *
 * @param {string} path
 */
export async function readTextIfExists(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return undefined
  }
}

/**
 * Rename with a short, bounded retry.
 *
 * **Windows 上 rename 会被文件锁短暂拒绝。** 目标文件刚被创建时，
 * 杀毒软件、索引服务或另一个读句柄可能还握着它，于是
 * `rename(tmp, target)` 抛 `EPERM` / `EBUSY`——而这次写本身没有任何问题。
 * 面试转录会高频 touch `session.json`（每轮一次），所以这种瞬态失败
 * 在长面试里迟早撞上。重试几次就够了；仍然失败就把原错误抛出去，
 * 不掩盖真正的权限问题。
 *
 * @param {string} from
 * @param {string} to
 */
export async function renameWithRetry(from, to) {
  const retryable = new Set(['EPERM', 'EBUSY', 'EACCES'])
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      if (!retryable.has(error?.code) || attempt >= 5) throw error
      await new Promise(resolvePromise => setTimeout(resolvePromise, 20 * (attempt + 1)))
    }
  }
}

/**
 * Write text atomically using a unique per-write temporary file.
 *
 * @param {string} path
 * @param {string} text
 */
export async function writeTextAtomic(path, text) {
  await mkdir(dirname(path), { recursive: true })
  atomicTmpSeq = (atomicTmpSeq + 1) % 1_000_000
  const nonce = Math.random().toString(36).slice(2, 8)
  const tmp = `${path}.${process.pid}.${atomicTmpSeq}.${nonce}.tmp`
  await writeFile(tmp, text, 'utf8')
  try {
    await renameWithRetry(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {})
    throw error
  }
}

/**
 * Write JSON atomically, pretty-printed (these files are read by humans too).
 *
 * @param {string} path
 * @param {any} value
 */
export async function writeJsonAtomic(path, value) {
  await writeTextAtomic(path, `${JSON.stringify(value, null, 2)}\n`)
}

/**
 * Append one line to a JSONL file, creating it if needed.
 *
 * @param {string} path
 * @param {any} value the object to append
 */
export async function appendJsonl(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value)}\n`, { encoding: 'utf8', flag: 'a' })
}

/**
 * Read a JSONL file into an array; unparsable lines are skipped.
 *
 * @param {string} path
 * @returns {Promise<any[]>}
 */
export async function readJsonl(path) {
  const raw = await readTextIfExists(path)
  if (raw === undefined) return []
  const rows = []
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    try {
      rows.push(JSON.parse(trimmed))
    } catch {
      // 一行坏掉不该毁掉整场面试；跳过并继续。
    }
  }
  return rows
}

/**
 * List a directory's entries; `[]` when it does not exist.
 *
 * @param {string} path
 * @returns {Promise<string[]>}
 */
export async function listDirIfExists(path) {
  try {
    return await readdir(path)
  } catch {
    return []
  }
}

/**
 * Whether a path exists and is a directory.
 *
 * @param {string} path
 */
export async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Whether a path exists and is a regular file.
 *
 * @param {string} path
 */
export async function isFile(path) {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}
