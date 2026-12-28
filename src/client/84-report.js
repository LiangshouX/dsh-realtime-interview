    // ── report view ───────────────────────────────────────────────────────

    /** 判断录制项是否为音画合成产物（`muxed-*.mp4`）。 */
    function isReportMuxedRecording(item) {
      if (item === null || typeof item !== 'object') return false
      return item.muxed === true || /^muxed[-_.]/i.test(String(item.name ?? ''))
    }

    /** 判断录制项是否为纯音频文件（`kind === 'audio'` 或音频扩展名）。 */
    function isReportAudioRecording(item) {
      if (item === null || typeof item !== 'object') return false
      if (isReportMuxedRecording(item)) return false
      if (item.kind === 'audio') return true
      const name = String(item.name ?? '').toLowerCase()
      return /\.(?:mp3|wav|ogg|opus|m4a|aac|flac)$/.test(name) || /^audio[-_.]/.test(name)
    }

    /** 过滤掉不可直接在浏览器媒体元素回放的中间帧流或元数据临时文件。 */
    function isReportPlayableRecording(item) {
      if (item === null || typeof item !== 'object') return false
      const name = String(item.name ?? '').trim()
      if (name === '') return false
      return !/\.(?:mjpeg|txt|tmp|json|ffconcat|ffmeta)$/i.test(name)
    }

    /**
     * 选择报告页回放源与可切换分段：
     *   默认源优先级：最新 `muxed` → 最新摄像头 `.mp4` → 最新 `.webm`（视频优先于纯音频）。
     *   分段列表取当前最高可用层级并按 `startedAt`（缺省 `modifiedAt`）升序排列。
     */
    function selectReportPlayback(recordings, pickedName) {
      const all = Array.isArray(recordings) ? recordings : []
      const playable = all.filter(isReportPlayableRecording)
      if (playable.length === 0) {
        return { playable: [], segments: [], active: undefined, canManualMux: false }
      }
      const indexed = playable.map((item, idx) => ({ item, idx }))
      const sortByStartAsc = list => [...list].sort((a, b) => {
        const ta = Number.isFinite(a.item.startedAt) && a.item.startedAt > 0
          ? a.item.startedAt
          : (Number.isFinite(a.item.modifiedAt) ? a.item.modifiedAt : 0)
        const tb = Number.isFinite(b.item.startedAt) && b.item.startedAt > 0
          ? b.item.startedAt
          : (Number.isFinite(b.item.modifiedAt) ? b.item.modifiedAt : 0)
        if (ta !== tb) return ta - tb
        return a.idx - b.idx
      }).map(entry => entry.item)

      const muxedList = sortByStartAsc(indexed.filter(({ item }) => isReportMuxedRecording(item)))
      const cameraMp4List = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && !isReportAudioRecording(item)
        && /\.mp4$/i.test(String(item.name ?? ''))))
      const webmVideoList = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && !isReportAudioRecording(item)
        && /\.webm$/i.test(String(item.name ?? ''))))
      const webmAudioList = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && isReportAudioRecording(item)
        && /\.webm$/i.test(String(item.name ?? ''))))
      const otherList = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && !/\.(?:mp4|webm)$/i.test(String(item.name ?? ''))))

      const segments = muxedList.length > 0
        ? muxedList
        : cameraMp4List.length > 0
          ? cameraMp4List
          : webmVideoList.length > 0
            ? webmVideoList
            : webmAudioList.length > 0
              ? webmAudioList
              : otherList

      const nonEmptySegments = segments.filter(item => item.bytes === undefined || Number(item.bytes) > 0)
      const defaultItem = (nonEmptySegments.length > 0 ? nonEmptySegments : segments).at(-1)
      const picked = typeof pickedName === 'string' && pickedName !== ''
        ? playable.find(item => item.name === pickedName)
        : undefined
      const active = picked ?? defaultItem

      const hasCameraMp4 = cameraMp4List.some(item => item.bytes === undefined || Number(item.bytes) > 0)
      const hasNonEmptyAudio = all.some(item => isReportAudioRecording(item) && Number(item.bytes) > 0)
      const canManualMux = muxedList.length === 0 && hasCameraMp4 && hasNonEmptyAudio

      return { playable, segments, active, canManualMux }
    }

    /** 分段按钮文案：按 `startedAt` 升序标「第 k 段 · mm:ss」（未知结束时刻时标「第 k 段 · HH:MM」）。 */
    function formatReportSegmentLabel(item, index) {
      const k = index + 1
      const hasStart = Number.isFinite(item?.startedAt) && item.startedAt > 0
      const hasEnd = Number.isFinite(item?.endedAt) && item.endedAt > (item?.startedAt ?? 0)
      if (hasStart && hasEnd) {
        return `第 ${k} 段 · ${formatClock(item.endedAt - item.startedAt)}`
      }
      if (hasStart) {
        return `第 ${k} 段 · ${formatTime(item.startedAt)}`
      }
      if (Number.isFinite(item?.modifiedAt) && item.modifiedAt > 0) {
        return `第 ${k} 段 · ${formatTime(item.modifiedAt)}`
      }
      return `第 ${k} 段`
    }

    /**
     * 计算单轮转录相对当前激活录制分段的跳转秒数。
     * `seekSec = recording.startedAt ? (turn.ts - recording.startedAt) / 1000 : turn.offsetMs / 1000`
     * 小于 0 或明显超出分段结束时刻 / 媒体时长时返回 `null`。
     */
    function computeReportTurnSeekSec(turn, recording, mediaDurationSec) {
      if (!turn || !recording) return null
      const hasStartedAt = Number.isFinite(recording.startedAt) && recording.startedAt > 0
      let rawSec = null
      if (hasStartedAt) {
        if (Number.isFinite(turn.ts)) {
          rawSec = (turn.ts - recording.startedAt) / 1000
        }
      } else if (typeof turn.offsetMs === 'number' && Number.isFinite(turn.offsetMs)) {
        rawSec = turn.offsetMs / 1000
      }
      if (rawSec === null || !Number.isFinite(rawSec) || rawSec < 0) return null

      const segDurationSec = hasStartedAt && Number.isFinite(recording.endedAt) && recording.endedAt > recording.startedAt
        ? (recording.endedAt - recording.startedAt) / 1000
        : null
      const maxSec = Number.isFinite(mediaDurationSec) && mediaDurationSec > 0
        ? mediaDurationSec
        : segDurationSec
      if (maxSec !== null && rawSec > maxSec + 1.5) return null
      return maxSec !== null ? Math.min(rawSec, maxSec) : rawSec
    }

    /** 剥离围栏代码块，避免把代码字面量误识别为报告时间戳。 */
    function stripReportCodeFences(markdown) {
      const lines = String(markdown ?? '').split(/\r?\n/)
      const kept = []
      let fence = null
      for (const line of lines) {
        const trimmed = line.trim()
        if (fence !== null) {
          const closeRe = new RegExp(`^${fence.ch}{${fence.len},}\\s*$`)
          if (closeRe.test(trimmed)) fence = null
          continue
        }
        const open = /^(`{3,}|~{3,})/.exec(trimmed)
        if (open !== null) {
          fence = { ch: open[1][0], len: open[1].length }
          continue
        }
        kept.push(line)
      }
      return kept.join('\n')
    }

    /**
     * 从报告 Markdown 正文中提取 `[#Q3 · 12:34]`、`[12:34]`、`(12:34)` 等时刻（支持 `mm:ss` 与 `hh:mm:ss`）并按秒数去重。
     */
    function extractReportMoments(markdown) {
      const clean = stripReportCodeFences(markdown)
      if (clean.trim() === '') return []
      const pattern = /([\[（(])\s*(?:(#?(?:Q\d+|第\s*\d+\s*[轮问题])|#\d+)\s*(?:[·・:：\-—]\s*|\s+))?(\d{1,2}:\d{2}(?::\d{2})?)(?:\s*[-–—~～]\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*([\]）)])/gi
      const bySeconds = new Map()
      let match
      while ((match = pattern.exec(clean)) !== null) {
        const open = match[1]
        const rawTag = typeof match[2] === 'string' ? match[2].replace(/\s+/g, ' ').trim() : ''
        const rawClock = match[3]
        const close = match[4]
        const pairOk = (open === '[' && close === ']')
          || (open === '(' && close === ')')
          || (open === '（' && close === '）')
        if (!pairOk) continue

        // 跳过形如 `[12:34](https://...)` 的外链锚文本。
        if (close === ']' && clean[match.index + match[0].length] === '(') {
          const tail = clean.slice(match.index + match[0].length, match.index + match[0].length + 16)
          if (/^\(\s*(?:https?:|\/)/i.test(tail)) continue
        }

        const parts = rawClock.split(':').map(Number)
        let seconds = -1
        let normalizedClock = ''
        if (parts.length === 3) {
          const [hh, mm, ss] = parts
          if (mm >= 60 || ss >= 60) continue
          seconds = hh * 3600 + mm * 60 + ss
          normalizedClock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
        } else if (parts.length === 2) {
          const [mm, ss] = parts
          if (ss >= 60) continue
          seconds = mm * 60 + ss
          normalizedClock = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
        } else {
          continue
        }
        if (!Number.isFinite(seconds) || seconds < 0) continue

        const label = rawTag !== '' ? `${rawTag} · ${normalizedClock}` : normalizedClock
        const existing = bySeconds.get(seconds)
        if (existing === undefined) {
          bySeconds.set(seconds, { seconds, clock: normalizedClock, tag: rawTag, label })
        } else if (existing.tag === '' && rawTag !== '') {
          existing.tag = rawTag
          existing.label = label
        }
      }
      return [...bySeconds.values()]
    }

    /**
     * The report view: reading layout first, instrument readings second.
     *
     * 报告是**评估表**：衬线大标题 + 13.5/1.85 的正文，一列读下来；
     * 统计收成一行仪表读数，别让数字和正文抢注意力。
     */
    function ReportView(props) {
      const { session, notify, onChanged } = props
      const sessionId = session?.session?.id ?? ''
      const report = session?.report ?? ''
      const durationMs = session?.stats?.durationMs ?? 0
      const tooShortForReport = durationMs > 0 && durationMs < 3 * 60 * 1000
      const reportTask = session?.agentTasks?.report
      const reportWaiting = reportTask?.status === 'waiting'
      const [busy, setBusy] = useState('')

      // ── 录制分段选择、媒体时长与同步高亮状态（按场次自然隔离） ──────────
      const [pickedState, setPickedState] = useState({ sessionId: '', name: '' })
      const [durationState, setDurationState] = useState({ key: '', seconds: 0 })
      const [activeTurnSeq, setActiveTurnSeq] = useState(null)
      const [muxing, setMuxing] = useState(false)
      const [muxFailureState, setMuxFailureState] = useState(null)

      // ── 演算板快照（按需拉取，空文本或 404 静默不展示） ────────────────
      const [scratchpadState, setScratchpadState] = useState(null)
      const [scratchpadOpenState, setScratchpadOpenState] = useState({ sessionId: '', open: false })

      // ── 超长转录按需补全（不进入轮询） ──────────────────────────────────
      const [fullTranscriptState, setFullTranscriptState] = useState(null)
      const [loadingFullTranscript, setLoadingFullTranscript] = useState(false)

      const mediaRef = useRef(null)
      const lastMediaElRef = useRef(null)
      const attachMediaRef = useCallback(node => {
        mediaRef.current = node
        if (node !== null && node !== undefined) {
          lastMediaElRef.current = node
        }
      }, [])
      const pendingSeekRef = useRef(null)
      const lastTimeUpdateRef = useRef(0)
      const activeSeqRef = useRef(null)
      const timedTurnsRef = useRef([])

      const recordings = session?.recordings ?? []
      const pickedName = pickedState.sessionId === sessionId ? pickedState.name : ''
      const playback = useMemo(
        () => selectReportPlayback(recordings, pickedName),
        [recordings, pickedName],
      )
      const activeRecording = playback.active
      const activeIsAudio = activeRecording !== undefined && isReportAudioRecording(activeRecording)
      const activeIsMuxed = activeRecording !== undefined && isReportMuxedRecording(activeRecording)
      const activeMediaUrl = typeof activeRecording?.url === 'string' && activeRecording.url !== ''
        ? activeRecording.url
        : undefined
      const activeMediaKey = activeRecording !== undefined ? `${sessionId}:${activeRecording.name}` : ''
      const mediaDurationSec = durationState.key === activeMediaKey && durationState.seconds > 0
        ? durationState.seconds
        : null

      // 切场次或切分段时重置高亮轮次并暂停旧媒体元素；卸载时彻底暂停并释放媒体缓冲。
      useEffect(() => {
        activeSeqRef.current = null
        pendingSeekRef.current = null
        lastTimeUpdateRef.current = 0
        setActiveTurnSeq(previous => (previous === null ? previous : null))
        const el = mediaRef.current
        return () => {
          if (el !== null && el !== undefined && typeof el.pause === 'function') {
            try { el.pause() } catch { /* 忽略非活动元素异常 */ }
          }
        }
      }, [sessionId, activeMediaKey])

      useEffect(() => () => {
        const el = lastMediaElRef.current
        lastMediaElRef.current = null
        if (el !== null && el !== undefined) {
          try { if (typeof el.pause === 'function') el.pause() } catch { /* ignore */ }
          try {
            if (typeof el.removeAttribute === 'function') el.removeAttribute('src')
            if (typeof el.load === 'function') el.load()
          } catch { /* ignore */ }
        }
      }, [])

      // 挂载或切场次（以及本场 scratchpad.updatedAt 推进）时按需拉取演算板快照。
      const scratchpadUpdatedAt = session?.scratchpad?.updatedAt ?? 0
      useEffect(() => {
        if (sessionId === '') return undefined
        let cancelled = false
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        apiGet(
          `sessions/${encodeURIComponent(sessionId)}/scratchpad`,
          undefined,
          controller !== undefined ? { signal: controller.signal } : {},
        ).then(data => {
          if (cancelled) return
          const pad = data?.scratchpad
          const rawText = typeof pad?.text === 'string' ? pad.text : ''
          if (rawText.trim() === '') {
            setScratchpadState(previous => (previous === null ? previous : null))
            return
          }
          const lines = Number.isFinite(pad?.lines) && pad.lines > 0
            ? pad.lines
            : rawText.split(/\r\n?|\n/).length
          const language = typeof pad?.language === 'string' && pad.language.trim() !== ''
            ? pad.language.trim()
            : 'markdown'
          setScratchpadState({
            sessionId,
            text: rawText,
            language,
            lines,
            chars: Number.isFinite(pad?.chars) ? pad.chars : rawText.length,
          })
        }).catch(() => {
          if (cancelled) return
          setScratchpadState(previous => (previous === null ? previous : null))
        })
        return () => {
          cancelled = true
          controller?.abort()
        }
      }, [sessionId, scratchpadUpdatedAt])

      const activeScratchpad = scratchpadState !== null && scratchpadState.sessionId === sessionId
        ? scratchpadState
        : null
      const scratchpadOpen = scratchpadOpenState.sessionId === sessionId && scratchpadOpenState.open === true

      const baseTranscript = session?.transcript ?? []
      const fullTranscriptRows = fullTranscriptState !== null && fullTranscriptState.sessionId === sessionId
        ? fullTranscriptState.rows
        : null
      const shownTranscript = fullTranscriptRows !== null && fullTranscriptRows.length >= baseTranscript.length
        ? fullTranscriptRows
        : baseTranscript

      const timedTurns = useMemo(() => shownTranscript.map((row, index) => {
        const seqKey = Number.isFinite(row?.seq) ? row.seq : index + 1
        const seekSec = activeRecording !== undefined
          ? computeReportTurnSeekSec(row, activeRecording, mediaDurationSec)
          : null
        return {
          row,
          seqKey,
          seekSec,
          seekLabel: seekSec !== null ? formatClock(seekSec * 1000) : '',
        }
      }), [shownTranscript, activeRecording, mediaDurationSec])
      timedTurnsRef.current = timedTurns

      const reportMoments = useMemo(() => extractReportMoments(report), [report])

      const syncHighlightAt = useCallback(currentSec => {
        if (!Number.isFinite(currentSec)) return
        let hitSeq = null
        const list = timedTurnsRef.current
        for (let index = 0; index < list.length; index += 1) {
          const item = list[index]
          if (item.seekSec !== null && item.seekSec <= currentSec + 0.25) {
            hitSeq = item.seqKey
          }
        }
        if (hitSeq !== activeSeqRef.current) {
          activeSeqRef.current = hitSeq
          setActiveTurnSeq(hitSeq)
        }
      }, [])

      const handleTimeUpdate = useCallback(() => {
        const now = Date.now()
        if (now - lastTimeUpdateRef.current < 250) return
        lastTimeUpdateRef.current = now
        const el = mediaRef.current
        if (el === null || el === undefined) return
        syncHighlightAt(el.currentTime)
      }, [syncHighlightAt])

      const handleLoadedMetadata = useCallback(() => {
        const el = mediaRef.current
        if (el === null || el === undefined) return
        const dur = el.duration
        if (Number.isFinite(dur) && dur > 0 && activeMediaKey !== '') {
          setDurationState(previous =>
            (previous.key === activeMediaKey && Math.abs(previous.seconds - dur) < 0.05
              ? previous
              : { key: activeMediaKey, seconds: dur }))
        }
        if (pendingSeekRef.current !== null) {
          const target = pendingSeekRef.current
          pendingSeekRef.current = null
          const clamped = Number.isFinite(dur) && dur > 0
            ? Math.min(target, Math.max(0, dur - 0.05))
            : target
          try { el.currentTime = clamped } catch { /* ignore */ }
          syncHighlightAt(clamped)
        }
      }, [activeMediaKey, syncHighlightAt])

      const seekToSeconds = useCallback(targetSec => {
        if (!Number.isFinite(targetSec) || targetSec < 0) return
        const el = mediaRef.current
        if (el === null || el === undefined) return
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined
        const clamped = dur !== undefined ? Math.min(targetSec, Math.max(0, dur - 0.05)) : targetSec
        if (typeof el.readyState === 'number' && el.readyState === 0) {
          pendingSeekRef.current = targetSec
        }
        try {
          el.currentTime = clamped
        } catch {
          pendingSeekRef.current = targetSec
        }
        syncHighlightAt(clamped)
        if (typeof el.scrollIntoView === 'function') {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) } catch { /* ignore */ }
        }
        try {
          const playResult = typeof el.play === 'function' ? el.play() : undefined
          if (playResult !== undefined && playResult !== null && typeof playResult.catch === 'function') {
            playResult.catch(() => { /* 自动播放被拒或无有效源时静默保留定位进度 */ })
          }
        } catch { /* ignore */ }
      }, [syncHighlightAt])

      const runManualMux = async () => {
        if (muxing || sessionId === '') return
        setMuxing(true)
        setMuxFailureState(null)
        try {
          const result = await apiPost(`sessions/${encodeURIComponent(sessionId)}/mux`, {})
          if (result?.ok === false) {
            setMuxFailureState({
              sessionId,
              reason: result.reason ?? '音视频合成未完成',
              hint: result.hint ?? '原始录像与录音都已完整保留，可在下方分别回放或检查 ffmpeg 配置后重试。',
            })
            return
          }
          setPickedState({
            sessionId,
            name: typeof result?.name === 'string' ? result.name : '',
          })
          notify?.('已合成回放', typeof result?.name === 'string' && result.name !== '' ? result.name : '音视频已合成为单文件回放。', 'ok')
          onChanged?.()
        } catch (failure) {
          setMuxFailureState({
            sessionId,
            reason: failure instanceof Error ? failure.message : String(failure),
            hint: '原始录像与录音都已完整保留，可在下方分别回放或检查设置页中的 ffmpeg 路径后重试。',
          })
        } finally {
          setMuxing(false)
        }
      }

      const loadFullTranscript = async () => {
        if (loadingFullTranscript || sessionId === '') return
        setLoadingFullTranscript(true)
        try {
          const data = await apiGet('transcript', { session: sessionId })
          if (Array.isArray(data?.transcript)) {
            setFullTranscriptState({ sessionId, rows: data.transcript })
          }
        } catch (failure) {
          notify?.('转录没读全', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setLoadingFullTranscript(false)
        }
      }

      const dismissTask = async kind => {
        if (busy !== '') return
        setBusy('dismiss')
        try {
          await apiPost('agent/task', { sessionId: session?.session?.id, kind, action: 'dismiss' })
          onChanged?.()
        } catch (failure) {
          notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy('')
        }
      }
      const dispatchReport = async () => {
        if (reportWaiting || busy !== '') return
        setBusy('report')
        try {
          const result = await apiPost('agent/report', { sessionId: session?.session?.id })
          notify('已让助手写报告', result?.message ?? '产出后会自动出现在这里。', 'ok')
          onChanged?.()
        } catch (failure) {
          notify('派不出去', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy('')
        }
      }
      /** 看完报告还能接着面：续接回面试间（转录、底稿、计时都保留）。 */
      const continueSession = async () => {
        if (busy !== '') return
        setBusy('continue')
        try {
          await apiPost(`sessions/${session?.session?.id}/continue`, {})
          notify('续接上了', '去「面试中」，助手会从上一问接着问。', 'ok')
          onChanged?.()
          props.onGoLive?.()
        } catch (failure) {
          notify('没法续接', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const stats = [
        { key: 'st-asked', label: '提问', value: session?.stats?.asked ?? 0 },
        { key: 'st-answered', label: '回答', value: session?.stats?.answered ?? 0 },
        { key: 'st-cover', label: '考点覆盖', value: `${session?.stats?.checklistProbed ?? 0}/${session?.stats?.checklistTotal ?? 0}` },
        { key: 'st-adj', label: '底稿调整', value: session?.stats?.adjustments ?? 0 },
        { key: 'st-dur', label: '时长', value: formatClock(durationMs) },
      ]

      const activeMuxFailure = muxFailureState !== null && muxFailureState.sessionId === sessionId
        ? muxFailureState
        : null

      return h('div', {
        style: { maxWidth: 840, margin: '0 auto', width: '100%', minWidth: 0 },
      }, [
        h('div', {
          key: 'head',
          style: { display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 16 },
        }, [
          h('div', { key: 'l', style: { minWidth: 0, flex: '1 1 auto' } }, [
            h(Meta, { key: 'e', className: 'iv-tick' }, '评估表'),
            h('div', {
              key: 't',
              style: { ...S.title, marginTop: 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
            }, session?.session?.title ?? '面试报告'),
            h('div', { key: 'm', style: { ...S.row, marginTop: 8 } }, [
              h(Meta, { key: 'd' }, formatClock(durationMs)),
              h(Meta, { key: 'c' }, report !== '' ? `${report.length} 字` : '待生成'),
            ]),
          ]),
          h('div', {
            key: 'acts',
            style: { marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
          }, [
            // 报告不是终点：这场面试还能接着面（AGENTS §6.14）。
            session?.session?.status === 'done'
              ? h('button', {
                key: 'cont',
                style: S.btn(false, busy !== ''),
                disabled: busy !== '',
                title: '续接这场面试：转录、底稿、计时都保留，接着上一问继续',
                onClick: () => { void continueSession() },
              }, busy === 'continue' ? '续接中…' : '续接面试')
              : null,
            report === ''
              ? null
              : h('button', {
                key: 're',
                style: S.btn(false, reportWaiting || busy !== ''),
                disabled: reportWaiting || busy !== '',
                title: '让助手重新写一份',
                onClick: () => { void dispatchReport() },
              }, reportWaiting || busy === 'report' ? '生成中…' : '重新生成'),
          ]),
        ]),

        session?.session?.id && typeof SessionExportBar === 'function'
          ? h('div', { key: 'export-bar', style: { marginBottom: 16 } }, h(SessionExportBar, {
            sessionId: session.session.id,
            sessionTitle: session.session.title,
            notify,
          }))
          : null,
        session?.session?.profileId && typeof ProfileComparePanel === 'function'
          ? h('div', { key: 'report-profile-compare', style: { marginBottom: 16 } }, h(ProfileComparePanel, {
            profileId: session.session.profileId,
            currentSessionId: session.session.id,
            onSelectSession: props.onSelectSession,
          }))
          : null,

        h(AgentTaskRow, {
          key: 'report-task',
          task: reportTask,
          waitingLabel: '助手正在写报告…写好后会自动出现在这里',
          retryLabel: '再派一次',
          onRetry: () => { void dispatchReport() },
          onDismiss: () => { void dismissTask('report') },
          style: { marginTop: 0, marginBottom: 16 },
        }),

        h('div', {
          key: 'stats',
          style: { display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 },
        }, stats.map(row => statTile(row))),

        // ── 内嵌回放器：无录制时不渲染 ──────────────────────────────────
        activeRecording === undefined
          ? null
          : h(Panel, {
            key: 'player',
            tone: 'raised',
            pad: 16,
            style: { marginBottom: 16, minWidth: 0 },
          }, [
            h('div', {
              key: 'phead',
              style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12, minWidth: 0 },
            }, [
              h(Meta, { key: 'lbl' }, currentUiLocale() === 'en' ? t('replay.title') : '现场回放'),
              h(Pill, {
                key: 'kind',
                tone: activeIsMuxed ? 'jade' : activeIsAudio ? 'faint' : 'amber',
              }, activeIsMuxed ? '合成' : activeIsAudio ? '录音' : '录像'),
              h(Meta, {
                key: 'name',
                title: activeRecording.name,
                style: {
                  minWidth: 0, flex: '1 1 120px', overflow: 'hidden', textOverflow: 'ellipsis',
                  textTransform: 'none', letterSpacing: '0.04em',
                },
              }, `${activeRecording.name} · ${formatBytes(activeRecording.bytes)}`),
              playback.canManualMux
                ? h('button', {
                  key: 'mux',
                  type: 'button',
                  disabled: muxing,
                  title: '将摄像头 MP4 画面与录音合成为单文件回放',
                  style: { ...S.btn(false, muxing), padding: '4px 12px', fontSize: TYPE.sub.fontSize, marginLeft: 'auto' },
                  onClick: () => { void runManualMux() },
                }, muxing ? t('replay.muxing') : (currentUiLocale() === 'en' ? t('replay.mux') : '合成回放'))
                : null,
            ]),

            playback.segments.length > 1
              ? h('div', {
                key: 'segs',
                role: 'group',
                'aria-label': '录制分段切换',
                style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
              }, playback.segments.map((seg, index) => {
                const isCurrent = seg.name === activeRecording.name
                const segLabel = formatReportSegmentLabel(seg, index)
                return h('button', {
                  key: `seg-${seg.name}`,
                  type: 'button',
                  'aria-pressed': isCurrent,
                  title: seg.name,
                  className: 'iv-nums',
                  style: {
                    fontFamily: F.mono, fontSize: TYPE.meta.fontSize, lineHeight: 1.5,
                    letterSpacing: '0.06em', padding: '4px 12px', borderRadius: RADIUS.sm,
                    borderWidth: 1, borderStyle: 'solid',
                    borderColor: isCurrent ? TONES.amber.edge : C.ruleSoft,
                    background: isCurrent ? TONES.amber.wash : C.well,
                    color: isCurrent ? C.amber : C.boneDim,
                    cursor: 'pointer',
                  },
                  onClick: () => setPickedState({ sessionId, name: seg.name }),
                }, segLabel)
              }))
              : null,

            activeIsAudio
              ? h('audio', {
                key: `media-${activeRecording.name}`,
                ref: attachMediaRef,
                controls: true,
                preload: 'metadata',
                ...(activeMediaUrl !== undefined ? { src: activeMediaUrl } : {}),
                onLoadedMetadata: handleLoadedMetadata,
                onTimeUpdate: handleTimeUpdate,
                onSeeked: () => {
                  const el = mediaRef.current
                  if (el !== null && el !== undefined) syncHighlightAt(el.currentTime)
                },
                style: { width: '100%', maxWidth: '100%', display: 'block' },
              })
              : h('video', {
                key: `media-${activeRecording.name}`,
                ref: attachMediaRef,
                controls: true,
                preload: 'metadata',
                playsInline: true,
                ...(activeMediaUrl !== undefined ? { src: activeMediaUrl } : {}),
                onLoadedMetadata: handleLoadedMetadata,
                onTimeUpdate: handleTimeUpdate,
                onSeeked: () => {
                  const el = mediaRef.current
                  if (el !== null && el !== undefined) syncHighlightAt(el.currentTime)
                },
                style: {
                  width: '100%', maxWidth: '100%', maxHeight: 420, display: 'block',
                  borderRadius: RADIUS.md, background: C.stage,
                },
              }),

            activeMuxFailure !== null
              ? h('div', {
                key: 'mux-err',
                role: 'alert',
                style: {
                  marginTop: 12, padding: '8px 12px', borderRadius: RADIUS.sm,
                  borderWidth: 1, borderStyle: 'solid', borderColor: TONES.amber.edge,
                  background: TONES.amber.wash,
                },
              }, [
                h('div', { key: 'r', style: { ...TYPE.sub, color: C.amber } }, activeMuxFailure.reason),
                activeMuxFailure.hint !== ''
                  ? h('div', { key: 'h', style: { ...TYPE.sub, color: C.boneFaint, marginTop: 4 } }, activeMuxFailure.hint)
                  : null,
              ])
              : null,
          ]),

        report !== ''
          ? h(Panel, {
            key: 'body',
            tone: 'plain',
            pad: 0,
            style: { padding: '24px 28px', minWidth: 0 },
          }, [
            reportMoments.length > 0
              ? h('div', {
                key: 'moments',
                style: {
                  display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                  marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid ${C.ruleSoft}`,
                },
              }, [
                h(Meta, { key: 'lbl' }, '报告提到的时刻'),
                ...reportMoments.map(moment => {
                  const canJump = activeRecording !== undefined
                  return h('button', {
                    key: `m-${moment.seconds}`,
                    type: 'button',
                    disabled: !canJump,
                    className: 'iv-nums',
                    title: canJump ? `跳转到 ${moment.clock}` : '本场没有可跳转的录音录像',
                    style: {
                      fontFamily: F.mono, fontSize: TYPE.meta.fontSize, lineHeight: 1.5,
                      letterSpacing: '0.06em', padding: '2px 8px', borderRadius: RADIUS.pill,
                      borderWidth: 1, borderStyle: 'solid',
                      borderColor: canJump ? TONES.amber.edge : C.ruleSoft,
                      background: canJump ? TONES.amber.wash : 'transparent',
                      color: canJump ? C.amber : C.boneFaint,
                      cursor: canJump ? 'pointer' : 'not-allowed',
                      opacity: canJump ? 1 : 0.6,
                    },
                    onClick: canJump ? () => seekToSeconds(moment.seconds) : undefined,
                  }, moment.label)
                }),
              ])
              : null,
            h(Markdown, { key: 'md', text: report }),
          ])
          : h('div', { key: 'empty', style: { display: 'flex', flexDirection: 'column', gap: 12 } }, [
            h(Empty, {
              key: 'e',
              title: tooShortForReport ? `这场只有 ${formatClock(durationMs)}` : '还没有报告',
              action: h('button', {
                key: 'go',
                style: S.btn('primary', reportWaiting || busy !== ''),
                disabled: reportWaiting || busy !== '',
                onClick: () => { void dispatchReport() },
              }, reportWaiting || busy === 'report' ? '助手正在写报告…' : tooShortForReport ? '仍然生成' : '让助手写报告'),
            }),
            tooShortForReport
              ? h(Quiet, { key: 'q', tone: 'warn' }, '太短的一场分析不出什么；真需要就点「仍然生成」。')
              : null,
          ]),

        // ── 现场演算板快照：404 或空文本时静默不展示 ────────────────────
        activeScratchpad === null
          ? null
          : h(Panel, {
            key: 'scratchpad',
            tone: 'plain',
            pad: 16,
            style: { marginTop: 16, minWidth: 0 },
          }, [
            h('button', {
              key: 'toggle',
              type: 'button',
              'aria-expanded': scratchpadOpen,
              style: {
                display: 'flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 0,
                background: 'transparent', borderWidth: 0, padding: 0,
                cursor: 'pointer', color: C.bone, fontFamily: F.ui, fontSize: TYPE.body.fontSize, textAlign: 'left',
              },
              onClick: () => setScratchpadOpenState({ sessionId, open: !scratchpadOpen }),
            }, [
              h('span', {
                key: 'chev',
                'aria-hidden': 'true',
                style: {
                  display: 'inline-block', width: 0, height: 0, flex: '0 0 auto',
                  borderLeft: '4.5px solid transparent', borderRight: '4.5px solid transparent',
                  borderTop: `5.5px solid ${C.boneFaint}`,
                  transform: scratchpadOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 160ms var(--iv-ease)',
                },
              }),
              h('span', {
                key: 'title',
                style: { flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
              }, '现场演算板'),
              h(Meta, { key: 'meta' }, `${activeScratchpad.language} · ${activeScratchpad.lines} 行`),
            ]),
            scratchpadOpen
              ? h('div', {
                key: 'code-wrap',
                className: 'iv-well',
                style: {
                  marginTop: 12, padding: '12px 16px', borderRadius: RADIUS.md,
                  overflowX: 'auto', overflowY: 'auto', maxHeight: 420,
                },
              }, h('pre', {
                key: 'pre',
                style: {
                  margin: 0, fontFamily: F.mono, fontSize: TYPE.sub.fontSize,
                  lineHeight: 1.72, color: C.bone, whiteSpace: 'pre', tabSize: 2,
                },
              }, h('code', { key: 'code', style: { fontFamily: F.mono } }, activeScratchpad.text)))
              : null,
          ]),

        // ── 转录时间轴与同步高亮 ─────────────────────────────────────────
        timedTurns.length === 0
          ? null
          : h(Panel, {
            key: 'transcript',
            tone: 'plain',
            pad: 20,
            style: { marginTop: 16, minWidth: 0 },
          }, [
            h('div', {
              key: 'thead',
              style: {
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 8, flexWrap: 'wrap', marginBottom: 12,
              },
            }, [
              h(Meta, { key: 'lbl' }, '对话记录'),
              h(Meta, { key: 'cnt' }, `${session?.transcriptTotal ?? timedTurns.length} 轮`),
            ]),
            session?.transcriptTruncated === true && fullTranscriptRows === null
              ? h('div', {
                key: 'trunc',
                style: {
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 8, flexWrap: 'wrap', padding: '8px 12px', marginBottom: 12,
                  borderRadius: RADIUS.sm, background: C.well, border: `1px solid ${C.ruleSoft}`,
                },
              }, [
                h(Quiet, { key: 'q', style: { padding: 0 } },
                  `当前显示最近 ${timedTurns.length} 条（共 ${session?.transcriptTotal ?? timedTurns.length} 条）`),
                h('button', {
                  key: 'more',
                  type: 'button',
                  disabled: loadingFullTranscript,
                  style: { ...S.btn(false, loadingFullTranscript), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
                  onClick: () => { void loadFullTranscript() },
                }, loadingFullTranscript ? '加载中…' : '加载完整转录'),
              ])
              : null,
            h('div', {
              key: 'tlist',
              style: { maxHeight: 480, overflowY: 'auto', paddingRight: 4 },
            }, timedTurns.map(item => {
              const { row, seqKey, seekSec, seekLabel } = item
              const asked = row.role === 'interviewer'
              const answered = row.role === 'candidate'
              const isCurrent = activeTurnSeq !== null && activeTurnSeq === seqKey
              const canSeek = seekSec !== null && activeRecording !== undefined
              return h('div', {
                key: `turn-${seqKey}`,
                'data-iv-turn-active': isCurrent ? '1' : undefined,
                style: {
                  display: 'flex', gap: 8, alignItems: 'baseline',
                  padding: '8px', borderRadius: isCurrent ? RADIUS.sm : 0,
                  background: isCurrent ? C.accentWash : 'transparent',
                  borderLeft: isCurrent ? `2px solid ${C.amber}` : '2px solid transparent',
                  borderBottom: `1px solid ${C.ruleSoft}`,
                },
              }, [
                canSeek
                  ? h('button', {
                    key: 'seek',
                    type: 'button',
                    className: 'iv-nums',
                    title: `定位到 ${seekLabel}`,
                    style: {
                      flex: '0 0 auto', fontFamily: F.mono, fontSize: TYPE.meta.fontSize, lineHeight: 1.5,
                      letterSpacing: '0.06em', padding: '2px 8px', borderRadius: RADIUS.sm,
                      borderWidth: 1, borderStyle: 'solid',
                      borderColor: isCurrent ? TONES.amber.edge : C.ruleSoft,
                      background: isCurrent ? TONES.amber.wash : C.well,
                      color: isCurrent ? C.amber : C.accent,
                      cursor: 'pointer',
                    },
                    onClick: () => seekToSeconds(seekSec),
                  }, seekLabel)
                  : null,
                h(Meta, {
                  key: 'role',
                  tone: asked ? 'amber' : answered ? 'jade' : undefined,
                  style: { flex: '0 0 auto' },
                }, asked ? '问' : answered ? '答' : '系统'),
                h('span', {
                  key: 'txt',
                  style: {
                    flex: '1 1 auto', minWidth: 0, ...TYPE.sub,
                    color: isCurrent ? C.bone : C.boneDim,
                    wordBreak: 'break-word',
                  },
                }, row.text),
                Number.isFinite(row.ts)
                  ? h(Meta, { key: 'ts', style: { flex: '0 0 auto' } }, formatTime(row.ts))
                  : null,
              ])
            })),
          ]),

        recordings.length === 0
          ? null
          : h('div', { key: 'files', style: { marginTop: 16 } }, [
            h(Meta, { key: 'h', style: { display: 'block', marginBottom: 8 } }, '卷宗材料'),
            h('div', { key: 'l' }, recordings.map(item => {
              const itemMuxed = isReportMuxedRecording(item)
              const itemAudio = isReportAudioRecording(item)
              const itemPlayable = isReportPlayableRecording(item)
              const isCurrent = activeRecording?.name === item.name
              return h('div', {
                key: item.name,
                style: {
                  display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0',
                  borderBottom: `1px solid ${C.ruleSoft}`, minWidth: 0,
                },
              }, [
                h(Pill, {
                  key: 'k',
                  tone: itemMuxed ? 'jade' : itemAudio ? 'faint' : 'amber',
                }, itemMuxed ? '合成' : itemAudio ? '录音' : '录像'),
                itemPlayable && recordings.length > 1
                  ? h('button', {
                    key: 'n',
                    type: 'button',
                    title: isCurrent ? `当前回放：${item.name}` : `切换回放源到 ${item.name}`,
                    style: {
                      flex: '1 1 auto', minWidth: 0, ...TYPE.sub,
                      color: isCurrent ? C.bone : C.boneDim,
                      fontWeight: isCurrent ? 600 : 400,
                      background: 'transparent', borderWidth: 0, padding: 0,
                      textAlign: 'left', cursor: 'pointer', fontFamily: F.ui,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    },
                    onClick: () => setPickedState({ sessionId, name: item.name }),
                  }, item.name)
                  : h('span', {
                    key: 'n',
                    style: {
                      flex: '1 1 auto', minWidth: 0, ...TYPE.sub, color: C.boneDim,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    },
                  }, item.name),
                isCurrent && recordings.length > 1
                  ? h(Meta, { key: 'cur', tone: 'amber' }, '当前')
                  : null,
                h(Meta, { key: 's' }, formatBytes(item.bytes)),
              ])
            })),
          ]),
      ])
    }
