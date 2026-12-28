/** 预置形象与工作区形象共用同一个清单和静态资源服务。 */
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { promisify } from 'node:util'
import { inflateRaw } from 'node:zlib'
import { createKeyedLock, renameWithRetry, resolveWithin, writeJsonAtomic } from './fsx.js'
import { ASSET_DIR } from './paths.js'

export const AVATAR_ASSET_PATH = '/interviewer/avatar/asset/'
export const AVATAR_DIR = join(ASSET_DIR, 'avatar')
export const DEFAULT_AVATAR_ID = 'interviewer'

const AVATAR_ID_RE = /^[A-Za-z0-9_-]{1,40}$/
const WINDOWS_DEVICE_RE = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i
const REQUIRED_FILES = ['avatar.json', 'rig.json', 'built/layers.json', 'built/base.png']
const PACKAGE_TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}
const MIME = { ...PACKAGE_TYPES, '.js': 'text/javascript; charset=utf-8' }
const MAX_UNPACKED_BYTES = 15 * 1024 * 1024
const unpack = promisify(inflateRaw)
const withAvatarLock = createKeyedLock()

function isAvatarId(id) {
  return typeof id === 'string' && AVATAR_ID_RE.test(id) && !WINDOWS_DEVICE_RE.test(id)
}

async function directoryEntries(dir) {
  try {
    return await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return []
  }
}

async function lstatIfPresent(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return undefined
  }
}

function parseManifest(text) {
  const manifest = JSON.parse(text)
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('avatar.json 必须是一个 JSON 对象')
  }
  return manifest
}

function avatarInfo(id, name, source) {
  return {
    id,
    name: typeof name === 'string' && name.trim() !== '' ? name.trim() : id,
    default: id === DEFAULT_AVATAR_ID,
    source,
    removable: source === 'custom',
  }
}

async function discoverAvatars(root, source) {
  const entries = await directoryEntries(root).catch(() => [])
  const avatars = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !isAvatarId(entry.name)) continue
    try {
      const dir = resolveWithin(root, entry.name)
      const files = REQUIRED_FILES.map(file => resolveWithin(dir, file))
      const stats = await Promise.all(files.map(file => stat(file)))
      if (!stats.every(info => info.isFile())) continue
      const manifest = parseManifest(await readFile(files[0], 'utf8'))
      avatars.push(avatarInfo(entry.name, manifest.name, source))
    } catch {
      // 跳过不完整或路径无效的形象，面试仍可继续。
    }
  }
  return avatars
}

function sortAvatars(avatars) {
  return avatars.sort((left, right) => {
    if (left.default !== right.default) return left.default ? -1 : 1
    return left.id.localeCompare(right.id)
  })
}

function resolveSelection(avatars, preferred) {
  const wanted = typeof preferred === 'string' ? preferred.trim() : ''
  const selected = avatars.find(item => item.id === wanted) ?? avatars[0]
  return { avatars, selected: selected?.id ?? '' }
}

/** 旧入口继续只发现包内预置形象。 */
export async function listAvatars() {
  return sortAvatars(await discoverAvatars(AVATAR_DIR, 'bundled'))
}

export async function resolveAvatar(preferred) {
  return resolveSelection(await listAvatars(), preferred)
}

function safeSegments(relPath) {
  if (typeof relPath !== 'string') return undefined
  const segments = relPath.split('/').filter(Boolean)
  if (segments[0] !== 'avatar' && segments[0] !== 'vendor') return undefined
  if (segments.some(segment => !/^[A-Za-z0-9._-]+$/.test(segment)
    || segment.endsWith('.') || WINDOWS_DEVICE_RE.test(segment))) return undefined
  return segments
}

async function findAsset(root, segments) {
  try {
    const full = resolveWithin(root, ...segments)
    const info = await stat(full)
    return info.isFile() ? { full, info } : undefined
  } catch {
    return undefined
  }
}

function refuse(res, status, text) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(text)
  return false
}

/**
 * ZIP32 reader for stored and deflated entries. The central directory supplies sizes, including
 * for writers that use data descriptors. Check both headers before looking at any compressed bytes.
 */
