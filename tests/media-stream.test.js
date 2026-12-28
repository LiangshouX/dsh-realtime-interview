import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import fs from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { createServer, get, request } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serveSessionMedia } from '../src/host/media-stream.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

async function setup(t) {
  const dir = await mkdtemp(join(ROOT, '.wp25-media-'))
  const session = join(dir, 'session')
  const recordings = join(session, 'recordings')
  await mkdir(recordings, { recursive: true })
  const server = createServer((req, res) => {
    void serveSessionMedia(req, res, session, req.url.slice(1)).catch(error => res.destroy(error))
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    await rm(dir, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const endpoint = { host: '127.0.0.1', port: server.address().port }
  const send = (path, { method = 'GET', headers } = {}) => new Promise((resolve, reject) => {
    const req = request({ ...endpoint, method, path, headers }, async response => {
      try {
        const chunks = []
        for await (const chunk of response) chunks.push(chunk)
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
    req.end()
  })
  return { dir, recordings, endpoint, send }
}

test('媒体 GET 流式返回完整字节，HEAD 返回元信息', async t => {
  const { recordings, send } = await setup(t)
  const types = {
    mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', WAV: 'audio/wav',
    ogg: 'audio/ogg', m4a: 'audio/mp4', mjpeg: 'video/x-motion-jpeg',
  }
  for (const [extension, type] of Object.entries(types)) {
    const filename = 'take-1.' + extension
    await writeFile(join(recordings, filename), Buffer.from([0, 1, 255]))
    const response = await send('/' + filename)
    assert.equal(response.status, 200)
    assert.equal(response.headers['accept-ranges'], 'bytes')
    assert.equal(response.headers['content-type'], type)
    assert.equal(response.headers['content-length'], '3')
    assert.deepEqual(response.body, Buffer.from([0, 1, 255]))
  }
  const head = await send('/take-1.mp4', { method: 'HEAD', headers: { range: 'bytes=0-0' } })
  assert.equal(head.status, 200)
  assert.equal(head.headers['content-length'], '3')
  assert.equal(head.headers['accept-ranges'], 'bytes')
  assert.equal(head.headers['content-range'], undefined)
  assert.equal(head.body.length, 0)

  const post = await send('/take-1.mp4', { method: 'POST' })
  assert.equal(post.status, 405)
  assert.equal(post.headers.allow, 'GET, HEAD')
})

test('单段 Range 支持闭区间、开放尾部、后缀和超长端点', async t => {
  const { recordings, send } = await setup(t)
  await writeFile(join(recordings, 'take.webm'), '0123456789')
  const cases = [
    ['bytes=2-4', '234', 'bytes 2-4/10'],
    ['bytes=7-', '789', 'bytes 7-9/10'],
    ['bytes=-2', '89', 'bytes 8-9/10'],
    ['bytes=9-99', '9', 'bytes 9-9/10'],
    ['bytes=-9999999999999999999999999', '0123456789', 'bytes 0-9/10'],
    ['bytes=0008-9999999999999999999999999', '89', 'bytes 8-9/10'],
    ['BYTES=0-0', '0', 'bytes 0-0/10'],
  ]
  for (const [range, body, contentRange] of cases) {
    const response = await send('/take.webm', { headers: { range } })
    assert.equal(response.status, 206, range)
    assert.equal(response.headers['content-range'], contentRange)
    assert.equal(response.headers['content-length'], String(body.length))
    assert.equal(response.body.toString(), body)
  }
})

test('非法、越界与空文件 Range 返回 416 和总长度', async t => {
  const { recordings, send } = await setup(t)
  await writeFile(join(recordings, 'take.webm'), '0123456789')
  await writeFile(join(recordings, 'empty.webm'), '')
  const invalid = [
    '', 'bytes=10-', 'bytes=999999999999999999999-', 'bytes=6-3', 'bytes=-0',
    'bytes=-', 'bytes=2--3', 'bytes=0-1,4-5', 'bytes=1.4-3', 'bytes=0 -1',
  ]
  for (const range of invalid) {
    const response = await send('/take.webm', { headers: { range } })
    assert.equal(response.status, 416, range)
    assert.equal(response.headers['content-range'], 'bytes */10')
  }
  const empty = await send('/empty.webm', { headers: { range: 'bytes=0-' } })
  assert.equal(empty.status, 416)
  assert.equal(empty.headers['content-range'], 'bytes */0')
  const full = await send('/empty.webm')
  assert.equal(full.status, 200)
  assert.equal(full.headers['content-length'], '0')
})

test('只读取 recordings 内白名单中的常规文件', async t => {
  const { dir, recordings, send } = await setup(t)
  const outside = join(dir, 'private.mp4')
  await writeFile(outside, 'private')
  await writeFile(join(recordings, 'readme.txt'), 'private')
  await mkdir(join(recordings, 'folder.mp4'))
  for (const path of ['/../../private.mp4', '/..\\private.mp4', '/%2e%2e/private.mp4',
    '/C:/private.mp4', '/not-found.mp4', '/readme.txt', '/folder.mp4']) {
    const response = await send(path)
    assert.equal(response.status, 404, path)
    assert.equal(response.body.length, 0)
  }

  try {
    await symlink(outside, join(recordings, 'escape.mp4'), 'file')
    assert.equal((await send('/escape.mp4')).status, 404)
  } catch (error) {
    if (error.code !== 'EPERM') throw error
    t.diagnostic('当前 Windows 权限不允许创建文件符号链接')
  }

  const other = join(dir, 'other')
  await mkdir(other)
  await writeFile(join(other, 'private.mp4'), 'private')
  await rm(recordings, { recursive: true })
  await symlink(other, recordings, 'junction')
  assert.equal((await send('/private.mp4')).status, 404)
})

test('客户端提前断开时，销毁读取流并关闭已打开的文件句柄', { timeout: 5000 }, async t => {
  const { recordings, endpoint } = await setup(t)
  const file = join(recordings, 'large.mp4')
  const size = 32 * 1024 * 1024
  await writeFile(file, '')
  await truncate(file, size)

  const original = fs.createReadStream
  let stream
  let closed
  const method = t.mock.method(fs, 'createReadStream', (...args) => {
    stream = original(...args)
    closed = new Promise(resolve => stream.once('close', resolve))
    return stream
  })
  syncBuiltinESMExports()
  t.after(() => {
    method.mock.restore()
    syncBuiltinESMExports()
  })

  await new Promise((resolve, reject) => {
    get({ ...endpoint, path: '/large.mp4' }, response => {
      response.on('error', reject)
      response.once('data', () => {
        try {
          assert.equal(response.statusCode, 200)
          assert.ok(Number.isInteger(stream.fd))
          assert.ok(stream.bytesRead < size)
          response.destroy()
          resolve()
        } catch (error) {
          reject(error)
        }
      })
    }).on('error', reject)
  })
  await closed
  assert.equal(stream.destroyed, true)
  assert.equal(stream.closed, true)
  assert.equal(stream.fd, null)
  assert.ok(stream.bytesRead < size)
})
