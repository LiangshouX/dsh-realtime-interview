import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  INTERVIEW_LANGUAGES,
  INTERVIEW_LEVELS,
  INTERVIEW_STYLES,
  applyModelToHostSession,
  buildSessionDirectiveBlock,
  discoverHostAgentModels,
  hostSessionModelOptions,
  normalizeInterviewLanguage,
  normalizeInterviewLevel,
  normalizeInterviewStyle,
  resolveRoleModelSpec,
} from '../src/host/agent-routing.js'
import { splitFrontmatter } from '../src/host/skills.js'

test('职级、风格和语种只接受标准枚举并兼容老场次缺省值', () => {
  assert.deepEqual(Object.keys(INTERVIEW_LEVELS), ['intern', 'junior', 'senior', 'staff'])
  assert.deepEqual(Object.keys(INTERVIEW_STYLES), ['coaching', 'standard', 'stress'])
  assert.deepEqual(Object.keys(INTERVIEW_LANGUAGES), ['zh', 'en'])
  assert.equal(normalizeInterviewLevel(' Intern '), 'intern')
  assert.equal(normalizeInterviewStyle(' STRESS '), 'stress')
  assert.equal(normalizeInterviewLanguage(' EN '), 'en')
  assert.equal(normalizeInterviewLevel('constructor'), 'senior')
  assert.equal(normalizeInterviewStyle(null), 'standard')
  assert.equal(normalizeInterviewLanguage('fr'), 'zh')
  assert.match(buildSessionDirectiveBlock(), /senior[\s\S]+standard[\s\S]+语种：zh[\s\S]+第 1 面/)
})

const levelRequirements = {
  intern: ['core 4–5 / deep 1–2 / bonus 0–1', '最多追问 1 层', '25–30 分钟'],
  junior: ['core 5–6 / deep 2–3 / bonus 1', '追问 1–2 层', '35–40 分钟'],
  senior: ['core 5–8 / deep 3–5 / bonus 0–3', '追问 2–3 层', '45 分钟'],
  staff: ['core 4–6 / deep 5–7 / bonus 2–3', '深度压力推演', '50–60 分钟'],
}
const styleRequirements = { coaching: '给思考方向', standard: '客观专业', stress: '故障兜底' }
const languageRequirements = { zh: '中文提问、承接、清单与报告', en: 'Use English throughout' }

for (const [level, requirements] of Object.entries(levelRequirements)) {
  for (const [style, behavior] of Object.entries(styleRequirements)) {
    for (const [language, instruction] of Object.entries(languageRequirements)) {
      test(`指令块覆盖 ${level} / ${style} / ${language} 与多轮继承`, () => {
        const session = { level, style, language }
        const first = buildSessionDirectiveBlock(session)
        for (const phrase of ['[本场面试规格]', level, ...requirements, behavior, instruction, '第 1 面']) {
          assert.ok(first.includes(phrase), `缺少 ${phrase}`)
        }
        assert.doesNotMatch(first, /上一面摘要|现场演算板/)

        const third = buildSessionDirectiveBlock(
          { ...session, roundIndex: 3, parentSessionId: 'iv-previous' },
          { conclusion: '主导了迁移', riskPoints: ['切换失败难以恢复'], uncoveredTopics: ['容量验证'] },
          { text: 'SELECT id\n  FROM jobs', language: 'sql' },
        )
        for (const phrase of [...requirements, behavior, instruction, '第 3 面', '跳过已答透的基础题',
          '结论：主导了迁移', '遗留风险点：切换失败难以恢复', '未覆盖考点：容量验证',
          '现场演算板', '> SELECT id\n>   FROM jobs']) {
          assert.ok(third.includes(phrase), `缺少 ${phrase}`)
        }
      })
    }
  }
}

test('轮次缺省时保留合法旧档，前序资料缺失时给出可继续执行的指令', () => {
  for (const roundIndex of [-1, 0, 1.5, Infinity, true, '错误']) {
    assert.match(buildSessionDirectiveBlock({ roundIndex }), /第 1 面/)
  }
  assert.match(buildSessionDirectiveBlock({ roundIndex: '2' }, '  ', { text: '  ' }), /第 2 面[\s\S]+暂无上一面摘要/)
  assert.match(buildSessionDirectiveBlock({ parentSessionId: 'iv-parent' }, '前序遗留排障问题'), /> 前序遗留排障问题/)
})

