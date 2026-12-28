import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { InterviewService } from '../src/host/service.js'
import { registerTools } from '../src/host/tools.js'

// **不要用 `new URL(...).pathname`。** Windows 上它会给出 `/D:/Code/...`。
const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** 一个只装着工具的假 ctx：`ctx.tools.register(def, {when})`。 */
async function makeHarness(extraDeps = {}) {
  const workspaceRoot = join(ROOT, '.tmp-test', `tools-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
  const service = new InterviewService({ config: { workspaceRoot }, ...extraDeps })
  const tools = new Map()
  const guards = new Map()
  const dispose = registerTools({
    tools: {
      register: (definition, options) => {
        tools.set(definition.name, definition)
        guards.set(definition.name, options?.when)
        return () => {
          tools.delete(definition.name)
          guards.delete(definition.name)
        }
      },
    },
  }, service)
  return { service, tools, guards, workspaceRoot, dispose }
}

test('interview_prepare 带 sessionId 时改元信息，不是再建一场', async () => {
  const { service, tools, workspaceRoot, dispose } = await makeHarness()
  try {
    const session = await service.createSession({})
    const count = (await service.listSessions()).length
    const prepare = tools.get('interview_prepare')

    const output = await prepare.execute({
      sessionId: session.id,
      sessionTitle: '阿里云 · AI 模型与推理产品专家',
      company: '阿里云',
      position: 'AI 模型与推理产品专家',
    })

    assert.equal(output.sessionId, session.id)
    assert.equal(output.title, '阿里云 · AI 模型与推理产品专家')
    assert.equal(output.company, '阿里云')
    assert.equal(output.position, 'AI 模型与推理产品专家')
    assert.equal((await service.listSessions()).length, count, '不该偷偷新建一场')

    // 落盘的也是这一场。
    const onDisk = await service.getSession(session.id)
    assert.equal(onDisk.title, '阿里云 · AI 模型与推理产品专家')
  } finally {
    dispose()
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('interview_prepare 新建时不写元信息 → 带日期的占位值', async () => {
  const { tools, workspaceRoot, dispose } = await makeHarness()
  try {
    const output = await tools.get('interview_prepare').execute({})
    assert.match(output.company, /^新建公司 \d{4}-\d{2}-\d{2}$/)
    assert.match(output.position, /^新建岗位 \d{4}-\d{2}-\d{2}$/)
    assert.match(output.title, /^新建公司 \d{4}-\d{2}-\d{2} · 新建岗位 \d{4}-\d{2}-\d{2}$/)
  } finally {
    dispose()
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('interview_save_jd 只写正文：JD 里的「公司：」「岗位：」不许改元信息', async () => {
  const { service, tools, workspaceRoot, dispose } = await makeHarness()
  try {
    const prepared = await tools.get('interview_prepare').execute({
      sessionTitle: '阿里云 · AI 模型与推理产品专家',
      company: '阿里云',
      position: 'AI 模型与推理产品专家',
    })
    const saved = await tools.get('interview_save_jd').execute({
      sessionId: prepared.sessionId,
      text: '公司：基础信息\n岗位：专家\n【职位描述】\n负责模型推理。',
    })
    assert.equal(saved.title, '阿里云 · AI 模型与推理产品专家')
    assert.equal(saved.company, '阿里云')
    assert.equal(saved.position, 'AI 模型与推理产品专家')

    const onDisk = await service.getSession(prepared.sessionId)
    assert.equal(onDisk.company, '阿里云')
    assert.equal(onDisk.position, 'AI 模型与推理产品专家')
  } finally {
    dispose()
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('可选 sessionId 工具统一走 resolveSession（已清理 selectedSessionId 死代码），且补齐 interview_delete_profile', async () => {
  const prompts = []
  const controller = {
    async create() { return { sessionId: 'host-tool-1' } },
    async prompt(req) { prompts.push(req); return { accepted: true } },
    async state() { return { running: true, queue: [] } },
  }
  const { service, tools, workspaceRoot, dispose } = await makeHarness({
    ctx: { get: name => (name === 'sessionController' ? controller : undefined) },
  })
  try {
    assert.equal('selectedSessionId' in service, false, '死属性 selectedSessionId 必须彻底移除')

    const session = await service.createSession({ title: '默认最近场', resumeText: '初始简历' })
    await service.appendTurn(session.id, { role: 'candidate', text: '候选人回答' })

    // 省略 sessionId：save_jd / save_resume / apply_resume / archive_session / request_agent 全分支都能定位到最近场次
    const jdOut = await tools.get('interview_save_jd').execute({ text: '岗位职责：核心架构' })
    assert.equal(jdOut.sessionId, session.id)

    const savedResume = await tools.get('interview_save_resume').execute({ title: '从当前场提取' })
    assert.ok(savedResume.resume.id.startsWith('rs-'))

    const secondResume = await tools.get('interview_save_resume').execute({ text: '第二份简历正文', title: '模板B' })
    const appliedResume = await tools.get('interview_apply_resume').execute({ resumeId: secondResume.resume.id })
    assert.equal(appliedResume.sessionId, session.id)

    const archivedOut = await tools.get('interview_archive_session').execute({ archived: true })
    assert.equal(archivedOut.sessionId, session.id)
    assert.equal(archivedOut.archived, true)

    for (const task of ['fetch-jd', 'checklist', 'report', 'start', 'continue', 'resume']) {
      const dispatched = await tools.get('interview_request_agent').execute({
        task,
        ...(task === 'fetch-jd' ? { url: 'https://jobs.example.com/auto' } : {}),
      })
      assert.equal(dispatched.dispatched, true, `interview_request_agent(${task}) 省略 sessionId 时应正常解析`)
    }
    assert.equal(prompts.length, 6)

    // interview_delete_profile：删除岗位档案，不影响已建场次
    const savedProfile = await tools.get('interview_save_profile').execute({
      id: '阿里-架构师',
      title: '阿里 · 架构师',
      jdText: '架构 JD',
    })
    assert.equal((await service.listProfiles()).length, 1)
    const delProfile = await tools.get('interview_delete_profile').execute({ profileId: savedProfile.id })
    assert.equal(delProfile.deleted, true)
    assert.equal((await service.listProfiles()).length, 0)
  } finally {
    dispose()
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})

test('工具按工作区智能收敛：非面试工作区仅暴露 interview_prepare 与 interview_list_sessions；无 cwd 时向后兼容全开', async () => {
  const { tools, guards, workspaceRoot, dispose } = await makeHarness()
  const otherWorkspace = join(ROOT, '.tmp-test', `other-project-${Date.now()}`)
  try {
    assert.ok(tools.size >= 24)

    for (const [name, when] of guards.entries()) {
      assert.equal(typeof when, 'function', `${name} 必须注册 when 守卫`)
      // 1) 无 cwd（或空对象）：保持向后兼容，全部返回 true
      assert.equal(await when(undefined), true, `无 toolCtx 时 ${name} 必须可用`)
      assert.equal(await when({}), true, `无 cwd 时 ${name} 必须可用`)
      // 2) 面试工作区及子目录：全部返回 true
      assert.equal(await when({ cwd: workspaceRoot }), true, `面试工作区根下 ${name} 必须可用`)
      assert.equal(await when({ cwd: join(workspaceRoot, 'workspaces', 'iv-1') }), true)
      // 3) 非面试工作区：仅暴露轻量入口工具
      const inOther = await when({ cwd: otherWorkspace })
      if (name === 'interview_prepare' || name === 'interview_list_sessions') {
        assert.equal(inOther, true, `非面试工作区仍应保留轻量入口工具 ${name}`)
      } else {
        assert.equal(inOther, false, `非面试工作区应隐藏重度工具 ${name}`)
      }
    }
  } finally {
    dispose()
    await rm(workspaceRoot, { recursive: true, force: true })
  }
})
