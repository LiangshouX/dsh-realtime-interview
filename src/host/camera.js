/**
 * Host-side camera capture — the way out of the desktop host's camera block.
 *
 * ## 为什么需要这一层
 *
 * DSH 桌面端的 `installMicrophonePermissions`（读自 `app.asar`）只放行
 * `mediaTypes === ['audio']` 的纯音频请求，`setPermissionCheckHandler` 对
 * `mediaType !== 'audio'` 一律返回 false。摄像头请求在 **Electron 主进程**
 * 就被 `callback(false)` 拒了——**压根没走到 Windows 的隐私设置那一步**，
 * 所以「去系统设置放行摄像头」是无效指引。
 *
 * 但插件的 Host 半边跑在 **DSH 的 Node 宿主进程**里，那儿没有 Electron 的
 * 权限闸门。于是摄像头可以由 Host 直接采，浏览器只负责显示。
 *
 * ## 一个必须知道的硬约束：摄像头是独占的
 *
 * 实测（Windows + dshow）：同一时刻**只有一个进程能打开摄像头**，第二个
 * 进程直接报 `I/O error`。麦克风则可以共享。
 *
 * 所以**预览和录像必须来自同一个 ffmpeg 进程**。本模块的取舍是：
 *
 * - ffmpeg 只做一件事：把摄像头画面转成 **MJPEG 帧流**写到 stdout；
 * - Node 这边 **tee**（复制）每一帧：一份推给预览客户端，一份（录像时）
 *   追加进录像文件。
 *
 * 为什么不直接让 ffmpeg 写 mp4？因为「开始/停止录像」是运行时的开关，
 * 而 ffmpeg 的输出目标在启动时就定死了——中途加一路输出就得重启进程，
 * 重启意味着**放开再独占摄像头**，预览会黑一下，别的程序还可能抢走设备。
 * tee 的方案让 ffmpeg 进程**从头到尾只跑一次**，摄像头一次都不放手。
 *
 * 录像文件先存成拼接的 `.mjpeg`（就是一堆 JPEG 帧），停止录像时再用
 * ffmpeg **从文件转码**成 mp4——文件转文件不碰摄像头，没有独占问题。
 *
 * ## 预览怎么送到浏览器
 *
 * 走 **multipart/x-mixed-replace** 的 MJPEG 流：一条长连接，服务端把每帧
 * JPEG 按边界推过去，浏览器 `<img src="…">` 直接吃这个流。浏览器端
 * **一行 JS 都不用写**。
 *
 * 但 DSH 桌面端把应用页的请求**转发**给 Host（`forwardWebRequest`），
 * 转发链路上 `content-length`/`transfer-encoding` 被剥掉——所以流式响应
 * 必须是 **chunked 的**，不能带 `content-length`。因此这里用 `res.write()`
 * 逐帧写，不设长度。
 *
 * ## ffmpeg 不一定有怎么办
 *
 * ffmpeg **不是** Windows 自带的，也不是 Node 自带的——它是个独立的第三方
 * 程序。这台机器上有 `D:\ProgramFils\ffmpeg\bin\ffmpeg.exe`，但别人的机器
 * 未必有。
 *
 * 所以定位顺序是：`config.ffmpegPath` → `DSH_FFMPEG_PATH` 环境变量 →
 * `PATH` 上的 `ffmpeg` → 若干常见安装位置。**全都找不到就是「没有摄像头
 * 通路」**，如实返回给界面，让界面说清怎么装（而不是假装摄像头坏了）。
 * 面试本身不受影响：麦克风、键盘、报告全都照常。
 *
 * ## 这个模块不做什么
 *
 * - 不碰浏览器的 `getUserMedia`——麦克风那条路桌面端是通的（纯音频请求
 *   能过），没必要重造。摄像头只走这里。
 * - 不做鉴权；鉴权由 `api.js` 的同源闸门负责，这里只管「把帧交给它」。
 */

