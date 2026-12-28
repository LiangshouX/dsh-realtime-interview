    // ── prepare view ──────────────────────────────────────────────────────
    const PREP_LEVEL_OPTIONS = [
      { value: 'intern', label: '实习', title: '基础概念落地、项目真实参与度、学习潜力（25–30 分钟）' },
      { value: 'junior', label: '校招·初级', title: '工程基本功、模块边界、排障思路（35–40 分钟）' },
      { value: 'senior', label: '社招高级', title: '架构取舍、线上指标、复杂故障（45 分钟）' },
      { value: 'staff', label: '资深·专家', title: '跨团队技术规划、系统演进 ROI、极端边界（50–60 分钟）' },
    ]
    const PREP_STYLE_OPTIONS = [
      { value: 'coaching', label: '引导陪练', title: '肯定具体思路，卡壳时拆小问题或给思考方向' },
      { value: 'standard', label: '标准', title: '客观专业，自然承接后追问细节与取舍' },
      { value: 'stress', label: '高压深挖', title: '节奏紧凑，核对简历数据漏洞，追问替代方案与故障兜底' },
    ]
    const PREP_LANGUAGE_OPTIONS = [
      { value: 'zh', label: '中文', title: '中文提问、承接、清单与报告' },
      { value: 'en', label: 'English', title: '全程英文提问、承接、清单与报告' },
    ]

    function normalizePrepOption(raw, options, fallback) {
      const value = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
      return options.some(item => item.value === value) ? value : fallback
    }

    function normalizePrepRound(raw) {
      const num = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw
      return Number.isSafeInteger(num) && num >= 1 ? num : 1
    }

    /** 紧凑分段选择器：凹槽 + 浮起选中键。 */
    function PrepSegmented(props) {
      const { label, value, options, disabled, onChange } = props
      return h('div', {
        style: { display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%' },
      }, [
        label === undefined ? null : h(Meta, { key: 'l' }, label),
        h('div', {
          key: 'track',
          role: 'group',
          'aria-label': label,
          style: {
            display: 'inline-flex', flexWrap: 'wrap', gap: 2, padding: 3, maxWidth: '100%',
            background: C.well, borderRadius: RADIUS.md,
            border: `1px solid ${C.ruleSoft}`, boxShadow: C.inset,
          },
        }, options.map(option => {
          const active = value === option.value
          return h('button', {
            key: option.value,
            type: 'button',
            'aria-pressed': active,
            disabled: disabled === true,
            title: option.title,
            style: {
              padding: '4px 10px', borderRadius: RADIUS.sm,
              cursor: disabled === true ? 'not-allowed' : 'pointer',
              fontFamily: F.ui, fontSize: TYPE.sub.fontSize, lineHeight: 1.5,
              fontWeight: active ? 600 : 400,
              background: active ? C.surface2 : 'transparent',
              color: active ? C.bone : C.boneDim,
              borderWidth: 1, borderStyle: 'solid',
              borderColor: active ? C.rule : 'transparent',
              boxShadow: active ? C.elev1 : 'none',
              opacity: disabled === true ? 0.5 : 1,
              whiteSpace: 'nowrap',
              transition: 'background 160ms var(--iv-ease), color 160ms var(--iv-ease), box-shadow 160ms var(--iv-ease)',
            },
            onClick: () => {
              if (disabled === true || active) return
              onChange(option.value)
            },
          }, currentUiLocale() === 'en' ? t('spec.' + option.value) : option.label)
        })),
      ])
    }

    /** 开始第 N+1 面的紧凑确认浮层：默认沿用当前规格，支持一键难度升一级。 */
    function NextRoundDialog(props) {
      const { roundIndex, initialLevel, initialStyle, initialLanguage, busy, onCancel, onConfirm } = props
      const [level, setLevel] = useState(initialLevel)
      const [style, setStyle] = useState(initialStyle)
      const [language, setLanguage] = useState(initialLanguage)
      const nextRound = roundIndex + 1
      const levelOrder = PREP_LEVEL_OPTIONS.map(item => item.value)
      const levelPos = levelOrder.indexOf(level)
      const canBump = levelPos >= 0 && levelPos < levelOrder.length - 1
      const nextLevelMeta = canBump ? PREP_LEVEL_OPTIONS[levelPos + 1] : undefined

      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onKey = event => {
          if (event.key === 'Escape' && !busy) onCancel()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [busy, onCancel])

      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('round.next', { n: nextRound }),
        onClick: event => { if (!busy && event.target === event.currentTarget) onCancel() },
      }, h('div', {
        key: 'card',
        style: {
          ...S.modal,
          width: 'min(480px, 100%)',
          display: 'flex', flexDirection: 'column', gap: 16,
        },
      }, [
        h('div', {
          key: 'head',
          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
        }, [
          h('div', { key: 't', style: S.cardTitle }, t('round.next', { n: nextRound })),
          h('button', {
            key: 'bump',
            type: 'button',
            disabled: !canBump || busy,
            title: canBump ? `升至「${nextLevelMeta.label}」` : '已是最高难度',
            style: {
              ...S.btn(false, !canBump || busy),
              padding: '4px 12px',
              fontSize: TYPE.sub.fontSize,
            },
            onClick: () => {
              if (canBump && !busy) setLevel(levelOrder[levelPos + 1])
            },
          }, '难度升一级 ↑'),
        ]),
        h(Quiet, { key: 'from' }, `沿用第 ${roundIndex} 面的简历、JD 与岗位档案`),
        h('div', {
          key: 'fields',
          style: { display: 'flex', flexDirection: 'column', gap: 12 },
        }, [
          h('div', { key: 'lvl', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
            h(Meta, { key: 'l' }, '职级难度'),
            h(PrepSegmented, { key: 'c', value: level, options: PREP_LEVEL_OPTIONS, disabled: busy, onChange: setLevel }),
          ]),
          h('div', { key: 'sty', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
            h(Meta, { key: 'l' }, '面试官风格'),
            h(PrepSegmented, { key: 'c', value: style, options: PREP_STYLE_OPTIONS, disabled: busy, onChange: setStyle }),
          ]),
          h('div', { key: 'lng', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
            h(Meta, { key: 'l' }, '语种'),
            h(PrepSegmented, { key: 'c', value: language, options: PREP_LANGUAGE_OPTIONS, disabled: busy, onChange: setLanguage }),
          ]),
        ]),
        h('div', {
          key: 'act',
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 4 },
        }, [
          h('button', {
            key: 'cancel',
            type: 'button',
            disabled: busy,
            style: S.btn(false, busy),
            onClick: onCancel,
          }, '取消'),
          h('button', {
            key: 'ok',
            type: 'button',
            disabled: busy,
            style: S.btn('primary', busy),
            onClick: () => onConfirm({ level, style, language }),
          }, busy ? '创建中…' : `创建第 ${nextRound} 面`),
        ]),
      ]))
    }

    /** The preparation view: résumé, JD, and the interviewer's notes. */
    function PrepareView(props) {
      const { session, config, onChanged, notify } = props
      const [resumeText, setResumeText] = useState('')
      const [jdText, setJdText] = useState('')
      const [jdUrl, setJdUrl] = useState('')
      const [busy, setBusy] = useState(false)
      const [jdNote, setJdNote] = useState(undefined)
      // 放大窗口：`{kind, mode}`。所有编辑都在这里面做——卡片上不再有
      // 局促的输入框，也不再【放大】【修改】两个按钮。
      const [docDialog, setDocDialog] = useState(undefined)
      // 简历入库前的命名弹窗（把已经在卷内的一份补录进库时）。
      const [naming, setNaming] = useState(undefined)
      // 重新生成底稿是破坏性操作：第一次点只是"上膛"。
      const [regenArm, setRegenArm] = useState(false)
      const regenArmTimerRef = useRef(undefined)
      // 简历库默认收起：常驻版面只留计数与按钮。
      const [libraryOpen, setLibraryOpen] = useState(false)
      // 简历库删除两步确认（「点第二次删」）。
      const [deleteArmId, setDeleteArmId] = useState(undefined)
      const deleteArmTimerRef = useRef(undefined)
      // 这场面试叫什么、在哪家、什么岗位——用户可以直接改。
      const [identity, setIdentity] = useState({ title: '', company: '', position: '' })
      // 面试规格与角色模型的即时乐观覆盖（失败立即回滚）。
      const [specOptimistic, setSpecOptimistic] = useState(undefined)
      const [specBusy, setSpecBusy] = useState(false)
      // 下一面确认浮层。
      const [nextRoundOpen, setNextRoundOpen] = useState(false)
      const [nextRoundBusy, setNextRoundBusy] = useState(false)

      const clearRegenArmTimer = useCallback(() => {
        if (regenArmTimerRef.current !== undefined) {
          clearTimeout(regenArmTimerRef.current)
          regenArmTimerRef.current = undefined
        }
      }, [])

      const clearDeleteArmTimer = useCallback(() => {
        if (deleteArmTimerRef.current !== undefined) {
          clearTimeout(deleteArmTimerRef.current)
          deleteArmTimerRef.current = undefined
        }
      }, [])

      useEffect(() => () => {
        clearRegenArmTimer()
        clearDeleteArmTimer()
      }, [clearRegenArmTimer, clearDeleteArmTimer])
      const profilesPoll = usePoll(
        () => apiGet('profiles'),
        10000,
        [],
        data => (data?.profiles ?? []).map(row => `${row.id}:${row.updatedAt}:${row.checklistCount}`).join(','),
      )
      // 简历库：简历不会每场都变，存一次就能一直用。
      const resumesPoll = usePoll(
        () => apiGet('resumes'),
        15000,
        [],
        data => (data?.resumes ?? []).map(row => `${row.id}:${row.updatedAt}:${row.title}:${row.chars}`).join(','),
      )
      // 宿主助手模型与预设目录：按需加载一次，不轮询；404 或列表为空时整块隐藏。
      const agentModelsPoll = usePoll(
        () => apiGet('agent/models').catch(() => null),
        undefined,
        [],
      )

      const sessionId = session?.session?.id
      const sessionIdRef = useRef(sessionId)
      sessionIdRef.current = sessionId

      const serverLevel = normalizePrepOption(
        session?.session?.level ?? config?.interviewLevel,
        PREP_LEVEL_OPTIONS,
        'senior',
      )
      const serverStyle = normalizePrepOption(
        session?.session?.style ?? config?.interviewStyle,
        PREP_STYLE_OPTIONS,
        'standard',
      )
      const serverLanguage = normalizePrepOption(
        session?.session?.language ?? config?.interviewLanguage,
        PREP_LANGUAGE_OPTIONS,
        'zh',
      )
      const serverPrepareModel = typeof session?.session?.agentModels?.prepare === 'string'
        ? session.session.agentModels.prepare.trim()
        : ''
      const serverLiveModel = typeof session?.session?.agentModels?.live === 'string'
        ? session.session.agentModels.live.trim()
        : ''

      const activeSpecPatch = specOptimistic?.sessionId === sessionId ? specOptimistic : undefined
      const currentLevel = activeSpecPatch?.level ?? serverLevel
      const currentStyle = activeSpecPatch?.style ?? serverStyle
      const currentLanguage = activeSpecPatch?.language ?? serverLanguage
      const currentPrepareModel = activeSpecPatch?.prepareModel ?? serverPrepareModel
      const currentLiveModel = activeSpecPatch?.liveModel ?? serverLiveModel
      const roundIndex = normalizePrepRound(session?.session?.roundIndex)
      const parentSessionId = typeof session?.session?.parentSessionId === 'string'
        ? session.session.parentSessionId.trim()
        : ''
      const canStartNextRound = session?.session?.status === 'done'
        || String(session?.report ?? '').trim() !== ''

      useEffect(() => {
        setNextRoundOpen(false)
      }, [sessionId])

      useEffect(() => {
        setSpecOptimistic(prev => {
          if (prev === undefined) return undefined
          if (prev.sessionId !== sessionId) return undefined
          const next = { sessionId }
          let kept = false
          if (prev.level !== undefined && prev.level !== serverLevel) { next.level = prev.level; kept = true }
          if (prev.style !== undefined && prev.style !== serverStyle) { next.style = prev.style; kept = true }
          if (prev.language !== undefined && prev.language !== serverLanguage) { next.language = prev.language; kept = true }
          if (prev.prepareModel !== undefined && prev.prepareModel !== serverPrepareModel) { next.prepareModel = prev.prepareModel; kept = true }
          if (prev.liveModel !== undefined && prev.liveModel !== serverLiveModel) { next.liveModel = prev.liveModel; kept = true }
          return kept ? next : undefined
        })
      }, [sessionId, serverLevel, serverStyle, serverLanguage, serverPrepareModel, serverLiveModel])

      const agentCatalogInfo = useMemo(() => {
        const rawModels = Array.isArray(agentModelsPoll.data?.models) ? agentModelsPoll.data.models : []
        const rawPresets = Array.isArray(agentModelsPoll.data?.presets) ? agentModelsPoll.data.presets : []
        const byId = new Map()
        const modelItems = []
        const presetItems = []
        const nameCounts = new Map()
        for (const entry of [...rawModels, ...rawPresets]) {
          const id = typeof entry?.id === 'string' ? entry.id.trim() : ''
          if (id === '') continue
          const name = typeof entry?.name === 'string' && entry.name.trim() !== '' ? entry.name.trim() : id
          nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1)
        }
        const toItem = (entry, kind) => {
          const id = typeof entry?.id === 'string' ? entry.id.trim() : ''
          if (id === '' || byId.has(id)) return undefined
          const name = typeof entry?.name === 'string' && entry.name.trim() !== '' ? entry.name.trim() : id
          const warn = (typeof entry?.warning === 'string' && entry.warning.trim() !== '') || entry?.supportsTools === false
          const warning = warn
            ? (typeof entry?.warning === 'string' && entry.warning.trim() !== ''
              ? entry.warning.trim()
              : '该模型不支持工具调用，无法记录面试话轮与落盘底稿')
            : ''
          const baseLabel = name !== id && (nameCounts.get(name) ?? 0) > 1 ? `${name} (${id})` : name
          const item = { id, name, baseLabel, warn, warning, kind }
          byId.set(id, item)
          return item
        }
        for (const entry of rawModels) {
          const item = toItem(entry, 'model')
          if (item !== undefined) modelItems.push(item)
        }
        for (const entry of rawPresets) {
          const item = toItem(entry, 'preset')
          if (item !== undefined) presetItems.push(item)
        }
        return {
          hasAny: modelItems.length > 0 || presetItems.length > 0,
          byId,
          modelItems,
          presetItems,
          roles: agentModelsPoll.data?.roles,
        }
      }, [agentModelsPoll.data])

      // 元信息只认**显式写入**：助手用 `interview_prepare` 写，用户在这三格里写。
      // 占位值（`新建公司 2026-11-17` / `新建岗位 2026-11-17` / 老默认的
      // 「面试 2026-11-17」）等于「还没填」，所以输入框里显示为空——让用户
      // 看到例子，而不是看到一串假的日期名字。
      const identityTouched = useRef(false)
      useEffect(() => {
        identityTouched.current = false
        clearRegenArmTimer()
        setRegenArm(false)
        clearDeleteArmTimer()
        setDeleteArmId(undefined)
      }, [session?.session?.id, clearRegenArmTimer, clearDeleteArmTimer])
      useEffect(() => {
        const meta = session?.session
        if (meta === undefined) return
        // 用户正在改的时候别覆盖他的输入。
        if (identityTouched.current) return
        const title = String(meta.title ?? '')
        const company = String(meta.company ?? '')
        const position = String(meta.position ?? '')
        setIdentity({
          title: isPlaceholderTitle(title) ? '' : title,
          company: isPlaceholderCompany(company) ? '' : company,
          position: isPlaceholderPosition(position) ? '' : position,
        })
      }, [session?.session?.id, session?.session?.title, session?.session?.company, session?.session?.position])

      // **归档正文单独取一次。** 它跟着 1.5 秒的轮询传是纯浪费——
      // 简历几十 KB，而且只有准备页需要它。
      const docsPoll = usePoll(
        () => (sessionId === undefined ? Promise.resolve(undefined) : apiGet(`sessions/${sessionId}/documents`)),
        undefined,
        [sessionId],
      )

      const profiles = profilesPoll.data?.profiles ?? []
      const resumes = resumesPoll.data?.resumes ?? []

      // 存进简历库时给个**能认出来**的名字。
      // 「面试 2026-11-16」这种默认标题、或「新建公司 2026-11-17」这种占位
      // 元信息进库等于没存——库里全是这种名字，选的时候还是认不出来。
      const libraryTitle = (() => {
        const rawCompany = (session?.session?.company ?? '').trim()
        const rawPosition = (session?.session?.position ?? '').trim()
        const company = isPlaceholderCompany(rawCompany) ? '' : rawCompany
        const position = isPlaceholderPosition(rawPosition) ? '' : rawPosition
        if (company !== '' && position !== '') return `${company} · ${position}`
        if (position !== '') return position
        if (company !== '') return company
        const title = (session?.session?.title ?? '').trim()
        return isPlaceholderTitle(title) ? '' : title
      })()

      // 存进库时给个**能认出来**的名字；连公司/岗位都还没有时用日期兜底，
      // 至少比空着强（名字输入框里用户随时能改）。
      const resumeNameSuggestion = (() => {
        if (libraryTitle !== '') return libraryTitle
        const now = new Date()
        return `简历 ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      })()

      // 助手把 JD 写回来之后，正文得跟着更新。
      //
      // **不轮询正文，只看字数。** 简历动辄几十 KB，每 6 秒拉一次
      // 是白拉；而「字数变了」就足以说明正文变了——所以拿字数当指纹，
      // 变了才去取一次。
      const docFingerprint = `${session?.documents?.resumeChars ?? 0}:${session?.documents?.jdChars ?? 0}`
      const lastDocFingerprint = useRef(docFingerprint)
      useEffect(() => {
        // 第一次不刷：文档本来就是刚取来的。
        if (lastDocFingerprint.current === docFingerprint) return
        lastDocFingerprint.current = docFingerprint
        void docsPoll.refresh()
      }, [docFingerprint])

      // 拿到正文就填进编辑器（放大窗口开着的时候，不覆盖正在改的草稿）。
      const docDialogKindRef = useRef(docDialog?.kind)
      docDialogKindRef.current = docDialog?.kind
      useEffect(() => {
        const documents = docsPoll.data
        if (documents === undefined) return
        if (docDialogKindRef.current !== 'resume') setResumeText(documents.resume ?? '')
        if (docDialogKindRef.current !== 'jd') setJdText(documents.jd ?? '')
        setJdUrl(previous => previous === '' ? (documents.jdMeta?.url ?? '') : previous)
      }, [docsPoll.data])

      const applyProfile = useCallback(async profileId => {
        setBusy(true)
        try {
          const result = await apiPost(`profiles/${profileId}/apply`, { sessionId })
          notify(`已继承档案「${result.title}」的 ${result.items} 个考点`, undefined, 'ok')
          onChanged()
        } catch (failure) {
          notify('继承失败', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [sessionId, onChanged, notify])

      const syncProfile = useCallback(async profileId => {
        setBusy(true)
        try {
          const result = await apiPost(`profiles/${profileId}/sync`, { sessionId })
          notify(`已回写档案（${result.items} 个考点）`, undefined, 'ok')
          onChanged()
        } catch (failure) {
          notify('回写失败', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [sessionId, onChanged, notify])

      /**
       * 放大窗口里的「保存」。
       *
       * JD：一份职位一份 JD，保存就是保存，没有第二个容器。
       *
       * 简历：先问存到哪——
       *   · **覆盖原简历**：写进这一场；如果这份本来来自简历库，库里那一份
       *     也一起更新（否则下次选它还是旧版，用户会以为保存没生效）；
       *   · **存为新简历**：先在库里建一份，再把它用到这一场（快照一起写）。
       *
       * 返回 true = 已保存；false = 没存上（窗口留在编辑态，草稿不丢）。
       */
      const saveDocument = useCallback(async (nextText, choice, resumeName) => {
        if (sessionId === undefined) return false
        setBusy(true)
        try {
          if (docDialog?.kind !== 'resume') {
            await apiPost(`sessions/${sessionId}/jd`, { text: nextText, url: jdUrl })
            setJdText(nextText)
            notify('已保存', undefined, 'ok')
          } else if (choice === 'new') {
            const created = await apiPost('resumes', { text: nextText, title: resumeName })
            const resumeId = created?.resume?.id
            await apiPost(`sessions/${sessionId}/resume`, { text: nextText })
            if (typeof resumeId === 'string' && resumeId !== '') {
              // 关联 + 快照：这一场以后也认得出它来自库里哪一份。
              await apiPost(`resumes/${resumeId}`, { sessionId })
            }
            setResumeText(nextText)
            void resumesPoll.refresh()
            notify('已存进简历库', resumeName, 'ok')
          } else {
            const linked = session?.session?.resumeId
            if (typeof linked === 'string' && linked !== '') {
              // **先更新库，再更新这一场**：库写失败时这一场还没动，重试是安全的。
              await apiPost('resumes', { id: linked, text: nextText })
              void resumesPoll.refresh()
            }
            await apiPost(`sessions/${sessionId}/resume`, { text: nextText })
            setResumeText(nextText)
            notify('已保存', undefined, 'ok')
          }
          onChanged()
          void docsPoll.refresh()
          return true
        } catch (failure) {
          notify(
            docDialog?.kind === 'resume' ? '简历没存上' : 'JD 没存上',
            failure instanceof Error ? failure.message : String(failure),
            'error',
          )
          return false
        } finally {
          setBusy(false)
        }
      }, [sessionId, docDialog, jdUrl, session?.session?.resumeId, onChanged, notify, docsPoll, resumesPoll])

      const fetchJd = useCallback(async () => {
        if (jdUrl.trim() === '') return
        setBusy(true)
        setJdNote(undefined)
        try {
          const result = await apiPost('jd/fetch', { url: jdUrl.trim() })
          if (result.ok === true) {
            setJdText(result.text)
            await apiPost(`sessions/${sessionId}/jd`, {
              text: result.text,
              url: result.url,
              meta: { title: result.title, sections: result.sections, warnings: [] },
            })
            setJdNote({ ok: true, text: `抓到了：${result.text.length} 字${result.title !== '' ? `（${result.title}）` : ''}` })
            onChanged()
            void docsPoll.refresh()
          } else {
            // 抓不到不是死路：**给一条能走的路**。
            // 所以这里除了说清楚卡在哪，还把「让助手去抓」摆出来。
            setJdNote({ ok: false, text: `${result.error}。${result.hint}`, canAsk: true })
          }
        } catch (failure) {
          setJdNote({
            ok: false,
            text: `${failure instanceof Error ? failure.message : String(failure)}`,
            canAsk: true,
          })
        } finally {
          setBusy(false)
        }
      }, [jdUrl, sessionId, onChanged, docsPoll])

      /**
       * 读一份文件，**只把文字拿回来，不落盘**。
       *
       * 上传也是「编辑」的一种：文字先进放大窗口，用户看过、改过、
       * 点【保存】才写进这一场。以前上传即归档，等于替用户做了决定。
       *
       * @returns {Promise<string|undefined>} 读不出来就 undefined（并已提示原因）
       */
      const extractResumeFile = useCallback(async file => {
        setBusy(true)
        try {
          const dataBase64 = await readFileAsBase64(file)
          const result = await apiPost('resume/extract', { filename: file.name, mimeType: file.type, dataBase64 })
          if (result.ok === true) {
            notify(
              `简历读到了 ${result.chars} 字`,
              result.warnings.length > 0 ? result.warnings.join(' ') : undefined,
              result.warnings.length > 0 ? 'warn' : 'ok',
            )
            return result.text
          }
          notify('这份文件读不出文字', result.warnings.join(' '), 'error')
          return undefined
        } catch (failure) {
          notify('上传失败', failure instanceof Error ? failure.message : String(failure), 'error')
          return undefined
        } finally {
          setBusy(false)
        }
      }, [notify])

      const extractJdFile = useCallback(async file => {
        // **JD 只收纯文本。** 简历可以是 docx/pdf（有解析器），JD 没有这个必要：
        // 一份 JD 就是一段可粘贴的文字，支持二进制格式只会带来乱码与状态分裂。
        const lower = String(file.name ?? '').toLowerCase()
        if (!/\.(txt|md|markdown|text)$/.test(lower)) {
          notify('JD 只收纯文本', '请传 .txt 或 .md；其它格式先另存为纯文本，或把正文粘进来。', 'error')
          return undefined
        }
        setBusy(true)
        try {
          const dataBase64 = await readFileAsBase64(file)
          const result = await apiPost('resume/extract', {
            filename: file.name,
            mimeType: file.type,
            dataBase64,
            // 服务端也把一道关：扩展名能改，文件头骗不了人。
            plainOnly: true,
          })
          if (result.ok === true) {
            notify(`JD 读到了 ${result.chars} 字`, undefined, 'ok')
            return result.text
          }
          notify('这份文件读不出文字', result.warnings.join(' '), 'error')
          return undefined
        } catch (failure) {
          notify('上传失败', failure instanceof Error ? failure.message : String(failure), 'error')
          return undefined
        } finally {
          setBusy(false)
        }
      }, [notify])

      /** 空卡片上的「上传文件」：读出来，直接进放大窗口的编辑态。 */
      const uploadResume = useCallback(async event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file === undefined) return
        const text = await extractResumeFile(file)
        if (text !== undefined) setDocDialog({ kind: 'resume', mode: 'edit', initialText: text })
      }, [extractResumeFile])

      const uploadJd = useCallback(async event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file === undefined) return
        const text = await extractJdFile(file)
        if (text !== undefined) setDocDialog({ kind: 'jd', mode: 'edit', initialText: text })
      }, [extractJdFile])

      // ── 简历库 ──────────────────────────────────────────────────────
      //
      // **简历不是每场面试都变的。** 让用户每一场都重新上传同一份简历，
      // 是把「一次录入」变成「N 次录入」。所以简历单独存在工作区里，
      // 每场面试只引用它。
      const applyResume = useCallback(async resumeId => {
        setBusy(true)
        setLibraryOpen(false)
        try {
          const result = await apiPost(`resumes/${resumeId}`, { sessionId })
          const title = result?.resume?.title ?? resumeId
          setResumeText(result?.resume?.text ?? '')
          notify(
            `换上了「${title}」`,
            undefined,
            'ok',
          )
          onChanged()
          void docsPoll.refresh()
        } catch (failure) {
          notify('换不了简历', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [sessionId, onChanged, notify, docsPoll])

      /** 命名之后真正入库：建一份 → 用到这一场（快照一起写）。 */
      const saveNaming = useCallback(async title => {
        const pending = naming
        if (pending === undefined) return
        setBusy(true)
        try {
          const created = await apiPost('resumes', { text: pending.text, title })
          const resumeId = created?.resume?.id
          if (typeof resumeId === 'string' && resumeId !== '') {
            await apiPost(`resumes/${resumeId}`, { sessionId })
          }
          setNaming(undefined)
          notify('存进简历库了', title, 'ok')
          void resumesPoll.refresh()
          onChanged()
          void docsPoll.refresh()
        } catch (failure) {
          notify('没存进去', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [naming, sessionId, notify, resumesPoll, onChanged, docsPoll])

      /** 从库里删掉一份简历。卷内已经用掉的快照不受影响。 */
      const deleteResume = useCallback(async resumeId => {
        setBusy(true)
        try {
          await apiPost(`resumes/${resumeId}/delete`, {})
          notify('删了', '已经用过的面试里存的快照还在。', 'ok')
          void resumesPoll.refresh()
        } catch (failure) {
          notify('没删掉', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [notify, resumesPoll])

      // ── 这场面试叫什么 ────────────────────────────────────────────────
      //
      // 三格都原样提交，服务端负责归一化：
      //   - 留空 = 没填 → 写回带日期的占位值（新建公司 / 新建岗位）；
      //   - 标题留空 → 用「公司 · 岗位」拼；
      //   - 用户改过标题 → 保留，不再跟着公司/岗位动。
      const agentRoles = session?.session?.agents ?? {}
      /**
       * 助手会话芯片：**这场面试的两个对话分别在哪**（AGENTS §6.14）。
       *
       * 一枚芯片只放「角色 · 尾号」，完整信息（全 id、建于何时、最近派活、
       * 重建过几次）在 `title` 里——常驻版面不写说明书（§10.0.1）。
       */
      const agentChipOf = (key, label, info) => {
        if ((info?.sessionId ?? '') === '') return null
        return h(Meta, {
          key,
          title: [
            `${label}：${info.sessionId}`,
            info.createdAt > 0 ? `建于 ${new Date(info.createdAt).toLocaleString()}` : '',
            info.lastDispatchAt > 0
              ? `最近派活：${new Date(info.lastDispatchAt).toLocaleTimeString()}`
              : '还没有派过活',
            info.rebuilds > 0 ? `中途换过 ${info.rebuilds} 次会话` : '',
            key === 'agent-prepare' ? '抓 JD / 出底稿都在这个对话里' : '开场 / 追问 / 续接 / 写报告都在这个对话里',
          ].filter(part => part !== '').join('\n'),
        }, `${label} · ${info.sessionId.slice(-6).toUpperCase()}`)
      }
      const agentChips = [
        agentChipOf('agent-prepare', '准备', agentRoles.prepare),
        agentChipOf('agent-live', '面试', agentRoles.live),
      ]

      const currentSavedIdentity = useMemo(() => {
        const meta = session?.session
        if (meta === undefined) return { title: '', company: '', position: '' }
        const title = String(meta.title ?? '')
        const company = String(meta.company ?? '')
        const position = String(meta.position ?? '')
        return {
          title: isPlaceholderTitle(title) ? '' : title,
          company: isPlaceholderCompany(company) ? '' : company,
          position: isPlaceholderPosition(position) ? '' : position,
        }
      }, [session?.session?.title, session?.session?.company, session?.session?.position])

      /** 用户在公司/岗位/标题改了字未点「保存」就直接出底稿或去面试时，自动先落盘。 */
      const flushIdentityIfDirty = useCallback(async () => {
        if (!identityTouched.current || sessionId === undefined) return true
        const dirty = identity.title.trim() !== currentSavedIdentity.title.trim()
          || identity.company.trim() !== currentSavedIdentity.company.trim()
          || identity.position.trim() !== currentSavedIdentity.position.trim()
        if (!dirty) {
          identityTouched.current = false
          return true
        }
        try {
          await apiPost(`sessions/${sessionId}`, {
            title: identity.title.trim(),
            company: identity.company.trim(),
            position: identity.position.trim(),
          })
          identityTouched.current = false
          onChanged()
          return true
        } catch (failure) {
          notify('元信息没存上', failure instanceof Error ? failure.message : String(failure), 'error')
          return false
        }
      }, [sessionId, identity, currentSavedIdentity, onChanged, notify])

      const saveIdentity = useCallback(async () => {
        setBusy(true)
        try {
          await apiPost(`sessions/${sessionId}`, {
            title: identity.title.trim(),
            company: identity.company.trim(),
            position: identity.position.trim(),
          })
          identityTouched.current = false
          notify('记下了', undefined, 'ok')
          onChanged()
        } catch (failure) {
          notify('没改成', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [sessionId, identity, onChanged, notify])

      /** 立即保存单项面试规格（level / style / language），失败回滚并说明原因。 */
      const updateSpecField = useCallback(async (field, nextValue) => {
        const targetId = sessionId
        if (targetId === undefined) return
        const prevMap = {
          level: currentLevel,
          style: currentStyle,
          language: currentLanguage,
        }
        const serverMap = {
          level: serverLevel,
          style: serverStyle,
          language: serverLanguage,
        }
        const previousValue = prevMap[field]
        if (previousValue === nextValue) return
        setSpecOptimistic(prev => ({
          ...(prev?.sessionId === targetId ? prev : { sessionId: targetId }),
          [field]: nextValue,
        }))
        setSpecBusy(true)
        try {
          await apiPost(`sessions/${targetId}`, { [field]: nextValue })
          onChanged()
        } catch (failure) {
          setSpecOptimistic(prev => {
            if (prev?.sessionId !== targetId) return prev
            const next = { ...prev }
            if (previousValue === serverMap[field]) delete next[field]
            else next[field] = previousValue
            const hasRemaining = ['level', 'style', 'language', 'prepareModel', 'liveModel']
              .some(key => next[key] !== undefined)
            return hasRemaining ? next : undefined
          })
          notify('规格没存上', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          if (sessionIdRef.current === targetId) setSpecBusy(false)
        }
      }, [sessionId, currentLevel, currentStyle, currentLanguage, serverLevel, serverStyle, serverLanguage, onChanged, notify])

      /** 立即保存阶段助手模型（agentModels: { prepare, live }），失败回滚并说明原因。 */
      const updateRoleModel = useCallback(async (role, rawValue) => {
        const targetId = sessionId
        if (targetId === undefined) return
        const nextValue = String(rawValue ?? '').trim()
        const field = role === 'prepare' ? 'prepareModel' : 'liveModel'
        const previousPrepare = currentPrepareModel
        const previousLive = currentLiveModel
        const previousValue = role === 'prepare' ? previousPrepare : previousLive
        const serverValue = role === 'prepare' ? serverPrepareModel : serverLiveModel
        if (previousValue === nextValue) return
        const nextAgentModels = role === 'prepare'
          ? { prepare: nextValue, live: previousLive }
          : { prepare: previousPrepare, live: nextValue }
        setSpecOptimistic(prev => ({
          ...(prev?.sessionId === targetId ? prev : { sessionId: targetId }),
          [field]: nextValue,
        }))
        setSpecBusy(true)
        try {
          await apiPost(`sessions/${targetId}`, { agentModels: nextAgentModels })
          onChanged()
        } catch (failure) {
          setSpecOptimistic(prev => {
            if (prev?.sessionId !== targetId) return prev
            const next = { ...prev }
            if (previousValue === serverValue) delete next[field]
            else next[field] = previousValue
            const hasRemaining = ['level', 'style', 'language', 'prepareModel', 'liveModel']
              .some(key => next[key] !== undefined)
            return hasRemaining ? next : undefined
          })
          notify('模型没存上', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          if (sessionIdRef.current === targetId) setSpecBusy(false)
        }
      }, [sessionId, currentPrepareModel, currentLiveModel, serverPrepareModel, serverLiveModel, onChanged, notify])

      /** 切换到指定场次：优先走面板回调，未注入时复用左侧场次栏选中入口。 */
      const selectSessionById = useCallback(async targetId => {
        const id = String(targetId ?? '').trim()
        if (id === '') return
        if (typeof props.onSelectSession === 'function') {
          props.onSelectSession(id)
          return
        }
        onChanged()
        if (typeof document === 'undefined') return
        let rows = []
        try {
          const result = await apiGet('sessions')
          rows = Array.isArray(result?.sessions) ? result.sessions : []
        } catch (failure) {
          notify('切换场次失败', failure instanceof Error ? failure.message : String(failure), 'error')
          return
        }
        const targetRow = rows.find(row => row.id === id)
        if (targetRow === undefined) {
          notify('找不到上一面', '对应场次可能已被删除。', 'warn')
          return
        }
        for (let attempt = 0; attempt < 12; attempt += 1) {
          const rail = document.querySelector('[data-iv-sessions]')
          if (rail !== null) {
            const direct = rail.querySelector(`[data-session-id="${id}"]`)
            if (direct !== null && typeof direct.click === 'function') {
              direct.click()
              return
            }
            if (targetRow.archived === true) {
              const showArchBtn = rail.querySelector('button[aria-label^="显示已归档的"]')
              if (showArchBtn !== null) {
                showArchBtn.click()
                await new Promise(resolve => setTimeout(resolve, 40))
              }
            }
            const showingArchived = rail.querySelector('button[aria-label="收起已归档的场次"]') !== null
            const visible = showingArchived ? rows : rows.filter(row => row.archived !== true)
            const wideBtns = rail.querySelectorAll('.iv-row > button:first-child')
            if (wideBtns.length > 0) {
              const groups = groupSessions(visible)
              const rawComp = typeof targetRow.company === 'string' ? targetRow.company.trim() : ''
              const compLabel = isPlaceholderCompany(rawComp) || rawComp === '' ? '未整理' : rawComp
              const expandBtn = Array.from(rail.querySelectorAll('button[aria-expanded="false"]'))
                .find(btn => btn.getAttribute('title') === `展开「${compLabel}」`)
              if (expandBtn !== undefined) {
                expandBtn.click()
                await new Promise(resolve => setTimeout(resolve, 40))
              }
              const collapsedLabels = new Set(
                Array.from(rail.querySelectorAll('button[aria-expanded="false"]'))
                  .map(btn => {
                    const matched = /^展开「(.*)」$/.exec(btn.getAttribute('title') ?? '')
                    return matched !== null ? matched[1] : ''
                  })
                  .filter(Boolean),
              )
              const renderedRows = groups
                .filter(group => !collapsedLabels.has(group.label))
                .flatMap(group => group.items)
              const currentBtns = rail.querySelectorAll('.iv-row > button:first-child')
              const idx = renderedRows.findIndex(row => row.id === id)
              if (idx >= 0 && currentBtns.length === renderedRows.length && currentBtns[idx] !== undefined) {
                currentBtns[idx].click()
                return
              }
            } else {
              const listEl = rail.children[1]
              const cardBtns = listEl !== undefined && listEl !== null
                ? listEl.querySelectorAll(':scope > div > button:first-child')
                : []
              const idx = visible.findIndex(row => row.id === id)
              if (idx >= 0 && cardBtns.length === visible.length && cardBtns[idx] !== undefined) {
                cardBtns[idx].click()
                return
              }
            }
          }
          await new Promise(resolve => setTimeout(resolve, 45))
        }
      }, [props.onSelectSession, onChanged, notify])

      /** 新建下一面（继承当前简历 / JD / 公司 / 岗位 / 档案）并自动切过去。 */
      const createNextRound = useCallback(async nextSpecs => {
        if (sessionId === undefined) return
        setNextRoundBusy(true)
        try {
          const identitySaved = await flushIdentityIfDirty()
          if (!identitySaved) return
          const result = await apiPost('sessions', {
            parentSessionId: sessionId,
            level: nextSpecs.level,
            style: nextSpecs.style,
            language: nextSpecs.language,
          })
          const created = result?.session
          setNextRoundOpen(false)
          onChanged()
          if (typeof created?.id === 'string' && created.id !== '') {
            notify(`第 ${normalizePrepRound(created.roundIndex ?? roundIndex + 1)} 面已建好`, undefined, 'ok')
            await selectSessionById(created.id)
          }
        } catch (failure) {
          notify('建不了下一面', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setNextRoundBusy(false)
        }
      }, [sessionId, roundIndex, flushIdentityIfDirty, onChanged, notify, selectSessionById])

      // ── 让助手去抓 JD ────────────────────────────────────────────────
      //
      // **直连抓网页看着简单，实际最常挂在三件事上：** 登录墙、验证码、
      // 前端渲染的正文。宿主里的助手有浏览器，能把页面真的打开、看完、
      // 把正文抄下来——所以抓不到的时候，正确的做法不是让用户复制粘贴，
      // 而是**请助手去拿**。
      const askAgent = useCallback(async () => {
        // 重试时输入框可能是空的（刷新/换页回来），用会话里记着的来源链接兜底。
        const target = (jdUrl.trim() || String(session?.documents?.jdUrl ?? '')).trim()
        if (target === '') {
          notify('没链接', '先把岗位链接填上，再交给助手。', 'error')
          return
        }
        setBusy(true)
        try {
          const identitySaved = await flushIdentityIfDirty()
          if (!identitySaved) return
          const result = await apiPost('jd/request-agent', { sessionId, url: target })
          setJdUrl(previous => (previous.trim() === '' ? target : previous))
          // 成功不写常驻提示：下面那条 AgentTaskRow 才是「还在等」的真状态。
          setJdNote(undefined)
          notify(
            '交给助手了',
            `${result?.message ?? '已经交给助手了。'}抓到正文会自动回到这一场；等太久或失败会在卡片上给出下一步。`,
            'ok',
          )
          onChanged()
        } catch (failure) {
          const message = failure instanceof Error ? failure.message : String(failure)
          setJdNote({ ok: false, text: `${message}。可以改用下面的手动兜底：把正文粘进 JD 框里。` })
        } finally {
          setBusy(false)
        }
      }, [jdUrl, session?.documents?.jdUrl, sessionId, flushIdentityIfDirty, notify, onChanged])

      // ── 让助手出底稿 ──────────────────────────────────────────────
      //
      // 填完简历和 JD 之后，如果没有这一步，用户就卡在"底稿怎么办"上。
      // 派活同样落在面试工作区，产出由 interview_save_checklist 写回。
      const askChecklist = useCallback(async () => {
        setBusy(true)
        try {
          const identitySaved = await flushIdentityIfDirty()
          if (!identitySaved) return
          const result = await apiPost('agent/checklist', { sessionId })
          notify(
            '已让助手出底稿',
            `${result?.message ?? ''}产出后会自动出现在这张卡里；失败或等太久会有下一步。`,
            'ok',
          )
          onChanged()
        } catch (failure) {
          notify('派不出去', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }, [sessionId, flushIdentityIfDirty, notify, onChanged])

      const goLive = useCallback(async () => {
        if (!identityTouched.current) {
          props.onGoLive?.()
          return
        }
        setBusy(true)
        let saved = false
        try {
          saved = await flushIdentityIfDirty()
        } finally {
          setBusy(false)
        }
        if (saved) props.onGoLive?.()
      }, [flushIdentityIfDirty, props.onGoLive])

      /** 清掉一条「等助手」的提示（助手那边照常跑，只是不再占版面）。 */
      const dismissTask = useCallback(async kind => {
        try {
          await apiPost('agent/task', { sessionId, kind, action: 'dismiss' })
          onChanged()
        } catch (failure) {
          notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [sessionId, onChanged, notify])

      // 等助手返回的三个任务：**状态由 Host 判定，界面只渲染**。
      // waiting 时按钮禁用（避免重复派活），failed 时给原因 + 重试 + 忽略。
      const agentTasks = session?.agentTasks ?? {}
      const checklistTask = agentTasks.checklist
      const checklistWaiting = checklistTask?.status === 'waiting'
      const jdTask = agentTasks.jd
      const jdWaiting = jdTask?.status === 'waiting'

      const checklist = session?.checklist?.items ?? []
      const probed = checklist.filter(item => item.probed === true).length
      const resumeArchived = (session?.documents?.resumeChars ?? 0) > 0
      const jdArchived = (session?.documents?.jdChars ?? 0) > 0

      // 现在走到第几步：材料没归档 → 0；底稿没出来 → 1；在面试 → 2；有报告 → 3。
      const flowStep = !resumeArchived || !jdArchived
        ? 0
        : checklist.length === 0
          ? 1
          : (session?.report ?? '') !== '' ? 3 : 2

      /** 一块卷内材料：没归档时是空态；归档后是一张**可以点开的纸**。 */
      const material = options => h('div', { key: options.key }, [
        options.archived
          ? h(PaperPreview, { key: 'paper', text: options.archivedText, onOpen: options.onOpen })
          : h(Empty, {
            key: 'empty',
            title: options.emptyTitle,
            action: h('div', { style: S.row }, [
              options.upload === undefined ? null : options.upload,
              h('button', { key: 'paste', style: S.btn(false, busy), onClick: options.onOpen }, '粘正文'),
            ]),
          }),
      ])

      const uploadResumeLabel = h('label', { key: 'up', style: { ...S.btn(false, busy), display: 'inline-block' } }, [
        '上传文件',
        h('input', {
          key: 'i', type: 'file', accept: '.txt,.md,.json,.docx,.pdf,text/plain,text/markdown',
          style: { display: 'none' }, onChange: uploadResume,
        }),
      ])
      const uploadJdLabel = h('label', { key: 'up', style: { ...S.btn(false, busy), display: 'inline-block' } }, [
        '上传 JD',
        h('input', {
          // **JD 只收纯文本**：文档格式的解析是留给简历的，JD 没有这个必要。
          key: 'i', type: 'file', accept: '.txt,.md,.markdown,text/plain,text/markdown',
          style: { display: 'none' }, onChange: uploadJd,
        }),
      ])

      // **简历库：存一次，之后每场直接选。**
      // 常驻版面只有一个计数 + 一个按钮；列表点开才出现，点别处收起。
      useEffect(() => {
        if (!libraryOpen) {
          clearDeleteArmTimer()
          setDeleteArmId(undefined)
          return undefined
        }
        const close = event => {
          const target = event.target
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && target.closest('[data-iv-library]') !== null) return
          setLibraryOpen(false)
        }
        const onKey = event => { if (event.key === 'Escape') setLibraryOpen(false) }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('click', close, true)
          document.addEventListener('keydown', onKey)
        }
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('click', close, true)
            document.removeEventListener('keydown', onKey)
          }
        }
      }, [libraryOpen, clearDeleteArmTimer])

      const libraryToggle = h('button', {
        key: 'lib',
        type: 'button',
        style: { ...S.btn(false, resumes.length === 0), padding: '4px 10px' },
        disabled: resumes.length === 0,
        title: resumes.length === 0
          ? '还没有存过简历：上传或编辑简历时会问你要不要存进库'
          : '从简历库选一份',
        onClick: () => setLibraryOpen(value => !value),
      }, `简历库 ${resumes.length}${libraryOpen && resumes.length > 0 ? ' ▴' : ' ▾'}`)

      // **一行就是「用这份」。** 上一版每行挂一个「用这份」文字按钮，
      // 在窄列里会竖着折行；而且行里只有标题和字数，认不出是哪一版。
      // 现在：整行可点（标题 + 字数 · 日期），删除单独放右边，文字不折行。
      const libraryPanel = libraryOpen && resumes.length > 0
        ? h('div', {
          key: 'panel',
          role: 'menu',
          style: {
            position: 'absolute', right: 0, top: 'calc(100% + 8px)', zIndex: 45,
            width: 'min(360px, calc(100vw - 44px))',
            maxHeight: 360, overflowY: 'auto',
            ...S.surface('stage'), padding: 6, boxShadow: C.elev4,
            animation: 'ivRise 160ms var(--iv-ease) backwards',
          },
        }, [
          ...resumes.map(item => h('div', {
            key: item.id,
            className: 'iv-row',
            style: {
              display: 'flex', alignItems: 'center', gap: 4,
              borderBottom: `1px solid ${C.ruleSoft}`,
            },
          }, [
            h('button', {
              key: 'use',
              type: 'button',
              title: `用「${item.title}」`,
              style: {
                display: 'block', flex: '1 1 auto', minWidth: 0,
                padding: '8px 8px', border: 'none', background: 'transparent',
                textAlign: 'left', cursor: 'pointer', fontFamily: F.ui,
                borderRadius: RADIUS.sm,
              },
              onClick: () => { void applyResume(item.id) },
            }, [
              h('div', {
                key: 't',
                style: {
                  ...TYPE.sub, color: C.bone,
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                },
              }, item.title),
              h('div', {
                key: 'm',
                style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, minWidth: 0 },
              }, [
                h(Meta, { key: 'c' }, `${item.chars} 字`),
                typeof item.updatedAt === 'number' && item.updatedAt > 0
                  ? h(Meta, { key: 'd' }, shortDate(item.updatedAt))
                  : null,
                session?.session?.resumeId === item.id
                  ? h(Meta, { key: 'now', tone: 'jade' }, '本场')
                  : null,
              ]),
            ]),
            h(IconBtn, {
              key: 'del',
              wide: deleteArmId === item.id,
              label: deleteArmId === item.id ? '点第二次删' : '从简历库删掉',
              title: deleteArmId === item.id
                ? '再点一次确认从简历库删掉（已用过的面试快照不受影响）'
                : '从简历库删掉（点第二次删；已经用过的面试里存的快照不受影响）',
              tone: 'tally',
              style: {
                flex: '0 0 auto',
                ...(deleteArmId === item.id
                  ? { background: TONES.tally.wash, borderColor: TONES.tally.edge, padding: '4px 8px' }
                  : {}),
              },
              onClick: () => {
                if (deleteArmId !== item.id) {
                  clearDeleteArmTimer()
                  setDeleteArmId(item.id)
                  deleteArmTimerRef.current = setTimeout(() => {
                    deleteArmTimerRef.current = undefined
                    setDeleteArmId(current => (current === item.id ? undefined : current))
                  }, 4000)
                  return
                }
                clearDeleteArmTimer()
                setDeleteArmId(undefined)
                void deleteResume(item.id)
              },
            }, deleteArmId === item.id ? '点第二次删' : '×'),
          ])),
          // 这场已经有一份简历、但还没进库时的补录入口。
          // 放在库的弹层里，而不是常驻卡片上——常驻按钮会把这一版又变成一排按钮。
          resumeArchived
            ? h('button', {
              key: 'store',
              type: 'button',
              title: '把这一场里的简历存进简历库',
              style: {
                display: 'block', width: '100%', marginTop: 2,
                padding: '8px 10px', border: 'none', borderRadius: RADIUS.sm,
                background: 'transparent', color: C.accent, cursor: 'pointer',
                fontFamily: F.ui, fontSize: TYPE.sub.fontSize, textAlign: 'left',
              },
              onClick: () => {
                setLibraryOpen(false)
                setNaming({ text: resumeText, defaultTitle: resumeNameSuggestion })
              },
            }, '把这场简历存进库')
            : null,
        ])
        : null

      const libraryControl = h('div', {
        key: 'lib',
        'data-iv-library': '1',
        style: { position: 'relative', flex: '0 0 auto' },
      }, [libraryToggle, libraryPanel])

      const resumeSlot = material({
        key: 'resume',
        archived: resumeArchived,
        archivedText: resumeText,
        emptyTitle: '还没有简历',
        onOpen: () => setDocDialog({ kind: 'resume', mode: resumeArchived ? 'preview' : 'edit' }),
        upload: resumeArchived ? undefined : uploadResumeLabel,
      })

      const jdSlot = material({
        key: 'jd',
        archived: jdArchived,
        archivedText: jdText,
        emptyTitle: '还没有 JD',
        onOpen: () => setDocDialog({ kind: 'jd', mode: jdArchived ? 'preview' : 'edit' }),
        upload: jdArchived ? undefined : uploadJdLabel,
      })

      const docDialogNode = docDialog === undefined
        ? null
        : h(MaterialDialog, {
          key: 'doc',
          kind: docDialog.kind,
          title: docDialog.kind === 'resume' ? '简历' : 'JD 正文',
          text: docDialog.kind === 'resume' ? resumeText : jdText,
          initialMode: docDialog.mode,
          initialText: docDialog.initialText,
          linked: (session?.session?.resumeId ?? '') !== '',
          suggestedTitle: resumeNameSuggestion,
          onSave: saveDocument,
          onUpload: docDialog.kind === 'resume' ? extractResumeFile : extractJdFile,
          onClose: () => setDocDialog(undefined),
        })

      const namingNode = naming === undefined
        ? null
        : h(NameResumeDialog, {
          key: 'naming',
          defaultTitle: naming.defaultTitle,
          onClose: () => setNaming(undefined),
          onSave: saveNaming,
        })

      const nextRoundDialogNode = !nextRoundOpen
        ? null
        : h(NextRoundDialog, {
          key: 'next-round',
          roundIndex,
          initialLevel: currentLevel,
          initialStyle: currentStyle,
          initialLanguage: currentLanguage,
          busy: nextRoundBusy,
          onCancel: () => setNextRoundOpen(false),
          onConfirm: specs => { void createNextRound(specs) },
        })

      const renderRoleModelSelect = (role, label, currentVal) => {
        const defaultModelId = role === 'prepare'
          ? String(config?.prepareModel ?? '').trim()
          : String(config?.liveModel ?? '').trim()
        const activeItem = currentVal !== ''
          ? agentCatalogInfo.byId.get(currentVal)
          : (defaultModelId !== '' ? agentCatalogInfo.byId.get(defaultModelId) : undefined)
        const roleFallbackSpec = currentVal === '' && agentCatalogInfo.roles?.[role]?.source !== 'session'
          ? agentCatalogInfo.roles?.[role]
          : undefined
        const activeWarning = activeItem?.warn === true
          ? activeItem.warning
          : (typeof roleFallbackSpec?.warning === 'string' ? roleFallbackSpec.warning.trim() : '')
        const formatOptionLabel = item => (item.warn ? `${item.baseLabel} · 不支持工具调用` : item.baseLabel)
        const bothGroups = agentCatalogInfo.modelItems.length > 0 && agentCatalogInfo.presetItems.length > 0
        const optionNodes = [
          h('option', { key: '__default', value: '' }, '沿用默认'),
        ]
        if (bothGroups) {
          optionNodes.push(
            h('optgroup', { key: 'grp-models', label: '模型' },
              agentCatalogInfo.modelItems.map(item => h('option', {
                key: item.id,
                value: item.id,
              }, formatOptionLabel(item)))),
            h('optgroup', { key: 'grp-presets', label: '预设' },
              agentCatalogInfo.presetItems.map(item => h('option', {
                key: item.id,
                value: item.id,
              }, formatOptionLabel(item)))),
          )
        } else {
          for (const item of [...agentCatalogInfo.modelItems, ...agentCatalogInfo.presetItems]) {
            optionNodes.push(h('option', {
              key: item.id,
              value: item.id,
            }, formatOptionLabel(item)))
          }
        }
        if (currentVal !== '' && !agentCatalogInfo.byId.has(currentVal)) {
          optionNodes.push(h('option', { key: '__current', value: currentVal }, currentVal))
        }
        return h('div', { key: role, style: { minWidth: 0 } }, [
          h('div', {
            key: 'head',
            style: {
              display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
              marginBottom: 8, minWidth: 0,
            },
          }, [
            h('label', {
              key: 'l',
              htmlFor: `iv-role-model-${role}`,
              style: { ...S.label, marginBottom: 0 },
            }, label),
            activeWarning !== ''
              ? h(Pill, {
                key: 'warn',
                tone: 'amber',
                title: activeWarning,
                style: { alignSelf: 'center' },
              }, '不支持工具调用')
              : null,
          ]),
          h('select', {
            key: 'sel',
            id: `iv-role-model-${role}`,
            'aria-label': label,
            disabled: busy || specBusy,
            value: currentVal,
            style: { ...S.input, padding: '8px 12px', fontSize: TYPE.sub.fontSize },
            onChange: event => { void updateRoleModel(role, event.target.value) },
          }, optionNodes),
        ])
      }

      // 岗位链接那一行：抓取、请助手去抓。**没有说明文字**——
      // 按钮的 title 里有完整解释，抓不到时的出路写在下面的提示条里。
      const jdLinkRow = h('div', {
        key: 'link',
        style: { ...S.row, marginBottom: 12, alignItems: 'flex-end' },
      }, [
        h('div', { key: 'f', style: { flex: '1 1 260px', minWidth: 0 } }, h(Field, {
          key: 'url',
          label: '岗位链接',
          value: jdUrl,
          placeholder: 'https://…',
          onChange: setJdUrl,
        })),
        h('button', { key: 'fetch', style: S.btn(false, busy || jdUrl.trim() === ''), onClick: fetchJd }, '抓取'),
        h('button', {
          key: 'agent',
          style: S.btn(false, busy || jdWaiting || (jdUrl.trim() === '' && String(session?.documents?.jdUrl ?? '') === '')),
          title: '把链接发给 DSH 对话里的助手，让它把正文抄回来',
          onClick: askAgent,
        }, jdWaiting ? '助手正在抓…' : '让助手去抓'),
      ])

      // **抓不到不是死路：**把卡在哪、以及两条能走的路都摆出来。
      const jdNoteBlock = jdNote === undefined
        ? null
        : h(Quiet, {
          key: 'note',
          tone: jdNote.ok === true ? 'ok' : 'warn',
          style: {
            display: 'block', lineHeight: 1.65,
            marginBottom: 12, padding: '10px 13px', borderRadius: RADIUS.sm,
            border: `1px solid ${jdNote.ok === true ? TONES.jade.edge : TONES.amber.edge}`,
            background: jdNote.ok === true ? TONES.jade.wash : TONES.amber.wash,
          },
        }, [
          h('div', {
            key: 't',
            style: { ...TYPE.sub, color: jdNote.ok === true ? C.jade : C.amber },
          }, jdNote.text),
          jdNote.canAsk === true
            ? h('div', { key: 'a', style: { ...S.row, marginTop: 8 } }, [
              h('button', { key: 'b', style: S.btn(false, busy), onClick: askAgent }, '让助手去抓'),
              h('span', {
                key: 'h',
                style: { ...TYPE.sub, color: C.boneFaint },
              }, '或者直接把正文粘进下面的框里。'),
            ])
            : null,
        ])

      // 助手正在抓 / 抓失败：和底稿、报告共用同一条状态行，语义一致。
      const jdTaskRow = h(AgentTaskRow, {
        key: 'jd-task',
        task: jdTask,
        waitingLabel: '助手正在抓 JD…拿到正文会自动回到这里',
        retryLabel: '再让助手抓',
        onRetry: () => { void askAgent() },
        onDismiss: () => { void dismissTask('jd') },
      })

      // 底稿收起时只留计数与主行动；调整次数是仪表读数，理由在 title 里。
      const checklistExtra = h('div', { key: 'x', style: S.row }, [
        checklist.length > 0 ? h(Meta, { key: 'c' }, `考点 ${probed}/${checklist.length}`) : null,
        session?.stats?.adjustments > 0
          ? h(Meta, {
            key: 'adj',
            title: '每一次调整都记了理由，事后复盘会用到',
          }, `调整 ${session.stats.adjustments}`)
          : null,
      ])

      // 空档案时不留说明书：把「档案怎么来的」写成一条出路（对话里怎么归档）。
      const profileEmpty = h('div', {
        key: 'empty',
        style: { display: 'flex', flexDirection: 'column', gap: 8 },
      }, [
        h(Empty, { key: 'e', title: '还没有岗位档案' }),
        h(Quiet, { key: 'q' }, '在 DSH 对话里让助手用 interview_save_profile 归档；或用 interview_sync_profile 把这一场回写进档案。'),
      ])

      return h('div', { style: { maxWidth: 1180 } }, [
        docDialogNode,
        namingNode,
        nextRoundDialogNode,
        h(FlowSpine, { key: 'spine', current: flowStep }),

        // ── 这场面试叫什么 ────────────────────────────────────────────
        h(Section, {
          key: 'identity',
          title: '这场面试',
          index: 0,
          // 保存放在标题行右端：三格输入 + 一个孤零零的按钮会空出一大片，
          // 那一大片正是「薄纸感」的来源。
          extra: h('div', {
            key: 'x',
            style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' },
          }, [
            session?.session?.archived === true
              ? h(Pill, { key: 'a', tone: 'amber' }, '已归档')
              : null,
            h(Pill, {
              key: 'round',
              tone: roundIndex > 1 ? 'jade' : 'faint',
              title: parentSessionId !== '' ? `承接自上一面（${parentSessionId}）` : '首轮面试',
            }, t('round.badge', { n: roundIndex })),
            ...agentChips,
            h('button', { key: 'b', style: S.btn('primary', busy), onClick: saveIdentity }, '保存'),
          ]),
        }, [
          h('div', {
            key: 'row',
            style: {
              display: 'grid', gap: 12, alignItems: 'end',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            },
          }, [
            h(Field, {
              key: 'c',
              label: '公司',
              value: identity.company,
              placeholder: '例如：字节跳动',
              onChange: value => { identityTouched.current = true; setIdentity(previous => ({ ...previous, company: value })) },
            }),
            h(Field, {
              key: 'p',
              label: '岗位',
              value: identity.position,
              placeholder: '例如：前端工程师',
              onChange: value => { identityTouched.current = true; setIdentity(previous => ({ ...previous, position: value })) },
            }),
            h(Field, {
              key: 't',
              label: '标题',
              value: identity.title,
              placeholder: '这场面试叫什么',
              onChange: value => { identityTouched.current = true; setIdentity(previous => ({ ...previous, title: value })) },
            }),
          ]),
          // ── 面试规格与递进链 ──────────────────────────────────────────
          h('div', {
            key: 'specs',
            style: {
              marginTop: 8, paddingTop: 12,
              borderTop: `1px solid ${C.ruleSoft}`,
              display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
            },
          }, [
            h(PrepSegmented, {
              key: 'level',
              label: '难度',
              value: currentLevel,
              options: PREP_LEVEL_OPTIONS,
              disabled: busy || specBusy,
              onChange: value => { void updateSpecField('level', value) },
            }),
            h(PrepSegmented, {
              key: 'style',
              label: '风格',
              value: currentStyle,
              options: PREP_STYLE_OPTIONS,
              disabled: busy || specBusy,
              onChange: value => { void updateSpecField('style', value) },
            }),
            h(PrepSegmented, {
              key: 'language',
              label: '语种',
              value: currentLanguage,
              options: PREP_LANGUAGE_OPTIONS,
              disabled: busy || specBusy,
              onChange: value => { void updateSpecField('language', value) },
            }),
            parentSessionId !== '' || canStartNextRound
              ? h('div', {
                key: 'chain',
                style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' },
              }, [
                parentSessionId !== ''
                  ? h('button', {
                    key: 'prev',
                    type: 'button',
                    title: `跳回上一面（${parentSessionId}）`,
                    style: { ...S.btn(false, busy || nextRoundBusy), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
                    onClick: () => { void selectSessionById(parentSessionId) },
                  }, '← 上一面')
                  : null,
                canStartNextRound
                  ? h('button', {
                    key: 'next',
                    type: 'button',
                    title: `基于本场新建第 ${roundIndex + 1} 面（自动继承简历、JD 与岗位信息）`,
                    style: { ...S.btn(false, busy || nextRoundBusy), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
                    onClick: () => setNextRoundOpen(true),
                  }, t('round.next', { n: roundIndex + 1 }))
                  : null,
              ])
              : null,
          ]),
          // ── 助手模型（宿主无模型目录时整块隐藏） ───────────────────────
          agentCatalogInfo.hasAny
            ? h('div', {
              key: 'agent-models',
              style: {
                marginTop: 12, paddingTop: 12,
                borderTop: `1px solid ${C.ruleSoft}`,
                display: 'grid', gap: 12,
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
              },
            }, [
              renderRoleModelSelect('prepare', '准备阶段模型', currentPrepareModel),
              renderRoleModelSelect('live', '面试阶段模型', currentLiveModel),
            ])
            : null,
        ]),

        h('div', {
          key: 'grid',
          style: {
            display: 'grid', gap: 16,
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(430px, 100%), 1fr))',
            alignItems: 'start',
          },
        }, [
          // ── 左栏：卷内材料 ──────────────────────────────────────────
          h('div', { key: 'left' }, [
            h(Section, {
              key: 'resume',
              step: '01',
              title: '简历',
              index: 1,
              extra: h('div', { key: 'x', style: { ...S.row, gap: 8 } }, [
                h(Meta, { key: 'chars' }, resumeArchived ? `${session.documents.resumeChars} 字` : '待归档'),
                libraryControl,
              ]),
            }, [resumeSlot]),

            h(Section, {
              key: 'jd',
              step: '02',
              title: '目标岗位 JD',
              index: 2,
              extra: h(Meta, { key: 'chars' }, jdArchived ? `${session.documents.jdChars} 字` : '待归档'),
            }, [jdLinkRow, jdTaskRow, jdNoteBlock, jdSlot]),
          ]),

          // ── 右栏：底稿与档案 ────────────────────────────────────────
          h('div', { key: 'right' }, [
            h(Section, {
              key: 'checklist',
              step: '03',
              title: '面试官底稿',
              index: 3,
              extra: checklistExtra,
            }, [
              checklist.length === 0
                ? h(Empty, {
                  key: 'empty',
                  title: '还没有底稿',
                  action: h('button', {
                    key: 'ask',
                    style: S.btn('primary', busy || checklistWaiting),
                    title: config?.workspaceRoot?.path ?? '',
                    onClick: askChecklist,
                  }, busy ? '派活中…' : '让助手出底稿'),
                })
                : h(Disclosure, {
                  key: 'disclosure',
                  summary: '考点清单',
                }, [
                  h('div', {
                    key: 'list',
                    style: {
                      maxHeight: 'min(56vh, 520px)', overflowY: 'auto',
                      paddingRight: 6, overscrollBehavior: 'contain',
                    },
                  }, checklist.map(item => h(ChecklistRow, { key: item.id, item }))),
                ]),
              // loading / 失败：Host 给 waiting 或 failed（带 reason + hint）。
              h(AgentTaskRow, {
                key: 'task',
                task: checklistTask,
                waitingLabel: '助手正在写底稿…产出后会自动出现在这里',
                retryLabel: checklist.length > 0 ? '重新生成' : '再派一次',
                onRetry: () => { void askChecklist() },
                onDismiss: () => { void dismissTask('checklist') },
              }),
              checklist.length === 0
                ? null
                : h('div', { key: 'next', style: { ...S.row, marginTop: 14 } }, [
                  h('button', {
                    key: 'go',
                    style: S.btn('primary', busy),
                    // 「去面试」而不是「进入面试中」：动词 + 目的地，是动作不是状态。
                    onClick: () => { void goLive() },
                  }, '去面试 →'),
                  h('button', {
                    key: 're',
                    style: S.btn(regenArm ? 'tally' : false, busy || checklistWaiting),
                    // 破坏性操作的后果写在悬停里：点下去会覆盖现有清单。
                    title: regenArm ? '会覆盖现有清单' : '让助手重新调研，生成新清单',
                    onClick: () => {
                      if (checklistWaiting) return
                      if (!regenArm) {
                        clearRegenArmTimer()
                        setRegenArm(true)
                        regenArmTimerRef.current = setTimeout(() => {
                          regenArmTimerRef.current = undefined
                          setRegenArm(false)
                        }, 5000)
                        return
                      }
                      clearRegenArmTimer()
                      setRegenArm(false)
                      void askChecklist()
                    },
                  }, regenArm ? '确认重新生成' : '重新生成'),
                ]),
            ]),

            h(Section, {
              key: 'profiles',
              title: '岗位档案',
              index: 4,
              extra: profiles.length > 0
                ? h(Meta, { key: 'n' }, `${profiles.length} 份`)
                : null,
            }, [
              profiles.length === 0
                ? profileEmpty
                : h('div', { key: 'list' }, profiles.map(profile => h('div', {
                  key: profile.id,
                  style: {
                    display: 'flex', gap: 12, alignItems: 'center', padding: '11px 0',
                    borderBottom: `1px solid ${C.ruleSoft}`,
                  },
                }, [
                  h('div', { key: 'b', style: { flex: '1 1 auto', minWidth: 0 } }, [
                    h('div', {
                      key: 't',
                      style: {
                        ...TYPE.body, color: C.bone,
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      },
                    }, profile.title),
                    h('div', { key: 'm', style: { ...S.row, marginTop: 4 } }, [
                      h(Meta, { key: 'c' }, `${profile.checklistCount} 考点`),
                      h(Meta, { key: 's' }, `${profile.sessions.length} 场`),
                    ]),
                  ]),
                  h('button', {
                    key: 'apply',
                    style: S.btn(false, busy),
                    onClick: () => { void applyProfile(profile.id) },
                  }, '继承'),
                ]))),
              session?.session?.profileId !== undefined && session?.session?.profileId !== ''
                ? h('div', { key: 'sync', style: { ...S.row, marginTop: 14 } }, [
                  h(Meta, { key: 'n', title: '本场已关联的岗位档案' }, `档案 ${session.session.profileId}`),
                  h('button', {
                    key: 'b',
                    style: S.btn(false, busy),
                    onClick: () => { void syncProfile(session.session.profileId) },
                  }, '回写'),
                ])
                : null,
              session?.session?.profileId && typeof ProfileComparePanel === 'function'
                ? h(ProfileComparePanel, {
                  key: 'profile-compare',
                  profileId: session.session.profileId,
                  currentSessionId: session.session.id,
                  onSelectSession: props.onSelectSession,
                })
                : null,
            ]),
          ]),
        ]),
      ])
    }