const ZIP_LOCAL = 0x04034b50
const ZIP_CENTRAL = 0x02014b50
const ZIP_END = 0x06054b50
const ZIP_FLAGS = 0x080e // Deflate options, data descriptor, UTF-8 filename.
const ZIP_SIZE_ERROR = '形象包单文件和总解压大小的上限均为 15 MB，请缩小素材后重试'
const ZIP_INVALID = '形象包不是有效的 ZIP，请重新压缩后重试'

function zipDirectory(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.readUInt32LE(0) !== ZIP_LOCAL) {
    throw new Error(ZIP_INVALID)
  }
  const first = Math.max(0, buffer.length - 22 - 0xffff)
  for (let end = buffer.length - 22; end >= first; end -= 1) {
    if (buffer.readUInt32LE(end) !== ZIP_END || end + 22 + buffer.readUInt16LE(end + 20) !== buffer.length) continue
    const offset = buffer.readUInt32LE(end + 16)
    const count = buffer.readUInt16LE(end + 10)
    if (buffer.readUInt32LE(end + 4) === 0 && buffer.readUInt16LE(end + 8) === count
      && count > 0 && count < 0xffff && offset + buffer.readUInt32LE(end + 12) === end) {
      return { offset, end, count }
    }
  }
  throw new Error(ZIP_INVALID)
}

function zipPath(name) {
  const directory = name.endsWith('/')
  const path = directory ? name.slice(0, -1) : name
  if (path.split('/').some(part => part === '' || /[\x00-\x1f<>:"\\|?*]/.test(part)
    || /[. ]$/.test(part) || WINDOWS_DEVICE_RE.test(part))) {
    throw new Error('形象包包含不安全的 ZIP 路径，请移除绝对路径和越界路径后重试')
  }
  return { path, directory }
}

function zipSizesMatch(buffer, at, end, checksum, compressed, size) {
  return at + 12 <= end && buffer.readUInt32LE(at) === checksum
    && buffer.readUInt32LE(at + 4) === compressed && buffer.readUInt32LE(at + 8) === size
}

function zipEntries(buffer) {
  const { offset, end, count } = zipDirectory(buffer)
  let cursor = offset
  let total = 0
  const entries = []
  const paths = new Set()
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > end || buffer.readUInt32LE(cursor) !== ZIP_CENTRAL) throw new Error(ZIP_INVALID)
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const checksum = buffer.readUInt32LE(cursor + 16)
    const compressed = buffer.readUInt32LE(cursor + 20)
    const size = buffer.readUInt32LE(cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const next = cursor + 46 + nameLength + buffer.readUInt16LE(cursor + 30) + buffer.readUInt16LE(cursor + 32)
    const disk = buffer.readUInt16LE(cursor + 34)
    const mode = buffer.readUInt16LE(cursor + 40) & 0xf000
    const local = buffer.readUInt32LE(cursor + 42)
    if (next > end || disk !== 0 || (flags & ~ZIP_FLAGS) !== 0 || (method !== 0 && method !== 8)) {
      throw new Error('形象包包含不支持的 ZIP 条目，请使用未加密的普通 ZIP')
    }
    total += size
    if (total > MAX_UNPACKED_BYTES) throw new Error(ZIP_SIZE_ERROR)

    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength)
    const { path, directory } = zipPath(name.toString('utf8'))
    if (mode !== 0 && mode !== (directory ? 0x4000 : 0x8000)) {
      throw new Error('形象包只能包含普通文件和目录，请移除符号链接等特殊条目')
    }
    const key = path.toLowerCase()
    if (paths.has(key)) throw new Error('形象包包含同名路径，请清理重复文件后重试')
    paths.add(key)

    if (local + 30 > offset || buffer.readUInt32LE(local) !== ZIP_LOCAL
      || buffer.readUInt16LE(local + 6) !== flags || buffer.readUInt16LE(local + 8) !== method
      || buffer.readUInt16LE(local + 26) !== nameLength) throw new Error(ZIP_INVALID)
    const start = local + 30 + nameLength + buffer.readUInt16LE(local + 28)
    const dataEnd = start + compressed
    if (dataEnd > offset || !buffer.subarray(local + 30, local + 30 + nameLength).equals(name)
      || (directory && size !== 0) || (method === 0 && compressed !== size)) throw new Error(ZIP_INVALID)
    let recordEnd = dataEnd
    if ((flags & 8) !== 0) {
      // Some writers omit the optional descriptor signature.
      if (zipSizesMatch(buffer, dataEnd, offset, checksum, compressed, size)) {
        recordEnd += 12
      } else if (dataEnd + 4 <= offset && buffer.readUInt32LE(dataEnd) === 0x08074b50
        && zipSizesMatch(buffer, dataEnd + 4, offset, checksum, compressed, size)) {
        recordEnd += 16
      } else {
        throw new Error(ZIP_INVALID)
      }
    } else if (!zipSizesMatch(buffer, local + 14, start, checksum, compressed, size)) {
      throw new Error(ZIP_INVALID)
    }
    entries.push({ path, directory, method, size, checksum, local, start, dataEnd, recordEnd })
    cursor = next
  }
  if (cursor !== end) throw new Error(ZIP_INVALID)
  entries.sort((left, right) => left.local - right.local)
  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index].local < entries[index - 1].recordEnd) throw new Error(ZIP_INVALID)
  }
  return entries
}

