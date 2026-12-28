import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { CameraService } from '../src/host/camera.js'
import { buildFfmetadataChapters, muxInterviewMedia, transcodeConcatMjpeg } from '../src/host/muxer.js'

const mediaToolsAvailable = ['ffmpeg', 'ffprobe'].every(tool =>
  spawnSync(tool, ['-version'], { windowsHide: true, stdio: 'ignore' }).status === 0)
const mediaTest = { skip: mediaToolsAvailable ? false : '需要 PATH 上的 ffmpeg 与 ffprobe' }
const startedAt = 1_800_000_000_000

async function fixtureDirectory(t) {
  const directory = await mkdtemp(fileURLToPath(new URL('../.wp24-media-test-', import.meta.url)))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

function run(command, args) {
  const result = spawnSync(command, ['-v', 'error', ...args], { windowsHide: true, timeout: 15_000 })
  assert.equal(result.status, 0, result.error?.message ?? result.stderr.toString())
  return result.stdout
}

function probe(path, ...args) {
  return JSON.parse(run('ffprobe', [...args, '-of', 'json', path]))
}

test('章节按毫秒排序，使用问题前 36 字并转义 FFMETADATA 特殊字符', () => {
  const metadata = buildFfmetadataChapters([
    { role: 'interviewer', ts: startedAt + 625, text: '题'.repeat(35) + '😀不应出现' },
    { role: 'interviewer', ts: startedAt - 1, text: '录制前的问题' },
    { role: 'candidate', ts: startedAt + 400, text: '回答' },
    { role: 'interviewer', ts: startedAt + 125, offsetMs: 99_000, text: '  第一行\r\n第二行 = ; # \\  ' },
    { role: 'interviewer', offsetMs: 900, text: '只有相对时间' },
    { role: 'interviewer', ts: startedAt + 1001, text: '录制结束后的问题' },
  ], startedAt, 1001)
  assert.equal(metadata, [
    ';FFMETADATA1',
    '[CHAPTER]', 'TIMEBASE=1/1000', 'START=125', 'END=625', 'title=第 1 问：第一行 第二行 \\= \\; \\# \\\\',
    '[CHAPTER]', 'TIMEBASE=1/1000', 'START=625', 'END=900', `title=第 2 问：${'题'.repeat(35)}😀`,
    '[CHAPTER]', 'TIMEBASE=1/1000', 'START=900', 'END=1001', 'title=第 3 问：只有相对时间',
    '',
  ].join('\n'))
  assert.equal(buildFfmetadataChapters([], startedAt, 1001), ';FFMETADATA1\n')
  assert.equal(buildFfmetadataChapters([{ role: 'interviewer', offsetMs: 0 }], startedAt), ';FFMETADATA1\n')
  const simultaneous = buildFfmetadataChapters([
    { role: 'interviewer', offsetMs: 99, text: '一' },
    { role: 'interviewer', offsetMs: 99, text: '二' },
  ], startedAt, 100)
  assert.match(simultaneous, /START=98\nEND=99\ntitle=第 1 问：一/)
  assert.match(simultaneous, /START=99\nEND=100\ntitle=第 2 问：二/)
})

test('相机录制约 5 fps 时，VFR MP4 保留不均匀间隔和末帧时长', mediaTest, async t => {
  const directory = await fixtureDirectory(t)
  const jpeg = run('ffmpeg', ['-f', 'lavfi', '-i', 'color=size=64x48', '-frames:v', '1', '-f', 'mjpeg', 'pipe:1'])
  const camera = new CameraService()
  camera.backend = 'ffmpeg'
  camera.child = { exitCode: null }
  camera.ensureFfmpeg = async () => ({ ok: true, path: 'ffmpeg' })

  let wallClock = startedAt
  let monotonic = 3000
  t.mock.method(Date, 'now', () => wallClock)
  t.mock.method(performance, 'now', () => monotonic)
  const start = camera.startRecording(directory, 'camera')
  assert.equal(start.ok, true, start.error)
  assert.equal(start.startedAt, startedAt)
  assert.equal(start.endedAt, null)
  assert.equal(start.durationMs, 0)
  assert.equal(start.effectiveFps, null)

  const arrivals = [61, 203, 399, 684, 800]
  for (const offset of arrivals) {
    wallClock -= 6000 // A wall-clock adjustment must not retime captured frames.
    monotonic = 3000 + offset
    camera.publishFrame(jpeg)
  }
  assert.deepEqual(camera.recording.frameTimestamps, arrivals.map(offset => startedAt + offset))
  monotonic = 4001
  const result = await camera.stopRecording()
  assert.equal(result.ok, true, result.error)
  assert.equal(result.frames, 5)
  assert.equal(result.startedAt, startedAt)
  assert.equal(result.endedAt, startedAt + 1001)
  assert.equal(result.durationMs, 1001)
  assert.equal(result.effectiveFps, 5 / 0.94)
  assert.equal(JSON.parse(JSON.stringify(result)).endedAt, result.endedAt)

  const { packets, format } = probe(result.path, '-show_entries', 'packet=pts_time,duration_time:format=duration')
  assert.deepEqual(packets.map(packet => Number(packet.pts_time)), [0, 0.203, 0.399, 0.684, 0.8])
  assert.equal(Number(packets.at(-1).duration_time), 0.201)
  assert.equal(Number(format.duration), 1.001)
  assert.deepEqual(await readdir(directory), ['camera.mp4'])
})

test('帧切片不可用时，使用 5 fps 输入速率，不快进原片', mediaTest, async t => {
  const directory = await fixtureDirectory(t)
  const mjpegPath = join(directory, 'camera.mjpeg')
  const outputPath = join(directory, 'camera.mp4')
  const jpeg = run('ffmpeg', ['-f', 'lavfi', '-i', 'color=size=64x48', '-frames:v', '1', '-f', 'mjpeg', 'pipe:1'])
  const original = Buffer.concat(Array(5).fill(jpeg))
  await writeFile(mjpegPath, original)
  const result = await transcodeConcatMjpeg({
    ffmpegPath: 'ffmpeg', mjpegPath, outputPath,
    frameSizes: Array(5).fill(jpeg.length + 1),
    frameTimestamps: Array.from({ length: 5 }, (_, index) => index * 200),
    startedAt: 0, endedAt: 1000, effectiveFps: 5,
  })
  assert.equal(result.ok, true, result.reason)
  const { packets, format } = probe(outputPath, '-show_entries', 'packet=pts_time:format=duration')
  assert.deepEqual(packets.map(packet => Number(packet.pts_time)), [0, 0.2, 0.4, 0.6, 0.8])
  assert.equal(Number(format.duration), 1)
  assert.deepEqual(await readFile(mjpegPath), original)
  assert.deepEqual((await readdir(directory)).sort(), ['camera.mjpeg', 'camera.mp4'])
})

test('MJPEG 转码失败保留原片与同名旧成片，清理临时文件', mediaTest, async t => {
  const directory = await fixtureDirectory(t)
  const mjpegPath = join(directory, 'camera.mjpeg')
  const outputPath = join(directory, 'camera.mp4')
  const original = Buffer.from('invalid JPEG')
  await writeFile(mjpegPath, original)
  await writeFile(outputPath, 'old MP4')
  const result = await transcodeConcatMjpeg({
    ffmpegPath: 'ffmpeg', mjpegPath, outputPath, frameSizes: [original.length],
    frameTimestamps: [startedAt], startedAt, endedAt: startedAt + 200, effectiveFps: 5,
  })
  assert.equal(result.ok, false)
  assert.ok(result.reason && result.hint)
  assert.deepEqual(result.keptFiles, [mjpegPath])
  assert.deepEqual(await readFile(mjpegPath), original)
  assert.equal(await readFile(outputPath, 'utf8'), 'old MP4')
  assert.deepEqual((await readdir(directory)).sort(), ['camera.mjpeg', 'camera.mp4'])
})

async function interviewFixture(t) {
  const directory = await fixtureDirectory(t)
  const videoPath = join(directory, '画面.mp4')
  const audioPath = join(directory, '麦克风.webm')
  const outputPath = join(directory, '合流.mp4')
  run('ffmpeg', ['-f', 'lavfi', '-i', 'color=c=blue:size=64x48:rate=5:d=1', '-c:v', 'mpeg4', videoPath])
  run('ffmpeg', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.36', '-c:a', 'libopus', audioPath])
  return { directory, videoPath, audioPath, outputPath }
}

function samplePeak(samples, from, to) {
  let peak = 0
  for (let index = Math.round(from * 48000); index < Math.round(to * 48000); index += 1) {
    peak = Math.max(peak, Math.abs(samples.readInt16LE(index * 2)))
  }
  return peak
}

function decodeAudio(path) {
  return run('ffmpeg', ['-i', path, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', 'pipe:1'])
}

test('合流复制画面，延后麦克风并混入两种 TTS 片段，写入可读章节', mediaTest, async t => {
  const { directory, videoPath, audioPath, outputPath } = await interviewFixture(t)
  const ttsPath = join(directory, '面试官.wav')
  run('ffmpeg', ['-f', 'lavfi', '-i', 'sine=frequency=700:duration=0.09', ttsPath])
  const inputs = await Promise.all([videoPath, audioPath, ttsPath].map(path => readFile(path)))
  const result = await muxInterviewMedia({
    ffmpegPath: 'ffmpeg', videoPath, audioPath, outputPath, audioOffsetMs: 150,
    ttsClips: [{ path: ttsPath, offsetMs: 600 }, { buffer: inputs[2], offsetMs: 810 }],
    turns: [
      { role: 'interviewer', ts: startedAt + 125, text: '问题 = ; # \\ \n第二行' },
      { role: 'interviewer', ts: startedAt + 625, text: '追问' },
    ],
    recordingStartedAt: startedAt,
  })
  assert.equal(result.ok, true, result.reason)
  const { streams, chapters } = probe(outputPath, '-show_streams', '-show_chapters')
  assert.equal(streams.find(stream => stream.codec_type === 'audio').codec_name, 'aac')
  assert.deepEqual(chapters.map(chapter => [Number(chapter.start_time), Number(chapter.end_time), chapter.tags.title]), [
    [0, 0.125, '录制开始'],
    [0.125, 0.625, '第 1 问：问题 = ; # \\ 第二行'],
    [0.625, 1, '第 2 问：追问'],
  ])
  const packetHashes = path => probe(path, '-select_streams', 'v:0', '-show_packets',
    '-show_data_hash', 'sha256', '-show_entries', 'packet=data_hash').packets.map(packet => packet.data_hash)
  assert.deepEqual(packetHashes(outputPath), packetHashes(videoPath))
  const samples = decodeAudio(outputPath)
  for (const start of [0.035, 0.545, 0.74, 0.95]) assert.ok(samplePeak(samples, start, start + 0.02) < 100, `静音 ${start}s`)
  for (const start of [0.2, 0.635, 0.845]) assert.ok(samplePeak(samples, start, start + 0.02) > 1000, `有声 ${start}s`)
  assert.deepEqual(await Promise.all([videoPath, audioPath, ttsPath].map(path => readFile(path))), inputs)
  assert.deepEqual((await readdir(directory)).sort(), ['合流.mp4', '画面.mp4', '面试官.wav', '麦克风.webm'])
})

test('麦克风早于画面时裁掉录制前音频，并保留整段画面', mediaTest, async t => {
  const { videoPath, audioPath, outputPath } = await interviewFixture(t)
  const result = await muxInterviewMedia({
    ffmpegPath: 'ffmpeg', videoPath, audioPath, outputPath, audioOffsetMs: -200,
    chapters: ';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=1000\ntitle=预生成章节\n',
  })
  assert.equal(result.ok, true, result.reason)
  const { format, chapters } = probe(outputPath, '-show_format', '-show_chapters')
  assert.equal(Number(format.duration), 1)
  assert.equal(chapters[0].tags.title, '预生成章节')
  const samples = decodeAudio(outputPath)
  assert.ok(samplePeak(samples, 0.04, 0.08) > 1000)
  assert.ok(samplePeak(samples, 0.26, 0.30) < 100)
})

test('合流在 ffmpeg 缺失或音频损坏时保留输入和旧成片，也拒绝覆盖原片', mediaTest, async t => {
  const { directory, videoPath, audioPath, outputPath } = await interviewFixture(t)
  const video = await readFile(videoPath)
  const audio = Buffer.from('invalid WebM')
  await writeFile(audioPath, audio)
  await writeFile(outputPath, 'old MP4')
  const options = { ffmpegPath: 'ffmpeg', videoPath, audioPath, outputPath }
  for (const overrides of [
    { ffmpegPath: undefined },
    { ffmpegPath: join(directory, 'missing-ffmpeg') },
    {},
    { outputPath: videoPath },
    { outputPath: audioPath },
  ]) {
    const result = await muxInterviewMedia({ ...options, ...overrides })
    assert.equal(result.ok, false)
    assert.ok(result.reason && result.hint)
    assert.deepEqual(result.keptFiles, [videoPath, audioPath])
    assert.deepEqual(await readFile(videoPath), video)
    assert.deepEqual(await readFile(audioPath), audio)
    assert.equal(await readFile(outputPath, 'utf8'), 'old MP4')
  }
  assert.deepEqual((await readdir(directory)).sort(), ['合流.mp4', '画面.mp4', '麦克风.webm'])
})
