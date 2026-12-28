import { randomBytes } from 'node:crypto'
import { redactSecrets } from './redact.js'

const DEFAULT_IDLE_MS = 15_000
const DEFAULT_MAX_STREAMS = 4
const DEFAULT_MAX_CHUNK_BYTES = 65_536
const DEFAULT_MAX_BUFFERED_FINALS = 512
const MAX_REASON_CHARS = 300

const DEFAULT_HINT = '请稍后重试，或切换为分段识别、浏览器识别与键盘输入。'
const LIMIT_HINT = '请稍后重试，或改用分段识别。'
const EXPIRED_REASON = '实时识别流不存在或已过期。'
const EXPIRED_HINT = '请重新开启实时识别流，或改用分段识别。'
const SECRET_KEY_PATTERN = /(?:api[_-]?key|secret|token|password|credential|authorization)$/i

function collectOptionSecrets(options) {
  if (!options || typeof options !== 'object') return []
  const secrets = []
  const visit = (target, depth) => {
    if (!target || typeof target !== 'object' || depth > 2) return
    for (const [key, value] of Object.entries(target)) {
      if (typeof value === 'string' && value.length > 0) {
        if (SECRET_KEY_PATTERN.test(key)) {
          secrets.push(value)
          const bearer = /^Bearer\s+(.+)$/i.exec(value.trim())
          if (bearer?.[1]) secrets.push(bearer[1].trim())
        }
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        visit(value, depth + 1)
      }
    }
  }
  visit(options, 0)
  return secrets
}

function sanitizeReason(reason, secrets, fallback = '实时识别请求失败。') {
  const raw = typeof reason === 'string' && reason.trim() ? reason.trim() : fallback
  return redactSecrets(raw, secrets).slice(0, MAX_REASON_CHARS)
}

function sanitizeHint(hint, fallback, secrets) {
  const raw = typeof hint === 'string' && hint.trim() ? hint.trim() : fallback
  return redactSecrets(raw, secrets).slice(0, MAX_REASON_CHARS)
}

function flushTurn() {
  return new Promise(resolve => setImmediate(resolve))
}

function validatePcm(pcm, maxChunkBytes) {
  if (!(pcm instanceof Uint8Array)) {
    return {
      reason: 'PCM 音频块必须是 Uint8Array 或 Buffer。',
      hint: '请传入 16 kHz 单声道 16 位 PCM 字节数据。',
    }
  }
  if (pcm.byteLength === 0) {
    return {
      reason: 'PCM 音频块不能为空。',
      hint: '请传入非空的 16 位单声道 PCM 音频块。',
    }
  }
  if (pcm.byteLength % 2 !== 0) {
    return {
      reason: 'PCM 音频块字节数必须为偶数（16 位采样对齐）。',
      hint: '请确保单声道 PCM16 每个采样占 2 字节。',
    }
  }
  if (pcm.byteLength > maxChunkBytes) {
    return {
      reason: `PCM 单块大小（${pcm.byteLength} 字节）超过上限（${maxChunkBytes} 字节）。`,
      hint: `请将单块大小控制在 ${maxChunkBytes} 字节以内（建议约 200 ms 一块）。`,
    }
  }
  return null
}

function drainBuffer(entry) {
  const results = entry.partial ? [...entry.finals, entry.partial] : [...entry.finals]
  entry.finals.length = 0
  entry.partial = null
  return results
}

function enqueue(entry, task) {
  entry.inFlight++
  const run = async () => {
    try {
      return await task()
    } finally {
      entry.inFlight--
    }
  }
  const next = entry.queue.then(run, run)
  entry.queue = next.catch(() => {})
  return next
}

/**
 * In-process HTTP relay registry for realtime ASR sessions.
 *
 * Browsers push short PCM16 chunks over ordinary HTTP requests and piggyback
 * buffered `{ text, final, beginMs?, endMs? }` events on each response.
 */
