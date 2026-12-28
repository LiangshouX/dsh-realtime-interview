import { test } from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { dirname, join } from 'node:path'
import { Writable } from 'node:stream'
import { runInNewContext } from 'node:vm'
import { apply } from '../index.js'
import { BrowserCamera, capturePage, locateChromium } from '../src/host/camera-browser.js'
import { CameraService, FRAME_BOUNDARY, deviceSelector, locateFfmpeg, parseDeviceList } from '../src/host/camera.js'

/**
 * ffmpeg 的 `-list_devices` 输出长这样（stderr）：
 *
 * ```
 * [dshow @ 000002472ff5a440] "XiaoMi USB 2.0 Webcam" (video)
 * [dshow @ 000002472ff5a440]   Alternative name "@device_pnp_\\?\usb#..."
 * [dshow @ 000002472ff5a440] "麦克风阵列 (适用于数字麦克风的英特尔® 智音技术)" (audio)
 * [dshow @ 000002472ff5a440]   Alternative name "@device_cm_{...}"
 * ```
 */
const SAMPLE = `
[dshow @ 000002472ff5a440] "XiaoMi USB 2.0 Webcam" (video)
[dshow @ 000002472ff5a440]   Alternative name "@device_pnp_\\\\?\\usb#vid_2b7e&pid_c640#global"
[dshow @ 000002472ff5a440] "麦克风阵列 (适用于数字麦克风的英特尔® 智音技术)" (audio)
[dshow @ 000002472ff5a440]   Alternative name "@device_cm_{33D9A762-90C8-11D0-BD43-00A0C911CE86}"
[dshow @ 000002472ff5a440]   Alternative name "@device_wave_{87356374-D4F0-47C4-BB49-97827E009E7A}"
`

test('设备列表解析：分出视频与音频', () => {
  const { video, audio } = parseDeviceList(SAMPLE)
  assert.equal(video.length, 1)
  assert.equal(audio.length, 1)
  assert.equal(video[0].name, 'XiaoMi USB 2.0 Webcam')
  assert.equal(audio[0].name, '麦克风阵列 (适用于数字麦克风的英特尔® 智音技术)')
})

test('设备列表解析：带上替代名（没有空格的稳定路径）', () => {
  const { video, audio } = parseDeviceList(SAMPLE)
  // 样例里的 `\\\\` 在 JS 字符串里是**两个**反斜杠——ffmpeg 打印的就是两个。
  assert.equal(video[0].alt, '@device_pnp_\\\\?\\usb#vid_2b7e&pid_c640#global')
  // 音频设备有两个替代名——取第一个就够。
  assert.equal(audio[0].alt, '@device_cm_{33D9A762-90C8-11D0-BD43-00A0C911CE86}')
})

test('设备选择器：优先用替代名', () => {
  // **为什么优先替代名。** 显示名里有空格和中文，经过 shell 会被拆开，
  // 于是报一个莫名其妙的「找不到设备」。替代名是设备路径，没有空格。
  const selector = deviceSelector({ name: 'XiaoMi USB 2.0 Webcam', alt: '@device_pnp_\\?\\usb#x' })
  assert.equal(selector, 'video=@device_pnp_\\?\\usb#x')
  assert.equal(selector.includes(' '), false)
})

test('设备选择器：没有替代名时退回显示名', () => {
  const selector = deviceSelector({ name: '普通摄像头', alt: '' })
  assert.equal(selector, 'video=普通摄像头')
})

test('设备列表解析：空输入不炸', () => {
  const { video, audio } = parseDeviceList('')
  assert.deepEqual(video, [])
  assert.deepEqual(audio, [])
  assert.deepEqual(parseDeviceList(undefined).video, [])
})

test('ffmpeg 定位：配置里的路径优先', async () => {
  // 指向一个真实存在的东西——本机的 ffmpeg 在 PATH 上，但显式路径必须赢。
  const found = await locateFfmpeg({ ffmpegPath: 'ffmpeg' })
  if (found !== undefined) {
    assert.equal(found.source, 'config')
    assert.equal(found.path, 'ffmpeg')
  }
})

