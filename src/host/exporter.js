/**
 * Disk-independent interview comparisons and offline dossiers.
 * Fluency fields mirror summarizeFluency; no scores are inferred here.
 */
const FLUENCY_FIELDS = [
  ['turns', '采样回答数'],
  ['speechMs', '发声时长（毫秒）'],
  ['silenceMs', '静音时长（毫秒）'],
  ['speechRate', '语速（发音单位/秒）'],
  ['pauseCount', '长停顿次数'],
  ['longestPauseMs', '最长停顿（毫秒）'],
  ['fillerCount', '填充词次数'],
  ['repeats', '重复次数'],
  ['corrections', '自我修正次数'],
]

export function redactDossierText(text, context = {}) {
  const terms = new Map()
  const add = (value, replacement) => {
    const term = String(value ?? '').trim().toLowerCase()
    if (term.length >= 2 && !terms.has(term)) terms.set(term, replacement)
  }
  const company = String(context.company ?? '').trim()
  if (!/^新建公司\s+\d{4}-\d{2}-\d{2}$/.test(company)) add(company, '[目标公司]')
  add(context.candidateName, '[候选人]')
  for (const term of context.extraTerms ?? []) add(term, '[已脱敏]')

  const patterns = [
    '(?<email>[\\w.!#$%&’*+/=?^\\x60{|}~-]+@[a-z0-9-]+(?:\\.[a-z0-9-]+)+)',
    '(?<phone>(?<![a-z0-9_])(?:(?:\\+86|86)[ -]?)?1[3-9]\\d{9}(?![a-z0-9_]))',
    '(?<identity>(?<![a-z0-9_])\\d{17}[\\dx](?![a-z0-9_]))',
  ]
  if (terms.size > 0) {
    const alternatives = [...terms.keys()].sort((a, b) => b.length - a.length)
      .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    patterns.push(`(?<term>${alternatives.join('|')})`)
  }
  let redactedCount = 0
  const output = String(text ?? '').replace(new RegExp(patterns.join('|'), 'gi'), (match, ...args) => {
    const groups = args.at(-1)
    redactedCount += 1
    if (groups.email !== undefined) return '[邮箱已脱敏]'
    if (groups.phone !== undefined) return '[手机号已脱敏]'
    if (groups.identity !== undefined) return '[证件号已脱敏]'
    return terms.get(match.toLowerCase()) ?? '[已脱敏]'
  })
  return { text: output, redactedCount }
}

function nonnegative(value) {
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

function observedFluency(value) {
  return Object.fromEntries(FLUENCY_FIELDS
    .filter(([field]) => Number.isFinite(value?.[field]))
    .map(([field]) => [field, nonnegative(value[field])]))
}

function rows(items) {
  return Array.isArray(items) ? items : []
}

function sessionTime(session) {
  return session.startedAt || session.createdAt || 0
}

export function compareProfileSessions(profile = {}, sessionsData = []) {
  const sorted = rows(sessionsData).filter(row => row?.session?.id)
    .sort((a, b) => sessionTime(a.session) - sessionTime(b.session)
      || String(a.session.id).localeCompare(String(b.session.id)))
  const topicsByName = new Map()
  const ensureTopic = item => {
    const topic = String(item?.topic ?? '').trim()
    if (!topic) return undefined
    const level = ['core', 'deep', 'bonus'].includes(item.level) ? item.level : 'core'
    if (!topicsByName.has(topic)) {
      topicsByName.set(topic, { topic, level, hitCount: 0, totalAppearances: 0, latestProbed: false })
    }
    return topicsByName.get(topic)
  }
  for (const item of rows(profile.checklist)) ensureTopic(item)
  const sessions = sorted.map(({ session, stats = {}, fluency, checklist, hasReport, report }, index) => {
    const items = rows(checklist?.items)
    const topicsInSession = new Map()
    for (const item of items) {
      const topic = ensureTopic(item)
      if (topic) topicsInSession.set(topic, topicsInSession.get(topic) === true || item.probed === true)
    }
    for (const [topic, probed] of topicsInSession) {
      topic.totalAppearances += 1
      if (probed) topic.hitCount += 1
      if (index === sorted.length - 1) topic.latestProbed = probed
    }
    const checklistTotal = nonnegative(stats.checklistTotal ?? items.length)
    const checklistProbed = nonnegative(stats.checklistProbed ?? items.filter(item => item?.probed === true).length)
    return {
      id: session.id,
      title: session.title ?? '',
      status: session.status ?? 'draft',
      roundIndex: Math.max(1, nonnegative(session.roundIndex)),
      level: session.level ?? 'senior',
      style: session.style ?? 'standard',
      language: session.language ?? 'zh',
      at: sessionTime(session),
      durationMs: nonnegative(stats.durationMs),
      asked: nonnegative(stats.asked),
      answered: nonnegative(stats.answered),
      checklistTotal,
      checklistProbed,
      coverageRate: checklistTotal === 0 ? 0 : Math.min(1, checklistProbed / checklistTotal),
      fluency: observedFluency(fluency),
      hasReport: hasReport ?? Boolean(report?.trim()),
    }
  })
  const topics = [...topicsByName.values()]
  return {
    profileId: profile.id ?? '',
    title: profile.title ?? '',
    sessionCount: sessions.length,
    sessions,
    topics,
    uncoveredCoreTopics: topics.filter(topic => topic.level === 'core' && topic.hitCount === 0).map(topic => topic.topic),
  }
}

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => HTML_ENTITIES[char])
}

