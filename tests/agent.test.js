import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { InterviewService } from '../src/host/service.js'
import { readSettings } from '../src/host/paths.js'

/** 临时 profile + 临时工作区 */
async function withEnv(run) {
  const profileDir = await mkdtemp(join(tmpdir(), 'dsh-agent-profile-'))
  const root = await mkdtemp(join(tmpdir(), 'dsh-agent-root-'))
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = profileDir
  try {
    return await run({ profileDir, root })
  } finally {
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    await rm(profileDir, { recursive: true, force: true })
    await rm(root, { recursive: true, force: true })
  }
}

/** 假的宿主 sessionController：记录每一次 create / prompt。 */
function fakeController(log) {
  return {
    async create(request) {
      log.push({ type: 'create', request })
      return { sessionId: 'host-session-1' }
    },
    async prompt(request) {
      log.push({ type: 'prompt', request })
      return { accepted: true }
    },
  }
}

test('派活默认在面试工作区建会话；第二次 prompt 直达，不再 create', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const controller = fakeController(log)
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })

    const first = await service.ensureAgentSession()
    assert.equal(first.workspace, root)
    assert.equal(first.sessionId, 'host-session-1')
    assert.equal(log[0].type, 'create')
    assert.equal(log[0].request.cwd, root, '会话必须落在面试工作区')
    assert.equal(log[0].request.sessionId, undefined)
    assert.equal((await readSettings()).agentSessionId, 'host-session-1')

    // **不再把已存在的 id 塞给 create**：宿主对非空白会话会「保持不变，
    // 改为新建 Session」——旧实现每次派活都在漂移新会话（TURN-TAKING §1.3-2）。
    const second = await service.ensureAgentSession()
    assert.equal(second.sessionId, 'host-session-1')
    assert.equal(second.reused, true)
    assert.equal(log.length, 1, '第二次不许再 create：prompt 直达，宿主自会恢复冷会话')
  })
})

test('requestAgentJd：不带 hostSessionId 时只发到面试工作区的会话', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const controller = fakeController(log)
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '测试' })
    const result = await service.requestAgentJd(session.id, 'https://jobs.example.com/1')
    assert.equal(result.dispatched, true)
    assert.equal(result.hostSession.explicit, false)
    assert.equal(result.hostSession.workspace, root)
    const prompt = log.find(item => item.type === 'prompt')
    assert.equal(prompt.request.sessionId, 'host-session-1')
    assert.match(prompt.request.content[0].text, new RegExp(session.id))
  })
})

test('requestAgentJd：显式给 hostSessionId 时不再建会话', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const controller = fakeController(log)
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const result = await service.requestAgentJd('iv-x', 'https://jobs.example.com/1', 'existing-host')
    assert.equal(result.hostSession.id, 'existing-host')
    assert.equal(result.hostSession.explicit, true)
    assert.equal(log.some(item => item.type === 'create'), false, '显式指定时不该偷偷建会话')
  })
})

test('requestAgentChecklist：派活内容让助手用工具写回这一场', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const controller = fakeController(log)
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '底稿场' })
    const result = await service.requestAgentChecklist(session.id)
    assert.equal(result.dispatched, true)
    const prompt = log.find(item => item.type === 'prompt')
    assert.match(prompt.request.content[0].text, /interview_save_checklist/)
    assert.match(prompt.request.content[0].text, new RegExp(session.id))
  })
})

test('宿主没有 sessionController 时，派活要如实说不支持', async () => {
  await withEnv(async ({ root }) => {
    const service = new InterviewService({ config: { workspaceRoot: root }, ctx: { get: () => undefined } })
    await assert.rejects(() => service.requestAgentJd('iv-x', 'https://jobs.example.com/1'), /没有提供/)
  })
})