import { spawn } from 'node:child_process'
import { constants, createWriteStream, mkdirSync, statSync } from 'node:fs'
import { access, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { BrowserCamera, locateChromium } from './camera-browser.js'
import { transcodeConcatMjpeg } from './muxer.js'

/** MIME type of the streaming preview format. */
export const MJPEG_CONTENT_TYPE = 'multipart/x-mixed-replace; boundary=--dshframe'

/** The multipart boundary used in the preview stream. */
export const FRAME_BOUNDARY = '--dshframe'

const JPEG_SOI = Buffer.from([0xff, 0xd8])
const MAX_PENDING_BYTES = 8 * 1024 * 1024
const MAX_CLIENT_BUFFER_BYTES = 2 * 1024 * 1024

/** How long to wait for ffmpeg to produce its first frame before giving up. */
const FIRST_FRAME_TIMEOUT_MS = 8000

/** How long to wait for the device list to come back. */
const DEVICE_LIST_TIMEOUT_MS = 8000

/** Frames per second requested from the camera. */
const PREVIEW_FPS = 10

/** JPEG quality for the preview stream (2 = best, 31 = worst). */
const PREVIEW_QUALITY = 5

/**
 * Preview frame size.
 *
 * 720p is enough to see the candidate's face on a panel, and it keeps each
 * JPEG around 45 KiB — a 10 fps stream is then ~450 KiB/s, which the local
 * host link carries without buffering.
 */
const PREVIEW_WIDTH = 1280
const PREVIEW_HEIGHT = 720

/**
 * ffmpeg 的定位顺序：**用户配置 → 环境变量 → PATH → where**。
 *
 * **不要硬编码候选路径。** 曾经写死过 `D:\ProgramFils\ffmpeg\...` 这种
 * 路径，结果在开发机上"碰巧能用"、换台机器就完全失效，而且还会把别人
 * 装在不同版本目录里的 ffmpeg 漏掉。安装位置是**这台机器的事实**，
 * 该由用户在设置页里填（写进 profile 的设置文件），不该由插件猜。
 *
 * 没有配置时靠 PATH 与系统的 `where` 兜底；两者都找不到，就如实说
 * 「这台机器没有摄像头采集程序」，并给出让用户填路径/安装的入口。
 */
/**
 * Split ffmpeg's `-list_devices` output into structured device lists.
 *
 * ffmpeg writes the device list to **stderr** and exits non-zero (it always
 * errors out because there's no real input), so the output has to be parsed
 * out of the error text. Each device line looks like:
 *
 * ```
 * [dshow @ 000002472ff5a440] "XiaoMi USB 2.0 Webcam" (video)
 * [dshow @ 000002472ff5a440]   Alternative name "@device_pnp_\\?\usb#..."
 * ```
 *
 * **`(none)` 也要认。** ffmpeg 7.x 在设备**打不开**（被占用、驱动未就绪）
 * 时会把类型标成 `(none)` 而不是 `(video)`。只认 `(video)` 的解析器会把这台
 * 摄像头整个丢掉，界面上就变成"没有找到摄像头设备"——把真正的原因藏了。
 *
 * @param {string} text combined stdout+stderr of the probe
 * @returns {{video: Array<{name: string, alt: string}>, audio: Array<{name: string, alt: string}>}}
 */
export function parseDeviceList(text) {
  const video = []
  const audio = []
  /** The device the last "Alternative name" belongs to. */
  let current
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    const alternative = /Alternative name\s+"(.+)"/.exec(line)
    if (alternative !== null) {
      if (current !== undefined && current.alt === '') current.alt = alternative[1]
      continue
    }
    // (video) 视频；(audio) 音频；(none) 无法判定类型 —— 多半是打不开，
    // 按视频保留，让后面的抓帧去报告真正的原因。
    const device = /"(.+)"\s+\((video|audio|none)\)/.exec(line)
    if (device === null) continue
    const entry = { name: device[1], alt: '', kind: device[2] }
    if (device[2] === 'audio') audio.push(entry)
    else video.push(entry)
    current = entry
  }
  return { video, audio }
}

/**
 * The argument that selects a dshow device.
 *
 * **Always prefer the alternative name.** Display names contain spaces and
 * CJK characters; passing them through a shell mangles them, and a mangled
 * name fails with a confusing "could not find device" instead of a clear one.
 * The alternative name is a stable device path with no spaces.
 *
 * @param {{name: string, alt: string}} device
 * @returns {string}
 */
export function deviceSelector(device) {
  const value = device.alt !== '' ? device.alt : device.name
  return `video=${value}`
}

/**
 * Locate an ffmpeg executable.
 *
 * Order: explicit config → environment variable → PATH → common locations.
 * A candidate only counts if it is actually executable.
 *
 * @param {{ffmpegPath?: string}} [options]
 * @returns {Promise<{path: string, source: string} | undefined>}
 */
export async function locateFfmpeg(options = {}) {
  const explicit = typeof options.ffmpegPath === 'string' ? options.ffmpegPath.trim() : ''
  if (explicit !== '') {
    const resolved = await resolveExecutable(explicit)
    if (resolved !== undefined) return { path: resolved, source: 'config' }
    return undefined
  }

  const fromEnv = typeof process.env.DSH_FFMPEG_PATH === 'string' ? process.env.DSH_FFMPEG_PATH.trim() : ''
  if (fromEnv !== '') {
    const resolved = await resolveExecutable(fromEnv)
    if (resolved !== undefined) return { path: resolved, source: 'env' }
  }

  // PATH：直接跑一次 `-version` 验证它真能执行（bare name 交给 OS 解析）。
  const fromPath = await resolveExecutable('ffmpeg')
  if (fromPath !== undefined) return { path: fromPath, source: 'path' }

  // PATH 上有但 Node 的 spawn 取不到时（少见：PATH 只在用户 shell 里），
  // 用系统的 `where` 再确认一次。
  if (process.platform === 'win32') {
    const fromWhere = await whereFfmpeg()
    if (fromWhere !== undefined) return { path: fromWhere, source: 'where' }
  }

  // **到此为止，不再猜安装位置。** 找不到就是找不到：让用户在设置页填。
  return undefined
}

/**
 * Ask Windows' own resolver where ffmpeg is.
 *
 * @returns {Promise<string | undefined>}
 */
async function whereFfmpeg() {
  try {
    const result = await runProcess('where', ['ffmpeg'], { timeoutMs: 5000 })
    if (result.code !== 0) return undefined
    const first = result.stdout.split(/\r?\n/).map(line => line.trim()).find(line => line !== '')
    if (first === undefined) return undefined
    return await resolveExecutable(first)
  } catch {
    return undefined
  }
}

/**
 * Turn ffmpeg's terse stderr into something a person can act on.
 *
 * **为什么单独成函数。** 用户看到的"摄像头打不开"必须能区分三种原因：
 * 被别的程序占着、设备名对不上、驱动/权限问题。这三种的处理办法完全不同，
 * 混成一句话就等于没说。
 *
 * @param {string} detail ffmpeg stderr 的最后一行
 * @returns {{reason: string, hint: string}}
 */