function inlineHtml(value) {
  return escapeHtml(value).replace(/`([^`\n]+)`|\*\*([^*\n]+)\*\*/g, (_, code, bold) =>
    code !== undefined ? `<code>${code}</code>` : `<strong>${bold}</strong>`)
}

function cells(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
}

function markdownToHtml(text) {
  const lines = text.split(/\r?\n/)
  const blocks = []
  const listPattern = /^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/
  const fencePattern = /^\s*(`{3,}|~{3,})(.*)$/
  let paragraph = []
  const flushParagraph = () => {
    if (paragraph.length > 0) blocks.push(`<p>${inlineHtml(paragraph.join('\n'))}</p>`)
    paragraph = []
  }

  for (let index = 0; index < lines.length;) {
    const line = lines[index++]
    const fence = fencePattern.exec(line)
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    const listItem = listPattern.exec(line)
    const divider = lines[index] ?? ''
    if (line.trim() === '') {
      flushParagraph()
    } else if (fence) {
      flushParagraph()
      const marker = fence[1]
      const code = []
      while (index < lines.length) {
        const next = lines[index++]
        const end = fencePattern.exec(next)
        if (end?.[1][0] === marker[0] && end[1].length >= marker.length && end[2].trim() === '') break
        code.push(next)
      }
      blocks.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
    } else if (heading) {
      flushParagraph()
      const level = Math.min(6, heading[1].length + 2)
      blocks.push(`<h${level}>${inlineHtml(heading[2])}</h${level}>`)
    } else if (listItem) {
      flushParagraph()
      const tag = listItem[1] === undefined ? 'ul' : 'ol'
      const items = [listItem[2]]
      for (let next; (next = listPattern.exec(lines[index] ?? '')) && (next[1] === undefined) === (tag === 'ul'); index += 1) {
        items.push(next[2])
      }
      const start = tag === 'ol' ? ` start="${escapeHtml(listItem[1])}"` : ''
      blocks.push(`<${tag}${start}>${items.map(item => `<li>${inlineHtml(item)}</li>`).join('')}</${tag}>`)
    } else if (line.includes('|') && cells(divider).length === cells(line).length && cells(divider).every(cell => /^:?-{3,}:?$/.test(cell))) {
      flushParagraph()
      index += 1
      const row = (line, tag) => `<tr>${cells(line).map(cell => `<${tag}>${inlineHtml(cell)}</${tag}>`).join('')}</tr>`
      const header = row(line, 'th')
      const body = []
      while (index < lines.length && lines[index].includes('|')) body.push(row(lines[index++], 'td'))
      blocks.push(`<table><thead>${header}</thead><tbody>${body.join('')}</tbody></table>`)
    } else {
      paragraph.push(line)
    }
  }
  flushParagraph()
  return blocks.join('\n')
}

