import test from 'node:test'
import assert from 'node:assert/strict'
import { compareProfileSessions, exportSessionDossier, redactDossierText } from '../src/host/exporter.js'

test('redaction recognizes contacts and literal terms without changing timestamps or IDs', () => {
  const input = '蓝鲸(A+B) 王小明 wang@example.test +8613800138000 86-13912345678 13612345678 11010519491231002X 1731800000000 iv-20261228120000-a1b2 秘密'
  assert.deepEqual(redactDossierText(input, {
    company: '蓝鲸(A+B)', candidateName: '王小明', extraTerms: ['秘密', '小'],
  }), {
    text: '[目标公司] [候选人] [邮箱已脱敏] [手机号已脱敏] [手机号已脱敏] [手机号已脱敏] [证件号已脱敏] 1731800000000 iv-20261228120000-a1b2 [已脱敏]',
    redactedCount: 8,
  })
  assert.equal(redactDossierText('新建公司 2026-12-28 X11010519491231002X2', {
    company: '新建公司 2026-12-28',
  }).redactedCount, 0)
})

test('profile comparisons sort sessions, count unique appearances and keep untouched core topics', () => {
  const profile = { id: 'p1', title: 'Backend', checklist: [
    { topic: 'Queues', level: 'core' },
    { topic: 'Recovery', level: 'core' },
    { topic: 'Tracing', level: 'deep' },
  ] }
  const result = compareProfileSessions(profile, [
    { session: { id: 'iv-b', startedAt: 200, roundIndex: 2 }, checklist: { items: [
      { topic: 'Queues', probed: false }, { topic: 'Indexes', probed: true },
    ] } },
    { session: { id: 'iv-a', createdAt: 100 }, stats: { checklistTotal: 2, checklistProbed: 1 },
      fluency: { turns: 2, speechRate: 4.1, pauseCount: 3, longestPauseMs: 680, fillerCount: 1 },
      checklist: { items: [
        { topic: 'Queues', probed: true }, { topic: 'Queues', probed: false },
      ] }, report: 'done' },
  ])
  assert.equal(result.profileId, 'p1')
  assert.equal(result.sessionCount, 2)
  assert.deepEqual(result.sessions.map(row => row.id), ['iv-a', 'iv-b'])
  assert.equal(result.sessions[0].coverageRate, 0.5)
  assert.equal(result.sessions[0].hasReport, true)
  assert.equal(result.sessions[0].fluency.speechRate, 4.1)
  assert.equal(result.sessions[0].fluency.longestPauseMs, 680)
  assert.deepEqual(result.topics.find(topic => topic.topic === 'Queues'), {
    topic: 'Queues', level: 'core', hitCount: 1, totalAppearances: 2, latestProbed: false,
  })
  assert.equal(result.topics.find(topic => topic.topic === 'Indexes').latestProbed, true)
  assert.deepEqual(result.uncoveredCoreTopics, ['Recovery'])
  assert.deepEqual(compareProfileSessions(profile).sessions, [])
})

const bundle = {
  session: {
    id: 'iv-20261228120000-a1b2', title: '星海科技 · 王小明', company: '星海科技',
    roundIndex: 2, startedAt: 1000, position: '后端', language: 'en',
  },
  documents: { resume: '\n# 姓名：王小明\n其余简历内容' },
  checklist: { items: [{ topic: '容量评估', note: '已核对', probed: true }],
    adjustments: [{ op: 'update', reason: '补问容量' }] },
  scratchpad: { language: 'sql', text: "select '<img src=x onerror=alert(2)>'" },
  report: [
    '# 结论', '', '- 复盘', '2. 验证', '', '| 证据 | 值 |', '| --- | --- |', '| 丢包 | 2 |',
    '', '```js', '"<script>alert(1)</script>"', '```',
    '', '<img src=x onerror="alert(2)"> & <script>alert(1)</script>',
  ].join('\n'),
  fluency: { turns: 1, speechRate: 3, pauseCount: 1 },
  stats: { durationMs: 61_200, asked: 1, answered: 1 },
  transcript: [{ seq: 1, ts: 4000, role: 'candidate', text: '王小明 / 13800138000 / wang@example.test' }],
}

test('dossiers include all sections, infer a labelled name, and redact the download filename', () => {
  for (const format of ['html', 'md']) {
    const result = exportSessionDossier(bundle, { format, redact: true, exportedAt: 0 })
    for (const text of ['第 2 面', '01:01', '容量评估', '补问容量', '现场演算板', 'select ', '结论', '非评分', '00:03', '1970-01-01']) {
      assert.ok(result.content.includes(text), text)
    }
    for (const value of ['王小明', '星海科技', '13800138000', 'wang@example.test']) {
      assert.ok(!result.content.includes(value), value)
      assert.ok(!result.filename.includes(value), value)
    }
    assert.equal(result.redactedCount, 6)
    assert.equal(result.format, format)
    assert.match(result.filename, new RegExp('^interview-iv-.*-round2-redacted\\.' + format + '$'))
  }
  const plain = exportSessionDossier(bundle, { format: 'md', redact: false })
  assert.equal(plain.filename, 'interview-星海科技-round2.md')
  assert.match(plain.content, /13800138000/)
  assert.equal(plain.redactedCount, 0)
})

test('HTML dossier renders semantic Markdown and escapes all untrusted text', () => {
  const result = exportSessionDossier(bundle, { format: 'html' })
  assert.match(result.content, /<h3>结论<\/h3>/)
  assert.match(result.content, /<ol start="2"><li>验证<\/li><\/ol>/)
  assert.match(result.content, /<table><thead><tr><th>证据<\/th>/)
  assert.match(result.content, /<pre><code>&quot;&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;<\/code><\/pre>/)
  assert.match(result.content, /&lt;img src=x onerror=&quot;alert\(2\)&quot;&gt; &amp;/)
  assert.match(result.content, /@media print/)
  assert.doesNotMatch(result.content, /<(script|img|link)\b/i)
})

test('redacted dossiers cover a delimited resume name and the company prefix used in the title', () => {
  const result = exportSessionDossier({
    session: { id: 'iv-20261228120000-a1b2', title: '远星 · 高级后端', company: '远星科技' },
    documents: { resume: '陈屿 / 男 / 2.5 年后端' },
    report: '陈屿参加了远星的面试。',
  })
  assert.doesNotMatch(result.content + result.filename, /陈屿|远星/)
  assert.equal(result.redactedCount, 4)
})
