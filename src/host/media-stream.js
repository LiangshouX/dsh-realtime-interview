import { createReadStream } from 'node:fs'
import { lstat, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { pipeline } from 'node:stream'
import { resolveWithin } from './fsx.js'

const MEDIA_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mjpeg': 'video/x-motion-jpeg',
}

function parseRange(header, size) {
  const match = typeof header === 'string' && /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!match || (match[1] === '' && match[2] === '') || size === 0) return undefined

  // Byte positions can have arbitrarily many digits. Clamp before converting to a stream offset.
  const total = BigInt(size)
  if (match[1] === '') {
    const suffix = BigInt(match[2])
    if (suffix === 0n) return undefined
    return { start: suffix >= total ? 0 : Number(total - suffix), end: size - 1 }
  }

  const start = BigInt(match[1])
  const end = match[2] === '' ? total - 1n : BigInt(match[2])
  if (start >= total || end < start) return undefined
  return { start: Number(start), end: end >= total ? size - 1 : Number(end) }
}

/** Serve a recording by name. The caller has already resolved the session directory. */
export async function serveSessionMedia(req, res, sessionDir, filename) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }).end()
    return
  }

  const type = typeof filename === 'string' && /^[A-Za-z0-9._-]+$/.test(filename)
    ? MEDIA_TYPES[extname(filename).toLowerCase()]
    : undefined
  if (type === undefined) {
    res.writeHead(404).end()
    return
  }

  let full
  let size
  try {
    const recordings = join(sessionDir, 'recordings')
    // The sandbox root itself must be a directory in this session, not a symlink or junction.
    if (!(await lstat(recordings)).isDirectory()) {
      res.writeHead(404).end()
      return
    }
    full = resolveWithin(recordings, filename)
    const info = await stat(full)
    if (!info.isFile()) {
      res.writeHead(404).end()
      return
    }
    size = info.size
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' || error.message.startsWith('路径越界') ? 404 : 500).end()
    return
  }

  if (res.destroyed) return
  const headers = { 'accept-ranges': 'bytes', 'content-type': type, 'content-length': size }
  // RFC 9110 defines Range for GET. HEAD reports the full representation without opening a stream.
  const range = req.method === 'GET' ? req.headers?.range : undefined
  let span
  if (range !== undefined) {
    span = parseRange(range, size)
    if (span === undefined) {
      res.writeHead(416, { 'accept-ranges': 'bytes', 'content-range': 'bytes */' + size }).end()
      return
    }
    headers['content-range'] = 'bytes ' + span.start + '-' + span.end + '/' + size
    headers['content-length'] = span.end - span.start + 1
  }

  res.writeHead(span === undefined ? 200 : 206, headers)
  if (req.method === 'HEAD' || size === 0) {
    res.end()
    return
  }
  // Cap the full response at the advertised size if recording is still in progress.
  const stream = createReadStream(full, span ?? { end: size - 1 })
  pipeline(stream, res, () => {})
}
