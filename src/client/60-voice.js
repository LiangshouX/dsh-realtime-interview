    // ── voice ─────────────────────────────────────────────────────────────

    /** 把 base64 音频变成可播放的 Blob。 */
    function base64ToBlob(base64, mimeType) {
      const binary = atob(String(base64))
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return new Blob([bytes], { type: mimeType || 'audio/mpeg' })
    }

    /**
     * 按句切分，供逐句流水播报与浏览器音色分段使用。
     *
     * 先保留 `\n` 按句末标点串（`[。！？!?；;…]+`、`\n+` 以及英文句号
     * `(?<=[A-Za-z0-9)"'])\.(?=\s+[A-Z\u4e00-\u9fff])`）切分，同时避开行内反引号与
     * 括号/HTML 实体内的代码分号，最后规整空白并过滤纯标点无文字碎片。
     */
    function splitSentences(text) {
      const raw = String(text ?? '').replace(/\r\n?/g, '\n')
      if (raw.trim() === '') return []
      const lines = raw.split(/\n+/)
      const out = []
      const END_PUNCT = /[。！？!?；…]/
      const CLOSERS = /[”’"'）)\]}》】]/
      const HAS_CONTENT = /[A-Za-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (line === '') continue
        const backtickCount = (line.match(/`/g) ?? []).length
        const trackBackticks = backtickCount >= 2 && backtickCount % 2 === 0
        let inCode = false
        let parenDepth = 0
        let braceDepth = 0
        let start = 0
        let index = 0

        while (index < line.length) {
          const ch = line[index]
          if (trackBackticks && ch === '`') {
            inCode = !inCode
            index += 1
            continue
          }
          if (!inCode) {
            if (ch === '(') parenDepth += 1
            else if (ch === ')' && parenDepth > 0) parenDepth -= 1
            else if (ch === '{') braceDepth += 1
            else if (ch === '}' && braceDepth > 0) braceDepth -= 1

            if (END_PUNCT.test(ch) && !(ch === '!' && line[index + 1] === '=')) {
              index += 1
              while (index < line.length && (END_PUNCT.test(line[index]) || line[index] === ';')) index += 1
              while (index < line.length && CLOSERS.test(line[index])) index += 1
              out.push(line.slice(start, index))
              start = index
              continue
            }

            if (ch === ';' && parenDepth === 0 && braceDepth === 0) {
              const before = line.slice(Math.max(0, index - 10), index)
              const isEntity = /&[A-Za-z0-9#]+$/.test(before)
              const next = line[index + 1]
              if (!isEntity && (next === undefined || /[\s\u4e00-\u9fff]/.test(next))) {
                index += 1
                while (index < line.length && line[index] === ';') index += 1
                while (index < line.length && CLOSERS.test(line[index])) index += 1
                out.push(line.slice(start, index))
                start = index
                continue
              }
            }

            if (ch === '.') {
              if (line[index + 1] === '.' && line[index + 2] === '.') {
                let end = index + 3
                while (end < line.length && line[end] === '.') end += 1
                if (end >= line.length || /^\s+[A-Z\u4e00-\u9fff]/.test(line.slice(end))) {
                  index = end
                  while (index < line.length && CLOSERS.test(line[index])) index += 1
                  out.push(line.slice(start, index))
                  start = index
                  continue
                }
              } else if (
                index > 0
                && /[A-Za-z0-9)"']/.test(line[index - 1])
                && /^\s+[A-Z\u4e00-\u9fff]/.test(line.slice(index + 1))
              ) {
                index += 1
                out.push(line.slice(start, index))
                start = index
                continue
              }
            }
          }
          index += 1
        }
        if (start < line.length) out.push(line.slice(start))
      }

      return out
        .map(item => item.replace(/\s+/g, ' ').trim())
        .filter(item => item !== '' && HAS_CONTENT.test(item))
    }

    /** 按名称挑一个尽量不"机器"的中文音色。 */
    function pickBrowserVoice(voices) {
      const list = Array.isArray(voices) ? voices : []
      const chinese = list.filter(voice => /zh|cmn|Chinese|普通话/i.test(`${voice.lang} ${voice.name}`))
      const scored = (chinese.length > 0 ? chinese : list).map(voice => {
        const name = `${voice.name} ${voice.lang}`
        let score = 0
        if (/Natural/i.test(name)) score += 6
        if (/Online|Neural/i.test(name)) score += 4
        if (/Xiaoxiao|Xiaoyi|Yunxi|Yunyang|Yunxia|Tingting/i.test(name)) score += 3
        if (/Google/i.test(name)) score += 2
        if (/Huihui|Kangkang/i.test(name)) score += 1
        if (voice.localService === false) score += 1
        return { voice, score }
      })
      scored.sort((left, right) => right.score - left.score)
      return scored.length === 0 ? undefined : scored[0].voice
    }

    /**
     * 共用的 AudioContext。
     *
     * **为什么是共用的。** 浏览器的规则是「没有用户手势就没有跑起来的音频上下文」：
     * 手势里建的那个是 `running`，之后（比如助手的回复到了才播报）再建一个只会
     * 是 `suspended`。
     *
     * 这对口型是**要害**：`createMediaElementSource` 会把这个 `<audio>` 的输出
     * **接管**进音频图——上下文没跑起来，声音就没有了。所以：
     *
     *   1. 只在 `unlockAudio()`（第一次用户手势）里建它；
     *   2. 接分析器之前先看 `state === 'running'`；
     *   3. 不 running 就**不接**（降级成无口型），绝不为了口型把声音弄没。
     */
    let sharedAudioContext
    function audioGraphContext() {
      if (typeof window === 'undefined') return undefined
      if (sharedAudioContext !== undefined) return sharedAudioContext
      const Ctor = window.AudioContext ?? window.webkitAudioContext
      if (Ctor === undefined) return undefined
      try {
        sharedAudioContext = new Ctor()
      } catch {
        return undefined
      }
      return sharedAudioContext
    }

    /**
     * 在第一次用户手势里解锁音频。
     *
     * **为什么必须做。** 服务端合成返回的是音频字节，播放走 `new Audio()`；
     * 浏览器会拦掉"没有用户手势"的自动播放。面试里第一句提问往往是自动
     * 播报的——不在「开始面试」这个手势里解锁，那一句就会被静默拦掉。
     */
    let audioUnlocked = false
    function unlockAudio() {
      if (audioUnlocked || typeof window === 'undefined') return
      try {
        // 共用同一个上下文：解锁掉的那一个，就是之后量音量用的那一个。
        // 仅在 context.state === 'running' 后才置成功标记，避免无手势早调导致永久放弃重试。
        const context = audioGraphContext()
        if (context !== undefined) {
          const markIfRunning = () => {
            if (context.state === 'running') audioUnlocked = true
          }
          if (context.state === 'running') {
            audioUnlocked = true
          } else if (typeof context.resume === 'function') {
            Promise.resolve(context.resume()).then(markIfRunning).catch(() => {})
          }
          const oscillator = context.createOscillator()
          const gain = context.createGain()
          gain.gain.value = 0
          oscillator.connect(gain)
          gain.connect(context.destination)
          oscillator.start()
          oscillator.stop(context.currentTime + 0.01)
          markIfRunning()
        }
      } catch {
        // 解锁失败不置成功标记：下次用户手势继续尝试。
      }
    }

    /**
     * 语音播报：**服务端模型优先，浏览器音色兜底**。
     *
     * @param {object|undefined} status `GET /voice` 的 tts 段
     * @param {object|undefined} config 面板配置
     */
    function useSpeech(status, config) {
      const [speaking, setSpeaking] = useState(false)
      const [loading, setLoading] = useState(false)
      const [notice, setNotice] = useState(undefined)
      const cacheRef = useRef(new Map())
      const audioRef = useRef(undefined)
      /** 每次新的朗读 +1；旧的请求回来时看到代际不对就丢弃。 */
      const generationRef = useRef(0)
      /** 持有活跃的 SpeechSynthesisUtterance 引用，防止 Chromium GC 提前回收导致 onend 丢失。 */
      const utterancesRef = useRef([])
      /** 跟踪当前未回收的 blob: ObjectURL，stop/回落时全量回收防泄漏。 */
      const activeUrlsRef = useRef(new Set())
      /** 悬挂中的单句播放 Promise 结算器，stop() 时主动唤醒防止协程悬挂。 */
      const pendingResolveRef = useRef(undefined)

      const levelRef = useRef(0)
      const analyserRef = useRef(undefined)

      useEffect(() => {
        cacheRef.current.clear()
      }, [status?.provider, status?.model, status?.voice])

      /** 把播报用的 `<audio>` 接进音频图，且每次播放前确保 suspended 的上下文被唤醒。 */
      const attachAnalyser = useCallback(async audio => {
        const context = audioGraphContext()
        if (context === undefined) return undefined
        if (context.state === 'suspended') {
          try { await context.resume() } catch { /* 唤醒失败则不接管或保持现状 */ }
        }
        if (analyserRef.current !== undefined) {
          if (analyserRef.current.context.state === 'suspended') {
            try { await analyserRef.current.context.resume() } catch { /* ignore */ }
          }
          return analyserRef.current
        }
        if (context.state !== 'running') {
          return undefined
        }
        try {
          const source = context.createMediaElementSource(audio)
          const analyser = context.createAnalyser()
          analyser.fftSize = 1024
          analyser.smoothingTimeConstant = 0
          source.connect(analyser)
          // ★ 少了这一行，面试官就没有声音。
          source.connect(context.destination)
          analyserRef.current = { context, source, analyser, buffer: new Float32Array(analyser.fftSize) }
          return analyserRef.current
        } catch {
          return undefined
        }
      }, [])

      /**
       * 当前播报音量 0..1。**恒定身份**，调用方可以直接放进 rAF 循环。
       */
      const readLevel = useCallback(() => {
        const entry = analyserRef.current
        if (entry === undefined) return 0
        const { analyser, buffer } = entry
        analyser.getFloatTimeDomainData(buffer)
        let sum = 0
        for (let index = 0; index < buffer.length; index += 1) sum += buffer[index] * buffer[index]
        const rms = Math.sqrt(sum / buffer.length)
        const level = Math.min(1, Math.max(0, Math.sqrt(Math.max(0, (rms - 0.012) / 0.18))))
        levelRef.current = level
        return level
      }, [])

      /** 停止/播完：嘴必须立刻闭上（别半张着）。 */
      const quieten = useCallback(() => {
        levelRef.current = 0
      }, [])

      const revokeOneUrl = useCallback(url => {
        if (typeof url !== 'string' || !url.startsWith('blob:')) return
        activeUrlsRef.current.delete(url)
        try { URL.revokeObjectURL(url) } catch { /* 已回收 */ }
      }, [])

      const revokeAllUrls = useCallback(parts => {
        if (Array.isArray(parts)) {
          for (let index = 0; index < parts.length; index += 1) {
            const url = parts[index]
            if (typeof url === 'string') {
              parts[index] = null
              revokeOneUrl(url)
            }
          }
        }
        for (const url of [...activeUrlsRef.current]) {
          revokeOneUrl(url)
        }
        activeUrlsRef.current.clear()
      }, [revokeOneUrl])

      const stop = useCallback(() => {
        generationRef.current += 1
        quieten()
        revokeAllUrls()
        const settle = pendingResolveRef.current
        pendingResolveRef.current = undefined
        if (typeof settle === 'function') {
          try { settle() } catch { /* ignore */ }
        }
        const audio = audioRef.current
        if (audio !== undefined) {
          audio.onended = null
          audio.onerror = null
          try {
            audio.pause()
            audio.currentTime = 0
          } catch { /* 已经停了 */ }
        }
        utterancesRef.current = []
        if (typeof window !== 'undefined' && window.speechSynthesis !== undefined) {
          try { window.speechSynthesis.cancel() } catch { /* 没有在播 */ }
        }
        setLoading(false)
        setSpeaking(false)
      }, [quieten, revokeAllUrls])

      useEffect(() => () => stop(), [stop])

      /** 取一句的音频（命中缓存就不请求）；失败返回 undefined。 */
      const fetchClip = useCallback(async (sentence, rate) => {
        const key = `${status?.provider}|${config?.ttsModel}|${config?.ttsVoice}|${config?.ttsStyle}|${config?.ttsFormat}|${rate}|${sentence}`
        const cached = cacheRef.current.get(key)
        if (cached !== undefined) return cached
        try {
          const result = await apiPost('tts/speak', { text: sentence, rate })
          if (result?.ok === true && typeof result.audioBase64 === 'string') {
            const clip = { base64: result.audioBase64, mimeType: result.mimeType ?? 'audio/mpeg' }
            cacheRef.current.set(key, clip)
            // 语音是大对象：缓存封顶，**不常驻**（AGENTS §11.4）。
            if (cacheRef.current.size > 48) cacheRef.current.delete(cacheRef.current.keys().next().value)
            return clip
          }
          setNotice(result?.reason ?? '模型播报不可用，已改用浏览器音色。')
        } catch (failure) {
          setNotice(`模型播报失败：${failure instanceof Error ? failure.message : String(failure)}`)
        }
        return undefined
      }, [status?.provider, config?.ttsModel, config?.ttsVoice, config?.ttsStyle, config?.ttsFormat])

      /** 浏览器音色整段兜底：utterances 存入 ref 防 GC，仅在最后一句结束或报错取消时才解除 speaking。 */
      const speakBrowser = useCallback((text, rate) => {
        if (typeof window === 'undefined' || window.speechSynthesis === undefined) {
          setLoading(false)
          setSpeaking(false)
          return false
        }
        quieten()
        setLoading(false)
        const sentences = splitSentences(text)
        if (sentences.length === 0) {
          setSpeaking(false)
          return false
        }
        const gen = generationRef.current
        try {
          window.speechSynthesis.cancel()
        } catch { /* 没有在播 */ }
        const voice = pickBrowserVoice(window.speechSynthesis.getVoices?.() ?? [])
        const utterances = sentences.map((sentence, index) => {
          const utterance = new window.SpeechSynthesisUtterance(sentence)
          utterance.lang = 'zh-CN'
          utterance.rate = rate
          if (voice !== undefined) utterance.voice = voice
          const isLast = index === sentences.length - 1
          utterance.onend = () => {
            if (gen !== generationRef.current) return
            if (isLast) {
              utterancesRef.current = []
              setSpeaking(false)
            }
          }
          utterance.onerror = () => {
            if (gen !== generationRef.current) return
            utterancesRef.current = []
            try { window.speechSynthesis.cancel() } catch { /* ignore */ }
            setSpeaking(false)
          }
          return utterance
        })
        utterancesRef.current = utterances
        setSpeaking(true)
        for (const utterance of utterances) {
          window.speechSynthesis.speak(utterance)
        }
        return true
      }, [quieten])

      /** 云端首句已播出后，中间某单句合成或解码失败时的单句浏览器音色兜底（不改整队 speaking 生命周期）。 */
      const speakBrowserSingle = useCallback((sentence, rate) => {
        if (typeof window === 'undefined' || window.speechSynthesis === undefined) return Promise.resolve(false)
        const text = String(sentence ?? '').trim()
        if (text === '') return Promise.resolve(false)
        quieten()
        const gen = generationRef.current
        return new Promise(resolve => {
          let settled = false
          let safetyTimer
          const finish = ok => {
            if (settled) return
            settled = true
            if (safetyTimer !== undefined) clearTimeout(safetyTimer)
            if (pendingResolveRef.current === cancelSingle) pendingResolveRef.current = undefined
            if (gen === generationRef.current) utterancesRef.current = []
            resolve(ok)
          }
          const cancelSingle = () => finish(false)
          pendingResolveRef.current = cancelSingle
          try {
            window.speechSynthesis.cancel()
          } catch { /* ignore */ }
          const voice = pickBrowserVoice(window.speechSynthesis.getVoices?.() ?? [])
          const utterance = new window.SpeechSynthesisUtterance(text)
          utterance.lang = 'zh-CN'
          utterance.rate = rate
          if (voice !== undefined) utterance.voice = voice
          utterance.onend = () => finish(true)
          utterance.onerror = () => finish(false)
          utterancesRef.current = [utterance]
          safetyTimer = setTimeout(() => finish(false), Math.max(8000, text.length * 600))
          try {
            window.speechSynthesis.speak(utterance)
          } catch {
            finish(false)
          }
        })
      }, [quieten])

      /**
       * 播报：**受控并发（≤2 句预取）的逐句流水线**。
       */
      const speak = useCallback(async (text, options = {}) => {
        const line = String(text ?? '').trim()
        if (line === '') return false
        const rate = options.rate ?? config?.ttsRate ?? 1
        stop()
        const generation = generationRef.current

        if (status?.mode !== 'server') return speakBrowser(line, rate)

        const sentences = splitSentences(line)
        const chunks = sentences.length === 0 ? [line] : sentences
        /** 按句序存放 objectURL；undefined = 还没好，null = 这句合成失败。 */
        const parts = new Array(chunks.length)
        const audio = audioRef.current ?? (audioRef.current = new Audio())
        setLoading(true)
        let cursor = 0
        let pumping = false

        const pump = async () => {
          if (pumping) return
          pumping = true
          try {
            while (generation === generationRef.current && cursor < chunks.length) {
              const part = parts[cursor]
              if (part === undefined) break
              const sentence = chunks[cursor]
              parts[cursor] = null
              cursor += 1
              setLoading(false)
              setSpeaking(true)
              if (part === null) {
                await speakBrowserSingle(sentence, rate)
                continue
              }
              await attachAnalyser(audio)
              if (generation !== generationRef.current) {
                revokeOneUrl(part)
                break
              }
              audio.src = part
              let playBlocked = false
              try {
                await audio.play()
              } catch {
                playBlocked = true
              }
              if (playBlocked) {
                revokeOneUrl(part)
                if (generation === generationRef.current) {
                  const remainingText = chunks.slice(cursor - 1).join(' ')
                  generationRef.current += 1
                  revokeAllUrls(parts)
                  setNotice('浏览器拦下了自动播放，已改用系统音色。')
                  speakBrowser(remainingText, rate)
                }
                return
              }
              const decodeFailed = await new Promise(resolve => {
                let done = false
                const finish = failed => {
                  if (done) return
                  done = true
                  audio.onended = null
                  audio.onerror = null
                  if (pendingResolveRef.current === cancelAudio) pendingResolveRef.current = undefined
                  resolve(failed)
                }
                const cancelAudio = () => finish(false)
                pendingResolveRef.current = cancelAudio
                audio.onended = () => finish(false)
                audio.onerror = () => finish(true)
              })
              revokeOneUrl(part)
              if (decodeFailed && generation === generationRef.current) {
                setNotice('音频解码失败，这一句已改用浏览器音色播报。')
                await speakBrowserSingle(sentence, rate)
              }
            }
          } finally {
            pumping = false
          }
          if (generation === generationRef.current && cursor >= chunks.length) {
            quieten()
            setLoading(false)
            setSpeaking(false)
          }
        }

        let nextFetchIndex = 0
        const prefetchWorker = async () => {
          while (generation === generationRef.current) {
            const index = nextFetchIndex
            if (index >= chunks.length) return
            nextFetchIndex += 1
            const clip = await fetchClip(chunks[index], rate)
            if (generation !== generationRef.current) return
            if (clip === undefined) {
              parts[index] = null
              // 首句失败回落 speakBrowser 前：先递增 generationRef 并回收已生成的 ObjectURL，彻底杜绝双音齐唱！
              if (index === 0) {
                generationRef.current += 1
                revokeAllUrls(parts)
                setLoading(false)
                speakBrowser(line, rate)
                return
              }
              void pump()
              continue
            }
            const url = URL.createObjectURL(base64ToBlob(clip.base64, clip.mimeType))
            activeUrlsRef.current.add(url)
            parts[index] = url
            void pump()
          }
        }

        const concurrency = Math.min(2, chunks.length)
        for (let worker = 0; worker < concurrency; worker += 1) {
          void prefetchWorker()
        }
        return true
      }, [status?.mode, config?.ttsRate, fetchClip, speakBrowser, speakBrowserSingle, stop, attachAnalyser, quieten, revokeOneUrl, revokeAllUrls])

      return { speak, stop, speaking, loading, notice, readLevel, supported: typeof window !== 'undefined' }
    }

    /**
     * 分段识别（宿主/服务端模式用）。
     *
     * **为什么是分段而不是流式。** 宿主的 `speechToText` 与主流 ASR 端点都
     * 只支持"整段录音"，没有流式协议。所以"准实时"= 按静音切段（≤6 秒），
     * 每段立刻转写、立刻上屏——一句话一落定，而不是等你说完一整段。
     *
     * VAD 用 RMS 阈值 + 静音时长；碎片丢弃（<350ms），避免咳嗽、键盘声
     * 变成一条转录。
     *
     * **第二层：话轮结束判定（docs/TURN-TAKING.md §3.1）。** 450ms 是
     * *转写分段*阈值——人喘口气就切，不能当*话轮结束*用。判定"这一轮
     * 答完了"要另一条更长的静音线（默认 2s，可配），且必须等
     * `pending === 0`（所有段都转写完，不丢尾句）。两层**共用同一条 VAD
     * 帧时间线**：分段照旧切，判定只是读同一条时间线上的空档——语流
     * 测量（gapBeforeMs 等）一点不受影响。
     *
     * options 形状（每帧从 ref 读最新值，回调不进依赖数组）：
     *   {
     *     language?: string,
     *     turnEnd?: {
     *       armed: boolean,        // 话轮窗口开着（listening/submitting）
     *       judge: boolean,        // 允许**判定答完**（仅 auto + listening；半双工门控）
     *       listen: boolean,       // 长沉默观察窗（listening，与模式无关）
     *       echoGuard?: boolean,   // 面试官正在说：这一段**不送转写**（回声）
     *       silenceMs?: number,    // 第二层静音阈值，默认 2000
     *       longSilenceMs?: number // 长沉默阈值，默认 20000
     *     },
     *     onVoiceStart?: () => void,             // 窗口内重新开口（反悔窗口取消）
     *     onTurnEnd?: (info) => void,            // 判定答完（进倒计时）
     *     onLongSilence?: (info) => void,        // 一直没开口（派事实/给提示）
     *   }
     */
    const ASR_SILENCE_MS = 450
    const ASR_MAX_SEGMENT_MS = 6000
    const ASR_MIN_SEGMENT_MS = 350
    const ASR_RMS_THRESHOLD = 0.012
    const TURN_END_SILENCE_MS = 2000
    const LONG_SILENCE_MS = 20000

    /** 合并 Float32 分片。 */
    function mergeChunks(chunks) {
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
      const merged = new Float32Array(total)
      let offset = 0
      for (const chunk of chunks) {
        merged.set(chunk, offset)
        offset += chunk.length
      }
      return merged
    }

    /** 抗混叠重采样到 16 kHz（盒式均值低通 + 线性插值，宿主与端点都要求 16 kHz 单声道 WAV）。 */
    function resampleTo16k(samples, sampleRate) {
      return resampleFloat32(samples, sampleRate, 16000)
    }

    /** 清空 VAD 分段缓冲区中的扬声器回声尾巴与跨轮停顿基线。 */
    function purgeAsrEchoState(state) {
      state.chunks = []
      state.speech = false
      state.speechMs = 0
      state.silenceMs = 0
      state.pendingGapMs = 0
      state.lastEndAt = undefined
      state.energySum = 0
      state.energySq = 0
      state.energyCount = 0
    }

    /**
     * 麦克风分段识别。
     *
     * @param {(text: string, meta: {mode: string}) => void} onText
     * @param {{language?: string, stream?: MediaStream, sessionId?: string, turnEnd?: object}} [options]
     */
    function useSegmentAsr(onText, options = {}) {
      const language = options.language ?? 'zh'
      const [active, setActive] = useState(false)
      const [error, setError] = useState(undefined)
      const [pending, setPending] = useState(0)
      /** 上一段的「音频秒数 / 推理秒数」：准实时够不够，看这个数字。 */
      const [timing, setTiming] = useState(undefined)
      const sessionRef = useRef(undefined)
      const startingRef = useRef(false)
      const startEpochRef = useRef(0)
      const onTextRef = useRef(onText)
      onTextRef.current = onText
      const turnOptionsRef = useRef(options)
      turnOptionsRef.current = options
      /** `pending` 的 ref 镜像：帧回调里要同步读，state 读不到最新值。 */
      const pendingRef = useRef(0)
      /** 转写严格保序队列：按切段分配递增 seq，严格按 seq 顺序触发 onTextRef 上屏。 */
      const orderRef = useRef({ nextSeq: 0, commitSeq: 0, ready: new Map() })

      const supported = typeof window !== 'undefined'
        && typeof navigator !== 'undefined'
        && navigator.mediaDevices !== undefined
        && (window.AudioContext ?? window.webkitAudioContext) !== undefined

      // 当 echoGuard 从 true 切为 false（面试官刚念完问题进入 listening）时，
      // 立即丢弃 state.chunks 中残留的扬声器回声尾巴并重置 state.speech / state.lastEndAt！
      const echoGuardNow = options?.turnEnd?.echoGuard === true
      const prevEchoGuardRef = useRef(echoGuardNow)
      useEffect(() => {
        if (prevEchoGuardRef.current === true && !echoGuardNow) {
          const current = sessionRef.current
          if (current !== undefined) {
            purgeAsrEchoState(current.state)
            current.state.wasEchoGuard = false
          }
        }
        prevEchoGuardRef.current = echoGuardNow
      }, [echoGuardNow])

      /**
       * 转写一段；按切段序号严格保序上屏，失败只记原因且不阻塞后续段出队。
       */
      const flush = useCallback(async (samples, sampleRate, stats) => {
        const seq = orderRef.current.nextSeq
        orderRef.current.nextSeq += 1
        const capturedSessionId = turnOptionsRef.current?.sessionId
        const wav = encodeWav(resampleTo16k(samples, sampleRate), 16000)
        const dataBase64 = bufferToBase64(wav)
        pendingRef.current += 1
        setPending(count => count + 1)
        let entry = null
        try {
          const result = await apiPost('asr/transcribe', { dataBase64, mimeType: 'audio/wav', language })
          if (result?.ok === true && typeof result.text === 'string' && result.text.trim() !== '') {
            entry = {
              text: result.text.trim(),
              meta: { mode: result.mode ?? 'server', segment: stats },
              sessionId: capturedSessionId,
            }
            if (result.timing !== undefined) setTiming(result.timing)
            setError(undefined)
          } else if (result?.ok !== true) {
            setError(result?.reason ?? '这一段没转出来，继续用键盘输入。')
          }
        } catch (failure) {
          setError(`识别请求失败：${failure instanceof Error ? failure.message : String(failure)}`)
        } finally {
          const order = orderRef.current
          order.ready.set(seq, entry)
          while (order.ready.has(order.commitSeq)) {
            const committed = order.ready.get(order.commitSeq)
            order.ready.delete(order.commitSeq)
            order.commitSeq += 1
            if (
              committed !== null
              && committed !== undefined
              && committed.sessionId === turnOptionsRef.current?.sessionId
            ) {
              onTextRef.current?.(committed.text, committed.meta)
            }
          }
          pendingRef.current = Math.max(0, pendingRef.current - 1)
          setPending(count => Math.max(0, count - 1))
        }
      }, [language])

      /** 从 VAD 状态里取这一段的原始测量。 */
      const statsOf = state => {
        let energyCv = 0
        if (state.energyCount > 1) {
          const mean = state.energySum / state.energyCount
          const variance = Math.max(0, state.energySq / state.energyCount - mean * mean)
          energyCv = mean > 0 ? Math.min(10, Math.sqrt(variance) / mean) : 0
        }
        return {
          speechMs: Math.round(state.speechMs),
          silenceMs: Math.round(state.silenceMs),
          gapBeforeMs: Math.round(state.pendingGapMs),
          energyCv: Math.round(energyCv * 100) / 100,
        }
      }

      const stop = useCallback(() => {
        // 递增 startEpochRef 以取消仍在等待 getUserMedia 的并发 start()。
        startEpochRef.current += 1
        startingRef.current = false
        const session = sessionRef.current
        if (session === undefined) {
          setActive(false)
          return
        }
        try { session.processor.disconnect() } catch { /* 已断开 */ }
        try { session.source.disconnect() } catch { /* 已断开 */ }
        try { session.sink.disconnect() } catch { /* 已断开 */ }
        if (session.ownsStream) {
          try { session.stream.getTracks().forEach(track => track.stop()) } catch { /* 已停止 */ }
          mediaRegistry.streams.delete(session.stream)
        }
        const rate = session.context.sampleRate
        try { session.context.close() } catch { /* 已关闭 */ }
        // 停止时仅在非 echoGuard 期间把最后一段说完的话送去转写，不丢尾句且不漏回声。
        const echoGuard = session.state.wasEchoGuard === true || turnOptionsRef.current?.turnEnd?.echoGuard === true
        if (!echoGuard && session.state.chunks.length > 0) {
          const tail = mergeChunks(session.state.chunks)
          session.state.chunks = []
          if ((tail.length / rate) * 1000 >= ASR_MIN_SEGMENT_MS) void flush(tail, rate, statsOf(session.state))
        } else {
          session.state.chunks = []
        }
        sessionRef.current = undefined
        setActive(false)
      }, [flush])

      const start = useCallback(async externalStream => {
        if (sessionRef.current !== undefined || startingRef.current) return false
        if (!supported) {
          setError('这个环境没有麦克风或 Web Audio，识别不可用。请用键盘输入——面试照常进行。')
          return false
        }
        const epoch = ++startEpochRef.current
        startingRef.current = true
        let acquiredOwnStream
        try {
          const candidateStream = (typeof MediaStream !== 'undefined' && externalStream instanceof MediaStream)
            ? externalStream
            : turnOptionsRef.current?.stream
          const hasLiveExternalAudio = candidateStream !== undefined
            && typeof candidateStream.getAudioTracks === 'function'
            && candidateStream.getAudioTracks().some(track => track.readyState === 'live')

          let stream
          let ownsStream = false
          if (hasLiveExternalAudio) {
            stream = candidateStream
          } else {
            // 无外部已登记流时自行申请，并立即登记进 mediaRegistry 支持离开守卫与并发/卸载取消释放。
            stream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true },
            })
            ownsStream = true
            acquiredOwnStream = stream
            mediaRegistry.streams.add(stream)
            if (epoch !== startEpochRef.current) {
              try { stream.getTracks().forEach(track => track.stop()) } catch { /* ignore */ }
              mediaRegistry.streams.delete(stream)
              return false
            }
          }

          const Ctor = window.AudioContext ?? window.webkitAudioContext
          let context
          try {
            context = new Ctor({ sampleRate: 16000 })
          } catch {
            context = new Ctor()
          }
          const source = context.createMediaStreamSource(stream)
          const processor = context.createScriptProcessor(4096, 1, 1)
          const sink = context.createGain()
          sink.gain.value = 0
          /** 一段的测量状态；每次切段后清零。 */
          const state = {
            chunks: [], speech: false,
            speechMs: 0, silenceMs: 0, pendingGapMs: 0, lastEndAt: undefined,
            energySum: 0, energySq: 0, energyCount: 0,
            wasEchoGuard: turnOptionsRef.current?.turnEnd?.echoGuard === true,
            // ── 话轮结束判定（第二层静音，与分段共用这条帧时间线）──
            lastVoiceAt: 0,
            armed: false,
            armedAt: 0,
            voiceNow: false,
            sawVoice: false,
            turnEndFired: false,
            longSilenceFired: false,
          }

          processor.onaudioprocess = event => {
            const input = event.inputBuffer.getChannelData(0)
            let sum = 0
            for (let index = 0; index < input.length; index += 1) sum += input[index] * input[index]
            const rms = Math.sqrt(sum / input.length)
            const frameMs = (input.length / context.sampleRate) * 1000
            const speaking = rms >= ASR_RMS_THRESHOLD

            const turn = turnOptionsRef.current?.turnEnd
            const echoGuard = turn?.echoGuard === true
            if (state.wasEchoGuard && !echoGuard) {
              // echoGuard 从 true → false：立刻丢弃残余扬声器回声尾巴并重置停顿基线！
              purgeAsrEchoState(state)
            }
            state.wasEchoGuard = echoGuard

            const now = performance.now()
            if (speaking && !echoGuard) state.lastVoiceAt = now
            const armed = turn?.armed === true
            if (armed && !state.armed) {
              state.armed = true
              state.armedAt = now
              state.voiceNow = !echoGuard && speaking
              state.sawVoice = !echoGuard && speaking
              state.turnEndFired = false
              state.longSilenceFired = false
            } else if (!armed && state.armed) {
              state.armed = false
            }
            if (armed) {
              if (!echoGuard && speaking && !state.voiceNow) {
                state.voiceNow = true
                state.sawVoice = true
                state.turnEndFired = false
                turnOptionsRef.current?.onVoiceStart?.()
              } else if ((!speaking || echoGuard) && state.voiceNow) {
                state.voiceNow = false
              }
              const silenceStart = Math.max(state.armedAt, state.lastVoiceAt > state.armedAt ? state.lastVoiceAt : 0)
              const silentFor = now - silenceStart
              const silenceMs = Number.isFinite(turn?.silenceMs) ? turn.silenceMs : TURN_END_SILENCE_MS
              const longSilenceMs = Number.isFinite(turn?.longSilenceMs) ? turn.longSilenceMs : LONG_SILENCE_MS
              if (turn?.judge === true) {
                if (!state.turnEndFired && state.sawVoice && pendingRef.current === 0 && silentFor >= silenceMs) {
                  state.turnEndFired = true
                  turnOptionsRef.current?.onTurnEnd?.({ silentFor: Math.round(silentFor) })
                }
              }
              if (turn?.listen === true) {
                if (!state.longSilenceFired && !state.sawVoice && silentFor >= longSilenceMs) {
                  state.longSilenceFired = true
                  turnOptionsRef.current?.onLongSilence?.({ seconds: Math.round(silentFor / 1000) })
                }
              }
            }

            // echoGuard 期间严禁积攒扬声器回声帧或污染跨轮停顿基线 lastEndAt。
            if (echoGuard) {
              if (state.chunks.length > 0 || state.speech) purgeAsrEchoState(state)
              return
            }

            if (speaking && !state.speech) {
              state.speech = true
              state.pendingGapMs = state.lastEndAt === undefined ? 0 : Math.max(0, performance.now() - state.lastEndAt)
              state.speechMs = 0
              state.silenceMs = 0
              state.energySum = 0
              state.energySq = 0
              state.energyCount = 0
            }
            if (!state.speech) return

            state.chunks.push(new Float32Array(input))
            if (speaking) {
              state.speechMs += frameMs
              state.energySum += rms
              state.energySq += rms * rms
              state.energyCount += 1
              state.silenceMs = 0
            } else {
              state.silenceMs += frameMs
            }

            const done = state.silenceMs >= ASR_SILENCE_MS
              || state.speechMs + state.silenceMs >= ASR_MAX_SEGMENT_MS
            if (!done) return
            const merged = mergeChunks(state.chunks)
            const stats = statsOf(state)
            state.chunks = []
            state.speech = false
            state.lastEndAt = performance.now()
            if (stats.speechMs >= ASR_MIN_SEGMENT_MS) {
              void flush(merged, context.sampleRate, stats)
            }
          }

          source.connect(processor)
          processor.connect(sink)
          sink.connect(context.destination)
          sessionRef.current = { context, source, processor, sink, stream, ownsStream, state }
          setActive(true)
          setError(undefined)
          return true
        } catch (failure) {
          if (acquiredOwnStream !== undefined) {
            try { acquiredOwnStream.getTracks().forEach(track => track.stop()) } catch { /* ignore */ }
            mediaRegistry.streams.delete(acquiredOwnStream)
          }
          setError(`麦克风打不开：${failure instanceof Error ? failure.message : String(failure)}`)
          return false
        } finally {
          startingRef.current = false
        }
      }, [flush, supported])

      useEffect(() => () => stop(), [stop])

      return { supported, active, error, pending, timing, start, stop, interim: pending > 0 ? '正在转写…' : '' }
    }


