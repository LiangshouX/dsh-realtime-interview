import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InterviewService } from '../src/host/service.js'
import { buildSessionDirectiveBlock } from '../src/host/agent-routing.js'

test('rounds one through three inherit materials, profile, and the relevant parent evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-wave4-rounds-'))
  const previous = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = join(root, 'profile')
  const service = new InterviewService({ config: { workspaceRoot: join(root, 'workspace') } })
  try {
    const profile = await service.saveProfile({ title: 'Backend', company: 'Northstar' })
    const resume = 'Candidate experience building database replicas.'
    const jd = 'Backend engineer responsible for distributed data.'
    const first = await service.createSession({
      company: 'Northstar', position: 'Backend', resumeText: resume, jdText: jd, profileId: profile.id,
    })
    assert.equal(first.roundIndex, 1)
    const remaining = ['Backfill', 'Rate limits', 'Recovery drills']
    await service.saveChecklist(first.id, [
      ...['Replication', 'Sharding', 'Indexing'].map(topic => ({ topic, probed: true, note: 'Covered ' + topic })),
      ...remaining.map(topic => ({ topic, probed: false })),
    ])
    await service.appendTurn(first.id, { role: 'candidate', text: 'Round-one transcript only' })
    const risk = 'Risk: failover runbooks did not specify rollback criteria.'
    await service.saveReport(first.id, '# Round one\n\n' + risk)
    const synced = await service.syncProfile(first.id, profile.id)
    assert.equal(synced.items, 6)
    assert.ok((await service.getProfile(profile.id)).sessions.includes(first.id))

    const second = await service.createSession({
      parentSessionId: first.id, level: 'senior', style: 'stress', language: 'en',
    })
    const secondContext = await service.getAgentContext(second.id)
    assert.equal(secondContext.session.roundIndex, 2)
    assert.equal(secondContext.session.parentSessionId, first.id)
    assert.equal(secondContext.session.profileId, profile.id)
    assert.equal(secondContext.session.company, 'Northstar')
    assert.equal(secondContext.session.position, 'Backend')
    assert.equal(secondContext.resume, resume)
    assert.equal(secondContext.jd, jd)
    assert.ok(['ready', 'draft'].includes(secondContext.session.status))
    assert.deepEqual(secondContext.transcript, [])
    assert.equal((await service.getReport(second.id)).trim(), '')
    assert.ok(secondContext.parentRound.includes(risk))
    for (const topic of remaining) assert.ok(secondContext.parentRound.includes(topic), topic)
    const directives = buildSessionDirectiveBlock(secondContext.session, secondContext.parentRound)
    assert.match(directives, /(?:第 2 面|Round 2)/)
    assert.match(directives, /stress/)
    assert.match(directives, /English/)

    await service.saveChecklist(second.id, [
      { topic: 'Backfill', probed: true, note: 'Identified idempotent replay' },
      { topic: 'Recovery drills', probed: false },
    ])
    const third = await service.createSession({ parentSessionId: second.id })
    const thirdContext = await service.getAgentContext(third.id)
    assert.equal(thirdContext.session.roundIndex, 3)
    assert.equal(thirdContext.session.parentSessionId, second.id)
    assert.equal(thirdContext.session.profileId, profile.id)
    assert.deepEqual(thirdContext.parentRound, {
      conclusion: 'Backfill：Identified idempotent replay',
      uncoveredTopics: ['Recovery drills'],
    })
  } finally {
    service.events.closeAll()
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previous
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
})
