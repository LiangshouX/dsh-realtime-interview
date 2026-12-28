import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, open, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

const FFMETADATA_HEADER = ';FFMETADATA1'
const FFMPEG_TIMEOUT_MS = 120_000
const BASE_ARGS = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-xerror', '-y']
const ENCODERS = [
  ['-c:v', 'libx264', '-preset', 'ultrafast'],
  ['-c:v', 'mpeg4', '-q:v', '4'],
]

function runFfmpeg(command, args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeoutMs)
    child.stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-8000) })
    child.once('error', error => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('close', code => {
      clearTimeout(timer)
      if (timedOut) reject(new Error('ffmpeg 处理超时'))
      else if (code !== 0) reject(new Error(stderr.trim() || `ffmpeg 退出码 ${code}`))
      else resolvePromise()
    })
  })
}

/** Stage beside the target and publish only after ffmpeg writes a nonempty file. */
async function writeMp4(ffmpegPath, args, outputPath, timeoutMs = FFMPEG_TIMEOUT_MS) {
  const temporary = `${outputPath}.${randomUUID()}.mp4`
  try {
    await runFfmpeg(ffmpegPath, [...BASE_ARGS, ...args, temporary], timeoutMs)
    const output = await stat(temporary).catch(() => undefined)
    if (!output?.isFile() || output.size === 0) throw new Error('录像处理没有产出非空文件')
    await rename(temporary, outputPath)
  } finally {
    await rm(temporary, { force: true }).catch(() => {})
  }
}

async function requireSeparateOutput(outputPath, inputs) {
  const normalize = path => process.platform === 'win32' ? path.toLowerCase() : path
  const output = resolve(outputPath)
  const parent = await realpath(dirname(output)).catch(() => dirname(output))
  const target = normalize(join(parent, basename(output)))
  const existing = normalize(await realpath(output).catch(() => output))
  for (const input of inputs) {
    const source = resolve(input)
    const canonical = await realpath(source).catch(() => source)
    if (normalize(source) === normalize(output) || normalize(canonical) === target || normalize(canonical) === existing) {
      throw new Error('请为 MP4 指定与原片不同的输出路径')
    }
  }
}

function seconds(milliseconds) {
  return (milliseconds / 1000).toFixed(3)
}

/** Use the capture-time byte lengths so embedded JPEG thumbnails are never split off. */
async function writeFrameList(source, directory, frameSizes, frameTimestamps, startedAt, endedAt) {
  const manifest = ['ffconcat version 1.0']
  const origin = startedAt ?? frameTimestamps[0]
  let pts = 0
  let lastDurationMs
  for (const [index, size] of frameSizes.entries()) {
    if (!Number.isSafeInteger(size) || size < 1) throw new Error('MJPEG 帧长度无效')
    const frame = Buffer.allocUnsafe(size)
    let filled = 0
    while (filled < size) {
      const { bytesRead } = await source.read(frame, filled, size - filled, null)
      if (bytesRead === 0) throw new Error('MJPEG 帧不完整')
      filled += bytesRead
    }
    const filename = `frame-${index}.jpg`
    await writeFile(join(directory, filename), frame)
    const next = frameTimestamps[index + 1] ?? endedAt
    // The first image also covers the time from pressing Record until capture.
    const end = Math.max(pts + 1, Math.round(next - origin))
    lastDurationMs = end - pts
    manifest.push(`file ${filename}`, 'option framerate 1000', `duration ${seconds(lastDurationMs)}`)
    pts = end
  }
  const path = join(directory, 'frames.ffconcat')
  await writeFile(path, manifest.join('\n') + '\n')
  return { path, lastDurationMs }
}