test('ffmpeg 定位：路径不存在时如实返回「没有」，不假装有', async () => {
  // **这是「机器没装 ffmpeg」那条降级路径的核心。**
  // 找不到就返回 undefined，让界面说「这台机器上没有摄像头采集程序」，
  // 而不是假装摄像头坏了、或者让用户去系统设置里白找。
  const found = await locateFfmpeg({ ffmpegPath: 'definitely-not-a-real-ffmpeg-binary-xyz' })
  assert.equal(found, undefined)
})

// ── 摄像头打不开时的"人话"翻译 ────────────────────────────────────────────

test('明确说"被占用"时，才说占用', async () => {
  const { explainCameraFailure } = await import('../src/host/camera.js')
  const explained = explainCameraFailure('Could not run graph (sometimes caused by a device already in use by other application)')
  assert.match(explained.reason, /占用/)
  assert.match(explained.hint, /微信|Chrome/)
})

test('绑定/激活失败（I/O error）不能说成"被占用"——实测可能是系统打不开', async () => {
  const { explainCameraFailure } = await import('../src/host/camera.js')
  for (const detail of [
    '[dshow @ 000] Unable to BindToObject for BisonCam,NB Pro',
    '[in#0 @ 000] Error opening input: I/O error',
  ]) {
    const explained = explainCameraFailure(detail)
    assert.match(explained.reason, /系统打不开/)
    assert.doesNotMatch(explained.reason, /占用/)
    assert.match(explained.hint, /物理开关|设备管理器/)
  }
})

test('设备名对不上与权限拒绝：给出不同的处理办法', async () => {
  const { explainCameraFailure } = await import('../src/host/camera.js')
  const missing = explainCameraFailure('Could not find video device with name [X] among source devices of type video')
  assert.match(missing.reason, /设备名/)
  assert.match(missing.hint, /重新/)
  const denied = explainCameraFailure('Access is denied')
  assert.match(denied.reason, /拒绝/)
  assert.match(denied.hint, /隐私/)
})

test('不认识的报错保留原文，不编造原因', async () => {
  const { explainCameraFailure } = await import('../src/host/camera.js')
  const explained = explainCameraFailure('something weird happened')
  assert.equal(explained.reason, 'something weird happened')
  assert.ok(explained.hint.length > 0)
})

test('浏览器采集通道：显式配置优先，配置错时不偷偷换成别的', async () => {
  const found = locateChromium({ chromiumPath: process.execPath })
  assert.equal(found?.source, 'config')
  assert.equal(found?.path, process.execPath)
  assert.equal(locateChromium({ chromiumPath: 'D:/definitely/not/here/chrome.exe' }), undefined)
})

test('浏览器采集通道的页面包含 getUserMedia 与回传帧的地址', async () => {
  const page = capturePage({ width: 1280, height: 720, fps: 10 })
  assert.match(page, /getUserMedia/)
  assert.match(page, /\/frame/)
  assert.match(page, /1280/)
})

// ── 采集状态：陈旧状态不能冒充「还开着」─────────────────────────────────
//
// 这一版修的桌面端 bug：「切到设置页再切回来，开启摄像头不生效，
// 画面固定在退出前那一帧」。
//
// 根因有两层：
//   ① ffmpeg 进程可能已经自己退了（设备被抢走、驱动出错），
//      但 `backend` 与 `lastFrame` 还留着 → `start()` 以为「还开着」直接返回 ok，
//      预览于是把**退出前那一帧**当成现在的画面端出去；
//   ② `stop()` 杀进程是异步的，设备还没真正空出来，下一次 `start()`
//      就撞上「设备被占用」。

test('采集进程自己退了：start() 不能被「以为自己还开着」骗过去', async () => {
  const service = new CameraService()
  // 陈旧状态：后端写着 ffmpeg、最后一帧还在，但**进程已经不在了**。
  service.backend = 'ffmpeg'
  service.lastFrame = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  service.child = undefined

  let tried = 0
  service.startFfmpeg = async () => {
    tried += 1
    service.backend = 'ffmpeg'
    service.child = { exitCode: null }
    return { ok: true, device: { name: '测试摄像头' } }
  }
  service.startBrowser = async () => ({ ok: false, error: '不该走到这里' })

  const result = await service.start()
  assert.equal(tried, 1, '采集已经死了，start() 却直接返回「已开启」，没有真的重开')
  assert.equal(result.ok, true)
})