test('派活前登记工作区，并优先用 workspaceId 绑定会话', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const sessionLog = []
    const ctx = {
      get(name) {
        if (name === 'sessionController') {
          return {
            async create(request) { sessionLog.push(request); return { sessionId: 'host-ws' } },
            async prompt() { return { accepted: true } },
          }
        }
        if (name === 'workspaceController') {
          return {
            async create(request) {
              log.push(request)
              return { workspace: { workspaceId: 'ws-1', path: request.path, title: 'DSH-REALTIME-INTERVIEW' }, created: true }
            },
          }
        }
        return undefined
      },
    }
    const service = new InterviewService({ config: { workspaceRoot: root }, ctx })
    const info = await service.ensureAgentSession()
    assert.equal(info.registered, true)
    assert.equal(info.workspaceId, 'ws-1')
    assert.equal(log.length, 1)
    assert.equal(log[0].path, root, '登记的就是面试工作区')
    assert.equal(sessionLog.length, 1)
    assert.equal(sessionLog[0].workspaceId, 'ws-1', '会话要用已登记的工作区 id 绑定')
    assert.equal(sessionLog[0].cwd, undefined)
  })
})


test('requestAgentReport：让助手写报告并调 interview_finish 落盘', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const controller = fakeController(log)
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '报告场' })
    const result = await service.requestAgentReport(session.id)
    assert.equal(result.dispatched, true)
    const prompt = log.find(item => item.type === 'prompt')
    assert.match(prompt.request.content[0].text, new RegExp(session.id))
    assert.match(prompt.request.content[0].text, /interview_finish/)
    assert.match(prompt.request.content[0].text, /interview_get_context/)
  })
})

// ── 「等助手返回」的 loading：必须有终点（不许假活空转）──────────────────

/** 把任务记录的时间往前拨，模拟「已经等了一会儿」。 */
async function ageTask(session, kind, ms) {
  const path = join(session.dir, 'session.json')
  const meta = JSON.parse(await readFile(path, 'utf8'))
  meta.agentTasks[kind].at = Date.now() - ms
  await writeFile(path, JSON.stringify(meta, null, 2))
}

/** 一个能回答「宿主会话在不在跑」的 controller。 */
function stateController(log, state) {
  const controller = fakeController(log)
  controller.state = async () => state
  return controller
}

test('派活后 getState 出现 waiting；产物落盘后任务消失（loading 收尾）', async () => {
  await withEnv(async ({ root }) => {
    const log = []
    const controller = stateController(log, { running: true, queue: [] })
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '底稿场' })

    await service.requestAgentChecklist(session.id)
    const waiting = await service.getState(session.id)
    assert.equal(waiting.agentTasks.checklist.status, 'waiting')
    assert.equal(waiting.agentTasks.jd, undefined)

    await service.saveChecklist(session.id, [{ topic: '闭包与作用域' }])
    const done = await service.getState(session.id)
    assert.equal(done.agentTasks.checklist, undefined, '底稿写回后 loading 必须收掉')
  })
})

test('JD / 报告同理：派发即 waiting，正文与报告落盘后收尾', async () => {
  await withEnv(async ({ root }) => {
    const controller = stateController([], { running: true, queue: [] })
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '多任务' })

    await service.requestAgentJd(session.id, 'https://jobs.example.com/9')
    await service.requestAgentReport(session.id)
    const tasks = (await service.getState(session.id)).agentTasks
    assert.equal(tasks.jd.status, 'waiting')
    assert.equal(tasks.report.status, 'waiting')
    assert.equal(tasks.jd.url, 'https://jobs.example.com/9', '重试要用得上原链接')

    await service.setJd(session.id, { text: '岗位职责……', url: 'https://jobs.example.com/9' })
    assert.equal((await service.getState(session.id)).agentTasks.jd, undefined)

    await service.saveReport(session.id, '# 报告\n\n内容')
    assert.equal((await service.getState(session.id)).agentTasks.report, undefined)
  })
})

test('宿主这一轮跑完却没写回 → failed（带原因与下一步），不是无限转圈', async () => {
  await withEnv(async ({ root }) => {
    const controller = stateController([], { running: false, queue: [] })
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '空跑' })
    await service.requestAgentChecklist(session.id)
    // 宽限期内仍算 waiting（派发刚入队时 running 可能还没置真）。
    assert.equal((await service.getState(session.id)).agentTasks.checklist.status, 'waiting')
    await ageTask(session, 'checklist', 20000)
    const failed = (await service.getState(session.id)).agentTasks.checklist
    assert.equal(failed.status, 'failed')
    assert.match(failed.reason, /没有写回底稿/)
    assert.match(failed.hint, /重新生成|interview_save_checklist/)
  })
})