async function encodeMjpeg(ffmpegPath, input, timing, outputPath, timeoutMs) {
  const failures = []
  for (const encoder of ENCODERS) {
    try {
      await writeMp4(ffmpegPath, [...input, ...encoder, '-pix_fmt', 'yuv420p', ...timing], outputPath, timeoutMs)
      return
    } catch (error) {
      if (error.code === 'ENOENT') throw error
      failures.push(error.message)
    }
  }
  throw new Error(failures.join('；'))
}

/**
 * Convert a raw MJPEG recording using a supplied concat list or the captured
 * timestamps and byte lengths. The caller owns the source and any supplied list.
 *
 * @param {{ffmpegPath: string, mjpegPath: string, concatListPath?: string, outputPath: string,
 *   frameSizes?: number[], frameTimestamps?: number[], startedAt?: number, endedAt?: number,
 *   effectiveFps?: number}} options
 */
export async function transcodeConcatMjpeg(options) {
  const { ffmpegPath, mjpegPath, concatListPath, outputPath, frameSizes, frameTimestamps, startedAt, endedAt, effectiveFps } = options
  const failures = []
  let directory
  try {
    if (!ffmpegPath) throw new Error('未检测到 ffmpeg')
    await requireSeparateOutput(outputPath, [mjpegPath, ...(concatListPath ? [concatListPath] : [])])
    const timeoutMs = Math.max(FFMPEG_TIMEOUT_MS, (endedAt - startedAt) * 2 || 0)
    try {
      let listPath = concatListPath
      const timing = ['-fps_mode', 'vfr', '-enc_time_base', '1:1000', '-video_track_timescale', '1000']
      if (!listPath && frameSizes?.length && frameSizes.length === frameTimestamps?.length
        && frameTimestamps.every(Number.isFinite) && Number.isFinite(endedAt)) {
        const source = await open(mjpegPath, 'r')
        try {
          const { size } = await source.stat()
          if (size !== frameSizes.reduce((sum, bytes) => sum + bytes, 0)) throw new Error('MJPEG 与帧长度表不一致')
          directory = await mkdtemp(join(dirname(resolve(outputPath)), '.mjpeg-frames-'))
          const list = await writeFrameList(source, directory, frameSizes, frameTimestamps, startedAt, endedAt)
          listPath = list.path
          // The concat demuxer only uses durations to place the next image.
          // Set the final packet duration explicitly, with encoding order = PTS order.
          const duration = `if(eq(N\\,${frameSizes.length - 1})\\,${list.lastDurationMs}\\,DURATION)`
          timing.push('-bf', '0', '-bsf:v', `setts=duration=${duration}`)
        } finally {
          await source.close()
        }
      }
      if (listPath) {
        await encodeMjpeg(ffmpegPath, ['-f', 'concat', '-safe', '0', '-i', listPath], timing, outputPath, timeoutMs)
        return { ok: true, path: outputPath }
      }
    } catch (error) {
      if (error.code === 'ENOENT' && error.syscall?.startsWith('spawn')) throw error
      failures.push(error.message)
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {})
    }

    if (!Number.isFinite(effectiveFps) || effectiveFps <= 0) throw new Error('缺少有效帧时间或平均帧率')
    // -r before -i sets the input rate for the raw MJPEG stream.
    const input = ['-f', 'mjpeg', '-r', String(effectiveFps), '-i', mjpegPath]
    await encodeMjpeg(ffmpegPath, input, [], outputPath, timeoutMs)
    return { ok: true, path: outputPath }
  } catch (error) {
    failures.push(error.message)
    return {
      ok: false,
      reason: failures.join('；'),
      hint: '可安装或更新 ffmpeg，并检查卷宗目录权限和磁盘空间后再转换原片。',
      keptFiles: [mjpegPath],
    }
  }
}

