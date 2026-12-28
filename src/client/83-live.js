    // ── live interview view ───────────────────────────────────────────────
    /** The live interview view: the stage is the main event. */
    function LiveView(props) {
      const { session, config, onChanged, notify } = props
      const media = useMedia()
      // **面试全程的连续录制**（不是「录一段」）：每 5 秒把一块推到 Host 的
      // 同一个文件里，人在面试中不用管它（AGENTS §6.15）。
      const autoRecorder = useChunkRecorder({
        stream: media.stream,
        sessionId: session?.session?.id ?? '',
      })
      // 服务端识别要**纯音频**：从音视频合流里单独取音轨。
      const audioOnly = useMemo(() => {
        if (media.stream === undefined) return undefined
        const tracks = media.stream.getAudioTracks()
        return tracks.length > 0 ? new MediaStream(tracks) : undefined
      }, [media.stream])
      const audioRecorder = useRecorder(audioOnly)
      // 语音链路：识别走宿主 / 服务端 / 浏览器，播报走模型 / 免密钥自然音 / 浏览器。
      // 4 秒轮询：宿主模型准备进度要跟着走，但不必抢面试轮询的 1.5 秒。
      const voiceStatus = usePoll(() => apiGet('voice'), 4000, [])
      const tts = useSpeech(voiceStatus.data?.tts, config)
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
      const sessionId = session?.session?.id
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
        if (countdownTimerRef.current !== undefined && typeof window !== 'undefined') {
          window.clearInterval(countdownTimerRef.current)
        }
        countdownTimerRef.current = undefined
        setCountdown(undefined)
        if (reason === 'edit') setModeOverride('manual')
        if (turnPhaseRef.current === 'submitting') setTurnPhase('listening')
      }, [])

      /** 卸载清理：不留悬空的倒计时定时器。 */
      useEffect(() => () => {
        if (countdownTimerRef.current !== undefined && typeof window !== 'undefined') {
          window.clearInterval(countdownTimerRef.current)
        }
      }, [])

      /** 话轮结束判定 → 进 2 秒反悔窗口（自动提交 ≠ 静默发送，§3.2）。 */
      const scheduleCountdown = useCallback(() => {
        if (typeof window === 'undefined') return
        if (turnPhaseRef.current !== 'listening') return
        // 空草稿永远不自动提交（那是长沉默的路，不是答完）。
        if (answerRef.current.trim() === '') return
        const deadline = Date.now() + 2000
        setTurnPhase('submitting')
        setCountdown({ deadline, remaining: 2000 })
        countdownTimerRef.current = window.setInterval(() => {
          const remaining = deadline - Date.now()
          if (remaining <= 0) {
            if (countdownTimerRef.current !== undefined) window.clearInterval(countdownTimerRef.current)
            countdownTimerRef.current = undefined
            setCountdown(undefined)
            // 走**现有** submitAnswer 同一条路（同一个 service 方法，§6 纪律）。
            void submitRef.current?.(true)
            return
          }
          setCountdown({ deadline, remaining })
        }, 100)
      }, [])

      const webAsr = useAsr(appendRecognized)
      const segmentAsr = useSegmentAsr(appendRecognized, {
        language: voiceStatus.data?.asr?.language ?? 'zh',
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
          // 回声治理：面试官正在说（questioning 相位）时，麦克风分段的字节
          // **不送去转写**——否则扬声器里的问题会被写成"候选人的回答"。
          // 只丢字节，不动 VAD 时间线与判定（那条已经是对的，别顺手改）。
          echoGuard: running && !paused && turnPhase === 'questioning',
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

      const transcript = session?.transcript ?? []
      const lastQuestion = useMemo(() => {
        for (let index = transcript.length - 1; index >= 0; index -= 1) {
          if (transcript[index].role === 'interviewer') return transcript[index]
        }
        return undefined
      }, [transcript])

      const questionIndex = useMemo(() => {
        let count = 0
        for (const row of transcript) if (row.role === 'interviewer') count += 1
        return count
      }, [transcript])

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

      // 新问题自动朗读（可关）。
      const speakLine = tts.speak
      useEffect(() => {
        if (lastQuestion === undefined) return
        if (!speaking) return
        if (lastQuestion.text === lastQuestionRef.current) return
        lastQuestionRef.current = lastQuestion.text
        if (config?.ttsProvider === 'none') return
        // 播不出来要说一次（自动播放被拦、宿主模型没准备好…），不能静默。
        Promise.resolve(speakLine(lastQuestion.text, { rate: config?.ttsRate ?? 1 }))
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
      }, [lastQuestion, speaking, speakLine, config?.ttsProvider, config?.ttsRate, notify, tts.notice])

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
       *
       * | 情形 | 录什么 |
       * |---|---|
       * | 浏览器有画面（网页版 / 桌面端放行了摄像头） | 浏览器录整条流（音+视频，一个文件） |
       * | 宿主在出画面（桌面端） | Host 录画面（**静音**）+ 浏览器录麦克风（音频文件） |
       * | 都没有画面 | 只录麦克风（`recordAudio` 开着的话） |
       *
       * 失败**不挡面试**，但要把原因说出来（AGENTS §7）。
       *
       * @param {MediaStream|undefined} stream 刚申请到的流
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
       * 收录像：把两路都停掉并落盘（暂停 / 结束 / 重置 / 卸载都会走这里）。
       *
       * **先同步调用 recorder.stop()**，再等上传与宿主转码——设备随后被释放，
       * 晚一步就吐不出最后一块数据了。
       */
      const stopAutoCapture = useCallback(async () => {
        const captured = captureRef.current
        const sid = sessionIdRef.current
        captureRef.current = { browser: false, host: false }
        const saved = []
        if (captured.browser === true) {
          const result = await autoRecorderRef.current.stop()
          if (result?.name !== undefined) {
            if (result.empty === true) notify('这段录像没录到内容', '设备可能没接通，或者没开几秒就停了。', 'warn')
            else saved.push(`${result.name}（${formatBytes(result.bytes)}）`)
          }
        }
        if (captured.host === true && typeof sid === 'string' && sid !== '') {
          const result = await hostCameraRef.current?.stopRecording(sid)
          if (typeof result?.name === 'string') saved.push(`${result.name}（${formatBytes(result.bytes)}）`)
        }
        if (saved.length > 0) notify('录像已保存', `${saved.join('、')} 留在本场面试的卷宗目录里。`, 'ok')
      }, [notify])

      /**
       * **进入面试运行时**：接设备 → 开录制 → 开自动朗读。
       *
       * @param {string} reason 哪扇门进来的（start / resume / continue / resume-board）
       * @returns {Promise<{mic: boolean, cam: boolean, host: boolean}|undefined>}
       */
      const enterRuntime = useCallback(async reason => {
        if (runtimeRef.current === true) return undefined
        runtimeRef.current = true
        let ready
        try {
          const stream = mediaApiRef.current.stream
          const micOk = stream !== undefined && (stream.getAudioTracks?.() ?? []).length > 0
          if (stream === undefined || !micOk) {
            setAcquireStage({ text: '正在准备摄像头与麦克风…' })
            ready = await acquireMediaRef.current?.()
          } else {
            ready = {
              mic: true,
              cam: (stream.getVideoTracks?.() ?? []).length > 0,
              host: hostCameraRef.current?.active === true,
            }
          }
          await startAutoCapture(ready?.stream ?? stream)
          const ttsOff = configRef.current?.ttsProvider === 'none'
          if (!ttsOff && readMutedRef.current !== true) setSpeaking(true)
          return ready
        } catch (error) {
          // 进不了运行时也不能挡住面试（AGENTS §6.3）：如实说，然后继续。
          notify('面试环境没准备好', error instanceof Error ? error.message : String(error), 'warn')
          return ready
        }
      }, [notify, startAutoCapture])

      /**
       * **退出面试运行时**：停录制 → 停设备 → 停朗读。
       *
       * 反向顺序很关键：先收录制（还要读流），再释放设备。
       */
      const leaveRuntime = useCallback(async reason => {
        runtimeRef.current = false
        ttsRef.current.stop()
        await stopAutoCapture()
        const current = mediaApiRef.current
        if (current.stream !== undefined) current.stop()
        if (hostCameraRef.current?.active === true) void hostCameraRef.current.stop()
      }, [stopAutoCapture])

      // 状态驱动的那半边走 ref：effect 的依赖里不放函数，避免每次渲染重跑。
      const runtimeApiRef = useRef({ enter: enterRuntime, leave: leaveRuntime })
      runtimeApiRef.current = { enter: enterRuntime, leave: leaveRuntime }

      /**
       * 开始面试：**先把设备准备好，再让面试开始。**
       *
       * 用户点「开始面试」时只有一个念头：开始。旧实现只 POST /start——
       * 进到面试间却是一片「未接通板」，摄像头、麦克风一个都没申请。
       * 顺序应该反过来：此刻正是用户手势（权限窗唯一能弹出来的时机），
       * 先接通麦克风（桌面端再加上宿主摄像头），再置 running。
       *
       * **设备失败不挡面试**（AGENTS §6.3）：没有麦克风就键盘，没有摄像头
       * 就未接通板——但**结果要如实说出来**，不能用一句「已开始」盖过去。
       */
      const startInterview = useCallback(async () => {
        // 这是整个面试里最可靠的一次用户手势：在这里解锁音频，
        // 第一句提问自动播报时才不会被浏览器拦掉。
        unlockAudio()
        setPreparing(true)
        try {
          // Host 端 startSession 置 running 并**异步派活开场**（§5.1）：
          // 点完这一下，助手自己会开口，不需要再去 DSH 对话区做任何事。
          await apiPost(`sessions/${session.session.id}/start`, {})
          // 本地先进 thinking：开场白由轮询带回来（新问题 → questioning）。
          setTurnPhase('thinking')
          // 设备 + 录制 + 自动朗读**统一走运行时**（和继续 / 续接同一条路）。
          const ready = await runtimeApiRef.current.enter('start')
          onChanged()
          if (ready === undefined || (ready.mic !== true && ready.cam !== true)) {
            notify('面试开始了', '设备没接上：提问照常、回答用键盘，面试不会中断。', 'warn')
          } else if (ready.mic === true && ready.cam !== true) {
            notify('面试开始了', '麦克风已接通；摄像头没接上——舞台会给画面留位置，随时可以补。', 'warn')
          } else if (ready.cam === true && ready.mic !== true) {
            notify('面试开始了', '摄像头已接通；麦克风没接上，回答用键盘。', 'warn')
          } else {
            notify('面试开始了', '摄像头与麦克风已接通。', 'ok')
          }
        } catch (failure) {
          notify('没能开始', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      /**
       * 续接一场**已结束**的面试：状态回 running，并在同一个手势里把设备接上。
       *
       * 和「继续面试」（paused → running）的区别只在服务端：续接不重开一轮，
       * 中断的那段时间记进 pausedMs。客户端这边两者一样——接设备、开录制、朗读。
       */
      const continueInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/continue`, {})
          await runtimeApiRef.current.enter('continue')
          onChanged()
          notify('续接上了', '助手会从上一问接着问，不会重新开场。', 'ok')
        } catch (failure) {
          notify('没法续接', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      const finishInterview = useCallback(async () => {
        // 先开始收录像（同步 stop），再置 done；宿主转码可能要几秒，
        // 不挡「已结束」的响应，保存好会再提示一次。
        const stopping = leaveRuntime('finish')
        try {
          await apiPost(`sessions/${session.session.id}/finish`, {})
          onChanged()
          notify('面试已结束', '去「报告」页让助手写分析；录像正在收尾，存好会再提示。', 'ok')
        } catch (failure) {
          notify('没能结束', failure instanceof Error ? failure.message : String(failure), 'error')
        }
        void stopping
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

      const questionSeededRef = useRef(false)
      const lastSeenQuestionRef = useRef(undefined)
      const acquireMediaRef = useRef(undefined)
      acquireMediaRef.current = acquireMedia

      /** 切场次：本地状态全部属于上一场，全量清零（草稿、定时器、相态、识别）。 */
      const lastSessionIdRef = useRef(sessionId)
      useEffect(() => {
        if (lastSessionIdRef.current === sessionId) return
        lastSessionIdRef.current = sessionId
        cancelCountdown()
        setAnswer('')
        answerSegmentsRef.current = []
        setLongSilence(undefined)
        setAutoDegraded(false)
        setModeOverride(undefined)
        setTurnPhase('idle')
        questionSeededRef.current = false
        lastSeenQuestionRef.current = undefined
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
       *
       * running 但本地状态机没起步（首次进入 / 页面刷新 / DSH 重启后重开）：
       * 从转录最后一行推导相态，**不改 Host 状态、不派活**——助手会话没人
       * 动过，转录停在原地，用户接着答就行。
       */
      useEffect(() => {
        if (status !== 'running') {
          if (turnPhaseRef.current !== 'idle') setTurnPhase('idle')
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
        if (!questionSeededRef.current) {
          // 挂载播种：转录里**已有**的提问不当作「新到达」重播一遍。
          questionSeededRef.current = true
          lastSeenQuestionRef.current = lastQuestion?.ts
          return
        }
        const ts = lastQuestion?.ts
        if (ts === undefined || ts === lastSeenQuestionRef.current) return
        lastSeenQuestionRef.current = ts
        if (status !== 'running') return
        spokeRef.current = false
        setLongSilence(undefined)
        setTurnPhase('questioning')
      }, [lastQuestion, status])

      /**
       * questioning → listening：**TTS 播报结束才武装判定**（半双工门控）。
       *
       * 没开朗读就快速放行；开了朗读等首句合成（最多 8s），播完再切。
       * 硬上限兜底：speaking 标志卡住（浏览器音色 onend 不回来之类）时
       * 不能把面试卡死在 questioning——状态机坏了不塌面试（§3 规则 3）。
       */
      useEffect(() => {
        if (turnPhase !== 'questioning' || typeof window === 'undefined') return undefined
        const startedAt = Date.now()
        const timer = window.setInterval(() => {
          if (turnPhaseRef.current !== 'questioning') { window.clearInterval(timer); return }
          if (ttsRef.current.speaking) { spokeRef.current = true; return }
          const waited = Date.now() - startedAt
          if (spokeRef.current) { window.clearInterval(timer); setTurnPhase('listening'); return }
          const ttsExpected = speakingRef.current && configRef.current?.ttsProvider !== 'none'
          if (!ttsExpected && waited > 700) { window.clearInterval(timer); setTurnPhase('listening'); return }
          if (waited > 8000) { window.clearInterval(timer); setTurnPhase('listening') }
        }, 250)
        const cap = window.setTimeout(() => {
          if (turnPhaseRef.current === 'questioning') setTurnPhase('listening')
        }, 120000)
        return () => { window.clearInterval(timer); window.clearTimeout(cap) }
      }, [turnPhase])

      /**
       * 暂停（不管从哪条路来：面板按钮 / 助手 interview_pause / 轮询发现）。
       *
       * **指示灯必须灭**：用户人走了，摄像头麦克风还开着，比功能坏了更
       * 严重（§6.3/§10.3）。stop 都是幂等的，重复执行无害。
       *
       * 录制也在这里收：离开运行时 = 停录制 + 停设备 + 停朗读，
       * **一个入口**，不靠每个按钮自己记得。
       */
      useEffect(() => {
        if (!paused) return
        void runtimeApiRef.current.leave('paused')
        cancelCountdown()
        setLongSilence(undefined)
        if (turnPhaseRef.current !== 'idle') setTurnPhase('idle')
        try { segmentAsr.stop() } catch { /* 已停 */ }
        try { webAsr.stop() } catch { /* 已停 */ }
      }, [paused, cancelCountdown])

      /**
       * **不在面试中 → 运行时要退干净。**
       *
       * 这兜住的是「不是我发起的」状态变化：助手调了 interview_pause、
       * 另一处点了结束、重置把状态打回 draft。设备关灯、录制收尾、朗读停口
       * 全在这一条里，不必每个入口各写一遍。
       */
      useEffect(() => {
        if (status === 'running') return
        void runtimeApiRef.current.leave(`status:${status}`)
        cancelCountdown()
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
       * （§6.4）；媒体 / 录制 / 朗读在用户手势内重新起来，和「开始」同一条路。
       * DSH 重启过也不怕：冷会话被 prompt 唤醒时历史完整重建（§6.5）。
       */
      const resumeInterview = useCallback(async () => {
        try {
          await apiPost(`sessions/${session.session.id}/unpause`, {})
          await runtimeApiRef.current.enter('resume')
          onChanged()
          notify('面试继续', '助手正在重新对齐上下文，下一问马上来。', 'ok')
        } catch (failure) {
          notify('没能继续', failure instanceof Error ? failure.message : String(failure), 'error')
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
        const played = await tts.speak(text, { rate: config?.ttsRate ?? 1 })
        if (played !== true) {
          notify('这轮没播出来', tts.notice ?? '模型与浏览器音色都不可用；问题仍以文字显示。', 'error')
          setSpeaking(false)
        }
        return played
      }, [tts, config?.ttsRate, notify])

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
          lastQuestionRef.current = questionText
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
              : questionText === undefined ? '等待提问' : `第 ${questionIndex} 问`),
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
      const resumeArmedRef = useRef(undefined)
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
            onClick: () => { void runtimeApiRef.current.enter('resume-board') },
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
            // 板子随舞台长高，内容整体居中；错误说明和按钮在同一列里——
            // 它们就是「权限被拒」唯一的出口，任何高度下都得点得到。
            h('div', {
              key: 'inner',
              style: {
                flex: '1 1 auto', margin: 'auto', width: '100%', maxWidth: 540,
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                // 板子比内容高时整体居中——「待机」的主角在画面中间，不是在顶上。
                justifyContent: 'center',
                gap: 16, padding: '28px 30px 24px', textAlign: 'center',
              },
            }, [
              // **有错误时错误本身就是主角，姓名章让位。**
              // 窄面板下板子里同时塞着姓名章、错误框和按钮，高度不够——
              // 结果是姓名章被裁成半个圆，看着像坏了。
              media.error === undefined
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
              // 电平表：没画面也在跳，证明机器活着。出错时让位给错误说明。
              media.error === undefined
                ? h('div', {
                  key: 'level',
                  style: { display: 'flex', alignItems: 'center', gap: 10, flex: '0 0 auto' },
                }, [
                  h(Meta, { key: 'l' }, '输入电平'),
                  h(SegmentedMeter, { key: 'm', level: media.level }),
                ])
                : null,
              media.error === undefined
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
                const sessionId = session?.session?.id ?? ''
                if (hostCamera.recording) {
                  void hostCamera.stopRecording(sessionId).then(result => {
                    if (result !== undefined) {
                      notify('录像已存到本机', `${result.name} 留在本场面试的卷宗目录里。`, 'ok')
                      onChanged?.()
                    }
                  })
                } else {
                  void hostCamera.startRecording(sessionId)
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
          h('div', { key: 'm', style: { flex: '1 1 auto', minWidth: 0 } }, h(SegmentedMeter, { level: media.level })),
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
          h(Meta, { key: 'n' }, `${transcript.length} 轮`),
        ]),
        transcript.length === 0
          // 空速记不能只是一行小字挂在半空的浮起面板里——那会让右栏
          // 「只剩按钮 + 一大片空」，立体感整个塌掉。给一个占满的凹位。
          ? h('div', {
            key: 'e',
            style: {
              flex: '1 1 auto', minHeight: 96, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            },
          }, h(Empty, { key: 'empty', title: '还没有速记' }))
          : h('div', { key: 'l' }, transcript.map((row, index) => {
            const asked = row.role === 'interviewer'
            const answered = row.role === 'candidate'
            return h('div', {
              key: `${row.ts}-${index}`,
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
        style: stacked
          // 窄：一列，舞台在上、控件在下，整页内部滚。
          ? { display: 'flex', flexDirection: 'column', gap: 14, flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }
          // 宽：左右两栏。**内容放不下时整块可滚**（高度不够时总有路走），
          // 但舞台有 minHeight，不会被压成一条。
          : { display: 'flex', gap: 16, flex: '1 1 auto', minHeight: 0, overflowY: 'auto' },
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
      ])
    }
