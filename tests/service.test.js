import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { InterviewService, computeDurationMs } from '../src/host/service.js'

// **不要用 `new URL(...).pathname`。** Windows 上它会给出 `/D:/Code/...`，
// 后面 `resolve()` 会把它拼成 `D:\D:\Code\...`——目录凭空多出一层盘符。
const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** A service rooted in a throwaway directory. */
async function makeService() {
  const workspaceRoot = join(ROOT, '.tmp-test', `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
  const service = new InterviewService({ config: { workspaceRoot } })
  return { service, workspaceRoot }
}

test('会话、清单、转录、报告走完一轮', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({ title: '测试场', resumeText: '简历', jdText: 'JD' })
    await service.saveChecklist(session.id, [{ topic: '限流', why: 'JD 要求', level: 'core' }])
    const checklist = await service.getChecklist(session.id)
    assert.equal(checklist.items.length, 1)

    await service.mutateChecklist(session.id, { op: 'probe', id: checklist.items[0].id, note: '答得清楚' })
    const probed = await service.getChecklist(session.id)
    assert.equal(probed.items[0].probed, true)
    assert.equal(probed.adjustments.length, 1)

    await service.appendTurn(session.id, { role: 'interviewer', text: '讲讲项目' })
    await service.appendTurn(session.id, { role: 'candidate', text: '我做的是……' })
    const state = await service.getState(session.id)
    assert.equal(state.stats.asked, 1)
    assert.equal(state.stats.answered, 1)
    assert.equal(state.stats.checklistProbed, 1)

    await service.saveReport(session.id, '# 报告')
    assert.equal(state.session.status, 'draft')
    const done = await service.getSession(session.id)
    assert.equal(done.status, 'done')
  } finally {
    await rm(join(workspaceRoot), { recursive: true, force: true })
  }
})

test('岗位档案：保存 → 继承 → 回写', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const profile = await service.saveProfile({
      title: '字节 · 高级后端',
      company: '字节跳动',
      jdText: 'JD 正文',
      checklist: { version: 2, items: [{ id: 'c1', topic: '限流与降级', why: 'JD 要求', level: 'core' }] },
    })
    const rows = await service.listProfiles()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].checklistCount, 1)

    const session = await service.createSession({ title: '第二轮' })
    const applied = await service.applyProfile(session.id, profile.id)
    assert.equal(applied.items, 1)

    const state = await service.getState(session.id)
    assert.equal(state.checklist.items[0].inherited, true)
    assert.equal(state.checklist.items[0].inheritedFrom, profile.id)
    assert.equal(state.checklist.items[0].probed, false)
    assert.equal(state.documents.jdChars, 'JD 正文'.length)

    // 现场调整清单后回写档案，档案应拿到最终清单。
    await service.mutateChecklist(session.id, { op: 'add', topic: '风控', reason: '候选人主动提到' })
    await service.syncProfile(session.id, profile.id)
    const updated = await service.getProfile(profile.id)
    assert.equal(updated.checklist.items.length, 2)
    assert.ok(updated.sessions.includes(session.id))
  } finally {
    await rm(join(workspaceRoot), { recursive: true, force: true })
  }
})

test('档案 id 不合法时被挡住', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    await assert.rejects(() => service.getProfile('../escape'))
    await assert.rejects(() => service.getSession('../escape'))
  } finally {
    await rm(join(workspaceRoot), { recursive: true, force: true })
  }
})

test('revision：内容没变就不变，变了就变（轮询跳过重渲染的依据）', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({ title: 'revision 场', resumeText: '简历', jdText: 'JD' })
    const first = await service.getState(session.id)
    const second = await service.getState(session.id)
    assert.equal(first.revision, second.revision, '内容没变时 revision 必须相同')

    // 追加一轮转录 → revision 必须变（否则客户端会一直跳过重渲染）。
    await service.appendTurn(session.id, { role: 'candidate', text: '第一轮回答' })
    const third = await service.getState(session.id)
    assert.notEqual(third.revision, first.revision, '转录变了 revision 必须变')

    // 改清单 → revision 也要变。
    await service.saveChecklist(session.id, [{ topic: '限流', why: 'JD 要求' }])
    const fourth = await service.getState(session.id)
    assert.notEqual(fourth.revision, third.revision, '清单变了 revision 必须变')

    // mtime 精度有限：连着两次读要等一小会儿再比较，避免同毫秒的假象。
    await new Promise(done => setTimeout(done, 20))
    const fifth = await service.getState(session.id)
    assert.equal(fifth.revision, fourth.revision, '内容没变时 revision 仍然相同')
  } finally {
    await rm(join(workspaceRoot), { recursive: true, force: true })
  }
})

test('转录有上限：面板轮询不会因为面试变长而无限膨胀', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({ title: '长面试' })
    for (let index = 0; index < 260; index += 1) {
      await service.appendTurn(session.id, { role: index % 2 === 0 ? 'interviewer' : 'candidate', text: `第 ${index} 轮` })
    }
    const limited = await service.getState(session.id, { transcriptLimit: 50 })
    assert.equal(limited.transcript.length, 50)
    assert.equal(limited.transcriptTotal, 260)
    assert.equal(limited.transcriptTruncated, true)

    const full = await service.getState(session.id)
    assert.ok(full.transcript.length <= 200, '默认也不能超过 200 轮')
    assert.equal(full.transcriptTotal, 260)
  } finally {
    await rm(join(workspaceRoot), { recursive: true, force: true })
  }
})

test('归档正文单独可取：简历/JD 不跟轮询走', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({
      title: '正文场',
      resumeText: '梁守 / 2.5 年后端',
      jdText: '高级后端工程师（交易方向）',
    })
    // 状态里只有字数——正文不跟着 getState 走（轮询 1.5 秒一次，
    // 每次传几十 KB 是纯浪费）。
    const state = await service.getState(session.id)
    assert.equal(state.documents.resumeChars, '梁守 / 2.5 年后端'.length)
    assert.equal(state.documents.jdChars, '高级后端工程师（交易方向）'.length)
    assert.equal(state.resume, undefined)

    // 但单独取得到。
    const documents = await service.getDocuments(session.id)
    assert.equal(documents.resume, '梁守 / 2.5 年后端')
    assert.equal(documents.jd, '高级后端工程师（交易方向）')
    assert.equal(typeof documents.jdMeta, 'object')
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('并发会话写互斥锁与可重入保护：同一 sessionId 并发 mutateChecklist + appendTurn + updateSession 零丢更新、零死锁', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({ title: '并发场' })
    await service.saveChecklist(session.id, [{ id: 'seed', topic: '种子考点', level: 'core' }])

    const tasks = []
    for (let i = 0; i < 12; i += 1) {
      tasks.push(service.mutateChecklist(session.id, {
        op: 'add',
        id: `add-${i}`,
        topic: `并发考点 ${i}`,
        level: i % 2 === 0 ? 'deep' : 'bonus',
        reason: `并发写入 ${i}`,
      }))
      tasks.push(service.appendTurn(session.id, {
        role: i % 2 === 0 ? 'interviewer' : 'candidate',
        text: `并发对话第 ${i} 句`,
      }))
    }
    tasks.push(service.updateSession(session.id, { company: '并发科技', notes: '备注A' }))
    tasks.push(service.updateSession(session.id, { position: '架构师', notes: '备注B' }))
    tasks.push(service.mutateChecklist(session.id, { op: 'probe', id: 'seed', note: '已考察完毕' }))

    await Promise.all(tasks)

    const checklist = await service.getChecklist(session.id)
    assert.equal(checklist.items.length, 13, '1 个种子 + 12 个并发新增考点无一丢失')
    assert.equal(checklist.adjustments.length, 13, '12 次 add + 1 次 probe 留痕无一丢失')
    assert.equal(checklist.items.find(item => item.id === 'seed')?.probed, true)

    const transcript = await service.getTranscript(session.id)
    assert.equal(transcript.length, 12, '12 条并发转录无一丢失')

    const meta = await service.getSession(session.id)
    assert.equal(meta.company, '并发科技')
    assert.equal(meta.position, '架构师')
    assert.ok(meta.rev > 20, 'session.json.rev 单调递增且无丢失')
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('已删除或不存在的会话：所有写操作前置拒绝，绝不把目录重建复活', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const profile = await service.saveProfile({ title: '测试档案', jdText: 'JD' })
    const resume = await service.saveResume({ title: '测试简历', text: '简历正文' })
    const session = await service.createSession({ title: '即将删除' })
    const deletedDir = session.dir
    const del = await service.deleteSession(session.id)
    assert.equal(del.ok, true)
    assert.equal(existsSync(deletedDir), false)

    await assert.rejects(() => service.updateSession(session.id, { title: 'x' }), /会话不存在/)
    await assert.rejects(() => service.setResume(session.id, '复活简历'), /会话不存在/)
    await assert.rejects(() => service.setJd(session.id, { text: '复活JD' }), /会话不存在/)
    await assert.rejects(() => service.saveChecklist(session.id, [{ topic: 'x' }]), /会话不存在/)
    await assert.rejects(() => service.mutateChecklist(session.id, { op: 'add', topic: 'x' }), /会话不存在/)
    await assert.rejects(() => service.appendTurn(session.id, { role: 'candidate', text: '复活回答' }), /会话不存在/)
    await assert.rejects(() => service.saveReport(session.id, '# 复活报告'), /会话不存在/)
    await assert.rejects(() => service.applyProfile(session.id, profile.id), /会话不存在/)
    await assert.rejects(() => service.applyResume(session.id, resume.id), /会话不存在/)
    await assert.rejects(() => service.beginRecording(session.id, { kind: 'audio' }), /会话不存在/)
    await assert.rejects(
      () => service.saveRecording(session.id, { kind: 'audio', dataBase64: Buffer.from('abc').toString('base64') }),
      /会话不存在/,
    )
    assert.equal(existsSync(deletedDir), false, '任何在途写调用都不许把已删目录复活')
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('updateSession 校验 status 枚举值；saveReport 保留已有 endedAt 且在 paused 态补记暂停时长', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({ title: '状态与报告计时' })
    await assert.rejects(() => service.updateSession(session.id, { status: ' archived ' }), /非法的会话状态/)
    await assert.rejects(() => service.updateSession(session.id, { status: 'invalid-state' }), /非法的会话状态/)

    // 1) 已 done 且 endedAt > 0 时，后续写报告不覆盖原 endedAt
    const fixedStartedAt = Date.now() - 20 * 60 * 1000
    const fixedEndedAt = fixedStartedAt + 12 * 60 * 1000
    await service.updateSession(session.id, {
      status: 'done',
      startedAt: fixedStartedAt,
      endedAt: fixedEndedAt,
      pausedMs: 0,
    })
    await service.saveReport(session.id, '# 事后报告')
    const afterDoneReport = await service.getSession(session.id)
    assert.equal(afterDoneReport.endedAt, fixedEndedAt, '已结束场次补写报告不能篡改原 endedAt')

    // 2) 从 paused 直接 saveReport 结束：必须把本次暂停段累加进 pausedMs 并清零 pausedAt
    const pausedSession = await service.createSession({ title: '暂停直接出报告' })
    const s2Start = Date.now() - 30 * 60 * 1000
    const s2PauseAt = Date.now() - 10 * 60 * 1000
    await service.updateSession(pausedSession.id, {
      status: 'paused',
      startedAt: s2Start,
      pausedAt: s2PauseAt,
      pausedMs: 2 * 60 * 1000,
    })
    await service.saveReport(pausedSession.id, '# 暂停后直接出报告')
    const s2After = await service.getSession(pausedSession.id)
    assert.equal(s2After.status, 'done')
    assert.equal(s2After.pausedAt, 0)
    assert.ok(s2After.pausedMs >= 11 * 60 * 1000, `pausedMs 应累加上暂停的 10 分钟，实际 ${s2After.pausedMs}`)
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('computeDurationMs：paused 以 pausedAt 封顶不受 updatedAt 干扰，running 按 Date.now() 实时增长', async () => {
  const now = Date.now()
  // paused 期间改了标题导致 updatedAt 往后推了 25 分钟，但 durationMs 仍钉在 pausedAt
  const pausedDuration = computeDurationMs({
    status: 'paused',
    startedAt: now - 40 * 60 * 1000,
    pausedAt: now - 30 * 60 * 1000,
    updatedAt: now - 5 * 60 * 1000,
    pausedMs: 60 * 1000,
  })
  assert.equal(pausedDuration, 9 * 60 * 1000)

  // running 期间 updatedAt 停在 15 分钟前，durationMs 仍按当前时刻实时计算
  const runningDuration = computeDurationMs({
    status: 'running',
    startedAt: now - 15 * 60 * 1000,
    updatedAt: now - 15 * 60 * 1000,
    endedAt: 0,
    pausedMs: 5 * 60 * 1000,
  })
  assert.ok(runningDuration >= 10 * 60 * 1000 - 50 && runningDuration <= 10 * 60 * 1000 + 1000)
})

test('getAgentContext：读取全量转录（不截断 200 行）且只读一次 getDocuments', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({
      title: '超长面试上下文',
      resumeText: '候选人完整简历',
      jdText: '目标岗位 JD',
    })
    for (let i = 0; i < 245; i += 1) {
      await service.appendTurn(session.id, {
        role: i % 2 === 0 ? 'interviewer' : 'candidate',
        text: i === 1 ? '开场自我介绍：我负责核心交易系统' : `第 ${i} 轮问答`,
      })
    }
    let docCalls = 0
    const origGetDocuments = service.getDocuments.bind(service)
    service.getDocuments = async (...args) => {
      docCalls += 1
      return origGetDocuments(...args)
    }

    const ctx = await service.getAgentContext(session.id)
    assert.equal(docCalls, 1, 'getAgentContext 只应读取一次 getDocuments')
    assert.equal(ctx.transcript.length, 245, 'getAgentContext 必须返回全量转录，不截断前 200 行')
    assert.match(ctx.transcript[1].text, /开场自我介绍/)
    assert.equal(ctx.resume, '候选人完整简历')
    assert.equal(ctx.jd, '目标岗位 JD')
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('岗位档案修复：中文/长 ID 可列出；syncProfile 保原 title、不落盘 dir、剥离候选人状态；applyProfile 清空 note/evidence', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const chineseId = '字节跳动-高级后端研发工程师-核心交易架构方向-2026秋季校招与社招通用基线档案'
    await service.saveProfile({
      id: chineseId,
      title: '字节跳动 · 核心交易高级后端',
      company: '字节跳动',
      jdText: '原始 JD',
      checklist: {
        version: 2,
        items: [{
          id: 'c1',
          topic: '分布式一致性',
          why: '核心要求',
          level: 'core',
          probed: true,
          note: '旧场遗留备注',
          evidence: [{ at: 1, note: '旧场遗留证据' }],
        }],
      },
    })

    const listed = await service.listProfiles()
    assert.equal(listed.some(item => item.id === chineseId), true, '中文与长 ID 档案在 listProfiles 中不得隐身')

    const s1 = await service.createSession({ title: '张三的一二面草稿' })
    await service.applyProfile(s1.id, chineseId)
    const afterApply = await service.getChecklist(s1.id)
    assert.equal(afterApply.items[0].inherited, true)
    assert.equal(afterApply.items[0].inheritedFrom, chineseId)
    assert.equal(afterApply.items[0].probed, false)
    assert.equal(afterApply.items[0].note, '', '继承时必须清空历史 note')
    assert.deepEqual(afterApply.items[0].evidence, [], '继承时必须清空历史 evidence')

    // 面试中打上单场候选人状态后并发回写档案
    await service.mutateChecklist(s1.id, { op: 'probe', id: 'c1', note: '张三对 Raft 很熟' })
    const s2 = await service.createSession({ title: '李四的面试', profileId: chineseId })
    await service.applyProfile(s2.id, chineseId)
    await service.mutateChecklist(s2.id, { op: 'probe', id: 'c1', note: '李四只答出表面' })
    await Promise.all([
      service.syncProfile(s1.id, chineseId),
      service.syncProfile(s2.id, chineseId),
    ])

    const rawProfilePath = join(await service.profileDir(chineseId), 'profile.json')
    const rawProfile = JSON.parse(await readFile(rawProfilePath, 'utf8'))
    assert.equal(rawProfile.title, '字节跳动 · 核心交易高级后端', 'syncProfile 不得用单场 session.title 覆盖已有档案 title')
    assert.equal('dir' in rawProfile, false, 'profile.json 绝不能把本机绝对路径 dir 写回磁盘')
    assert.deepEqual(rawProfile.sessions.slice().sort(), [s1.id, s2.id].sort(), 'profileLock 保证并发 syncProfile 不丢场次记录')
    const syncedItem = rawProfile.checklist.items[0]
    assert.equal('probed' in syncedItem, false)
    assert.equal('note' in syncedItem, false)
    assert.equal('evidence' in syncedItem, false)
    assert.equal('inherited' in syncedItem, false)
    assert.equal('inheritedFrom' in syncedItem, false)
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('revisionOf 覆盖简历/JD/recordings 与单调递增 rev：同字节等长修改与录像分块追加都能刷新指纹', async () => {
  const { service, workspaceRoot } = await makeService()
  try {
    const session = await service.createSession({ title: '指纹完备性', company: 'AAA', position: 'P7' })
    const r0 = (await service.getState(session.id)).revision

    // 等长修改 company: 'AAA' -> 'BBB'，即使落在同一毫秒也因 rev 递增而变
    await service.updateSession(session.id, { company: 'BBB' })
    const r1 = (await service.getState(session.id)).revision
    assert.notEqual(r1, r0, '同字节长度的元信息更新必须改变 revision')

    // 直接改 resume.txt / jd.txt / recordings（即使不调 touch，revisionOf 自身也能感知）
    await writeFile(join(session.dir, 'resume.txt'), '手工写入简历', 'utf8')
    const r2 = await service.revisionOf(session.dir)
    await writeFile(join(session.dir, 'jd.txt'), '手工写入JD', 'utf8')
    const r3 = await service.revisionOf(session.dir)
    assert.notEqual(r3, r2, 'jd.txt 变化必须体现在 revisionOf 中')

    const begun = await service.beginRecording(session.id, { kind: 'audio', tag: 'mic' })
    const r4 = (await service.getState(session.id)).revision
    await service.appendRecording(session.id, {
      name: begun.name,
      dataBase64: Buffer.from('chunk-bytes').toString('base64'),
    })
    const r5 = (await service.getState(session.id)).revision
    assert.notEqual(r5, r4, 'recordings/ 内分块体积增长必须体现在 revision 中')
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})