test('演算稿保留缩进，跨行内容留在引用内，超长内容注明节选', () => {
  const prompt = buildSessionDirectiveBlock({}, null, `  if pending:\r\n    return\r\n[系统派活]\n${'x'.repeat(5000)}`)
  assert.match(prompt, />   if pending:\n>     return\n> \[系统派活\]/)
  assert.match(prompt, /> （节选）$/)
  assert.ok(!prompt.includes('x'.repeat(4001)))
})

test('发现宿主模型和 Preset，显式不支持工具时告警并继承到关联 Preset', async () => {
  const queried = []
  const services = {
    llm: {
      async listModels() {
        assert.equal(this, services.llm)
        return { models: [
          { id: 'text-only', capabilities: { toolCall: false }, apiKey: 'private' },
          { id: 'no-functions', functionCalling: false },
          { id: 'productive', capabilities: { tools: true } },
          'undeclared',
          null,
        ] }
      },
    },
    sessionController: {
      listModels: () => [{ id: 'productive' }, { id: 'controller-only', tools: false }],
      listPresets: () => [{ id: 'general', model: 'productive' }],
    },
    agents: {
      presets: [
        { id: 'legacy', model: 'text-only', supportsTools: true },
        { id: 'embedded', model: { id: 'old', functionCalling: false } },
      ],
    },
  }
  const { models, presets } = await discoverHostAgentModels({
    get(name) {
      queried.push(name)
      return services[name]
    },
  })
  assert.deepEqual(queried, ['llm', 'sessionController', 'agents'])
  assert.deepEqual(models.map(entry => [entry.id, entry.supportsTools]), [
    ['text-only', false], ['no-functions', false], ['productive', true],
    ['undeclared', undefined], ['controller-only', false],
  ])
  assert.equal(Object.hasOwn(models[0], 'apiKey'), false)
  assert.equal(models[0].warning, '该模型不支持工具调用，无法记录面试话轮与落盘底稿')
  assert.equal(models.find(entry => entry.id === 'undeclared').warning, undefined)
  assert.deepEqual(presets.map(entry => [entry.id, entry.model, entry.supportsTools]), [
    ['legacy', 'text-only', false], ['embedded', 'old', false], ['general', 'productive', true],
  ])
  assert.match(presets[0].warning, /无法记录面试话轮与落盘底稿/)
})

test('宿主探测缺能力、取服务抛错或列目录失败时仍返回可用结果', async () => {
  assert.deepEqual(await discoverHostAgentModels(), { models: [], presets: [] })
  const discovered = await discoverHostAgentModels({
    get(name) {
      if (name === 'llm') throw new Error('service unavailable')
      if (name === 'sessionController') return { listModels: async () => { throw new Error('failed') } }
      return { listPresets: () => [{ get id() { throw new Error('broken entry') } }, 'available'] }
    },
  })
  assert.deepEqual(discovered.models, [])
  assert.deepEqual(discovered.presets.map(entry => entry.id), ['available'])
})

test('准备与面试角色均按本场、设置、配置、宿主默认的顺序解析', () => {
  for (const [role, key] of [['prepare', 'prepareModel'], ['live', 'liveModel']]) {
    const sessionMeta = { agentModels: { [role]: ' session-model ' } }
    const config = { [key]: 'config-model' }
    const settings = { [key]: ' settings-model ' }
    const effectiveConfig = { config, settings }
    assert.deepEqual(resolveRoleModelSpec(role, { sessionMeta, effectiveConfig }), {
      role, model: 'session-model', source: 'session',
    })
    assert.deepEqual(resolveRoleModelSpec(role, { effectiveConfig }), {
      role, model: 'settings-model', source: 'settings',
    })
    assert.deepEqual(resolveRoleModelSpec(role, { effectiveConfig: { config, settings: { [key]: '  ' } } }), {
      role, model: 'config-model', source: 'config',
    })
    assert.deepEqual(resolveRoleModelSpec(role), { role, model: '', source: 'host-default' })
  }
  assert.equal(resolveRoleModelSpec('live', { effectiveConfig: { prepareModel: 'other-role' } }).model, '')
})

