    // ── live interview view ───────────────────────────────────────────────

    /**
     * 非响应式叶子电平表：内部独立跑 rAF 直接更新 18 段 LED 与 PEAK 节点样式。
     *
     * 外观与 `SegmentedMeter` 完全同构，但全程 0 次 React `setState`，
     * 彻底消灭开麦期间 `LiveView` 60–120 fps 全树重渲染风暴。
     *
     * @param {{readLevel?: () => number, active?: boolean}} props
     */
    function LiveSegmentedMeter(props) {
      const { readLevel, active } = props
      const segments = 18
      const barRefs = useRef([])
      const peakRef = useRef(null)
      const lastLitRef = useRef(-1)

      useEffect(() => {
        const paint = lit => {
          if (lit === lastLitRef.current) return
          lastLitRef.current = lit
          const hot = lit >= segments - 2
          for (let index = 0; index < segments; index += 1) {
            const node = barRefs.current[index]
            if (node === null || node === undefined) continue
            const on = index < lit
            const color = index < segments * 0.65 ? C.jade : index < segments * 0.85 ? C.amber : C.tally
            node.style.background = on ? color : C.ink700
            node.style.opacity = on ? '1' : '0.55'
            node.style.boxShadow = on ? `0 0 6px ${color}` : 'none'
          }
          const peakNode = peakRef.current
          if (peakNode !== null && peakNode !== undefined) {
            peakNode.textContent = hot ? 'PEAK' : ''
            peakNode.style.color = hot ? C.tally : C.boneFaint
          }
        }

        if (!active || typeof readLevel !== 'function') {
          paint(0)
          return undefined
        }

        let raf = 0
        const tick = () => {
          const level = readLevel()
          const lit = Math.round(Math.min(1, Math.max(0, level)) * segments)
          paint(lit)
          raf = requestFrame(tick)
        }
        raf = requestFrame(tick)
        return () => {
          cancelFrame(raf)
          paint(0)
        }
      }, [active, readLevel])

      return h('div', {
        style: {
          display: 'flex', gap: 2, alignItems: 'flex-end',
          padding: '4px 7px', borderRadius: 7,
          background: C.well, boxShadow: C.inset,
          border: `1px solid ${C.ruleSoft}`,
        },
      },
        Array.from({ length: segments }, (_, index) => {
          const height = 6 + Math.round((index / segments) * 10)
          return h('span', {
            key: `lms${index}`,
            ref: node => { barRefs.current[index] = node },
            style: {
              width: 4, height: `${height}px`, borderRadius: 1,
              background: C.ink700,
              opacity: 0.55,
              boxShadow: 'none',
              transition: 'background 80ms linear, box-shadow 80ms linear',
            },
          })
        }).concat([
          h('span', {
            key: 'lmpeak',
            ref: peakRef,
            style: {
              marginLeft: 6, fontFamily: F.mono, ...TYPE.nano,
              color: C.boneFaint, letterSpacing: '0.08em',
            },
          }, ''),
        ]))
    }

    const SESSION_SSE_EVENTS = [
      'turn.appended',
      'checklist.updated',
      'session.updated',
      'task.updated',
      'scratchpad.updated',
      'recording.updated',
      'sync.required',
    ]

    /**
     * 订阅单场面试的 SSE 实时事件流（`/interviewer/api/sessions/<id>/events`）。
     *
     * - 内部不持有 React state，空闲期（含服务端心跳注释帧）0 次重渲染；
     * - 断线按 1s → 2s → 4s → 8s → 15s 指数退避重连，重连携带 `lastEventId` 游标；
     * - 环境无 `EventSource`（SSR / 渲染探针）或静态假数据预览无后端时静默退化为原轮询；
     * - 连接状态变化时通过 `handlers.onRealtime(connected)` 通知外层面板。
     *
     * @param {string|undefined} sessionId
     * @param {{
     *   onEvent?: (eventType: string, payload: any) => void,
     *   onTurnAppended?: (turn: object, payload: any) => void,
     *   onRecordingUpdated?: (payload: any) => void,
     *   onRealtime?: (connected: boolean) => void,
     * }} handlers
     */
    function useSessionEvents(sessionId, handlers) {
      const handlersRef = useRef(handlers)
      handlersRef.current = handlers

      useEffect(() => {
        if (typeof sessionId !== 'string' || sessionId === '') return undefined
        const EventSourceCtor = typeof EventSource === 'function'
          ? EventSource
          : (typeof window !== 'undefined' && typeof window.EventSource === 'function' ? window.EventSource : undefined)
        if (typeof EventSourceCtor !== 'function') return undefined
        // 静态预览环境（dev/preview.html 用 __FIXTURES__ 劫持 fetch，无真实 SSE 路由）且未注入测试桩时静默退化。
        if (typeof window !== 'undefined'
          && window.__FIXTURES__ !== undefined
          && /\[native code\]/.test(Function.prototype.toString.call(EventSourceCtor))) {
          return undefined
        }

        let disposed = false
        let source
        let retryTimer
        let retryAttempt = 0
        let connected = false
        let lastEventId

        const reportRealtime = next => {
          if (connected === next) return
          connected = next
          handlersRef.current?.onRealtime?.(next)
        }

        const clearRetry = () => {
          if (retryTimer !== undefined) {
            clearTimeout(retryTimer)
            retryTimer = undefined
          }
        }

        const closeSource = () => {
          if (source !== undefined) {
            const current = source
            source = undefined
            current.onopen = null
            current.onerror = null
            try { current.close() } catch { /* 已关闭 */ }
          }
        }

        const parsePayload = raw => {
          if (typeof raw !== 'string' || raw === '') return undefined
          try {
            return JSON.parse(raw)
          } catch {
            return undefined
          }
        }

        const rememberCursor = (event, payload) => {
          if (typeof event?.lastEventId === 'string' && event.lastEventId !== '') {
            lastEventId = event.lastEventId
          } else if (payload !== null && typeof payload === 'object'
            && Number.isSafeInteger(payload.lastEventId) && payload.lastEventId >= 0) {
            lastEventId = String(payload.lastEventId)
          }
        }

        const scheduleReconnect = () => {
          if (disposed || retryTimer !== undefined) return
          const delay = Math.min(15000, 1000 * (2 ** retryAttempt))
          retryAttempt = Math.min(retryAttempt + 1, 10)
          retryTimer = setTimeout(() => {
            retryTimer = undefined
            connect()
          }, delay)
        }

        const connect = () => {
          if (disposed) return
          clearRetry()
          closeSource()
          const baseUrl = `/interviewer/api/sessions/${encodeURIComponent(sessionId)}/events`
          const url = lastEventId !== undefined
            ? `${baseUrl}?lastEventId=${encodeURIComponent(lastEventId)}`
            : baseUrl
          let instance
          try {
            instance = new EventSourceCtor(url)
          } catch {
            reportRealtime(false)
            scheduleReconnect()
            return
          }
          source = instance

          instance.onopen = () => {
            if (disposed || source !== instance) return
            retryAttempt = 0
            reportRealtime(true)
          }

          if (typeof instance.addEventListener === 'function') {
            instance.addEventListener('connected', event => {
              if (disposed || source !== instance) return
              const payload = parsePayload(event?.data)
              rememberCursor(event, payload)
              retryAttempt = 0
              reportRealtime(true)
            })

            for (const eventType of SESSION_SSE_EVENTS) {
              instance.addEventListener(eventType, event => {
                if (disposed || source !== instance) return
                const payload = parsePayload(event?.data)
                rememberCursor(event, payload)
                if (eventType === 'turn.appended' && payload?.turn !== undefined) {
                  handlersRef.current?.onTurnAppended?.(payload.turn, payload)
                }
                if (eventType === 'recording.updated') {
                  handlersRef.current?.onRecordingUpdated?.(payload)
                }
                handlersRef.current?.onEvent?.(eventType, payload)
              })
            }
          }

          instance.onerror = () => {
            if (disposed || source !== instance) return
            closeSource()
            reportRealtime(false)
            scheduleReconnect()
          }
        }

        connect()

        return () => {
          disposed = true
          clearRetry()
          closeSource()
          reportRealtime(false)
        }
      }, [sessionId])
    }

    /** The live interview view: the stage is the main event. */
    function LiveView(props) {
      const { session, config, onChanged, onRealtime, notify } = props
      const sessionId = session?.session?.id
      const media = useMedia()
      // **面试全程的连续录制**（不是「录一段」）：每 5 秒把一块推到 Host 的
      // 同一个文件里，人在面试中不用管它（AGENTS §6.15）。
      const autoRecorder = useChunkRecorder({
        stream: media.stream,
        sessionId: sessionId ?? '',
      })
      // 服务端识别要**纯音频**：从音视频合流里单独取音轨。
      const audioOnly = useMemo(() => {
        if (media.stream === undefined) return undefined
        const tracks = media.stream.getAudioTracks()
        return tracks.length > 0 ? new MediaStream(tracks) : undefined
      }, [media.stream])
      const audioRecorder = useRecorder(audioOnly)
      // 语音链路：识别走宿主 / 服务端 / 浏览器，播报走模型 / 免密钥自然音 / 浏览器。
      // 4 秒轮询：带 signal 与指纹比对，内容不变绝不触发重渲染。
      const voiceStatus = usePoll(
        signal => apiGet('voice', undefined, { signal }),
        4000,
        [],
        data => (data === undefined ? undefined : JSON.stringify(data)),
      )
      const interviewLanguage = session?.session?.language
      const speechLocale = typeof speechLocaleFor === 'function' ? speechLocaleFor(interviewLanguage) : 'zh-CN'
      const speechConfig = useMemo(() => ({ ...config, sessionId, interviewLanguage }), [config, sessionId, interviewLanguage])
      const tts = useSpeech(voiceStatus.data?.tts, speechConfig)
      const videoRef = useRef(null)
      const [answer, setAnswer] = useState('')
      const [speaking, setSpeaking] = useState(false)
      // 一条按钮走完整条申请链路时的分步反馈。
      const [acquireStage, setAcquireStage] = useState(undefined)
      // 「开始面试」里正在准备设备的中间态（按钮文案要跟着走）。
      const [preparing, setPreparing] = useState(false)
      const lastQuestionRef = useRef('')

      // ── 话轮状态机（docs/TURN-TAKING.md §3）─────────────────────────────
      //
      // 唯一真源在客户端（它拥有麦克风/VAD/TTS 的实时状态）；Host 只持久化
      // 粗粒度会话状态（running/paused），不镜像细粒度话轮相态。
      const status = session?.session?.status
      const running = status === 'running'
      const paused = status === 'paused'
      // 已结束 ≠ 作废：还能续接（见 continueSession / continueBoard）。
      const isDone = status === 'done'
      /** idle | questioning（播报提问）| listening | submitting（反悔窗口）| thinking */
      const [turnPhase, setTurnPhase] = useState('idle')
      const turnPhaseRef = useRef(turnPhase)
      turnPhaseRef.current = turnPhase
      // 自动/手动：本地覆盖立即生效（Live 页快捷切换），异步写 settings（§4.3）。
      const [modeOverride, setModeOverride] = useState(undefined)
      // 自动链路失败只降级**本会话**、不偷改用户设置（§4.4）；恢复要显式再点「自动」。
      const [autoDegraded, setAutoDegraded] = useState(false)
      // 反悔窗口倒计时（§3.2，固定 2s）：{deadline, remaining}。
      const [countdown, setCountdown] = useState(undefined)
      const countdownRef = useRef(undefined)
      countdownRef.current = countdown
      const countdownTimerRef = useRef(undefined)
      // 长沉默的提示/派活结果（§3.3）。
      const [longSilence, setLongSilence] = useState(undefined)
      // thinking 超时或宿主 live 会话已停跑但没收到新提问时的唤醒提示。
      const [thinkingStalled, setThinkingStalled] = useState(undefined)
      const [wakingInterviewer, setWakingInterviewer] = useState(false)
      const thinkingStartedAtRef = useRef(0)
      const wakeAttemptRef = useRef(0)
      // 截断转录按需加载的全量历史缓存。
      const [fullTranscript, setFullTranscript] = useState({ sessionId: undefined, rows: undefined, loading: false })
      // SSE turn.appended 本地即时合并缓冲（按 seq 去重，轮询赶上后自动消解无闪烁）。
      const [sseTurns, setSseTurns] = useState({ sessionId: undefined, rows: [] })
      const sseTurnsRef = useRef(sseTurns)
      sseTurnsRef.current = sseTurns
      // 单场音色与语速覆盖（初值派生自 session.voicePrefs，本地改动立即响应并写回 POST sessions/<id>）。
      const [localVoicePrefs, setLocalVoicePrefs] = useState({ sessionId: undefined, ttsVoice: undefined, ttsRate: undefined })
      const [voiceOptions, setVoiceOptions] = useState([])
      const voiceOptionsRef = useRef(voiceOptions)
      voiceOptionsRef.current = voiceOptions
      const voiceSaveFlightRef = useRef({ busy: false, queued: undefined })
      const answerRef = useRef(answer)
      answerRef.current = answer
      /** 倒计时到点要调「当前这一版」submitAnswer：用 ref，避免定时器拿旧闭包。 */
      const submitRef = useRef(undefined)
      const autoStartTriedRef = useRef(false)
      const spokeRef = useRef(false)
      const speakingRef = useRef(speaking)
      speakingRef.current = speaking
      const ttsRef = useRef(tts)
      ttsRef.current = tts
      const configRef = useRef(config)
      configRef.current = config

      const answerSegmentsRef = useRef([])
      /** 识别到的一句追加进草稿（用户可以改，所以只追加不覆盖）。 */
      const appendRecognized = useCallback((text, meta) => {
        if (typeof text !== 'string' || text.trim() === '') return
        // 每一段都带一份语流原始测量；这一轮回答结束时一起上报。
        if (meta?.segment !== undefined) {
          answerSegmentsRef.current = [...answerSegmentsRef.current, meta.segment]
        }
        setLongSilence(undefined)
        setAnswer(previous => `${previous}${previous.trim() === '' ? '' : ' '}${text.trim()}`)
      }, [])

      const asrMode = voiceStatus.data?.asr?.mode ?? 'browser'
      // 宿主/服务端模式用分段识别（它们只收整段录音）；浏览器模式用 Web Speech。
      const serverAsr = asrMode === 'host' || asrMode === 'server'

      // ── 自动 / 手动（§4）：开关只管「话轮结束判定 + 自动提交」，不管派活 ──
      //
      // manual 下手动点「提交回答」同样唤醒助手（P0 联动在 Host 的
      // appendTurn 里，永远生效）——手动是完整平行主线，不是降级品。
      const answerModeSetting = modeOverride ?? config?.answerMode ?? 'manual'
      const autoDetectWanted = answerModeSetting === 'auto' && !autoDegraded
      // 判定依赖分段识别的 VAD 时间线与「转写完成」信号：浏览器识别下不可用（§4.4）。
      const autoDetectAvailable = serverAsr
      const autoDetectActive = running && !paused && autoDetectWanted && autoDetectAvailable
      const turnEndSilenceMs = Number.isFinite(config?.turnEndSilenceMs) ? config.turnEndSilenceMs : 2000

      /** 取消反悔窗口。reason='edit' = 用户动了草稿：本会话切手动（§3.2）。 */
      const cancelCountdown = useCallback(reason => {
        if (countdownRef.current === undefined) return
        if (countdownTimerRef.current !== undefined) {
          clearInterval(countdownTimerRef.current)
        }
        countdownTimerRef.current = undefined
        setCountdown(undefined)
        if (reason === 'edit') setModeOverride('manual')
        if (turnPhaseRef.current === 'submitting') setTurnPhase('listening')
      }, [])

      /** 卸载清理：不留悬空的倒计时定时器。 */
      useEffect(() => () => {
        if (countdownTimerRef.current !== undefined) {
          clearInterval(countdownTimerRef.current)
        }
      }, [])

      /** 话轮结束判定 → 进 2 秒反悔窗口（自动提交 ≠ 静默发送，§3.2）。 */
      const scheduleCountdown = useCallback(() => {
        if (typeof setInterval !== 'function') return
        if (turnPhaseRef.current !== 'listening') return
        // 空草稿永远不自动提交（那是长沉默的路，不是答完）。
        if (answerRef.current.trim() === '') return
        const deadline = Date.now() + 2000
        setTurnPhase('submitting')
        setCountdown({ deadline, remaining: 2000 })
        countdownTimerRef.current = setInterval(() => {
          const remaining = deadline - Date.now()
          if (remaining <= 0) {
            if (countdownTimerRef.current !== undefined) clearInterval(countdownTimerRef.current)
            countdownTimerRef.current = undefined
            setCountdown(undefined)
            // 走**现有** submitAnswer 同一条路（同一个 service 方法，§6 纪律）。
            void submitRef.current?.(true)
            return
          }
          setCountdown({ deadline, remaining })
        }, 100)
      }, [])

      const webAsr = useAsr(appendRecognized, speechLocale)
      const segmentAsr = useSegmentAsr(appendRecognized, {
        stream: audioOnly,
        sessionId,
        language: interviewLanguage === 'en' ? 'en' : (voiceStatus.data?.asr?.language ?? 'zh'),
        realtime: config?.asrRealtime !== false,
        // 双层静音（§3.1）：450ms 转写分段照旧不动；这里是第二层话轮判定，
        // 共用同一条 VAD 帧时间线。armed/judge 每帧从 ref 读最新值。
        turnEnd: {
          // submitting 期间也要听见「重新开口」（取消倒计时），所以 armed 覆盖它；
          // 与模式无关——长沉默观察在 manual 下也要工作（只提示，不派活）。
          armed: running && !paused && (turnPhase === 'listening' || turnPhase === 'submitting'),
          // 半双工门控：播报提问期间不判定（扬声器回声）；thinking 期间不判定
          // （一次回答只派活一次——新问题到达前，说的话进草稿不自动提交）。
          judge: autoDetectActive && turnPhase === 'listening' && !tts.speaking,
          listen: running && !paused && turnPhase === 'listening',
          // 回声治理：面试官正在播报（questioning 相位或 tts.speaking）时屏蔽转写，
          // 并在退出 echoGuard 时立刻清空残余回声尾巴与跨轮停顿基线。
          echoGuard: running && !paused && (turnPhase === 'questioning' || tts.speaking),
          silenceMs: turnEndSilenceMs,
        },
        onVoiceStart: () => {
          setLongSilence(undefined)
          if (turnPhaseRef.current === 'submitting') cancelCountdown()
        },
        onTurnEnd: () => { scheduleCountdown() },
        onLongSilence: info => {
          // 长沉默 ≠ 答完（§3.3）：auto 派**事实**给助手换小切口重问；
          // manual 只显示提示，不派活。
          const seconds = Number(info?.seconds ?? 0)
          if (!autoDetectActive) {
            setLongSilence({ seconds, dispatched: false })
            return
          }
          void apiPost(`sessions/${sessionId}/silence`, { seconds })
            .then(() => { setLongSilence({ seconds, dispatched: true }) })
            .catch(failure => {
              setLongSilence({ seconds, dispatched: false })
              notify('长沉默没派出去', failure instanceof Error ? failure.message : String(failure), 'error')
            })
        },
      })
      const asr = serverAsr ? segmentAsr : webAsr

      /** 让宿主开始准备它的语音模型（首次要下载）。 */
      const prepareSpeech = useCallback(async () => {
        try {
          const result = await apiPost('voice/prepare', {})
          notify(result.ok === true ? '已开始准备' : '准备没启动', result.reason ?? '', result.ok === true ? 'ok' : 'error')
          voiceStatus.refresh()
        } catch (failure) {
          notify('准备失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, voiceStatus.refresh])

      // 摄像头画面挂到 <video> 上。
      useEffect(() => {
        const element = videoRef.current
        if (element === null || element === undefined) return
        element.srcObject = media.stream ?? null
      }, [media.stream])

      const rawTranscript = session?.transcript ?? []
      const rawTranscriptRef = useRef(rawTranscript)
      rawTranscriptRef.current = rawTranscript

      const sameTurnRow = (a, b) => (
        a?.seq !== undefined && b?.seq !== undefined
          ? a.seq === b.seq
          : a?.ts === b?.ts && a?.role === b?.role && a?.text === b?.text
      )

      useSessionEvents(sessionId, {
        onRealtime,
        onEvent: () => { onChanged?.() },
        onTurnAppended: turn => {
          if (turn === null || typeof turn !== 'object' || typeof turn.text !== 'string') return
          if (rawTranscriptRef.current.some(row => sameTurnRow(row, turn))) return
          const buffered = sseTurnsRef.current.sessionId === sessionId ? sseTurnsRef.current.rows : []
          if (buffered.some(row => sameTurnRow(row, turn))) return
          setSseTurns(previous => {
            const base = previous.sessionId === sessionId ? previous.rows : []
            if (base.some(row => sameTurnRow(row, turn))) return previous
            const pruned = base.filter(row => !rawTranscriptRef.current.some(existing => sameTurnRow(existing, row)))
            return { sessionId, rows: [...pruned, turn] }
          })
        },
        onRecordingUpdated: payload => {
          const action = payload?.action
          if (action === 'muxed') {
            notify('已合成回放录像', undefined, 'ok')
          } else if (action === 'mux-failed') {
            const detail = [payload?.reason, payload?.hint]
              .filter(part => typeof part === 'string' && part.trim() !== '')
              .join(' ')
            notify('回放录像合成失败', detail !== '' ? detail : '原始录像与录音已保留。', 'error')
          }
        },
      })

      const transcript = useMemo(() => {
        if (sseTurns.sessionId !== sessionId || sseTurns.rows.length === 0) return rawTranscript
        const seenSeq = new Set()
        for (const row of rawTranscript) {
          if (row?.seq !== undefined) seenSeq.add(row.seq)
        }
        const extras = sseTurns.rows.filter(row => {
          if (row?.seq !== undefined) {
            if (seenSeq.has(row.seq)) return false
            seenSeq.add(row.seq)
            return true
          }
          return !rawTranscript.some(existing => sameTurnRow(existing, row))
        })
        return extras.length === 0 ? rawTranscript : [...rawTranscript, ...extras]
      }, [rawTranscript, sseTurns, sessionId])

      // ── 单场音色覆盖（CONTRACTS-V1 §3 / WP-31 #3）────────────────────────
      const savedVoicePrefs = session?.session?.voicePrefs ?? session?.voicePrefs
      const savedTtsVoice = typeof savedVoicePrefs?.ttsVoice === 'string' ? savedVoicePrefs.ttsVoice : ''
      const savedTtsRate = Number.isFinite(savedVoicePrefs?.ttsRate)
        ? Math.min(2, Math.max(0.5, Number(savedVoicePrefs.ttsRate)))
        : (Number.isFinite(config?.ttsRate) ? Math.min(2, Math.max(0.5, Number(config.ttsRate))) : 1)
      const activeVoiceOverride = localVoicePrefs.sessionId === sessionId ? localVoicePrefs : undefined
      const currentSessionVoice = activeVoiceOverride?.ttsVoice !== undefined ? activeVoiceOverride.ttsVoice : savedTtsVoice
      const currentSessionRate = activeVoiceOverride?.ttsRate !== undefined ? activeVoiceOverride.ttsRate : savedTtsRate

      const activeTtsModel = String(
        savedVoicePrefs?.ttsModel || voiceStatus.data?.tts?.model || config?.ttsModel || '',
      ).trim()
      const rawTtsProvider = String(
        savedVoicePrefs?.ttsProvider || voiceStatus.data?.tts?.vendor || voiceStatus.data?.tts?.provider || config?.ttsProvider || '',
      ).trim().toLowerCase()
      const activeTtsProvider = rawTtsProvider.startsWith('mimo')
        ? 'mimo'
        : rawTtsProvider.startsWith('minimax')
          ? 'minimax'
          : rawTtsProvider.startsWith('openai')
            ? 'openai'
            : (rawTtsProvider === 'auto' || rawTtsProvider === 'none' || rawTtsProvider === 'browser' ? '' : rawTtsProvider)

      useEffect(() => {
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        let cancelled = false
        void apiGet(
          'voice/voices',
          { model: activeTtsModel, provider: activeTtsProvider },
          controller !== undefined ? { signal: controller.signal } : undefined,
        ).then(result => {
          if (cancelled || controller?.signal?.aborted) return
          const next = Array.isArray(result?.voices) ? result.voices : []
          const cur = voiceOptionsRef.current
          if (cur.length === next.length
            && cur.every((item, idx) => item.id === next[idx]?.id && item.label === next[idx]?.label)) {
            return
          }
          setVoiceOptions(next)
        }).catch(() => {
          // 音色表读取失败不阻塞面试，保留「跟随默认」与已保存音色选项。
        })
        return () => {
          cancelled = true
          try { controller?.abort() } catch { /* 已中止 */ }
        }
      }, [activeTtsModel, activeTtsProvider])

      const flushSessionVoicePrefs = useCallback(async (targetId, patch) => {
        const state = voiceSaveFlightRef.current
        if (state.busy) {
          state.queued = { targetId, patch }
          return
        }
        state.busy = true
        let currentTarget = targetId
        let currentPatch = patch
        try {
          while (currentPatch !== undefined) {
            state.queued = undefined
            await apiPost(`sessions/${currentTarget}`, { voicePrefs: currentPatch })
            onChanged?.()
            if (state.queued !== undefined) {
              currentTarget = state.queued.targetId
              currentPatch = state.queued.patch
            } else {
              currentPatch = undefined
            }
          }
        } catch (failure) {
          notify('音色没存上', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          state.busy = false
        }
      }, [onChanged, notify])

      const updateSessionVoicePrefs = useCallback((nextVoice, nextRate) => {
        if (typeof sessionId !== 'string' || sessionId === '') return
        const cleanVoice = typeof nextVoice === 'string' ? nextVoice.trim() : ''
        const cleanRate = Math.round(Math.min(2, Math.max(0.5, Number.isFinite(nextRate) ? nextRate : 1)) * 20) / 20
        setLocalVoicePrefs({ sessionId, ttsVoice: cleanVoice, ttsRate: cleanRate })
        void flushSessionVoicePrefs(sessionId, { ttsVoice: cleanVoice, ttsRate: cleanRate })
      }, [sessionId, flushSessionVoicePrefs])
      const lastQuestion = useMemo(() => {
        for (let index = transcript.length - 1; index >= 0; index -= 1) {
          if (transcript[index].role === 'interviewer') return transcript[index]
        }
        return undefined
      }, [transcript])
      const lastQuestionKey = lastQuestion === undefined ? '' : `${lastQuestion.ts}|${lastQuestion.text}`

      const questionIndex = useMemo(() => {
        let count = 0
        for (const row of transcript) if (row.role === 'interviewer') count += 1
        return count
      }, [transcript])
      const displayQuestionNo = session?.stats?.asked || questionIndex

      // 挂载 LiveView 或切换 sessionId（首包到达）时：同步将 lastQuestionRef 与 lastSeenQuestionRef
      // 初始化为当前已存在问题的唯一键（`${ts}|${text}`），彻底杜绝切回页面时在 listening 态重播旧问题，
      // 同时允许面试官在新一轮合法重复相同问句。
      const seededSessionIdRef = useRef(undefined)
      const lastSeenQuestionRef = useRef('')
      if (sessionId !== undefined && seededSessionIdRef.current !== sessionId) {
        seededSessionIdRef.current = sessionId
        lastQuestionRef.current = lastQuestionKey
        lastSeenQuestionRef.current = lastQuestionKey
      }
      if (transcript.length === 0 && lastQuestionRef.current !== '') {
        lastQuestionRef.current = ''
        lastSeenQuestionRef.current = ''
      }

      const fullTranscriptLoaded = fullTranscript.sessionId === sessionId && Array.isArray(fullTranscript.rows)
      const shownTranscript = useMemo(() => {
        if (!fullTranscriptLoaded || transcript.length === 0) return transcript
        const history = fullTranscript.rows
        const firstVisible = transcript[0]
        const cutIndex = history.findIndex(row => (
          row.seq !== undefined && firstVisible.seq !== undefined
            ? row.seq === firstVisible.seq
            : row.ts === firstVisible.ts && row.role === firstVisible.role && row.text === firstVisible.text
        ))
        if (cutIndex >= 0) return [...history.slice(0, cutIndex), ...transcript]
        const prefix = history.filter(row => (row.ts ?? 0) < (firstVisible.ts ?? 0))
        return [...prefix, ...transcript]
      }, [fullTranscriptLoaded, fullTranscript.rows, transcript])

      const loadFullTranscript = useCallback(async () => {
        if (typeof sessionId !== 'string' || sessionId === '' || fullTranscript.loading) return
        const targetId = sessionId
        setFullTranscript(previous => ({ ...previous, sessionId: targetId, loading: true }))
        try {
          const result = await apiGet('transcript', { session: targetId })
          if (sessionIdRef.current !== targetId) return
          const rows = Array.isArray(result?.transcript) ? result.transcript : []
          setFullTranscript({ sessionId: targetId, rows, loading: false })
        } catch (failure) {
          if (sessionIdRef.current !== targetId) return
          setFullTranscript(previous => ({ ...previous, loading: false }))
          notify('完整转录没读出来', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [sessionId, fullTranscript.loading, notify])

      /**
       * 最近一轮回答的语流观察。
       *
       * **它从会话状态里读，不从客户端本地攒。** Host 端是唯一算指标的地方，
       * 面板只是显示——这样报告、agent、面板看到的是同一份数字。
       */
      const lastFluency = useMemo(() => {
        for (let index = transcript.length - 1; index >= 0; index -= 1) {
          const row = transcript[index]
          if (row.role === 'candidate' && row.meta?.fluency !== undefined) return row.meta.fluency
        }
        return undefined
      }, [transcript])

      // ── 自动朗读：**面试在跑就开口**（除非用户手动关掉）──────────────────
      //
      // 以前 `speaking` 只能靠点「朗读问题」打开，于是每次刷新 / 继续面试，
      // 面试官就哑了。现在它跟着面试状态走：进入 running 就开（播报没关时），
      // 用户点「关闭朗读」记在本场（`readMutedRef`），暂停/续接不会把它重置。
      useEffect(() => {
        if (!running || paused) return
        if (configRef.current?.ttsProvider === 'none') return
        if (readMutedRef.current === true) return
        setSpeaking(true)
      }, [running, paused, config?.ttsProvider])

      // 新问题自动朗读（可关）。按 `${ts}|${text}` 判重，支持新一轮合法重复相同问句。
      const speakLine = tts.speak
      useEffect(() => {
        if (lastQuestion === undefined || lastQuestionKey === '') return
        if (!speaking) return
        if (lastQuestionKey === lastQuestionRef.current) return
        lastQuestionRef.current = lastQuestionKey
        if (config?.ttsProvider === 'none') return
        // 播不出来要说一次（自动播放被拦、宿主模型没准备好…），不能静默。
        Promise.resolve(speakLine(lastQuestion.text, { rate: currentSessionRate }))
          .then(played => {
            if (played === true || readFailedRef.current === true) return
            readFailedRef.current = true
            notify(
              '这一问没能自动朗读',
              tts.notice ?? '播报链路不可用；问题仍以文字显示，点「朗读问题」可以再试一次。',
              'warn',
            )
          })
          .catch(() => { /* 播报失败不该影响面试 */ })
      }, [lastQuestion, lastQuestionKey, speaking, speakLine, config?.ttsProvider, currentSessionRate, notify, tts.notice])

      /**
       * 提交回答 —— **手动点按钮与自动倒计时走的是这同一个函数**。
       *
       * Host 端 appendTurn 收到 `meta.source:'panel'` 的 candidate 行且会话
       * running 时，会异步派活唤醒助手出下一题（TURN-TAKING §5.1）——
       * 派活与自动/手动开关无关，manual 模式下这条链路同样生效。
       *
       * @param {boolean} [auto] true = 反悔窗口倒计时到点的自动提交
       */
      const submitAnswer = useCallback(async (auto = false) => {
        const text = answer.trim()
        if (text === '') return
        const segments = answerSegmentsRef.current
        try {
          await apiPost(`sessions/${session.session.id}/turn`, {
            role: 'candidate',
            text,
            // 语流只上报**原始测量**：Host 端统一算指标（单一实现）。
            // 判定与语流测量共用同一条 VAD 时间线，自动提交一点数据不少（§3.1）。
            meta: {
              source: 'panel',
              ...(auto === true ? { auto: true } : {}),
              ...(segments.length > 0 ? { fluency: { segments } } : {}),
            },
          })
          answerSegmentsRef.current = []
          setAnswer('')
          setLongSilence(undefined)
          setThinkingStalled(undefined)
          // 助手正在生成下一问：进入 thinking（舞台显示状态，§3.4）。
          setTurnPhase('thinking')
          onChanged()
          if (auto === true) {
            notify('已自动提交', '有补充或修正？接着说或打字，再手动提交一次即可。', 'ok')
          } else {
            notify('回答已记录', undefined, 'ok')
          }
        } catch (failure) {
          notify('没记上', failure instanceof Error ? failure.message : String(failure), 'error')
          if (auto === true) {
            // 自动提交失败：草稿保留 + 本会话降 manual（不写 settings；§4.4）。
            setAutoDegraded(true)
            setTurnPhase('listening')
          }
        }
      }, [answer, session?.session?.id, onChanged, notify])
      // 倒计时定时器到点时调「当前这一版」submitAnswer。
      submitRef.current = submitAnswer

      const copyAnswer = useCallback(async () => {
        const text = answer.trim()
        if (text === '') return
        try {
          await navigator.clipboard.writeText(text)
          notify('已复制', '粘到 DSH 对话框里发给助手。', 'ok')
        } catch {
          notify('复制失败', '浏览器拒绝了剪贴板权限，手动选中文本复制。', 'error')
        }
      }, [answer, notify])

      /**
       * 手动控制**这一场的连续录制**（和开始面试时自动开的是同一条）。
       *
       * 停止不需要「保存」这一步：文件一直在追加，收尾只是把最后一块传完。
       */
      const toggleCapture = useCallback(async () => {
        if (autoRecorder.recording) {
          const result = await autoRecorder.stop()
          captureRef.current.browser = false
          if (result?.name !== undefined) {
            if (result.empty === true) notify('这段录像没录到内容', '设备可能没接通，或者没开几秒就停了。', 'warn')
            else notify('录像已保存', `${result.name}（${formatBytes(result.bytes)}）留在卷宗目录里。`, 'ok')
          }
          onChanged()
          return
        }
        const began = await autoRecorder.start(media.stream)
        captureRef.current.browser = began === true
        if (began !== true) notify('录不了', typeof began === 'string' ? began : '设备没接通。', 'warn')
      }, [autoRecorder, media.stream, onChanged, notify])

      /** Send the recorded clip to the server-side recognizer. */
      const transcribeClip = useCallback(async () => {
        if (audioRecorder.clip === undefined) return
        try {
          // 浏览器只会录 webm/opus，而识别服务要 wav/aiff/flac/m4a/mp3/aac/opus。
          // **先转成 16 kHz 单声道 WAV 再上传**，否则服务端直接 400。
          let dataBase64
          let mimeType = 'audio/wav'
          let filename = 'clip.wav'
          try {
            const arrayBuffer = await audioRecorder.clip.blob.arrayBuffer()
            const decoded = await decodeToMono16k(arrayBuffer)
            dataBase64 = bufferToBase64(encodeWav(decoded.samples, decoded.sampleRate))
          } catch (failure) {
            // 转码失败就退回原始格式——OpenAI 兼容接口接受 webm，
            // 但如果服务端不收，用户会看到明确的报错而不是静默失败。
            dataBase64 = await blobToBase64(audioRecorder.clip.blob)
            mimeType = audioRecorder.clip.mimeType
            filename = 'clip.webm'
            notify('没转成 WAV，按原始格式上传', failure instanceof Error ? failure.message : String(failure))
          }
          const result = await apiPost('asr/transcribe', { dataBase64, mimeType, filename })
          if (result.ok === true) {
            setAnswer(previous => `${previous}${previous.trim() === '' ? '' : ' '}${result.text}`)
            audioRecorder.reset()
            notify('识别完成', '文本已追加到回答草稿，可以改。', 'ok')
          } else {
            notify('识别没成功', (result.warnings ?? []).join(' ') || result.reason || '', 'error')
          }
        } catch (failure) {
          notify('识别失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [audioRecorder, notify])

      // 「开始面试」要先判断宿主摄像头开没开，而 `hostCamera` 在下面才创建
      // （hooks 顺序决定的）。**依赖数组是渲染期求值的**，直接引用会踩 TDZ
      // （`ReferenceError: Cannot access 'hostCamera' before initialization`）；
      // 用 ref 在点击那一刻读最新值。
      const hostCameraRef = useRef(undefined)

      // ── 面试运行时：设备 + 录制 + 朗读，**所有入口只走这一对函数** ────────
      //
      // 之前每个按钮各做各的（开始只开设备、继续只开设备、暂停忘了收录制），
      // 于是「暂停后继续」漏了录制和朗读。现在把这套生命周期收成两个函数，
      // 开始 / 继续 / 续接 / 恢复板 / 暂停 / 结束 / 重置 / 卸载全部走它们。
      const runtimeRef = useRef(false)
      const runtimeEpochRef = useRef(0)
      const pendingRunningRef = useRef(false)
      if (status === 'running') pendingRunningRef.current = false
      // 用户手动关掉朗读：这一场不再自动开口（暂停/续接不重置它）。
      const readMutedRef = useRef(false)
      // 自动朗读失败已经说过一次了（不刷屏）。
      const readFailedRef = useRef(false)
      // 这一轮录制开了哪几路（浏览器 / 宿主）。
      const captureRef = useRef({ browser: false, host: false })
      const sessionIdRef = useRef(session?.session?.id)
      sessionIdRef.current = session?.session?.id
      const mediaApiRef = useRef(media)
      mediaApiRef.current = media
      const autoRecorderRef = useRef(autoRecorder)
      autoRecorderRef.current = autoRecorder

      /**
       * 开录像：**按「谁在出画面」决定录什么。**
       */
      const startAutoCapture = useCallback(async stream => {
        const cfg = configRef.current
        const sid = sessionIdRef.current
        if (typeof sid !== 'string' || sid === '') return
        const wantVideo = cfg?.recordVideo !== false
        const wantAudio = cfg?.recordAudio !== false
        const host = hostCameraRef.current
        const hostRecording = host?.active === true && typeof host.startRecording === 'function'
        if (wantVideo && hostRecording && captureRef.current.host !== true) {
          const ok = await host.startRecording(sid)
          captureRef.current.host = ok === true
          if (ok !== true) notify('宿主录像没开起来', '画面还在，但这一场可能没有视频文件。', 'warn')
        }
        const browserWanted = wantAudio || (wantVideo && !hostRecording)
        if (!browserWanted || captureRef.current.browser === true) return
        const began = await autoRecorderRef.current.start(stream)
        captureRef.current.browser = began === true
        if (began !== true) notify('录制没开起来', typeof began === 'string' ? began : '设备没接通。', 'warn')
      }, [notify])

      /**
       * 收录像：把两路都停掉并落盘（暂停 / 结束 / 重置 / 切会话 / 卸载都会走这里）。
       *
       * **先同步调用 recorder.stop() 等尾块上传**，再由上层释放设备流。
       */
      const stopAutoCapture = useCallback(async targetSessionId => {
        const captured = captureRef.current
        const sid = targetSessionId ?? sessionIdRef.current
        const needBrowserStop = captured.browser === true || autoRecorderRef.current?.recording === true
        const needHostStop = captured.host === true || hostCameraRef.current?.recording === true
        captureRef.current = { browser: false, host: false }
        const saved = []
        if (needBrowserStop) {
          const result = await autoRecorderRef.current.stop()
          if (result?.name !== undefined) {
            if (result.empty === true) notify('这段录像没录到内容', '设备可能没接通，或者没开几秒就停了。', 'warn')
            else saved.push(`${result.name}（${formatBytes(result.bytes)}）`)
          }
        }
        if (needHostStop && typeof sid === 'string' && sid !== '') {
          const result = await hostCameraRef.current?.stopRecording(sid)
          if (typeof result?.name === 'string') saved.push(`${result.name}（${formatBytes(result.bytes)}）`)
        }
        if (saved.length > 0) notify('录像已保存', `${saved.join('、')} 留在本场面试的卷宗目录里。`, 'ok')
      }, [notify])

      /**
       * **进入面试运行时**：接设备 → 开录制 → 开自动朗读。
       *
       * 每一次 `await` 之后核对 `epoch === runtimeEpochRef.current && runtimeRef.current === true`，
       * 若期间已被 `leaveRuntime` 取消则立即清理退出，绝不留下孤儿流或亮着的摄像头灯。
       */
      const enterRuntime = useCallback(async reason => {
        if (runtimeRef.current === true) return undefined
        runtimeRef.current = true
        const epoch = ++runtimeEpochRef.current
        const isCancelled = () => epoch !== runtimeEpochRef.current || runtimeRef.current !== true
        const cleanupCancelled = async () => {
          ttsRef.current.stop()
          try {
            await stopAutoCapture()
          } finally {
            mediaApiRef.current.stop()
            if (hostCameraRef.current?.active === true || mediaRegistry.hostActive) {
              await hostCameraRef.current?.stop()
            }
          }
        }
        let ready
        try {
          const stream = mediaApiRef.current.stream
          const micOk = stream !== undefined && (stream.getAudioTracks?.() ?? []).length > 0
          if (stream === undefined || !micOk) {
            setAcquireStage({ text: '正在准备摄像头与麦克风…' })
            ready = await acquireMediaRef.current?.()
            if (isCancelled()) {
              await cleanupCancelled()
              return undefined
            }
          } else {
            const hasBrowserCam = (stream.getVideoTracks?.() ?? []).length > 0
            const hasHostCam = hostCameraRef.current?.active === true
            ready = {
              mic: true,
              cam: hasBrowserCam || hasHostCam,
              host: hasHostCam,
              stream,
            }
          }
          await startAutoCapture(ready?.stream ?? stream)
          if (isCancelled()) {
            await cleanupCancelled()
            return undefined
          }
          const ttsOff = configRef.current?.ttsProvider === 'none'
          if (!ttsOff && readMutedRef.current !== true) setSpeaking(true)
          return ready
        } catch (error) {
          if (isCancelled()) {
            await cleanupCancelled()
            return undefined
          }
          // 进不了运行时也不能挡住面试（AGENTS §6.3）：如实说，然后继续。
          notify('面试环境没准备好', error instanceof Error ? error.message : String(error), 'warn')
          return ready
        }
      }, [notify, startAutoCapture, stopAutoCapture])

      /**
       * **退出面试运行时**：停朗读 → 停 MediaRecorder 等尾块上传与宿主录像落盘 → 停流与宿主摄像头。
       */
      const leaveRuntime = useCallback(async (reason, targetSessionId = undefined) => {
        runtimeEpochRef.current += 1
        runtimeRef.current = false
        pendingRunningRef.current = false
        ttsRef.current.stop()
        try {
          await stopAutoCapture(targetSessionId)
        } finally {
          mediaApiRef.current.stop()
          if (hostCameraRef.current?.active === true || mediaRegistry.hostActive) {
            await hostCameraRef.current?.stop()
          }
        }
      }, [stopAutoCapture])

      // 状态驱动的那半边走 ref：effect 的依赖里不放函数，避免每次渲染重跑。
      const runtimeApiRef = useRef({ enter: enterRuntime, leave: leaveRuntime })
      runtimeApiRef.current = { enter: enterRuntime, leave: leaveRuntime }

      /**
       * 开始面试：**先把设备准备好，再让面试开始。**
       */
      const startInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/start`, {})
          pendingRunningRef.current = true
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          const ready = await runtimeApiRef.current.enter('start')
          onChanged()
          const micReady = ready?.mic === true
          const camReady = ready?.cam === true || ready?.host === true
          if (ready === undefined || (!micReady && !camReady)) {
            notify('面试开始了', '设备没接上：提问照常、回答用键盘，面试不会中断。', 'warn')
          } else if (micReady && !camReady) {
            notify('面试开始了', '麦克风已接通；摄像头没接上——舞台会给画面留位置，随时可以补。', 'warn')
          } else if (camReady && !micReady) {
            notify('面试开始了', '摄像头已接通；麦克风没接上，回答用键盘。', 'warn')
          } else {
            notify('面试开始了', '摄像头与麦克风已接通。', 'ok')
          }
        } catch (failure) {
          pendingRunningRef.current = false
          notify('没能开始', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      /**
       * 续接一场**已结束**的面试：状态回 running，进入 thinking 相态并接通设备与录制。
       */
      const continueInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/continue`, {})
          pendingRunningRef.current = true
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          await runtimeApiRef.current.enter('continue')
          onChanged()
          notify('续接上了', '助手会从上一问接着问，不会重新开场。', 'ok')
        } catch (failure) {
          pendingRunningRef.current = false
          notify('没法续接', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      const finishInterview = useCallback(async () => {
        // 先开始收录像（同步 stop），再置 done；宿主转码可能要几秒，
        // 不挡「已结束」的响应，保存好后再刷新一次产物列表。
        const stopping = leaveRuntime('finish')
        try {
          await apiPost(`sessions/${session.session.id}/finish`, {})
          onChanged()
          notify('面试已结束', '去「报告」页让助手写分析；录像正在收尾，存好会再提示。', 'ok')
        } catch (failure) {
          notify('没能结束', failure instanceof Error ? failure.message : String(failure), 'error')
        }
        void stopping.finally(() => { onChanged?.() })
      }, [session?.session?.id, onChanged, notify, leaveRuntime])

      // `running` / `paused` / `status` 已在话轮状态机区块里提前定义。
      /**
       * 「有画面」= 流里真的有**视频轨**。
       *
       * **不能只看流存不存在。** 桌面端里常常是「麦克风通了、摄像头没通」，
       * 流照样存在——那时候如果按流判断，舞台会变成一块黑屏，
       * 用户看到的是「画面黑了」，而不是「摄像头没接上」。
       */
      const hasVideo = media.stream !== undefined
        && typeof media.stream.getVideoTracks === 'function'
        && media.stream.getVideoTracks().length > 0
      /**
       * Host 侧的摄像头画面。
       *
       * **桌面端里它是唯一有画面的可能。** 浏览器的 `getUserMedia` 在桌面端
       * 拿不到摄像头（宿主只放行纯音频请求），画面只能由 Host 用 ffmpeg 采。
       *
       * 它和浏览器的摄像头**互斥**——设备是独占的，两边同时开必然有一个失败。
       */
      const hostCamera = useHostCamera()
      // 「开始面试」在点击那一刻读它（见上面的 hostCameraRef 注释）。
      hostCameraRef.current = hostCamera
      const hasHostVideo = hostCamera.active
      /**
       * 宿主画面是不是真的接上了。
       *
       * **MJPEG 握手失败时 `<img>` 会变成一张破图**，而用户看到的是「画面坏了」。
       * 那时应该退回有设计的未接通板，并说清下一步——而不是在舞台中间留一张碎图。
       */
      const [hostVideoFailed, setHostVideoFailed] = useState(false)
      useEffect(() => { setHostVideoFailed(false) }, [hasHostVideo])
      const hasAnyVideo = hasVideo || (hasHostVideo && !hostVideoFailed)

      /**
       * 一条按钮走完整条链路：浏览器麦克风 → 宿主摄像头。
       *
       * **为什么不再让用户去点第二个按钮。** 桌面端里「麦克风成功、摄像头失败」
       * 是常态；兜底路径（宿主采集）既然通，就不该让用户自己发现它。
       *
       * 返回**实际接上了什么**：调用方（开始面试）要用它如实汇报结果，
       * 而不是自己猜「应该接上了」。
       *
       * @returns {Promise<{mic: boolean, cam: boolean, host: boolean}>}
       */
      const acquireMedia = async () => {
        setAcquireStage({ text: '正在申请麦克风…' })
        const stream = await media.start()
        const micOk = (stream?.getAudioTracks?.() ?? []).length > 0
        const camOk = (stream?.getVideoTracks?.() ?? []).length > 0
        if (camOk) {
          setAcquireStage({ text: '✓ 麦克风与摄像头已接入' })
          return { mic: micOk, cam: true, host: false, stream }
        }
        if (!inDesktopHost()) {
          setAcquireStage({ text: micOk ? '✓ 麦克风已接入；摄像头没拿到（可再试一次）' : '麦克风与摄像头都没接上；键盘输入可用。' })
          return { mic: micOk, cam: false, host: false, stream }
        }
        setAcquireStage({ text: `${micOk ? '✓ 麦克风已接入 · ' : ''}摄像头被桌面端挡下，正在尝试宿主采集…` })
        const started = await hostCamera.start()
        setAcquireStage({
          text: `${micOk ? '✓ 麦克风已接入 · ' : ''}${started ? '✓ 摄像头已通过宿主接入' : '摄像头仍未接上（可点「用宿主摄像头」重试）'}`,
        })
        return { mic: micOk, cam: started === true, host: started === true, stream }
      }

      // 手动点「开宿主摄像头」重试成功时，分步文案也要跟着变成成功态。
      useEffect(() => {
        if (!hostCamera.active) return
        setAcquireStage(previous => (previous === undefined ? previous : { text: '✓ 摄像头已通过宿主接入' }))
      }, [hostCamera.active])

      // ── 话轮状态机编排（docs/TURN-TAKING.md §3/§6）──────────────────────

      const acquireMediaRef = useRef(undefined)
      acquireMediaRef.current = acquireMedia
      const resumeArmedRef = useRef(undefined)

      /** 切场次：强制复位运行时（按旧场次收尾录制并释放设备），全量清零本地状态。 */
      const lastSessionIdRef = useRef(sessionId)
      useEffect(() => {
        if (lastSessionIdRef.current === sessionId) return
        const previousSessionId = lastSessionIdRef.current
        lastSessionIdRef.current = sessionId
        if (previousSessionId !== undefined) {
          void runtimeApiRef.current.leave('switch-session', previousSessionId)
        } else {
          runtimeEpochRef.current += 1
          runtimeRef.current = false
          pendingRunningRef.current = false
        }
        resumeArmedRef.current = undefined
        cancelCountdown()
        setAnswer('')
        answerSegmentsRef.current = []
        setLongSilence(undefined)
        setThinkingStalled(undefined)
        wakeAttemptRef.current = 0
        setFullTranscript({ sessionId: undefined, rows: undefined, loading: false })
        setSseTurns({ sessionId: undefined, rows: [] })
        setLocalVoicePrefs({ sessionId: undefined, ttsVoice: undefined, ttsRate: undefined })
        voiceSaveFlightRef.current.queued = undefined
        setAutoDegraded(false)
        setModeOverride(undefined)
        setTurnPhase('idle')
        autoStartTriedRef.current = false
        spokeRef.current = false
        readMutedRef.current = false
        readFailedRef.current = false
        ttsRef.current.stop()
        try { segmentAsr.stop() } catch { /* 没开过 */ }
        try { webAsr.stop() } catch { /* 没开过 */ }
      }, [sessionId, cancelCountdown])

      // 卸载（切页签 / 关面板）：录制要收尾，设备要关灯。
      // 面板层的 GuardDialog 负责先问一句；这里只负责「真的走」。
      useEffect(() => () => { void runtimeApiRef.current.leave('unmount') }, [])

      /**
       * 初始相态推导（§6.6：崩溃/刷新恢复与手动继续走**同一条路**）。
       */
      useEffect(() => {
        if (status !== 'running') {
          if (!pendingRunningRef.current && turnPhaseRef.current !== 'idle') setTurnPhase('idle')
          return
        }
        if (turnPhaseRef.current !== 'idle') return
        const rows = session?.transcript ?? []
        let lastRow
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          if (rows[index].role !== 'system') { lastRow = rows[index]; break }
        }
        // 最后一行是 interviewer 提问 → 直接 listening；否则 thinking 等助手。
        setTurnPhase(lastRow !== undefined && lastRow.role === 'interviewer' ? 'listening' : 'thinking')
      }, [status, session?.transcript])

      /** 新 interviewer turn 到达（轮询发现）→ questioning（§3 状态机）。 */
      useEffect(() => {
        if (lastQuestionKey === '' || lastQuestionKey === lastSeenQuestionRef.current) return
        lastSeenQuestionRef.current = lastQuestionKey
        if (status !== 'running' && !pendingRunningRef.current) return
        spokeRef.current = false
        setLongSilence(undefined)
        setThinkingStalled(undefined)
        setTurnPhase('questioning')
      }, [lastQuestionKey, status])

      /**
       * questioning → listening：**TTS 播报结束才武装判定**（半双工门控）。
       *
       * 当 `tts.speaking` 尚未变为 `true` 但服务端 TTS 请求仍在拉取首包（`tts.loading`）期间，
       * 不按 8s 盲目掐掉 `echoGuard`；只有 `tts` 既不在 `loading` 也不在 `speaking` 时才做超时兜底。
       */
      useEffect(() => {
        if (turnPhase !== 'questioning' || typeof setInterval !== 'function') return undefined
        let idleSince = Date.now()
        const timer = setInterval(() => {
          if (turnPhaseRef.current !== 'questioning') { clearInterval(timer); return }
          if (ttsRef.current.speaking) {
            spokeRef.current = true
            idleSince = Date.now()
            return
          }
          if (ttsRef.current.loading) {
            idleSince = Date.now()
            return
          }
          if (spokeRef.current) {
            clearInterval(timer)
            setTurnPhase('listening')
            return
          }
          const idleWaited = Date.now() - idleSince
          const ttsExpected = speakingRef.current && configRef.current?.ttsProvider !== 'none'
          if (!ttsExpected && idleWaited > 700) {
            clearInterval(timer)
            setTurnPhase('listening')
            return
          }
          if (idleWaited > 8000) {
            clearInterval(timer)
            setTurnPhase('listening')
          }
        }, 250)
        const cap = setTimeout(() => {
          if (turnPhaseRef.current === 'questioning') setTurnPhase('listening')
        }, 120000)
        return () => { clearInterval(timer); clearTimeout(cap) }
      }, [turnPhase])

      /**
       * 暂停（不管从哪条路来：面板按钮 / 助手 interview_pause / 轮询发现）。
       */
      useEffect(() => {
        if (!paused || pendingRunningRef.current) return
        void runtimeApiRef.current.leave('paused')
        cancelCountdown()
        setLongSilence(undefined)
        setThinkingStalled(undefined)
        if (turnPhaseRef.current !== 'idle') setTurnPhase('idle')
        try { segmentAsr.stop() } catch { /* 已停 */ }
        try { webAsr.stop() } catch { /* 已停 */ }
      }, [paused, cancelCountdown])

      /**
       * **不在面试中 → 运行时要退干净。**
       */
      useEffect(() => {
        if (status === 'running' || pendingRunningRef.current) return
        void runtimeApiRef.current.leave(`status:${status}`)
        cancelCountdown()
        setThinkingStalled(undefined)
        if (turnPhaseRef.current !== 'idle') setTurnPhase('idle')
        try { segmentAsr.stop() } catch { /* 没开过 */ }
        try { webAsr.stop() } catch { /* 没开过 */ }
      }, [status, cancelCountdown])

      /**
       * 自动模式下自动开分段识别：判定依赖它，不能让用户开两个开关。
       * 用户手动停过就不偷偷再开（autoStartTriedRef）；出错时如实显示
       * 原因、不无限重试——键盘 + 手动发送照常（§6.3 纪律）。
       */
      useEffect(() => {
        if (!autoDetectActive || turnPhase === 'idle') return
        if (segmentAsr.active) { autoStartTriedRef.current = false; return }
        if (segmentAsr.error !== undefined) return
        if (media.stream === undefined) return
        if (autoStartTriedRef.current) return
        autoStartTriedRef.current = true
        void segmentAsr.start()
      }, [autoDetectActive, turnPhase, segmentAsr.active, segmentAsr.error, media.stream])

      /** 暂停面试：先收录制（要读流），再置状态；设备由状态 effect 收。 */
      const pauseInterview = useCallback(async () => {
        // **先同步开始收尾**：recorder.stop() 要赶在设备被释放之前吐最后一块。
        const stopping = leaveRuntime('pause')
        try {
          await apiPost(`sessions/${session.session.id}/pause`, {})
          cancelCountdown()
          setTurnPhase('idle')
          setLongSilence(undefined)
          try { segmentAsr.stop() } catch { /* 已停 */ }
          try { webAsr.stop() } catch { /* 已停 */ }
          onChanged()
          notify('面试已暂停', '摄像头与麦克风已关闭、计时停走；回来点「继续面试」，助手会带着原上下文接着问。', 'ok')
        } catch (failure) {
          notify('没能暂停', failure instanceof Error ? failure.message : String(failure), 'error')
        }
        void stopping
      }, [session?.session?.id, cancelCountdown, segmentAsr, webAsr, onChanged, notify, leaveRuntime])

      /**
       * 继续面试：Host 端 resumeSession 累计暂停时长并**异步派活唤醒助手**
       * （§6.4）；进入 thinking 相态，媒体 / 录制 / 朗读在用户手势内重新起来。
       */
      const resumeInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/unpause`, {})
          pendingRunningRef.current = true
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          await runtimeApiRef.current.enter('resume')
          onChanged()
          notify('面试继续', '助手正在重新对齐上下文，下一问马上来。', 'ok')
        } catch (failure) {
          pendingRunningRef.current = false
          notify('没能继续', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      /**
       * 最近一条**没被补发成功**的派活失败（§4.4）。
       *
       * 从转录尾部往前扫：ok:true 的 requestId 记入已解决集合，遇到
       * 不在集合里的 ok:false 就是要显示重发按钮的那条。与 Host 的
       * retryAgentDispatch 用同一套判定（单一语义，两处实现同构）。
       */
      const dispatchFailure = useMemo(() => {
        const rows = session?.transcript ?? []
        const resolved = new Set()
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          const row = rows[index]
          const dispatch = row.role === 'system' && row.meta !== undefined && typeof row.meta === 'object'
            ? row.meta.dispatch
            : undefined
          if (dispatch === undefined || typeof dispatch?.requestId !== 'string') continue
          if (dispatch.ok === true) { resolved.add(dispatch.requestId); continue }
          if (dispatch.ok === false && !resolved.has(dispatch.requestId)) return dispatch
        }
        return undefined
      }, [session?.transcript])

      const retryDispatch = useCallback(async () => {
        try {
          const result = await apiPost(`sessions/${session.session.id}/agent-retry`, {})
          if (result?.retried === true) {
            setThinkingStalled(undefined)
            setTurnPhase('thinking')
          }
          notify(
            result?.retried === true ? '已重新发给助手' : '不用重发',
            result?.reason ?? result?.message,
            result?.retried === true ? 'ok' : 'info',
          )
          onChanged()
        } catch (failure) {
          notify('重发失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [session?.session?.id, notify, onChanged])

      // ── thinking 相态防永久卡死：宿主 live 会话已不再 running 或超过 90s 无新提问时自动回退 listening ──
      const liveAgentSnapshot = session?.session?.agents?.live ?? session?.liveAgent
      const liveTaskSnapshot = session?.agentTasks?.live
      const hostLiveSettled = liveAgentSnapshot?.running === false
        || (typeof liveAgentSnapshot?.phase === 'string' && ['settled', 'blocked', 'gone'].includes(liveAgentSnapshot.phase))
        || liveTaskSnapshot?.status === 'failed'
      const hostLiveSettledRef = useRef(false)
      hostLiveSettledRef.current = hostLiveSettled
      const dispatchFailureRef = useRef(undefined)
      dispatchFailureRef.current = dispatchFailure

      useEffect(() => {
        if (turnPhase !== 'thinking' || typeof setInterval !== 'function') {
          thinkingStartedAtRef.current = 0
          return undefined
        }
        const startedAt = Date.now()
        thinkingStartedAtRef.current = startedAt
        const checkStalled = () => {
          if (turnPhaseRef.current !== 'thinking') return
          const elapsed = Date.now() - startedAt
          const failedNow = dispatchFailureRef.current !== undefined
            && (dispatchFailureRef.current.at ?? startedAt) >= startedAt - 1000
          // 留 12s 入队宽限期（与 Host AGENT_TASK_GRACE_MS 对齐），防止刚派活宿主尚未置 running 误判。
          const settledNow = elapsed >= 12000 && hostLiveSettledRef.current === true
          if (failedNow || settledNow || elapsed >= 90000) {
            setTurnPhase('listening')
            setThinkingStalled({ at: Date.now(), reason: failedNow ? 'failed' : settledNow ? 'settled' : 'timeout' })
          }
        }
        const timer = setInterval(checkStalled, 1000)
        return () => clearInterval(timer)
      }, [turnPhase])

      const wakeInterviewer = useCallback(async () => {
        if (typeof sessionId !== 'string' || sessionId === '' || wakingInterviewer) return
        setWakingInterviewer(true)
        try {
          if (dispatchFailure !== undefined) {
            const retried = await apiPost(`sessions/${sessionId}/agent-retry`, {})
            if (retried?.retried === true) {
              setThinkingStalled(undefined)
              setTurnPhase('thinking')
              notify('已重新唤醒面试官', '请稍候，新提问到达后会自动播报。', 'ok')
              onChanged?.()
              return
            }
          }
          const hasAnyDialogue = transcript.some(row => row.role === 'interviewer' || row.role === 'candidate')
          const useStart = !hasAnyDialogue && wakeAttemptRef.current === 0
          wakeAttemptRef.current += 1
          if (useStart) {
            await apiPost('agent/start', { sessionId })
          } else {
            await apiPost('agent/resume', { sessionId, pausedMinutes: 0 })
          }
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          notify('已重新唤醒面试官', '请稍候，新提问到达后会自动播报。', 'ok')
          onChanged?.()
        } catch (failure) {
          notify('唤醒失败', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setWakingInterviewer(false)
        }
      }, [sessionId, wakingInterviewer, dispatchFailure, transcript, notify, onChanged])

      /** Live 页快捷切换（§4.3）：即时生效、写入 settings（下次面试保持）。 */
      const setAnswerMode = useCallback(mode => {
        setModeOverride(mode)
        // 显式切回「自动」= 从降级恢复（恢复自动要用户显式再点，§4.4）。
        if (mode === 'auto') setAutoDegraded(false)
        cancelCountdown()
        void apiPost('settings', { answerMode: mode }).then(() => {
          onChanged?.()
        }).catch(failure => {
          notify('设置没存上', failure instanceof Error ? failure.message : String(failure), 'error')
        })
      }, [cancelCountdown, notify, onChanged])

      /** auto 想要但不可用时的**原因**（失败必须给出路，不许静默降级）。 */
      const autoHint = !autoDetectWanted
        ? undefined
        : autoDegraded
          ? '自动提交失败过一次：本场已降为手动。要恢复就再点一次「自动」。'
          : !serverAsr
            ? '浏览器识别没有话轮结束判定：自动不可用，手动发送照常（识别切到宿主/服务端即可启用）。'
            : segmentAsr.error !== undefined
              ? `分段识别不可用（${segmentAsr.error}）：自动判定暂停，手动发送照常。`
              : undefined

      const reportReady = (session?.report ?? '') !== ''
      // 报告派活后的真实状态（Host 判定）：waiting 转圈、failed 给原因与重试。
      const reportTask = session?.agentTasks?.report
      const reportWaiting = reportTask?.status === 'waiting'
      const durationMs = session?.stats?.durationMs ?? 0
      const tooShortForReport = durationMs > 0 && durationMs < 3 * 60 * 1000
      const dismissTask = async kind => {
        try {
          await apiPost('agent/task', { sessionId, kind, action: 'dismiss' })
          onChanged?.()
        } catch (failure) {
          notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }
      const dispatchReport = async () => {
        if (reportWaiting) return
        try {
          const result = await apiPost('agent/report', { sessionId })
          notify('已让助手写报告', result?.message ?? '产出后会自动出现在「报告」页。', 'ok')
          onChanged?.()
        } catch (failure) {
          notify('派不出去', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }
      const title = session?.session?.title ?? '面试'
      const questionText = lastQuestion?.text

      // 链路名称：面板必须能直接回答「现在到底在用哪条链路」，
      // 而不是只给一个 mode 枚举。
      const asrInfo = voiceStatus.data?.asr
      const ttsInfo = voiceStatus.data?.tts
      const asrLabel = asrMode === 'host'
        ? `宿主语音 · ${asrInfo?.host?.provider?.name ?? asrInfo?.host?.provider?.id ?? '本地模型'}`
        : asrMode === 'server'
          ? `服务端识别 · ${asrInfo?.server?.model ?? 'HTTP'}`
          : asrMode === 'none'
            ? '识别已关闭'
            : '浏览器识别'
      const ttsLabel = ttsInfo?.mode === 'server'
        ? `模型播报 · ${ttsInfo.label ?? ttsInfo.provider ?? ''}`
        : ttsInfo?.mode === 'none'
          ? '播报已关闭'
          : '浏览器音色'
      // Pill 里只放得下**一家的名字**。状态条不是日志，链路的完整理由在 Hint 里。
      const ttsShort = ttsInfo?.mode === 'server'
        ? ({
          mimo: 'MiMo',
          openai: 'OpenAI',
          minimax: 'MiniMax',
          baidu: '百度',
          edge: 'Edge',
          host: '宿主',
        }[ttsInfo.provider] ?? '模型')
        : (ttsInfo?.mode === 'none' ? '关' : '音色')
      const needsPrepare = asrMode === 'host' && asrInfo?.host?.needsPreparation === true

      /**
       * 播一句并给出**真实**结果：播不出来必须说出来，不能静默空操作。
       *
       * **为什么放在 questionText 之后。** 依赖数组在渲染期求值，提前引用
       * 会踩 TDZ——这条被布局闸门抓到过一次（ReferenceError）。
       */
      const trySpeak = useCallback(async text => {
        unlockAudio()
        const played = await tts.speak(text, { rate: currentSessionRate })
        if (played !== true) {
          notify('这轮没播出来', tts.notice ?? '模型与浏览器音色都不可用；问题仍以文字显示。', 'error')
          setSpeaking(false)
        }
        return played
      }, [tts, currentSessionRate, notify])

      /** 「朗读问题」的真实入口：没有问题就播测试音频，并说明是测试。 */
      const speakButton = useCallback(() => {
        if (speaking) {
          // 手动关掉 = 这一场不再自动开口（暂停/续接也不自动开回来）。
          readMutedRef.current = true
          tts.stop()
          setSpeaking(false)
          notify('朗读已关闭', '这一场不再自动朗读；点「朗读问题」可以重新开启。', 'ok')
          return
        }
        readMutedRef.current = false
        readFailedRef.current = false
        setSpeaking(true)
        if (questionText !== undefined) {
          lastQuestionRef.current = lastQuestionKey
          void trySpeak(questionText)
          return
        }
        // 「点了没反应」是最糟的反馈：用户会以为语音功能坏了。
        notify('还没有可朗读的问题', '先播一句测试音频，确认音色与音箱。', 'ok')
        void trySpeak('你好，我是本次面试官。这是一段语音测试。')
      }, [speaking, tts, questionText, trySpeak, notify])

      // 窄容器里**纵向堆叠**：舞台在上、回答在中、控件在下，整页内部滚动。
      //
      // 为什么不是「让右栏变窄」——右栏一窄，控件就挤成两行字，等于把功能
      // 藏起来；而舞台是这一页的主角，窄的时候更该它占满。
      const [liveRef, liveWidth] = useContainerWidth()
      const stacked = liveWidth > 0 && liveWidth < 760

      /** 计时器 + REC 灯。组件在模块作用域，key 由调用点给。 */
      const captureActive = autoRecorder.recording || hostCamera.recording
      const clockProps = absolute => ({
        absolute,
        durationMs: session?.stats?.durationMs ?? 0,
        recording: captureActive,
      })

      // 麦克风是否真的接通：看音轨，不看流存不存在。
      const micOn = media.stream !== undefined
        && typeof media.stream.getAudioTracks === 'function'
        && media.stream.getAudioTracks().length > 0

      /**
       * 提问：**压在画面下缘的下三分之一**。
       *
       * 为什么提问要压在画面上而不是放在旁边的框里——真实线上面试里，
       * 提问是**对面那个人说的**，它和你的人像在同一块画面上。挪进侧栏，
       * 它就变成「界面上的一个字段」，现场感就没了。
       *
       * 没有画面时提问落在舞台下方的带子里（仍然紧贴舞台、仍然吃满左半屏），
       * 免得和「未接通板」上的申请按钮抢地方——那个按钮是权限被拒时唯一的出口。
       */
      const questionRule = h('div', {
        key: 'rule',
        style: {
          display: 'flex', gap: 16, alignItems: 'flex-start',
          borderLeft: `3px solid ${questionText === undefined ? C.rule : C.amber}`,
          paddingLeft: 16,
        },
      }, [
        h('div', { key: 'body', style: { minWidth: 0 } }, [
          // 把等待**演出来**（§3.4）：有状态提示的沉默是自然的，
          // 无提示的沉默是死机。呼吸灯用现有 6s token（iv-breathe）。
          h(Meta, {
            key: 'eyebrow',
            tone: turnPhase === 'thinking' ? 'jade' : questionText === undefined ? undefined : 'amber',
            style: { display: 'block', marginBottom: 8 },
          }, turnPhase === 'thinking'
            ? h('span', { key: 'th', className: 'iv-breathe', style: { display: 'inline-block' } }, '面试官正在思考…')
            : turnPhase === 'questioning'
              ? '正在播报提问'
              : questionText === undefined ? '等待提问' : `第 ${displayQuestionNo} 问`),
          questionText === undefined
            ? h('div', {
              key: 'idle',
              style: { ...TYPE.body, color: C.boneDim },
            }, turnPhase === 'thinking'
              ? '开场白准备中，请稍候。'
              : running
                ? '面试官马上提问。'
                // 旧文案「在 DSH 对话区让助手开始这一轮」描述的是断链的旧设计：
                // 现在开始面试会自动派活开场（§5.1），不需要用户去对话区做任何事。
                : '点「开始面试」，面试官会自动开场。')
            : h('div', {
              key: 'text',
              style: {
                fontFamily: F.display, ...TYPE.display,
                // 窄面板里一句提问会折成三行；22px 的衬线三行会把下三分之一
                // 撑成一堵墙，反而看不见画面。窄的时候降一档，仍然是最亮的元素。
                fontSize: liveWidth > 0 && liveWidth < 820 ? 18 : TYPE.display.fontSize,
                lineHeight: 1.5, color: C.bone,
                letterSpacing: '0.006em',
                maxHeight: hasAnyVideo ? 132 : 200, overflow: 'hidden',
                // thinking 时上一问压暗一点：主角是「面试官正在思考」。
                ...(turnPhase === 'thinking' ? { opacity: 0.72 } : {}),
              },
            }, questionText),
        ]),
      ])

      /** 有画面：压在画面下缘。没有：落在舞台下方的一条带子。 */
      const lowerThird = hasAnyVideo
        ? h('div', {
          key: 'cue',
          style: {
            position: 'absolute', left: 0, right: 0, bottom: 0,
            padding: '64px 28px 22px',
            background: 'linear-gradient(180deg, ' + C.cueTop + ' 0%, ' + C.cueMid + ' 52%, ' + C.cueLow + ' 100%)',
            pointerEvents: 'none',
          },
        }, [questionRule])
        : h('div', {
          key: 'band',
          style: {
            flex: '0 0 auto',
            // 舞台长高时提问带贴底——它就是「压在画面下三分之一」的那条。
            marginTop: 'auto',
            padding: '16px 26px 18px',
            background: C.band,
            borderTop: `1px solid ${C.rule}`,
          },
        }, [questionRule])

      // 宿主画面握手失败的实情要**压过**「已接入」的乐观反馈——
      // 否则右栏写着「✓ 摄像头已通过宿主接入」，舞台上却是一块未接通板。
      // （定义在舞台之前：恢复板也要显示这条分步文案。）
      const acquireText = hostVideoFailed && hostCamera.active
        ? '宿主画面没出帧——重开一次「用宿主摄像头」，或改用浏览器摄像头。'
        : (acquireStage === undefined ? undefined : acquireStage.text)

      /**
       * running 但设备没接 = **恢复态**（§6.6：刷新/崩溃/非意图中断与手动
       * 继续走同一条路）：舞台给「继续面试」板，而不是冷冰冰的申请板。
       *
       * **只在挂载时判定一次**：本次挂载里用户自己点「开始面试」进入
       * running 的，不算中断恢复——那时该显示的还是常规的申请板。
       */
      if (resumeArmedRef.current === undefined && session !== undefined) {
        resumeArmedRef.current = status === 'running' && media.stream === undefined && !hostCamera.active
      }
      const isResumeState = resumeArmedRef.current === true
        && running && media.stream === undefined && !hasHostVideo

      const plateInnerStyle = {
        flex: '1 1 auto', margin: 'auto', width: '100%', maxWidth: 540,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center',
        gap: 16, padding: '28px 30px 24px', textAlign: 'center',
      }

      const plateHeader = [
        h('div', {
          key: 't',
          style: {
            fontFamily: F.display, ...TYPE.title, color: C.bone,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260,
          },
        }, title),
        // 暂停板的计时是**冻结显示**：durationMs 在 Host 端已扣暂停时长。
        h(ClockBadge, { key: 'clock', ...clockProps(false) }),
      ]

      /** 错误框（权限被拒/宿主摄像头失败）：常规板与恢复板**共用**——失败必须给出路（§7）。 */
      const plateErrors = [
        hostCamera.error !== undefined
          ? h('div', {
            key: 'herr',
            style: {
              width: '100%', maxWidth: 460,
              padding: '10px 14px', borderRadius: RADIUS.sm,
              border: `1px solid ${TONES.amber.edge}`,
              background: TONES.amber.wash,
            },
          }, [
            h('div', { key: 't', style: { ...TYPE.sub, color: C.amber, marginBottom: 4 } }, hostCamera.error.text),
            h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, hostCamera.error.action),
          ])
          : null,
        media.error !== undefined
          ? h('div', {
            key: 'err',
            style: {
              width: '100%', maxWidth: 460,
              padding: '10px 14px', borderRadius: RADIUS.sm,
              border: `1px solid ${media.error.kind === 'denied' ? TONES.tally.edge : TONES.amber.edge}`,
              background: media.error.kind === 'denied' ? TONES.tally.wash : TONES.amber.wash,
            },
          }, [
            h('div', {
              key: 't',
              style: { ...TYPE.sub, color: media.error.kind === 'denied' ? C.tally : C.amber, marginBottom: 4 },
            }, media.error.text),
            h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, media.error.action),
          ])
          : null,
        acquireText === undefined
          ? null
          : h(Quiet, { key: 'stage', tone: acquireText.startsWith('✓') ? 'ok' : 'muted' }, acquireText),
      ]

      /** 权限被拒时的「重新检测授权状态」：常规板与恢复板共用。 */
      const permissionRetryButton = media.permission?.camera === 'denied' || media.permission?.microphone === 'denied'
        ? h('button', {
          key: 'retry',
          style: S.btn(false, media.busy),
          onClick: () => { void media.probe().then(() => media.start()) },
        }, '重新检测授权状态')
        : null

      /** 桌面端的第二条路（宿主采集）：常规板与恢复板共用。 */
      const hostCameraButton = inDesktopHost() && !hasAnyVideo
        ? h('button', {
          key: 'host-cam',
          style: S.btn(false, hostCamera.busy),
          onClick: () => { void hostCamera.start() },
        }, hostCamera.busy ? '正在开摄像头…' : (hostCamera.active ? '重连宿主摄像头' : '用宿主摄像头'))
        : null

      /** 暂停板（§6.3）：REC 灭、计时冻结、大按钮「继续面试」+ 次按钮「结束面试」。 */
      const pauseBoard = h('div', { key: 'inner', style: plateInnerStyle }, [
        h(Meta, { key: 'e', tone: 'amber', style: { display: 'block' } }, '面试已暂停'),
        h('div', {
          key: 'hdr',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
          },
        }, plateHeader),
        // 草稿是瞬态物（不做持久化），但**必须说出来**它刷新会丢。
        answer.trim() !== ''
          ? h(Quiet, { key: 'draft', tone: 'warn' }, '有未提交的回答草稿：刷新页面会丢，恢复后可重新口述或粘贴。')
          : null,
        h(Quiet, { key: 'q' }, '摄像头与麦克风已关闭，计时已停走；助手会话留在原地，上下文不丢。'),
        h('div', {
          key: 'act',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
        }, [
          h('button', {
            key: 'resume',
            style: S.btn('primary', false),
            onClick: () => { void resumeInterview() },
          }, '继续面试'),
          h('button', {
            key: 'finish',
            style: S.btn(false, false),
            onClick: () => { void finishInterview() },
          }, '结束面试'),
        ]),
      ])

      /**
       * 恢复板（§6.6）：这场面试还在进行——继续 / 结束。
       *
       * 权限错误框、宿主摄像头按钮、重新检测授权**一个不少**：恢复板在
       * 权限被拒时同样是唯一出口（AGENTS §7），不能因为换了主角就丢出路。
       */
      const resumeBoard = h('div', { key: 'inner', style: plateInnerStyle }, [
        h(Meta, { key: 'e', tone: 'amber', style: { display: 'block' } }, '这场面试还在进行'),
        h('div', {
          key: 'hdr',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
          },
        }, plateHeader),
        h(Quiet, { key: 'q' }, '离开页面时设备已被释放——点「继续面试」重新接通麦克风与摄像头；转录停在原地，键盘输入始终可用。'),
        ...plateErrors,
        h('div', {
          key: 'act',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
        }, [
          h('button', {
            key: 'go',
            style: S.btn('primary', media.busy || preparing),
            onClick: () => {
              unlockAudio()
              void runtimeApiRef.current.enter('resume-board')
            },
          }, media.busy || hostCamera.busy || preparing ? '正在申请…' : '继续面试'),
          hostCameraButton,
          permissionRetryButton,
          h('button', {
            key: 'finish',
            style: S.btn(false, false),
            onClick: () => { void finishInterview() },
          }, '结束面试'),
        ]),
      ])

      /**
       * 续接板：这场面试**已经结束**，但还能接着面。
       *
       * 「结束」不等于「作废」——很多人是聊到一半临时有事，先把数据落定
       * 拿去分析；回来时应该能接着上一轮继续，而不是重开一场
       * （转录、底稿、计时都还在，见 `continueSession`）。
       */
      const continueBoard = h('div', { key: 'inner', style: plateInnerStyle }, [
        h(Meta, { key: 'e', tone: 'jade', style: { display: 'block' } }, '这场面试已经结束'),
        h('div', {
          key: 'hdr',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
          },
        }, plateHeader),
        h(Quiet, { key: 'q' }, '转录、底稿、计时都还在——点「续接面试」从上一问接着问，助手不会重新开场。'),
        ...plateErrors,
        h('div', {
          key: 'act',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
        }, [
          h('button', {
            key: 'go',
            style: S.btn('primary', preparing || media.busy),
            onClick: () => { void continueInterview() },
          }, preparing || media.busy || hostCamera.busy ? '正在准备…' : '续接面试'),
          hostCameraButton,
          permissionRetryButton,
        ]),
      ])

      /**
       * The stage: video when we have it, a designed "standby" plate when we don't.
       *
       * 没接通时它不能是一块黑框：姓名章 + 两圈呼吸环 + 还在跳的电平 + 计时，
       * 让「待机」和「坏了」看起来不一样。
       */
      const stage = h('div', {
        key: 'stage',
        'data-iv-stage': '1',
        style: {
          position: 'relative', minWidth: 0,
          // 有画面时舞台吃满可用高度；没画面时**长高不缩短**（flex-grow 1 / shrink 0）：
          // 高屏上它照样是主位，矮屏上按内容定高、由外层滚动，
          // 未接通板里的按钮永远不会被压没。
          flex: hasAnyVideo ? '1 1 auto' : '1 0 auto',
          minHeight: hasAnyVideo ? 260 : (stacked ? 320 : 360),
          borderRadius: RADIUS.lg, overflow: 'hidden',
          background: C.stage,
          border: `1px solid ${C.ruleSoft}`,
          // 舞台是这一页**最高的东西**：专用的一级 elevation（不是最重的那级——
          // 太重的向下投影会把下面的回答框压住，亮色下还会读成一片脏）。
          boxShadow: C.elevStage,
          display: hasAnyVideo ? 'block' : 'flex',
          flexDirection: hasAnyVideo ? undefined : 'column',
        },
      }, [
        h('video', {
          key: 'v',
          ref: videoRef,
          autoPlay: true,
          muted: true,
          playsInline: true,
          style: {
            width: '100%', height: '100%', objectFit: 'cover',
            transform: 'scaleX(-1)', display: hasVideo ? 'block' : 'none',
          },
        }),
        // Host 侧的摄像头画面：`<img>` 直接吃 multipart/x-mixed-replace 流。
        //
        // **地址上带一个号**：每次开摄像头都换一个，否则浏览器可能沿用上一次的
        // 连接——那条连接早就断了，画面就停在退出前那一帧。
        hasHostVideo && !hostVideoFailed
          ? h('img', {
            key: 'host-v',
            'data-iv-host-video': '1',
            src: `/interviewer/camera/stream?n=${hostCamera.epoch ?? 0}`,
            alt: '摄像头画面',
            // 流接不上就退回未接通板，别把一张破图摆在舞台中间。
            onError: () => setHostVideoFailed(true),
            style: {
              width: '100%', height: '100%', objectFit: 'cover',
              transform: 'scaleX(-1)', display: 'block',
            },
          })
          : null,
        // 面试官：画中画，贴右上角（不改主布局，绝对定位天然被舞台裁切）。
        //
        // 只在**舞台有画面**时出现：未接通板/暂停板/续接板是那个时刻的主角，
        // 一张脸浮在报错板上会读成"坏了还叠一层"（AGENTS §7 的降级纪律）。
        hasAnyVideo && !paused && !isDone && config?.interviewerAvatar !== 'off'
          ? h(AvatarPiP, {
            key: 'avatar',
            phase: turnPhase,
            // 挂哪一份形象：Host 解析过的 id（设置里选的那一份，不存在则默认）。
            avatarId: config?.interviewerStyle,
            // 嘴只跟**音频**走：这是 `useSpeech` 的真实播放状态（浏览器音色时
            // 也是 true，但那时音量恒为 0 → 嘴不动，诚实降级）。
            speaking: tts.speaking === true,
            // **非响应式**音量通道：每帧读，不进 state（AGENTS §11）。
            readLevel: tts.readLevel,
          })
          : null,
        hasAnyVideo
          ? null
          : h('div', {
            key: 'plate',
            'data-iv-plate': '1',
            style: {
              position: 'relative', flex: '1 1 auto',
              display: 'flex', flexDirection: 'column',
              background: 'radial-gradient(circle at 50% 36%, ' + C.plateTop + ' 0%, ' + C.plateMid + ' 62%, ' + C.plateLow + ' 100%)',
            },
          // 暂停板 / 恢复板优先于通用「未接通」板（§6.3/§6.6）：同一个
          // 舞台位、同一套设计语言，只是主角从「申请设备」换成「继续面试」。
          }, paused || isResumeState || isDone
            ? [paused ? pauseBoard : isDone ? continueBoard : resumeBoard]
            : [
            // 板子随舞台长高，内容整体居中；无摄像头且开启面试官形象时中央显示大尺寸面试官，
            // 同时保留设备错误说明与动作按钮在同一列里（权限被拒时的唯一出口）。
            h('div', {
              key: 'inner',
              style: {
                flex: '1 1 auto', margin: 'auto', width: '100%', maxWidth: 540,
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center',
                gap: config?.interviewerAvatar !== 'off' ? 12 : 16,
                padding: config?.interviewerAvatar !== 'off' ? '20px 24px 18px' : '28px 30px 24px',
                textAlign: 'center',
              },
            }, [
              config?.interviewerAvatar !== 'off'
                ? h(AvatarStage, {
                  key: 'stage-avatar',
                  phase: turnPhase,
                  avatarId: config?.interviewerStyle,
                  speaking: tts.speaking === true,
                  readLevel: tts.readLevel,
                  compact: media.error !== undefined || hostCamera.error !== undefined,
                })
                // 关掉面试官形象时退回姓名章待机位；有错误时错误本身是主角，姓名章让位。
                : media.error === undefined
                  ? h('div', {
                    key: 'mono',
                    style: {
                      position: 'relative', width: 92, height: 92, flex: '0 0 auto',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    },
                  }, [
                    h('span', {
                      key: 'r1',
                      className: 'iv-breathe',
                      style: {
                        position: 'absolute', inset: 0,
                        borderRadius: RADIUS.pill, border: `1px solid ${C.rule}`,
                      },
                    }),
                    h('span', {
                      key: 'r2',
                      style: {
                        position: 'absolute', inset: 9, borderRadius: RADIUS.pill,
                        border: `1px solid ${C.ruleSoft}`, background: C.ink850,
                      },
                    }),
                    h('span', {
                      key: 'm',
                      style: { position: 'relative', fontFamily: F.display, ...TYPE.display, color: C.boneDim },
                    }, initialsOf(title)),
                  ])
                  : null,
              h('div', {
                key: 'hdr',
                style: {
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
                },
              }, [
                h('div', {
                  key: 't',
                  style: {
                    fontFamily: F.display, ...TYPE.title, color: C.bone,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260,
                  },
                }, title),
                h(ClockBadge, { key: 'clock', ...clockProps(false) }),
              ]),
              // 电平表：没画面也在跳，证明机器活着（叶子节点独立 rAF，不触发 LiveView 重渲染）。
              media.error === undefined
                ? h('div', {
                  key: 'level',
                  style: { display: 'flex', alignItems: 'center', gap: 10, flex: '0 0 auto' },
                }, [
                  h(Meta, { key: 'l' }, '输入电平'),
                  h(LiveSegmentedMeter, { key: 'm', readLevel: media.readLevel, active: micOn }),
                ])
                : null,
              media.error === undefined && (hostVideoFailed || config?.interviewerAvatar === 'off')
                ? h(Quiet, { key: 'q' }, hostVideoFailed
                  ? '宿主画面没接上——再点一次「关宿主摄像头」重开，或改用浏览器摄像头。'
                  : '摄像头未接通——面试照常进行，键盘输入随时可用')
                : null,
              // **桌面端：浏览器的摄像头是被宿主挡住的，改系统设置没用。**
              // 所以这里说清「还有一条路」——Host 侧用 ffmpeg 直接采。
              hostCamera.error !== undefined
                ? h('div', {
                  key: 'herr',
                  style: {
                    width: '100%', maxWidth: 460,
                    padding: '10px 14px', borderRadius: RADIUS.sm,
                    border: `1px solid ${TONES.amber.edge}`,
                    background: TONES.amber.wash,
                  },
                }, [
                  h('div', { key: 't', style: { ...TYPE.sub, color: C.amber, marginBottom: 4 } }, hostCamera.error.text),
                  h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, hostCamera.error.action),
                ])
                : null,
              // 权限错误说清是谁挡的，以及现在能做什么（AGENTS §7 的红线）。
              media.error !== undefined
                ? h('div', {
                  key: 'err',
                  style: {
                    width: '100%', maxWidth: 460,
                    padding: '10px 14px', borderRadius: RADIUS.sm,
                    border: `1px solid ${media.error.kind === 'denied' ? TONES.tally.edge : TONES.amber.edge}`,
                    background: media.error.kind === 'denied' ? TONES.tally.wash : TONES.amber.wash,
                  },
                }, [
                  h('div', {
                    key: 't',
                    style: { ...TYPE.sub, color: media.error.kind === 'denied' ? C.tally : C.amber, marginBottom: 4 },
                  }, media.error.text),
                  h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, media.error.action),
                ])
                : null,
              h('div', {
                key: 'act',
                style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
              }, [
                // **主按钮就是「开始面试」**：点它会把摄像头与麦克风一起准备好，
                // 再置 running（AGENTS §6.15）——不该让用户先点设备、再点开始。
                h('button', {
                  key: 'start',
                  style: S.btn('primary', preparing || media.busy),
                  title: '开始面试：先接通摄像头与麦克风，再让面试官开场',
                  onClick: () => { void startInterview() },
                }, preparing
                  ? '正在准备…'
                  : media.busy || hostCamera.busy ? '正在申请…' : '开始面试'),
                // 只申请设备（不开始）：权限被拒时的自查出口，永远留着。
                h('button', {
                  key: 'ask',
                  style: S.btn(false, media.busy),
                  title: '只申请设备：用来确认是权限挡着，还是设备坏了',
                  onClick: () => { void acquireMedia() },
                }, media.busy || hostCamera.busy
                  ? '正在申请…'
                  // 麦克风已经通了的时候，这按钮是去**补摄像头**的。
                  : (media.stream !== undefined && !hasVideo ? '补上摄像头' : '申请摄像头与麦克风')),
                // 桌面端的第二条路：让 Host 侧采。摄像头独占，只在没画面时出现。
                inDesktopHost() && !hasAnyVideo
                  ? h('button', {
                    key: 'host-cam',
                    style: S.btn(false, hostCamera.busy),
                    onClick: () => { void hostCamera.start() },
                  }, hostCamera.busy ? '正在开摄像头…' : (hostCamera.active ? '重连宿主摄像头' : '用宿主摄像头'))
                  : null,
                media.permission?.camera === 'denied' || media.permission?.microphone === 'denied'
                  ? h('button', {
                    key: 'retry',
                    style: S.btn(false, media.busy),
                    onClick: () => { void media.probe().then(() => media.start()) },
                  }, '重新检测授权状态')
                  : null,
              ]),
            ]),
          ]),
        // 录制指示灯：只有真正在录的时候才亮。
        captureActive
          ? h('div', { key: 'rec', style: { position: 'absolute', top: 14, left: 16 } }, h(Tally, { on: true }))
          : null,
        // 计时器：有画面时压在右上角；没画面时它进板子的标题行（见上）。
        hasAnyVideo ? h(ClockBadge, { key: 'clock-stage', ...clockProps(true) }) : null,
        lowerThird,
      ])

      /**
       * 右栏状态条：**一条，不是五行说明。**
       *
       * 每项一个 Pill，详情（谁的错、怎么改）在 `Hint` 里点开才看。
       * Pill 的颜色只说明状态：青玉=接通，灰=没接通，琥珀=有情况要处理。
       *
       * 数据驱动（`.map()`）而不是直接调用工厂：数组里的每个元素都要由
       * React 直接拿得到 `key`——手写工厂调用拿不到。
       */

      const micDetail = [
        h('div', { key: 's' }, micOn ? '麦克风已接通。' : '麦克风未接通。'),
        media.error !== undefined && !micOn
          ? h('div', { key: 'e', style: { color: C.amber } }, `${media.error.text}${media.error.action}`)
          : null,
        h('div', { key: 'k', style: { color: C.boneFaint } }, '麦克风不通也能面试：提问照常，回答用键盘。'),
      ]

      const cameraDetail = [
        h('div', { key: 's' }, hasAnyVideo
          ? (hasHostVideo ? '摄像头已接通（宿主采集）。' : '摄像头已接通（浏览器采集）。')
          : '摄像头未接通。'),
        hasAnyVideo
          ? null
          : h('div', { key: 'e' }, hostCamera.error !== undefined
            ? `${hostCamera.error.text}${hostCamera.error.action}`
            : media.error !== undefined
              ? `${media.error.text}${media.error.action}`
              : (inDesktopHost()
                ? '桌面端的浏览器摄像头被宿主挡下——点「用宿主摄像头」让 Host 直接采；也可以用键盘完成面试。'
                : '点「申请摄像头与麦克风」允许后会自动接上；没有画面也能面试，语音提问与文字回答照常。')),
      ]

      const asrDetail = [
        h('div', { key: 'm' }, `现在用：${asrLabel}`),
        asrInfo?.reason !== undefined ? h('div', { key: 'r' }, asrInfo.reason) : null,
        asr.error !== undefined ? h('div', { key: 'e', style: { color: C.amber } }, asr.error) : null,
        needsPrepare && asrInfo?.hint !== undefined
          ? h('div', { key: 'h', style: { color: C.amber } }, asrInfo.hint)
          : null,
        serverAsr && segmentAsr.timing !== undefined
          ? h('div', { key: 't', style: { color: C.jade } },
            `上一段：${segmentAsr.timing.audioSeconds.toFixed(1)}s 音频 → ${segmentAsr.timing.inferenceSeconds.toFixed(2)}s 转写`)
          : null,
        h('div', { key: 'k', style: { color: C.boneFaint } }, '识别不可用时用键盘，面试不会中断。'),
      ]

      const ttsDetail = [
        h('div', { key: 'm' }, `现在用：${ttsLabel}`),
        tts.notice !== undefined ? h('div', { key: 'n', style: { color: C.amber } }, tts.notice) : null,
        h('div', { key: 'k', style: { color: C.boneFaint } }, '播不出来时，问题仍以文字显示。'),
      ]

      // `acquireText`（分步反馈文案）已上移到舞台之前定义——恢复板也要用它。

      const statusRows = [
        { key: 'mic', tone: micOn ? 'jade' : 'faint', label: `${micOn ? '●' : '○'} 麦克风`, title: '麦克风状态与出路', detail: micDetail },
        { key: 'cam', tone: hasAnyVideo ? 'jade' : 'faint', label: `${hasAnyVideo ? '●' : '○'} 摄像头`, title: '摄像头状态与出路', detail: cameraDetail, narrow: true },
        { key: 'asr', tone: asr.error !== undefined ? 'amber' : 'faint', label: `${asr.error === undefined ? '○' : '●'} 识别 ${asrMode === 'host' ? '宿主' : asrMode === 'server' ? '服务端' : asrMode === 'none' ? '关' : '浏览器'}`, title: '识别链路与出路', detail: asrDetail },
        { key: 'tts', tone: tts.notice !== undefined ? 'amber' : 'faint', label: `${tts.notice === undefined ? '○' : '●'} 播报 ${ttsShort}`, title: '播报链路与出路', detail: ttsDetail, narrow: true },
      ]

      const statusStrip = h('div', {
        key: 'status',
        // 2×2 的仪表簇：右栏只有 396px，四个状态一行排不下——
        // 与其让它们自顾自折行，不如排成对齐的两列。
        style: {
          display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8, alignItems: 'center',
        },
      }, statusRows.map(row => h(Hint, {
        key: row.key,
        label: h(Pill, {
          tone: row.tone,
          // 品牌名保留自己的大小写：`MINIMAX` 是代码，`MiniMax` 才是产品。
          ...(row.key === 'tts' ? { style: { textTransform: 'none', letterSpacing: '0.06em' } } : {}),
        }, row.label),
        title: row.title,
        // 右栏在 `overflow: hidden` 的容器里：**右列**的 Pill 只有半栏宽度，
        // 弹层要按那个宽度收窄，否则右边缘会把文字裁掉。
        children: h('div', { style: row.narrow === true ? { width: 150 } : undefined }, row.detail),
      })))

      const mediaButtons = h('div', { key: 'gr', style: S.row }, [
        h('button', {
          key: 'cam',
          style: S.btn(false, false),
          onClick: () => (media.stream === undefined ? void acquireMedia() : void media.stop()),
        }, media.stream === undefined
          ? (media.busy || hostCamera.busy ? '正在申请…' : '开摄像头与麦克风')
          : (hasVideo ? '关摄像头' : '关麦克风')),
        inDesktopHost()
          ? h('button', {
            key: 'host-cam',
            style: S.btn(hasHostVideo ? 'primary' : false, hostCamera.busy),
            onClick: () => (hasHostVideo ? void hostCamera.stop() : void hostCamera.start()),
          }, hasHostVideo ? '关宿主摄像头' : '开宿主摄像头')
          : null,
        config?.recordVideo === false
          ? null
          : hasHostVideo
            ? h('button', {
              key: 'host-rec',
              style: S.btn(hostCamera.recording ? 'tally' : false, false),
              onClick: () => {
                const sid = session?.session?.id ?? ''
                if (hostCamera.recording) {
                  captureRef.current.host = false
                  void hostCamera.stopRecording(sid).then(result => {
                    if (result !== undefined) {
                      notify('录像已存到本机', `${result.name} 留在本场面试的卷宗目录里。`, 'ok')
                      onChanged?.()
                    }
                  })
                } else {
                  void hostCamera.startRecording(sid).then(ok => {
                    if (ok === true) captureRef.current.host = true
                  })
                }
              },
            }, hostCamera.recording ? '停止录制' : '开始录制')
            : h('button', {
              key: 'rec',
              // 连续录制（自动保存）——和开始面试时自动开的是同一条。
              style: S.btn(captureActive ? 'tally' : false, media.stream === undefined || autoRecorder.busy),
              title: captureActive
                ? '停止并收尾（文件一直在写，不需要另外保存）'
                : '开始录制这一场（自动保存到本场卷宗）',
              onClick: () => { void toggleCapture() },
            }, autoRecorder.busy ? '准备中…' : captureActive ? '停止录制' : (hasVideo ? '开始录制' : '开始录音')),
      ])

      const voiceButtons = h('div', { key: 'gr', style: S.row }, [
        config?.recordAudio === false
          ? null
          : h('button', {
            key: 'arec',
            style: S.btn(audioRecorder.recording ? 'tally' : false, media.stream === undefined),
            onClick: () => (audioRecorder.recording ? audioRecorder.stop() : audioRecorder.start()),
          }, audioRecorder.recording ? '停止录音' : '录一段'),
        h('button', {
          key: 'asr',
          style: S.btn(asr.active ? 'tally' : false, !asr.supported),
          onClick: () => (asr.active ? asr.stop() : void asr.start()),
        }, asr.active ? '停止识别' : (serverAsr ? '分段识别' : '语音识别')),
        h('button', {
          key: 'tts',
          style: S.btn(false, !tts.supported),
          onClick: speakButton,
        }, speaking ? '关闭朗读' : '朗读问题'),
        needsPrepare
          ? h('button', { key: 'prep', style: S.btn('primary', false), onClick: prepareSpeech }, '准备语音模型')
          : null,
        audioRecorder.clip !== undefined
          ? h('button', { key: 'trans', style: S.btn('primary', false), onClick: transcribeClip }, '识别这段录音')
          : null,
      ])

      const fluencyLine = lastFluency === undefined
        ? null
        : h('div', {
          key: 'flu',
          title: `长停顿 ${lastFluency.pauseCount} 次（最长 ${(lastFluency.longestPauseMs / 1000).toFixed(1)}s）`
            + ` · 口头语 ${lastFluency.fillerCount} 次 · 重复 ${lastFluency.repeats} 次`
            + ' · 观察值，不是评分',
          style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
        }, [
          h(Meta, { key: 'l' }, '语流'),
          h('span', {
            key: 'v',
            style: { ...TYPE.sub, fontFamily: F.mono, color: C.boneDim, letterSpacing: '0.02em' },
          }, `说 ${(lastFluency.speechMs / 1000).toFixed(1)}s · 停 ${(lastFluency.silenceMs / 1000).toFixed(1)}s · 语速 ${lastFluency.speechRate}`),
        ])

      const controlPanel = h(Panel, {
        key: 'ctrl',
        tone: 'raised',
        pad: 16,
        style: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 12 },
      }, [
        statusStrip,
        h('div', { key: 'hair1', style: { height: 1, background: C.ruleSoft } }),
        h('div', { key: 'g-cam' }, [
          h(Meta, { key: 'l', style: { display: 'block', marginBottom: 6 } }, '画面'),
          mediaButtons,
          // **录制状态必须看得见**：自动录制开没开、有没有报错，
          // 不能等面试结束才发现「什么都没留下」（AGENTS §6.15）。
          h(Quiet, {
            key: 'cap',
            tone: autoRecorder.error !== undefined ? 'warn' : captureActive ? 'ok' : 'muted',
            style: { display: 'block', marginTop: 6 },
          }, autoRecorder.error !== undefined
            ? `录制有问题：${autoRecorder.error}`
            : captureActive
              ? `● 正在录制（${autoRecorder.recording ? '浏览器' : '宿主'}）· 自动存进本场卷宗`
              : (config?.recordVideo === false && config?.recordAudio === false
                ? '录制已在设置里关掉'
                : '未在录制：开始面试会自动开；也可以点上面的「开始录制」')),
        ]),
        h('div', { key: 'g-voice' }, [
          h(Meta, { key: 'l', style: { display: 'block', marginBottom: 6 } }, '声音'),
          voiceButtons,
        ]),
        h('div', { key: 'g-session-voice', 'data-iv-session-voice': '1' }, [
          h('div', {
            key: 'hd',
            style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
          }, [
            h(Meta, { key: 'l' }, '本场声音'),
            h(Meta, { key: 'rv', tone: 'bone' }, `${currentSessionRate.toFixed(2).replace(/\.?0+$/, '')}×`),
          ]),
          h('div', {
            key: 'row',
            style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 },
          }, [
            h('select', {
              key: 'voice',
              'aria-label': '本场音色',
              disabled: sessionId === undefined || sessionId === '',
              value: currentSessionVoice,
              style: {
                ...S.input,
                flex: '1 1 116px',
                minWidth: 0,
                padding: '6px 8px',
                fontSize: TYPE.sub.fontSize,
              },
              onChange: event => { updateSessionVoicePrefs(event.target.value, currentSessionRate) },
            }, [
              h('option', { key: '__default', value: '' },
                (ttsInfo?.voice || config?.ttsVoice)
                  ? `默认 · ${ttsInfo?.voice || config?.ttsVoice}`
                  : '默认音色'),
              ...voiceOptions.map(item => h('option', {
                key: item.id,
                value: item.id,
              }, item.label || item.id)),
              currentSessionVoice !== '' && !voiceOptions.some(item => item.id === currentSessionVoice)
                ? h('option', { key: '__custom', value: currentSessionVoice }, currentSessionVoice)
                : null,
            ]),
            h('input', {
              key: 'rate',
              type: 'range',
              'aria-label': '本场语速',
              title: `本场语速 ${currentSessionRate.toFixed(2)}×（0.5–2.0）`,
              disabled: sessionId === undefined || sessionId === '',
              min: 0.5,
              max: 2,
              step: 0.05,
              value: currentSessionRate,
              style: {
                flex: '1 1 84px',
                minWidth: 64,
                maxWidth: '100%',
                margin: 0,
                accentColor: C.accent,
                cursor: sessionId === undefined || sessionId === '' ? 'not-allowed' : 'pointer',
              },
              onChange: event => {
                const parsed = Number(event.target.value)
                if (!Number.isFinite(parsed)) return
                updateSessionVoicePrefs(currentSessionVoice, parsed)
              },
            }),
          ]),
        ]),
        // 自动/手动总开关（§4.3）：「我现在就想切」是面试进行中的即时需求，
        // 不该去设置页翻三层。开关只管自动判定，不管派活——手动发送同样
        // 唤醒面试官。切换即时生效并写入 settings（下次面试保持）。
        h('div', { key: 'g-mode' }, [
          h(Meta, { key: 'l', style: { display: 'block', marginBottom: 6 } }, '回答节奏'),
          h('div', { key: 'r', style: { ...S.row } }, [
            h('button', {
              key: 'auto',
              'aria-pressed': answerModeSetting === 'auto',
              title: '自动：说完约 2 秒静音后自动提交并唤醒面试官；倒计时内重新开口即取消',
              style: S.btn(answerModeSetting === 'auto' ? 'primary' : false, false),
              onClick: () => setAnswerMode('auto'),
            }, '自动'),
            h('button', {
              key: 'manual',
              'aria-pressed': answerModeSetting === 'manual',
              title: '手动：答完自己点「提交回答」——手动发送同样会唤醒面试官',
              style: S.btn(answerModeSetting === 'manual' ? 'primary' : false, false),
              onClick: () => setAnswerMode('manual'),
            }, '手动'),
            // 判定武装状态一眼可见：armed 才有「说完自动交」。
            autoDetectActive
              ? h(Meta, {
                key: 's',
                tone: segmentAsr.active ? 'jade' : 'amber',
              }, segmentAsr.active
                ? (turnPhase === 'listening' ? '判定武装' : '判定挂起')
                : '识别未开')
              : null,
          ]),
        ]),
        h('div', { key: 'hair2', style: { height: 1, background: C.ruleSoft } }),
        h('div', {
          key: 'meter',
          style: { display: 'flex', alignItems: 'center', gap: 10 },
        }, [
          h(Meta, { key: 'l' }, '输入电平'),
          h('div', { key: 'm', style: { flex: '1 1 auto', minWidth: 0 } },
            h(LiveSegmentedMeter, { readLevel: media.readLevel, active: micOn })),
          segmentAsr.realtime?.active
            ? h(Pill, {
              key: 'rt',
              tone: 'jade',
              style: { alignSelf: 'center', padding: '1px 7px' },
            }, '实时')
            : null,
          h(Meta, { key: 's', tone: asr.active ? 'jade' : undefined }, asr.active ? '识别中' : '待命'),
        ]),
        acquireText === undefined
          ? null
          : h(Quiet, {
            key: 'stage',
            tone: acquireText.startsWith('✓') ? 'ok' : 'muted',
          }, acquireText),
        fluencyLine,
        asr.error !== undefined ? h(Quiet, { key: 'ae', tone: 'warn' }, asr.error) : null,
        // 自动不可用/降级必须**说出来**（§4.4：不许静默换链路，同理不许静默降级）。
        autoHint === undefined ? null : h(Quiet, { key: 'ah', tone: 'warn' }, autoHint),
        // 长沉默（§3.3）：auto 已把事实派给助手；manual 只提示、不派活。
        longSilence === undefined
          ? null
          : h(Quiet, { key: 'ls', tone: 'muted' }, longSilence.dispatched === true
            ? `已沉默约 ${longSilence.seconds} 秒：面试官正在换更小的切口重问。`
            : `已沉默约 ${longSilence.seconds} 秒——可以直接打字说想法，或开口请面试官换个问法。`),
        // 播报回落**说出来**：不静默换链路，也不让人以为听到的是模型。
        tts.notice !== undefined ? h(Quiet, { key: 'tn', tone: 'warn' }, tts.notice) : null,
        asr.interim !== ''
          ? h('div', {
            key: 'ai',
            style: { ...TYPE.sub, color: C.boneFaint, fontStyle: 'italic' },
          }, asr.interim)
          : null,
      ])

      const transcriptPanel = h(Panel, {
        key: 'tr',
        tone: 'raised',
        pad: 16,
        style: stacked
          ? { maxHeight: 420, overflowY: 'auto' }
          : { flex: '1 1 auto', minHeight: 240, overflowY: 'auto' },
      }, [
        h('div', {
          key: 'h',
          style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 },
        }, [
          h(Meta, { key: 't' }, '速记'),
          h(Meta, { key: 'n' }, `${Math.max(session?.transcriptTotal ?? 0, shownTranscript.length)} 轮`),
        ]),
        session?.transcriptTruncated === true && !fullTranscriptLoaded
          ? h('div', {
            key: 'trunc',
            style: {
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
              padding: '6px 10px', marginBottom: 8, borderRadius: RADIUS.sm,
              background: C.well, border: `1px solid ${C.ruleSoft}`,
            },
          }, [
            h(Quiet, { key: 'tq', style: { padding: 0 } },
              `仅显示最近 ${transcript.length} 条（共 ${session?.transcriptTotal ?? transcript.length} 条）`),
            h('button', {
              key: 'tbtn',
              type: 'button',
              disabled: fullTranscript.loading,
              style: { ...S.btn(false, fullTranscript.loading), padding: '4px 10px', fontSize: TYPE.sub.fontSize },
              onClick: () => { void loadFullTranscript() },
            }, fullTranscript.loading ? '正在加载…' : '加载完整历史转录'),
          ])
          : null,
        shownTranscript.length === 0
          // 空速记不能只是一行小字挂在半空的浮起面板里——那会让右栏
          // 「只剩按钮 + 一大片空」，立体感整个塌掉。给一个占满的凹位。
          ? h('div', {
            key: 'e',
            style: {
              flex: '1 1 auto', minHeight: 96, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            },
          }, h(Empty, { key: 'empty', title: '还没有速记' }))
          : h('div', { key: 'l' }, shownTranscript.map((row, index) => {
            const asked = row.role === 'interviewer'
            const answered = row.role === 'candidate'
            return h('div', {
              key: `${row.seq ?? row.ts}-${index}`,
              style: {
                display: 'flex', gap: 10, alignItems: 'baseline', padding: '7px 0',
                borderBottom: `1px solid ${C.ruleSoft}`,
              },
            }, [
              h(Meta, { key: 'r', tone: asked ? 'amber' : answered ? 'jade' : undefined },
                asked ? '问' : answered ? '答' : '系统'),
              h('span', {
                key: 'x',
                style: { flex: '1 1 auto', minWidth: 0, ...TYPE.sub, color: C.boneDim, lineHeight: 1.7 },
              }, row.text),
              h(Meta, { key: 't', style: { flex: '0 0 auto' } }, formatTime(row.ts)),
            ])
          })),
      ])

      const answerCard = h(Panel, {
        key: 'ans',
        tone: 'raised',
        pad: 16,
        style: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 8 },
      }, [
        h('div', {
          key: 'h',
          style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
        }, [
          h(Meta, { key: 'l' }, '我的回答'),
          // 状态 chip 跟着话轮相态走：舞台演出来的等待，这里给出名字。
          h(Meta, {
            key: 's',
            tone: paused ? 'amber' : isDone ? undefined : running ? (turnPhase === 'listening' ? 'jade' : 'amber') : undefined,
          }, paused
            ? '已暂停'
            : isDone
              // 已结束 ≠ 未开始：这一场聊过，只是结束了——答案卡不该把它说成还没开始。
              ? '已结束'
              : !running
                ? '未开始'
                : turnPhase === 'questioning'
                  ? '正在播报提问'
                  : turnPhase === 'listening'
                    ? '请作答'
                    : turnPhase === 'submitting'
                      ? '即将自动提交'
                      : turnPhase === 'thinking'
                        ? '面试官思考中'
                        : '进行中'),
        ]),
        // 反悔窗口（§3.2）：草稿区上沿一条窄倒计时进度条。重新开口自动
        // 取消；点「取消并修改」= 用户意图优先，本会话切手动。
        countdown === undefined
          ? null
          : h('div', { key: 'cd', style: { display: 'flex', flexDirection: 'column', gap: 5 } }, [
            h('div', {
              key: 'bar',
              style: { height: 3, borderRadius: 2, background: C.ruleSoft, overflow: 'hidden' },
            }, h('div', {
              key: 'fill',
              style: {
                height: '100%',
                width: `${Math.max(0, Math.min(100, (countdown.remaining / 2000) * 100))}%`,
                background: C.jade,
                transition: 'width 120ms linear',
              },
            })),
            h('div', { key: 't', style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } }, [
              h(Meta, { key: 'm', tone: 'jade' }, `回答完成，${(Math.max(0, countdown.remaining) / 1000).toFixed(1)} 秒后自动提交`),
              h(Meta, { key: 'h', tone: 'faint' }, '重新开口即取消'),
              h('button', {
                key: 'x',
                style: { ...S.btn(false, false), padding: '3px 10px', marginLeft: 'auto' },
                onClick: () => cancelCountdown('edit'),
              }, '取消并修改'),
            ]),
          ]),
        h('textarea', {
          key: 't',
          style: { ...S.textarea, minHeight: 92 },
          value: answer,
          placeholder: '说话或打字…',
          onChange: event => {
            // 倒计时内打字 = 要修改：取消并本会话切手动（§3.2）。
            if (countdownRef.current !== undefined) cancelCountdown('edit')
            setAnswer(event.target.value)
          },
          onFocus: () => {
            if (countdownRef.current !== undefined) cancelCountdown('edit')
          },
        }),
        // 派活失败必须可见、可重发（§4.4）：回答已落盘不回滚，
        // 重发用原 requestId——宿主幂等去重，不会让助手跑两遍。
        dispatchFailure === undefined
          ? null
          : h('div', {
            key: 'df',
            style: {
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '8px 12px', borderRadius: RADIUS.sm,
              border: `1px solid ${TONES.amber.edge}`,
              background: TONES.amber.wash,
            },
          }, [
            h('div', {
              key: 't',
              style: { ...TYPE.sub, color: C.amber, minWidth: 0, flex: '1 1 auto', lineHeight: 1.6 },
            }, `助手没收到这一轮：${dispatchFailure.error ?? ''}`),
            h('button', {
              key: 'r',
              style: { ...S.btn(false, false), flex: '0 0 auto' },
              title: dispatchFailure.hint ?? '重新发给助手',
              onClick: () => { void retryDispatch() },
            }, '重新发给助手'),
          ]),
        thinkingStalled !== undefined && running && !paused
          ? h('div', {
            key: 'wake',
            style: {
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '8px 12px', borderRadius: RADIUS.sm,
              border: `1px solid ${TONES.amber.edge}`,
              background: TONES.amber.wash,
            },
          }, [
            h('div', {
              key: 'wt',
              style: { ...TYPE.sub, color: C.amber, minWidth: 0, flex: '1 1 auto', lineHeight: 1.6 },
            }, '暂未收到面试官的新提问，已为你切回可作答状态。'),
            h('button', {
              key: 'wb',
              type: 'button',
              disabled: wakingInterviewer,
              style: { ...S.btn(false, wakingInterviewer), flex: '0 0 auto' },
              onClick: () => { void wakeInterviewer() },
            }, wakingInterviewer ? '正在唤醒…' : '未收到新提问 · 重新唤醒面试官'),
          ])
          : null,
        // 报告派出去之后：loading 由 Host 的 task 状态驱动（成功即消失，
        // 失败/超时带原因与下一步），客户端不自己计时——没有终点的转圈是假活。
        h(AgentTaskRow, {
          key: 'report-task',
          task: reportTask,
          waitingLabel: '助手正在写报告…写好后会自动出现在「报告」页',
          retryLabel: '再派一次',
          onRetry: () => { void dispatchReport() },
          onDismiss: () => { void dismissTask('report') },
        }),
        h('div', { key: 'a', style: { ...S.row } }, [
          // **手动发送永远在**（§7 纪律：键盘兜底是硬纪律，自动只是叠加）。
          // 但**不在面试中就不收回答**：暂停 / 已结束 / 还没开始时提交，
          // 只会写进一条没有下文的转录——那正是要清理的脏片段。
          h('button', {
            key: 's',
            style: S.btn('primary', answer.trim() === '' || !running),
            title: running
              ? undefined
              : paused
                ? '面试暂停中：先点「继续面试」再作答'
                : isDone
                  ? '这场已结束：点「续接面试」接着面，再提交回答'
                  : '还没开始：点「开始面试」再作答',
            onClick: () => { void submitAnswer(false) },
          }, '提交回答'),
          h('button', { key: 'c', style: S.btn(false, answer.trim() === ''), onClick: copyAnswer }, '复制'),
          h('div', { key: 'sp', style: { marginLeft: 'auto', display: 'flex', gap: 8 } }, [
            // 面板永远保留「暂停」「手动发送」与「结束面试」的物理出口（§3 规则 3）。
            running
              ? h('button', {
                key: 'p',
                style: S.btn(false, false),
                title: '暂停：设备关灯、计时停走；助手会话留在原地，继续时上下文不丢',
                onClick: () => { void pauseInterview() },
              }, '暂停面试')
              : null,
            running
              ? h('button', { key: 'f', style: S.btn(false, false), onClick: () => { void finishInterview() } }, '结束面试')
              : paused
                ? h('button', { key: 'rs', style: S.btn('primary', false), onClick: () => { void resumeInterview() } }, '继续面试')
                : isDone
                  // 已结束：接着面，而不是重开一场（转录/底稿/计时都还在）。
                  ? h('button', {
                    key: 'cs',
                    style: S.btn('primary', preparing),
                    title: '续接：从上一问接着问，中断的时间不算面试时长',
                    onClick: () => { void continueInterview() },
                  }, preparing ? '正在准备…' : '续接面试')
                  : h('button', {
                    key: 'st',
                    style: S.btn('primary', preparing || media.busy),
                    title: '开始面试：先接通摄像头与麦克风，再让面试官开场',
                    onClick: () => { void startInterview() },
                  }, preparing ? '正在准备…' : '开始面试'),
            !running && !paused && !reportReady
              ? h('button', {
                key: 'report',
                style: S.btn(tooShortForReport ? false : 'primary', reportWaiting),
                title: reportWaiting
                  ? '助手正在写，写好后会自动出现在「报告」页'
                  : tooShortForReport
                    ? '这场太短，报告分析不出什么；真需要可以让助手在对话里写'
                    : '让助手写事后分析报告',
                onClick: () => { void dispatchReport() },
              }, reportWaiting ? '助手正在写报告…' : tooShortForReport ? '太短，仍可生成' : '生成事后报告')
              : null,
          ]),
        ]),
      ])

      return h('div', {
        ref: liveRef,
        'data-iv-live': '1',
        style: {
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          flex: '1 1 auto',
          minWidth: 0,
          minHeight: 0,
          overflow: 'hidden',
        },
      }, [
        h('div', {
          key: 'layout',
          style: stacked
            // 窄：一列，舞台在上、控件在下，整页内部滚。
            ? { display: 'flex', flexDirection: 'column', gap: 14, flex: '1 1 auto', minWidth: 0, minHeight: 0, overflowY: 'auto' }
            // 宽：左右两栏。**内容放不下时整块可滚**（高度不够时总有路走），
            // 但舞台有 minHeight，不会被压成一条。
            : { display: 'flex', gap: 16, flex: '1 1 auto', minWidth: 0, minHeight: 0, overflowY: 'auto' },
        }, [
          // ── 左：舞台 + 回答 ────────────────────────────────────────────
          h('div', {
            key: 'left',
            style: {
              flex: stacked ? '0 0 auto' : '1 1 auto',
              minWidth: 0,
              display: 'flex', flexDirection: 'column', gap: 14,
            },
          }, [stage, answerCard]),

          // ── 右：状态条 + 控件 + 速记 ──────────────────────────────────
          h('div', {
            key: 'rail',
            'data-iv-rail': '1',
            style: stacked
              ? { flex: '0 0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }
              // 宽：右栏**按比例让位**。舞台才是这一页的主角——以前这里写死 396px，
              // 宿主侧边栏一展开，被压扁的永远是视频区，而控件区一寸不让。
              // 现在：最窄 268（按钮还排得下），最宽 396（宽屏不浪费），中间取 32%。
              : {
                flex: '0 0 auto',
                width: 'clamp(268px, 32%, 396px)',
                display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0,
              },
          }, [controlPanel, transcriptPanel]),
        ]),
        typeof ScratchpadDrawer === 'function'
          ? h(ScratchpadDrawer, {
            key: 'scratchpad',
            sessionId,
            active: Boolean(running && !paused),
          })
          : null,
      ])
    }
