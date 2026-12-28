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

    /** 优先使用场次语种的系统音色。 */
    function pickBrowserVoice(voices, locale) {
      const list = Array.isArray(voices) ? voices : []
      const chinese = list.filter(voice => /zh|cmn|Chinese|普通话/i.test(`${voice.lang} ${voice.name}`))
      const english = locale === 'en-US'
      const matches = english ? list.filter(voice => /^en(?:-|_|$)/i.test(voice.lang)) : chinese
      const candidates = english && matches.length === 0 ? [] : (matches.length > 0 ? matches : list)
      const scored = candidates.map(voice => {
        const name = `${voice.name} ${voice.lang}`
        let score = voice.lang?.toLowerCase() === locale.toLowerCase() ? 3 : 0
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

    /** 安全获取单调毫秒时钟（兼容无 performance 的 Node vm 渲染探针沙箱）。 */
    function voiceNowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now()
    }

    /**
     * 浏览器音色（Web Speech API 无法挂 WebAudio AnalyserNode）的合成口型包络（0..1）。
     *
     * - 有 `utterance.onboundary` 时：每次字词/音节边界触发快速起音 + 指数衰减脉冲；
     * - 无 `onboundary`（或长词内部）：叠加 ~4.75–5.35 Hz 双正弦音节韵律与短语呼吸起伏；
     * - 全程仅通过 ref 与时间戳实时计算，**0 次 setState、0 个定时器**。
     */
    function computeBrowserSpeechEnvelope(env, now) {
      if (!env || env.active !== true) return 0
      const elapsedSec = Math.max(0, (now - env.startedAt) / 1000)
      const rate = Math.min(1.6, Math.max(0.7, Number(env.rate) || 1))
      const onset = Math.min(1, elapsedSec / 0.045)
      const phaseA = elapsedSec * 4.75 * rate * Math.PI * 2 + env.seed
      const phaseB = elapsedSec * 5.35 * rate * Math.PI * 2 + env.seed * 1.73
      const syllable = 0.52 + 0.28 * Math.sin(phaseA) + 0.20 * Math.sin(phaseB)
      const phrase = 0.72 + 0.28 * Math.sin(elapsedSec * 1.32 * Math.PI * 2 + env.seed * 0.61)
      const prosody = Math.max(0, syllable * phrase * 0.72)

      let level = prosody
      if (env.boundaryAt > 0) {
        const sinceMs = now - env.boundaryAt
        if (sinceMs >= 0 && sinceMs < 240) {
          const pulse = sinceMs < 32
            ? (sinceMs / 32)
            : Math.exp(-(sinceMs - 32) / 85)
          level = Math.min(1, pulse * 0.62 + prosody * 0.48)
        }
      }
      return Math.min(1, Math.max(0, level * onset))
    }

    /**
     * 语音播报：**服务端模型优先，浏览器音色兜底**。
     *
     * @param {object|undefined} status `GET /voice` 的 tts 段
     * @param {object|undefined} config 面板配置（可带 `sessionId` 透传单场音色覆盖）
     */
    function useSpeech(status, config) {
      const locale = typeof speechLocaleFor === 'function' ? speechLocaleFor(config?.interviewLanguage) : 'zh-CN'
      const [speaking, setSpeaking] = useState(false)
      const [loading, setLoading] = useState(false)
      const [notice, setNotice] = useState(undefined)
      const sessionId = typeof config?.sessionId === 'string' && config.sessionId.trim() !== ''
        ? config.sessionId.trim()
        : undefined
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
      /** 流式 `/tts/stream` 在途请求的取消控制器与 MSE 资源清理器。 */
      const streamAbortRef = useRef(undefined)
      const mediaSourceCleanupRef = useRef(undefined)

      const levelRef = useRef(0)
      const analyserRef = useRef(undefined)
      /** 浏览器音色合成口型状态（纯 ref 存储，零重渲染）。 */
      const browserEnvelopeRef = useRef({
        active: false,
        startedAt: 0,
        boundaryAt: 0,
        boundaryCount: 0,
        seed: 0,
        rate: 1,
      })

      useEffect(() => {
        cacheRef.current.clear()
      }, [status?.provider, status?.model, status?.voice])

      /** 获取或惰性初始化播报 `<audio>` 元素（供双声道录制混音器挂接右声道）。 */
      const getAudioElement = useCallback(() => {
        if (typeof Audio !== 'function') return audioRef.current
        const el = audioRef.current ?? (audioRef.current = new Audio())
        notifyMixersOfTtsAudio(el)
        return el
      }, [])

      /** 把播报用的 `<audio>` 接进音频图，且每次播放前确保 suspended 的上下文被唤醒。 */
      const attachAnalyser = useCallback(async audio => {
        notifyMixersOfTtsAudio(audio)
        const context = audioGraphContext()
        if (context === undefined) return undefined
        if (context.state === 'suspended') {
          try { await context.resume() } catch { /* 唤醒失败则不接管或保持现状 */ }
        }
        if (analyserRef.current !== undefined && analyserRef.current.audio === audio) {
          if (analyserRef.current.context.state === 'suspended') {
            try { await analyserRef.current.context.resume() } catch { /* ignore */ }
          }
          notifyMixersOfTtsAudio(audio)
          return analyserRef.current
        }
        const mediaEntry = ensureMediaElementSource(context, audio)
        if (mediaEntry === undefined) {
          return undefined
        }
        try {
          const analyser = context.createAnalyser()
          analyser.fftSize = 1024
          analyser.smoothingTimeConstant = 0
          mediaEntry.source.connect(analyser)
          notifyMixersOfTtsAudio(audio)
          analyserRef.current = {
            context,
            audio,
            source: mediaEntry.source,
            analyser,
            buffer: new Float32Array(analyser.fftSize),
          }
          return analyserRef.current
        } catch {
          return undefined
        }
      }, [])

      /**
       * 当前播报音量 0..1。**恒定身份**，调用方可以直接放进 rAF 循环。
       */
      const readLevel = useCallback(() => {
        const browserEnv = browserEnvelopeRef.current
        if (browserEnv.active) {
          const now = voiceNowMs()
          if (
            typeof window !== 'undefined'
            && window.speechSynthesis !== undefined
            && window.speechSynthesis.speaking === false
            && window.speechSynthesis.pending === false
            && now - browserEnv.startedAt > 250
          ) {
            browserEnv.active = false
            levelRef.current = 0
            return 0
          }
          const synthLevel = computeBrowserSpeechEnvelope(browserEnv, now)
          levelRef.current = synthLevel
          return synthLevel
        }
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
        browserEnvelopeRef.current.active = false
        browserEnvelopeRef.current.boundaryAt = 0
        browserEnvelopeRef.current.boundaryCount = 0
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
        if (streamAbortRef.current !== undefined) {
          try { streamAbortRef.current.abort() } catch { /* 已中止 */ }
          streamAbortRef.current = undefined
        }
        if (mediaSourceCleanupRef.current !== undefined) {
          const cleanupMse = mediaSourceCleanupRef.current
          mediaSourceCleanupRef.current = undefined
          try { cleanupMse() } catch { /* ignore */ }
        }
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

      /** 取一句的音频（命中缓存就不请求；缓存键含 sessionId 防不同场次单场音色串音）；失败返回 undefined。 */
      const fetchClip = useCallback(async (sentence, rate) => {
        const prefsKey = config?.voicePrefs !== undefined && config?.voicePrefs !== null && typeof config.voicePrefs === 'object'
          ? `${config.voicePrefs.ttsProvider ?? ''}:${config.voicePrefs.ttsModel ?? ''}:${config.voicePrefs.ttsVoice ?? ''}:${config.voicePrefs.ttsRate ?? ''}`
          : ''
        const key = `${sessionId ?? ''}|${prefsKey}|${status?.provider}|${config?.ttsModel}|${config?.ttsVoice}|${config?.ttsStyle}|${config?.ttsFormat}|${rate}|${sentence}`
        const cached = cacheRef.current.get(key)
        if (cached !== undefined) return cached
        try {
          const result = await apiPost('tts/speak', {
            text: sentence,
            rate,
            ...(sessionId !== undefined ? { sessionId } : {}),
          })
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
      }, [
        sessionId,
        status?.provider,
        config?.ttsModel,
        config?.ttsVoice,
        config?.ttsStyle,
        config?.ttsFormat,
        config?.voicePrefs?.ttsProvider,
        config?.voicePrefs?.ttsModel,
        config?.voicePrefs?.ttsVoice,
        config?.voicePrefs?.ttsRate,
      ])

      /** 浏览器音色整段兜底：utterances 存入 ref 防 GC，朗读期间提供合成口型包络，结束或报错立即归零。 */
      const speakBrowser = useCallback((text, rate) => {
        if (typeof window === 'undefined' || window.speechSynthesis === undefined) {
          quieten()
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
        const voice = pickBrowserVoice(window.speechSynthesis.getVoices?.() ?? [], locale)
        const startedAt = voiceNowMs()
        browserEnvelopeRef.current = {
          active: true,
          startedAt,
          boundaryAt: 0,
          boundaryCount: 0,
          seed: (String(text).length * 1.6180339) % (Math.PI * 2),
          rate: Number(rate) || 1,
        }
        const utterances = sentences.map((sentence, index) => {
          const utterance = new window.SpeechSynthesisUtterance(sentence)
          utterance.lang = locale
          utterance.rate = rate
          if (voice !== undefined) utterance.voice = voice
          const isLast = index === sentences.length - 1
          utterance.onstart = () => {
            if (gen !== generationRef.current) return
            browserEnvelopeRef.current.active = true
            browserEnvelopeRef.current.boundaryAt = voiceNowMs()
          }
          utterance.onboundary = () => {
            if (gen !== generationRef.current) return
            browserEnvelopeRef.current.active = true
            browserEnvelopeRef.current.boundaryAt = voiceNowMs()
            browserEnvelopeRef.current.boundaryCount += 1
          }
          utterance.onend = () => {
            if (gen !== generationRef.current) return
            if (isLast) {
              quieten()
              utterancesRef.current = []
              setSpeaking(false)
            } else {
              browserEnvelopeRef.current.boundaryAt = 0
            }
          }
          utterance.onerror = () => {
            if (gen !== generationRef.current) return
            quieten()
            utterancesRef.current = []
            try { window.speechSynthesis.cancel() } catch { /* ignore */ }
            setSpeaking(false)
          }
          return utterance
        })
        utterancesRef.current = utterances
        setSpeaking(true)
        try {
          for (const utterance of utterances) {
            window.speechSynthesis.speak(utterance)
          }
        } catch {
          quieten()
          utterancesRef.current = []
          setSpeaking(false)
          return false
        }
        return true
      }, [quieten, locale])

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
            if (gen === generationRef.current) {
              quieten()
              utterancesRef.current = []
            }
            resolve(ok)
          }
          const cancelSingle = () => finish(false)
          pendingResolveRef.current = cancelSingle
          try {
            window.speechSynthesis.cancel()
          } catch { /* ignore */ }
          const voice = pickBrowserVoice(window.speechSynthesis.getVoices?.() ?? [], locale)
          const utterance = new window.SpeechSynthesisUtterance(text)
          utterance.lang = locale
          utterance.rate = rate
          if (voice !== undefined) utterance.voice = voice
          browserEnvelopeRef.current = {
            active: true,
            startedAt: voiceNowMs(),
            boundaryAt: 0,
            boundaryCount: 0,
            seed: (text.length * 1.6180339) % (Math.PI * 2),
            rate: Number(rate) || 1,
          }
          utterance.onstart = () => {
            if (settled || gen !== generationRef.current) return
            browserEnvelopeRef.current.active = true
            browserEnvelopeRef.current.boundaryAt = voiceNowMs()
          }
          utterance.onboundary = () => {
            if (settled || gen !== generationRef.current) return
            browserEnvelopeRef.current.active = true
            browserEnvelopeRef.current.boundaryAt = voiceNowMs()
            browserEnvelopeRef.current.boundaryCount += 1
          }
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
      }, [quieten, locale])

      /**
       * 尝试走服务端流式合成端点 `/interviewer/api/tts/stream`：
       * - 当响应 HTTP 200 且 `Content-Type` 为 `audio/*` 时：优先用 `MediaSource`（MSE）边收边播，
       *   格式不受 MSE 支持时走快速二进制 `Blob` 流播放；
       * - 当响应为 `404` / 非 200 / 非 `audio/*` JSON 时：静默返回 `'fallback'`，不设置误导性的错误提示，
       *   无缝回退到既有 `apiPost('tts/speak')` 分句并发流水线（确保 Gate 2 接线前后均 100% 绿灯）。
       *
       * @returns {Promise<'played'|'fallback'|'cancelled'>}
       */
      const trySpeakStream = useCallback(async (line, rate, generation, audio) => {
        if (typeof fetch !== 'function') return 'fallback'
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        streamAbortRef.current = controller
        let response
        try {
          response = await fetch(`${API}/tts/stream`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              text: line,
              rate,
              ...(sessionId === undefined && config?.ttsVoice ? { voice: config.ttsVoice } : {}),
              ...(sessionId !== undefined ? { sessionId } : {}),
            }),
            ...(controller !== undefined ? { signal: controller.signal } : {}),
          })
        } catch {
          if (streamAbortRef.current === controller) streamAbortRef.current = undefined
          return generation === generationRef.current ? 'fallback' : 'cancelled'
        }

        if (generation !== generationRef.current) {
          if (streamAbortRef.current === controller) streamAbortRef.current = undefined
          try { response?.body?.cancel?.() } catch { /* ignore */ }
          return 'cancelled'
        }

        const contentType = String(response?.headers?.get?.('content-type') ?? '').toLowerCase()
        if (response?.status !== 200 || !contentType.startsWith('audio/')) {
          if (streamAbortRef.current === controller) streamAbortRef.current = undefined
          try { response?.body?.cancel?.() } catch { /* ignore */ }
          return 'fallback'
        }

        const mimeType = contentType.split(';')[0].trim() || 'audio/mpeg'
        const hasReader = response.body !== undefined
          && response.body !== null
          && typeof response.body.getReader === 'function'
        const MseCtor = typeof window !== 'undefined' ? window.MediaSource : undefined
        let mseMime = ''
        if (hasReader && typeof MseCtor === 'function' && typeof MseCtor.isTypeSupported === 'function') {
          const candidates = mimeType === 'audio/mp3'
            ? ['audio/mpeg', contentType]
            : [contentType, mimeType]
          for (const candidate of candidates) {
            if (candidate !== '' && MseCtor.isTypeSupported(candidate)) {
              mseMime = candidate
              break
            }
          }
        }

        // ── 路径 A：MSE（MediaSource）低延迟边收边播 ─────────────────────
        if (mseMime !== '') {
          const reader = response.body.getReader()
          let firstChunk
          try {
            while (generation === generationRef.current) {
              const step = await reader.read()
              if (step.done) break
              if (step.value !== undefined && step.value.byteLength > 0) {
                firstChunk = step.value
                break
              }
            }
          } catch {
            try { reader.cancel().catch(() => {}) } catch { /* ignore */ }
            if (streamAbortRef.current === controller) streamAbortRef.current = undefined
            return generation === generationRef.current ? 'fallback' : 'cancelled'
          }

          if (generation !== generationRef.current) {
            try { reader.cancel().catch(() => {}) } catch { /* ignore */ }
            if (streamAbortRef.current === controller) streamAbortRef.current = undefined
            return 'cancelled'
          }
          if (firstChunk === undefined) {
            if (streamAbortRef.current === controller) streamAbortRef.current = undefined
            return 'fallback'
          }

          await attachAnalyser(audio)
          if (generation !== generationRef.current) {
            try { reader.cancel().catch(() => {}) } catch { /* ignore */ }
            if (streamAbortRef.current === controller) streamAbortRef.current = undefined
            return 'cancelled'
          }

          const mediaSource = new MseCtor()
          const mseUrl = URL.createObjectURL(mediaSource)
          activeUrlsRef.current.add(mseUrl)
          let playStarted = false
          let playBlocked = false
          let sourceFailed = false

          const outcome = await new Promise(resolve => {
            let settled = false
            const finish = statusResult => {
              if (settled) return
              settled = true
              audio.onended = null
              audio.onerror = null
              if (pendingResolveRef.current === cancelStream) pendingResolveRef.current = undefined
              if (mediaSourceCleanupRef.current === cancelStream) mediaSourceCleanupRef.current = undefined
              try { reader.cancel().catch(() => {}) } catch { /* ignore */ }
              resolve(statusResult)
            }
            const cancelStream = () => finish('cancelled')
            pendingResolveRef.current = cancelStream
            mediaSourceCleanupRef.current = cancelStream

            audio.onended = () => finish('ended')
            audio.onerror = () => finish('error')

            mediaSource.addEventListener('sourceopen', () => {
              if (settled || generation !== generationRef.current) {
                finish('cancelled')
                return
              }
              let sourceBuffer
              try {
                sourceBuffer = mediaSource.addSourceBuffer(mseMime)
              } catch {
                sourceFailed = true
                finish('error')
                return
              }

              const queue = [firstChunk]
              let readerDone = false

              const pumpMse = () => {
                if (settled || sourceBuffer.updating || mediaSource.readyState !== 'open') return
                if (queue.length > 0) {
                  const chunk = queue.shift()
                  try {
                    sourceBuffer.appendBuffer(chunk)
                  } catch {
                    sourceFailed = true
                    finish('error')
                  }
                } else if (readerDone) {
                  try {
                    if (mediaSource.readyState === 'open') mediaSource.endOfStream()
                  } catch { /* ignore */ }
                }
              }

              sourceBuffer.addEventListener('updateend', () => {
                if (settled || generation !== generationRef.current) return
                if (!playStarted) {
                  playStarted = true
                  setLoading(false)
                  setSpeaking(true)
                  Promise.resolve(audio.play()).catch(() => {
                    playBlocked = true
                    finish('blocked')
                  })
                }
                pumpMse()
              })

              sourceBuffer.addEventListener('error', () => {
                sourceFailed = true
                finish('error')
              })

              pumpMse()

              ;(async () => {
                try {
                  while (!settled && generation === generationRef.current) {
                    const next = await reader.read()
                    if (next.done) {
                      readerDone = true
                      pumpMse()
                      return
                    }
                    if (next.value !== undefined && next.value.byteLength > 0) {
                      queue.push(next.value)
                      pumpMse()
                    }
                  }
                } catch {
                  if (!settled && generation === generationRef.current) {
                    readerDone = true
                    pumpMse()
                  }
                }
              })()
            }, { once: true })

            audio.src = mseUrl
          })

          if (streamAbortRef.current === controller) streamAbortRef.current = undefined
          revokeOneUrl(mseUrl)

          if (generation !== generationRef.current || outcome === 'cancelled') return 'cancelled'
          if (outcome === 'blocked' || playBlocked) {
            generationRef.current += 1
            setNotice('浏览器拦下了自动播放，已改用系统音色。')
            speakBrowser(line, rate)
            return 'played'
          }
          if (outcome === 'error' || sourceFailed) {
            if (!playStarted) return 'fallback'
            setNotice('流式音频中断，已改用浏览器音色播报。')
            speakBrowser(line, rate)
            return 'played'
          }
          quieten()
          setLoading(false)
          setSpeaking(false)
          return 'played'
        }

        // ── 路径 B：二进制流收集 Blob 播放（WAV/OGG 或无 MSE 环境）────────
        const chunks = []
        let totalBytes = 0
        try {
          if (hasReader) {
            const reader = response.body.getReader()
            while (generation === generationRef.current) {
              const step = await reader.read()
              if (step.done) break
              if (step.value !== undefined && step.value.byteLength > 0) {
                chunks.push(step.value)
                totalBytes += step.value.byteLength
              }
            }
            if (generation !== generationRef.current) {
              try { reader.cancel().catch(() => {}) } catch { /* ignore */ }
              if (streamAbortRef.current === controller) streamAbortRef.current = undefined
              return 'cancelled'
            }
          } else if (typeof response.arrayBuffer === 'function') {
            const raw = new Uint8Array(await response.arrayBuffer())
            if (raw.byteLength > 0) {
              chunks.push(raw)
              totalBytes = raw.byteLength
            }
          }
        } catch {
          if (streamAbortRef.current === controller) streamAbortRef.current = undefined
          return generation === generationRef.current ? 'fallback' : 'cancelled'
        }

        if (streamAbortRef.current === controller) streamAbortRef.current = undefined
        if (generation !== generationRef.current) return 'cancelled'
        if (totalBytes === 0) return 'fallback'

        const url = URL.createObjectURL(new Blob(chunks, { type: mimeType }))
        activeUrlsRef.current.add(url)
        await attachAnalyser(audio)
        if (generation !== generationRef.current) {
          revokeOneUrl(url)
          return 'cancelled'
        }
        setLoading(false)
        setSpeaking(true)
        audio.src = url
        let playBlocked = false
        try {
          await audio.play()
        } catch {
          playBlocked = true
        }
        if (playBlocked) {
          revokeOneUrl(url)
          if (generation === generationRef.current) {
            generationRef.current += 1
            setNotice('浏览器拦下了自动播放，已改用系统音色。')
            speakBrowser(line, rate)
          }
          return 'played'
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
        revokeOneUrl(url)
        if (decodeFailed && generation === generationRef.current) {
          setNotice('音频解码失败，已改用浏览器音色播报。')
          speakBrowser(line, rate)
          return 'played'
        }
        if (generation === generationRef.current) {
          quieten()
          setLoading(false)
          setSpeaking(false)
        }
        return 'played'
      }, [sessionId, config?.ttsVoice, attachAnalyser, quieten, revokeOneUrl, speakBrowser])

      /**
       * 播报：**优先尝试流式音频端点，不可用时无缝回落受控并发（≤2 句预取）的逐句流水线**。
       */
      const speak = useCallback(async (text, options = {}) => {
        const line = String(text ?? '').trim()
        if (line === '') return false
        const rate = options.rate ?? config?.ttsRate ?? 1
        stop()
        const generation = generationRef.current

        if (status?.mode !== 'server') return speakBrowser(line, rate)

        const audio = audioRef.current ?? (audioRef.current = new Audio())
        notifyMixersOfTtsAudio(audio)
        setLoading(true)

        if (config?.ttsStreaming !== false && options?.streaming !== false && status?.streaming !== false) {
          const streamResult = await trySpeakStream(line, rate, generation, audio)
          if (streamResult === 'played' || streamResult === 'cancelled') {
            return true
          }
          if (generation !== generationRef.current) return true
        }

        const sentences = splitSentences(line)
        const chunks = sentences.length === 0 ? [line] : sentences
        /** 按句序存放 objectURL；undefined = 还没好，null = 这句合成失败。 */
        const parts = new Array(chunks.length)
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
      }, [status?.mode, status?.streaming, config?.ttsRate, config?.ttsStreaming, trySpeakStream, fetchClip, speakBrowser, speakBrowserSingle, stop, attachAnalyser, quieten, revokeOneUrl, revokeAllUrls])

      return { speak, stop, speaking, loading, notice, readLevel, getAudioElement, supported: typeof window !== 'undefined' }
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
    const ASR_MIN_SEGMENT_MS = 220
    const ASR_RMS_THRESHOLD = 0.012
    const TURN_END_SILENCE_MS = 2000
    const LONG_SILENCE_MS = 20000
    const REALTIME_PCM_RATE = 16000
    const REALTIME_CHUNK_BYTES = 6400
    const REALTIME_MAX_SEND_BYTES = 64000
    const REALTIME_MAX_BACKLOG_BYTES = 64000
    const REALTIME_MAX_PUSH_FAILURES = 2
    const REALTIME_ECHO_KEEPALIVE_MS = 6000

    /** 将 16 kHz 单声道 Float32 采样夹紧到 [-1, 1] 并量化为小端序 PCM16 字节。 */
    function float32ToPcm16Le(samples) {
      if (samples === undefined || samples === null || !(samples.length > 0)) return new Uint8Array(0)
      const bytes = new Uint8Array(samples.length * 2)
      const view = new DataView(bytes.buffer)
      for (let index = 0; index < samples.length; index += 1) {
        const value = samples[index]
        const clamped = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0
        const scaled = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
        view.setInt16(index * 2, Math.max(-0x8000, Math.min(0x7fff, scaled)), true)
      }
      return bytes
    }

    /** 从待发 PCM16 字节队列头部弹出最多 maxBytes（严格 2 字节对齐）并合并为单个 Uint8Array。 */
    function drainPcmByteQueue(queue, maxBytes) {
      const cap = Math.max(2, maxBytes - (maxBytes % 2))
      let total = 0
      let fullCount = 0
      let partialBytes = 0
      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]
        const remain = cap - total
        if (remain <= 0) break
        if (item.byteLength <= remain) {
          total += item.byteLength
          fullCount += 1
        } else {
          partialBytes = remain - (remain % 2)
          total += partialBytes
          break
        }
      }
      if (total === 0) return new Uint8Array(0)
      const out = new Uint8Array(total)
      let offset = 0
      for (let index = 0; index < fullCount; index += 1) {
        const chunk = queue.shift()
        out.set(chunk, offset)
        offset += chunk.byteLength
      }
      if (partialBytes > 0 && queue.length > 0) {
        const head = queue[0]
        out.set(head.subarray(0, partialBytes), offset)
        queue[0] = head.subarray(partialBytes)
      }
      return out
    }

    /** 合并多段本地 VAD 原始语流统计，保持准实时 final 结果与分段识别 fluency meta 形状兼容。 */
    function mergeVadSegmentStats(list) {
      if (!Array.isArray(list) || list.length === 0) return undefined
      let speechMs = 0
      let silenceMs = 0
      const gapBeforeMs = Math.max(0, Math.round(Number(list[0]?.gapBeforeMs) || 0))
      let weightedCv = 0
      let weight = 0
      for (const item of list) {
        const sp = Math.max(0, Number(item?.speechMs) || 0)
        const si = Math.max(0, Number(item?.silenceMs) || 0)
        speechMs += sp
        silenceMs += si
        if (sp > 0 && Number.isFinite(item?.energyCv) && item.energyCv >= 0) {
          weightedCv += item.energyCv * sp
          weight += sp
        }
      }
      if (speechMs <= 0) return undefined
      return {
        speechMs: Math.round(speechMs),
        silenceMs: Math.round(silenceMs),
        gapBeforeMs,
        energyCv: weight > 0 ? Math.round((weightedCv / weight) * 100) / 100 : 0,
      }
    }

    function isFatalRealtimeStreamError(message) {
      return /404|not[\s_-]*found|unknown[\s_-]*stream|invalid[\s_-]*stream|expired|closed|不存在|已关闭|已过期|流已失效/i
        .test(String(message ?? ''))
    }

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

    /** 清空 VAD 分段缓冲区、250ms 预卷环形缓冲中的扬声器回声尾巴与跨轮停顿基线。 */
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
      state.preRoll?.clear()
      state.vad?.resetSpeech()
    }

    /**
     * 麦克风识别（准实时 HTTP 中继优先 + 无缝回落分段识别；AudioWorklet 20ms 帧优先 + ScriptProcessorNode 降级 + 自适应迟滞 VAD + 250ms 预卷）。
     *
     * @param {(text: string, meta: {mode?: string, realtime?: boolean}) => void} onText
     * @param {{language?: string, stream?: MediaStream, sessionId?: string, realtime?: boolean, asrRealtime?: boolean, config?: object, turnEnd?: object}} [options]
     */
    function useSegmentAsr(onText, options = {}) {
      const language = options.language ?? 'zh'
      const [active, setActive] = useState(false)
      const [error, setError] = useState(undefined)
      const [pending, setPending] = useState(0)
      /** 上一段的「音频秒数 / 推理秒数」：准实时够不够，看这个数字。 */
      const [timing, setTiming] = useState(undefined)
      /** 自适应环境底噪只读指标（低频节流同步，供诊断面板展示，开麦空闲 0 重渲染）。 */
      const [noiseFloor, setNoiseFloor] = useState(VAD_NOISE_FLOOR_INIT)
      /** 准实时识别状态（`{ active: boolean, provider?: string }`）。 */
      const [realtime, setRealtime] = useState({ active: false })
      const [realtimeInterim, setRealtimeInterim] = useState('')
      const realtimeStateRef = useRef({ active: false })
      const unmountedRef = useRef(false)
      const committedNoiseFloorRef = useRef(VAD_NOISE_FLOOR_INIT)
      const lastNoiseSyncAtRef = useRef(0)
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

      const syncRealtimeState = useCallback(next => {
        const prev = realtimeStateRef.current
        if (prev.active === next.active && prev.provider === next.provider) return
        realtimeStateRef.current = next
        if (!unmountedRef.current) setRealtime(next)
      }, [])

      const syncRealtimeInterim = useCallback(nextText => {
        if (!unmountedRef.current) {
          setRealtimeInterim(previous => (previous === nextText ? previous : nextText))
        }
      }, [])

      const abortRealtimeStream = useCallback(streamId => {
        if (typeof streamId !== 'string' || streamId === '') return
        void apiPost(`asr/realtime/${encodeURIComponent(streamId)}/abort`, {}).catch(() => {})
      }, [])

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
            if (current.rt !== undefined) {
              current.rt.openingPcmChunks.length = 0
              current.rt.openingBytes = 0
              current.rt.queue.length = 0
              current.rt.queuedBytes = 0
              current.rt.vadSegments.length = 0
            }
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
        // 递增 startEpochRef 以取消仍在等待 getUserMedia / ensureCaptureWorklet / realtime open 的并发 start()。
        startEpochRef.current += 1
        startingRef.current = false
        const session = sessionRef.current
        if (session === undefined) {
          if (!unmountedRef.current) setActive(false)
          syncRealtimeInterim('')
          syncRealtimeState({ active: false })
          return
        }
        sessionRef.current = undefined
        if (session.captureMode === 'worklet' && session.processor?.port !== undefined) {
          try {
            session.processor.port.onmessage = null
            session.processor.port.postMessage({ type: 'stop' })
          } catch { /* 已停止 */ }
        } else if (session.processor !== undefined) {
          try { session.processor['onaudioprocess'] = null } catch { /* ignore */ }
        }
        try { session.processor.disconnect() } catch { /* 已断开 */ }
        try { session.source.disconnect() } catch { /* 已断开 */ }
        try { session.sink.disconnect() } catch { /* 已断开 */ }
        if (session.ownsStream) {
          try { session.stream.getTracks().forEach(track => track.stop()) } catch { /* 已停止 */ }
          mediaRegistry.streams.delete(session.stream)
        }
        const rate = session.state.sampleRate || session.context.sampleRate
        try { session.context.close() } catch { /* 已关闭 */ }

        const echoGuard = session.state.wasEchoGuard === true || turnOptionsRef.current?.turnEnd?.echoGuard === true
        let tailSamples
        let tailStats
        if (!echoGuard && session.state.chunks.length > 0) {
          const tail = mergeChunks(session.state.chunks)
          const stats = statsOf(session.state)
          if (stats.speechMs >= ASR_MIN_SEGMENT_MS && (tail.length / rate) * 1000 >= ASR_MIN_SEGMENT_MS) {
            tailSamples = tail
            tailStats = stats
          }
        }
        session.state.chunks = []
        session.state.preRoll?.clear()
        if (!unmountedRef.current) setActive(false)
        syncRealtimeInterim('')
        syncRealtimeState({ active: false })

        const rt = session.rt
        if (rt !== undefined && rt.phase === 'active' && typeof rt.streamId === 'string' && rt.streamId !== '') {
          const finishStreamId = rt.streamId
          rt.phase = 'finishing'
          rt.streamId = undefined
          if (tailStats !== undefined) rt.vadSegments.push(tailStats)
          pendingRef.current += 1
          if (!unmountedRef.current) setPending(count => count + 1)
          void (async () => {
            let finishFailed = false
            try {
              if (rt.inFlightPromise !== undefined) {
                try { await rt.inFlightPromise } catch { /* ignore */ }
              }
              if (unmountedRef.current) {
                abortRealtimeStream(finishStreamId)
                return
              }
              while (!echoGuard && rt.queuedBytes > 0 && !unmountedRef.current) {
                const rem = drainPcmByteQueue(rt.queue, REALTIME_MAX_SEND_BYTES)
                if (rem.byteLength === 0) break
                rt.queuedBytes = Math.max(0, rt.queuedBytes - rem.byteLength)
                const pushRes = await apiPost(
                  `asr/realtime/${encodeURIComponent(finishStreamId)}/audio`,
                  { pcmBase64: bufferToBase64(rem.buffer) },
                )
                if (pushRes?.ok === false) {
                  finishFailed = true
                  break
                }
                session.applyRealtimeResults?.(pushRes)
              }
              if (unmountedRef.current) {
                abortRealtimeStream(finishStreamId)
                return
              }
              if (!finishFailed) {
                const finRes = await apiPost(
                  `asr/realtime/${encodeURIComponent(finishStreamId)}/finish`,
                  {},
                )
                if (finRes?.ok === false) {
                  finishFailed = true
                } else {
                  session.applyRealtimeResults?.(finRes)
                }
              }
            } catch {
              finishFailed = true
            } finally {
              rt.phase = 'closed'
              rt.queue.length = 0
              rt.queuedBytes = 0
              rt.interimText = ''
              syncRealtimeInterim('')
              pendingRef.current = Math.max(0, pendingRef.current - 1)
              if (!unmountedRef.current) setPending(count => Math.max(0, count - 1))
            }
            if (finishFailed && !unmountedRef.current) {
              abortRealtimeStream(finishStreamId)
              setError('实时识别收尾失败，尾句已切回分段识别。')
              if (tailSamples !== undefined && tailStats !== undefined) {
                void flush(tailSamples, rate, tailStats)
              }
            }
          })()
          return
        }

        if (rt !== undefined && rt.phase === 'opening') {
          rt.phase = 'closed'
          if (rt.abortController !== undefined) {
            try { rt.abortController.abort() } catch { /* ignore */ }
            rt.abortController = undefined
          }
          rt.openingPcmChunks.length = 0
          rt.openingBytes = 0
          const deferred = rt.deferredSegments.splice(0)
          for (const seg of deferred) {
            void flush(seg.samples, seg.sampleRate, seg.stats)
          }
        }

        if (tailSamples !== undefined && tailStats !== undefined) {
          void flush(tailSamples, rate, tailStats)
        }
      }, [abortRealtimeStream, flush, syncRealtimeInterim, syncRealtimeState])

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
          if (context.state === 'suspended' && typeof context.resume === 'function') {
            try { Promise.resolve(context.resume()).catch(() => {}) } catch { /* ignore */ }
          }

          const capture = await ensureCaptureWorklet(context)
          if (epoch !== startEpochRef.current) {
            try { capture.processor.disconnect() } catch { /* ignore */ }
            try { context.close() } catch { /* ignore */ }
            if (ownsStream) {
              try { stream.getTracks().forEach(track => track.stop()) } catch { /* ignore */ }
              mediaRegistry.streams.delete(stream)
            }
            return false
          }

          const source = context.createMediaStreamSource(stream)
          const processor = capture.processor
          const sink = context.createGain()
          sink.gain.value = 0
          /** 一段的测量状态；每次切段后清零（含自适应迟滞 VAD 与 250ms 预卷环形缓冲）。 */
          const state = {
            sampleRate: capture.sampleRate,
            vad: createAdaptiveVad(committedNoiseFloorRef.current),
            preRoll: createPreRollBuffer(capture.sampleRate, ASR_PREROLL_MS),
            noiseCalibratedSynced: false,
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

          const startOpts = turnOptionsRef.current ?? {}
          const wantRealtime = startOpts.realtime !== false
            && startOpts.asrRealtime !== false
            && startOpts.config?.asrRealtime !== false
          const rt = {
            phase: wantRealtime ? 'opening' : 'disabled',
            streamId: undefined,
            provider: undefined,
            capturedSessionId: startOpts.sessionId,
            capturedLanguage: startOpts.language ?? language,
            openingPcmChunks: [],
            openingBytes: 0,
            deferredSegments: [],
            queue: [],
            queuedBytes: 0,
            inFlight: false,
            inFlightPromise: undefined,
            abortController: undefined,
            pushFailures: 0,
            interimText: '',
            hasUnfinalizedText: false,
            lastFinalEndMs: undefined,
            lastPushAt: 0,
            vadSegments: [],
          }

          const takeRealtimeSegmentStats = item => {
            if (rt.vadSegments.length > 0) {
              return mergeVadSegmentStats(rt.vadSegments.splice(0))
            }
            if (state.speech && state.speechMs > 0) {
              const snap = statsOf(state)
              state.chunks = []
              state.speechMs = 0
              state.silenceMs = 0
              state.pendingGapMs = 0
              state.energySum = 0
              state.energySq = 0
              state.energyCount = 0
              return snap
            }
            if (Number.isFinite(item?.beginMs) && Number.isFinite(item?.endMs) && item.endMs > item.beginMs) {
              const gapBeforeMs = Number.isFinite(rt.lastFinalEndMs) && item.beginMs >= rt.lastFinalEndMs
                ? Math.round(item.beginMs - rt.lastFinalEndMs)
                : 0
              return {
                speechMs: Math.max(1, Math.round(item.endMs - item.beginMs)),
                silenceMs: 0,
                gapBeforeMs,
                energyCv: 0,
              }
            }
            return undefined
          }

          const applyRealtimeResults = payload => {
            const list = Array.isArray(payload?.results)
              ? payload.results
              : (Array.isArray(payload?.data?.results) ? payload.data.results : [])
            if (list.length === 0) return
            let nextInterim = rt.interimText
            for (const item of list) {
              if (item === undefined || item === null || typeof item !== 'object') continue
              const itemText = typeof item.text === 'string' ? item.text.trim() : ''
              if (item.final === true) {
                nextInterim = ''
                rt.hasUnfinalizedText = false
                if (itemText !== '' && rt.capturedSessionId === turnOptionsRef.current?.sessionId) {
                  const segment = takeRealtimeSegmentStats(item)
                  const meta = {
                    mode: 'realtime',
                    realtime: true,
                    ...(rt.provider !== undefined ? { provider: rt.provider } : {}),
                    ...(Number.isFinite(item.beginMs) ? { beginMs: item.beginMs } : {}),
                    ...(Number.isFinite(item.endMs) ? { endMs: item.endMs } : {}),
                    ...(segment !== undefined ? { segment } : {}),
                  }
                  onTextRef.current?.(itemText, meta)
                  if (!unmountedRef.current) setError(undefined)
                }
                if (Number.isFinite(item.endMs)) rt.lastFinalEndMs = item.endMs
              } else {
                nextInterim = itemText
                rt.hasUnfinalizedText = itemText !== ''
              }
            }
            if (nextInterim !== rt.interimText) {
              rt.interimText = nextInterim
              syncRealtimeInterim(nextInterim)
            }
          }

          const degradeRealtime = noticeMessage => {
            if (rt.phase !== 'active') return
            const deadStreamId = rt.streamId
            rt.phase = 'fallback'
            rt.streamId = undefined
            rt.provider = undefined
            rt.queue.length = 0
            rt.queuedBytes = 0
            rt.inFlight = false
            rt.hasUnfinalizedText = false
            rt.interimText = ''
            rt.vadSegments.length = 0
            if (rt.abortController !== undefined) {
              try { rt.abortController.abort() } catch { /* ignore */ }
              rt.abortController = undefined
            }
            abortRealtimeStream(deadStreamId)
            syncRealtimeInterim('')
            syncRealtimeState({ active: false })
            if (!unmountedRef.current && epoch === startEpochRef.current && typeof noticeMessage === 'string' && noticeMessage !== '') {
              setError(noticeMessage)
            }
          }

          const pumpRealtime = () => {
            if (rt.phase !== 'active' || rt.inFlight) return
            if (rt.queuedBytes < REALTIME_CHUNK_BYTES) return
            const streamId = rt.streamId
            if (typeof streamId !== 'string' || streamId === '') return

            const chunk = drainPcmByteQueue(rt.queue, REALTIME_MAX_SEND_BYTES)
            if (chunk.byteLength === 0) return
            rt.queuedBytes = Math.max(0, rt.queuedBytes - chunk.byteLength)
            rt.inFlight = true
            const controller = typeof AbortController === 'function' ? new AbortController() : undefined
            rt.abortController = controller
            const pcmBase64 = bufferToBase64(chunk.buffer)

            const runPush = (async () => {
              try {
                const res = await apiPost(
                  `asr/realtime/${encodeURIComponent(streamId)}/audio`,
                  { pcmBase64 },
                  controller !== undefined ? { signal: controller.signal } : {},
                )
                if (rt.abortController === controller) rt.abortController = undefined
                if (rt.phase !== 'active' && rt.phase !== 'finishing') return
                if (res?.ok === false) {
                  const reason = res.reason ?? res.error ?? '流拒绝分片'
                  if (rt.phase === 'active') {
                    if (isFatalRealtimeStreamError(reason)) {
                      degradeRealtime(`实时识别流已失效（${reason}），已切回分段识别。`)
                      return
                    }
                    rt.pushFailures += 1
                    if (rt.pushFailures >= REALTIME_MAX_PUSH_FAILURES) {
                      degradeRealtime(`实时识别连接不稳定（${reason}），已切回分段识别。`)
                      return
                    }
                    if (rt.queuedBytes + chunk.byteLength > REALTIME_MAX_BACKLOG_BYTES) {
                      degradeRealtime('实时识别待发积压超过 2 秒，已切回分段识别。')
                      return
                    }
                    rt.queue.unshift(chunk)
                    rt.queuedBytes += chunk.byteLength
                  }
                  return
                }
                rt.pushFailures = 0
                rt.lastPushAt = voiceNowMs()
                applyRealtimeResults(res)
              } catch (failure) {
                if (rt.abortController === controller) rt.abortController = undefined
                if (controller?.signal?.aborted || failure?.name === 'AbortError') return
                if (rt.phase !== 'active') return
                const reason = failure instanceof Error ? failure.message : String(failure)
                if (isFatalRealtimeStreamError(reason)) {
                  degradeRealtime(`实时识别流已断开（${reason}），已切回分段识别。`)
                  return
                }
                rt.pushFailures += 1
                if (rt.pushFailures >= REALTIME_MAX_PUSH_FAILURES) {
                  degradeRealtime('实时识别连续请求失败，已切回分段识别。')
                  return
                }
                if (rt.queuedBytes + chunk.byteLength > REALTIME_MAX_BACKLOG_BYTES) {
                  degradeRealtime('实时识别待发积压超过 2 秒，已切回分段识别。')
                  return
                }
                rt.queue.unshift(chunk)
                rt.queuedBytes += chunk.byteLength
              } finally {
                rt.inFlight = false
                if (rt.inFlightPromise === runPush) rt.inFlightPromise = undefined
                if (rt.phase === 'active' && rt.pushFailures === 0 && rt.queuedBytes >= REALTIME_CHUNK_BYTES) {
                  pumpRealtime()
                }
              }
            })()

            rt.inFlightPromise = runPush
          }

          const processFrame = (pcmFrame, rms, frameMs, frameSampleRate) => {
            if (Number.isFinite(frameSampleRate) && frameSampleRate > 0 && frameSampleRate !== state.sampleRate) {
              state.sampleRate = frameSampleRate
              state.preRoll = createPreRollBuffer(frameSampleRate, ASR_PREROLL_MS)
            }

            const turn = turnOptionsRef.current?.turnEnd
            const echoGuard = turn?.echoGuard === true
            if (state.wasEchoGuard && !echoGuard) {
              // echoGuard 从 true → false：立刻丢弃残余扬声器回声尾巴、预卷缓冲与停顿基线！
              purgeAsrEchoState(state)
              rt.openingPcmChunks.length = 0
              rt.openingBytes = 0
              rt.queue.length = 0
              rt.queuedBytes = 0
              rt.vadSegments.length = 0
            }
            state.wasEchoGuard = echoGuard

            const vadSnap = state.vad.update(rms, frameMs, echoGuard)
            const speaking = vadSnap.speaking

            const now = voiceNowMs()
            const roundedFloor = Math.round(vadSnap.noiseFloor * 10000) / 10000
            const firstCalibSync = vadSnap.calibrated && !state.noiseCalibratedSynced
            if (
              firstCalibSync
              || (now - lastNoiseSyncAtRef.current >= 1500 && Math.abs(roundedFloor - committedNoiseFloorRef.current) >= 0.001)
            ) {
              if (firstCalibSync) state.noiseCalibratedSynced = true
              lastNoiseSyncAtRef.current = now
              if (roundedFloor !== committedNoiseFloorRef.current) {
                committedNoiseFloorRef.current = roundedFloor
                setNoiseFloor(roundedFloor)
              }
            }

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
                const rtHold = rt.phase === 'active'
                  && (rt.inFlight || rt.hasUnfinalizedText)
                  && silentFor < silenceMs + 1000
                if (!state.turnEndFired && state.sawVoice && pendingRef.current === 0 && !rtHold && silentFor >= silenceMs) {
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

            // echoGuard 期间严禁积攒扬声器回声帧、污染预卷环形缓冲或跨轮停顿基线 lastEndAt。
            if (echoGuard) {
              if (state.chunks.length > 0 || state.speech || state.preRoll.size > 0) purgeAsrEchoState(state)
              if (rt.phase === 'opening') {
                rt.openingPcmChunks.length = 0
                rt.openingBytes = 0
              } else if (rt.phase === 'active') {
                rt.queue.length = 0
                rt.queuedBytes = 0
                if (!rt.inFlight && rt.lastPushAt > 0 && now - rt.lastPushAt >= REALTIME_ECHO_KEEPALIVE_MS) {
                  const keepalive = new Uint8Array(REALTIME_CHUNK_BYTES)
                  rt.queue.push(keepalive)
                  rt.queuedBytes += keepalive.byteLength
                  pumpRealtime()
                }
              }
              return
            }

            if (rt.phase === 'opening' || rt.phase === 'active') {
              const pcm16k = state.sampleRate === REALTIME_PCM_RATE
                ? pcmFrame
                : resampleTo16k(pcmFrame, state.sampleRate)
              const pcmBytes = float32ToPcm16Le(pcm16k)
              if (pcmBytes.byteLength > 0) {
                if (rt.phase === 'opening') {
                  rt.openingPcmChunks.push(pcmBytes)
                  rt.openingBytes += pcmBytes.byteLength
                  while (rt.openingBytes > REALTIME_MAX_BACKLOG_BYTES && rt.openingPcmChunks.length > 0) {
                    const dropped = rt.openingPcmChunks.shift()
                    rt.openingBytes -= dropped.byteLength
                  }
                } else {
                  rt.queue.push(pcmBytes)
                  rt.queuedBytes += pcmBytes.byteLength
                  if (rt.queuedBytes > REALTIME_MAX_BACKLOG_BYTES) {
                    degradeRealtime('实时识别待发积压超过 2 秒，已切回分段识别。')
                  } else if (!rt.inFlight && rt.queuedBytes >= REALTIME_CHUNK_BYTES) {
                    pumpRealtime()
                  }
                }
              }
            }

            if (speaking && !state.speech) {
              state.speech = true
              state.pendingGapMs = state.lastEndAt === undefined ? 0 : Math.max(0, now - state.lastEndAt)
              // 开口触发沿：立即把前 250ms 环形预卷音频头拼入本段开头，防止吞字首与短词截断。
              const preRollHead = state.preRoll.drain()
              state.chunks = preRollHead.length > 0 ? [preRollHead] : []
              state.speechMs = 0
              state.silenceMs = 0
              state.energySum = 0
              state.energySq = 0
              state.energyCount = 0
            }
            if (!state.speech) {
              state.preRoll.push(pcmFrame)
              return
            }

            state.chunks.push(pcmFrame)
            if (speaking) {
              state.preRoll.clear()
              state.speechMs += frameMs
              state.energySum += rms
              state.energySq += rms * rms
              state.energyCount += 1
              state.silenceMs = 0
            } else {
              state.preRoll.push(pcmFrame)
              state.silenceMs += frameMs
            }

            const done = state.silenceMs >= ASR_SILENCE_MS
              || state.speechMs + state.silenceMs >= ASR_MAX_SEGMENT_MS
            if (!done) return
            if (state.silenceMs < ASR_PREROLL_MS) state.preRoll.clear()
            const merged = mergeChunks(state.chunks)
            const stats = statsOf(state)
            state.chunks = []
            state.speech = false
            state.lastEndAt = now
            if (stats.speechMs >= ASR_MIN_SEGMENT_MS) {
              if (rt.phase === 'active') {
                // 实时模式下不再上传分段 WAV 转写，仅保留本地语流片段测量供 final 结果合并。
                if (rt.vadSegments.length < 16) rt.vadSegments.push(stats)
              } else if (rt.phase === 'opening') {
                rt.deferredSegments.push({ samples: merged, sampleRate: state.sampleRate, stats })
              } else {
                void flush(merged, state.sampleRate, stats)
              }
            }
          }

          if (capture.mode === 'worklet' && processor.port !== undefined) {
            processor.port.onmessage = event => {
              const payload = event?.data
              if (
                payload === undefined
                || payload === null
                || payload.pcm === undefined
                || payload.pcm === null
                || !(payload.pcm.length > 0)
              ) {
                return
              }
              processFrame(payload.pcm, payload.rms, payload.frameMs, payload.sampleRate || capture.sampleRate)
            }
          } else {
            processor.onaudioprocess = event => {
              const input = event.inputBuffer.getChannelData(0)
              let sum = 0
              for (let index = 0; index < input.length; index += 1) sum += input[index] * input[index]
              const rms = Math.sqrt(sum / input.length)
              const frameMs = (input.length / context.sampleRate) * 1000
              processFrame(new Float32Array(input), rms, frameMs, context.sampleRate)
            }
          }

          source.connect(processor)
          processor.connect(sink)
          sink.connect(context.destination)
          const currentSession = {
            context,
            source,
            processor,
            captureMode: capture.mode,
            sink,
            stream,
            ownsStream,
            state,
            rt,
            applyRealtimeResults,
          }
          sessionRef.current = currentSession
          syncRealtimeInterim('')
          syncRealtimeState({ active: false })
          setActive(true)
          setError(undefined)

          if (wantRealtime) {
            const openController = typeof AbortController === 'function' ? new AbortController() : undefined
            rt.abortController = openController
            void (async () => {
              try {
                const openRes = await apiPost(
                  'asr/realtime/open',
                  {
                    ...(rt.capturedSessionId !== undefined ? { sessionId: rt.capturedSessionId } : {}),
                    language: rt.capturedLanguage,
                  },
                  openController !== undefined ? { signal: openController.signal } : {},
                )
                if (rt.abortController === openController) rt.abortController = undefined
                const streamId = typeof openRes?.streamId === 'string' ? openRes.streamId.trim() : ''
                const openedOk = openRes?.ok !== false && streamId !== ''
                if (
                  unmountedRef.current
                  || epoch !== startEpochRef.current
                  || sessionRef.current !== currentSession
                  || rt.phase !== 'opening'
                ) {
                  if (openedOk) abortRealtimeStream(streamId)
                  return
                }
                if (!openedOk) {
                  // open 阶段返回 ok:false（不支持/未配置百炼）：静默回落分段识别，不报错、不丢帧。
                  rt.phase = 'fallback'
                  rt.openingPcmChunks.length = 0
                  rt.openingBytes = 0
                  const deferred = rt.deferredSegments.splice(0)
                  for (const seg of deferred) {
                    void flush(seg.samples, seg.sampleRate, seg.stats)
                  }
                  syncRealtimeState({ active: false })
                  return
                }
                rt.phase = 'active'
                rt.streamId = streamId
                rt.provider = typeof openRes?.provider === 'string' && openRes.provider.trim() !== ''
                  ? openRes.provider.trim()
                  : undefined
                rt.lastPushAt = voiceNowMs()
                rt.deferredSegments.length = 0
                if (rt.openingPcmChunks.length > 0) {
                  for (const pcmChunk of rt.openingPcmChunks) {
                    rt.queue.push(pcmChunk)
                    rt.queuedBytes += pcmChunk.byteLength
                  }
                  rt.openingPcmChunks.length = 0
                  rt.openingBytes = 0
                }
                syncRealtimeState({
                  active: true,
                  ...(rt.provider !== undefined ? { provider: rt.provider } : {}),
                })
                if (rt.queuedBytes > REALTIME_MAX_BACKLOG_BYTES) {
                  degradeRealtime('实时识别待发积压超过 2 秒，已切回分段识别。')
                } else if (rt.queuedBytes >= REALTIME_CHUNK_BYTES) {
                  pumpRealtime()
                }
              } catch {
                if (rt.abortController === openController) rt.abortController = undefined
                if (
                  unmountedRef.current
                  || epoch !== startEpochRef.current
                  || sessionRef.current !== currentSession
                  || rt.phase !== 'opening'
                ) {
                  return
                }
                // Gate 3 接线前 HTTP 404/400 或不支持实时流：静默回落现有分段识别。
                rt.phase = 'fallback'
                rt.openingPcmChunks.length = 0
                rt.openingBytes = 0
                const deferred = rt.deferredSegments.splice(0)
                for (const seg of deferred) {
                  void flush(seg.samples, seg.sampleRate, seg.stats)
                }
                syncRealtimeState({ active: false })
              }
            })()
          }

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
      }, [abortRealtimeStream, flush, language, supported, syncRealtimeInterim, syncRealtimeState])

      useEffect(() => {
        unmountedRef.current = false
        return () => {
          unmountedRef.current = true
          startEpochRef.current += 1
          startingRef.current = false
          const session = sessionRef.current
          sessionRef.current = undefined
          if (session === undefined) return
          if (session.rt !== undefined) {
            const activeStreamId = session.rt.streamId
            session.rt.phase = 'closed'
            session.rt.streamId = undefined
            session.rt.queue.length = 0
            session.rt.queuedBytes = 0
            if (session.rt.abortController !== undefined) {
              try { session.rt.abortController.abort() } catch { /* ignore */ }
              session.rt.abortController = undefined
            }
            abortRealtimeStream(activeStreamId)
          }
          if (session.captureMode === 'worklet' && session.processor?.port !== undefined) {
            try {
              session.processor.port.onmessage = null
              session.processor.port.postMessage({ type: 'stop' })
            } catch { /* ignore */ }
          } else if (session.processor !== undefined) {
            try { session.processor['onaudioprocess'] = null } catch { /* ignore */ }
          }
          try { session.processor.disconnect() } catch { /* ignore */ }
          try { session.source.disconnect() } catch { /* ignore */ }
          try { session.sink.disconnect() } catch { /* ignore */ }
          if (session.ownsStream) {
            try { session.stream.getTracks().forEach(track => track.stop()) } catch { /* ignore */ }
            mediaRegistry.streams.delete(session.stream)
          }
          try { session.context.close() } catch { /* ignore */ }
          session.state.chunks = []
          session.state.preRoll?.clear()
        }
      }, [abortRealtimeStream])

      return {
        supported,
        active,
        error,
        pending,
        timing,
        noiseFloor,
        realtime,
        start,
        stop,
        interim: realtime.active ? realtimeInterim : (pending > 0 ? '正在转写…' : ''),
      }
    }


