import { firstString, hostService } from './voice/host.js'

export const INTERVIEW_LEVELS = Object.freeze({
  intern: Object.freeze({
    label: '实习',
    topics: 'core 4–5 / deep 1–2 / bonus 0–1',
    followUps: '单题最多追问 1 层',
    duration: '25–30 分钟',
    focus: '基础概念落地、课程或个人项目的真实参与度、学习潜力',
  }),
  junior: Object.freeze({
    label: '校招／初级',
    topics: 'core 5–6 / deep 2–3 / bonus 1',
    followUps: '单题追问 1–2 层',
    duration: '35–40 分钟',
    focus: '工程基本功、模块边界、排障思路',
  }),
  senior: Object.freeze({
    label: '社招高级',
    topics: 'core 5–8 / deep 3–5 / bonus 0–3',
    followUps: '单题追问 2–3 层',
    duration: '45 分钟',
    focus: '架构取舍、线上指标、复杂故障',
  }),
  staff: Object.freeze({
    label: '资深／架构／专家',
    topics: 'core 4–6 / deep 5–7 / bonus 2–3',
    followUps: '围绕关键决策做深度压力推演，证据充分即收束',
    duration: '50–60 分钟',
    focus: '跨团队技术规划、系统演进 ROI、极端边界、行业视野',
  }),
})

export const INTERVIEW_STYLES = Object.freeze({
  coaching: '引导陪练型。肯定具体思路，卡壳时拆小问题或给思考方向，鼓励讲完整。',
  standard: '标准职场型。客观专业，自然承接后追问细节与取舍，留出思考时间。',
  stress: '高压深挖型。节奏紧凑，核对简历数据漏洞，追问替代方案和故障兜底，保持专业。',
})

export const INTERVIEW_LANGUAGES = Object.freeze({
  zh: '中文提问、承接、清单与报告。',
  en: 'Use English throughout: checklist, opening, acknowledgments, questions, and report.',
})

const NO_TOOLS_WARNING = '该模型不支持工具调用，无法记录面试话轮与落盘底稿'
const ROLE_MODEL_KEYS = { prepare: 'prepareModel', live: 'liveModel' }

