/**
 * 设置页：**能改的都能生效，不能改的明确说只读。**
 *
 * 这一页不是 DSH 设置页的替代品，是「模拟面试间」自己的控制台：
 *
 *   可改：默认规格与助手模型 / 语音识别链路与准实时开关 / 播报模型与可搜索音色（含自定义音色） /
 *         摄像头采集后端与路径 / 录像与录音及自动合成开关 / 形象包导入管理 / 面试间保护开关
 *   只读：数据根、产物清单、宿主模型目录——这些是"事实"，不是"偏好"
 *
 * 写入走 `POST /settings`（白名单 + 规格校验）；**配置文件里显式写过的项
 * 会拒绝面板覆盖，并说明原因**，不会假装保存成功。
 */
const MAX_AVATAR_PACKAGE_BYTES = 15 * 1024 * 1024

/** 按音色已有字段提取分组标题；无结构化字段时退回首字母。 */
function voiceGroupName(voice) {
  if (voice?.custom === true) return '自定义'
  const explicitGroup = typeof voice?.groupLabel === 'string' && voice.groupLabel.trim() !== ''
    ? voice.groupLabel.trim()
    : (typeof voice?.group === 'string' && voice.group.trim() !== '' ? voice.group.trim() : '')
  if (explicitGroup !== '') return explicitGroup
  const lang = typeof voice?.language === 'string' && voice.language.trim() !== ''
    ? voice.language.trim()
    : (typeof voice?.lang === 'string' && voice.lang.trim() !== '' ? voice.lang.trim() : '')
  const rawGender = typeof voice?.gender === 'string' ? voice.gender.trim().toLowerCase() : ''
  const gender = rawGender === 'female' ? '女声' : (rawGender === 'male' ? '男声' : (typeof voice?.gender === 'string' ? voice.gender.trim() : ''))
  const style = typeof voice?.style === 'string' ? voice.style.trim() : ''
  const parts = [lang, gender, style].filter(part => part !== '')
  if (parts.length > 0) return parts.join(' · ')
  const basis = String(voice?.id || voice?.label || '').trim()
  if (basis === '') return '#'
  const first = basis[0]
  return /^[A-Za-z]$/.test(first) ? first.toUpperCase() : first
}

/** 将自定义音色与系统音色合并为分组列表（自定义分组置顶）。 */
function buildGroupedVoices(systemVoices, customVoices, currentModel) {
  const seen = new Set()
  const entries = []
  const modelId = String(currentModel ?? '').trim()
  const sortedCustom = [...(Array.isArray(customVoices) ? customVoices : [])].sort((a, b) => {
    const aMatch = modelId !== '' && a?.model === modelId ? 0 : 1
    const bMatch = modelId !== '' && b?.model === modelId ? 0 : 1
    return aMatch - bMatch
  })
  for (const item of sortedCustom) {
    const id = typeof item?.voiceId === 'string' ? item.voiceId.trim() : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    const typeLabel = item.type === 'design' ? '设计' : '复刻'
    const modelNote = typeof item.model === 'string' && item.model !== '' && modelId !== '' && item.model !== modelId
      ? ` · ${item.model}`
      : ''
    entries.push({
      key: `custom:${item.model ?? ''}:${id}`,
      id,
      label: id,
      sub: `${typeLabel}${modelNote}`,
      group: '自定义',
      search: `${id} ${typeLabel} ${item.type ?? ''} ${item.model ?? ''} 自定义`.toLowerCase(),
    })
  }
  for (const item of (Array.isArray(systemVoices) ? systemVoices : [])) {
    const id = typeof item?.id === 'string' ? item.id.trim() : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    const label = typeof item.label === 'string' && item.label.trim() !== '' ? item.label.trim() : id
    const group = voiceGroupName(item)
    entries.push({
      key: `sys:${id}`,
      id,
      label,
      sub: label !== id ? id : '',
      group,
      search: `${id} ${label} ${group} ${item.language ?? ''} ${item.gender ?? ''} ${item.style ?? ''}`.toLowerCase(),
    })
  }
  return entries
}

/** 按关键词过滤并聚合成有序分组。 */
function filterVoiceGroups(entries, query) {
  const needle = String(query ?? '').trim().toLowerCase()
  const filtered = needle === '' ? entries : entries.filter(item => item.search.includes(needle))
  const buckets = new Map()
  for (const item of filtered) {
    if (!buckets.has(item.group)) buckets.set(item.group, [])
    buckets.get(item.group).push(item)
  }
  const groups = []
  if (buckets.has('自定义')) {
    groups.push({ label: '自定义', items: buckets.get('自定义') })
    buckets.delete('自定义')
  }
  for (const [label, items] of buckets.entries()) {
    groups.push({ label, items })
  }
  return groups
}

function isCustomAvatarOption(item) {
  return item?.source === 'custom' || item?.removable === true
}

/** 独立叶子语速滑块：拖动期间本地即时回显，低优先级同步至父表单，避免拖动每帧重绘整张设置页。 */
function VoiceRateSlider(props) {
  const { value, onCommit } = props
  const [draft, setDraft] = useState(value)
  const draggingRef = useRef(false)

  useEffect(() => {
    if (!draggingRef.current) setDraft(value)
  }, [value])

  const shown = Number.isFinite(draft) ? draft : 1
  const flush = nextStr => {
    if (typeof React.startTransition === 'function') {
      React.startTransition(() => onCommit(nextStr))
    } else {
      onCommit(nextStr)
    }
  }

  return h('div', {
    style: { ...S.input, display: 'flex', alignItems: 'center', gap: 10 },
  }, [
    h('input', {
      key: 'rng',
      type: 'range',
      min: 0.5,
      max: 2,
      step: 0.05,
      value: shown,
      style: { flex: '1 1 auto', minWidth: 0, cursor: 'pointer' },
      onPointerDown: () => { draggingRef.current = true },
      onPointerUp: () => { draggingRef.current = false },
      onPointerCancel: () => { draggingRef.current = false },
      onBlur: () => { draggingRef.current = false },
      onChange: event => {
        const raw = event.target.value
        const num = Number(raw)
        if (Number.isFinite(num)) setDraft(num)
        flush(raw)
      },
    }),
    h('span', {
      key: 'val',
      style: { fontFamily: F.mono, fontSize: TYPE.sub.fontSize, color: C.bone, flex: '0 0 auto', minWidth: 40, textAlign: 'right' },
    }, `${shown.toFixed(2).replace(/\.?0+$/, '')}x`),
  ])
}