test('采集还活着：start() 直接复用，不重复开设备', async () => {
  const service = new CameraService()
  service.backend = 'ffmpeg'
  service.child = { exitCode: null }
  let tried = 0
  service.startFfmpeg = async () => { tried += 1; return { ok: true } }
  const result = await service.start()
  assert.equal(tried, 0, '还在采的时候不该重开一遍')
  assert.equal(result.ok, true)
})

test('采集已经死了：预览不再收到退出前那一帧', () => {
  const service = new CameraService()
  service.backend = 'ffmpeg'
  service.lastFrame = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  service.child = undefined // 进程已经退了

  const chunks = []
  service.attach({
    writeHead() {},
    write(chunk) { chunks.push(chunk) },
    on() {},
  })
  assert.equal(chunks.length, 0, '采集已经死了，还把退出前那一帧端了出去（画面定格在退出前）')
})

test('采集还活着：预览立刻拿到当前这一帧', () => {
  const service = new CameraService()
  service.backend = 'ffmpeg'
  service.lastFrame = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  service.child = { exitCode: null }

  const chunks = []
  service.attach({
    writeHead() {},
    write(chunk) { chunks.push(chunk) },
    on() {},
  })
  assert.ok(chunks.length > 0, '采集是活的，预览却拿不到当前这一帧')
})

test('stopAndWait：等采集进程真的退出，设备才算空出来', async () => {
  const service = new CameraService()
  const child = new EventEmitter()
  child.exitCode = null
  child.signalCode = null
  child.kill = () => {
    setTimeout(() => {
      child.exitCode = 0
      child.emit('close', 0)
    }, 30)
  }
  service.child = child
  service.backend = 'ffmpeg'
  service.hasFrame = true
  service.lastFrame = Buffer.from([0xff, 0xd8])

  const started = Date.now()
  await service.stopAndWait(1000)
  assert.equal(service.backend, undefined, '停了之后后端标记还在')
  assert.equal(service.child, undefined)
  assert.ok(Date.now() - started >= 25, '没有等进程退出就返回了——设备这时还被占着')
})

const JPEG_FRAME = Buffer.from('ffd8ffda000201ff00d9ffd002ffd9', 'hex')

function restoreBuiltins(t) {
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
}

function fakeProcess(pid) {
  const child = new EventEmitter()
  child.pid = pid
  child.exitCode = null
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.close = (code = 0) => {
    child.exitCode = code
    child.emit('close', code)
  }
  child.kill = () => child.close()
  return child
}

function mockRecording(t, convert = () => ({})) {
  const files = new Map()
  let directory
  let stream
  const encoders = []
  const camera = new CameraService()
  camera.backend = 'chromium-mf'
  camera.browserSession = { started: true, status: () => ({}), stop: async () => {} }
  t.mock.method(fs, 'mkdirSync', (path, options) => {
    assert.deepEqual(options, { recursive: true })
    directory = path
  })
  t.mock.method(fs, 'createWriteStream', path => {
    assert.equal(dirname(path), directory)
    files.set(path, Buffer.alloc(0))
    stream = new Writable({
      write(chunk, encoding, done) {
        files.set(path, Buffer.concat([files.get(path), chunk]))
        done()
      },
    })
    return stream
  })
  t.mock.method(fsp, 'stat', async path => {
    if (!files.has(path)) throw new Error('file missing')
    return { isFile: () => true, size: files.get(path).length }
  })
  t.mock.method(fsp, 'rename', async (source, target) => {
    files.set(target, files.get(source))
    files.delete(source)
  })
  t.mock.method(fsp, 'rm', async path => { files.delete(path) })
  t.mock.method(childProcess, 'spawn', (command, args) => {
    assert.equal(command, 'fake-ffmpeg')
    assert.equal(stream.closed, true, '转码前必须等录制句柄关闭')
    const codec = args[args.indexOf('-c:v') + 1]
    assert.ok(args.indexOf('-r') < args.indexOf('-i'))
    if (codec === 'mpeg4') assert.equal(args[args.indexOf('-q:v') + 1], '4')
    encoders.push(codec)
    const child = fakeProcess()
    const { code = 0, output, error } = convert(codec)
    queueMicrotask(() => {
      if (output !== undefined) files.set(args.at(-1), Buffer.from(output))
      if (error !== undefined) child.stderr.emit('data', error)
      child.close(code)
    })
    return child
  })
  restoreBuiltins(t)
  return {
    camera, files, encoders,
    start() {
      const { ok, path } = camera.startRecording(join('test-dossier', 'recordings'), 'capture')
      assert.equal(ok, true)
      camera.publishFrame(JPEG_FRAME)
      return { path, stream }
    },
  }
}

