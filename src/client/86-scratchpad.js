    // ── live scratchpad drawer ────────────────────────────────────────────

    const SCRATCHPAD_LANGUAGES = [
      { id: 'markdown', label: 'Markdown' },
      { id: 'javascript', label: 'JavaScript' },
      { id: 'python', label: 'Python' },
      { id: 'java', label: 'Java' },
      { id: 'go', label: 'Go' },
      { id: 'cpp', label: 'C++' },
      { id: 'sql', label: 'SQL' },
      { id: 'rust', label: 'Rust' },
    ]
    const SCRATCHPAD_LANG_SET = new Set(SCRATCHPAD_LANGUAGES.map(item => item.id))
    const SCRATCHPAD_DEBOUNCE_MS = 800
    const SCRATCHPAD_MAX_CHARS = 100000

    /** 与 Host `src/host/scratchpad.js` 口径一致的字数与行数统计。 */
    function scratchpadStats(value) {
      const text = typeof value === 'string' ? value : ''
      return {
        chars: text.length,
        lines: text === '' ? 0 : text.split(/\r\n?|\n/).length,
      }
    }

    /**
     * 技术面试「现场演算板」滑出抽屉（代码 / SQL / 架构草稿）。
     *
     * - 自带右下角浮动入口按钮（有内容或待处理错误时亮圆点），不占文档流；
     * - `Ctrl+\`` 开合（忽略 IME 组合态），`Esc` 关闭；
     * - 输入后 800ms 防抖保存，切语言立即保存，关闭 / 切会话 / 卸载时立即冲刷未保存改动；
     * - 保存或读取失败显式给出原因与「重试」按钮（AGENTS.md §7）。
     *
     * @param {{sessionId?: string, active?: boolean}} props
     */
    function ScratchpadDrawer(props) {
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId.trim() : ''
      const active = props?.active === true

      const [open, setOpen] = useState(false)
      const [text, setText] = useState('')
      const [language, setLanguage] = useState('markdown')
      const [savedAt, setSavedAt] = useState(0)
      const [dirty, setDirty] = useState(false)
      const [loading, setLoading] = useState(false)
      const [saving, setSaving] = useState(false)
      const [loadError, setLoadError] = useState(undefined)
      const [saveError, setSaveError] = useState(undefined)

      const mountedRef = useRef(true)
      const openRef = useRef(false)
      openRef.current = open
      const sessionIdRef = useRef(sessionId)
      const draftRef = useRef({ sessionId, text: '', language: 'markdown' })
      const persistedRef = useRef({ sessionId, text: '', language: 'markdown' })
      const loadedForRef = useRef('')
      const editedForRef = useRef('')
      const saveErrorRef = useRef(undefined)
      const loadAbortRef = useRef(undefined)
      const debounceTimerRef = useRef(undefined)
      const saveChainRef = useRef(Promise.resolve())
      const textareaRef = useRef(null)
      const pendingSelectionRef = useRef(undefined)

      const clearDebounceTimer = useCallback(() => {
        if (debounceTimerRef.current !== undefined) {
          clearTimeout(debounceTimerRef.current)
          debounceTimerRef.current = undefined
        }
      }, [])

      const abortInFlightLoad = useCallback(() => {
        if (loadAbortRef.current !== undefined) {
          try { loadAbortRef.current.abort() } catch { /* ignore */ }
          loadAbortRef.current = undefined
        }
      }, [])

      /** 串行提交一次演算板快照，保证快速切语言、关闭补存与防抖落盘严格保序。 */
      const persistSnapshot = useCallback((snapshot, options = {}) => {
        const targetSid = typeof snapshot?.sessionId === 'string' ? snapshot.sessionId : ''
        if (targetSid === '') return Promise.resolve(false)
        const snapText = typeof snapshot.text === 'string' ? snapshot.text : ''
        const snapLang = SCRATCHPAD_LANG_SET.has(snapshot.language) ? snapshot.language : 'markdown'
        const force = options.force === true
        const reopenOnError = options.reopenOnError === true

        const samePersisted = persistedRef.current.sessionId === targetSid
          && persistedRef.current.text === snapText
          && persistedRef.current.language === snapLang
        if (!force && samePersisted && saveErrorRef.current === undefined) {
          return Promise.resolve(true)
        }

        const run = async () => {
          const stillSame = persistedRef.current.sessionId === targetSid
            && persistedRef.current.text === snapText
            && persistedRef.current.language === snapLang
          if (!force && stillSame && saveErrorRef.current === undefined) return true

          if (mountedRef.current && sessionIdRef.current === targetSid) {
            setSaving(true)
            setSaveError(undefined)
          }
          try {
            const data = await apiPost(
              `sessions/${encodeURIComponent(targetSid)}/scratchpad`,
              { text: snapText, language: snapLang },
            )
            const remotePad = data?.scratchpad
            const nextUpdatedAt = Number.isFinite(remotePad?.updatedAt) && remotePad.updatedAt > 0
              ? remotePad.updatedAt
              : Date.now()
            if (persistedRef.current.sessionId === targetSid) {
              persistedRef.current = { sessionId: targetSid, text: snapText, language: snapLang }
            }
            if (mountedRef.current && sessionIdRef.current === targetSid) {
              saveErrorRef.current = undefined
              const stillDirty = draftRef.current.text !== snapText
                || draftRef.current.language !== snapLang
              setSavedAt(nextUpdatedAt)
              setDirty(stillDirty)
              setSaveError(undefined)
              setSaving(false)
              if (stillDirty && debounceTimerRef.current === undefined) {
                debounceTimerRef.current = setTimeout(() => {
                  debounceTimerRef.current = undefined
                  void persistSnapshot({ ...draftRef.current })
                }, SCRATCHPAD_DEBOUNCE_MS)
              }
            }
            return true
          } catch (failure) {
            const message = failure instanceof Error ? failure.message : String(failure)
            if (mountedRef.current && sessionIdRef.current === targetSid) {
              saveErrorRef.current = message
              setSaving(false)
              setSaveError(message)
              setDirty(true)
              if (reopenOnError && !openRef.current) {
                openRef.current = true
                setOpen(true)
              }
            }
            return false
          }
        }

        const nextChain = saveChainRef.current.then(run, run)
        saveChainRef.current = nextChain.then(() => undefined, () => undefined)
        return nextChain
      }, [])

      /** 立即冲刷当前会话未保存草稿。 */
      const flushSave = useCallback((options = {}) => {
        clearDebounceTimer()
        const current = draftRef.current
        if (current.sessionId === '') return Promise.resolve(false)
        return persistSnapshot({ ...current }, options)
      }, [clearDebounceTimer, persistSnapshot])

      /** 按需拉取当前会话演算板（零轮询；空响应不触发多余重渲染）。 */
      const loadScratchpad = useCallback(async (targetSid, options = {}) => {
        if (typeof targetSid !== 'string' || targetSid === '') return
        const silent = options.silent === true
        abortInFlightLoad()
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        loadAbortRef.current = controller

        if (!silent && mountedRef.current && sessionIdRef.current === targetSid) {
          setLoading(true)
          setLoadError(undefined)
        }
        try {
          const data = await apiGet(
            `sessions/${encodeURIComponent(targetSid)}/scratchpad`,
            undefined,
            controller === undefined ? undefined : { signal: controller.signal },
          )
          if (loadAbortRef.current === controller) loadAbortRef.current = undefined
          if (!mountedRef.current || sessionIdRef.current !== targetSid) return

          const pad = data?.scratchpad
          const remoteText = typeof pad?.text === 'string' ? pad.text : ''
          const remoteLang = SCRATCHPAD_LANG_SET.has(pad?.language) ? pad.language : 'markdown'
          const remoteUpdatedAt = Number.isFinite(pad?.updatedAt) && pad.updatedAt > 0 ? pad.updatedAt : 0

          persistedRef.current = { sessionId: targetSid, text: remoteText, language: remoteLang }
          loadedForRef.current = targetSid

          // 拉取期间用户已开始输入时保留本地草稿，不覆盖正在敲的代码。
          if (editedForRef.current === targetSid) {
            const nowDirty = draftRef.current.text !== remoteText || draftRef.current.language !== remoteLang
            setDirty(prev => (prev === nowDirty ? prev : nowDirty))
            setLoadError(prev => (prev === undefined ? prev : undefined))
            setLoading(prev => (prev === false ? prev : false))
            return
          }

          draftRef.current = { sessionId: targetSid, text: remoteText, language: remoteLang }
          setText(prev => (prev === remoteText ? prev : remoteText))
          setLanguage(prev => (prev === remoteLang ? prev : remoteLang))
          setSavedAt(prev => (prev === remoteUpdatedAt ? prev : remoteUpdatedAt))
          setDirty(prev => (prev === false ? prev : false))
          setLoadError(prev => (prev === undefined ? prev : undefined))
          setLoading(prev => (prev === false ? prev : false))
        } catch (failure) {
          if (loadAbortRef.current === controller) loadAbortRef.current = undefined
          if (controller?.signal?.aborted === true) return
          if (!mountedRef.current || sessionIdRef.current !== targetSid) return
          const message = failure instanceof Error ? failure.message : String(failure)
          setLoading(prev => (prev === false ? prev : false))
          if (!silent || openRef.current) {
            setLoadError(message)
          }
        }
      }, [abortInFlightLoad])

      const openDrawer = useCallback(() => {
        if (sessionIdRef.current === '') return
        openRef.current = true
        setOpen(true)
        if (loadedForRef.current !== sessionIdRef.current) {
          void loadScratchpad(sessionIdRef.current, { silent: false })
        }
      }, [loadScratchpad])

      const closeDrawer = useCallback(() => {
        if (!openRef.current) return
        openRef.current = false
        setOpen(false)
        const current = draftRef.current
        const hasPending = current.sessionId !== '' && (
          current.text !== persistedRef.current.text
          || current.language !== persistedRef.current.language
          || saveErrorRef.current !== undefined
        )
        if (hasPending) {
          void flushSave({ force: saveErrorRef.current !== undefined, reopenOnError: true })
        } else {
          clearDebounceTimer()
        }
      }, [clearDebounceTimer, flushSave])

      const toggleDrawer = useCallback(() => {
        if (openRef.current) closeDrawer()
        else openDrawer()
      }, [closeDrawer, openDrawer])

      const applyTextEdit = useCallback(nextText => {
        const sid = sessionIdRef.current
        if (sid === '') return
        editedForRef.current = sid
        draftRef.current = { sessionId: sid, text: nextText, language: draftRef.current.language }
        const nextDirty = nextText !== persistedRef.current.text
          || draftRef.current.language !== persistedRef.current.language
        saveErrorRef.current = undefined
        setText(nextText)
        setDirty(nextDirty)
        setLoadError(undefined)
        setSaveError(undefined)
        clearDebounceTimer()
        if (nextDirty) {
          debounceTimerRef.current = setTimeout(() => {
            debounceTimerRef.current = undefined
            void persistSnapshot({ ...draftRef.current })
          }, SCRATCHPAD_DEBOUNCE_MS)
        }
      }, [clearDebounceTimer, persistSnapshot])

      const handleTextChange = useCallback(event => {
        applyTextEdit(event.target.value)
      }, [applyTextEdit])

      const handleTextareaKeyDown = useCallback(event => {
        if (event.isComposing === true || event.keyCode === 229) return
        if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 's' || event.key === 'S')) {
          event.preventDefault()
          void flushSave({ force: true })
          return
        }
        if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
          event.preventDefault()
          const node = event.currentTarget
          const current = draftRef.current.text
          const start = typeof node?.selectionStart === 'number' ? node.selectionStart : current.length
          const end = typeof node?.selectionEnd === 'number' ? node.selectionEnd : start
          const nextText = `${current.slice(0, start)}  ${current.slice(end)}`
          pendingSelectionRef.current = start + 2
          applyTextEdit(nextText)
        }
      }, [applyTextEdit, flushSave])

      const handleLanguageChange = useCallback(event => {
        const sid = sessionIdRef.current
        const nextLang = event.target.value
        if (sid === '' || !SCRATCHPAD_LANG_SET.has(nextLang)) return
        editedForRef.current = sid
        clearDebounceTimer()
        const nextSnapshot = { sessionId: sid, text: draftRef.current.text, language: nextLang }
        draftRef.current = nextSnapshot
        saveErrorRef.current = undefined
        setLanguage(nextLang)
        setDirty(true)
        setLoadError(undefined)
        setSaveError(undefined)
        void persistSnapshot(nextSnapshot, { force: true })
      }, [clearDebounceTimer, persistSnapshot])

      const handleRetry = useCallback(() => {
        const sid = sessionIdRef.current
        if (sid === '') return
        if (loadError !== undefined && editedForRef.current !== sid) {
          void loadScratchpad(sid, { silent: false })
          return
        }
        void flushSave({ force: true })
      }, [flushSave, loadError, loadScratchpad])

      // Tab 插入两个空格后，在受控 value 提交进 DOM 后恢复光标位置。
      useEffect(() => {
        const cursor = pendingSelectionRef.current
        if (cursor === undefined) return
        pendingSelectionRef.current = undefined
        const node = textareaRef.current
        if (node !== null && typeof node.setSelectionRange === 'function') {
          try { node.setSelectionRange(cursor, cursor) } catch { /* ignore */ }
        }
      }, [text])

      // 打开抽屉时聚焦编辑区（不滚动外层容器）。
      useEffect(() => {
        if (!open) return
        const node = textareaRef.current
        if (node !== null && typeof node.focus === 'function') {
          try { node.focus({ preventScroll: true }) } catch {
            try { node.focus() } catch { /* ignore */ }
          }
        }
      }, [open])

      // sessionId 变化：先通过串行队列冲刷上一场未保存改动，再重置并按需加载新场次。
      useEffect(() => {
        const prevDraft = draftRef.current
        const prevPersisted = persistedRef.current
        const hadPrevError = saveErrorRef.current !== undefined
        if (prevDraft.sessionId !== '' && prevDraft.sessionId !== sessionId) {
          const prevDirty = prevDraft.text !== prevPersisted.text
            || prevDraft.language !== prevPersisted.language
            || hadPrevError
          if (prevDirty) {
            clearDebounceTimer()
            void persistSnapshot({ ...prevDraft }, { force: true })
          }
        }

        clearDebounceTimer()
        abortInFlightLoad()
        sessionIdRef.current = sessionId
        loadedForRef.current = ''
        editedForRef.current = ''
        saveErrorRef.current = undefined
        draftRef.current = { sessionId, text: '', language: 'markdown' }
        persistedRef.current = { sessionId, text: '', language: 'markdown' }

        setText(prev => (prev === '' ? prev : ''))
        setLanguage(prev => (prev === 'markdown' ? prev : 'markdown'))
        setSavedAt(prev => (prev === 0 ? prev : 0))
        setDirty(prev => (prev === false ? prev : false))
        setSaving(prev => (prev === false ? prev : false))
        setLoading(prev => (prev === false ? prev : false))
        setLoadError(prev => (prev === undefined ? prev : undefined))
        setSaveError(prev => (prev === undefined ? prev : undefined))

        if (sessionId !== '') {
          void loadScratchpad(sessionId, { silent: !openRef.current })
        }
      }, [sessionId, abortInFlightLoad, clearDebounceTimer, loadScratchpad, persistSnapshot])

      // 挂载生命周期与卸载兜底补存。
      useEffect(() => {
        mountedRef.current = true
        return () => {
          mountedRef.current = false
          clearDebounceTimer()
          abortInFlightLoad()
          const finalDraft = draftRef.current
          const finalPersisted = persistedRef.current
          const unsaved = finalDraft.sessionId !== '' && (
            finalDraft.text !== finalPersisted.text
            || finalDraft.language !== finalPersisted.language
            || saveErrorRef.current !== undefined
          )
          if (unsaved) {
            void apiPost(
              `sessions/${encodeURIComponent(finalDraft.sessionId)}/scratchpad`,
              { text: finalDraft.text, language: finalDraft.language },
            ).catch(() => {})
          }
        }
      }, [abortInFlightLoad, clearDebounceTimer])

      // 全局快捷键：Ctrl+` 开合（忽略输入法组合态），Esc 关闭抽屉。
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onKeyDown = event => {
          if (event.isComposing === true || event.keyCode === 229) return
          if (event.ctrlKey && event.code === 'Backquote') {
            if (sessionIdRef.current === '') return
            event.preventDefault()
            toggleDrawer()
            return
          }
          if (event.key === 'Escape' && openRef.current) {
            if (typeof document !== 'undefined'
              && typeof document.querySelector === 'function'
              && document.querySelector('[role="dialog"][aria-modal="true"]') !== null) {
              return
            }
            event.preventDefault()
            closeDrawer()
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [closeDrawer, toggleDrawer])

      const stats = useMemo(() => scratchpadStats(text), [text])
      const hasContent = text.trim() !== ''
      const activeError = saveError ?? loadError
      const showDot = hasContent || dirty || activeError !== undefined
      const dotColor = activeError !== undefined ? C.tally : dirty ? C.amber : C.jade

      const noSession = sessionId === ''

      const triggerButton = h('button', {
        key: 'trigger',
        type: 'button',
        'data-iv-scratchpad-btn': '1',
        disabled: noSession,
        'aria-expanded': open && !noSession,
        'aria-label': t('scratchpad.short'),
        title: '现场演算板 (Ctrl+`)',
        onClick: noSession ? undefined : toggleDrawer,
        style: {
          ...S.btn(false, noSession),
          position: 'absolute',
          right: 16,
          bottom: 16,
          zIndex: 20,
          padding: '8px 16px',
          borderRadius: RADIUS.pill,
          background: C.surface2,
          color: C.bone,
          borderColor: activeError !== undefined ? TONES.tally.edge : C.rule,
          boxShadow: C.elev2,
          fontSize: TYPE.sub.fontSize,
          gap: 8,
        },
      }, [
        showDot
          ? h('span', {
            key: 'dot',
            'aria-hidden': true,
            style: {
              width: 8,
              height: 8,
              borderRadius: RADIUS.pill,
              background: dotColor,
              flex: '0 0 auto',
            },
          })
          : null,
        h('span', { key: 'label' }, t('scratchpad.short')),
      ])

      const statusNode = saving
        ? h(Meta, { key: 'status', tone: 'amber' }, '保存中…')
        : activeError !== undefined
          ? h('div', {
            key: 'err',
            role: 'alert',
            style: {
              display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap',
            },
          }, [
            h('span', {
              key: 'msg',
              title: activeError,
              style: {
                ...TYPE.sub,
                color: C.tally,
                minWidth: 0,
                wordBreak: 'break-word',
              },
            }, activeError),
            h('button', {
              key: 'retry',
              type: 'button',
              disabled: saving || loading,
              onClick: handleRetry,
              style: {
                ...S.btn(false, saving || loading),
                padding: '4px 12px',
                fontSize: TYPE.sub.fontSize,
              },
            }, '重试'),
          ])
          : loading
            ? h(Meta, { key: 'status', tone: 'faint' }, '读取中…')
            : dirty
              ? h(Meta, { key: 'status', tone: 'faint' }, '待保存')
              : savedAt > 0
                ? h(Meta, { key: 'status', tone: 'jade' }, `已保存 · ${formatTime(savedAt)}`)
                : null

      const drawerNode = open && !noSession
        ? h('aside', {
          key: 'drawer',
          'data-iv-scratchpad': '1',
          role: 'region',
          'aria-label': t('aria.scratchpad'),
          className: 'iv-s2 iv-grain',
          style: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            width: 'min(560px, 46%)',
            height: '100%',
            zIndex: 30,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: 16,
            borderRadius: `${RADIUS.lg}px 0 0 ${RADIUS.lg}px`,
            boxShadow: C.elev3,
            animation: 'ivFade 160ms var(--iv-ease) both',
          },
        }, [
          h('div', {
            key: 'bar',
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              paddingBottom: 12,
              borderBottom: `1px solid ${C.ruleSoft}`,
              minWidth: 0,
            },
          }, [
            h('span', {
              key: 'title',
              style: {
                fontFamily: F.ui,
                ...TYPE.sub,
                fontWeight: 600,
                color: C.bone,
                flex: '0 0 auto',
              },
            }, t('scratchpad.short')),
            !active
              ? h(Pill, { key: 'inactive', tone: 'faint' }, '未在面试中')
              : null,
            h('select', {
              key: 'lang',
              'aria-label': t('aria.scratchpadLanguage'),
              value: language,
              onChange: handleLanguageChange,
              style: {
                ...S.input,
                width: 'auto',
                padding: '4px 8px',
                borderRadius: RADIUS.sm,
                fontFamily: F.mono,
                fontSize: TYPE.sub.fontSize,
              },
            }, SCRATCHPAD_LANGUAGES.map(option => h('option', {
              key: option.id,
              value: option.id,
            }, option.label))),
            h(Meta, {
              key: 'stats',
              tone: stats.chars > SCRATCHPAD_MAX_CHARS ? 'tally' : 'faint',
            }, `${stats.chars} 字 · ${stats.lines} 行`),
            h('div', {
              key: 'right',
              style: {
                marginLeft: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                minWidth: 0,
              },
            }, [
              statusNode,
              h('button', {
                key: 'close',
                type: 'button',
                'aria-label': t('aria.scratchpadClose'),
                title: '关闭 (Esc)',
                onClick: closeDrawer,
                style: {
                  ...S.btn(false, false),
                  padding: '4px 12px',
                  fontSize: TYPE.sub.fontSize,
                },
              }, '关闭'),
            ]),
          ]),
          h('textarea', {
            key: 'editor',
            ref: textareaRef,
            'aria-label': t('aria.scratchpadEditor'),
            value: text,
            placeholder: '代码、SQL 或草稿…',
            spellCheck: false,
            autoComplete: 'off',
            autoCorrect: 'off',
            autoCapitalize: 'off',
            onChange: handleTextChange,
            onKeyDown: handleTextareaKeyDown,
            style: {
              ...S.textarea,
              flex: '1 1 auto',
              minHeight: 0,
              height: '100%',
              resize: 'none',
              padding: '12px 16px',
              fontFamily: F.mono,
              fontSize: TYPE.body.fontSize,
              lineHeight: TYPE.body.lineHeight,
              tabSize: 2,
              whiteSpace: 'pre-wrap',
            },
          }),
        ])
        : null

      return h(React.Fragment, null, [triggerButton, drawerNode])
    }