export function explainCameraFailure(detail) {
  const text = String(detail ?? '')
  if (/already in use by other application/i.test(text)) {
    return {
      reason: '摄像头被别的程序占用',
      hint: '关掉可能占用摄像头的程序（微信、Chrome/Edge 的网页会议、钉钉、飞书、OBS）再点重试。',
    }
  }
  if (/Could not run graph|Unable to BindToObject|I\/O error/i.test(text)) {
    return {
      reason: '系统打不开这个摄像头（设备在、驱动正常，但 DirectShow 激活失败）',
      hint: '如果 Windows「相机」应用能看到画面、只有这里失败，说明相机走的是 Media Foundation、'
        + '而 DirectShow 这条路坏了。最有效的修复是把驱动换回微软通用 UVC 驱动：'
        + '设备管理器 → 摄像头 → 更新驱动程序 → 浏览我的电脑 → 让我从列表中选取 → 选「USB Video Device」（USB 视频设备）→ 安装。'
        + '其他可试：① 笔记本摄像头物理开关 / Fn 热键；② 禁用再启用设备；③ 重启；④ 更新厂商驱动。',
    }
  }
  if (/Could not find video device|among source devices/i.test(text)) {
    return {
      reason: '设备名对不上',
      hint: '重新点一次「启动摄像头」让插件重新枚举设备；如果仍然失败，把摄像头拔插一次再试。',
    }
  }
  if (/Access is denied|Permission denied|not permitted/i.test(text)) {
    return {
      reason: '系统拒绝了摄像头访问',
      hint: '打开 Windows 设置 → 隐私和安全性 → 摄像头，确认「允许应用访问你的摄像头」和「允许桌面应用访问你的摄像头」都是开。',
    }
  }
  return {
    reason: detail.trim() !== '' ? detail.trim() : 'ffmpeg 没有给出原因',
    hint: '把这条信息发给助手，它会根据 ffmpeg 的原始输出继续排查。',
  }
}

/**
 * Resolve a command to an absolute, executable path.
 *
 * @param {string} command
 * @returns {Promise<string | undefined>}
 */
async function resolveExecutable(command) {
  const looksLikePath = command.includes('/') || command.includes('\\')
  if (!looksLikePath) {
    // Bare name: let the OS resolve it through PATH.
    try {
      const result = await runProcess(command, ['-version'], { timeoutMs: 5000 })
      if (result.code === 0) return command
    } catch {
      return undefined
    }
    return undefined
  }
  try {
    if (!statSync(command).isFile()) return undefined
    await access(command, constants.X_OK)
  } catch {
    return undefined
  }
  return command
}

/**
 * Run a process and collect its output.
 *
 * @param {string} command
 * @param {string[]} args
 * @param {{timeoutMs?: number}} [options]
 * @returns {Promise<{code: number, stdout: string, stderr: string}>}
 */
function runProcess(command, args, options = {}) {
  return new Promise(resolvePromise => {
    let child
    try {
      child = spawn(command, args, { windowsHide: true })
    } catch (error) {
      resolvePromise({ code: -1, stdout: '', stderr: String(error) })
      return
    }
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = code => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({ code, stdout, stderr })
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch { /* 已经退出了 */ }
      finish(-1)
    }, options.timeoutMs ?? DEVICE_LIST_TIMEOUT_MS)
    child.stdout?.on('data', chunk => { stdout += String(chunk) })
    child.stderr?.on('data', chunk => { stderr += String(chunk) })
    child.on('error', error => { stderr += String(error); finish(-1) })
    child.on('close', code => finish(code ?? -1))
  })
}

/**
 * Try to pull exactly one frame from a camera device.
 *
 * 只抓一帧就退出：**不碰**正在用的摄像头独占状态，也不会在自检里把设备
 * 一直占着。抓到 ≥2 字节（JPEG 的 SOI）就算成功。
 *
 * @param {string} ffmpegPath
 * @param {{name: string, alt: string}} device
 * @param {number} [timeoutMs]
 * @returns {Promise<{ok: boolean, bytes: number, ms: number, detail?: string}>}
 */
export function probeCamera(ffmpegPath, device, timeoutMs = 6000) {
  return new Promise(resolvePromise => {
    const started = Date.now()
    let child
    try {
      child = spawn(ffmpegPath, [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'dshow', '-i', deviceSelector(device),
        '-frames:v', '1', '-f', 'mjpeg', 'pipe:1',
      ], { windowsHide: true })
    } catch (error) {
      resolvePromise({ ok: false, bytes: 0, ms: 0, detail: String(error) })
      return
    }
    let bytes = 0
    let stderr = ''
    let outcome
    const stop = value => {
      if (outcome !== undefined) return
      outcome = value
      clearTimeout(timer)
      try { child.kill() } catch { /* 已经退出 */ }
    }
    const timer = setTimeout(() => {
      const detail = stderr.trim().split(/\r?\n/).filter(line => line !== '').slice(-1)[0] ?? '抓帧超时'
      stop({ ok: false, detail })
    }, timeoutMs)
    child.stderr?.on('data', chunk => { stderr = `${stderr}${String(chunk)}`.slice(-2000) })
    child.stdout?.on('data', chunk => { bytes += chunk.length; if (bytes >= 2) stop({ ok: true }) })
    child.on('error', error => { outcome ??= { ok: false, detail: String(error) } })
    child.on('close', () => {
      clearTimeout(timer)
      const detail = stderr.trim().split(/\r?\n/).filter(line => line !== '').slice(-1)[0] ?? 'ffmpeg 退出'
      resolvePromise({ ...(outcome ?? { ok: false, detail }), bytes, ms: Date.now() - started })
    })
  })
}

/**
 * List the capture devices ffmpeg can see.
 *
 * @param {string} ffmpegPath
 * @returns {Promise<{video: Array<object>, audio: Array<object>}>}
 */