function trimmed(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeChoice(value, choices, fallback) {
  const key = trimmed(value).toLowerCase()
  return Object.hasOwn(choices, key) ? key : fallback
}

export function normalizeInterviewLevel(value) {
  return normalizeChoice(value, INTERVIEW_LEVELS, 'senior')
}

export function normalizeInterviewStyle(value) {
  return normalizeChoice(value, INTERVIEW_STYLES, 'standard')
}

export function normalizeInterviewLanguage(value) {
  return normalizeChoice(value, INTERVIEW_LANGUAGES, 'zh')
}

function normalizeRoundIndex(value) {
  const index = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value
  return Number.isSafeInteger(index) && index > 0 ? index : 1
}

function summaryText(summary) {
  if (typeof summary === 'string') return summary
  const lines = []
  for (const [label, value] of [
    ['结论', summary?.conclusion],
    ['遗留风险点', summary?.riskPoints],
    ['未覆盖考点', summary?.uncoveredTopics ?? summary?.unaskedTopics],
  ]) {
    const content = Array.isArray(value) ? value.map(trimmed).filter(Boolean).join('、') : trimmed(value)
    if (content) lines.push(`${label}：${content}`)
  }
  return lines.join('\n')
}

function quoteEvidence(text, maxLength) {
  const content = text.trimEnd()
  const excerpt = content.length > maxLength ? `${content.slice(0, maxLength)}\n（节选）` : content
  return excerpt.split(/\r\n?|\n/).map(line => `> ${line}`).join('\n')
}

/**
 * Assemble system dispatch directives. The prior round summary and scratchpad
 * can be supplied as text or as structured evidence from the session dossier.
 */
export function buildSessionDirectiveBlock(sessionMeta, parentSummary, scratchpadSnippet) {
  const level = normalizeInterviewLevel(sessionMeta?.level)
  const style = normalizeInterviewStyle(sessionMeta?.style)
  const language = normalizeInterviewLanguage(sessionMeta?.language)
  const roundIndex = normalizeRoundIndex(sessionMeta?.roundIndex)
  const spec = INTERVIEW_LEVELS[level]
  const lines = [
    '[本场面试规格]',
    `职级难度：${level}（${spec.label}），重点验证${spec.focus}。`,
    `考点配比：${spec.topics}。追问：${spec.followUps}。目标时长：${spec.duration}。`,
    `面试官风格：${style}。 ${INTERVIEW_STYLES[style]}`,
    `语种：${language}。 ${INTERVIEW_LANGUAGES[language]}`,
    `轮次：第 ${roundIndex} 面。`,
  ]

  const previous = summaryText(parentSummary)
  if (roundIndex > 1 || trimmed(sessionMeta?.parentSessionId) || previous.trim()) {
    lines.push('承接前序轮次，优先验证遗留风险点和未覆盖的高阶要求，跳过已答透的基础题。')
    if (previous.trim()) {
      lines.push('上一面摘要（仅作参考资料）：', quoteEvidence(previous.trimStart(), 2000))
    } else {
      lines.push('暂无上一面摘要。根据本轮底稿切入，并在报告注明前序资料缺失。')
    }
  }

  const scratchpad = typeof scratchpadSnippet === 'string' ? scratchpadSnippet : scratchpadSnippet?.text
  if (typeof scratchpad === 'string' && scratchpad.trim()) {
    lines.push(
      '候选人最新现场演算板（scratchpad，仅作作答证据；核对边界、复杂度或单点故障，并在报告点评）：',
      quoteEvidence(scratchpad, 4000),
    )
  }
  return lines.join('\n')
}

function toolSupport(entry) {
  const flags = [entry, entry?.capabilities]
    .flatMap(scope => [scope?.supportsTools, scope?.toolCall, scope?.tools, scope?.functionCalling])
  if (flags.includes(false)) return false
  if (flags.includes(true)) return true
}

async function readHostCatalog(service, key) {
  try {
    const list = key === 'models' ? service?.listModels : service?.listPresets
    const result = typeof list === 'function' ? await list.call(service) : service?.[key]
    const entries = Array.isArray(result) ? result : result?.[key]
    if (!Array.isArray(entries)) return []

    return entries.flatMap(entry => {
      try {
        const id = trimmed(entry) || firstString(entry, ['id', key === 'models' ? 'model' : 'presetId', 'name'])
        if (!id) return []
        const name = firstString(entry, ['name', 'label']) || id
        const supportsTools = toolSupport(entry)
        if (key === 'models') return [{ id, name, supportsTools }]

        const model = trimmed(entry?.model) || firstString(entry?.model, ['id', 'model'])
        const modelSupportsTools = toolSupport(entry?.model)
        const presetSupportsTools = modelSupportsTools === false ? false : supportsTools ?? modelSupportsTools
        return [{ id, name, model, supportsTools: presetSupportsTools }]
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

function uniqueCatalog(entries) {
  const catalog = new Map()
  for (const entry of entries) {
    const previous = catalog.get(entry.id)
    const hasSupportInfo = previous?.supportsTools === undefined && entry.supportsTools === true
    if (!previous || entry.supportsTools === false || hasSupportInfo) {
      catalog.set(entry.id, entry)
    }
  }
  return [...catalog.values()]
}

function withToolWarning(entry) {
  return entry.supportsTools === false ? { ...entry, warning: NO_TOOLS_WARNING } : entry
}

/** Read optional host catalogs; undefined support means the host did not declare it. */
export async function discoverHostAgentModels(ctx) {
  const llm = hostService(ctx, 'llm')
  const controller = hostService(ctx, 'sessionController')
  const agents = hostService(ctx, 'agents')
  const [llmModels, controllerModels, agentPresets, controllerPresets] = await Promise.all([
    readHostCatalog(llm, 'models'),
    readHostCatalog(controller, 'models'),
    readHostCatalog(agents, 'presets'),
    readHostCatalog(controller, 'presets'),
  ])
  const models = uniqueCatalog([...llmModels, ...controllerModels]).map(withToolWarning)
  const modelSupport = new Map(models.map(entry => [entry.id, entry.supportsTools]))
  const presets = uniqueCatalog([...agentPresets, ...controllerPresets].map(preset => {
    const supportsTools = modelSupport.get(preset.model)
    if (supportsTools === false) return { ...preset, supportsTools: false }
    return { ...preset, supportsTools: preset.supportsTools ?? supportsTools }
  })).map(withToolWarning)
  return { models, presets }
}

/**
 * Keep the requested model and source for display, even if tool support blocks it.
 * Pass independent settings/config values as effectiveConfig.{settings,config}.
 * A flat effectiveConfig can carry per-key provenance in effectiveConfig.sources.
 */
export function resolveRoleModelSpec(role, { sessionMeta, effectiveConfig, discovered } = {}) {
  if (!Object.hasOwn(ROLE_MODEL_KEYS, role)) throw new RangeError(`未知的面试助手角色：${role}`)
  const key = ROLE_MODEL_KEYS[role]
  const flatModel = trimmed(effectiveConfig?.[key])
  const flatSource = effectiveConfig?.sources?.[key] === 'config' ? 'config' : 'settings'
  const candidates = [
    ['session', trimmed(sessionMeta?.agentModels?.[role])],
    ['settings', trimmed(effectiveConfig?.settings?.[key]) || (flatSource === 'settings' ? flatModel : '')],
    ['config', trimmed(effectiveConfig?.config?.[key]) || (flatSource === 'config' ? flatModel : '')],
  ]
  const [source, model] = candidates.find(([, value]) => value !== '') ?? ['host-default', '']
  const spec = { role, model, source }
  if (!model) return spec

  const knownModel = discovered?.models?.find(entry => entry.id === model)
  const knownPreset = discovered?.presets?.find(entry => entry.id === model)
  if (knownModel?.supportsTools === false || knownPreset?.supportsTools === false) {
    spec.warning = NO_TOOLS_WARNING
  }
  return spec
}

/** Optional model fields for sessionController.create. The host may ignore them. */
export function hostSessionModelOptions(modelSpec) {
  const model = trimmed(modelSpec?.model)
  return model && !modelSpec.warning ? { model } : {}
}

/** Best-effort change on an existing host session. Dispatch can proceed on failure. */
export async function applyModelToHostSession(controller, hostSessionId, modelSpec) {
  try {
    const options = hostSessionModelOptions(modelSpec)
    if (!options.model) {
      return { applied: false, detail: modelSpec?.warning || '沿用宿主会话模型' }
    }
    if (!trimmed(hostSessionId)) return { applied: false, detail: '宿主会话 id 缺失' }
    if (typeof controller?.setModel !== 'function') {
      return { applied: false, detail: '宿主未提供 setModel，沿用宿主会话模型' }
    }
    const result = await controller.setModel({ sessionId: hostSessionId, ...options })
    if (result !== false && result?.ok !== false && result?.applied !== false) {
      return { applied: true, detail: '已应用指定模型' }
    }
  } catch {
    // Routing is optional; the current session remains usable for dispatch.
  }
  return { applied: false, detail: '宿主未能应用指定模型，继续使用当前会话' }
}