/** Build question chapters from transcript timestamps or stored recording offsets. */
export function buildFfmetadataChapters(turns, recordingStartedAt, totalDurationMs) {
  const duration = Math.round(totalDurationMs)
  if (!Number.isSafeInteger(duration) || duration <= 0) return FFMETADATA_HEADER + '\n'
  const questions = []
  for (const turn of turns ?? []) {
    if (turn?.role !== 'interviewer') continue
    const offset = recordingStartedAt > 0 && Number.isFinite(turn.ts)
      ? turn.ts - recordingStartedAt
      : turn.offsetMs
    if (!Number.isFinite(offset)) continue
    const start = Math.round(offset)
    if (start < 0 || start >= duration) continue
    const text = [...String(turn.text ?? '').replace(/\s+/gu, ' ').trim()].slice(0, 36).join('')
    questions.push({ start, text })
  }
  questions.sort((a, b) => a.start - b.start)
  const chapters = questions.slice(0, duration)
  // Keep coincident questions as distinct chapters, each at least 1 ms long.
  let previousStart = -1
  for (const [index, chapter] of chapters.entries()) {
    const latestStart = duration - (chapters.length - index)
    chapter.start = Math.max(previousStart + 1, Math.min(chapter.start, latestStart))
    previousStart = chapter.start
  }
  const metadata = [FFMETADATA_HEADER]
  for (const [index, { start, text }] of chapters.entries()) {
    const end = chapters[index + 1]?.start ?? duration
    const title = `第 ${index + 1} 问${text ? `：${text}` : ''}`.replace(/[=;#\\\n]/g, '\\$&')
    metadata.push('[CHAPTER]', 'TIMEBASE=1/1000', `START=${start}`, `END=${end}`, `title=${title}`)
  }
  return metadata.join('\n') + '\n'
}

function withOpeningChapter(metadata) {
  // MP4's QuickTime chapter track starts at zero. Give the lead-in its own
  // chapter when the first question starts later, so its cue stays in place.
  return metadata.replace(/^\[CHAPTER\](?:\r?\nTIMEBASE=1\/1000\r?\nSTART=(\d+))?/m, (first, start) => {
    if (!(Number(start) > 0)) return first
    return `[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=${start}\ntitle=录制开始\n${first}`
  })
}

async function findMp4Box(file, type, start, end) {
  const header = Buffer.alloc(16)
  while (start + 8 <= end) {
    if ((await file.read(header, 0, 8, start)).bytesRead !== 8) break
    const size32 = header.readUInt32BE()
    let size = size32 || end - start
    const headerSize = size32 === 1 ? 16 : 8
    if (size32 === 1) {
      if ((await file.read(header, 8, 8, start + 8)).bytesRead !== 8) break
      size = Number(header.readBigUInt64BE(8))
    }
    if (!Number.isSafeInteger(size) || size < headerSize || size > end - start) break
    if (header.toString('ascii', 4, 8) === type) return { start: start + headerSize, end: start + size }
    start += size
  }
  throw new Error(`MP4 缺少有效的 ${type} 数据`)
}

/** Read the video-only MP4's movie duration without requiring a second executable. */
async function readVideoDurationMs(path) {
  const file = await open(path, 'r')
  try {
    const movie = await findMp4Box(file, 'moov', 0, (await file.stat()).size)
    const header = await findMp4Box(file, 'mvhd', movie.start, movie.end)
    const fields = Buffer.alloc(32)
    const { bytesRead } = await file.read(fields, 0, Math.min(fields.length, header.end - header.start), header.start)
    const version = fields[0]
    if ((version === 0 && bytesRead >= 20) || (version === 1 && bytesRead >= 32)) {
      const scale = fields.readUInt32BE(version === 0 ? 12 : 20)
      const duration = version === 0 ? fields.readUInt32BE(16) : Number(fields.readBigUInt64BE(24))
      const milliseconds = Math.round(duration * 1000 / scale)
      if (Number.isSafeInteger(duration) && Number.isSafeInteger(milliseconds) && milliseconds > 0
        && (version !== 0 || duration !== 0xffffffff)) return milliseconds
    }
    throw new Error('无法读取 MP4 画面时长')
  } finally {
    await file.close()
  }
}

function audioTiming(offsetMs) {
  const offset = Math.round(offsetMs)
  const reset = 'asetpts=PTS-STARTPTS'
  if (offset > 0) return `${reset},adelay=${offset}:all=1`
  if (offset < 0) {
    const trim = seconds(-offset)
    return `${reset},atrim=start=${trim},asetpts=PTS-${trim}/TB`
  }
  return reset
}

/**
 * Put microphone audio and optional TTS on the silent video's timeline.
 * A positive offset means the source starts after the video. A negative
 * offset trims the part recorded before the video. Chapters may be provided
 * as ffmetadata text or derived from the transcript.
 *
 * @param {{ffmpegPath: string, videoPath: string, audioPath: string, outputPath: string,
 *   audioOffsetMs?: number, ttsClips?: {path?: string, buffer?: Buffer, offsetMs: number}[],
 *   turns?: object[], recordingStartedAt?: number, chapters?: string}} options
 */
export async function muxInterviewMedia(options) {
  const { ffmpegPath, videoPath, audioPath, outputPath, audioOffsetMs = 0,
    ttsClips = [], turns, recordingStartedAt, chapters } = options
  let directory
  try {
    if (!ffmpegPath) throw new Error('未检测到 ffmpeg')
    if (!Number.isFinite(audioOffsetMs)) throw new Error('录音起点偏移无效')
    const clipPaths = ttsClips.flatMap(clip => clip.path ? [clip.path] : [])
    await requireSeparateOutput(outputPath, [videoPath, audioPath, ...clipPaths])
    const durationMs = await readVideoDurationMs(videoPath)
    directory = await mkdtemp(join(dirname(resolve(outputPath)), '.interview-mux-'))
    const inputs = ['-i', videoPath, '-i', audioPath]
    const offsets = [audioOffsetMs]
    for (const [index, clip] of ttsClips.entries()) {
      if (!Number.isFinite(clip.offsetMs)) throw new Error('面试官语音片段的起点偏移无效')
      let path = clip.path
      if (!path) {
        if (!Buffer.isBuffer(clip.buffer)) throw new Error('面试官语音片段缺少文件或音频数据')
        path = join(directory, `tts-${index}.audio`)
        await writeFile(path, clip.buffer)
      }
      inputs.push('-i', path)
      offsets.push(clip.offsetMs)
    }
    const labels = offsets.map((_, index) => `[a${index}]`)
    const filters = offsets.map((offset, index) => `[${index + 1}:a:0]${audioTiming(offset)}${labels[index]}`)
    const mix = offsets.length > 1 ? `amix=inputs=${offsets.length}:normalize=0,` : ''
    filters.push(`${labels.join('')}${mix}apad,atrim=duration=${seconds(durationMs)}[audio]`)

    const metadataPath = join(directory, 'chapters.ffmeta')
    const metadata = chapters ?? buildFfmetadataChapters(turns, recordingStartedAt, durationMs)
    await writeFile(metadataPath, withOpeningChapter(metadata))
    const metadataIndex = String(offsets.length + 1)
    await writeMp4(ffmpegPath, [
      ...inputs, '-f', 'ffmetadata', '-i', metadataPath,
      '-filter_complex', filters.join(';'),
      '-map', '0:v:0', '-map', '[audio]', '-c:v', 'copy', '-c:a', 'aac',
      '-map_metadata', metadataIndex, '-map_chapters', metadataIndex, '-movflags', '+faststart',
    ], outputPath, Math.max(FFMPEG_TIMEOUT_MS, durationMs * 2))
    return { ok: true, path: outputPath }
  } catch (error) {
    return {
      ok: false,
      reason: error.message,
      hint: '请检查 ffmpeg 配置，分别播放原始画面和录音确认文件可读后重试。',
      keptFiles: [videoPath, audioPath],
    }
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {})
  }
}
