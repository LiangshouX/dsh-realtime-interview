/**
 * Turning a web page into the part a human would read.
 *
 * A JD page is 90% chrome: nav bars, footer, "推荐职位", cookie banners,
 * tracking scripts. What the interviewer needs is the job title and the few
 * paragraphs that describe the role.
 *
 * This is deliberately a **heuristic reader**, not a DOM parser: the plugin
 * must work without a runtime dependency, and a JD page is a moving target.
 * When the result is thin, the caller must say so instead of pretending.
 */

/** Elements whose content is never part of a job description. */
const DROP_TAGS = ['script', 'style', 'noscript', 'iframe', 'svg', 'canvas', 'form', 'button']

/** Elements that usually wrap the real content on job boards. */
const CONTENT_HINTS = [
  'job-detail', 'job_detail', 'jobDesc', 'job-desc', 'jobDescription', 'position-detail',
  'job-intro', 'post-description', 'job-content', 'detail-content', 'description',
  'content__detail', 'article', 'main',
]

/** Chinese section headings we try to split on. */
const SECTION_PATTERNS = [
  { key: 'responsibilities', labels: ['岗位职责', '工作职责', '职位描述', '工作内容', '主要职责', '你将要做的', '我们希望你'] },
  { key: 'requirements', labels: ['任职要求', '岗位要求', '任职资格', '我们期望', '技能要求', '你具备', '职位要求'] },
  { key: 'bonus', labels: ['加分项', '优先条件', 'bonus', '优先', '加分'] },
]
const SECTION_KEYS = new Map(SECTION_PATTERNS.flatMap(({ key, labels }) => labels.map(label => [label, key])))
const CONTENT_HINT = new RegExp(CONTENT_HINTS.join('|'), 'i')
const HTML_TAG = /<(\/?)([a-z][a-z0-9-]*)(?=[\s/>])((?:[^'"<>]|"[^"]*"|'[^']*')*)>/gi
const ATTRIBUTES = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
const HEADING_BRACKETS = { '【': '】', '[': ']', '（': '）', '(': ')' }

/** Collapse whitespace and drop empty lines. */
function tidy(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t ]+/g, ' ')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '')
    .join('\n')
}

/**
 * Extract the readable text and the title from an HTML document.
 *
 * @param {string} html
 * @returns {{title: string, text: string}}
 */
export function extractTextFromHtml(html) {
  let document = html.replace(/<!--[\s\S]*?(?:-->|$)/g, '')

  for (const tag of DROP_TAGS) {
    document = document.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, 'gi'), ' ')
    document = document.replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi'), ' ')
  }

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(document)
  const title = titleMatch ? decodeEntities(titleMatch[1]).trim() : ''

  const source = findContent(document)
  const text = tidy(decodeEntities(stripTags(source)))
  return { title, text }
}

/** Match each candidate to the closing tag at its own nesting depth. */
function findContent(document) {
  const open = new Map()
  let best
  let textLength = 0
  let previousEnd = 0
  for (const match of document.matchAll(HTML_TAG)) {
    const tag = match[2].toLowerCase()
    const end = match.index + match[0].length
    textLength += match.index - previousEnd
    previousEnd = end
    if (match[1]) {
      const candidate = open.get(tag)?.pop()
      if (!candidate) continue
      const length = textLength - candidate.textLength
      if (!best || length > best.length) best = { start: candidate.start, end: match.index, length }
    } else if (!match[3].endsWith('/')) {
      const stack = open.get(tag) ?? []
      const hinted = [...match[3].matchAll(ATTRIBUTES)].some(([, name, double, single, bare]) =>
        /^(?:id|class)$/i.test(name) && CONTENT_HINT.test(double ?? single ?? bare ?? ''))
      stack.push(hinted ? { start: end, textLength } : null)
      open.set(tag, stack)
    }
  }
  return best ? document.slice(best.start, best.end) : document
}

/**
 * Remove tags, keeping block boundaries as newlines.
 *
 * @param {string} html
 */
function stripTags(html) {
  return html
    .replace(/<!doctype\b[^>]*>/gi, '')
    .replace(HTML_TAG, (_, closing, name) => {
      const tag = name.toLowerCase()
      if (tag === 'br' || tag === 'hr') return '\n'
      if (closing && /^(?:p|div|li|tr|h[1-6]|section)$/.test(tag)) return '\n'
      return !closing && tag === 'li' ? '\n- ' : ''
    })
}

/**
 * Decode the HTML entities that actually show up in job posts.
 *
 * @param {string} text
 */
export function decodeEntities(text) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
    hellip: '…', mdash: '—', ndash: '–', middot: '·',
  }
  return text
    .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (whole, hex, dec) => {
      const point = hex === undefined ? Number(dec) : parseInt(hex, 16)
      return point <= 0x10ffff && (point < 0xd800 || point > 0xdfff) ? String.fromCodePoint(point) : whole
    })
    .replace(/&([a-z]+);/gi, (whole, name) => named[name.toLowerCase()] ?? whole)
}

/**
 * Split a JD into its familiar sections.
 *
 * The split is best-effort: some posts have no headings at all, and then the
 * whole text stays under `overview` rather than being invented into sections.
 *
 * @param {string} text
 * @returns {{overview: string, responsibilities: string, requirements: string, bonus: string}}
 */
export function splitJobDescription(text) {
  const result = { overview: '', responsibilities: '', requirements: '', bonus: '' }
  let key = 'overview'
  for (const line of tidy(text).split('\n')) {
    const start = line.replace(/^-\s+/, '')
    const bracket = HEADING_BRACKETS[start[0]]
    const end = bracket ? start.indexOf(bracket, 1) : start.search(/[:：]/)
    const label = end === -1 ? start : start.slice(bracket ? 1 : 0, end).trim()
    const section = SECTION_KEYS.get(label.toLowerCase())
    let body = line
    if (section) {
      key = section
      body = end === -1 ? '' : start.slice(end + 1).replace(/^\s*[:：]?\s*/, '')
    }
    if (body) result[key] += (result[key] ? '\n' : '') + body
  }
  return result
}