function SettingsView(props) {
  const { session, notify, theme, themeFollow, hostScheme, onChangeTheme, onChangeThemeFollow, onChanged } = props
  const sessionId = session?.session?.id
  const snapshot = usePoll(
    () => apiGet('settings', sessionId === undefined ? undefined : { session: sessionId }),
    5000,
    [sessionId],
    val => (val === undefined
      ? undefined
      : JSON.stringify({
        s: val.settings,
        e: val.effective,
        x: val.explicit,
        v: val.voice,
        c: val.credentials,
        cam: val.camera,
        b: val.backends,
        m: val.speechModel,
        av: val.avatar?.selected,
        avLen: val.avatar?.avatars?.length,
        emp: val.emptySessions?.length,
        reg: val.workspaceRegistration?.registered,
        art: val.session?.artifacts?.map(a => `${a.name}:${a.bytes}`),
      })),
  )
  const data = snapshot.data
  const [busy, setBusy] = useState('')
  const [diagnosis, setDiagnosis] = useState(undefined)
  // 空场次清理同样两步确认。
  const [purgeArm, setPurgeArm] = useState(false)
  const [form, setForm] = useState(undefined)
  // 语音测试的最近一次结果（成功/失败都要留在界面上，失败是出路不是弹窗）。
  const [asrTest, setAsrTest] = useState(undefined)
  const [ttsTest, setTtsTest] = useState(undefined)
  const [ttsPlaying, setTtsPlaying] = useState(false)
  // 正在录 2 秒样本（测试识别用）。
  const [recording, setRecording] = useState(false)
  // 替换密钥：{kind, ref, value}。value 只在这里活到保存成功为止。
  const [secretEdit, setSecretEdit] = useState(undefined)
  // 清除要两步（防手滑，不是防呆）。
  const [clearArm, setClearArm] = useState('')

  // 可搜索分组音色组合框状态
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [voiceQuery, setVoiceQuery] = useState('')
  const [remoteVoices, setRemoteVoices] = useState(undefined)

  // 自定义音色管理（GET / POST voice/custom-voices）
  const [customVoices, setCustomVoices] = useState(undefined)
  const [customDraft, setCustomDraft] = useState({ model: '', voiceId: '', type: 'clone' })
  const [customError, setCustomError] = useState('')

  // 虚拟形象包管理（GET avatars / POST avatars/import / POST avatars/<id>/delete）
  const [avatarsData, setAvatarsData] = useState(undefined)
  const [avatarDeleteArm, setAvatarDeleteArm] = useState('')
  const [avatarError, setAvatarError] = useState('')

  // 宿主助手模型目录（GET agent/models）
  const [agentCatalog, setAgentCatalog] = useState(undefined)

  // 语音区暗房下拉菜单（当前展开的菜单 key，替代原生白底 <select>）与高级折叠开关
  const [openMenuKey, setOpenMenuKey] = useState('')
  const [voiceAdvancedOpen, setVoiceAdvancedOpen] = useState(false)
  const openMenuRef = useRef(null)

  const mountedRef = useRef(true)
  const purgeArmTimerRef = useRef(undefined)
  const clearArmTimerRef = useRef(undefined)
  const avatarArmTimerRef = useRef(undefined)
  const ttsAudioRef = useRef(undefined)
  const ttsObjectUrlRef = useRef(undefined)
  const ttsUtteranceRef = useRef(undefined)
  const voiceBoxRef = useRef(null)
  const voiceSearchRef = useRef(null)
  const avatarFileRef = useRef(null)

  const clearPurgeArmTimer = useCallback(() => {
    if (purgeArmTimerRef.current !== undefined) {
      clearTimeout(purgeArmTimerRef.current)
      purgeArmTimerRef.current = undefined
    }
  }, [])

  const clearCredArmTimer = useCallback(() => {
    if (clearArmTimerRef.current !== undefined) {
      clearTimeout(clearArmTimerRef.current)
      clearArmTimerRef.current = undefined
    }
  }, [])

  const clearAvatarArmTimer = useCallback(() => {
    if (avatarArmTimerRef.current !== undefined) {
      clearTimeout(avatarArmTimerRef.current)
      avatarArmTimerRef.current = undefined
    }
  }, [])

  const releaseTtsPreview = useCallback((silent = false) => {
    if (ttsAudioRef.current !== undefined) {
      try { ttsAudioRef.current.pause() } catch { /* 忽略 */ }
      ttsAudioRef.current.onended = null
      ttsAudioRef.current.onerror = null
      ttsAudioRef.current = undefined
    }
    if (ttsObjectUrlRef.current !== undefined) {
      try { URL.revokeObjectURL(ttsObjectUrlRef.current) } catch { /* 忽略 */ }
      ttsObjectUrlRef.current = undefined
    }
    if (ttsUtteranceRef.current !== undefined) {
      ttsUtteranceRef.current = undefined
      if (typeof window !== 'undefined') {
        try { window.speechSynthesis?.cancel?.() } catch { /* 忽略 */ }
      }
    }
    if (!silent && mountedRef.current) {
      setTtsPlaying(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearPurgeArmTimer()
      clearCredArmTimer()
      clearAvatarArmTimer()
      releaseTtsPreview(true)
    }
  }, [clearPurgeArmTimer, clearCredArmTimer, clearAvatarArmTimer, releaseTtsPreview])

  // 按需单次加载自定义音色、形象清单与助手模型目录（无轮询；桩返回不匹配时保持快照兜底）。
  const reloadCustomVoices = useCallback(async signal => {
    try {
      const res = await apiGet('voice/custom-voices', undefined, { signal })
      if (!signal?.aborted && mountedRef.current && Array.isArray(res?.voices)) {
        setCustomVoices(res.voices)
      }
    } catch { /* 快照已有兜底 */ }
  }, [])

  const reloadAvatars = useCallback(async signal => {
    try {
      const res = await apiGet('avatars', undefined, { signal })
      if (!signal?.aborted && mountedRef.current && Array.isArray(res?.avatars)) {
        setAvatarsData(res)
      }
    } catch { /* 快照已有兜底 */ }
  }, [])

  useEffect(() => {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined
    const signal = controller?.signal
    void reloadCustomVoices(signal)
    void reloadAvatars(signal)
    ;(async () => {
      try {
        const res = await apiGet('agent/models', sessionId === undefined ? undefined : { session: sessionId }, { signal })
        if (!signal?.aborted && mountedRef.current && Array.isArray(res?.models)) {
          setAgentCatalog(res)
        }
      } catch { /* 快照已有兜底 */ }
    })()
    return () => {
      try { controller?.abort() } catch { /* 已中止 */ }
    }
  }, [sessionId, reloadCustomVoices, reloadAvatars])

  // 音色组合框展开时：自动聚焦搜索框，点外部或按 Esc 收起。
  useEffect(() => {
    if (!voiceOpen) return undefined
    if (voiceSearchRef.current !== null && typeof voiceSearchRef.current?.focus === 'function') {
      try { voiceSearchRef.current.focus() } catch { /* 忽略 */ }
    }
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
    const onDown = event => {
      const box = voiceBoxRef.current
      if (box !== null && typeof box?.contains === 'function' && box.contains(event.target)) return
      setVoiceOpen(false)
    }
    const onKey = event => {
      if (event.key === 'Escape') setVoiceOpen(false)
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('mousedown', onDown, true)
        document.removeEventListener('keydown', onKey)
      }
    }
  }, [voiceOpen])

  // 定制暗房下拉菜单：点击外部或按 Esc 自动收起。
  useEffect(() => {
    if (openMenuKey === '') return undefined
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
    const onDown = event => {
      const box = openMenuRef.current
      if (box !== null && typeof box?.contains === 'function' && box.contains(event.target)) return
      setOpenMenuKey('')
    }
    const onKey = event => {
      if (event.key === 'Escape') setOpenMenuKey('')
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('mousedown', onDown, true)
        document.removeEventListener('keydown', onKey)
      }
    }
  }, [openMenuKey])

  // 首次拿到快照时，用**面板设置**填表单（配置文件锁定的键优先取 effective）。
  useEffect(() => {
    if (form !== undefined || data === undefined) return
    const settings = data.settings ?? {}
    const eff = data.effective ?? {}
    const locked = new Set(Array.isArray(data.explicit) ? data.explicit : [])
    const pick = (key, fallback) => (
      locked.has(key)
        ? (eff[key] ?? settings[key] ?? fallback)
        : (settings[key] ?? eff[key] ?? fallback)
    )
    setForm({
      asrProvider: pick('asrProvider', 'auto'),
      asrBaseUrl: locked.has('asrBaseUrl') ? (eff.asrBaseUrl ?? '') : (settings.asrBaseUrl ?? ''),
      asrModel: locked.has('asrModel') ? (eff.asrModel ?? '') : (settings.asrModel ?? ''),
      asrApiKeyEnv: locked.has('asrApiKeyEnv') ? (eff.asrApiKeyEnv ?? '') : (settings.asrApiKeyEnv ?? ''),
      asrGroupId: locked.has('asrGroupId') ? (eff.asrGroupId ?? '') : (settings.asrGroupId ?? ''),
      asrLanguage: locked.has('asrLanguage') ? (eff.asrLanguage ?? '') : (settings.asrLanguage ?? ''),
      asrRealtime: (eff.asrRealtime ?? settings.asrRealtime ?? true) !== false,
      ttsProvider: pick('ttsProvider', 'auto'),
      ttsModel: locked.has('ttsModel') ? (eff.ttsModel ?? '') : (settings.ttsModel ?? ''),
      ttsVoice: locked.has('ttsVoice') ? (eff.ttsVoice ?? '') : (settings.ttsVoice ?? ''),
      ttsBaseUrl: locked.has('ttsBaseUrl') ? (eff.ttsBaseUrl ?? '') : (settings.ttsBaseUrl ?? ''),
      ttsApiKeyEnv: locked.has('ttsApiKeyEnv') ? (eff.ttsApiKeyEnv ?? '') : (settings.ttsApiKeyEnv ?? ''),
      ttsGroupId: locked.has('ttsGroupId') ? (eff.ttsGroupId ?? '') : (settings.ttsGroupId ?? ''),
      ttsFormat: (locked.has('ttsFormat') ? eff.ttsFormat : settings.ttsFormat) || eff.ttsFormat || 'mp3',
      ttsRate: locked.has('ttsRate')
        ? String(eff.ttsRate ?? 1)
        : (settings.ttsRate === undefined ? '' : String(settings.ttsRate)),
      ttsStyle: locked.has('ttsStyle') ? (eff.ttsStyle ?? '') : (settings.ttsStyle ?? ''),
      ttsReferenceAudio: locked.has('ttsReferenceAudio') ? (eff.ttsReferenceAudio ?? '') : (settings.ttsReferenceAudio ?? ''),
      cameraBackend: pick('cameraBackend', 'auto'),
      ffmpegPath: locked.has('ffmpegPath') ? (eff.ffmpegPath ?? '') : (settings.ffmpegPath ?? ''),
      chromiumPath: locked.has('chromiumPath') ? (eff.chromiumPath ?? '') : (settings.chromiumPath ?? ''),
      recordVideo: (eff.recordVideo ?? settings.recordVideo ?? true) !== false,
      recordAudio: (eff.recordAudio ?? settings.recordAudio ?? true) !== false,
      autoMuxRecording: (eff.autoMuxRecording ?? settings.autoMuxRecording ?? true) !== false,
      guardEnabled: (eff.guardEnabled ?? settings.guardEnabled ?? true) !== false,
      answerMode: eff.answerMode ?? settings.answerMode ?? 'manual',
      turnEndSilenceMs: locked.has('turnEndSilenceMs')
        ? String(eff.turnEndSilenceMs ?? 2000)
        : (settings.turnEndSilenceMs === undefined ? '' : String(settings.turnEndSilenceMs)),
      interviewerAvatar: (eff.interviewerAvatar ?? settings.interviewerAvatar) !== 'off',
      interviewerStyle: data.avatar?.selected ?? '',
      interviewLevel: pick('interviewLevel', 'senior'),
      interviewStyle: pick('interviewStyle', 'standard'),
      interviewLanguage: pick('interviewLanguage', 'zh'),
      prepareModel: locked.has('prepareModel') ? (eff.prepareModel ?? '') : (settings.prepareModel ?? eff.prepareModel ?? ''),
      liveModel: locked.has('liveModel') ? (eff.liveModel ?? '') : (settings.liveModel ?? eff.liveModel ?? ''),
    })
  }, [data, form])

  // 当前 TTS 模型或供应商切换时，向 `GET voice/voices` 查询匹配音色列表。
  const allPresetsEarly = Array.isArray(data?.presets) ? data.presets : []
  const ttsPresetEarly = allPresetsEarly.find(preset => preset.kind === 'tts' && preset.id === form?.ttsProvider)
  const sameSavedTtsEarly = form?.ttsProvider === (data?.effective?.ttsProvider ?? '')
  const activeTtsModel = form !== undefined
    ? (form.ttsModel !== ''
      ? form.ttsModel
      : (ttsPresetEarly?.model || (sameSavedTtsEarly ? data?.effective?.ttsModel : '') || ''))
    : ''
  const activeTtsVendor = form !== undefined ? (ttsPresetEarly?.vendor ?? form.ttsProvider ?? '') : ''

  useEffect(() => {
    if (form === undefined) return undefined
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined
    const signal = controller?.signal
    ;(async () => {
      try {
        const res = await apiGet('voice/voices', { model: activeTtsModel, provider: activeTtsVendor }, { signal })
        if (!signal?.aborted && mountedRef.current && Array.isArray(res?.voices)) {
          setRemoteVoices({ model: activeTtsModel, provider: activeTtsVendor, known: res.known === true, voices: res.voices })
        }
      } catch { /* 回退到快照里的音色表 */ }
    })()
    return () => {
      try { controller?.abort() } catch { /* 已中止 */ }
    }
  }, [form === undefined, activeTtsModel, activeTtsVendor])

  const set = useCallback((key, value) => setForm(previous => ({ ...previous, [key]: value })), [])

  const save = useCallback(async (patch, label, options = {}) => {
    const cleaned = {}
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue
      if (key === 'ttsRate' || key === 'turnEndSilenceMs') {
        const trimmedNum = String(value).trim()
        if (trimmedNum === '') {
          cleaned[key] = key === 'ttsRate' ? 1 : 2000
          continue
        }
        const number = Number(trimmedNum)
        if (!Number.isFinite(number)) {
          notify('没保存', key === 'ttsRate' ? '语速必须是数字' : '静音阈值必须是数字（毫秒）', 'error')
          return false
        }
        cleaned[key] = number
        continue
      }
      if (value === '' && options.allowEmpty !== true) continue
      cleaned[key] = value
    }
    setBusy(label)
    try {
      const result = await apiPost('settings', cleaned)
      const invalid = Array.isArray(result?.invalid) ? result.invalid : []
      const ignored = Array.isArray(result?.ignored) ? result.ignored : []
      const explicitSet = new Set(Array.isArray(data?.explicit) ? data.explicit : [])
      const lockedExtra = []
      for (const [key, submitted] of Object.entries(cleaned)) {
        if (!explicitSet.has(key)) continue
        if (ignored.some(item => item.key === key) || invalid.some(item => item.key === key)) continue
        const effVal = data?.effective?.[key]
        if (effVal !== undefined && submitted !== effVal) {
          lockedExtra.push({
            key,
            reason: `${key} 已在 cordis.patch.yml 中锁定（当前生效值：${String(effVal)}）`,
          })
        }
      }
      const allIgnored = [...ignored, ...lockedExtra].map(item => ({
        ...item,
        reason: typeof item.reason === 'string' && item.reason.includes('cordis.patch.yml')
          ? item.reason
          : `${item.reason ?? item.key}（受 cordis.patch.yml 锁定）`,
      }))
      const problems = [...invalid, ...allIgnored]
      if (problems.length > 0) {
        const eff = data?.effective ?? {}
        const avatarSnapshot = avatarsData ?? data?.avatar
        setForm(previous => {
          if (previous === undefined) return previous
          const next = { ...previous }
          for (const item of problems) {
            const k = item?.key
            if (typeof k !== 'string' || !(k in next)) continue
            next[k] = formValueFromEffective(k, eff, avatarSnapshot)
          }
          return next
        })
      }
      if (problems.length > 0 || options.silentSuccess !== true) {
        notify(
          problems.length === 0 ? '已保存' : (invalid.length > 0 ? '部分没保存' : '部分字段被配置文件锁定'),
          problems.length === 0 ? undefined : problems.map(item => item.reason).join('；'),
          problems.length === 0 ? 'ok' : 'error',
        )
      }
      snapshot.refresh()
      onChanged?.()
      return invalid.length === 0
    } catch (failure) {
      notify('没保存', failure instanceof Error ? failure.message : String(failure), 'error')
      return false
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [data, avatarsData, notify, snapshot, onChanged])

  const runDiagnose = useCallback(async () => {
    setBusy('diagnose')
    try {
      const result = await apiGet('camera/diagnose')
      setDiagnosis(result)
      notify(result.ok ? '摄像头可用' : '摄像头不可用', result.ok ? undefined : (result.hint ?? result.reason ?? ''), result.ok ? 'ok' : 'error')
    } catch (failure) {
      notify('自检失败', failure instanceof Error ? failure.message : String(failure), 'error')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [notify])

  const purgeEmpty = useCallback(async () => {
    if (!purgeArm) {
      clearPurgeArmTimer()
      setPurgeArm(true)
      purgeArmTimerRef.current = setTimeout(() => {
        purgeArmTimerRef.current = undefined
        setPurgeArm(false)
      }, 5000)
      return
    }
    clearPurgeArmTimer()
    setBusy('purge')
    try {
      const result = await apiPost('sessions/cleanup', {})
      const removed = (result?.removed ?? []).length
      notify('已清理', `${removed} 场空面试已从磁盘删除。`, 'ok')
      setPurgeArm(false)
      snapshot.refresh()
    } catch (failure) {
      notify('清理失败', failure instanceof Error ? failure.message : String(failure), 'error')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [purgeArm, clearPurgeArmTimer, notify, snapshot])

  const prepareSpeechModel = useCallback(async () => {
    setBusy('model')
    try {
      const result = await apiPost('voice/prepare', {})
      notify(result.ok ? '已开始准备语音模型' : '准备没启动', result.reason ?? '', result.ok ? 'ok' : 'error')
    } catch (failure) {
      notify('准备失败', failure instanceof Error ? failure.message : String(failure), 'error')
    } finally {
      if (mountedRef.current) setBusy('')
      snapshot.refresh()
    }
  }, [notify, snapshot])

  /** 写一把密钥到宿主凭据存储。成功立刻清空输入框（值不留在这个页面的状态里）。 */
  const saveSecret = useCallback(async () => {
    const edit = secretEdit
    if (edit === undefined) return
    if (edit.ref === '') { notify('没保存', '先选一个服务或凭据名。', 'error'); return }
    if (String(edit.value).trim() === '') {
      notify('没保存', '密钥是空的；要删除已保存的密钥请用「清除」。', 'error')
      return
    }
    setBusy('secret')
    try {
      const result = await apiPost('voice/credentials', { action: 'set', ref: edit.ref, value: edit.value })
      setSecretEdit(undefined)
      if (result?.ok === false) {
        notify('没保存', [result.reason, result.hint].filter(part => part !== undefined && part !== '').join(' '), 'error')
        return
      }
      notify('已保存', undefined, 'ok')
      snapshot.refresh()
    } catch (failure) {
      notify('没保存', failure instanceof Error ? failure.message : String(failure), 'error')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [secretEdit, notify, snapshot])

  /** 清除凭据：第一次点只是上膛。 */
  const clearCredential = useCallback(async (kind, ref) => {
    if (ref === '') { notify('没清除', '先选一个服务或凭据名。', 'error'); return }
    if (clearArm !== kind) {
      clearCredArmTimer()
      setClearArm(kind)
      clearArmTimerRef.current = setTimeout(() => {
        clearArmTimerRef.current = undefined
        setClearArm(current => (current === kind ? '' : current))
      }, 5000)
      return
    }
    clearCredArmTimer()
    setClearArm('')
    setBusy('secret')
    try {
      const result = await apiPost('voice/credentials', { action: 'clear', ref })
      if (result?.ok === false) {
        notify('没清掉', [result.reason, result.hint].filter(part => part !== undefined && part !== '').join(' '), 'error')
        return
      }
      notify('已清除', result?.hint, result?.configured === true ? 'error' : 'ok')
      snapshot.refresh()
    } catch (failure) {
      notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [clearArm, clearCredArmTimer, notify, snapshot])

  /** 登记自定义音色（clone / design）。 */
  const registerCustomVoice = useCallback(async fallbackModel => {
    const model = (customDraft.model.trim() || String(fallbackModel ?? '').trim())
    const voiceId = customDraft.voiceId.trim()
    const type = customDraft.type === 'design' ? 'design' : 'clone'
    if (model === '' || voiceId === '') {
      setCustomError('请填写模型与音色 ID。')
      return
    }
    setBusy('custom-voice')
    setCustomError('')
    try {
      const result = await apiPost('voice/custom-voices', { action: 'register', model, voiceId, type })
      if (result?.ok === false) {
        setCustomError([result.reason, result.hint].filter(Boolean).join(' '))
        return
      }
      setCustomDraft(previous => ({ ...previous, voiceId: '' }))
      await reloadCustomVoices()
      snapshot.refresh()
      notify('已登记', undefined, 'ok')
    } catch (failure) {
      setCustomError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [customDraft, reloadCustomVoices, snapshot, notify])

  /** 删除一条自定义音色绑定。 */
  const removeCustomVoice = useCallback(async (item, list) => {
    const sameIdCount = (Array.isArray(list) ? list : []).filter(entry => entry?.voiceId === item.voiceId).length
    setBusy('custom-voice')
    setCustomError('')
    try {
      const payload = {
        action: 'delete',
        voiceId: item.voiceId,
        ...(sameIdCount > 1 && typeof item.model === 'string' && item.model !== '' ? { model: item.model } : {}),
      }
      const result = await apiPost('voice/custom-voices', payload)
      if (result?.ok === false) {
        setCustomError([result.reason, result.hint].filter(Boolean).join(' '))
        return
      }
      await reloadCustomVoices()
      snapshot.refresh()
      notify('已删除', undefined, 'ok')
    } catch (failure) {
      setCustomError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [reloadCustomVoices, snapshot, notify])

  /** 导入 `.yxavatar` / `.zip` 虚拟形象包（前端限制 ≤ 15 MB）。 */
  const handleAvatarImport = useCallback(async event => {
    const inputEl = event?.target
    const file = inputEl?.files?.[0]
    if (file === undefined || file === null) return
    setAvatarError('')
    const filename = String(file.name ?? '')
    if (!/\.(yxavatar|zip)$/i.test(filename)) {
      const msg = '请选择 .yxavatar 或 .zip 形象包。'
      setAvatarError(msg)
      notify('导入失败', msg, 'error')
      if (inputEl) inputEl.value = ''
      return
    }
    if (typeof file.size === 'number' && file.size > MAX_AVATAR_PACKAGE_BYTES) {
      const msg = '形象包不能超过 15 MB，请压缩素材后重试。'
      setAvatarError(msg)
      notify('导入失败', msg, 'error')
      if (inputEl) inputEl.value = ''
      return
    }
    setBusy('avatar-import')
    try {
      const dataBase64 = await readFileAsBase64(file)
      const result = await apiPost('avatars/import', { filename, dataBase64 })
      if (Array.isArray(result?.avatars)) {
        setAvatarsData({ avatars: result.avatars, selected: result.selected ?? '' })
      } else {
        await reloadAvatars()
      }
      if (typeof result?.avatar?.id === 'string' && result.avatar.id !== '') {
        setForm(previous => (previous === undefined ? previous : { ...previous, interviewerStyle: result.avatar.id }))
      }
      snapshot.refresh()
      onChanged?.()
      notify('已导入', undefined, 'ok')
    } catch (failure) {
      const msg = failure instanceof Error ? failure.message : String(failure)
      setAvatarError(msg)
      notify('导入失败', msg, 'error')
    } finally {
      if (inputEl) inputEl.value = ''
      if (mountedRef.current) setBusy('')
    }
  }, [reloadAvatars, snapshot, onChanged, notify])

  /** 删除自定义形象（两步确认；预置形象不暴露此入口）。 */
  const removeCustomAvatar = useCallback(async id => {
    if (typeof id !== 'string' || id === '') return
    if (avatarDeleteArm !== id) {
      clearAvatarArmTimer()
      setAvatarDeleteArm(id)
      avatarArmTimerRef.current = setTimeout(() => {
        avatarArmTimerRef.current = undefined
        setAvatarDeleteArm(current => (current === id ? '' : current))
      }, 5000)
      return
    }
    clearAvatarArmTimer()
    setAvatarDeleteArm('')
    setAvatarError('')
    setBusy('avatar-delete')
    try {
      const result = await apiPost(`avatars/${encodeURIComponent(id)}/delete`, {})
      if (Array.isArray(result?.avatars)) {
        setAvatarsData({ avatars: result.avatars, selected: result.selected ?? '' })
      } else {
        await reloadAvatars()
      }
      setForm(previous => {
        if (previous === undefined || previous.interviewerStyle !== id) return previous
        return { ...previous, interviewerStyle: result?.selected ?? '' }
      })
      snapshot.refresh()
      onChanged?.()
      notify('已删除', undefined, 'ok')
    } catch (failure) {
      const msg = failure instanceof Error ? failure.message : String(failure)
      setAvatarError(msg)
      notify('删除失败', msg, 'error')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [avatarDeleteArm, clearAvatarArmTimer, reloadAvatars, snapshot, onChanged, notify])

  /** 现场录 2 秒 → 16 kHz 单声道 WAV（识别服务要的是波形，不是 webm）。 */
  const recordTestSample = useCallback(async () => {
    if (typeof navigator === 'undefined' || navigator.mediaDevices === undefined
      || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new Error('这个环境没有麦克风接口。')
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    try {
      const Recorder = typeof window === 'undefined' ? undefined : window.MediaRecorder
      if (typeof Recorder !== 'function') throw new Error('这个环境不支持录音（MediaRecorder）。')
      const chunks = []
      const recorder = new Recorder(stream)
      const stopped = new Promise(resolve => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
      })
      recorder.ondataavailable = event => {
        if (event.data !== undefined && event.data !== null && event.data.size > 0) chunks.push(event.data)
      }
      recorder.start()
      setRecording(true)
      await new Promise(resolve => setTimeout(resolve, 2000))
      recorder.stop()
      const blob = await stopped
      const decoded = await decodeToMono16k(await blob.arrayBuffer())
      return { dataBase64: bufferToBase64(encodeWav(decoded.samples, decoded.sampleRate)), mimeType: 'audio/wav' }
    } finally {
      if (mountedRef.current) setRecording(false)
      stream.getTracks().forEach(track => track.stop())
    }
  }, [])

  /** 播报试听 / 停止：若有未保存草稿先自动落盘，再 `POST voice/test { kind: 'tts' }`，播放中可随时停止并回收 Blob URL。 */
  const testTts = useCallback(async () => {
    if (ttsPlaying) {
      releaseTtsPreview()
      return
    }
    if (form !== undefined && (isVoiceSectionDirty('tts', form, data?.settings, data?.effective) || isVoiceSectionDirty('asr', form, data?.settings, data?.effective))) {
      const saved = await save({
        asrProvider: form.asrProvider,
        asrBaseUrl: form.asrBaseUrl,
        asrModel: form.asrModel,
        asrApiKeyEnv: form.asrApiKeyEnv,
        asrGroupId: form.asrGroupId,
        asrLanguage: form.asrLanguage,
        asrRealtime: form.asrRealtime,
        ttsProvider: form.ttsProvider,
        ttsModel: form.ttsModel,
        ttsVoice: form.ttsVoice,
        ttsBaseUrl: form.ttsBaseUrl,
        ttsApiKeyEnv: form.ttsApiKeyEnv,
        ttsGroupId: form.ttsGroupId,
        ttsFormat: form.ttsFormat,
        ttsRate: form.ttsRate,
        ttsStyle: form.ttsStyle,
        ttsReferenceAudio: form.ttsReferenceAudio,
      }, 'tts-test', { allowEmpty: true, silentSuccess: true })
      if (!saved) return
    }
    releaseTtsPreview()
    setBusy('tts-test')
    setTtsTest(undefined)
    try {
      const result = await apiPost('voice/test', { kind: 'tts' })
      if (result?.ok === true && typeof result.audioBase64 === 'string' && result.audioBase64 !== '') {
        const url = URL.createObjectURL(base64ToBlob(result.audioBase64, result.mimeType))
        const audio = new Audio(url)
        ttsObjectUrlRef.current = url
        ttsAudioRef.current = audio
        let revoked = false
        const revoke = () => {
          if (revoked) return
          revoked = true
          if (ttsObjectUrlRef.current === url) ttsObjectUrlRef.current = undefined
          if (ttsAudioRef.current === audio) ttsAudioRef.current = undefined
          try { URL.revokeObjectURL(url) } catch { /* 忽略 */ }
          if (mountedRef.current) setTtsPlaying(false)
        }
        audio.onended = revoke
        audio.onerror = revoke
        setTtsPlaying(true)
        let playRejected
        try {
          await audio.play()
        } catch (playErr) {
          revoke()
          playRejected = playErr instanceof Error ? playErr.message : String(playErr)
        }
        const metaDetail = [result.model, result.voice].filter(part => part !== undefined && part !== '').join(' · ')
        if (playRejected !== undefined) {
          setTtsTest({
            ok: false,
            line: `${result.label || result.provider || '模型'} · ${Math.round(result.ms ?? 0)} ms · 播放被浏览器拦截`,
            detail: [
              metaDetail,
              `合成已成功，但浏览器拒绝自动播放（${playRejected}）。请点击页面任意处解锁音频后再试。`,
            ].filter(part => part !== '').join(' — '),
          })
          return
        }
        setTtsTest({
          ok: true,
          line: `${result.label || result.provider || '模型'} · ${Math.round(result.ms ?? 0)} ms · 试听中`,
          detail: metaDetail,
        })
        return
      }
      if (result?.mode === 'browser' && typeof window !== 'undefined'
        && typeof window.speechSynthesis?.speak === 'function'
        && typeof SpeechSynthesisUtterance === 'function') {
        const utterance = new SpeechSynthesisUtterance('这是一次语音播报测试。听到这句话，说明面试官的声音已经接通。')
        ttsUtteranceRef.current = utterance
        const finishBrowser = () => {
          if (ttsUtteranceRef.current === utterance) {
            ttsUtteranceRef.current = undefined
            if (mountedRef.current) setTtsPlaying(false)
          }
        }
        utterance.onend = finishBrowser
        utterance.onerror = finishBrowser
        setTtsPlaying(true)
        window.speechSynthesis.speak(utterance)
        setTtsTest({ ok: true, line: '浏览器系统音色 · 已播放', detail: result.reason ?? '' })
        return
      }
      setTtsTest({
        ok: false,
        line: `失败 · ${result?.mode ?? '未知链路'}${result?.provider === undefined ? '' : ` · ${result.provider}`}`,
        detail: [result?.reason, result?.hint].filter(part => part !== undefined && part !== '').join(' '),
      })
    } catch (failure) {
      setTtsTest({ ok: false, line: '失败', detail: failure instanceof Error ? failure.message : String(failure) })
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [ttsPlaying, form, data, save, releaseTtsPreview])

  /** 识别测试：若有未保存草稿先自动落盘，再录 2 秒 → 走完整回落链 → 回显结果、链路、耗时、每次尝试。 */
  const testAsr = useCallback(async () => {
    if (form !== undefined && (isVoiceSectionDirty('asr', form, data?.settings, data?.effective) || isVoiceSectionDirty('tts', form, data?.settings, data?.effective))) {
      const saved = await save({
        asrProvider: form.asrProvider,
        asrBaseUrl: form.asrBaseUrl,
        asrModel: form.asrModel,
        asrApiKeyEnv: form.asrApiKeyEnv,
        asrGroupId: form.asrGroupId,
        asrLanguage: form.asrLanguage,
        asrRealtime: form.asrRealtime,
        ttsProvider: form.ttsProvider,
        ttsModel: form.ttsModel,
        ttsVoice: form.ttsVoice,
        ttsBaseUrl: form.ttsBaseUrl,
        ttsApiKeyEnv: form.ttsApiKeyEnv,
        ttsGroupId: form.ttsGroupId,
        ttsFormat: form.ttsFormat,
        ttsRate: form.ttsRate,
        ttsStyle: form.ttsStyle,
        ttsReferenceAudio: form.ttsReferenceAudio,
      }, 'asr-test', { allowEmpty: true, silentSuccess: true })
      if (!saved) return
    }
    setBusy('asr-test')
    setAsrTest(undefined)
    try {
      const sample = await recordTestSample()
      const result = await apiPost('voice/test', { kind: 'asr', dataBase64: sample.dataBase64, mimeType: sample.mimeType })
      const attempts = Array.isArray(result?.attempts) ? result.attempts : []
      const attemptText = attempts.map(item => `${item.mode === 'host' ? '宿主' : '服务端'}：${item.ok ? '通过' : (item.reason ?? '失败')}`).join('；')
      setAsrTest({
        ok: result?.ok === true,
        line: result?.ok === true
          ? `${result.protocol === undefined ? (result.mode ?? '') : result.protocol} · ${Math.round(result.ms ?? 0)} ms`
          : `失败 · ${result?.mode ?? '未知链路'}`,
        text: result?.ok === true ? (result.text ?? '') : '',
        detail: [result?.reason, result?.hint, attemptText].filter(part => part !== undefined && part !== '').join(' '),
      })
    } catch (failure) {
      setAsrTest({
        ok: false,
        line: '录不到音频',
        detail: failure instanceof Error ? failure.message : String(failure),
      })
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [form, data, save, recordTestSample])

  const memoVoiceCompute = useMemo(() => {
    if (data === undefined || form === undefined) {
      return { ttsVoiceOptions: [], customVoiceList: [], mergedVoiceEntries: [] }
    }
    const eff = data.effective ?? {}
    const allP = Array.isArray(data.presets) ? data.presets : []
    const tPreset = allP.find(preset => preset.kind === 'tts' && preset.id === form.ttsProvider)
    const sameEffProvider = form.ttsProvider === eff.ttsProvider
    const modelId = form.ttsModel !== ''
      ? form.ttsModel
      : (tPreset?.model || (sameEffProvider ? eff.ttsModel : '') || '')
    const vendorId = tPreset?.vendor ?? form.ttsProvider
    const table = data.voices ?? { models: {}, providers: {} }
    let opts = []
    if (remoteVoices !== undefined && remoteVoices.model === modelId && remoteVoices.provider === vendorId && remoteVoices.known) {
      opts = remoteVoices.voices
    } else {
      const byModel = table.models?.[String(modelId ?? '').trim()]
      const byProvider = table.providers?.[String(vendorId ?? '').trim()]
      opts = Array.isArray(byModel) && byModel.length > 0
        ? byModel
        : (Array.isArray(byProvider) && byProvider.length > 0 ? byProvider : [])
    }
    const cList = Array.isArray(customVoices)
      ? customVoices
      : (Array.isArray(data.customVoices) ? data.customVoices : [])
    return {
      ttsVoiceOptions: opts,
      customVoiceList: cList,
      mergedVoiceEntries: buildGroupedVoices(opts, cList, modelId),
    }
  }, [
    data?.effective?.ttsProvider,
    data?.effective?.ttsModel,
    data?.presets,
    data?.voices,
    data?.customVoices,
    form?.ttsProvider,
    form?.ttsModel,
    remoteVoices,
    customVoices,
  ])

  const filteredVoiceGroups = useMemo(
    () => filterVoiceGroups(memoVoiceCompute.mergedVoiceEntries, voiceQuery),
    [memoVoiceCompute.mergedVoiceEntries, voiceQuery],
  )

  if (data === undefined || form === undefined) {
    return h('div', { style: { ...S.card, padding: '16px 20px', color: C.boneFaint, ...TYPE.sub } },
      snapshot.error === undefined ? '正在读取…' : `读不到设置：${snapshot.error}`)
  }

  const effective = data.effective ?? {}
  const explicitSet = new Set(Array.isArray(data.explicit) ? data.explicit : [])
  const voice = data.voice ?? {}
  const asr = voice.asr ?? {}
  const tts = voice.tts ?? {}
  const camera = data.camera ?? {}
  const backends = data.backends ?? {}
  const model = data.speechModel ?? {}
  const allPresets = Array.isArray(data.presets) ? data.presets : []
  const asrPresets = allPresets.filter(preset => preset.kind === 'asr')
  const ttsPresets = allPresets.filter(preset => preset.kind === 'tts')
  const credentials = Array.isArray(data.credentials) ? data.credentials : []
  const asrPreset = asrPresets.find(preset => preset.id === form.asrProvider)
  const ttsPreset = ttsPresets.find(preset => preset.id === form.ttsProvider)
  const DEFAULT_PRESET_KEY_ENV = {
    qwen: 'DASHSCOPE_API_KEY',
    dashscope: 'DASHSCOPE_API_KEY',
    'qwen-token-plan': 'QIANWEN_TOKEN_PLAN_API_KEY',
    'dashscope-token-plan': 'QIANWEN_TOKEN_PLAN_API_KEY',
    'minimax-cn': 'MINIMAX_API_KEY',
    'minimax-io': 'MINIMAX_API_KEY',
    'minimax-token-plan': 'M_PLAN_API_KEY',
    mimo: 'MIMO_API_KEY',
    'mimo-token-plan': 'XIAOMI_TOKEN_PLAN_CN_API_KEY',
    openai: 'OPENAI_API_KEY',
    'openai-custom': 'OPENAI_API_KEY',
    siliconflow: 'SILICONFLOW_API_KEY',
  }
  const defaultPresetKeyEnv = (providerId, preset) => (
    preset?.apiKeyEnv !== undefined && preset.apiKeyEnv !== ''
      ? preset.apiKeyEnv
      : (DEFAULT_PRESET_KEY_ENV[providerId] ?? '')
  )
  const asrRef = form.asrApiKeyEnv !== '' ? form.asrApiKeyEnv : defaultPresetKeyEnv(form.asrProvider, asrPreset)
  const ttsRef = form.ttsApiKeyEnv !== '' ? form.ttsApiKeyEnv : defaultPresetKeyEnv(form.ttsProvider, ttsPreset)

  const lockBadge = key => {
    const keys = Array.isArray(key) ? key : [key]
    if (!keys.some(item => explicitSet.has(item))) return null
    return h(Meta, {
      key: 'lock',
      tone: 'amber',
      title: '已在 cordis.patch.yml 中锁定，面板修改不会覆盖配置文件',
      style: { marginLeft: 8 },
    }, '已锁定')
  }

  /** 一行「现在用」：值 + 来源/理由（理由点开才看，不占常驻版面）。 */
  const nowRow = (key, label, value, reason) => h('div', {
    key,
    style: { display: 'flex', gap: 12, alignItems: 'center', padding: '0 0 12px', minWidth: 0 },
  }, [
    h(Meta, { key: 'l', style: { flex: '0 0 auto' } }, label),
    typeof reason === 'string' && reason !== ''
      ? h(Hint, { key: 'v', label: value }, reason)
      : h('span', {
        key: 'v',
        style: { ...TYPE.body, color: C.bone, minWidth: 0, wordBreak: 'break-word', fontFamily: F.mono },
      }, value),
  ])

  /** 一行「标签 → 值（+ 来源/理由）」，只读。 */
  const line = (key, label, value, hint) => h('div', {
    key,
    style: { display: 'flex', gap: 12, alignItems: 'baseline', padding: '8px 0', borderBottom: `1px solid ${C.ruleSoft}` },
  }, [
    h(Meta, { key: 'l', style: { width: 96, flex: '0 0 auto', whiteSpace: 'normal', lineHeight: 1.5 } }, label),
    h('span', { key: 'v', style: { ...TYPE.sub, fontFamily: F.mono, flex: '1 1 auto', minWidth: 0, color: C.bone, wordBreak: 'break-all' } }, value),
    hint !== undefined ? h(Meta, { key: 'h', style: { flex: '0 0 auto' } }, hint) : null,
  ])

  /** 表单字段：label（附锁定标记）+ 控件。 */
  const field = (key, label, control, lockKeys = key) => h('div', { key, style: { minWidth: 0 } }, [
    h('div', {
      key: 'l',
      style: { ...S.label, display: 'flex', alignItems: 'center', flexWrap: 'wrap' },
    }, [
      h('span', { key: 't' }, label),
      lockBadge(lockKeys),
    ]),
    control,
  ])

  const input = (key, placeholder, extra) => h('input', {
    key: 'i',
    style: S.input,
    value: form[key],
    placeholder,
    ...(extra ?? {}),
    onChange: event => set(key, event.target.value),
  })

  // 音色真源：优先读 `GET voice/voices?model=&provider=`，未返回时回落快照内的 `data.voices`（已由 memoVoiceCompute 缓存）。
  const sameEffectiveTtsProvider = form.ttsProvider === effective.ttsProvider
  const currentTtsModel = form.ttsModel !== ''
    ? form.ttsModel
    : (ttsPreset?.model || (sameEffectiveTtsProvider ? effective.ttsModel : '') || '')
  const { ttsVoiceOptions, customVoiceList, mergedVoiceEntries } = memoVoiceCompute

  /** 可搜索、分组（自定义置顶 + 字段/首字母分组）音色组合框 + 一键试听/停止。 */
  const voiceControl = () => {
    const current = String(form.ttsVoice ?? '')
    const matched = mergedVoiceEntries.find(item => item.id === current)
    const fallbackDefaultVoice = ttsPreset?.voice || (sameEffectiveTtsProvider ? effective.ttsVoice : '') || ''
    const defaultLabel = ttsVoiceOptions.length > 0
      ? `默认 · ${ttsVoiceOptions[0].label || ttsVoiceOptions[0].id}`
      : (fallbackDefaultVoice ? `默认 · ${fallbackDefaultVoice}` : '默认音色')
    const displayLabel = current === ''
      ? defaultLabel
      : (matched !== undefined
        ? `${matched.label}${matched.group === '自定义' ? `（${matched.sub}）` : ''}`
        : current)
    const trimmedQuery = voiceQuery.trim()
    const canApplyTypedId = trimmedQuery !== '' && !mergedVoiceEntries.some(item => item.id === trimmedQuery)

    const chooseVoice = nextVoice => {
      set('ttsVoice', nextVoice)
      setVoiceOpen(false)
      setVoiceQuery('')
    }

    return h('div', {
      key: 'voice-row',
      style: { display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 },
    }, [
      h('div', {
        key: 'combo',
        ref: voiceBoxRef,
        style: { position: 'relative', flex: '1 1 0', minWidth: 0 },
      }, [
        h('button', {
          key: 'trigger',
          type: 'button',
          role: 'combobox',
          'aria-expanded': voiceOpen,
          'aria-haspopup': 'listbox',
          title: displayLabel,
          style: {
            ...S.input,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            cursor: 'pointer',
            textAlign: 'left',
            color: current === '' ? C.boneDim : C.bone,
          },
          onClick: () => setVoiceOpen(open => !open),
        }, [
          h('span', {
            key: 'txt',
            style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
          }, displayLabel),
          h('span', {
            key: 'caret',
            'aria-hidden': true,
            style: { fontFamily: F.mono, fontSize: TYPE.meta.fontSize, color: C.boneFaint, flex: '0 0 auto' },
          }, '▾'),
        ]),
        voiceOpen
          ? h('div', {
            key: 'pop',
            role: 'listbox',
            style: {
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              right: 0,
              zIndex: 80,
              ...S.surface('stage'),
              borderRadius: RADIUS.md,
              padding: 8,
              boxShadow: C.elev4,
            },
          }, [
            h('input', {
              key: 'search',
              ref: voiceSearchRef,
              type: 'text',
              autoComplete: 'off',
              spellCheck: false,
              style: { ...S.input, padding: '8px 12px', fontSize: TYPE.sub.fontSize },
              placeholder: '搜索音色或直接输入 ID…',
              value: voiceQuery,
              onChange: event => setVoiceQuery(event.target.value),
              onKeyDown: event => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setVoiceOpen(false)
                  return
                }
                if (event.key === 'Enter') {
                  event.preventDefault()
                  const firstMatch = filteredVoiceGroups[0]?.items?.[0]
                  if (firstMatch !== undefined) chooseVoice(firstMatch.id)
                  else if (trimmedQuery !== '') chooseVoice(trimmedQuery)
                }
              },
            }),
            h('div', {
              key: 'opts',
              style: {
                maxHeight: 220,
                overflowY: 'auto',
                marginTop: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              },
            }, [
              trimmedQuery === ''
                ? h('button', {
                  key: '__default',
                  type: 'button',
                  role: 'option',
                  'aria-selected': current === '',
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderColor: current === '' ? C.rule : 'transparent',
                    background: current === '' ? C.surface2 : 'transparent',
                    color: C.bone,
                    cursor: 'pointer',
                    fontFamily: F.ui,
                    fontSize: TYPE.sub.fontSize,
                    textAlign: 'left',
                  },
                  onClick: () => chooseVoice(''),
                }, defaultLabel)
                : null,
              ...filteredVoiceGroups.map(group => h('div', { key: `grp:${group.label}` }, [
                h('div', { key: 'gh', style: { padding: '4px 8px' } },
                  h(Meta, { key: 'gm', tone: group.label === '自定义' ? 'jade' : 'faint' }, `${group.label} · ${group.items.length}`)),
                ...group.items.map(item => {
                  const active = current === item.id
                  return h('button', {
                    key: item.key,
                    type: 'button',
                    role: 'option',
                    'aria-selected': active,
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: RADIUS.sm,
                      borderWidth: 1,
                      borderStyle: 'solid',
                      borderColor: active ? C.rule : 'transparent',
                      background: active ? C.surface2 : 'transparent',
                      color: C.bone,
                      cursor: 'pointer',
                      fontFamily: F.ui,
                      fontSize: TYPE.sub.fontSize,
                      textAlign: 'left',
                    },
                    onClick: () => chooseVoice(item.id),
                  }, [
                    h('span', {
                      key: 'l',
                      style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                    }, item.label),
                    item.sub !== ''
                      ? h(Meta, {
                        key: 's',
                        tone: 'faint',
                        style: { flex: '0 0 auto', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' },
                      }, item.sub)
                      : null,
                  ])
                }),
              ])),
              canApplyTypedId
                ? h('button', {
                  key: '__typed',
                  type: 'button',
                  role: 'option',
                  'aria-selected': current === trimmedQuery,
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderColor: C.ruleSoft,
                    background: 'transparent',
                    color: C.bone,
                    cursor: 'pointer',
                    fontFamily: F.mono,
                    fontSize: TYPE.sub.fontSize,
                    textAlign: 'left',
                  },
                  onClick: () => chooseVoice(trimmedQuery),
                }, `使用 ID：${trimmedQuery}`)
                : null,
              filteredVoiceGroups.length === 0 && !canApplyTypedId
                ? h('div', {
                  key: '__empty',
                  style: { padding: '8px 12px', ...TYPE.sub, color: C.boneFaint },
                }, '直接输入音色 ID 后按回车选用')
                : null,
            ]),
          ])
          : null,
      ]),
      h('button', {
        key: 'preview',
        type: 'button',
        disabled: busy === 'tts-test' && !ttsPlaying,
        style: {
          ...S.btn(ttsPlaying ? 'tally' : false, busy === 'tts-test' && !ttsPlaying),
          flex: '0 0 auto',
        },
        onClick: testTts,
      }, ttsPlaying ? '停止' : (busy === 'tts-test' ? '合成中…' : '试听')),
    ])
  }

  /** 自定义音色管理区：已登记列表 + 紧凑登记行（模型、音色 ID、clone/design）。 */
  const customVoicesBlock = () => h('div', {
    key: 'custom-voices',
    style: { marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.ruleSoft}` },
  }, [
    h('div', {
      key: 'head',
      style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 },
    }, [
      h(Meta, { key: 't' }, '自定义音色'),
      customVoiceList.length > 0
        ? h(Meta, { key: 'c', tone: 'jade' }, `${customVoiceList.length}`)
        : null,
    ]),
    customVoiceList.length > 0
      ? h('div', {
        key: 'list',
        style: { display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 },
      }, customVoiceList.map(item => h('div', {
        key: `cv:${item.model}:${item.voiceId}`,
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '4px 0',
          minWidth: 0,
        },
      }, [
        h('span', {
          key: 'id',
          style: { ...TYPE.sub, fontFamily: F.mono, color: C.bone, minWidth: 0, wordBreak: 'break-all' },
        }, item.voiceId),
        h(Pill, { key: 'tp', tone: item.type === 'design' ? 'amber' : 'jade' }, item.type === 'design' ? '设计' : '复刻'),
        h(Meta, { key: 'm', tone: 'faint', style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } }, item.model),
        h('div', { key: 'sp', style: { flex: '1 1 auto' } }),
        h('button', {
          key: 'use',
          type: 'button',
          style: { ...S.btn(false, false), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
          onClick: () => setForm(previous => ({
            ...previous,
            ttsVoice: item.voiceId,
            ...(!ttsLocked && typeof item.model === 'string' && item.model !== '' ? { ttsModel: item.model } : {}),
          })),
        }, form.ttsVoice === item.voiceId ? '已选' : '选用'),
        h('button', {
          key: 'del',
          type: 'button',
          disabled: busy === 'custom-voice',
          style: { ...S.btn(false, busy === 'custom-voice'), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
          onClick: () => { void removeCustomVoice(item, customVoiceList) },
        }, '删除'),
      ])))
      : null,
    h('div', {
      key: 'form',
      style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 },
    }, [
      h('input', {
        key: 'model',
        type: 'text',
        autoComplete: 'off',
        spellCheck: false,
        style: { ...S.input, flex: '1 1 150px', minWidth: 0 },
        placeholder: currentTtsModel !== '' ? `模型（默认 ${currentTtsModel}）` : '模型 ID',
        value: customDraft.model,
        onChange: event => setCustomDraft(previous => ({ ...previous, model: event.target.value })),
      }),
      h('input', {
        key: 'vid',
        type: 'text',
        autoComplete: 'off',
        spellCheck: false,
        style: { ...S.input, flex: '1 1 150px', minWidth: 0 },
        placeholder: '音色 ID',
        value: customDraft.voiceId,
        onChange: event => setCustomDraft(previous => ({ ...previous, voiceId: event.target.value })),
      }),
      h('select', {
        key: 'type',
        style: { ...S.input, flex: '0 1 132px', minWidth: 0 },
        value: customDraft.type,
        onChange: event => setCustomDraft(previous => ({ ...previous, type: event.target.value })),
      }, [
        h('option', { key: 'clone', value: 'clone' }, '复刻 (clone)'),
        h('option', { key: 'design', value: 'design' }, '设计 (design)'),
      ]),
      h('button', {
        key: 'reg',
        type: 'button',
        disabled: busy === 'custom-voice',
        style: { ...S.btn(false, busy === 'custom-voice'), flex: '0 0 auto' },
        onClick: () => { void registerCustomVoice(currentTtsModel) },
      }, busy === 'custom-voice' ? '处理中…' : '登记音色'),
    ]),
    customError !== ''
      ? h('div', { key: 'err', style: { marginTop: 8, ...TYPE.sub, color: C.amber, wordBreak: 'break-word' } }, customError)
      : null,
  ])

  /** 暗房风格定制下拉框（彻底替代语音区刺眼的系统原生白底 <select>）。 */
  const darkMenuSelect = (menuKey, currentValue, options, onSelect, placeholderText = '请选择') => {
    const isOpen = openMenuKey === menuKey
    const currentStr = String(currentValue ?? '')
    const activeOpt = options.find(opt => opt.id === currentStr)
    const buttonLabel = activeOpt?.label ?? (currentStr === '' ? placeholderText : currentStr)
    const grouped = []
    for (const opt of options) {
      const grp = typeof opt.groupLabel === 'string' ? opt.groupLabel : ''
      const last = grouped[grouped.length - 1]
      if (last === undefined || last.label !== grp) {
        grouped.push({ label: grp, items: [opt] })
      } else {
        last.items.push(opt)
      }
    }
    return h('div', {
      key: `dm:${menuKey}`,
      ref: isOpen ? openMenuRef : null,
      style: { position: 'relative', minWidth: 0, flex: '1 1 auto' },
    }, [
      h('button', {
        key: 'trg',
        type: 'button',
        'aria-haspopup': 'listbox',
        'aria-expanded': isOpen,
        title: activeOpt?.title || buttonLabel,
        style: {
          ...S.input,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
          textAlign: 'left',
          color: C.bone,
        },
        onClick: () => {
          setVoiceOpen(false)
          setOpenMenuKey(prev => (prev === menuKey ? '' : menuKey))
        },
      }, [
        h('span', {
          key: 'l',
          style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        }, buttonLabel),
        h('span', {
          key: 'c',
          'aria-hidden': true,
          style: { fontFamily: F.mono, fontSize: TYPE.meta.fontSize, color: C.boneFaint, flex: '0 0 auto' },
        }, '▾'),
      ]),
      isOpen
        ? h('div', {
          key: 'pop',
          role: 'listbox',
          style: {
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 85,
            ...S.surface('stage'),
            borderRadius: RADIUS.md,
            padding: 6,
            boxShadow: C.elev4,
            maxHeight: 260,
            overflowY: 'auto',
          },
        }, grouped.map((grp, grpIdx) => h('div', {
          key: `g:${grp.label || grpIdx}`,
          style: grpIdx > 0 ? { marginTop: 4, paddingTop: 4, borderTop: `1px solid ${C.ruleSoft}` } : undefined,
        }, [
          grp.label !== ''
            ? h('div', { key: 'gh', style: { padding: '4px 10px' } }, h(Meta, { key: 'gm', tone: 'faint' }, grp.label))
            : null,
          ...grp.items.map(opt => {
            const active = opt.id === currentStr
            return h('button', {
              key: `o:${opt.id || '__empty'}`,
              type: 'button',
              role: 'option',
              'aria-selected': active,
              title: opt.title || opt.label,
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                width: '100%',
                padding: '7px 10px',
                borderRadius: RADIUS.sm,
                borderWidth: 1,
                borderStyle: 'solid',
                borderColor: active ? C.rule : 'transparent',
                background: active ? C.surface2 : 'transparent',
                color: C.bone,
                cursor: 'pointer',
                fontFamily: F.ui,
                fontSize: TYPE.sub.fontSize,
                textAlign: 'left',
              },
              onClick: () => {
                setOpenMenuKey('')
                onSelect(opt.id)
              },
            }, [
              h('span', {
                key: 't',
                style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
              }, opt.label),
              opt.badge
                ? h(Meta, { key: 'b', tone: opt.badgeTone ?? 'faint', style: { flex: '0 0 auto' } }, opt.badge)
                : null,
            ])
          }),
        ])))
        : null,
    ])
  }

  const presetSelect = (key, presets, resetKeys) => {
    const current = String(form[key] ?? '')
    const options = presets.length > 0
      ? presets.map(preset => ({
        id: preset.id,
        label: preset.label,
        title: preset.notes,
        groupLabel: preset.groupLabel,
        badge: preset.id === 'qwen' || preset.id === 'dashscope'
          ? '推荐'
          : (preset.keyless === true && preset.group === 'free' ? '免密钥' : ''),
        badgeTone: preset.id === 'qwen' || preset.id === 'dashscope' ? 'jade' : 'faint',
      }))
      : [{ id: current === '' ? 'auto' : current, label: current === '' ? '默认' : current, title: '', groupLabel: '' }]
    if (!options.some(option => option.id === current)) {
      options.push({ id: current, label: current, title: '', groupLabel: '' })
    }
    return darkMenuSelect(`preset-${key}`, current, options, value => {
      setForm(previous => {
        const next = { ...previous, [key]: value }
        for (const resetKey of resetKeys ?? []) next[resetKey] = ''
        return next
      })
      setSecretEdit(undefined)
    })
  }

  /** 只读值：预设供应商的端点/模型是固定的，展示但不给改。 */
  const readonly = (key, value) => h('div', {
    key,
    title: value,
    style: {
      ...S.input,
      display: 'flex', alignItems: 'center',
      color: C.boneDim, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
    },
  }, value)

  const checkbox = (key, label, titleText = undefined) => h('label', {
    key,
    title: titleText,
    style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', ...TYPE.sub, color: C.boneDim, cursor: 'pointer', padding: '4px 0' },
  }, [
    h('input', {
      key: 'c',
      type: 'checkbox',
      checked: form[key] === true,
      onChange: event => set(key, event.target.checked),
    }),
    h('span', { key: 's' }, label),
    lockBadge(key),
  ])

  const section = (key, title, children) => h(Panel, { key, tone: 'plain', pad: 16 }, [
    h('div', { key: 'h', style: { ...S.cardHead, marginBottom: 12 } }, [
      h('span', { key: 't', style: S.cardTitle }, title),
    ]),
    ...children,
  ])

  const themeRow = () => {
    const themeChip = (value, label) => h('button', {
      key: value,
      type: 'button',
      'aria-pressed': themeFollow !== true && theme === value,
      disabled: themeFollow === true,
      style: {
        ...S.btn(themeFollow !== true && theme === value ? 'primary' : false, themeFollow === true),
        padding: '8px 16px',
        ...(themeFollow === true ? { opacity: 0.5 } : {}),
      },
      onClick: () => { if (themeFollow !== true) onChangeTheme?.(value) },
    }, label)
    const followToggle = h('button', {
      key: 'follow',
      type: 'button',
      'aria-pressed': themeFollow === true,
      title: '勾上之后，明暗完全由 DSH 决定；页头的切换按钮会失效',
      style: {
        ...S.btn(themeFollow === true ? 'primary' : false, false),
        padding: '8px 16px', gap: 8,
      },
      onClick: () => onChangeThemeFollow?.(themeFollow !== true),
    }, [
      h('span', {
        key: 'box',
        'aria-hidden': true,
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 14, height: 14, borderRadius: 4, flex: '0 0 auto',
          border: `1px solid ${themeFollow === true ? 'transparent' : C.rule}`,
          background: themeFollow === true ? C.primaryText : 'transparent',
          color: C.primaryTop, fontSize: TYPE.nano.fontSize, lineHeight: 1,
          boxShadow: themeFollow === true ? 'none' : `inset 0 1px 0 ${C.hiSoft}`,
        },
      }, themeFollow === true ? '✓' : ''),
      h('span', { key: 't' }, '跟随 DSH 主题'),
    ])
    return h('div', {
      key: 'appearance',
      style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    }, [
      h(Meta, { key: 'l' }, '明暗'),
      themeChip('light', '亮色'),
      themeChip('dark', '暗色'),
      h('div', { key: 'sp', style: { flex: '1 1 auto', minWidth: 8 } }),
      themeFollow === true
        ? h(Meta, { key: 'host', tone: 'faint' }, `由 DSH 决定 · 当前${hostScheme === 'dark' ? '暗色' : '亮色'}`)
        : null,
      followToggle,
    ])
  }

  const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }

  // 虚拟面试官形象清单：优先读 `GET avatars`，回落 `data.avatar`。
  const resolvedAvatarState = avatarsData ?? data.avatar ?? { avatars: [], selected: '' }
  const avatarOptions = Array.isArray(resolvedAvatarState.avatars) ? resolvedAvatarState.avatars : []
  const selectedAvatarId = form.interviewerStyle === undefined || form.interviewerStyle === ''
    ? (resolvedAvatarState.selected || avatarOptions[0]?.id || '')
    : form.interviewerStyle
  const selectedAvatarObj = avatarOptions.find(item => item.id === selectedAvatarId)
  const customAvatarList = avatarOptions.filter(isCustomAvatarOption)

  // 助手模型目录：优先读 `GET agent/models`，回落 `data.agentModels`；models 为空时隐藏模型下拉。
  const resolvedAgentCatalog = agentCatalog ?? data.agentModels ?? { models: [], presets: [] }
  const agentModelsList = Array.isArray(resolvedAgentCatalog.models) ? resolvedAgentCatalog.models : []
  const showAgentModels = agentModelsList.length > 0

  const agentModelSelect = roleKey => {
    const current = String(form[roleKey] ?? '')
    const hasCurrent = current === '' || agentModelsList.some(item => item.id === current)
    return h('select', {
      key: 's',
      style: S.input,
      value: current,
      onChange: event => set(roleKey, event.target.value),
    }, [
      h('option', { key: '__host_def', value: '' }, '宿主默认'),
      ...agentModelsList.map(item => {
        const base = item.name && item.name !== item.id ? `${item.name} · ${item.id}` : item.id
        const label = item.supportsTools === false ? `${base}（不支持工具）` : base
        return h('option', { key: item.id, value: item.id }, label)
      }),
      ...(!hasCurrent ? [h('option', { key: '__cur', value: current }, current)] : []),
    ])
  }

  const chosenModelLacksTools = showAgentModels && [form.prepareModel, form.liveModel].some(chosen => {
    if (typeof chosen !== 'string' || chosen === '') return false
    return agentModelsList.find(item => item.id === chosen)?.supportsTools === false
  })

  const actions = children => h('div', { key: 'b', style: { display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' } }, children)

  const credentialRow = (key, kind, label, sharedBoth = false) => {
    const refKey = kind === 'asr' ? 'asrApiKeyEnv' : 'ttsApiKeyEnv'
    const selectedRef = kind === 'asr' ? asrRef : ttsRef
    const status = credentials.find(item => item.ref === selectedRef)
    const sourceLabel = status?.source === 'host'
      ? '宿主凭据'
      : (status?.source === 'env' ? '环境变量' : '')
    const editing = secretEdit !== undefined && secretEdit.kind === kind
    const defaultLabel = asrPresetOrTtsDefaultLabel(kind, asrPreset, ttsPreset, defaultPresetKeyEnv(kind === 'asr' ? form.asrProvider : form.ttsProvider, kind === 'asr' ? asrPreset : ttsPreset))
    const menuOptions = [
      { id: '', label: defaultLabel },
      ...credentials.map(item => ({
        id: item.ref,
        label: item.ref,
        badge: item.configured === true ? '已配置' : '',
        badgeTone: 'jade',
      })),
    ]
    if (selectedRef !== '' && !menuOptions.some(option => option.id === selectedRef)) {
      menuOptions.push({ id: selectedRef, label: selectedRef })
    }
    return h('div', { key, style: { marginTop: 12 } }, [
      h('div', { key: 'l', style: { ...S.label, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, [
        h('span', { key: 't' }, label),
        h(Pill, { key: 'state', tone: status?.configured === true ? 'jade' : 'amber' },
          status?.configured === true ? `已配置${sourceLabel ? ` · ${sourceLabel}` : ''}` : '未配密钥'),
        lockBadge(sharedBoth ? ['asrApiKeyEnv', 'ttsApiKeyEnv'] : refKey),
      ]),
      h('div', { key: 'row', style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } }, [
        h('div', { key: 'sel-wrap', style: { flex: '1 1 220px', minWidth: 0, display: 'flex' } }, [
          darkMenuSelect(`cred-${key}`, form[refKey] ?? '', menuOptions, nextVal => {
            setForm(prev => ({
              ...prev,
              [refKey]: nextVal,
              ...(sharedBoth ? { asrApiKeyEnv: nextVal, ttsApiKeyEnv: nextVal } : {}),
            }))
            setSecretEdit(undefined)
          }, defaultLabel),
        ]),
        h('button', {
          key: 'replace',
          type: 'button',
          style: S.btn(status?.configured === true ? false : 'primary', false),
          onClick: () => setSecretEdit({ kind, ref: selectedRef, value: '' }),
        }, status?.configured === true ? '更换密钥…' : '填写密钥…'),
        status?.configured === true
          ? h('button', {
            key: 'clear',
            type: 'button',
            style: S.btn(clearArm === kind ? 'tally' : false, false),
            onClick: () => clearCredential(kind, selectedRef),
          }, clearArm === kind ? '确认清除' : '清除')
          : null,
      ]),
      editing ? h('div', { key: 'edit', style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } }, [
        h('input', {
          key: 'secret',
          type: 'password',
          autoComplete: 'off',
          spellCheck: false,
          style: { ...S.input, flex: '1 1 240px', minWidth: 0 },
          placeholder: selectedRef === '' ? '先选凭据名' : `粘贴 ${selectedRef}（只写进 DSH 凭据库，不落明文配置）`,
          value: secretEdit.value,
          onChange: event => setSecretEdit({ ...secretEdit, value: event.target.value }),
        }),
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'secret' || selectedRef === ''),
          onClick: saveSecret,
        }, busy === 'secret' ? '保存中…' : '写入凭据'),
        h('button', { key: 'cancel', type: 'button', style: S.btn(false, false), onClick: () => setSecretEdit(undefined) }, '取消'),
      ]) : null,
    ])
  }

  /** 测试结果行：走哪条链路、耗时、失败的具体原因与下一步。 */
  const testLine = (key, state) => {
    if (state === undefined) return null
    return h('div', {
      key,
      style: {
        marginTop: 12, paddingTop: 8, borderTop: `1px solid ${C.ruleSoft}`,
        ...TYPE.sub, color: state.ok ? C.jade : C.amber, wordBreak: 'break-word',
      },
    }, [
      h('div', { key: 'l' }, [
        h(Meta, { key: 'k', tone: state.ok ? 'jade' : 'amber' }, state.ok ? '通过' : '失败'),
        h('span', { key: 'v', style: { marginLeft: 8 } }, state.line ?? ''),
      ]),
      state.text !== undefined && state.text !== ''
        ? h('div', { key: 't', style: { color: C.boneDim, marginTop: 4 } }, `识别结果：${state.text}`)
        : null,
      state.detail !== undefined && state.detail !== ''
        ? h('div', { key: 'd', style: { color: C.boneFaint, marginTop: 4 } }, state.detail)
        : null,
    ])
  }

  const asrQuiet = asr.mode === 'server'
    ? undefined
    : asr.mode === 'none'
      ? '识别已关闭；需要时把服务改回「自动」。'
      : '现在走浏览器识别；要自己的模型就选一个预设供应商并配凭据。识别不通时用键盘输入，面试照常进行。'

  const ttsQuiet = tts.mode === 'server'
    ? undefined
    : tts.mode === 'none'
      ? '播报已关闭；问题只以文字显示。'
      : '现在会用浏览器系统音色；要模型音色就选一个预设供应商并配凭据，也可以用免密钥的百度朗读。'

  const joinParts = parts => parts.filter(part => typeof part === 'string' && part.trim() !== '').join(' · ')

  const asrSummary = asr.mode === 'host'
    ? joinParts(['宿主语音服务', asr.host?.provider?.name])
    : asr.mode === 'server'
      ? joinParts([asr.server?.label ?? '服务端', asr.server?.model])
      : asr.mode === 'none'
        ? '已关闭'
        : '浏览器 Web Speech'

  const ttsSummary = tts.mode === 'server'
    ? joinParts([tts.label ?? tts.provider ?? '模型', tts.model, tts.voice])
    : tts.mode === 'none'
      ? '已关闭'
      : '浏览器系统音色'

  const asrNeedsGroupId = (asrPreset?.protocol ?? '') === 'minimax'
  const ttsNeedsGroupId = (ttsPreset?.protocol ?? '') === 'minimax'
  const ttsNeedsStyle = (ttsPreset?.protocol ?? '') === 'chat-audio'
  const ttsNeedsReferenceAudio = /voiceclone/i.test(currentTtsModel)
  const KEYLESS_PROVIDERS = new Set(['auto', 'host', 'baidu', 'edge', 'browser', 'none'])
  const asrKeyless = asrPreset !== undefined ? asrPreset.keyless === true : KEYLESS_PROVIDERS.has(form.asrProvider)
  const ttsKeyless = ttsPreset !== undefined ? ttsPreset.keyless === true : KEYLESS_PROVIDERS.has(form.ttsProvider)
  const asrDirty = isVoiceSectionDirty('asr', form, data.settings, effective)
  const ttsDirty = isVoiceSectionDirty('tts', form, data.settings, effective)
  const asrLocked = asrPreset?.locked === true
  const ttsLocked = ttsPreset?.locked === true
  const ttsModels = Array.isArray(ttsPreset?.models) ? ttsPreset.models : []
  const asrAcceptsCustomEndpoint = form.asrProvider === 'openai-custom'
  const ttsAcceptsCustomEndpoint = form.ttsProvider === 'openai'
  const ttsHasVoices = ttsVoiceOptions.length > 0 || customVoiceList.length > 0 || ttsAcceptsCustomEndpoint || (ttsPreset !== undefined && ttsPreset.control !== true && form.ttsProvider !== 'baidu')
  const ttsHasModelChoice = ttsModels.length > 0 || ttsAcceptsCustomEndpoint

  // 识别当前是否处于「一家包揽」快捷套装，或「混搭/自定义」态
  const detectVoiceSuite = () => {
    const a = form.asrProvider || 'auto'
    const t = form.ttsProvider || 'auto'
    if (a === 'auto' && t === 'auto') return 'auto'
    if ((a === 'qwen' && t === 'dashscope') || (a === 'qwen-token-plan' && t === 'dashscope-token-plan')) return 'qwen'
    if ((a === 'minimax-cn' && (t === 'minimax-cn' || t === 'minimax-io')) || (a === 'minimax-token-plan' && t === 'minimax-token-plan')) return 'minimax'
    if ((a === 'mimo' && t === 'mimo') || (a === 'mimo-token-plan' && t === 'mimo-token-plan')) return 'mimo'
    if ((a === 'browser' || a === 'host') && (t === 'edge' || t === 'baidu' || t === 'browser')) return 'free'
    return 'custom'
  }
  const activeSuite = detectVoiceSuite()
  const isCustomMix = activeSuite === 'custom'
  const sharedCredential = !asrKeyless && !ttsKeyless && asrRef !== '' && asrRef === ttsRef

  const applyVoiceSuite = suiteId => {
    setSecretEdit(undefined)
    setOpenMenuKey('')
    if (suiteId === 'custom') {
      setVoiceAdvancedOpen(true)
      return
    }
    const map = {
      auto: { asrProvider: 'auto', ttsProvider: 'auto' },
      qwen: { asrProvider: 'qwen', ttsProvider: 'dashscope' },
      minimax: { asrProvider: 'minimax-cn', ttsProvider: 'minimax-cn' },
      mimo: { asrProvider: 'mimo', ttsProvider: 'mimo' },
      free: { asrProvider: 'browser', ttsProvider: 'edge' },
    }[suiteId]
    if (!map) return
    setForm(prev => ({
      ...prev,
      asrProvider: map.asrProvider,
      ttsProvider: map.ttsProvider,
      asrBaseUrl: '',
      asrModel: '',
      asrApiKeyEnv: '',
      asrGroupId: '',
      ttsBaseUrl: '',
      ttsModel: '',
      ttsVoice: '',
      ttsApiKeyEnv: '',
      ttsGroupId: '',
      ttsStyle: '',
      ttsReferenceAudio: '',
    }))
  }

  const applySuiteChannel = channel => {
    setSecretEdit(undefined)
    setForm(prev => {
      const next = {
        ...prev,
        asrBaseUrl: '', asrModel: '', asrApiKeyEnv: '',
        ttsBaseUrl: '', ttsModel: '', ttsVoice: '', ttsApiKeyEnv: '',
      }
      if (activeSuite === 'qwen') {
        next.asrProvider = channel === 'token' ? 'qwen-token-plan' : 'qwen'
        next.ttsProvider = channel === 'token' ? 'dashscope-token-plan' : 'dashscope'
      } else if (activeSuite === 'minimax') {
        next.asrProvider = channel === 'token' ? 'minimax-token-plan' : 'minimax-cn'
        next.ttsProvider = channel === 'token' ? 'minimax-token-plan' : (channel === 'io' ? 'minimax-io' : 'minimax-cn')
      } else if (activeSuite === 'mimo') {
        next.asrProvider = channel === 'token' ? 'mimo-token-plan' : 'mimo'
        next.ttsProvider = channel === 'token' ? 'mimo-token-plan' : 'mimo'
      }
      return next
    })
  }

  const currentChannel = (form.asrProvider?.includes('token-plan') || form.ttsProvider?.includes('token-plan'))
    ? 'token'
    : (form.ttsProvider === 'minimax-io' ? 'io' : 'direct')

  const ttsModelControl = () => {
    if (!ttsLocked || ttsModels.length === 0) {
      return h('input', {
        key: 'i',
        style: S.input,
        value: form.ttsModel,
        placeholder: effective.ttsModel || ttsPreset?.model || '模型 ID（如 gpt-4o-mini-tts）',
        onChange: event => { const value = event.target.value; setForm(previous => ({ ...previous, ttsModel: value, ttsVoice: '' })) },
      })
    }
    const chosen = ttsModels.some(item => item.id === form.ttsModel) ? form.ttsModel : ''
    const defaultModelObj = ttsModels.find(item => item.id === ttsPreset?.model) ?? ttsModels[0]
    const menuOpts = [
      { id: '', label: `默认 · ${defaultModelObj?.label || defaultModelObj?.id || ''}` },
      ...ttsModels.map(item => ({
        id: item.id,
        label: item.label || item.id,
        badge: item.id === 'qwen3-tts-flash' || item.id === 'speech-2.8-hd' ? '推荐' : '',
        badgeTone: 'jade',
      })),
    ]
    return darkMenuSelect('tts-model', chosen, menuOpts, value => {
      setForm(previous => ({ ...previous, ttsModel: value, ttsVoice: '' }))
    })
  }

  const saveAllVoice = () => save({
    asrProvider: form.asrProvider,
    asrBaseUrl: form.asrBaseUrl,
    asrModel: form.asrModel,
    asrApiKeyEnv: form.asrApiKeyEnv,
    asrGroupId: form.asrGroupId,
    asrLanguage: form.asrLanguage,
    asrRealtime: form.asrRealtime,
    ttsProvider: form.ttsProvider,
    ttsModel: form.ttsModel,
    ttsVoice: form.ttsVoice,
    ttsBaseUrl: form.ttsBaseUrl,
    ttsApiKeyEnv: form.ttsApiKeyEnv,
    ttsGroupId: form.ttsGroupId,
    ttsFormat: form.ttsFormat,
    ttsRate: form.ttsRate,
    ttsStyle: form.ttsStyle,
    ttsReferenceAudio: form.ttsReferenceAudio,
  }, 'voice-all', { allowEmpty: true })

  const parsedRate = (() => {
    const n = Number(form.ttsRate)
    return Number.isFinite(n) && n >= 0.5 && n <= 2 ? n : (Number(effective.ttsRate) || 1)
  })()

  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 16 } }, [
    section('appearance', '外观', [themeRow()]),

    typeof DiagnosticsPanel === 'function'
      ? h(DiagnosticsPanel, {
        key: 'diagnostics',
        sessionId,
        config: props.config ?? effective,
      })
      : null,

    section('defaults', '默认规格与助手', [
      h('div', { key: 'g', style: grid }, [
        field('interviewLevel', '默认难度', h('select', {
          key: 's',
          style: S.input,
          value: form.interviewLevel,
          onChange: event => set('interviewLevel', event.target.value),
        }, [
          h('option', { key: 'intern', value: 'intern' }, '实习'),
          h('option', { key: 'junior', value: 'junior' }, '校招／初级'),
          h('option', { key: 'senior', value: 'senior' }, '社招高级'),
          h('option', { key: 'staff', value: 'staff' }, '资深／架构／专家'),
        ])),
        field('interviewStyle', '默认风格', h('select', {
          key: 's',
          style: S.input,
          value: form.interviewStyle,
          onChange: event => set('interviewStyle', event.target.value),
        }, [
          h('option', { key: 'coaching', value: 'coaching' }, '引导陪练'),
          h('option', { key: 'standard', value: 'standard' }, '标准职场'),
          h('option', { key: 'stress', value: 'stress' }, '高压深挖'),
        ])),
        field('interviewLanguage', '默认语种', h('select', {
          key: 's',
          style: S.input,
          value: form.interviewLanguage,
          onChange: event => set('interviewLanguage', event.target.value),
        }, [
          h('option', { key: 'zh', value: 'zh' }, '中文 (zh)'),
          h('option', { key: 'en', value: 'en' }, '英文 (en)'),
        ])),
        showAgentModels ? field('prepareModel', '准备阶段模型', agentModelSelect('prepareModel')) : null,
        showAgentModels ? field('liveModel', '面试阶段模型', agentModelSelect('liveModel')) : null,
      ]),
      actions([
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'defaults'),
          onClick: () => save({
            interviewLevel: form.interviewLevel,
            interviewStyle: form.interviewStyle,
            interviewLanguage: form.interviewLanguage,
            ...(showAgentModels ? { prepareModel: form.prepareModel, liveModel: form.liveModel } : {}),
          }, 'defaults', { allowEmpty: true }),
        }, busy === 'defaults' ? '保存中…' : '保存默认规格'),
      ]),
      chosenModelLacksTools
        ? h(Quiet, { key: 'warn', tone: 'warn', style: { marginTop: 8, alignItems: 'flex-start' } },
          '所选模型不支持工具调用，无法落盘底稿或记录话轮，运行时将沿用宿主会话默认模型。')
        : null,
    ]),

    section('voice-unified', '语音服务与面试官音色', [
      // ① 当前生效双链路状态条（保留「语音识别」「语音播报」清晰锚点，不重复印长 URL）
      h('div', {
        key: 'live-chains',
        className: 'iv-well',
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
          gap: 10,
          padding: '10px 12px',
          borderRadius: RADIUS.md,
          marginBottom: 14,
        },
      }, [
        h('div', { key: 'asr-now', style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' } }, [
          h(Meta, { key: 'k' }, '语音识别'),
          h('div', { key: 'v', style: { flex: '1 1 120px', minWidth: 0 } }, [
            typeof asr.reason === 'string' && asr.reason !== ''
              ? h(Hint, { key: 'h', label: asrSummary }, asr.reason)
              : h('span', { key: 's', style: { ...TYPE.sub, fontFamily: F.mono, color: C.bone } }, asrSummary),
          ]),
          h('button', {
            key: 'tbtn',
            type: 'button',
            style: { ...S.btn(false, busy === 'asr-test' || recording), padding: '4px 10px', fontSize: TYPE.sub.fontSize, flex: '0 0 auto' },
            onClick: testAsr,
          }, busy === 'asr-test' || recording ? '录音 2 秒…' : '测试识别'),
        ]),
        h('div', { key: 'tts-now', style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' } }, [
          h(Meta, { key: 'k' }, '语音播报'),
          h('div', { key: 'v', style: { flex: '1 1 120px', minWidth: 0 } }, [
            typeof tts.reason === 'string' && tts.reason !== ''
              ? h(Hint, { key: 'h', label: ttsSummary }, tts.reason)
              : h('span', { key: 's', style: { ...TYPE.sub, fontFamily: F.mono, color: C.bone } }, ttsSummary),
          ]),
          h('button', {
            key: 'tbtn',
            type: 'button',
            disabled: busy === 'tts-test' && !ttsPlaying,
            style: { ...S.btn(ttsPlaying ? 'tally' : false, busy === 'tts-test' && !ttsPlaying), padding: '4px 10px', fontSize: TYPE.sub.fontSize, flex: '0 0 auto' },
            onClick: testTts,
          }, ttsPlaying ? '停止试听' : (busy === 'tts-test' ? '合成中…' : '测试播报')),
        ]),
      ]),

      // ② 一键供应商套装卡片栏（解决两张卡片重复选厂商、一级下拉 15 行术语混乱的问题）
      h('div', { key: 'suite-head', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 } }, [
        h('div', { key: 'lbl', style: { ...S.label, margin: 0, display: 'flex', alignItems: 'center' } }, [
          h('span', { key: 't' }, '语音供应商方案'),
          lockBadge(['asrProvider', 'ttsProvider']),
        ]),
        // 仅在选中百炼 / MiniMax / MiMo 时展示小巧的接入通道切换（不再塞进一级下拉）
        (activeSuite === 'qwen' || activeSuite === 'minimax' || activeSuite === 'mimo')
          ? h('div', { key: 'chan', style: { display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' } }, [
            h(Meta, { key: 'cl', tone: 'faint', style: { marginRight: 2 } }, '通道'),
            ...[
              { id: 'direct', label: '官方直连' },
              ...(activeSuite === 'minimax' ? [{ id: 'io', label: '海外直连' }] : []),
              { id: 'token', label: 'Token Plan' },
            ].map(ch => {
              const on = currentChannel === ch.id
              return h('button', {
                key: ch.id,
                type: 'button',
                'aria-pressed': on,
                style: {
                  ...S.btn(on ? 'primary' : false, false),
                  padding: '3px 10px',
                  fontSize: TYPE.meta.fontSize,
                },
                onClick: () => applySuiteChannel(ch.id),
              }, ch.label)
            }),
          ])
          : null,
      ]),

      h('div', {
        key: 'suites',
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))',
          gap: 8,
        },
      }, [
        { id: 'qwen', title: '阿里云百炼', sub: '流式识别 + 千问 3 拟人音色', badge: '推荐' },
        { id: 'minimax', title: 'MiniMax', sub: '识别 + Speech 2.8 高拟人', badge: '' },
        { id: 'mimo', title: '小米 MiMo', sub: 'MiMo 2.5 识别与播报', badge: '' },
        { id: 'free', title: '免密钥免费', sub: '浏览器识别 + Edge 神经音色', badge: '免费' },
        { id: 'auto', title: '自动优选', sub: '按已配密钥与宿主自动回落', badge: '' },
        { id: 'custom', title: '分别混搭', sub: '识别与播报各选不同服务', badge: '' },
      ].map(item => {
        const active = activeSuite === item.id
        return h('button', {
          key: item.id,
          type: 'button',
          'aria-pressed': active,
          style: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 3,
            padding: '10px 12px',
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderStyle: 'solid',
            borderColor: active ? C.amber : C.ruleSoft,
            background: active ? C.surface2 : 'transparent',
            color: C.bone,
            cursor: 'pointer',
            fontFamily: F.ui,
            textAlign: 'left',
            minWidth: 0,
          },
          onClick: () => applyVoiceSuite(item.id),
        }, [
          h('div', { key: 'r1', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%' } }, [
            h('span', { key: 't', style: { ...TYPE.body, color: C.bone } }, item.title),
            item.badge !== ''
              ? h(Pill, { key: 'b', tone: item.id === 'qwen' ? 'jade' : 'faint' }, item.badge)
              : null,
          ]),
          h('span', { key: 's', style: { ...TYPE.meta, textTransform: 'none', letterSpacing: 0, color: C.boneFaint, lineHeight: 1.35 } }, item.sub),
        ])
      })),

      // ③ 分别混搭区（当前识别与播报并非同一套装、或用户展开高级设置时显示）
      (isCustomMix || voiceAdvancedOpen)
        ? h('div', {
          key: 'split-pickers',
          style: { ...grid, marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.ruleSoft}` },
        }, [
          field('asrProvider', '语音识别服务', presetSelect('asrProvider', asrPresets, ['asrBaseUrl', 'asrModel', 'asrGroupId', 'asrApiKeyEnv'])),
          field('ttsProvider', '语音播报服务', presetSelect('ttsProvider', ttsPresets, ['ttsBaseUrl', 'ttsModel', 'ttsVoice', 'ttsGroupId', 'ttsApiKeyEnv', 'ttsStyle', 'ttsReferenceAudio'])),
          asrAcceptsCustomEndpoint
            ? field('asrBaseUrl', '识别自定义端点', input('asrBaseUrl', effective.asrBaseUrl || 'https://api.openai.com/v1'))
            : null,
          asrAcceptsCustomEndpoint
            ? field('asrModel', '识别模型 ID', input('asrModel', effective.asrModel || 'whisper-1'))
            : null,
          ttsAcceptsCustomEndpoint
            ? field('ttsBaseUrl', '播报自定义端点', input('ttsBaseUrl', effective.ttsBaseUrl || 'https://api.openai.com/v1'))
            : null,
        ])
        : null,

      // ④ 凭据区：同供应商一把 Key 共用一行；异供应商按需分别展示；免密钥完全隐藏！
      sharedCredential
        ? credentialRow('cred-shared', 'tts', 'API 密钥（识别与播报共用）', true)
        : h(React.Fragment, { key: 'cred-split' }, [
          asrKeyless ? null : credentialRow('cred-asr', 'asr', '语音识别密钥'),
          ttsKeyless ? null : credentialRow('cred-tts', 'tts', '语音播报密钥'),
        ]),

      // ⑤ 核心音色与语速区（按所选服务智能裁剪：免密钥/自动不出现无效的模型与端点灰框！）
      form.ttsProvider === 'none'
        ? null
        : h('div', { key: 'voice-core', style: { ...grid, marginTop: 12 } }, [
          ttsHasModelChoice ? field('ttsModel', '播报模型', ttsModelControl()) : null,
          ttsHasVoices ? field('ttsVoice', '面试官音色', voiceControl()) : null,
          field('ttsRate', '播报语速', h(VoiceRateSlider, {
            key: 'rate-ctrl',
            value: parsedRate,
            onCommit: val => set('ttsRate', val),
          })),
          ttsNeedsStyle
            ? field('ttsStyle', '风格指令（可选）', input('ttsStyle', effective.ttsStyle || '例如：语速偏慢、沉稳知性'))
            : null,
          ttsNeedsReferenceAudio
            ? field('ttsReferenceAudio', '参考音频路径（复刻样本）', input('ttsReferenceAudio', effective.ttsReferenceAudio || '本机 mp3 / wav 路径（5–30 秒，≤10 MB）'))
            : null,
        ]),

      // ⑥ 准实时流式识别开关 + 低频高级选项折叠入口
      h('div', {
        key: 'voice-toggles',
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 10 },
      }, [
        form.asrProvider === 'none'
          ? h('span', { key: 'asr-off', style: { ...TYPE.sub, color: C.boneFaint } }, '语音识别已关闭（仅键盘输入）')
          : checkbox('asrRealtime', '开启准实时流式识别（百炼下边说边出字，其余自动分段）'),
        h('button', {
          key: 'adv-toggle',
          type: 'button',
          'aria-expanded': voiceAdvancedOpen,
          style: { ...S.btn(false, false), padding: '4px 10px', fontSize: TYPE.meta.fontSize },
          onClick: () => setVoiceAdvancedOpen(open => !open),
        }, `${voiceAdvancedOpen ? '收起高级项 ▴' : '高级与自定义音色 ▾'}${customVoiceList.length > 0 ? ` (${customVoiceList.length})` : ''}`),
      ]),

      voiceAdvancedOpen
        ? h('div', { key: 'adv-panel', style: { marginTop: 10, paddingTop: 12, borderTop: `1px solid ${C.ruleSoft}` } }, [
          h('div', { key: 'adv-grid', style: grid }, [
            field('asrLanguage', '识别语种提示', darkMenuSelect('asr-lang', form.asrLanguage || '', [
              { id: '', label: '自动跟随面试语种（默认）' },
              { id: 'zh', label: '中文 (zh)' },
              { id: 'en', label: '英文 (en)' },
            ], val => set('asrLanguage', val))),
            field('ttsFormat', '合成音频封装', darkMenuSelect('tts-fmt', form.ttsFormat || 'mp3', [
              { id: 'mp3', label: 'MP3（体积小 · 默认）' },
              { id: 'wav', label: 'WAV（无损 PCM）' },
            ], val => set('ttsFormat', val))),
            (asrNeedsGroupId || ttsNeedsGroupId)
              ? field('ttsGroupId', 'MiniMax Group ID（仅旧账户需要）', h('input', {
                key: 'gid',
                style: S.input,
                value: form.ttsGroupId || form.asrGroupId || '',
                placeholder: '现行开放平台留空即可',
                onChange: event => {
                  const v = event.target.value
                  setForm(prev => ({ ...prev, asrGroupId: v, ttsGroupId: v }))
                },
              }), ['asrGroupId', 'ttsGroupId'])
              : null,
          ]),
          customVoicesBlock(),
        ])
        : null,

      // ⑦ 统一保存与测试结果反馈
      actions([
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'voice-all' || busy === 'asr' || busy === 'tts'),
          onClick: saveAllVoice,
        }, busy === 'voice-all' ? '保存中…' : '保存语音设置'),
        (asrDirty || ttsDirty)
          ? h(Meta, { key: 'dirty', tone: 'amber', style: { alignSelf: 'center' } }, '有未保存更改 · 点击试听或测试将先自动保存')
          : null,
      ]),
      testLine('asr-test-res', asrTest),
      testLine('tts-test-res', ttsTest),
    ]),

    section('camera', '摄像头', [
      nowRow('now', '现在用', camera.running === true ? `已接通 · ${camera.backend === 'chromium-mf' ? 'Chromium（Media Foundation）' : (camera.backend === 'ffmpeg' ? 'ffmpeg' : '未知后端')}` : '未接通', camera.reason),
      h('div', { key: 'g', style: grid }, [
        field('cameraBackend', '采集后端', h('select', {
          key: 's',
          style: S.input,
          value: form.cameraBackend,
          onChange: event => set('cameraBackend', event.target.value),
        }, [
          h('option', { key: 'a', value: 'auto' }, 'auto（ffmpeg 优先，失败回落浏览器）'),
          h('option', { key: 'f', value: 'ffmpeg' }, 'ffmpeg（只用 DirectShow）'),
          h('option', { key: 'c', value: 'chromium-mf' }, 'Chromium（Media Foundation）优先'),
        ])),
        field('ffmpegPath', 'ffmpeg 路径', input('ffmpegPath', backends.ffmpeg?.found === true ? backends.ffmpeg.path : 'D:\\tools\\ffmpeg\\bin\\ffmpeg.exe')),
        field('chromiumPath', 'Chrome / Edge 路径', input('chromiumPath', backends.chromium?.found === true ? backends.chromium.path : 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')),
      ]),
      actions([
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'camera'),
          onClick: () => save({
            cameraBackend: form.cameraBackend,
            ffmpegPath: form.ffmpegPath,
            chromiumPath: form.chromiumPath,
          }, 'camera'),
        }, busy === 'camera' ? '保存中…' : '保存摄像头设置'),
        h('button', { key: 'diag', type: 'button', style: S.btn(false, busy === 'diagnose'), onClick: runDiagnose },
          busy === 'diagnose' ? '正在自检…' : '自检摄像头'),
      ]),
      diagnosis !== undefined
        ? h('div', {
          key: 'diag',
          style: { paddingTop: 12, ...TYPE.sub, lineHeight: 1.8, color: diagnosis.ok ? C.jade : C.amber },
        }, [
          h('div', { key: 'a' }, diagnosis.ok ? `可用 · 后端 ${diagnosis.backend ?? '未知'}` : `不可用 · ${diagnosis.reason ?? ''}`),
          diagnosis.hint !== undefined && diagnosis.hint !== '' ? h('div', { key: 'b', style: { color: C.boneFaint } }, diagnosis.hint) : null,
          (diagnosis.probes ?? []).map(probe => h('div', { key: probe.name, style: { color: C.boneFaint, fontFamily: F.mono } },
            `${probe.name}: ${probe.ok ? '抓帧成功' : (probe.detail ?? '失败')}`)),
        ])
        : null,
    ]),

    section('privacy', '录像与录音', [
      checkbox('recordVideo', '允许录像（面试开始时自动开，暂停/结束自动收尾保存）'),
      checkbox('recordAudio', '允许录音（同上；桌面端宿主摄像头出的画面是静音的，声音由这一路录）'),
      checkbox('autoMuxRecording', '录制后自动合成回放', '摄像头停录或录音收尾后，后台用 ffmpeg 自动合成带题号章节的单文件 MP4'),
      actions([
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'privacy'),
          onClick: () => save({
            recordVideo: form.recordVideo,
            recordAudio: form.recordAudio,
            autoMuxRecording: form.autoMuxRecording,
          }, 'privacy'),
        }, busy === 'privacy' ? '保存中…' : '保存隐私设置'),
        h('button', {
          key: 'records',
          type: 'button',
          style: S.btn(false, false),
          title: '管理面试记录：勾选删除、重置这一轮、查看留副本的归档',
          onClick: () => props.onManageRecords?.(),
        }, '管理面试记录…'),
      ]),
    ]),

    section('turn', '回答节奏', [
      h('div', { key: 'g', style: grid }, [
        field('answerMode', '模式', h('select', {
          key: 's',
          style: S.input,
          value: form.answerMode,
          onChange: event => set('answerMode', event.target.value),
        }, [
          h('option', { key: 'm', value: 'manual' }, '手动（答完自己点「提交回答」）'),
          h('option', { key: 'a', value: 'auto' }, '自动（说完静音约 2 秒自动提交）'),
        ])),
        field('turnEndSilenceMs', '话轮结束静音（毫秒，800–6000）',
          input('turnEndSilenceMs', String(effective.turnEndSilenceMs ?? 2000))),
      ]),
      actions([
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'turn'),
          onClick: () => save({ answerMode: form.answerMode, turnEndSilenceMs: form.turnEndSilenceMs }, 'turn'),
        }, busy === 'turn' ? '保存中…' : '保存回答节奏'),
      ]),
      h(Quiet, {
        key: 'q',
        tone: 'muted',
        style: { marginTop: 8, alignItems: 'flex-start' },
      }, '开关只管「自动判定与提交」：手动提交同样会唤醒面试官。自动判定需要宿主/服务端识别；提交前有 2 秒反悔窗口，重新开口即取消。'),
    ]),

    section('avatar', '面试官形象', [
      checkbox('interviewerAvatar', '在舞台上显示面试官形象'),
      avatarOptions.length > 0
        ? h('div', { key: 'style', style: { ...grid, marginTop: 8 } }, [
          field('interviewerStyle', '形象', h('div', {
            key: 'row',
            style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 },
          }, [
            h('select', {
              key: 's',
              style: { ...S.input, flex: '1 1 200px', minWidth: 0 },
              value: selectedAvatarId,
              onChange: event => {
                set('interviewerStyle', event.target.value)
                setAvatarDeleteArm('')
              },
            }, avatarOptions.map(option => h('option', {
              key: option.id,
              value: option.id,
            }, `${option.name}（${isCustomAvatarOption(option) ? '自定义' : '预置'}）`))),
            isCustomAvatarOption(selectedAvatarObj)
              ? h('button', {
                key: 'del-sel',
                type: 'button',
                disabled: busy === 'avatar-delete',
                style: S.btn(avatarDeleteArm === selectedAvatarObj.id ? 'tally' : false, busy === 'avatar-delete'),
                onClick: () => { void removeCustomAvatar(selectedAvatarObj.id) },
              }, avatarDeleteArm === selectedAvatarObj.id ? '确认删除' : '删除形象')
              : null,
            isCustomAvatarOption(selectedAvatarObj) && avatarDeleteArm === selectedAvatarObj.id
              ? h('button', {
                key: 'cancel-del',
                type: 'button',
                style: S.btn(false, false),
                onClick: () => { clearAvatarArmTimer(); setAvatarDeleteArm('') },
              }, '取消')
              : null,
          ])),
        ])
        : null,
      customAvatarList.length > 0 && !isCustomAvatarOption(selectedAvatarObj)
        ? h('div', {
          key: 'custom-avatars',
          style: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 },
        }, customAvatarList.map(item => h('div', {
          key: `ca:${item.id}`,
          style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '4px 0' },
        }, [
          h('span', { key: 'n', style: { ...TYPE.sub, color: C.bone } }, item.name),
          h(Pill, { key: 'p', tone: 'faint' }, '自定义'),
          h('div', { key: 'sp', style: { flex: '1 1 auto' } }),
          h('button', {
            key: 'del',
            type: 'button',
            disabled: busy === 'avatar-delete',
            style: {
              ...S.btn(avatarDeleteArm === item.id ? 'tally' : false, busy === 'avatar-delete'),
              padding: '4px 12px',
              fontSize: TYPE.sub.fontSize,
            },
            onClick: () => { void removeCustomAvatar(item.id) },
          }, avatarDeleteArm === item.id ? '确认删除' : '删除'),
          avatarDeleteArm === item.id
            ? h('button', {
              key: 'cancel',
              type: 'button',
              style: { ...S.btn(false, false), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
              onClick: () => { clearAvatarArmTimer(); setAvatarDeleteArm('') },
            }, '取消')
            : null,
        ])))
        : null,
      h('input', {
        key: 'avatar-file',
        ref: avatarFileRef,
        type: 'file',
        accept: '.yxavatar,.zip',
        style: { display: 'none' },
        onChange: handleAvatarImport,
      }),
      actions([
        h('button', {
          key: 'save',
          type: 'button',
          style: S.btn('primary', busy === 'avatar'),
          onClick: () => save(
            {
              interviewerAvatar: form.interviewerAvatar === true ? 'on' : 'off',
              ...(avatarOptions.length > 0 && selectedAvatarId !== ''
                ? { interviewerStyle: selectedAvatarId }
                : {}),
            },
            'avatar',
          ),
        }, busy === 'avatar' ? '保存中…' : '保存形象设置'),
        h('button', {
          key: 'import',
          type: 'button',
          disabled: busy === 'avatar-import',
          style: S.btn(false, busy === 'avatar-import'),
          title: '支持 .yxavatar / .zip 格式，大小不超过 15 MB',
          onClick: () => avatarFileRef.current?.click?.(),
        }, busy === 'avatar-import' ? '导入中…' : '导入形象包'),
      ]),
      avatarError !== ''
        ? h('div', { key: 'err', style: { marginTop: 8, ...TYPE.sub, color: C.amber, wordBreak: 'break-word' } }, avatarError)
        : null,
      h(Quiet, { key: 'q', tone: 'muted', style: { marginTop: 8, alignItems: 'flex-start' } },
        '外放时建议戴耳机：扬声器里的提问会被麦克风收进去。'),
    ]),

    section('guard', '面试间保护', [
      checkbox('guardEnabled', '离开面试间前确认（关闭后直接释放设备，不再提示）'),
      line('gq', '退出提醒', data.settings?.guardQuiet === true ? '已关闭（以后不再提醒）' : '开启'),
      actions([
        h('button', { key: 'save', type: 'button', style: S.btn('primary', busy === 'guard'), onClick: () => save({ guardEnabled: form.guardEnabled }, 'guard') },
          busy === 'guard' ? '保存中…' : '保存保护设置'),
        h('button', { key: 'reset', type: 'button', style: S.btn(false, data.settings?.guardQuiet !== true), onClick: () => save({ guardQuiet: false }, 'guard') }, '恢复退出提醒'),
      ]),
      h(Hint, { key: 'note', label: '退出保护' },
        '面试中退出会强制二次确认；面板内切页签/切面试与侧栏切到其他面板都会被拦下。'),
    ]),

    section('env', '环境（只读）', [
      line('root', '数据根', data.dataRoot?.path ?? '', data.dataRoot?.source),
      h('div', { key: 'why', style: { ...TYPE.sub, color: C.boneFaint, padding: '4px 0 8px' } }, data.dataRoot?.reason ?? ''),
      line('sessions', '面试目录', data.sessionsDir ?? ''),
      line('profiles', '岗位档案', data.profilesDir ?? ''),
      line('settings', '设置文件', data.settingsFile ?? ''),
      line('host', '宿主工作区', data.hostWorkspace?.path ?? ''),
      line('wsreg', 'DSH 工作区', data.workspaceRegistration?.registered === true
        ? `已登记 · ${data.workspaceRegistration.title || data.workspaceRegistration.workspaceId}`
        : (data.workspaceRegistration === undefined ? '尚未登记（派活/建场次时会自动登记）' : '未登记'), data.workspaceRegistration?.workspaceId ?? ''),
      line('model', '宿主模型', `${model.provider ?? ''} · ${formatBytes(model.bytes ?? 0)} · ${model.files ?? 0} 个文件`, model.exists === true ? '已就绪' : '未下载'),
      line('modeldir', '模型目录', model.dir ?? ''),
      (data.emptySessions ?? []).length > 0
        ? h('div', { key: 'empty', style: { paddingTop: 8 } }, [
          line('ec', '空场次', `${data.emptySessions.length} 场`, '没有任何内容'),
          actions([
            h('button', {
              key: 'purge',
              type: 'button',
              style: S.btn(purgeArm ? 'tally' : 'primary', busy === 'purge'),
              onClick: purgeEmpty,
            }, busy === 'purge' ? '清理中…' : (purgeArm ? '再次点击确认清理' : `清理 ${data.emptySessions.length} 场空场次`)),
          ]),
          h(Hint, { key: 'n', label: '清理范围' },
            '只删没有任何内容的场次；有简历 / JD / 考点 / 转录 / 报告的一场都不会动。'),
        ])
        : null,
      actions([
        h('button', { key: 'prep', type: 'button', style: S.btn(false, busy === 'model'), onClick: prepareSpeechModel }, busy === 'model' ? '正在准备…' : '准备语音模型'),
      ]),
      session === undefined ? null : h('div', { key: 'session' }, [
        line('sid', '面试 id', data.session?.id ?? ''),
        line('sdir', '卷宗目录', data.session?.dir ?? ''),
        (data.session?.artifacts ?? []).map(item => line(
          `a-${item.name}`,
          item.kind === 'video' ? '录像' : item.kind === 'audio' ? '录音' : '文件',
          item.name,
          formatBytes(item.bytes),
        )),
      ]),
    ]),
  ])
}