test('chromium-mf 停录：找不到 ffmpeg 时原样返回 MJPEG', async t => {
  const { camera, files, encoders, start } = mockRecording(t)
  const { path } = start()
  const ensureFfmpeg = t.mock.method(camera, 'ensureFfmpeg', async () => ({ ok: false }))
  assert.deepEqual(await camera.stopRecording(), {
    ok: true, path, frames: 1, format: 'mjpeg',
    warning: '未检测到 ffmpeg，已保留原始 MJPEG 录像文件',
  })
  assert.equal(ensureFfmpeg.mock.callCount(), 1)
  assert.deepEqual(files.get(path), JPEG_FRAME)
  assert.deepEqual(encoders, [])
})

test('chromium-mf 停录：使用查到的 ffmpeg，libx264 失败时用 mpeg4 产出录像', async t => {
  const { camera, files, encoders, start } = mockRecording(t, codec => codec === 'libx264'
    ? { code: 1, output: 'partial', error: 'Unknown encoder libx264' }
    : { output: 'complete mp4' })
  const { path } = start()
  camera.ensureFfmpeg = async () => ({ ok: true, path: 'fake-ffmpeg' })
  assert.equal(camera.ffmpeg, undefined)
  const target = path.replace(/\.mjpeg$/, '.mp4')
  assert.deepEqual(await camera.stopRecording(), { ok: true, path: target, frames: 1 })
  assert.deepEqual(encoders, ['libx264', 'mpeg4'])
  assert.deepEqual([...files], [[target, Buffer.from('complete mp4')]])
})

test('转码退出 0 但产物为空或缺失时保留原片，也不能把旧 MP4 当成功', async t => {
  const { camera, files, encoders, start } = mockRecording(t, codec => codec === 'libx264' ? { output: '' } : {})
  const { path } = start()
  const target = path.replace(/\.mjpeg$/, '.mp4')
  files.set(target, Buffer.from('old mp4'))
  camera.ensureFfmpeg = async () => ({ ok: true, path: 'fake-ffmpeg' })
  const result = await camera.stopRecording()
  assert.equal(result.ok, false)
  assert.match(result.error, /非空文件.*已保留在卷宗目录/)
  assert.ok(result.error.includes(path))
  assert.deepEqual(encoders, ['libx264', 'mpeg4'])
  assert.deepEqual(files.get(path), JPEG_FRAME)
  assert.deepEqual(files.get(target), Buffer.from('old mp4'))
})

test('写入失败由录制流报告，摄像头继续预览且清除录制状态', async t => {
  const { camera, start } = mockRecording(t)
  const { stream } = start()
  const closed = new Promise(resolve => stream.once('close', resolve))
  stream.destroy(new Error('ENOSPC'))
  await closed
  assert.equal(camera.recording, undefined)
  assert.match(camera.status().error, /录像写入失败.*ENOSPC/)
  assert.equal(camera.status().running, true)
})

test('录像目录无法创建时同步返回错误，不打开文件流', t => {
  const camera = new CameraService()
  camera.backend = 'ffmpeg'
  camera.child = fakeProcess()
  t.mock.method(fs, 'mkdirSync', () => { throw new Error('EACCES') })
  const open = t.mock.method(fs, 'createWriteStream', () => assert.fail('目录创建失败后仍打开文件流'))
  restoreBuiltins(t)
  const result = camera.startRecording('unwritable-directory', 'capture')
  assert.equal(result.ok, false)
  assert.match(result.error, /录像目录建不出来.*EACCES/)
  assert.equal(open.mock.callCount(), 0)
})

test('stop、stopAndWait 和 reset 都会关闭录制句柄并保留已写入的帧', async t => {
  for (const method of ['stop', 'stopAndWait', 'reset']) {
    await t.test(method, async subtest => {
      const { camera, files, start } = mockRecording(subtest)
      const { path, stream } = start()
      const closed = once(stream, 'close')
      await camera[method]()
      if (method === 'stopAndWait') assert.equal(stream.closed, true)
      await closed
      assert.equal(camera.recording, undefined)
      assert.deepEqual(files.get(path), JPEG_FRAME)
    })
  }
})

