    // ── audio worklet, adaptive hysteresis VAD, pre-roll & stereo mixer ──

    const CAPTURE_WORKLET_NAME = 'dsh-iv-capture-processor'
    const CAPTURE_FRAME_MS = 20
    const CAPTURE_FALLBACK_BUFFER_SIZE = 1024
    const CAPTURE_WORKLET_TIMEOUT_MS = 1500

    const VAD_NOISE_FLOOR_MIN = 0.003
    const VAD_NOISE_FLOOR_MAX = 0.045
    const VAD_NOISE_FLOOR_INIT = 0.0046
    const VAD_CALIBRATION_MS = 600
    const VAD_PLOSIVE_HOLD_MS = 60
    const ASR_PREROLL_MS = 250

    /**
     * 共用的 AudioContext。
     *
     * **为什么是共用的。** 浏览器的规则是「没有用户手势就没有跑起来的音频上下文」：
     * 手势里建的那个是 `running`，之后（比如助手的回复到了才播报）再建一个只会
     * 是 `suspended`。
     *
     * 这对口型与立体声混音是**要害**：`createMediaElementSource` 会把这个 `<audio>`
     * 的输出**接管**进音频图——上下文没跑起来，声音就没有了。所以：
     *
     *   1. 只在 `unlockAudio()`（第一次用户手势）或运行时入口里建它；
     *   2. 接分析器/混音器之前先看 `state === 'running'`；
     *   3. 同一个 `HTMLMediaElement` 终生只能调一次 `createMediaElementSource`，
     *      必须用 `WeakMap` 复用同一个源节点供口型分析器与双轨混音器共享。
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

    /** 每个 `<audio>` 元素唯一对应的 `MediaElementAudioSourceNode` 缓存。 */
    const mediaElementSourceMap = typeof WeakMap === 'function' ? new WeakMap() : undefined
    /** 活跃的双轨混音器集合：当 TTS `<audio>` 首次延迟创建并开播时自动补挂右声道。 */
    const activeAudioMixers = new Set()
    let latestTtsAudioElement

    /**
     * 获取或创建 `<audio>` 在共用音频图上的唯一源节点，并确保已连到扬声器输出。
     *
     * @param {AudioContext} context
     * @param {HTMLMediaElement} audioElement
     * @returns {{context: AudioContext, source: MediaElementAudioSourceNode}|undefined}
     */
    function ensureMediaElementSource(context, audioElement) {
      if (context === undefined || audioElement === undefined || audioElement === null) return undefined
      const existing = mediaElementSourceMap?.get(audioElement)
      if (existing !== undefined) return existing
      if (context.state !== 'running') return undefined
      try {
        const source = context.createMediaElementSource(audioElement)
        // ★ 必须连回 destination，否则接管进 WebAudio 后面试官在扬声器里会失声。
        source.connect(context.destination)
        const entry = { context, source }
        mediaElementSourceMap?.set(audioElement, entry)
        return entry
      } catch {
        return undefined
      }
    }

    /** 记录最新播报 `<audio>` 元素并通知在场混音器把面试官轨接入右声道。 */
    function notifyMixersOfTtsAudio(audioElement) {
      if (audioElement === undefined || audioElement === null) return
      latestTtsAudioElement = audioElement
      for (const mixer of activeAudioMixers) {
        try { mixer.onTtsAudioReady(audioElement) } catch { /* 单路混音异常不影响播报 */ }
      }
    }

    /**
     * 生成内联 Blob `AudioWorkletProcessor` 源码文本。
     *
     * 按 20ms 等比帧（16kHz 下为 320 samples，48kHz 下为 960 samples）在音频渲染线程内
     * 计算帧 RMS，并在宿主采样率高于 16kHz 时直接在 Worklet 内完成跨帧连续的盒式低通
     * 抗混叠 + 线性插值 16kHz 下采样，通过 Transferable `ArrayBuffer` 零拷贝回传主线程。
     */
    function buildCaptureWorkletSource() {
      return [
        `'use strict'`,
        `class DshIvCaptureProcessor extends AudioWorkletProcessor {`,
        `  constructor(options) {`,
        `    super()`,
        `    const hostRate = (typeof sampleRate === 'number' && sampleRate > 0)`,
        `      ? sampleRate`,
        `      : (options && options.processorOptions && options.processorOptions.sampleRate) || 16000`,
        `    this._hostRate = hostRate`,
        `    this._targetRate = hostRate > 16000 ? 16000 : hostRate`,
        `    this._frameSize = Math.max(128, Math.round((hostRate * ${CAPTURE_FRAME_MS}) / 1000))`,
        `    this._buffer = new Float32Array(this._frameSize)`,
        `    this._offset = 0`,
        `    this._alive = true`,
        `    const ratio = hostRate / this._targetRate`,
        `    const kernel = ratio > 1 ? Math.max(2, Math.round(ratio)) : 1`,
        `    this._halfLeft = Math.floor((kernel - 1) / 2)`,
        `    this._halfRight = kernel - 1 - this._halfLeft`,
        `    this._history = this._halfLeft > 0 ? new Float32Array(this._halfLeft) : null`,
        `    this._hasHistory = false`,
        `    this.port.onmessage = event => {`,
        `      if (event && event.data && event.data.type === 'stop') this._alive = false`,
        `    }`,
        `  }`,
        `  _downsample16k(frame) {`,
        `    const srcLength = frame.length`,
        `    if (this._hostRate <= 16000) {`,
        `      const copy = new Float32Array(srcLength)`,
        `      copy.set(frame)`,
        `      return copy`,
        `    }`,
        `    const ratio = this._hostRate / 16000`,
        `    const outLength = Math.max(1, Math.round(srcLength / ratio))`,
        `    const filtered = new Float32Array(srcLength)`,
        `    const halfLeft = this._halfLeft`,
        `    const halfRight = this._halfRight`,
        `    const hist = this._history`,
        `    const hasHist = this._hasHistory && hist !== null`,
        `    for (let i = 0; i < srcLength; i += 1) {`,
        `      let sum = 0`,
        `      let count = 0`,
        `      for (let k = i - halfLeft; k <= i + halfRight; k += 1) {`,
        `        if (k < 0) {`,
        `          if (hasHist) {`,
        `            sum += hist[hist.length + k]`,
        `            count += 1`,
        `          }`,
        `        } else if (k < srcLength) {`,
        `          sum += frame[k]`,
        `          count += 1`,
        `        }`,
        `      }`,
        `      filtered[i] = count > 0 ? sum / count : frame[i]`,
        `    }`,
        `    if (hist !== null && srcLength >= hist.length) {`,
        `      hist.set(frame.subarray(srcLength - hist.length))`,
        `      this._hasHistory = true`,
        `    }`,
        `    const output = new Float32Array(outLength)`,
        `    for (let i = 0; i < outLength; i += 1) {`,
        `      const pos = Math.min(srcLength - 1, i * ratio)`,
        `      const i0 = Math.floor(pos)`,
        `      const i1 = Math.min(srcLength - 1, i0 + 1)`,
        `      const frac = pos - i0`,
        `      output[i] = filtered[i0] * (1 - frac) + filtered[i1] * frac`,
        `    }`,
        `    return output`,
        `  }`,
        `  process(inputs) {`,
        `    if (!this._alive) return false`,
        `    const input = inputs && inputs[0]`,
        `    const channel = input && input[0]`,
        `    if (!channel || channel.length === 0) return true`,
        `    let readOffset = 0`,
        `    while (readOffset < channel.length) {`,
        `      const space = this._frameSize - this._offset`,
        `      const take = Math.min(space, channel.length - readOffset)`,
        `      this._buffer.set(channel.subarray(readOffset, readOffset + take), this._offset)`,
        `      this._offset += take`,
        `      readOffset += take`,
        `      if (this._offset >= this._frameSize) {`,
        `        let sum = 0`,
        `        for (let i = 0; i < this._frameSize; i += 1) {`,
        `          const sample = this._buffer[i]`,
        `          sum += sample * sample`,
        `        }`,
        `        const rms = Math.sqrt(sum / this._frameSize)`,
        `        const pcm = this._downsample16k(this._buffer)`,
        `        const frameMs = (this._frameSize / this._hostRate) * 1000`,
        `        this.port.postMessage({`,
        `          pcm,`,
        `          rms,`,
        `          frameMs,`,
        `          sampleRate: this._targetRate,`,
        `        }, [pcm.buffer])`,
        `        this._offset = 0`,
        `      }`,
        `    }`,
        `    return true`,
        `  }`,
        `}`,
        `registerProcessor('${CAPTURE_WORKLET_NAME}', DshIvCaptureProcessor)`,
      ].join('\n')
    }

    /** 按 AudioContext 实例缓存已注册的 Worklet 模块 Promise，避免重复注册并及时回收 Blob URL。 */
    const captureWorkletRegistrations = typeof WeakMap === 'function' ? new WeakMap() : undefined

    function registerWorkletOnContext(audioContext, timeoutMs = CAPTURE_WORKLET_TIMEOUT_MS) {
      const cached = captureWorkletRegistrations?.get(audioContext)
      if (cached !== undefined) return cached

      const promise = (async () => {
        let blobUrl
        let timer
        try {
          const blob = new Blob([buildCaptureWorkletSource()], { type: 'application/javascript' })
          blobUrl = URL.createObjectURL(blob)
          const addPromise = audioContext.audioWorklet.addModule(blobUrl)
          const timeoutPromise = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('AudioWorklet addModule timeout')), timeoutMs)
          })
          await Promise.race([addPromise, timeoutPromise])
          return true
        } catch {
          captureWorkletRegistrations?.delete(audioContext)
          return false
        } finally {
          if (timer !== undefined) clearTimeout(timer)
          if (typeof blobUrl === 'string') {
            try { URL.revokeObjectURL(blobUrl) } catch { /* 已回收 */ }
          }
        }
      })()

      captureWorkletRegistrations?.set(audioContext, promise)
      return promise
    }

    /**
     * 为给定 `AudioContext` 构建录音采样节点：优先内联 Blob `AudioWorkletNode`（20ms 帧），
     * 在不支持 `AudioWorklet`、CSP 拦截 `blob:` 或测试沙箱中自动无缝降级到 `ScriptProcessorNode(1024, 1, 1)`。
     *
     * @param {AudioContext} audioContext
     * @param {{timeoutMs?: number, fallbackBufferSize?: number}} [options]
     * @returns {Promise<{mode: 'worklet'|'script-processor', node: AudioNode, processor: AudioNode, sampleRate: number}>}
     */
    async function ensureCaptureWorklet(audioContext, options = {}) {
      const fallbackSize = options.fallbackBufferSize ?? CAPTURE_FALLBACK_BUFFER_SIZE
      const WorkletNodeCtor = typeof window !== 'undefined'
        ? (window.AudioWorkletNode ?? (typeof AudioWorkletNode === 'function' ? AudioWorkletNode : undefined))
        : (typeof AudioWorkletNode === 'function' ? AudioWorkletNode : undefined)

      const canTryWorklet = audioContext !== undefined
        && audioContext !== null
        && audioContext.audioWorklet !== undefined
        && typeof audioContext.audioWorklet.addModule === 'function'
        && typeof WorkletNodeCtor === 'function'
        && typeof Blob === 'function'
        && typeof URL !== 'undefined'
        && typeof URL.createObjectURL === 'function'

      if (canTryWorklet) {
        const registered = await registerWorkletOnContext(audioContext, options.timeoutMs)
        if (registered) {
          try {
            const hostRate = Number(audioContext.sampleRate) > 0 ? audioContext.sampleRate : 16000
            const node = new WorkletNodeCtor(audioContext, CAPTURE_WORKLET_NAME, {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [1],
              processorOptions: { sampleRate: hostRate },
            })
            return {
              mode: 'worklet',
              node,
              processor: node,
              sampleRate: hostRate > 16000 ? 16000 : hostRate,
            }
          } catch {
            // 构造节点失败（例如沙箱桩不完整）：平滑回落到 ScriptProcessorNode。
          }
        }
      }

      const processor = audioContext.createScriptProcessor(fallbackSize, 1, 1)
      return {
        mode: 'script-processor',
        node: processor,
        processor,
        sampleRate: Number(audioContext.sampleRate) > 0 ? audioContext.sampleRate : 16000,
      }
    }

    /** 将环境底噪限制在合理物理边界 `[0.003, 0.045]` 内。 */
    function clampNoiseFloor(value) {
      const num = Number(value)
      if (!Number.isFinite(num)) return VAD_NOISE_FLOOR_INIT
      return Math.min(VAD_NOISE_FLOOR_MAX, Math.max(VAD_NOISE_FLOOR_MIN, num))
    }

    /**
     * 根据当前环境底噪计算双门限迟滞（Hysteresis）开口与维持阈值。
     *
     * @param {number} noiseFloor
     * @returns {{noiseFloor: number, onsetThreshold: number, sustainThreshold: number}}
     */
    function computeVadThresholds(noiseFloor) {
      const floor = clampNoiseFloor(noiseFloor)
      return {
        noiseFloor: floor,
        onsetThreshold: Math.max(0.008, floor * 2.6),
        sustainThreshold: Math.max(0.0055, floor * 1.7),
      }
    }

    /**
     * 自适应环境底噪校准 + 双门限迟滞 VAD。
     *
     * - 开麦最初 ~600ms 快速采集环境底噪分位数基线（排除突发大音量人声污染）；
     * - 持续静音期采用非对称指数滑动分位数更新（下探快、上浮慢），严格钳位在 `0.003 .. 0.045`；
     * - `echoGuard` 期间冻结底噪上浮，防止面试官扬声器回声抬高麦克风门限导致切回聆听后耳背；
     * - 双门限迟滞：`onsetThreshold` 触发进入说话态，`sustainThreshold` 维持说话态，
     *   并保留 60ms 塞音闭塞桥接窗（使「好的 / 是的」中清塞音 `d` 后的轻声字尾只需过 `sustainThreshold`）。
     */
    function createAdaptiveVad(initialNoiseFloor = VAD_NOISE_FLOOR_INIT) {
      let noiseFloor = clampNoiseFloor(initialNoiseFloor)
      let active = false
      let holdMs = 0
      let calibrationMs = 0
      let calibrated = false
      const calibrationSamples = []

      const quantileOf = (values, q) => {
        if (values.length === 0) return noiseFloor
        const sorted = [...values].sort((a, b) => a - b)
        const pos = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)))
        return sorted[pos]
      }

      return {
        update(rms, frameMs, echoGuard = false) {
          const safeRms = Number.isFinite(rms) && rms >= 0 ? rms : 0
          const safeFrameMs = Number.isFinite(frameMs) && frameMs > 0 ? frameMs : CAPTURE_FRAME_MS
          const dt = Math.min(0.12, safeFrameMs / 1000)

          if (echoGuard) {
            active = false
            holdMs = 0
            // 回声保护期只允许向更安静的下界收敛，绝不让扬声器声把底噪顶高。
            if (safeRms < noiseFloor) {
              const downStep = 1 - Math.exp(-dt / 0.4)
              noiseFloor = clampNoiseFloor(noiseFloor + (safeRms - noiseFloor) * downStep)
            }
            const thresholds = computeVadThresholds(noiseFloor)
            return {
              speaking: false,
              active: false,
              noiseFloor: thresholds.noiseFloor,
              onsetThreshold: thresholds.onsetThreshold,
              sustainThreshold: thresholds.sustainThreshold,
              calibrated,
            }
          }

          const currentThresholds = computeVadThresholds(noiseFloor)
          let speaking = false
          if (!active) {
            if (safeRms >= currentThresholds.onsetThreshold) {
              active = true
              holdMs = VAD_PLOSIVE_HOLD_MS
              speaking = true
            }
          } else if (safeRms >= currentThresholds.sustainThreshold) {
            holdMs = VAD_PLOSIVE_HOLD_MS
            speaking = true
          } else {
            speaking = false
            holdMs -= safeFrameMs
            if (holdMs <= 0) {
              active = false
              holdMs = 0
            }
          }

          // 开麦前 ~600ms 环境底噪快速校准：仅吸纳非强人声的环境帧（<= 0.052），
          // 既能让空调/风扇稳态底噪在 600ms 内到位，又不怕用户一开麦立刻大声说话污染底噪。
          if (!calibrated) {
            calibrationMs += safeFrameMs
            if (safeRms <= 0.052 && (!speaking || safeRms <= VAD_NOISE_FLOOR_MAX)) {
              calibrationSamples.push(safeRms)
              if (calibrationSamples.length >= 3) {
                const estimate = clampNoiseFloor(quantileOf(calibrationSamples, 0.38))
                noiseFloor = clampNoiseFloor(noiseFloor * 0.45 + estimate * 0.55)
              }
            }
            if (calibrationMs >= VAD_CALIBRATION_MS) {
              if (calibrationSamples.length > 0) {
                noiseFloor = clampNoiseFloor(quantileOf(calibrationSamples, 0.38))
                calibrationSamples.length = 0
              }
              calibrated = true
            }
          } else if (!speaking && !active) {
            // 持续静音期：非对称指数滑动分位数更新（下探 τ≈0.35s，上浮 τ≈1.4s，约对应 P20~P25 底噪分位数）。
            if (safeRms <= noiseFloor) {
              const stepDown = 1 - Math.exp(-dt / 0.35)
              noiseFloor = clampNoiseFloor(noiseFloor + (safeRms - noiseFloor) * stepDown)
            } else if (safeRms <= VAD_NOISE_FLOOR_MAX) {
              const stepUp = 1 - Math.exp(-dt / 1.4)
              noiseFloor = clampNoiseFloor(noiseFloor + (safeRms - noiseFloor) * stepUp)
            }
          }

          const nextThresholds = computeVadThresholds(noiseFloor)
          return {
            speaking,
            active,
            noiseFloor: nextThresholds.noiseFloor,
            onsetThreshold: nextThresholds.onsetThreshold,
            sustainThreshold: nextThresholds.sustainThreshold,
            calibrated,
          }
        },

        resetSpeech() {
          active = false
          holdMs = 0
        },

        getState() {
          return {
            ...computeVadThresholds(noiseFloor),
            active,
            calibrated,
          }
        },
      }
    }

    /**
     * 固定容量环形 PCM 预卷缓冲区（默认 250ms）。
     *
     * 静音期间以 O(1) 零分配环形覆写保留最近 250ms 的单声道浮点采样；
     * 一旦 VAD 检测到 `speaking` 上升沿，`drain()` 按时间顺序导出这 250ms 音频头并清空，
     * 彻底杜绝吞字首辅音与「对 / 好的 / 是的」短确认词被截断。
     */
    class PreRollRingBuffer {
      constructor(sampleRate = 16000, durationMs = ASR_PREROLL_MS) {
        const safeRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 16000
        const safeMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : ASR_PREROLL_MS
        this.sampleRate = safeRate
        this.durationMs = safeMs
        this.capacity = Math.max(1, Math.ceil((safeRate * safeMs) / 1000))
        this.buffer = new Float32Array(this.capacity)
        this.writeIndex = 0
        this.size = 0
      }

      push(samples) {
        if (
          samples === undefined
          || samples === null
          || typeof samples.length !== 'number'
          || samples.length === 0
          || typeof samples.subarray !== 'function'
        ) {
          return
        }
        const len = samples.length
        if (len >= this.capacity) {
          this.buffer.set(samples.subarray(len - this.capacity), 0)
          this.writeIndex = 0
          this.size = this.capacity
          return
        }
        const firstPart = Math.min(len, this.capacity - this.writeIndex)
        this.buffer.set(samples.subarray(0, firstPart), this.writeIndex)
        const remaining = len - firstPart
        if (remaining > 0) {
          this.buffer.set(samples.subarray(firstPart), 0)
        }
        this.writeIndex = (this.writeIndex + len) % this.capacity
        this.size = Math.min(this.capacity, this.size + len)
      }

      drain() {
        if (this.size === 0) return new Float32Array(0)
        const out = new Float32Array(this.size)
        if (this.size < this.capacity) {
          out.set(this.buffer.subarray(0, this.size), 0)
        } else {
          const tailLen = this.capacity - this.writeIndex
          out.set(this.buffer.subarray(this.writeIndex, this.capacity), 0)
          if (this.writeIndex > 0) {
            out.set(this.buffer.subarray(0, this.writeIndex), tailLen)
          }
        }
        this.clear()
        return out
      }

      clear() {
        this.writeIndex = 0
        this.size = 0
      }
    }

    function createPreRollBuffer(sampleRate = 16000, durationMs = ASR_PREROLL_MS) {
      return new PreRollRingBuffer(sampleRate, durationMs)
    }

    /**
     * 双声道立体声面试混音辅助器：
     * - 左声道（Channel 0）：候选人麦克风（不回放至扬声器，且原 `micStream` 保持纯净独立送 ASR，绝不混入 TTS！）；
     * - 右声道（Channel 1）：面试官 `<audio>` 输出（支持创建时已存在或播报开始时惰性接入，与口型分析器安全共用同一源节点）。
     *
     * @param {MediaStream|undefined} micStream
     * @param {(() => HTMLMediaElement|undefined)|HTMLMediaElement} [getTtsAudioElement]
     * @returns {{stream: MediaStream|undefined, mixed: boolean, attachTts: (audio?: HTMLMediaElement) => boolean, dispose: () => void}}
     */
    function createInterviewAudioMixer(micStream, getTtsAudioElement) {
      const resolveTtsElement = () => {
        if (typeof getTtsAudioElement === 'function') {
          return getTtsAudioElement() ?? latestTtsAudioElement
        }
        if (getTtsAudioElement !== undefined && getTtsAudioElement !== null) {
          return getTtsAudioElement
        }
        return latestTtsAudioElement
      }

      const context = audioGraphContext()
      if (
        context === undefined
        || typeof context.createChannelMerger !== 'function'
        || typeof context.createMediaStreamDestination !== 'function'
      ) {
        return {
          stream: micStream,
          mixed: false,
          attachTts: () => false,
          dispose: () => {},
        }
      }

      if (context.state === 'suspended' && typeof context.resume === 'function') {
        try { Promise.resolve(context.resume()).catch(() => {}) } catch { /* ignore */ }
      }

      let merger
      let destination
      let micSource
      let micGain
      let ttsGain
      let connectedTtsSource
      let disposed = false

      try {
        merger = context.createChannelMerger(2)
        destination = context.createMediaStreamDestination()
        try { destination.channelCount = 2 } catch { /* 部分浏览器只读，默认已是双声道 */ }
        merger.connect(destination)

        const hasMicAudio = micStream !== undefined
          && micStream !== null
          && typeof micStream.getAudioTracks === 'function'
          && micStream.getAudioTracks().some(track => track.readyState === 'live')

        if (hasMicAudio) {
          micSource = context.createMediaStreamSource(micStream)
          micGain = context.createGain()
          micGain.gain.value = 1
          micSource.connect(micGain)
          // 左声道（input 0）：候选人麦克风。
          micGain.connect(merger, 0, 0)
        }

        ttsGain = context.createGain()
        ttsGain.gain.value = 1
        // 右声道（input 1）：面试官 TTS `<audio>`。
        ttsGain.connect(merger, 0, 1)
      } catch {
        try { micSource?.disconnect() } catch { /* ignore */ }
        try { micGain?.disconnect() } catch { /* ignore */ }
        try { ttsGain?.disconnect() } catch { /* ignore */ }
        try { merger?.disconnect() } catch { /* ignore */ }
        return {
          stream: micStream,
          mixed: false,
          attachTts: () => false,
          dispose: () => {},
        }
      }

      const attachTts = explicitAudio => {
        if (disposed) return false
        const target = explicitAudio ?? resolveTtsElement()
        if (target === undefined || target === null) return false
        const entry = ensureMediaElementSource(context, target)
        if (entry === undefined) return false
        if (connectedTtsSource === entry.source) return true
        if (connectedTtsSource !== undefined) {
          try { connectedTtsSource.disconnect(ttsGain) } catch { /* ignore */ }
        }
        try {
          entry.source.connect(ttsGain)
          connectedTtsSource = entry.source
          return true
        } catch {
          return false
        }
      }

      const mixerHook = {
        onTtsAudioReady(audioEl) {
          const expected = typeof getTtsAudioElement === 'function'
            ? getTtsAudioElement()
            : getTtsAudioElement
          if (expected === undefined || expected === null || expected === audioEl) {
            attachTts(audioEl)
          }
        },
      }
      activeAudioMixers.add(mixerHook)
      attachTts()

      const dispose = () => {
        if (disposed) return
        disposed = true
        activeAudioMixers.delete(mixerHook)
        if (connectedTtsSource !== undefined && ttsGain !== undefined) {
          try { connectedTtsSource.disconnect(ttsGain) } catch { /* ignore */ }
          connectedTtsSource = undefined
        }
        try { micSource?.disconnect() } catch { /* ignore */ }
        try { micGain?.disconnect() } catch { /* ignore */ }
        try { ttsGain?.disconnect() } catch { /* ignore */ }
        try { merger?.disconnect() } catch { /* ignore */ }
      }

      return {
        stream: destination.stream,
        mixed: true,
        attachTts,
        dispose,
      }
    }
