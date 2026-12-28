const REPLAY_SIZE = 64
const MAX_REPLAY_SESSIONS = 32
const MAX_EVENT_BYTES = 8 * 1024
// Allow a full replay plus HTTP framing through Node's bounded write buffer.
const MAX_PENDING_BYTES = REPLAY_SIZE * (MAX_EVENT_BYTES + 32) + 4096
const DEFAULT_HEARTBEAT_MS = 20_000
const DEFAULT_TRANSCRIPT_LIMIT = 200
const DOCUMENT_TEXT_FIELDS = new Set(['resume', 'resumeText', 'jd', 'jdText', 'report', 'reportText'])

function assertSessionId(sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 64) {
    throw new TypeError('Invalid SSE session ID')
  }
}

function parseCursor(value) {
  if (typeof value === 'string') {
    if (value === '' || /[^0-9]/.test(value)) return undefined
    value = Number(value)
  }
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function requestCursor(req, options) {
  const header = req.headers?.['last-event-id'] ?? req.headers?.['Last-Event-ID']
  const supplied = typeof options === 'object' ? options?.lastEventId : options
  return parseCursor(header) ?? parseCursor(supplied)
    ?? parseCursor(new URL(req.url ?? '/', 'http://localhost').searchParams.get('lastEventId'))
}

function frame(eventType, json, id) {
  const idLine = id === undefined ? '' : 'id: ' + id + '\n'
  // Compact JSON escapes CR/LF in strings, keeping the payload in one data field.
  return idLine + 'event: ' + eventType + '\ndata: ' + json + '\n\n'
}

function syncRequired(sessionId, lastEventId, id) {
  return frame('sync.required', JSON.stringify({ sessionId, lastEventId }), id)
}

export function createSessionEventBus({ heartbeatMs = DEFAULT_HEARTBEAT_MS } = {}) {
  const active = new Map()
  const replay = new Map()
  let lastId = 0
  let evictedThrough = 0

  function remember(sessionId, event) {
    let history = replay.get(sessionId)
    if (history) {
      replay.delete(sessionId)
    } else {
      if (replay.size === MAX_REPLAY_SESSIONS) {
        const oldest = replay.keys().next().value
        // Cursors older than discarded history must refresh from a snapshot.
        evictedThrough = Math.max(evictedThrough, replay.get(oldest).latestId)
        replay.delete(oldest)
      }
      history = { events: [], next: 0, droppedThrough: evictedThrough, latestId: 0 }
    }

    const overwritten = history.events[history.next]
    if (overwritten) history.droppedThrough = overwritten.id
    history.events[history.next] = event
    history.next = (history.next + 1) % REPLAY_SIZE
    history.latestId = event.id
    replay.set(sessionId, history)
  }

  function publish(sessionId, eventType, payload) {
    assertSessionId(sessionId)
    if (typeof eventType !== 'string' || !eventType || eventType.length > 64
      || /[^a-z0-9_.-]/i.test(eventType)) {
      throw new TypeError('Invalid SSE event type')
    }
    let needsSnapshot = false
    const data = JSON.stringify(payload ?? null, (key, value) => {
      if (typeof value === 'string' && (value.length > MAX_EVENT_BYTES
        || (value !== '' && DOCUMENT_TEXT_FIELDS.has(key)))) {
        needsSnapshot = true
        return undefined
      }
      return value
    })
    const id = ++lastId
    let message = frame(eventType, data ?? 'null', id)
    // Keep both the live stream and the replay cache limited to deltas and summaries.
    if (needsSnapshot || Buffer.byteLength(message) > MAX_EVENT_BYTES) {
      message = syncRequired(sessionId, id, id)
    }
    remember(sessionId, { id, message })
    for (const client of active.get(sessionId)?.clients ?? []) client.send(message)
    return id
  }

  function subscribe(sessionId, req, res, options) {
    assertSessionId(sessionId)
    if (req.aborted || res.destroyed || res.writableEnded) return

    const cursor = requestCursor(req, options)
    const history = replay.get(sessionId)
    const latestId = history?.latestId ?? 0
    let group = active.get(sessionId)
    if (!group) {
      group = { clients: new Set(), timer: undefined }
      const clients = group.clients
      group.timer = setInterval(() => {
        for (const client of clients) client.ping()
      }, heartbeatMs)
      group.timer.unref?.()
      active.set(sessionId, group)
    }

    let blockedSince
    const client = { send, ping, close: () => disconnect(res.writableNeedDrain) }

    function disconnect(destroy) {
      if (!group.clients.delete(client)) return
      req.off('close', onRequestClose)
      req.off('error', abort)
      res.off('close', abort)
      res.off('error', abort)
      if (group.clients.size === 0) {
        clearInterval(group.timer)
        active.delete(sessionId)
      }
      if (res.destroyed || res.writableEnded) return
      if (destroy) res.destroy()
      else res.end()
    }

    function abort() {
      disconnect(true)
    }

    function onRequestClose() {
      // IncomingMessage can close after reading a complete GET while the response stays open.
      if (!req.complete || req.aborted || req.socket?.destroyed) abort()
    }

    function send(message) {
      if (!group.clients.has(client)) return false
      if (res.destroyed || res.writableEnded) {
        abort()
        return false
      }
      try {
        if (!res.writableNeedDrain) blockedSince = undefined
        if (res.write(message) === false) {
          if (!(res.writableLength < MAX_PENDING_BYTES)) {
            abort()
            return false
          }
          blockedSince ??= Date.now()
        }
        return group.clients.has(client)
      } catch {
        abort()
        return false
      }
    }

    function ping() {
      const now = Date.now()
      if (res.writableNeedDrain) {
        if (now - (blockedSince ??= now) >= heartbeatMs) abort()
      } else {
        send(': ping ' + now + '\n\n')
      }
    }

    group.clients.add(client)
    req.on('close', onRequestClose)
    req.on('error', abort)
    res.on('close', abort)
    res.on('error', abort)
    try {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
    } catch {
      abort()
      return
    }

    if (!send(frame('connected', JSON.stringify({ sessionId, lastEventId: latestId })))) return
    if (cursor === undefined) return
    if (cursor < (history?.droppedThrough ?? evictedThrough) || cursor > latestId) {
      send(syncRequired(sessionId, latestId))
      return
    }
    if (!history) return
    const { events, next } = history
    for (let index = 0; index < events.length; index++) {
      const { id, message } = events[(next + index) % events.length]
      if (id > cursor && !send(message)) break
    }
  }

  function subscriberCount(sessionId) {
    return active.get(sessionId)?.clients.size ?? 0
  }

  function closeAll() {
    for (const { clients } of active.values()) {
      for (const client of clients) client.close()
    }
    replay.clear()
    evictedThrough = lastId
  }

  return { subscribe, publish, subscriberCount, closeAll }
}

export function normalizeTranscriptSeq(rows, { recordingStartedAt } = {}) {
  const hasStart = Number.isFinite(recordingStartedAt) && recordingStartedAt > 0
  return rows.map((row, index) => {
    const { offsetMs, ...normalized } = row ?? {}
    normalized.seq = index + 1
    if (hasStart && Number.isFinite(normalized.ts) && normalized.ts >= recordingStartedAt) {
      normalized.offsetMs = normalized.ts - recordingStartedAt
    }
    return normalized
  })
}

export function sliceTranscriptAfterSeq(rows, { afterSeq, limit } = {}) {
  const total = rows.length
  const latestSeq = rows.at(-1)?.seq ?? 0
  const cursor = parseCursor(afterSeq)
  if (cursor !== undefined) {
    return { rows: rows.filter(row => row.seq > cursor), total, latestSeq, incremental: true }
  }
  const tailLimit = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : DEFAULT_TRANSCRIPT_LIMIT
  const visible = limit !== Infinity && total > tailLimit ? rows.slice(-tailLimit) : rows
  return { rows: visible, total, latestSeq, truncated: visible.length < total, incremental: false }
}