/** 「凭据 = 服务默认」那一行的文案：告诉用户默认是哪个 ref，但值留空。 */
function asrPresetOrTtsDefaultLabel(kind, asrPreset, ttsPreset, fallbackEnv = '') {
  const preset = kind === 'asr' ? asrPreset : ttsPreset
  const envName = (preset?.apiKeyEnv !== undefined && preset.apiKeyEnv !== '') ? preset.apiKeyEnv : fallbackEnv
  if (envName === '') return '服务默认（免密钥）'
  return `服务默认 · ${envName}`
}

/** 将服务端真实生效值映射回设置表单字段类型（用于 ignored / invalid 锁定回填）。 */
function formValueFromEffective(key, effective = {}, avatarData = undefined) {
  if (key === 'recordVideo' || key === 'recordAudio' || key === 'guardEnabled' || key === 'autoMuxRecording' || key === 'asrRealtime') {
    return (effective[key] ?? true) !== false
  }
  if (key === 'interviewerAvatar') return (effective.interviewerAvatar ?? 'on') !== 'off'
  if (key === 'interviewerStyle') return avatarData?.selected ?? effective.interviewerStyle ?? ''
  if (key === 'ttsRate' || key === 'turnEndSilenceMs') {
    return effective[key] === undefined ? '' : String(effective[key])
  }
  if (key === 'ttsFormat') return effective.ttsFormat || 'mp3'
  if (key === 'asrProvider' || key === 'ttsProvider' || key === 'cameraBackend') {
    return effective[key] || 'auto'
  }
  if (key === 'answerMode') return effective.answerMode || 'manual'
  if (key === 'interviewLevel') return effective.interviewLevel || 'senior'
  if (key === 'interviewStyle') return effective.interviewStyle || 'standard'
  if (key === 'interviewLanguage') return effective.interviewLanguage || 'zh'
  return String(effective[key] ?? '')
}