export async function listDevices(ffmpegPath) {
  // ffmpeg always exits non-zero here (there is no input to open), so the
  // device list has to be read out of stderr regardless of the exit code.
  const result = await runProcess(ffmpegPath, ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'])
  return parseDeviceList(`${result.stdout}\n${result.stderr}`)
}

// Return the offset just past EOI, 0 for incomplete data, or -1 for a broken frame.
function jpegEnd(data, start) {
  let cursor = start + JPEG_SOI.length
  while (cursor < data.length) {
    cursor = data.indexOf(0xff, cursor)
    if (cursor === -1) return 0
    while (data[cursor] === 0xff) cursor += 1
    if (cursor === data.length) return 0
    const marker = data[cursor++]
    if (marker === 0xd9) return cursor
    if (marker === 0xd8) return -1
    // FF00 is a stuffed entropy byte. TEM and restart markers have no length.
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (cursor + 2 > data.length) return 0
    const length = data.readUInt16BE(cursor)
    if (length < 2) return -1
    // Skip the entire marker segment, including any JPEG embedded in APPn/COM.
    cursor += length
  }
  return 0
}

function writePreviewFrame(client, frame) {
  client.write(`--${FRAME_BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`)
  client.write(frame)
  client.write('\r\n')
}

function recordingTime(recording) {
  return recording.startedAt + Math.round(performance.now() - recording.startedMonotonicAt)
}

/** Keep the legacy stop-result keys while exposing the timing to JS and JSON callers. */
function withRecordingTiming(result, timing) {
  const properties = Object.fromEntries(Object.entries(timing).map(([key, value]) => [key, { value }]))
  return Object.defineProperties(result, {
    ...properties,
    toJSON: { value: () => ({ ...result, ...timing }) },
  })
}

function stopFfmpeg(child, timeoutMs) {
  if (child === undefined || child.exitCode != null || child.signalCode != null) return
  return new Promise(resolvePromise => {
    const finish = () => {
      clearTimeout(timer)
      child.off('close', finish)
      resolvePromise()
    }
    const timer = setTimeout(finish, timeoutMs)
    child.once('close', finish)
    try { child.kill() } catch { /* 已经退出了 */ }
  })
}

/**
 * The live camera service: one ffmpeg process, one MJPEG frame stream.
 *
 * The process starts when the first client asks for the stream and is kept
 * alive until {@link CameraService.stop}. Frames are tee'd: one copy goes to
 * the preview clients, one copy (while recording) goes to disk.
 */
export class CameraService {
  /**
   * @param {{ffmpegPath?: string, chromiumPath?: string}} [options]
   */
  constructor(options = {}) {
    this.ffmpegPathOption = options.ffmpegPath ?? ''
    /** Chromium 路径（浏览器采集通道用；留空 = 自动发现）。 */
    this.chromiumPathOption = options.chromiumPath ?? ''
    /** 当前采集后端：'ffmpeg' | 'chromium-mf'。 */
    this.backend = undefined
    /** 浏览器采集会话（按需创建）。 */
    this.browserSession = undefined
    /** Resolved ffmpeg path, once probed. */
    this.ffmpeg = undefined
    /** Why ffmpeg was resolved that way (config | env | path | wellknown). */
    this.ffmpegSource = ''
    /** The running ffmpeg child, if any. */
    this.child = undefined
    /** The camera device in use. */
    this.device = undefined
    /** Most recent JPEG frame. */
    this.lastFrame = undefined
    /** Bytes that did not yet form a complete JPEG frame. */
    this.pending = Buffer.alloc(0)
    /** Clients currently reading the stream. */
    this.clients = new Set()
    /** Recording state including the promise that resolves when the file closes. */
    this.recording = undefined
    /** Whether the first frame has arrived. */
    this.hasFrame = false
    /** Tail of ffmpeg's stderr, for diagnostics. */
    this.stderrTail = ''
    /** Set while a stop is in progress, so late frames are ignored. */
    this.stopping = false
    this.startingPromise = undefined
    this.diagnosingPromise = undefined
    this.stoppingPromise = undefined
    /** The error that stopped the capture, if any. */
    this.error = ''
  }

  /**
   * Resolve ffmpeg and remember the result.
   *
   * @returns {Promise<{ok: boolean, path?: string, source?: string, error?: string}>}
   */
  async ensureFfmpeg() {
    if (this.ffmpeg !== undefined) {
      return { ok: true, path: this.ffmpeg, source: this.ffmpegSource }
    }
    const found = await locateFfmpeg({ ffmpegPath: this.ffmpegPathOption })
    if (found === undefined) {
      return {
        ok: false,
        error: '没找到 ffmpeg——这台机器上没有可用的摄像头采集程序。',
      }
    }
    this.ffmpeg = found.path
    this.ffmpegSource = found.source
    return { ok: true, path: found.path, source: found.source }
  }

  /**
   * The camera devices available on this machine.
   *
   * @returns {Promise<{ok: boolean, video?: Array<object>, error?: string}>}
   */
  async devices() {
    const ffmpeg = await this.ensureFfmpeg()
    if (!ffmpeg.ok) return { ok: false, error: ffmpeg.error }
    const list = await listDevices(this.ffmpeg)
    return { ok: true, video: list.video, audio: list.audio }
  }

  /**
   * 摄像头自检：ffmpeg 在哪、设备有哪些、能不能真抓到一帧。
   *
   * **为什么需要它。** "摄像头打不开"有三种原因（被占用 / 设备名不对 /
   * 权限或驱动），凭一句报错分不出来。自检把三件事一次问清，并把 ffmpeg
   * 的原始输出带回来——这是"所有动作透明"的一部分。
   *
   * @param {{device?: string}} [options]
   * @returns {Promise<object>}
   */
  async diagnose(options = {}) {
    if (this.isLive() && this.backend !== undefined) {
      const browser = this.browserSession?.status()
      const device = this.device
      return {
        ok: true,
        backend: this.backend,
        ffmpeg: this.ffmpeg === undefined ? undefined : { path: this.ffmpeg, source: this.ffmpegSource },
        preference: this.backendPreference ?? 'auto',
        chromium: { path: browser?.browser ?? '', source: browser?.browserSource ?? '' },
        devices: { video: device === undefined ? [] : [device], audio: [] },
        probes: [],
        reason: `摄像头正在采集（${this.backend}）`,
        hint: '',
      }
    }
    if (this.stopping) return { ok: false, reason: '摄像头正在关闭', hint: '关闭完成后再试一次。' }
    if (this.startingPromise !== undefined) {
      await this.startingPromise
      return this.diagnose(options)
    }
    if (this.diagnosingPromise !== undefined) {
      await this.diagnosingPromise
      return this.diagnose(options)
    }
    this.diagnosingPromise = this.diagnoseCapture(options).finally(() => { this.diagnosingPromise = undefined })
    return this.diagnosingPromise
  }

  async diagnoseCapture(options) {
    await this.browserSession?.stop()
    const ffmpeg = await this.ensureFfmpeg()
    if (!ffmpeg.ok) {
      return {
        ok: false,
        ffmpeg: undefined,
        devices: { video: [], audio: [] },
        probes: [],
        reason: '找不到 ffmpeg',
        hint: '在设置页里指定 ffmpeg 路径，或用「安装 ffmpeg」让插件代下。',
      }
    }
    const list = await listDevices(this.ffmpeg)
    const wanted = options.device === undefined || options.device === ''
      ? list.video
      : list.video.filter(item => item.name === options.device || item.alt === options.device)
    const probes = []
    for (const device of wanted.slice(0, 3)) {
      if (this.stopping) break
      const probe = await probeCamera(this.ffmpeg, device, 6000)
      // kind === 'none' 是强信号：ffmpeg 连设备能力都问不出来，
      // 说明系统激活不了它，而不是"设备不存在"。
      probes.push({ name: device.name, alt: device.alt, kind: device.kind, ...probe })
    }
    const ffmpegOk = probes.some(item => item.ok)
    const failure = probes.find(item => item.ok !== true)
    const explained = explainCameraFailure(failure?.detail ?? '')
    const unqueryable = wanted.length > 0 && wanted.every(item => item.kind === 'none')
    const chromium = locateChromium({ chromiumPath: this.chromiumPathOption })

    // ffmpeg 不行时，顺手验一下浏览器采集通道——它走 Media Foundation，
    // 在 DShow 坏掉的机器上通常还能出画面。诊断要回答"到底能不能用"，
    // 而不是只回答"ffmpeg 为什么不行"。
    const browserProbe = ffmpegOk || this.stopping ? undefined : await this.probeBrowserBackend()
    const ok = ffmpegOk || browserProbe?.ok === true
    return {
      ok,
      backend: ffmpegOk ? 'ffmpeg' : (browserProbe?.ok === true ? 'chromium-mf' : ''),
      ffmpeg: { path: this.ffmpeg, source: this.ffmpegSource },
      preference: this.backendPreference ?? 'auto',
      chromium: chromium ?? { path: '', source: '' },
      devices: list,
      probes,
      ...(browserProbe === undefined ? {} : { browserProbe }),
      ...(ok
        ? {
          reason: ffmpegOk
            ? '摄像头可以打开（ffmpeg / DirectShow）'
            : 'ffmpeg 打不开，但浏览器采集（Media Foundation）可用 —— 启动时会自动走它',
          hint: '',
        }
        : {
          reason: unqueryable ? '系统打不开这个摄像头（ffmpeg 连设备能力都问不出来）' : explained.reason,
          hint: `${explained.hint}${chromium === undefined ? ' 另外没有找到 Chrome / Edge，浏览器采集通道也不可用。' : ''}`,
          detail: failure?.detail ?? '',
        }),
    }
  }

  /**
   * 试一次浏览器采集通道（起 Chromium → 等第一帧 → 关掉）。
   *
   * @returns {Promise<{ok: boolean, browser?: string, error?: string}>}
   */
  async probeBrowserBackend() {
    const session = new BrowserCamera({ chromiumPath: this.chromiumPathOption, onFrame: () => {} })
    try {
      const result = await session.start()
      return result.ok
        ? { ok: true, browser: session.status().browser }
        : { ok: false, error: result.error ?? '' }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    } finally {
      await session.stop()
    }
  }

  /**
   * 打开摄像头：**先试 ffmpeg（DirectShow），失败再试 Chromium（Media Foundation）**。
   *
   * 为什么是这个顺序：ffmpeg 更轻（一个进程、无浏览器冷启动）；但 Windows 11
   * 24H2 上有一类机器 DShow 采集不可用（相机应用却正常），那时 Chromium 的
   * MF 采集是唯一能出画面的路。两条都失败时把**两条各自的原因**都报出来。
   */
  start(options = {}) {
    if (this.stoppingPromise !== undefined) return this.stoppingPromise.then(() => this.start(options))
    if (this.startingPromise !== undefined) return this.startingPromise
    this.startingPromise = Promise.resolve(this.diagnosingPromise)
      .then(() => this.startCapture(options))
      .finally(() => { this.startingPromise = undefined })
    return this.startingPromise
  }

  async startCapture(options) {
    // **别被「以为自己还开着」骗了。**
    //
    // ffmpeg 进程可能已经自己退了——设备被拔、被别的程序抢走、驱动出错——
    // 但 `backend` 还留着、`lastFrame` 还留着。这时候直接返回「已开启」，
    // 预览就会把**退出前那一帧**当成现在的画面端上去：用户看到的是一张
    // 定格的脸，按钮却说「摄像头已接通」。
    //
    // 所以先问一句「现在真的在采吗」，不是才把这份陈旧状态清掉重来。
    if (this.backend !== undefined && !this.isLive()) {
      const browser = this.browserSession
      const recording = this.endRecording()
      this.reset()
      await Promise.all([browser?.stop(), recording?.closed])
    }
    if (this.stopping) return { ok: false, error: '摄像头正在关闭，请关闭完成后重试。' }
    if (this.backend !== undefined) return { ok: true, device: this.device, backend: this.backend }
    // 顺序由 **面板设置** 决定：
    //   auto（默认）      → ffmpeg 优先，失败回落浏览器采集
    //   chromium-mf       → 浏览器采集优先（DShow 已知坏的机器）
    //   ffmpeg            → 只用 ffmpeg（不允许悄悄换后端）
    const preference = this.backendPreference ?? 'auto'
    const order = preference === 'chromium-mf'
      ? ['chromium-mf', 'ffmpeg']
      : preference === 'ffmpeg'
        ? ['ffmpeg']
        : ['ffmpeg', 'chromium-mf']
    const failures = []
    for (const backend of order) {
      const result = backend === 'ffmpeg'
        ? await this.startFfmpeg(options)
        : await this.startBrowser(options)
      if (this.stopping) return { ok: false, error: '摄像头正在关闭，请关闭完成后重试。' }
      if (result.ok) {
        if (backend === 'ffmpeg') {
          this.backend = 'ffmpeg'
          return { ...result, backend: 'ffmpeg' }
        }
        return result
      }
      failures.push({ backend, result })
    }
    const ffmpegFailure = failures.find(item => item.backend === 'ffmpeg')?.result
    const browserFailure = failures.find(item => item.backend === 'chromium-mf')?.result
    const reasons = failures.map(item => item.result.error ?? `${item.backend} 失败`)
    // 所有尝试都失败时，**每条原因都留着**——否则用户只知道"打不开"，不知道试过什么。
    this.error = reasons.join('；')
    return {
      ok: false,
      error: this.error,
      detail: ffmpegFailure?.detail ?? '',
      reason: ffmpegFailure?.reason,
      hint: ffmpegFailure?.hint,
      browserError: browserFailure?.error,
    }
  }

  /**
   * 浏览器采集通道（Chromium + Media Foundation）。
   *
   * @param {{device?: string}} [options]
   * @returns {Promise<{ok: boolean, error?: string, device?: object, backend?: string}>}
   */
  async startBrowser(options = {}) {
    if (this.browserSession !== undefined && this.browserSession.started) {
      return { ok: true, device: this.device, backend: 'chromium-mf' }
    }
    this.error = ''
    if (this.browserSession === undefined) {
      this.browserSession = new BrowserCamera({
        chromiumPath: this.chromiumPathOption,
        onFrame: frame => this.publishFrame(frame),
        onError: message => { this.error = message },
      })
    }
    const result = await this.browserSession.start()
    if (!result.ok || this.stopping) return result
    this.backend = 'chromium-mf'
    this.device = { name: '浏览器采集（Media Foundation）', alt: '' }
    this.hasFrame = true
    return { ok: true, backend: 'chromium-mf', device: this.device }
  }

  async startFfmpeg(options = {}) {
    if (this.child !== undefined) return { ok: true, device: this.device }
    const ffmpeg = await this.ensureFfmpeg()
    if (!ffmpeg.ok) return { ok: false, error: ffmpeg.error }

    const list = await listDevices(this.ffmpeg)
    if (this.stopping) return { ok: false, error: '摄像头正在关闭，请关闭完成后重试。' }
    const device = options.device ?? list.video[0]
    if (device === undefined) {
      return { ok: false, error: '没有找到摄像头设备。' }
    }

    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-f', 'dshow',
      '-i', deviceSelector(device),
      '-map', '0:v',
      '-vf', `scale=${PREVIEW_WIDTH}:${PREVIEW_HEIGHT}`,
      '-f', 'mjpeg',
      '-q:v', String(PREVIEW_QUALITY),
      '-r', String(PREVIEW_FPS),
      'pipe:1',
    ]

    const child = spawn(this.ffmpeg, args, { windowsHide: true })
    this.child = child
    this.device = device
    this.hasFrame = false
    this.lastFrame = undefined
    this.pending = Buffer.alloc(0)
    this.stderrTail = ''
    this.error = ''

    child.stderr?.on('data', chunk => {
      if (this.child !== child) return
      // ffmpeg is chatty about APP fields; keep only a short tail for
      // diagnostics instead of growing without bound.
      this.stderrTail = `${this.stderrTail}${String(chunk)}`.slice(-2000)
    })

    child.stdout?.on('data', chunk => {
      if (this.child === child) this.onFrameChunk(chunk)
    })

    const exited = new Promise(resolvePromise => {
      child.on('error', error => {
        if (this.child === child) this.child = undefined
        resolvePromise({ code: -1, error: String(error) })
      })
      child.on('close', code => {
        if (this.child === child) this.child = undefined
        resolvePromise({ code })
      })
    })

    // Wait for the first frame so the caller learns about a broken camera
    // (device busy, driver error) instead of showing an empty stage.
    const firstFrame = await this.waitForFirstFrame(FIRST_FRAME_TIMEOUT_MS)
    if (this.stopping) return { ok: false, error: '摄像头正在关闭，请关闭完成后重试。' }
    if (!firstFrame) {
      const detail = this.stderrTail.trim().split(/\r?\n/).filter(line => line.trim() !== '').slice(-1)[0] ?? ''
      const exit = await Promise.race([exited, delay(300).then(() => undefined)])
      const fallback = detail !== '' ? detail : (exit?.error ?? `ffmpeg 退出码 ${exit?.code ?? '未知'}`)
      // 把 ffmpeg 的原始报错翻成人能处理的话；原文保留在 detail 里供排查。
      const explained = explainCameraFailure(fallback)
      await stopFfmpeg(child, 2000)
      if (this.child === child) this.reset()
      if (this.stopping) return { ok: false, error: '摄像头正在关闭，请关闭完成后重试。' }
      this.error = `摄像头打不开：${explained.reason}。${explained.hint}`
      return { ok: false, error: this.error, detail: fallback, reason: explained.reason, hint: explained.hint }
    }
    return { ok: true, device }
  }

  /**
   * Feed MJPEG bytes into the frame splitter.
   *
   * @param {Buffer} chunk
   */
  onFrameChunk(chunk) {
    if (this.stopping) return
    const data = this.pending.length === 0 ? chunk : Buffer.concat([this.pending, chunk])
    this.pending = Buffer.alloc(0)
    let cursor = 0
    while (cursor < data.length) {
      const start = data.indexOf(JPEG_SOI, cursor)
      if (start === -1) {
        // No header in the rest: keep the tail in case a header straddles chunks.
        if (data[data.length - 1] === 0xff) this.pending = Buffer.from([0xff])
        return
      }
      const end = jpegEnd(data, start)
      if (end === 0 && data.length - start <= MAX_PENDING_BYTES) {
        this.pending = data.subarray(start)
        return
      }
      if (end <= 0) {
        cursor = start + JPEG_SOI.length
        continue
      }
      if (end - start <= MAX_PENDING_BYTES) this.publishFrame(data.subarray(start, end))
      cursor = end
    }
  }

  /**
   * Store the newest frame, hand it to the preview clients, and append it to
   * the recording when one is running.
   *
   * @param {Buffer} frame
   */
  publishFrame(frame) {
    if (this.stopping) return
    const recording = this.recording
    if (recording !== undefined) {
      try {
        const timestamp = recordingTime(recording)
        recording.stream.write(frame)
        recording.frameTimestamps.push(timestamp)
        recording.frameSizes.push(frame.length)
      } catch (error) {
        recording.stream.destroy(error)
      }
    }
    this.lastFrame = frame
    this.hasFrame = true
    for (const client of this.clients) {
      if (client.writableLength > MAX_CLIENT_BUFFER_BYTES) continue
      try {
        writePreviewFrame(client, frame)
      } catch {
        this.clients.delete(client)
      }
    }
  }

  /**
   * Wait until the first frame arrives.
   *
   * @param {number} timeoutMs
   * @returns {Promise<boolean>}
   */
  async waitForFirstFrame(timeoutMs) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (!this.isLive()) return false
      if (this.hasFrame) return true
      await delay(100)
    }
    return this.isLive() && this.hasFrame
  }

  /**
   * Attach a streaming response to the preview.
   *
   * @param {import('node:http').ServerResponse} res
   */
  attach(res) {
    res.writeHead(200, {
      'content-type': MJPEG_CONTENT_TYPE,
      'cache-control': 'no-store',
      'connection': 'close',
    })
    this.clients.add(res)
    const drop = () => { this.clients.delete(res) }
    res.on('close', drop)
    res.on('error', drop)
    // **只发真的还在采的那一帧。**
    // 采集已经死了却还把 `lastFrame` 端出去，新来的预览就会看到一张
    // 定格的脸——用户以为摄像头还开着，其实它早就不通了。
    if (this.lastFrame !== undefined && this.isLive()) {
      try {
        writePreviewFrame(res, this.lastFrame)
      } catch {
        drop()
      }
    }
  }

  /**
   * Start recording into a directory.
   *
   * Frames are appended to a `.mjpeg` file; {@link stopRecording} turns it
   * into an mp4.
   *
   * @param {string} directory where the recording lands
   * @param {string} basename file name without extension
   * @returns {{ok: boolean, path?: string, error?: string, startedAt?: number,
   *   endedAt?: null, durationMs?: number, effectiveFps?: null}}
   */
  startRecording(directory, basename) {
    if (this.recording !== undefined) return { ok: false, error: '已经在录像了。' }
    if (this.backend === undefined || !this.isLive()) return { ok: false, error: '摄像头还没接通，录不了，请重新启动摄像头。' }
    try {
      mkdirSync(directory, { recursive: true })
    } catch (error) {
      return { ok: false, error: `录像目录建不出来：${error instanceof Error ? error.message : String(error)}` }
    }
    const path = join(directory, `${basename}.mjpeg`)
    try {
      const stream = createWriteStream(path, { flags: 'wx' })
      stream.on('error', error => {
        this.error = `录像写入失败：${error.message}。请检查卷宗目录权限和磁盘空间后重试。`
        if (this.recording?.stream === stream) this.recording = undefined
      })
      this.recording = {
        path,
        stream,
        closed: new Promise(resolve => stream.once('close', resolve)),
        frameTimestamps: [],
        frameSizes: [],
        startedAt: Date.now(),
        startedMonotonicAt: performance.now(),
      }
    } catch (error) {
      this.recording = undefined
      return { ok: false, error: `录像文件开不了：${error instanceof Error ? error.message : String(error)}` }
    }
    return { ok: true, path, startedAt: this.recording.startedAt, endedAt: null, durationMs: 0, effectiveFps: null }
  }

  /**
   * Stop recording and turn the captured frames into an mp4.
   *
   * The transcode reads a **file**, so it never touches the camera.
   *
   * @returns {Promise<{ok: boolean, path?: string, frames?: number, format?: string, warning?: string,
   *   error?: string, startedAt?: number, endedAt?: number, durationMs?: number, effectiveFps?: number | null}>}
   */
  async stopRecording() {
    const recording = this.endRecording()
    if (recording === undefined) return { ok: false, error: '没有在录像。' }
    const { startedAt, endedAt, frameTimestamps, frameSizes } = recording
    const frames = frameTimestamps.length
    const durationMs = endedAt - startedAt
    const elapsedSec = Math.max(0.1, (endedAt - frameTimestamps[0]) / 1000)
    const effectiveFps = frames === 0 ? null : Math.min(30, Math.max(1, frames / elapsedSec))
    const timing = { startedAt, endedAt, durationMs, effectiveFps }
    await recording.closed
    const preserved = `原始 MJPEG 录像已保留在卷宗目录：${recording.path}`
    if (recording.stream.errored) {
      return withRecordingTiming({
        ok: false, error: `录像写入失败：${recording.stream.errored.message}。请检查卷宗目录权限和磁盘空间。`,
      }, timing)
    }
    if (frames === 0) {
      return withRecordingTiming({ ok: false, error: '录像里一帧都没有，请重新启动摄像头后重试。' }, timing)
    }
    const ff = await this.ensureFfmpeg()
    if (!ff.ok) {
      return withRecordingTiming({
        ok: true, path: recording.path, frames, format: 'mjpeg',
        warning: '未检测到 ffmpeg，已保留原始 MJPEG 录像文件',
      }, timing)
    }

    const target = recording.path.replace(/\.mjpeg$/, '.mp4')
    const result = await transcodeConcatMjpeg({
      ffmpegPath: ff.path, mjpegPath: recording.path, outputPath: target, frameTimestamps, frameSizes,
      startedAt, endedAt, effectiveFps,
    })
    if (!result.ok) {
      return withRecordingTiming({ ok: false, error: `录像转码失败：${result.reason}。${preserved}。${result.hint}` }, timing)
    }
    await rm(recording.path, { force: true }).catch(() => {})
    return withRecordingTiming({ ok: true, path: target, frames }, timing)
  }

  endRecording() {
    const recording = this.recording
    this.recording = undefined
    if (recording !== undefined) {
      recording.endedAt = recordingTime(recording)
      recording.stream.end()
    }
    return recording
  }

  /**
   * Stop the capture process and release the camera.
   */
  stop() {
    void this.stopAndWait()
  }

  /**
   * Stop the capture and **wait until the device is really free**.
   *
   * **为什么必须等。** 摄像头是**独占**的：ffmpeg 进程还没退，设备就还被占着。
   * 这时候再 `start()` 一次，新的 ffmpeg 打不开设备（I/O error / 已被占用）——
   * 用户看到的是「摄像头打不开了」，而真正的原因是上一条链还没收完。
   *
   * 「切到设置页再切回来，摄像头就起不来了」正是这么来的：
   * 上一条链的 ffmpeg 还在收尾，新的那条已经扑上去了。
   *
   * @param {number} [timeoutMs] 等多久算超时（超时就撒手，设备归 ffmpeg 管）
   * @returns {Promise<void>}
   */
  stopAndWait(timeoutMs = 2000) {
    if (this.stoppingPromise !== undefined) return this.stoppingPromise
    this.stopping = true
    const child = this.child
    const browser = this.browserSession
    const recording = this.endRecording()
    this.reset()
    for (const client of this.clients) {
      try { client.end() } catch { /* 已经断了 */ }
    }
    this.clients.clear()
    this.stoppingPromise = Promise.allSettled([
      stopFfmpeg(child, timeoutMs),
      browser?.stop(),
      recording?.closed,
      this.startingPromise,
      this.diagnosingPromise,
    ]).then(() => {
      this.stopping = false
      this.stoppingPromise = undefined
    })
    return this.stoppingPromise
  }

  /**
   * Clear the state of a capture that is **no longer running**.
   *
   * **和 `stop()` 的区别**：这里不杀任何进程——进程自己已经退了。
   * 留着 `backend` 与 `lastFrame` 只会让下一次 `start()` 以为「还开着」，
   * 于是把退出前那一帧当成现在的画面端给预览。
   */
  reset() {
    this.endRecording()
    this.child = undefined
    this.device = undefined
    this.hasFrame = false
    this.lastFrame = undefined
    this.pending = Buffer.alloc(0)
    this.backend = undefined
    this.browserSession = undefined
  }

  /**
   * 现在真的在采吗？
   *
   * **「有后端」不等于「在采」。** ffmpeg 进程可能已经自己退出了，
   * 而 `backend` 还留着。
   *
   * @returns {boolean}
   */
  isLive() {
    if (this.child !== undefined && this.child.exitCode == null && this.child.signalCode == null) return true
    if (this.browserSession !== undefined && this.browserSession.started === true) return true
    return false
  }

  /**
   * A snapshot of the service state, for the UI and the API.
   *
   * @returns {object}
   */
  status() {
    const running = this.isLive()
    const browser = this.browserSession?.status()
    return {
      running,
      // 采集后端：ffmpeg（DirectShow）还是 chromium-mf（Media Foundation）。
      // 面板要显示它——同一个"摄像头已接通"，背后可能是两条完全不同的路。
      backend: this.backend ?? '',
      hasFrame: running && this.hasFrame,
      device: this.device?.name ?? '',
      recording: this.recording !== undefined,
      ffmpeg: this.ffmpeg ?? '',
      ffmpegSource: this.ffmpegSource,
      browser,
      clients: this.clients.size,
      error: this.error || browser?.error || '',
    }
  }
}

/**
 * Wait for a fixed delay.
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise(resolvePromise => { setTimeout(resolvePromise, ms) })
}