function resumeName(resume) {
  const firstLine = String(resume ?? '').split(/\r?\n/).find(line => line.trim() !== '') ?? ''
  const plain = firstLine.trim().replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '')
  // The first field also covers headers such as “陈屿 / 男 / 2.5 年后端”.
  const field = plain.split(/[\/|｜,，;；]/, 1)[0].trim()
  return /^(?:候选人姓名|候选人|姓名|name)\s*[:：]\s*([\p{L}·.'’-]+(?:[ \t]+[\p{L}·.'’-]+){0,3})$/iu.exec(field)?.[1]
    ?? (/^[\p{Script=Han}·]{2,4}$/u.test(field) && !/简历|候选人|经历|信息/.test(field) ? field : '')
}

function dossierClock(ms) {
  const seconds = Math.floor(nonnegative(ms) / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function isoTime(ms) {
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

function fencedMarkdown(text, language = '') {
  const longest = (text.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 2)
  const fence = '`'.repeat(longest + 1)
  return `${fence}${language.replace(/[^a-z0-9_+-]/gi, '')}\n${text}\n${fence}`
}

function safeMarkdown(text) {
  return String(text).replace(/[\\`*_{}\[\]<>|#]/g, '\\$&')
}

function renderDossierMarkdown(title, sections) {
  const headings = sections.map(({ label, lines, code, report }) => {
    const list = lines?.map(row => {
      const lead = row.length === 2 ? `**${safeMarkdown(row[0]).replace(/\s*\n\s*/g, ' ')}** ` : ''
      return `- ${lead}${safeMarkdown(row.at(-1)).replace(/\r?\n/g, '\n  ')}`
    }).join('\n')
    return [`## ${label}`, list, code && fencedMarkdown(code.text, code.language), report]
      .filter(Boolean).join('\n\n')
  })
  return [`# ${safeMarkdown(title).replace(/\r?\n/g, ' ')}`, ...headings].join('\n\n') + '\n'
}

function renderDossierHtml(title, sections) {
  const body = sections.map(({ label, lines, code, report }) => {
    const list = lines?.map(row => row.length === 2
      ? `<li><strong>${escapeHtml(row[0])}</strong> ${escapeHtml(row[1])}</li>`
      : `<li>${escapeHtml(row[0])}</li>`).join('\n')
    return `<section><h2>${label}</h2>
${list ? `<ul>${list}</ul>` : ''}
${code ? `<p>${escapeHtml(code.language)}</p><pre><code>${escapeHtml(code.text)}</code></pre>` : ''}
${report ? markdownToHtml(report) : ''}
</section>`
  }).join('\n')
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>
  :root { color: #292621; background: #242323; font: 15px/1.75 system-ui, sans-serif }
  main { max-width: 52rem; margin: 2rem auto; padding: clamp(1rem, 5vw, 3rem); background: #fcf8ef; box-shadow: 0 12px 40px #151414 }
  h1, h2, h3, h4 { font-family: Georgia, 'Noto Serif SC', 'Songti SC', serif; line-height: 1.35 }
  h1 { margin-top: 0 }
  h2 { border-bottom: 1px solid #cbc1b0; padding-bottom: .35rem }
  section { margin-top: 2rem; overflow-wrap: anywhere }
  li { margin-bottom: .35rem; white-space: pre-wrap }
  pre { white-space: pre-wrap; background: #ece5d9; padding: .75rem; tab-size: 2 }
  table { width: 100%; border-collapse: collapse }
  th, td { text-align: left; padding: .35rem .65rem; border-bottom: 1px solid #cbc1b0 }
  @media print {
    @page { margin: 16mm }
    :root, main, pre { background: #fff; color: #000 }
    main { max-width: none; margin: 0; padding: 0; box-shadow: none }
    h1, h2, h3, h4 { break-after: avoid }
    thead { display: table-header-group }
  }
</style></head><body><main>
<h1>${escapeHtml(title)}</h1>
${body}
</main></body></html>
`
}

export function exportSessionDossier(bundle = {}, options = {}) {
  const { session = {}, documents, checklist, scratchpad, transcript, fluency, stats = {}, report } = bundle
  const format = options.format === 'md' ? 'md' : 'html'
  const redact = options.redact !== false
  const company = String(session.company ?? '').trim()
  const titlePrefix = String(session.title ?? '').split(/\s+[·|｜]\s+/, 1)[0].trim()
  const companyAlias = titlePrefix.length >= 2 && titlePrefix.length < company.length
    && company.toLowerCase().startsWith(titlePrefix.toLowerCase()) ? [titlePrefix] : []
  const context = {
    company,
    extraTerms: companyAlias,
    candidateName: options.candidateName?.trim() || resumeName(documents?.resume),
  }
  let redactedCount = 0
  const clean = value => {
    const text = String(value ?? '')
    if (!redact) return text
    const result = redactDossierText(text, context)
    redactedCount += result.redactedCount
    return result.text
  }
  const round = Math.max(1, Math.trunc(nonnegative(session.roundIndex)))
  const title = clean(session.title || '面试复盘')
  const sections = [{
    label: '场次信息',
    lines: [
      ['轮次', `第 ${round} 面`],
      ['公司', clean(session.company)],
      ['岗位', clean(session.position)],
      ['难度 / 风格 / 语种', clean(`${session.level || 'senior'} / ${session.style || 'standard'} / ${session.language || 'zh'}`)],
      ['有效时长', dossierClock(stats.durationMs)],
      ['问答轮数', `${nonnegative(stats.asked)} 问 · ${nonnegative(stats.answered)} 答`],
      ['导出时间', isoTime(options.exportedAt ?? Date.now())],
    ],
  }, {
    label: '考点清单',
    lines: rows(checklist?.items).map(item => [
      clean(item.topic),
      clean([item.probed === true ? '已问' : '未问', item.level, item.why, item.note, ...rows(item.tags)].filter(Boolean).join(' · ')),
    ]),
  }, {
    label: '盘中调整',
    lines: rows(checklist?.adjustments).map(item => [
      clean([item.at ? isoTime(item.at) : '', item.op, item.topic ?? item.id, item.reason].filter(Boolean).join(' · ')),
    ]),
  }]
  if (scratchpad?.text?.trim()) sections.push({
    label: '现场演算板', code: { text: clean(scratchpad.text), language: clean(scratchpad.language) },
  })
  if (report?.trim()) sections.push({ label: '报告', report: clean(report) })

  const observed = observedFluency(fluency)
  sections.push({
    label: '语流观察',
    lines: [
      ['仅供复盘观察，非评分。'],
      ...FLUENCY_FIELDS.filter(([field]) => field in observed)
        .map(([field, label]) => [label, observed[field]]),
    ],
  }, {
    label: '逐轮转录',
    lines: rows(transcript).map(row => {
      const role = ({ interviewer: '面试官', candidate: '候选人', system: '系统' })[row.role] ?? row.role
      const offset = row.offsetMs ?? (session.startedAt > 0 ? row.ts - session.startedAt : 0)
      return [`${row.seq ? `#${row.seq} ` : ''}${dossierClock(offset)} · ${clean(role)}`, clean(row.text)]
    }),
  })
  const subject = redact ? redactDossierText(session.id, context).text
    : ((!/^新建公司\s+\d{4}-\d{2}-\d{2}$/.test(company) && company) || session.id)
  const stem = String(subject ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 72) || 'session'
  return {
    filename: `interview-${stem}-round${round}${redact ? '-redacted' : ''}.${format}`,
    mimeType: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8',
    format,
    content: format === 'md' ? renderDossierMarkdown(title, sections) : renderDossierHtml(title, sections),
    redactedCount,
  }
}