test('并发 start 只开一次设备，并且启动结束后允许重试', async () => {
  const camera = new CameraService()
  camera.backendPreference = 'ffmpeg'
  let attempts = 0
  let finish
  camera.startFfmpeg = () => {
    attempts += 1
    return new Promise(resolve => { finish = resolve })
  }
  const first = camera.start()
  const second = camera.start()
  assert.equal(first, second)
  await Promise.resolve()
  assert.equal(attempts, 1)
  finish({ ok: false })
  assert.equal((await first).ok, false)
  const retry = camera.start()
  await Promise.resolve()
  assert.equal(attempts, 2)
  finish({ ok: true })
  assert.equal((await retry).ok, true)
})

test('stopAndWait 等 Chromium 释放设备，重启前不会打开另一个摄像头', async () => {
  const camera = new CameraService()
  let release
  const stopped = new Promise(resolve => { release = resolve })
  camera.backend = 'chromium-mf'
  camera.browserSession = { started: true, stop: () => stopped }
  let opened = false
  camera.startFfmpeg = async () => { opened = true; return { ok: true } }
  const stopping = camera.stopAndWait()
  const restart = camera.start()
  let finished = false
  void stopping.then(() => { finished = true })
  await Promise.resolve()
  assert.equal(finished, false)
  assert.equal(opened, false)
  release()
  await stopping
  assert.equal((await restart).ok, true)
})

test('启动进行中被停止时不再尝试另一个采集后端', async () => {
  const camera = new CameraService()
  let finish
  camera.startFfmpeg = () => new Promise(resolve => { finish = resolve })
  camera.startBrowser = async () => assert.fail('停止后仍然启动浏览器')
  const starting = camera.start()
  await Promise.resolve()
  const stopping = camera.stopAndWait()
  finish({ ok: false })
  assert.equal((await starting).ok, false)
  await stopping
  assert.equal(camera.status().running, false)
})

test('两条采集通道的运行中诊断复用活动设备', async () => {
  for (const backend of ['ffmpeg', 'chromium-mf']) {
    const camera = new CameraService()
    camera.backend = backend
    camera.device = { name: '活动设备', alt: 'device-id' }
    if (backend === 'ffmpeg') camera.child = fakeProcess()
    else camera.browserSession = { started: true, status: () => ({ browser: 'chrome' }) }
    camera.ensureFfmpeg = async () => assert.fail('活动设备不应再被探测')
    const diagnosis = await camera.diagnose()
    assert.equal(diagnosis.ok, true)
    assert.equal(diagnosis.backend, backend)
    assert.deepEqual(diagnosis.devices.video, [camera.device])
  }
})

test('ffmpeg 与 Chromium 定位均拒绝目录', async () => {
  const directory = dirname(process.execPath)
  assert.equal(await locateFfmpeg({ ffmpegPath: directory }), undefined)
  assert.equal(locateChromium({ chromiumPath: directory }), undefined)
})

test('MJPEG 解析跨块跳过 APP/COM 内嵌 JPEG，处理转义和多扫描段', () => {
  const camera = new CameraService()
  const frames = []
  camera.publishFrame = frame => frames.push(frame)
  // APP1 和 COM 各含一个缩略图，之后有两段 SOS 扫描及真实 EOI。
  const jpeg = Buffer.from('ffd8ffe100084578ffd8ffd9fffe0006ffd8ffd9ffda000201ff00d9ffd002ffda000203ffd9', 'hex')
  for (const byte of jpeg.subarray(0, -1)) camera.onFrameChunk(Buffer.from([byte]))
  assert.deepEqual(frames, [])
  camera.onFrameChunk(Buffer.concat([jpeg.subarray(-1), JPEG_FRAME]))
  assert.deepEqual(frames, [jpeg, JPEG_FRAME])
  assert.equal(camera.pending.length, 0)
})

test('畸形 MJPEG 最多保留 8 MiB 待解析数据，随后可以重新同步', () => {
  const camera = new CameraService()
  const maximum = 8 * 1024 * 1024
  camera.onFrameChunk(Buffer.concat([Buffer.from('ffd8', 'hex'), Buffer.alloc(maximum - 2)]))
  assert.equal(camera.pending.length, maximum)
  camera.onFrameChunk(Buffer.from([0, 0xff]))
  assert.ok(camera.pending.length <= 1)
  camera.onFrameChunk(JPEG_FRAME.subarray(1))
  assert.deepEqual(camera.lastFrame, JPEG_FRAME)
})