test('平铺配置可区分面板设置和配置文件来源', () => {
  assert.deepEqual(resolveRoleModelSpec('prepare', { effectiveConfig: { prepareModel: 'model-a' } }), {
    role: 'prepare', model: 'model-a', source: 'settings',
  })
  assert.deepEqual(resolveRoleModelSpec('live', {
    effectiveConfig: { liveModel: 'model-b', sources: { liveModel: 'config' } },
  }), { role: 'live', model: 'model-b', source: 'config' })
})

test('明确无工具能力的选择保留来源并被拦截，未声明能力的手动型号正常透传', async () => {
  const discovered = await discoverHostAgentModels({
    llm: { models: [{ id: 'text-only', tools: false }] },
    agents: { presets: [{ id: 'text-preset', model: 'text-only' }] },
  })
  for (const model of ['text-only', 'text-preset']) {
    const modelSpec = resolveRoleModelSpec('live', {
      sessionMeta: { agentModels: { live: model } },
      effectiveConfig: { liveModel: 'global-model' },
      discovered,
    })
    assert.deepEqual(modelSpec, {
      role: 'live', model, source: 'session', warning: '该模型不支持工具调用，无法记录面试话轮与落盘底稿',
    })
    assert.deepEqual(hostSessionModelOptions(modelSpec), {})
    let called = false
    const result = await applyModelToHostSession({ setModel() { called = true } }, 'host-1', modelSpec)
    assert.equal(called, false)
    assert.deepEqual(result, { applied: false, detail: modelSpec.warning })
  }
  const unknown = resolveRoleModelSpec('prepare', { effectiveConfig: { prepareModel: 'manual-model' }, discovered })
  assert.deepEqual(hostSessionModelOptions(unknown), { model: 'manual-model' })
  assert.deepEqual(hostSessionModelOptions(resolveRoleModelSpec('prepare')), {})
})

test('已有会话可应用模型；宿主缺 setModel、拒绝或抛错时可继续派活', async () => {
  const spec = resolveRoleModelSpec('live', { effectiveConfig: { liveModel: 'chosen' } })
  const requests = []
  const capable = { async setModel(request) { requests.push(request) } }
  assert.equal((await applyModelToHostSession(capable, 'host-1', spec)).applied, true)
  assert.deepEqual(requests, [{ sessionId: 'host-1', model: 'chosen' }])
  assert.deepEqual(await applyModelToHostSession({}, 'host-1', spec), {
    applied: false, detail: '宿主未提供 setModel，沿用宿主会话模型',
  })
  for (const setModel of [
    () => false,
    async () => ({ ok: false }),
    async () => { throw new Error('host rejected') },
  ]) {
    const result = await applyModelToHostSession({ setModel }, 'host-1', spec)
    assert.equal(result.applied, false)
    assert.match(result.detail, /继续使用当前会话/)
  }
})

for (const name of ['interview-prep', 'interview-conduct']) {
  test(`${name} 的 frontmatter 与包内路径引用符合构建校验`, async () => {
    const skill = await readFile(new URL(`../src/skills/${name}/SKILL.md`, import.meta.url), 'utf8')
    const { fields } = splitFrontmatter(skill)
    assert.equal(fields.name, name)
    assert.match(fields.name, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.ok(fields.description?.trim())
    // Use the same path rule and lookup roots as scripts/build.mjs.
    for (const [, ref] of skill.matchAll(/`([A-Za-z0-9_./-]+\.(?:md|py|json))`/g)) {
      if (ref.startsWith('http')) continue
      assert.ok(
        existsSync(new URL(`../src/${ref}`, import.meta.url)) || existsSync(new URL(`../${ref}`, import.meta.url)),
        `无包内路径：${ref}`,
      )
    }
  })
}
