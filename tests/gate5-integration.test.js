import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runInNewContext } from 'node:vm'
import { InterviewService } from '../src/host/service.js'
import { registerApi } from '../src/host/api.js'
import { registerTools } from '../src/host/tools.js'

test('Gate 5 compares surviving profile sessions and exports the full dossier through HTTP and tools', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-gate5-'))
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = join(root, 'profile')
  const service = new InterviewService({ config: { workspaceRoot: join(root, 'workspace') } })
  let handler
  const tools = new Map()
  const ctx = {
    effect: apply => apply(),
    webServer: { register(spec) { handler = spec.handler; return () => {} } },
    tools: { register(definition) { tools.set(definition.name, definition); return () => tools.delete(definition.name) } },
  }
  registerApi(ctx, service)
  const disposeTools = registerTools(ctx, service)
  const server = createServer((req, res) => { void handler(req, res) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port + '/interviewer/api'
  const post = (path, body, headers) => fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  const data = async response => {
    assert.equal(response.status, 200)
    const value = await response.json()
    assert.equal(value.ok, true)
    return value.data
  }
  try {
    const profile = await service.saveProfile({ title: '远空后端', company: '远空公司' })
    const first = await service.createSession({
      company: '远空公司', position: '后端',
      resumeText: '# 姓名：李候选\n经历', jdText: '负责故障恢复',
      profileId: profile.id,
    })
    await service.saveChecklist(first.id, [
      { id: 'backup', topic: '备份恢复', probed: true },
      { id: 'retry', topic: '流量重放', level: 'core' },
    ])
    await service.syncProfile(first.id, profile.id)
    await service.saveScratchpad(first.id, { language: 'sql', text: 'select 42 as rehearsal' })
    await service.saveReport(first.id, '# 复盘\n\n李候选参加了远空公司的练习。')
    for (let index = 1; index <= 201; index += 1) {
      await service.appendTurn(first.id, { role: 'candidate', text: 'TURN-' + index + ' 李候选 li@example.test 13800138000' })
    }
    const second = await service.createSession({ parentSessionId: first.id })
    const removed = await service.createSession({ parentSessionId: second.id })
    await service.syncProfile(removed.id, profile.id)
    await service.deleteSession(removed.id)
    await service.createSession({ company: '其他公司' })

    const comparePath = '/profiles/' + profile.id + '/compare'
    const comparison = await data(await fetch(base + comparePath))
    assert.deepEqual(comparison.sessions.map(row => row.id), [first.id, second.id])
    assert.equal(comparison.sessions[0].coverageRate, 0.5)
    assert.equal(comparison.sessions[0].answered, 201)
    assert.equal(comparison.sessions[0].hasReport, true)
    assert.deepEqual(comparison.uncoveredCoreTopics, ['流量重放'])
    assert.deepEqual(await tools.get('interview_compare_profile').execute({ profileId: profile.id }), comparison)

    const exportPath = '/sessions/' + first.id + '/export'
    const dossier = await data(await post(exportPath, { format: 'html' }))
    assert.equal(dossier.format, 'html')
    assert.match(dossier.filename, /-redacted\.html$/)
    assert.match(dossier.content, /TURN-1 /)
    assert.match(dossier.content, /TURN-201 /)
    assert.match(dossier.content, /select 42 as rehearsal/)
    assert.doesNotMatch(dossier.content + dossier.filename, /李候选|远空公司|li@example\.test|13800138000/)
    assert.ok(dossier.redactedCount > 201)

    const markdown = await data(await post(exportPath, { format: 'md', redact: false }))
    assert.match(markdown.content, /李候选/)
    assert.equal(markdown.redactedCount, 0)
    const fromTool = await tools.get('interview_export_session').execute({ sessionId: first.id, format: 'md' })
    assert.equal(fromTool.format, 'md')
    assert.doesNotMatch(fromTool.content, /李候选|远空公司/)
    assert.equal((await post(exportPath, { format: 'pdf' })).status, 400)
    assert.equal((await post(exportPath, { redact: 'false' })).status, 400)
    assert.equal((await post(exportPath, {}, { origin: 'https://unrelated.test' })).status, 403)
  } finally {
    disposeTools()
    service.events.closeAll()
    await new Promise(resolve => server.close(resolve))
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('Gate 5 locale dictionaries stay in sync and browser language follows the interview', async () => {
  const source = await readFile(new URL('../src/client/20-locale.js', import.meta.url), 'utf8')
  const window = { navigator: { language: 'en-US' } }
  const locale = runInNewContext(source + '\n({ DICT, t, currentUiLocale, speechLocaleFor })', { window })
  assert.equal(locale.t('tab.prepare'), '准备')
  assert.equal(locale.currentUiLocale('en-GB'), 'en')
  window.__DSH_LOCALE__ = 'en'
  assert.equal(locale.t('round.badge', { n: 2 }), 'Round 2')
  assert.equal(locale.t('round.badge', { n: 2 }, 'zh'), '第 2 面')
  assert.equal(locale.t('round.badge', { n: '$&' }), 'Round $&')
  assert.equal(locale.t('missing.key'), 'missing.key')
  assert.equal(locale.speechLocaleFor('en'), 'en-US')
  assert.equal(locale.speechLocaleFor('zh'), 'zh-CN')
  assert.deepEqual(Object.keys(locale.DICT.en).sort(), Object.keys(locale.DICT.zh).sort())
  for (const language of ['zh', 'en']) {
    const { meta, ...labels } = JSON.parse(await readFile(new URL('../locale/' + language + '.json', import.meta.url), 'utf8'))
    assert.equal(meta.detail, 'docs/DETAIL.md')
    assert.deepEqual(labels, { ...locale.DICT[language] })
  }
})