test('慢预览客户端跳帧，恢复后与其他客户端使用相同的 multipart 边界', () => {
  const camera = new CameraService()
  const response = () => ({
    chunks: [], writableLength: 0,
    writeHead(status, headers) { assert.ok(headers['content-type'].endsWith(`boundary=${FRAME_BOUNDARY}`)) },
    write(chunk) { this.chunks.push(chunk) },
    on() {},
  })
  const slow = response()
  const fast = response()
  camera.attach(slow)
  camera.attach(fast)
  slow.writableLength = 2 * 1024 * 1024 + 1
  camera.publishFrame(JPEG_FRAME)
  assert.deepEqual(slow.chunks, [])
  assert.deepEqual(fast.chunks, [
    `--${FRAME_BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${JPEG_FRAME.length}\r\n\r\n`,
    JPEG_FRAME, '\r\n',
  ])
  slow.writableLength = 0
  camera.publishFrame(JPEG_FRAME)
  assert.deepEqual(slow.chunks, fast.chunks.slice(0, 3))
})

test('浏览器桥接校验 Token / Origin，首次失败和进程崩溃后都能重新启动', { timeout: 8000 }, async t => {
  const frames = []
  const browser = new BrowserCamera({ chromiumPath: process.execPath, onFrame: frame => frames.push(frame) })
  let profiles = 0
  const removed = []
  const spawned = new EventEmitter()
  const exits = []
  t.mock.method(fsp, 'mkdtemp', async prefix => `${prefix}fake-${++profiles}`)
  t.mock.method(fsp, 'rm', async dir => { removed.push(dir) })
  t.mock.method(childProcess, 'spawn', (command, args) => {
    if (command === 'taskkill') {
      assert.deepEqual(args.slice(2), ['/T', '/F'])
      const child = exits.find(item => item.pid === Number(args[1]))
      const killer = fakeProcess()
      queueMicrotask(() => { child.close(); killer.close() })
      return killer
    }
    assert.equal(command, process.execPath)
    const child = fakeProcess(4000 + profiles)
    exits.push(child)
    const url = new URL(args.at(-1))
    const profile = args.find(arg => arg.startsWith('--user-data-dir=')).slice('--user-data-dir='.length)
    spawned.emit('browser', { child, profile, url })
    return child
  })
  syncBuiltinESMExports()
  t.after(async () => {
    await browser.stop()
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })

  const start = async () => {
    const launched = once(spawned, 'browser')
    const result = browser.start()
    const [capture] = await launched
    assert.match(capture.url.pathname, /^\/[0-9a-f]{32}$/)
    return { ...capture, result }
  }
  const bridge = async (url, path, method, origin, body) => {
    const response = await fetch(new URL(path, url), {
      method, headers: origin === undefined ? {} : { Origin: origin }, body,
    })
    return [response.status, await response.text()]
  }

  const first = await start()
  const [reported] = await bridge(first.url, `${first.url.pathname}/frame`, 'POST', first.url.origin,
    JSON.stringify({ error: 'camera denied' }))
  assert.equal(reported, 204)
  assert.match((await first.result).error, /camera denied/)
  assert.deepEqual(removed, [first.profile])
  assert.equal(browser.server, undefined)

  const second = await start()
  assert.notEqual(second.url.pathname, first.url.pathname)
  assert.equal(browser.error, '')
  const framePath = `${second.url.pathname}/frame`
  for (const [path, method, origin] of [
    ['/', 'GET', undefined],
    [second.url.pathname, 'GET', 'https://example.invalid'],
    [framePath, 'GET', second.url.origin],
    [framePath, 'POST', undefined],
    [framePath, 'POST', 'null'],
    [framePath, 'POST', 'https://example.invalid'],
    [`${first.url.pathname}/frame`, 'POST', second.url.origin],
  ]) {
    assert.equal((await bridge(second.url, path, method, origin, method === 'POST' ? JPEG_FRAME : undefined))[0], 403)
  }
  assert.deepEqual(frames, [])
  const [pageStatus, page] = await bridge(second.url, second.url.pathname, 'GET')
  assert.equal(pageStatus, 200)
  assert.match(page, /getUserMedia/)
  assert.equal((await bridge(second.url, framePath, 'POST', second.url.origin, JPEG_FRAME))[0], 204)
  assert.equal((await second.result).ok, true)
  assert.deepEqual(frames, [JPEG_FRAME])

  const server = browser.server
  second.child.close(1)
  assert.equal(browser.status().started, false)
  const camera = new CameraService()
  camera.backend = 'chromium-mf'
  camera.browserSession = browser
  camera.lastFrame = JPEG_FRAME
  assert.equal(camera.status().running, false)
  await browser.stop()
  assert.equal(server.listening, false)
  assert.equal(browser.userDataDir, undefined)
  assert.deepEqual(removed, [first.profile, second.profile])

  const third = await start()
  assert.equal((await bridge(third.url, `${third.url.pathname}/frame`, 'POST', third.url.origin, JPEG_FRAME))[0], 204)
  assert.equal((await third.result).ok, true)
  await browser.stop()
  assert.equal(third.child.exitCode, 0)
  assert.deepEqual(removed, [first.profile, second.profile, third.profile])
})