/** 检测识别/播报表单是否存在尚未保存的草稿改动。 */
function isVoiceSectionDirty(kind, form, settings = {}, effective = {}) {
  if (form === undefined) return false
  const str = value => String(value ?? '').trim()
  if (kind === 'asr') {
    const savedProvider = settings.asrProvider ?? effective.asrProvider ?? 'auto'
    if (str(form.asrProvider || 'auto') !== str(savedProvider)) return true
    const savedRealtime = (effective.asrRealtime ?? settings.asrRealtime ?? true) !== false
    if (Boolean(form.asrRealtime) !== savedRealtime) return true
    for (const key of ['asrBaseUrl', 'asrModel', 'asrApiKeyEnv', 'asrGroupId', 'asrLanguage']) {
      if (str(form[key]) !== str(settings[key])) return true
    }
    return false
  }
  const savedProvider = settings.ttsProvider ?? effective.ttsProvider ?? 'auto'
  if (str(form.ttsProvider || 'auto') !== str(savedProvider)) return true
  const savedFormat = settings.ttsFormat || effective.ttsFormat || 'mp3'
  if (str(form.ttsFormat || 'mp3') !== str(savedFormat)) return true
  const savedRate = settings.ttsRate === undefined ? '' : String(settings.ttsRate)
  if (str(form.ttsRate) !== savedRate) return true
  for (const key of ['ttsModel', 'ttsVoice', 'ttsBaseUrl', 'ttsApiKeyEnv', 'ttsGroupId', 'ttsStyle', 'ttsReferenceAudio']) {
    if (str(form[key]) !== str(settings[key])) return true
  }
  return false
}
