/**
 * 录制收尾后自动合成单文件回放（autoMuxRecording）。
 *
 * 摄像头与 ffmpeg 都用桩代替：这里验证的是**编排**——
 * 什么时候合成、配哪一段录音、偏移怎么算、不重复合成、开关与失败出路。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InterviewService } from '../src/host/service.js'

async function withService(run) {
  const profileDir = await mkdtemp(join(tmpdir(), 'dsh-automux-profile-'))
  const root = await mkdtemp(join(tmpdir(), 'dsh-automux-root-'))
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = profileDir
  const service = new InterviewService({ config: { workspaceRoot: root }, ctx: { get: () => undefined } })
  const muxCalls = []
  let muxResult = { ok: true }
  service._locateMuxFfmpeg = async () => 'ffmpeg-stub'
  service._muxImpl = async options => {
    muxCalls.push(options)
    if (muxResult.ok) await writeFile(options.outputPath, Buffer.from('muxed-mp4'))
    return muxResult
  }
  // 摄像头桩：start 记起点；stop 落一个 mp4 并回 startedAt/endedAt（与 CameraService 同形）。
  let camRec
  service.camera.startRecording = (folder, base) => {
    camRec = { path: join(folder, `${base}.mp4`), startedAt: Date.now() }
    return { ok: true, path: join(folder, `${base}.mjpeg`), startedAt: camRec.startedAt }
  }
  service.camera.stopRecording = async () => {
    await writeFile(camRec.path, Buffer.from('silent-video'))
    return { ok: true, path: camRec.path, startedAt: camRec.startedAt, endedAt: Date.now() }
  }
  try {
    return await run({
      service,
      muxCalls,
      setMuxResult: value => { muxResult = value },
    })
  } finally {
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    await rm(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function recordAudio(service, sessionId) {
  const started = await service.beginRecording(sessionId, { kind: 'audio', tag: 'mic' })
  await service.appendRecording(sessionId, { name: started.name, dataBase64: Buffer.from('opus-bytes').toString('base64') })
  return started.name
}

test('摄像头停录 + 录音收尾 → 自动合成一次，偏移按两段起点差计算，文件名可追溯', async () => {
  await withService(async ({ service, muxCalls }) => {
    const session = await service.createSession({ title: '自动合成' })
    const events = []
    const original = service._publishSessionEvent.bind(service)
    service._publishSessionEvent = (id, type, payload) => { events.push({ type, payload }); original(id, type, payload) }

    await service.startCameraRecording(session.id)
    await sleep(30)
    const audioName = await recordAudio(service, session.id)
    await sleep(30)

    // 先停摄像头：录音还没收尾 → 不能合成（文件还在增长）
    const stopped = await service.stopCameraRecording(session.id)
    assert.equal(stopped.ok, true)
    await service.lastAutoMux
    assert.equal(muxCalls.length, 0, '录音未收尾时不许合成')

    // 录音收尾 → 自动合成
    await service.finishRecording(session.id, { name: audioName })
    const results = await service.lastAutoMux
    assert.equal(muxCalls.length, 1)
    assert.equal(results[0].ok, true)
    assert.equal(results[0].name, `muxed-${stopped.name.replace(/\.mp4$/, '')}.mp4`)
    assert.ok(muxCalls[0].audioOffsetMs >= 20, `录音晚于画面开始，偏移应为正：${muxCalls[0].audioOffsetMs}`)
    assert.ok(muxCalls[0].recordingStartedAt > 0, '章节零点用画面起点')
    assert.ok(events.some(item => item.type === 'recording.updated' && item.payload.action === 'muxed' && item.payload.auto === true))

    // 再触发一次（比如重复收尾）：已有合成文件 → 不重复合成
    service._scheduleAutoMux(session.id)
    await service.lastAutoMux
    assert.equal(muxCalls.length, 1, '同一段画面只合成一次')

    const state = await service.getState(session.id)
    const muxedRow = state.recordings.find(item => item.name.startsWith('muxed-'))
    assert.ok(muxedRow)
    assert.equal(muxedRow.muxed, true)
    assert.ok(muxedRow.startedAt > 0, '合成文件继承画面的时间轴起点')
    assert.match(muxedRow.url, /^\/interviewer\/media\//)
    const audioRow = state.recordings.find(item => item.name === audioName)
    assert.equal(audioRow.source, 'browser')
    assert.ok(audioRow.endedAt >= audioRow.startedAt)
  })
})

test('autoMuxRecording=false 时不自动合成；手动接口仍可用', async () => {
  await withService(async ({ service, muxCalls }) => {
    await service.updateSettings({ autoMuxRecording: false })
    const session = await service.createSession({ title: '关闭自动合成' })
    await service.startCameraRecording(session.id)
    const audioName = await recordAudio(service, session.id)
    await service.stopCameraRecording(session.id)
    await service.finishRecording(session.id, { name: audioName })
    await service.lastAutoMux
    assert.equal(muxCalls.length, 0)

    const manual = await service.muxSessionRecordings(session.id, {})
    assert.equal(manual.ok, true)
    assert.equal(muxCalls.length, 1)
  })
})

test('合成失败：不抛错，SSE 推送 mux-failed 并带原因与出路，原始文件保留', async () => {
  await withService(async ({ service, muxCalls, setMuxResult }) => {
    setMuxResult({ ok: false, reason: 'ffmpeg 退出码 1', hint: '请检查 ffmpeg', keptFiles: [] })
    const session = await service.createSession({ title: '合成失败' })
    const events = []
    const original = service._publishSessionEvent.bind(service)
    service._publishSessionEvent = (id, type, payload) => { events.push({ type, payload }); original(id, type, payload) }

    await service.startCameraRecording(session.id)
    const audioName = await recordAudio(service, session.id)
    await service.stopCameraRecording(session.id)
    await service.finishRecording(session.id, { name: audioName })
    const results = await service.lastAutoMux
    assert.equal(muxCalls.length, 1)
    assert.equal(results[0].ok, false)
    const failed = events.find(item => item.payload?.action === 'mux-failed')
    assert.ok(failed)
    assert.match(failed.payload.reason, /ffmpeg/)
    assert.ok(failed.payload.hint.length > 0)
    const recordings = await service.listRecordings(session.id)
    assert.equal(recordings.filter(item => !item.name.startsWith('muxed-')).length, 2, '原始画面与录音都在')
  })
})

test('重置会清掉录制分段记录', async () => {
  await withService(async ({ service }) => {
    const session = await service.createSession({ title: '重置分段' })
    await recordAudio(service, session.id)
    assert.ok(Object.keys((await service.getSession(session.id)).recordingSegments ?? {}).length > 0)
    await service.resetSession(session.id, { mode: 'purge' })
    assert.equal((await service.getSession(session.id)).recordingSegments, undefined)
  })
})