test('助手在等用户确认/回答（turn 开着、running 恒真）→ failed，指路对话区', async () => {
  await withEnv(async ({ root }) => {
    // 这是真机撞到的场景：助手调 ask_user_question 后 turn 一直开着，
    // 只看 running 会永远转圈——但用户在对话区回答之前，这件事不可能推进。
    const controller = stateController([], { running: true, queue: [], pendingInput: ['question'] })
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '等人回答' })
    await service.requestAgentChecklist(session.id)
    const task = (await service.getState(session.id)).agentTasks.checklist
    assert.equal(task.status, 'failed')
    assert.match(task.reason, /问你一个问题/)
    assert.match(task.hint, /DSH 对话区/)
  })
})

test('等太久 → failed（超时也是终点）；状态翻转会进 revision，面板才会刷新', async () => {
  await withEnv(async ({ root }) => {
    const controller = stateController([], { running: true, queue: [] })
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '超时' })
    await service.requestAgentReport(session.id)
    const waiting = await service.getState(session.id)
    await ageTask(session, 'report', 11 * 60 * 1000)
    const failed = await service.getState(session.id)
    assert.equal(failed.agentTasks.report.status, 'failed')
    assert.match(failed.agentTasks.report.reason, /等了 10 分钟/)
    assert.notEqual(failed.revision, waiting.revision, 'waiting→failed 必须改指纹，否则面板不会重渲染')
  })
})

test('助手会话不见了 → failed，并提示重派会重建', async () => {
  await withEnv(async ({ root }) => {
    const controller = fakeController([])
    controller.state = async () => { throw Object.assign(new Error('session/not-found'), { code: 'session-not-found' }) }
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '会话没了' })
    await service.requestAgentJd(session.id, 'https://jobs.example.com/1')
    const task = (await service.getState(session.id)).agentTasks.jd
    assert.equal(task.status, 'failed')
    assert.match(task.reason, /会话不见了/)
    assert.match(task.hint, /重建/)
  })
})

test('老宿主没有 state() 接口时：不猜「还在跑」，但超时仍然收尾', async () => {
  await withEnv(async ({ root }) => {
    const controller = fakeController([]) // 没有 state
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '老宿主' })
    await service.requestAgentChecklist(session.id)
    assert.equal((await service.getState(session.id)).agentTasks.checklist.status, 'waiting')
    await ageTask(session, 'checklist', 11 * 60 * 1000)
    assert.equal((await service.getState(session.id)).agentTasks.checklist.status, 'failed')
  })
})

test('忽略失败提示：记录被清掉，按钮不再挂着', async () => {
  await withEnv(async ({ root }) => {
    const controller = stateController([], { running: true, queue: [] })
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '忽略' })
    await service.requestAgentChecklist(session.id)
    await ageTask(session, 'checklist', 11 * 60 * 1000)
    assert.equal((await service.getState(session.id)).agentTasks.checklist.status, 'failed')
    await service.dismissAgentTask(session.id, 'checklist')
    assert.equal((await service.getState(session.id)).agentTasks.checklist, undefined)
  })
})

test('ensureAgentSession 并发单飞保护：同一角色并发派活只创建一次宿主会话', async () => {
  await withEnv(async ({ root }) => {
    let createCalls = 0
    const controller = {
      async create() {
        createCalls += 1
        await new Promise(resolve => setTimeout(resolve, 40))
        return { sessionId: `host-single-${createCalls}` }
      },
      async prompt() {
        return { accepted: true }
      },
      async state() {
        return { running: true, queue: [] }
      },
    }
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    const session = await service.createSession({ title: '单飞场' })

    const [jdRes, clRes] = await Promise.all([
      service.requestAgentJd(session.id, 'https://jobs.example.com/single'),
      service.requestAgentChecklist(session.id),
    ])
    assert.equal(createCalls, 1, '并发派发同一角色任务只许建一个宿主会话')
    assert.equal(jdRes.hostSession.id, 'host-single-1')
    assert.equal(clRes.hostSession.id, 'host-single-1')
  })
})