const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ ((crc & 1) === 0 ? 0 : 0xedb88320)
  }
  return crc
})

function zipChecksum(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}

async function readAvatarPackage(buffer) {
  const entries = zipEntries(buffer)
  const files = new Map()
  for (const entry of entries) {
    if (entry.directory || PACKAGE_TYPES[extname(entry.path).toLowerCase()] === undefined) continue
    const compressed = buffer.subarray(entry.start, entry.dataEnd)
    let bytes = compressed
    if (entry.method === 8) {
      try {
        bytes = await unpack(compressed, { maxOutputLength: Math.max(1, entry.size) })
      } catch (error) {
        if (error.code === 'ERR_BUFFER_TOO_LARGE') throw new Error('ZIP 条目实际解压大小超过声明值，请重新压缩后重试')
        throw new Error(ZIP_INVALID, { cause: error })
      }
    }
    if (bytes.length !== entry.size || zipChecksum(bytes) !== entry.checksum) throw new Error(ZIP_INVALID)
    files.set(entry.path, bytes)
  }
  const prefixes = [...files.keys()].filter(path => basename(path) === 'avatar.json')
    .map(path => path.slice(0, -'avatar.json'.length))
    .filter(prefix => REQUIRED_FILES.every(file => files.has(prefix + file)))
  if (prefixes.length !== 1) throw new Error('形象包必须包含一份完整的形象，请检查 avatar.json、rig.json、built/layers.json 和 built/base.png')
  const [prefix] = prefixes
  return new Map([...files].filter(([path]) => path.startsWith(prefix))
    .map(([path, bytes]) => [path.slice(prefix.length), bytes]))
}

function inferAvatarId(filename, manifest) {
  if (isAvatarId(manifest.id)) return manifest.id
  const stem = basename(filename.replaceAll('\\', '/'), extname(filename))
  const safe = stem.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return isAvatarId(safe) ? safe : 'avatar-' + randomUUID().replaceAll('-', '')
}

async function findAvatarEntry(root, id) {
  return (await directoryEntries(root)).find(entry => entry.name.toLowerCase() === id.toLowerCase())
}

async function ensureNotBundled(id) {
  if (await findAvatarEntry(AVATAR_DIR, id)) {
    throw new Error('预置形象 ' + id + ' 受保护，只能管理工作区中的自定义形象')
  }
}