export function createRealtimeAsrRelay({
  openSession,
  idleMs = DEFAULT_IDLE_MS,
  maxStreams = DEFAULT_MAX_STREAMS,
  maxChunkBytes = DEFAULT_MAX_CHUNK_BYTES,
  maxBufferedFinals = DEFAULT_MAX_BUFFERED_FINALS,
  now = Date.now,
} = {}) {
  const effectiveIdleMs = Number.isFinite(idleMs) && idleMs > 0 ? idleMs : DEFAULT_IDLE_MS
  const effectiveMaxStreams = Number.isFinite(maxStreams) && maxStreams >= 0
    ? Math.trunc(maxStreams) : DEFAULT_MAX_STREAMS
  const effectiveMaxChunkBytes = Number.isFinite(maxChunkBytes) && maxChunkBytes > 0
    ? Math.trunc(maxChunkBytes) : DEFAULT_MAX_CHUNK_BYTES
  const effectiveMaxFinals = Number.isFinite(maxBufferedFinals) && maxBufferedFinals > 0
    ? Math.trunc(maxBufferedFinals) : DEFAULT_MAX_BUFFERED_FINALS
  const customClock = now !== Date.now

  const streams = new Map()
  let openingCount = 0
  let closeEpoch = 0

  function clearIdleTimer(entry) {
    if (entry.timer !== null) {
      clearTimeout(entry.timer)
      entry.timer = null
    }
  }

  function safeAbortSession(entry) {
    if (entry.sessionAborted) return
    entry.sessionAborted = true
    try {
      const outcome = entry.session?.abort?.()
      if (outcome && typeof outcome.catch === 'function') outcome.catch(() => {})
    } catch {
      // Cleanup paths never surface abort errors to callers.
    }
  }

  function removeStream(entry, { abortSession = false } = {}) {
    clearIdleTimer(entry)
    entry.removed = true
    streams.delete(entry.streamId)
    if (abortSession) {
      entry.aborted = true
      safeAbortSession(entry)
      try {
        const cancelled = entry.reader?.cancel?.()
        if (cancelled && typeof cancelled.catch === 'function') cancelled.catch(() => {})
      } catch {
        // Ignore reader cancellation errors on already-closed streams.
      }
    }
  }

  function armIdleTimer(entry, delayMs) {
    clearIdleTimer(entry)
    if (entry.removed || entry.closingQueued) return
    const timer = setTimeout(() => {
      entry.timer = null
      if (entry.removed || entry.closingQueued) return
      if (entry.inFlight > 0) {
        armIdleTimer(entry, effectiveIdleMs)
        return
      }
      if (customClock) {
        const remaining = effectiveIdleMs - (now() - entry.lastActiveAt)
        if (remaining > 0) {
          armIdleTimer(entry, remaining)
          return
        }
      }
      removeStream(entry, { abortSession: true })
    }, Math.max(1, delayMs))
    timer.unref?.()
    entry.timer = timer
  }

  function resetIdleTimer(entry) {
    armIdleTimer(entry, effectiveIdleMs)
  }

  function sweepExpired() {
    const current = now()
    for (const entry of streams.values()) {
      if (entry.closingQueued || entry.inFlight > 0) continue
      if (current - entry.lastActiveAt >= effectiveIdleMs) {
        removeStream(entry, { abortSession: true })
      }
    }
  }

  function recordResult(entry, item) {
    if (!item || typeof item !== 'object' || typeof item.text !== 'string') return
    const normalized = {
      text: item.text,
      final: Boolean(item.final),
      ...(item.beginMs !== undefined ? { beginMs: item.beginMs } : {}),
      ...(item.endMs !== undefined ? { endMs: item.endMs } : {}),
    }
    if (normalized.final) {
      entry.partial = null
      if (entry.finals.length >= effectiveMaxFinals) {
        entry.failure ??= {
          ok: false,
          overflow: true,
          reason: `实时识别结果缓冲超过上限（${effectiveMaxFinals} 条），流已中止。`,
          hint: '请及时取回识别结果，稍后重试或改用分段识别。',
        }
        safeAbortSession(entry)
        return
      }
      entry.finals.push(normalized)
    } else {
      entry.partial = normalized
    }
  }

  function startBackgroundReader(entry) {
    const source = entry.session.results
    entry.readerDone = (async () => {
      if (typeof source?.getReader === 'function') {
        const reader = source.getReader()
        entry.reader = reader
        try {
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            recordResult(entry, value)
            if (entry.removed || entry.aborted || entry.failure?.overflow) break
          }
        } catch (error) {
          if (!entry.removed && !entry.aborted) {
            entry.failure ??= {
              ok: false,
              reason: sanitizeReason(error?.message, entry.secrets, '实时识别结果流读取异常。'),
              hint: sanitizeHint(error?.hint, DEFAULT_HINT, entry.secrets),
            }
          }
        } finally {
          try { reader.releaseLock() } catch { /* pending read or already released */ }
        }
        return
      }
      try {
        for await (const value of source) {
          recordResult(entry, value)
          if (entry.removed || entry.aborted || entry.failure?.overflow) break
        }
      } catch (error) {
        if (!entry.removed && !entry.aborted) {
          entry.failure ??= {
            ok: false,
            reason: sanitizeReason(error?.message, entry.secrets, '实时识别结果流读取异常。'),
            hint: sanitizeHint(error?.hint, DEFAULT_HINT, entry.secrets),
          }
        }
      }
    })()

    const donePromise = entry.session.done
    if (donePromise && typeof donePromise.then === 'function') {
      donePromise.then(
        outcome => {
          if (outcome && outcome.ok === false && !entry.aborted) {
            entry.failure ??= {
              ok: false,
              reason: sanitizeReason(outcome.reason, entry.secrets, '实时识别上游会话已断开。'),
              hint: sanitizeHint(outcome.hint, DEFAULT_HINT, entry.secrets),
            }
          }
        },
        error => {
          if (!entry.aborted) {
            entry.failure ??= {
              ok: false,
              reason: sanitizeReason(error?.message, entry.secrets, '实时识别上游会话异常断开。'),
              hint: sanitizeHint(error?.hint, DEFAULT_HINT, entry.secrets),
            }
          }
        },
      )
    }
  }

  async function settleReader(entry) {
    if (!entry.readerDone) return
    await Promise.race([entry.readerDone, flushTurn()])
  }

  async function open(options = {}) {
    sweepExpired()
    const secrets = collectOptionSecrets(options)
    if (typeof openSession !== 'function') {
      return {
        ok: false,
        reason: '实时识别会话入口未配置。',
        hint: LIMIT_HINT,
      }
    }
    if (streams.size + openingCount >= effectiveMaxStreams) {
      return {
        ok: false,
        reason: `实时识别并发流已达上限（最多 ${effectiveMaxStreams} 路）。`,
        hint: LIMIT_HINT,
      }
    }

    const myEpoch = closeEpoch
    openingCount++
    let session
    try {
      session = await openSession(options)
    } catch (error) {
      return {
        ok: false,
        reason: sanitizeReason(error?.message ?? String(error ?? ''), secrets, '实时识别会话启动失败。'),
        hint: sanitizeHint(error?.hint, LIMIT_HINT, secrets),
      }
    } finally {
      openingCount--
    }

    if (myEpoch !== closeEpoch) {
      if (session && session.ok !== false) {
        try {
          const outcome = session.abort?.()
          if (outcome && typeof outcome.catch === 'function') outcome.catch(() => {})
        } catch { /* ignore */ }
      }
      return {
        ok: false,
        reason: '实时识别中继已关闭。',
        hint: LIMIT_HINT,
      }
    }

    if (!session || session.ok === false) {
      return {
        ok: false,
        reason: sanitizeReason(session?.reason, secrets, '实时识别会话启动失败。'),
        hint: sanitizeHint(session?.hint, LIMIT_HINT, secrets),
      }
    }

    const hasResultsStream = session.results && (
      typeof session.results.getReader === 'function'
      || typeof session.results[Symbol.asyncIterator] === 'function'
    )
    if (!hasResultsStream) {
      try { session.abort?.() } catch { /* ignore */ }
      return {
        ok: false,
        reason: '实时识别会话未返回可读结果流。',
        hint: LIMIT_HINT,
      }
    }

    if (streams.size >= effectiveMaxStreams) {
      try { session.abort?.() } catch { /* ignore */ }
      return {
        ok: false,
        reason: `实时识别并发流已达上限（最多 ${effectiveMaxStreams} 路）。`,
        hint: LIMIT_HINT,
      }
    }

    let streamId = randomBytes(16).toString('hex')
    while (streams.has(streamId)) streamId = randomBytes(16).toString('hex')

    const entry = {
      streamId,
      session,
      secrets,
      finals: [],
      partial: null,
      failure: null,
      removed: false,
      aborted: false,
      sessionAborted: false,
      closingQueued: false,
      inFlight: 0,
      lastActiveAt: now(),
      timer: null,
      queue: Promise.resolve(),
      reader: null,
      readerDone: null,
    }

    streams.set(streamId, entry)
    startBackgroundReader(entry)
    resetIdleTimer(entry)

    return {
      ok: true,
      streamId,
      provider: session.provider,
      model: session.model,
    }
  }

  async function push(streamId, pcm) {
    sweepExpired()
    const entry = typeof streamId === 'string' ? streams.get(streamId) : undefined
    if (!entry || entry.removed || entry.closingQueued) {
      return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
    }

    const validationError = validatePcm(pcm, effectiveMaxChunkBytes)
    if (validationError) {
      return {
        ok: false,
        results: [],
        reason: validationError.reason,
        hint: validationError.hint,
      }
    }

    return enqueue(entry, async () => {
      if (entry.removed) {
        return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
      }

      await flushTurn()
      if (entry.removed) {
        return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
      }

      if (entry.failure) {
        await settleReader(entry)
        const results = drainBuffer(entry)
        const { reason, hint } = entry.failure
        removeStream(entry, { abortSession: true })
        return { ok: false, results, reason, hint }
      }

      try {
        await entry.session.pushAudio(pcm)
      } catch (error) {
        await settleReader(entry)
        const results = drainBuffer(entry)
        const reason = sanitizeReason(
          error?.message ?? entry.failure?.reason,
          entry.secrets,
          '实时识别推送音频失败。',
        )
        const hint = sanitizeHint(error?.hint ?? entry.failure?.hint, DEFAULT_HINT, entry.secrets)
        removeStream(entry, { abortSession: true })
        return { ok: false, results, reason, hint }
      }

      await flushTurn()
      if (entry.removed) {
        return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
      }

      if (entry.failure) {
        await settleReader(entry)
        const results = drainBuffer(entry)
        const { reason, hint } = entry.failure
        removeStream(entry, { abortSession: true })
        return { ok: false, results, reason, hint }
      }

      entry.lastActiveAt = now()
      resetIdleTimer(entry)
      return { ok: true, results: drainBuffer(entry) }
    })
  }

  async function finish(streamId) {
    sweepExpired()
    const entry = typeof streamId === 'string' ? streams.get(streamId) : undefined
    if (!entry || entry.removed || entry.closingQueued) {
      return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
    }

    entry.closingQueued = true
    clearIdleTimer(entry)

    return enqueue(entry, async () => {
      if (entry.removed) {
        return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
      }
      clearIdleTimer(entry)

      let finishFailure = null
      try {
        if (typeof entry.session.finish === 'function') {
          const outcome = await entry.session.finish()
          if (outcome && outcome.ok === false) {
            finishFailure = {
              ok: false,
              reason: sanitizeReason(outcome.reason, entry.secrets, '实时识别收尾失败。'),
              hint: sanitizeHint(outcome.hint, DEFAULT_HINT, entry.secrets),
            }
          }
        }
      } catch (error) {
        finishFailure = {
          ok: false,
          reason: sanitizeReason(error?.message, entry.secrets, '实时识别收尾异常。'),
          hint: sanitizeHint(error?.hint, DEFAULT_HINT, entry.secrets),
        }
      }

      await settleReader(entry)
      if (entry.removed) {
        return { ok: false, results: [], reason: EXPIRED_REASON, hint: EXPIRED_HINT }
      }

      const results = drainBuffer(entry)
      const failure = finishFailure ?? entry.failure
      removeStream(entry, { abortSession: Boolean(failure) })
      if (failure) {
        return { ok: false, results, reason: failure.reason, hint: failure.hint }
      }
      return { ok: true, results }
    })
  }

  function abort(streamId) {
    const entry = typeof streamId === 'string' ? streams.get(streamId) : undefined
    if (entry) removeStream(entry, { abortSession: true })
    return { ok: true }
  }

  function size() {
    sweepExpired()
    return streams.size
  }

  function closeAll() {
    closeEpoch++
    for (const entry of [...streams.values()]) {
      removeStream(entry, { abortSession: true })
    }
    return { ok: true }
  }

  return { open, push, finish, abort, size, closeAll }
}