test('采集页在 JPEG 编码和发送期间跳过采样，尺寸相同时复用画布', async () => {
  const page = capturePage()
  const script = page.split('<script>')[1].split('</script>')[0]
  let tick
  let finishBlob
  let finishPost
  let draws = 0
  const sizes = []
  const video = { videoWidth: 1280, videoHeight: 720, play: async () => {} }
  const canvas = {
    size: { width: 0, height: 0 },
    get width() { return this.size.width },
    set width(value) { this.size.width = value; sizes.push(value) },
    get height() { return this.size.height },
    set height(value) { this.size.height = value; sizes.push(value) },
    getContext: () => ({ drawImage() { draws += 1 } }),
    toBlob(resolve) { finishBlob = resolve },
  }
  await runInNewContext(script, {
    navigator: { mediaDevices: { getUserMedia: async () => ({}) } },
    document: { createElement: () => video, getElementById: () => canvas },
    location: { pathname: '/token' },
    setInterval(callback) { tick = callback },
    fetch(path, { body }) {
      assert.equal(path, '/token/frame')
      assert.equal(body, JPEG_FRAME)
      return new Promise(resolve => { finishPost = resolve })
    },
  })
  const first = tick()
  await tick()
  assert.equal(draws, 1)
  finishBlob(JPEG_FRAME)
  await tick()
  assert.equal(draws, 1)
  finishPost()
  await first
  const second = tick()
  assert.equal(draws, 2)
  finishBlob(null)
  await second
  assert.deepEqual(sizes, [1280, 720])
  video.videoWidth = 640
  const resized = tick()
  finishBlob(null)
  await resized
  assert.deepEqual(sizes, [1280, 720, 640])
})

test('插件技能和 API 在单层 effect 内注册，卸载时调用 stopAndWait', t => {
  const existsSync = fs.existsSync
  t.mock.method(fs, 'existsSync', path => String(path).endsWith(join('build', 'skills')) || existsSync(path))
  restoreBuiltins(t)
  let depth = 0
  let registeredSkills = 0
  let registeredRoutes = 0
  const disposers = []
  const ctx = {
    effect(factory) {
      depth += 1
      assert.equal(depth, 1)
      const dispose = factory()
      disposers.push(dispose)
      depth -= 1
      return dispose
    },
    get: () => ({ registerProvider() {
      assert.equal(depth, 1)
      registeredSkills += 1
      return () => { registeredSkills -= 1 }
    } }),
    webServer: { register() {
      assert.equal(depth, 1)
      registeredRoutes += 1
      return () => { registeredRoutes -= 1 }
    } },
    tools: { register: () => () => {} },
  }
  apply(ctx, {})
  assert.equal(registeredSkills, 1)
  assert.equal(registeredRoutes, 1)
  const stop = t.mock.method(ctx.interviewer.camera, 'stopAndWait', async () => {})
  for (const dispose of disposers.reverse()) dispose?.()
  assert.equal(stop.mock.callCount(), 1)
  assert.equal(registeredSkills, 0)
  assert.equal(registeredRoutes, 0)
})