export function createAvatarService({ getWorkspaceRoot } = {}) {
  async function customRoot() {
    const workspace = await getWorkspaceRoot?.()
    if (typeof workspace !== 'string' || workspace.trim() === '') return undefined
    const root = resolveWithin(workspace, 'avatars')
    const info = await lstatIfPresent(root)
    if (info !== undefined && !info.isDirectory()) throw new Error('工作区的 avatars 必须是普通目录')
    return root
  }

  async function requiredCustomRoot() {
    const root = await customRoot()
    if (root === undefined) throw new Error('请先设置面试工作区，再管理自定义形象')
    return root
  }

  async function list() {
    const [bundled, root] = await Promise.all([listAvatars(), customRoot().catch(() => undefined)])
    if (root === undefined) return bundled
    const bundledIds = new Set(bundled.map(item => item.id.toLowerCase()))
    const custom = await discoverAvatars(root, 'custom')
    return sortAvatars([...bundled, ...custom.filter(item => !bundledIds.has(item.id.toLowerCase()))])
  }

  return {
    assetDir: ASSET_DIR,
    list,

    async resolve(preferred) {
      return resolveSelection(await list(), preferred)
    },

    async serveAsset(res, relPath, req) {
      const segments = safeSegments(relPath)
      if (segments === undefined) return refuse(res, 404, 'not found')
      const extension = extname(segments.at(-1)).toLowerCase()
      const type = MIME[extension]
      if (type === undefined) return refuse(res, 404, 'not found')

      const [scope, id, ...path] = segments
      let bundledRoot
      try {
        bundledRoot = resolveWithin(ASSET_DIR, scope)
      } catch {
        return refuse(res, 404, 'not found')
      }
      let asset = await findAsset(bundledRoot, segments.slice(1))
      if (asset === undefined && scope === 'avatar' && isAvatarId(id) && PACKAGE_TYPES[extension] !== undefined) {
        const root = await customRoot().catch(() => undefined)
        if (root !== undefined) {
          const dir = join(root, id)
          const info = await lstatIfPresent(dir).catch(() => undefined)
          if (info?.isDirectory()) asset = await findAsset(dir, path)
        }
      }
      if (res.destroyed) return false
      if (asset === undefined) return refuse(res, 404, 'not found')

      const { full, info } = asset
      const etag = '"' + info.size.toString(16) + '-' + Math.floor(info.mtimeMs).toString(16) + '"'
      if (req?.headers?.['if-none-match'] === etag) {
        res.writeHead(304, { etag, 'cache-control': 'no-cache' }).end()
        return true
      }
      res.writeHead(200, {
        'content-type': type,
        'content-length': info.size,
        'cache-control': 'no-cache',
        etag,
      })
      const stream = createReadStream(full)
      res.once('close', () => stream.destroy())
      stream.on('error', () => res.destroy())
      stream.pipe(res)
      return true
    },

    async importAvatarPackage({ filename, buffer, id, name } = {}) {
      if (typeof filename !== 'string' || !['.yxavatar', '.zip'].includes(extname(filename).toLowerCase())) {
        throw new Error('请选择 .yxavatar 或 .zip 形象包')
      }
      if (id !== undefined && !isAvatarId(id)) throw new Error('形象 ID 须为 1–40 个字母、数字、短横线或下划线，且不能是设备名')
      const root = await requiredCustomRoot()
      const files = await readAvatarPackage(buffer)
      let manifest
      try {
        manifest = parseManifest(files.get('avatar.json').toString('utf8'))
      } catch (error) {
        throw new Error('avatar.json 无效，请修正后重新打包', { cause: error })
      }
      const key = id ?? inferAvatarId(filename, manifest)
      await ensureNotBundled(key)
      const label = typeof name === 'string' && name.trim() !== '' ? name : manifest.name
      const avatar = avatarInfo(key, label, 'custom')
      return withAvatarLock(join(root, key).toLowerCase(), async () => {
        if (await findAvatarEntry(root, key)) throw new Error('形象 ID ' + key + ' 已存在，请更换 ID 或先删除已有形象')
        const target = resolveWithin(root, key)
        await mkdir(root, { recursive: true })
        const stage = await mkdtemp(join(root, '.import-'))
        try {
          for (const [path, bytes] of files) {
            if (path === 'avatar.json') continue
            const full = resolveWithin(stage, path)
            await mkdir(dirname(full), { recursive: true })
            await writeFile(full, bytes, { flag: 'wx' })
          }
          await writeJsonAtomic(join(stage, 'avatar.json'), { ...manifest, id: key, name: avatar.name })
          await renameWithRetry(stage, target)
        } catch (error) {
          await rm(stage, { recursive: true, force: true })
          throw error
        }
        return avatar
      })
    },

    async deleteCustomAvatar(id) {
      if (!isAvatarId(id)) throw new Error('形象 ID 无效，请选择工作区中的自定义形象')
      await ensureNotBundled(id)
      const root = await requiredCustomRoot()
      return withAvatarLock(join(root, id).toLowerCase(), async () => {
        const dir = resolveWithin(root, id)
        const info = await lstatIfPresent(dir)
        if (info === undefined) return { id, deleted: false }
        if (!info.isDirectory()) throw new Error('无法删除形象：目标不是一个自定义形象目录')
        await rm(dir, { recursive: true })
        return { id, deleted: true }
      })
    },
  }
}