test('recordAgentTask & agentTaskStatus：记录实际派活 hostSessionId 优先判活，且发 prompt 前先记状态防同步完成被覆盖', async () => {
  await withEnv(async ({ root }) => {
    // 1) 显式指定 hostSessionId 时，agentTasks[kind].hostSessionId 必须存下它并优先向它查状态
    const queriedIds = []
    let serviceRef
    let syncSessionId = ''
    const controller = {
      async create() {
        return { sessionId: 'default-prepare' }
      },
      async prompt(req) {
        // 2) 模拟同步/极快完成的 agent：在 prompt 返回前已经调 saveChecklist 落盘
        if (req.sessionId === 'fast-sync-host' && syncSessionId !== '') {
          await serviceRef.saveChecklist(syncSessionId, [{ topic: '同步写回的考点' }])
        }
        return { accepted: true }
      },
      async state(req) {
        queriedIds.push(req.sessionId)
        if (req.sessionId === 'explicit-blocked-host') {
          return { running: true, queue: [], pendingInput: ['approval'] }
        }
        return { running: true, queue: [] }
      },
    }
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
    })
    serviceRef = service

    const s1 = await service.createSession({ title: '显式会话判活' })
    await service.requestAgentJd(s1.id, 'https://jobs.example.com/explicit', 'explicit-blocked-host')
    const s1State = await service.getState(s1.id)
    assert.equal(s1State.agentTasks.jd.hostSessionId, 'explicit-blocked-host')
    assert.equal(s1State.agentTasks.jd.status, 'failed', '必须查 explicit-blocked-host 的状态并识别出审批阻塞')
    assert.ok(queriedIds.includes('explicit-blocked-host'))

    const s2 = await service.createSession({ title: '同步完成不残留 waiting' })
    syncSessionId = s2.id
    await service.requestAgentChecklist(s2.id, 'fast-sync-host')
    const s2State = await service.getState(s2.id)
    assert.equal(s2State.agentTasks.checklist, undefined, 'prompt 期间已落盘清除的任务不能被事后覆盖回 waiting')
    assert.equal(s2State.checklist.items.length, 1)
  })
})

test('summarizeAgentSessions：重建宿主会话后取从后往前最新一次 open/migrate 的时间与工作区', async () => {
  await withEnv(async ({ root }) => {
    let seq = 0
    let wsSeq = 0
    const deadSet = new Set(['host-re-1'])
    const controller = {
      async create() {
        seq += 1
        await new Promise(resolve => setTimeout(resolve, 15))
        return { sessionId: `host-re-${seq}` }
      },
      async prompt() {
        return { accepted: true }
      },
      async state(req) {
        if (deadSet.has(req.sessionId)) {
          throw Object.assign(new Error('session/not-found'), { code: 'session/not-found' })
        }
        return { running: true, queue: [] }
      },
    }
    const workspaceController = {
      async create(req) {
        wsSeq += 1
        return { workspace: { workspaceId: `ws-${wsSeq}`, path: req.path }, created: wsSeq === 1 }
      },
    }
    const service = new InterviewService({
      config: { workspaceRoot: root },
      ctx: {
        get(name) {
          if (name === 'sessionController') return controller
          if (name === 'workspaceController') return workspaceController
          return undefined
        },
      },
    })

    const session = await service.createSession({ title: '重建账本场' })
    // 第一次派活建出 host-re-1（处于 deadSet，下次派活前探活会触发 clear + open host-re-2）
    deadSet.clear()
    await service.requestAgentChecklist(session.id)
    const firstOpenedAt = (await service.getState(session.id)).session.agents.prepare.createdAt
    assert.ok(firstOpenedAt > 0)

    await new Promise(resolve => setTimeout(resolve, 25))
    deadSet.add('host-re-1')
    await service.requestAgentChecklist(session.id)
    const afterRebuild = (await service.getState(session.id)).session.agents.prepare
    assert.equal(afterRebuild.sessionId, 'host-re-2')
    assert.ok(afterRebuild.createdAt > firstOpenedAt, 'createdAt 必须反映最新一次 open 而非第一次旧记录')
    assert.equal(afterRebuild.rebuilds, 1)
  })
})
