    // ── views ─────────────────────────────────────────────────────────────

    /** 简历库里的一行用的是「几月几日」这种短日期，不写年份。 */
    function shortDate(value) {
      if (typeof value !== 'number' || value <= 0) return ''
      const date = new Date(value)
      return `${date.getMonth() + 1}月${date.getDate()}日`
    }

    /**
     * A preview of archived material, styled as a sheet of paper.
     *
     * 归档之后**要看得见**。一个只显示「已归档 4820 字」的空卡片，
     * 等于让人不知道到底存了些什么——那正是准备阶段最需要的信息。
     *
     * 纸面按 **md 渲染**（跟放大后的预览同一套），不再是一段等宽原文：
     * 简历与 JD 本来就都是 markdown，渲染出来才读得进去。
     */
    function PaperPreview(props) {
      const text = String(props.text ?? '')
      const limit = 460
      const excerpt = text.length > limit ? `${text.slice(0, limit)}…` : text
      const clipped = text.length > limit
      const open = props.onOpen
      return h('div', {
        onClick: open,
        onKeyDown: open === undefined
          ? undefined
          : event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            open()
          },
        role: open === undefined ? undefined : 'button',
        tabIndex: open === undefined ? undefined : 0,
        title: open === undefined ? undefined : '放大预览（可编辑）',
        'aria-label': open === undefined ? undefined : '放大预览（可编辑）',
        className: open === undefined ? undefined : 'iv-hover',
        style: {
          position: 'relative',
          background: C.field,
          border: `1px solid ${C.ruleSoft}`,
          borderRadius: RADIUS.sm,
          padding: '14px 16px',
          minHeight: 74,
          cursor: open === undefined ? undefined : 'zoom-in',
          // 卷内材料是**一张摞在桌面上的纸**：顶边一线高光 + 一层贴合的影。
          // 只有底色的话，它和卡片是同一种"平"。
          boxShadow: `inset 0 1px 0 ${C.hiSoft}, 0 1px 2px ${C.shadow}, 0 10px 22px -20px ${C.shadow}`,
        },
      }, [
        h('div', {
          key: 't',
          style: {
            maxHeight: clipped ? 188 : undefined, overflow: 'hidden',
            // 卷内材料是**纸**：正文用衬线，跟报告页同一种阅读感。
            fontFamily: F.display,
            // md 渲染器自己带排版；这里只收一下边距，让纸面看起来是一整张。
            marginBottom: clipped ? 0 : -2,
          },
        }, h(Markdown, { text: excerpt === '' ? '（空）' : excerpt })),
        clipped
          ? h('div', {
            key: 'f',
            style: {
              position: 'absolute', left: 1, right: 1, bottom: 1, height: 40, pointerEvents: 'none',
              background: 'linear-gradient(180deg, ' + C.fade + ' 0%, ' + C.field + ' 92%)',
            },
          })
          : null,
        // 可以点开：右上角一枚极小的「放大」记号。不写字（版面文案纪律），
        // 但让"这张纸可以点"这件事在视觉上说得出口。
        open === undefined
          ? null
          : h('span', {
            key: 'zoom',
            'aria-hidden': true,
            style: {
              position: 'absolute', right: 9, top: 9,
              width: 20, height: 20, borderRadius: RADIUS.pill,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: C.glass, border: `1px solid ${C.ruleSoft}`,
              color: C.boneFaint, fontSize: TYPE.meta.fontSize, lineHeight: 1, pointerEvents: 'none',
            },
          }, '⤢'),
      ])
    }

    /**
     * 放大后的材料窗口：**预览 / 编辑两种模式，编辑内容受保护**。
     *
     * **为什么编辑只在放大的窗口里做。** 卡片是「总览」的尺寸，不是
     * 「写作」的尺寸——在 200px 高的框里改一份几千字的简历，光标都看不全。
     * 所以卡片上的【放大】【修改】都去掉了：点纸面就是放大，放大之后
     * 默认是渲染过的预览（md），切到编辑才是**保真源码**。
     *
     * **哪些操作会被拦住。** 有未保存改动时，点遮罩 / Esc / 关闭都不会关窗，
     * 而是浮出一条黄色警告，并给一个「放弃修改」的出路——「关不掉」
     * 不能变成「没有出路」（AGENTS.md §7）。
     *
     * 保存的分流在窗口里完成（不叠第二层弹窗）：
     *   简历 → 先问「覆盖原简历 / 存为新简历」，后者接着问名字；
     *   JD   → 直接保存，一个职位一份 JD，没有第二个容器。
     *
     * @param {{
     *   kind: 'resume'|'jd', title: string, text: string,
     *   initialMode?: 'preview'|'edit', linked?: boolean, suggestedTitle?: string,
     *   onSave: (text: string, choice?: 'overwrite'|'new', name?: string) => Promise<boolean>,
     *   onClose: () => void,
     * }} props
     */
    function MaterialDialog(props) {
      const { kind, title, text, linked, suggestedTitle, onClose, onSave, onUpload } = props
      const [mode, setMode] = useState(props.initialMode === 'edit' ? 'edit' : 'preview')
      // 上传/粘贴进来的文字先落在草稿里；**没保存就不属于任何文件**。
      const [draft, setDraft] = useState(props.initialText !== undefined ? props.initialText : text)
      const [busy, setBusy] = useState(false)
      // undefined → choice → name。只在「简历保存」时走到 choice/name。
      const [saveStep, setSaveStep] = useState(undefined)
      const [name, setName] = useState(suggestedTitle ?? '')
      // 警告时窗口自己镶一圈琥珀色，让"没关掉"有可见的因果。
      const [warned, setWarned] = useState(false)
      const warnTimer = useRef(undefined)
      const dirty = draft !== text

      useEffect(() => () => {
        if (warnTimer.current !== undefined) clearTimeout(warnTimer.current)
      }, [])

      /** 关不掉的唯一原因是有未保存的改动；给警告，也给「放弃修改」。 */
      const warnUnsaved = () => {
        setWarned(true)
        if (warnTimer.current !== undefined) clearTimeout(warnTimer.current)
        warnTimer.current = setTimeout(() => setWarned(false), 2600)
      }

      // Esc 与「关闭」走同一条判定。用 ref 拿最新的 dirty/saveStep，
      // 这样监听器只挂一次，不会因为每次输入都重挂。
      const latest = useRef({ dirty, saveStep })
      latest.current = { dirty, saveStep }
      const requestClose = () => {
        if (latest.current.saveStep !== undefined) { setSaveStep(undefined); return }
        if (latest.current.dirty) { warnUnsaved(); return }
        onClose()
      }
      const requestCloseRef = useRef(requestClose)
      requestCloseRef.current = requestClose
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => {
          if (event.key === 'Escape') requestCloseRef.current()
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
      }, [])

      const commit = async (choice, resumeName) => {
        setBusy(true)
        try {
          const ok = await onSave(draft, choice, resumeName)
          if (ok === false) return
          setSaveStep(undefined)
          setMode('preview')
        } finally {
          setBusy(false)
        }
      }

      // 编辑模式下**有改动才有【保存】**：没改就不该有一个按钮等着被误点。
      const startSave = () => {
        if (!dirty || busy) return
        if (kind === 'resume') { setSaveStep('choice'); return }
        void commit()
      }

      const modeChip = (key, label) => h('button', {
        key,
        type: 'button',
        'aria-pressed': mode === key,
        style: {
          padding: '3px 10px', borderRadius: RADIUS.sm, cursor: 'pointer',
          borderWidth: 1, borderStyle: 'solid',
          borderColor: mode === key ? C.rule : 'transparent',
          background: mode === key ? C.surface2 : 'transparent',
          color: mode === key ? C.bone : C.boneFaint,
          fontFamily: F.ui, fontSize: TYPE.sub.fontSize, lineHeight: 1.7,
          boxShadow: mode === key ? C.elev1 : 'none',
        },
        onClick: () => setMode(key),
      }, label)

      const strip = (key, children, tone) => h('div', {
        key,
        style: {
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
          padding: '9px 12px', borderRadius: RADIUS.sm,
          background: tone === 'warn' ? TONES.amber.wash : C.surface2,
          borderWidth: 1, borderStyle: 'solid',
          borderColor: tone === 'warn' ? TONES.amber.edge : C.ruleSoft,
          animation: 'ivRise 160ms var(--iv-ease) backwards',
        },
      }, children)

      const warnStrip = warned
        ? strip('warned', [
          h('span', {
            key: 't',
            style: { ...TYPE.sub, color: C.amber, fontWeight: 600, flex: '1 1 auto', minWidth: 0 },
          }, '请先保存变更内容后再关闭！'),
          h('button', {
            key: 'x',
            type: 'button',
            style: S.btn(false, false),
            title: '丢掉这次编辑，关闭窗口',
            onClick: onClose,
          }, '放弃修改'),
        ], 'warn')
        : null

      // 简历的保存分流要**看这一场现在有没有简历**：
      //   · 还没有（初次上传 / 粘贴）→ 先引导入库并命名，但也留「只存这场」；
      //   · 已有、且来自简历库 → 覆盖原简历 / 存为新简历；
      //   · 已有、但不来自库 → 保存到这场 / 存为新简历。
      const firstSave = kind === 'resume' && text.trim() === ''
      const primaryLabel = kind !== 'resume'
        ? '保存'
        : linked === true ? '覆盖原简历' : firstSave ? '存入简历库…' : '保存到这场'
      const primaryRun = () => {
        if (kind !== 'resume') { void commit(); return }
        if (linked === true || !firstSave) { void commit('overwrite'); return }
        setSaveStep('name')
      }
      const secondaryLabel = kind !== 'resume'
        ? ''
        : (linked === true || !firstSave) ? '存为新简历' : '只存到这场'
      const secondaryRun = () => {
        if (linked === true || !firstSave) { setSaveStep('name'); return }
        void commit('overwrite')
      }

      const askStrip = saveStep === 'choice'
        ? strip('ask', [
          h('span', {
            key: 'q',
            style: { ...TYPE.sub, color: C.bone, flex: '0 0 auto' },
          }, kind === 'resume' ? '这一版存到哪？' : '保存这一版？'),
          h('button', {
            key: 'ow',
            type: 'button',
            style: S.btn('primary', busy),
            title: kind === 'resume'
              ? (linked === true
                ? '写进这一场，同时更新简历库里那一份'
                : firstSave ? '先起个名字存进简历库，再写进这一场' : '只写进这一场面试')
              : undefined,
            onClick: primaryRun,
          }, primaryLabel),
          secondaryLabel === ''
            ? null
            : h('button', {
              key: 'nw',
              type: 'button',
              style: S.btn(false, busy),
              onClick: secondaryRun,
            }, secondaryLabel),
          h('button', {
            key: 'cx',
            type: 'button',
            style: S.btn(false, busy),
            onClick: () => setSaveStep(undefined),
          }, '取消'),
        ], 'warn')
        : null

      const nameStrip = saveStep === 'name'
        ? strip('name', [
          h('label', {
            key: 'l',
            style: { ...TYPE.meta, color: C.boneFaint, flex: '0 0 auto', letterSpacing: '0.1em' },
          }, '简历名称'),
          h('input', {
            key: 'i',
            type: 'text',
            autoComplete: 'off',
            spellCheck: false,
            // 自动聚焦：这是用户点「存为新简历」之后唯一该做的事。
            autoFocus: true,
            placeholder: '公司 · 岗位',
            value: name,
            style: { ...S.input, flex: '1 1 220px', minWidth: 0, width: 'auto' },
            onChange: event => setName(event.target.value),
            onKeyDown: event => {
              if (event.key !== 'Enter' || name.trim() === '' || busy) return
              void commit('new', name.trim())
            },
          }),
          h('button', {
            key: 'ok',
            type: 'button',
            style: S.btn('primary', busy || name.trim() === ''),
            onClick: () => { void commit('new', name.trim()) },
          }, busy ? '保存中…' : '保存'),
          h('button', {
            key: 'bk',
            type: 'button',
            style: S.btn(false, busy),
            onClick: () => setSaveStep('choice'),
          }, '返回'),
        ])
        : null

      const body = mode === 'edit'
        ? h('textarea', {
          key: 'src',
          value: draft,
          spellCheck: false,
          autoFocus: props.initialMode === 'edit',
          onChange: event => setDraft(event.target.value),
          style: {
            ...S.textarea,
            flex: '1 1 auto', minHeight: 0, resize: 'none',
            fontFamily: F.mono, lineHeight: 1.8, padding: '16px 18px',
            whiteSpace: 'pre-wrap',
          },
        })
        : h('div', {
          key: 'paper',
          style: {
            flex: '1 1 auto', minHeight: 0, overflowY: 'auto',
            background: C.field, border: `1px solid ${C.ruleSoft}`,
            borderRadius: RADIUS.md, padding: '22px 26px',
          },
        }, draft.trim() === ''
          ? h(Quiet, null, '（空）')
          : h(Markdown, { text: draft }))

      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
        onClick: event => { if (event.target === event.currentTarget) requestClose() },
      }, [
        h('div', {
          key: 'card',
          style: {
            ...S.modal,
            // **撑满可用高度。** 放大窗口不是一个小弹层：它是阅读/编辑一整份
            // 简历或 JD 的地方。给 `maxHeight` 而不给 `height` 时，卡片只会
            // 长到内容那么高——编辑模式里就是"缩成一小坨"。窗口够大，就用。
            width: 'min(1080px, 100%)',
            height: 'min(88vh, 940px)',
            maxHeight: 'calc(100vh - 40px)',
            display: 'flex', flexDirection: 'column', gap: 12,
            padding: '18px 20px 20px',
            // 只覆盖 boxShadow，不碰 border（S.modal 用的是 border 简写；
            // 简写 + borderColor 长写混用会被 React 报 style 冲突）。
            boxShadow: warned
              ? `${C.elev4}, 0 0 0 3px ${TONES.amber.wash}`
              : C.elev4,
            transition: 'box-shadow 200ms var(--iv-ease)',
          },
        }, [
          h('div', {
            key: 'h',
            style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 },
          }, [
            h('div', { key: 't', style: { ...S.cardTitle, flex: '0 0 auto' } }, title),
            h(Meta, { key: 'c' }, `${draft.length} 字`),
            dirty ? h(Pill, { key: 'd', tone: 'amber' }, '未保存') : null,
            h('div', {
              key: 'mode',
              style: {
                display: 'flex', gap: 2, padding: 2, marginLeft: 'auto',
                background: C.well, borderRadius: RADIUS.sm,
                border: `1px solid ${C.ruleSoft}`, boxShadow: C.inset,
              },
            }, [
              modeChip('preview', '预览'),
              modeChip('edit', '编辑'),
            ]),
            // 上传也是编辑的一部分：**先读进草稿，保存才写盘。**
            // 这样「换个文件」和「改一段文字」走的是同一条保存路径。
            onUpload === undefined
              ? null
              : h('label', {
                key: 'up',
                title: '用一份文件替换正文（先预览，保存才生效）',
                style: {
                  ...S.btn(false, busy),
                  display: 'inline-flex', cursor: busy ? 'not-allowed' : 'pointer',
                  opacity: busy ? 0.45 : 1,
                },
              }, [
                '上传文件',
                h('input', {
                  key: 'i',
                  type: 'file',
                  accept: kind === 'resume'
                    ? '.txt,.md,.json,.docx,.pdf,text/plain,text/markdown'
                    : '.txt,.md,.markdown,text/plain,text/markdown',
                  style: { display: 'none' },
                  onChange: async event => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file === undefined || busy) return
                    setBusy(true)
                    try {
                      const next = await onUpload(file)
                      if (next !== undefined) {
                        setDraft(next)
                        setMode('edit')
                      }
                    } finally {
                      setBusy(false)
                    }
                  },
                }),
              ]),
            mode === 'edit' && dirty && saveStep === undefined
              ? h('button', {
                key: 'save',
                type: 'button',
                style: S.btn('primary', busy),
                onClick: startSave,
              }, busy ? '保存中…' : '保存')
              : null,
            h('button', {
              key: 'close',
              type: 'button',
              style: S.btn(false, false),
              onClick: requestClose,
            }, '关闭'),
          ]),
          askStrip,
          nameStrip,
          warnStrip,
          body,
        ]),
      ])
    }

    /**
     * 给简历起名字的小窗。
     *
     * **为什么非问不可。** 库里躺着一排「简历 2026-11-16」等于没存——
     * 选的时候还是认不出来（AGENTS.md §6.7）。放大窗口里的「存为新简历」
     * 用的是同一种命名输入（就在窗口里），这个弹窗负责「把已经在卷内的
     * 这一份补录进库」。取消不会丢内容：这场面试里的正文早就存好了。
     */
    function NameResumeDialog(props) {
      const [name, setName] = useState(props.defaultTitle ?? '')
      const [busy, setBusy] = useState(false)
      const done = async (value) => {
        if (value === '') return
        setBusy(true)
        try { await props.onSave(value) } finally { setBusy(false) }
      }
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => { if (event.key === 'Escape') props.onClose() }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
      }, [props.onClose])
      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': '给简历起个名字',
        onClick: event => { if (event.target === event.currentTarget) props.onClose() },
      }, h('div', {
        key: 'card',
        style: {
          ...S.modal, width: 'min(420px, 100%)',
          display: 'flex', flexDirection: 'column', gap: 14,
        },
      }, [
        h('div', { key: 't', style: S.cardTitle }, '简历名称'),
        h('div', {
          key: 'm',
          style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.7 },
        }, '以后新建面试直接选它。'),
        h('input', {
          key: 'i',
          type: 'text',
          autoComplete: 'off',
          spellCheck: false,
          autoFocus: true,
          placeholder: '例如：字节跳动 · 高级后端工程师',
          value: name,
          style: S.input,
          onChange: event => setName(event.target.value),
          onKeyDown: event => {
            if (event.key !== 'Enter' || name.trim() === '' || busy) return
            void done(name.trim())
          },
        }),
        h('div', {
          key: 'a',
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
        }, [
          h('button', {
            key: 'skip',
            type: 'button',
            style: S.btn(false, busy),
            title: '不存进简历库；这一场面试里的正文已经存好了',
            onClick: () => props.onClose(),
          }, '先不用'),
          h('button', {
            key: 'ok',
            type: 'button',
            style: S.btn('primary', busy || name.trim() === ''),
            onClick: () => { void done(name.trim()) },
          }, busy ? '保存中…' : '存进简历库'),
        ]),
      ]))
    }

    /**
     * 确认弹层：**一次不可撤销的动作**才用它。
     *
     * 文案纪律（§10.0.1）：标题写「做什么」，正文写「后果」，note 写
     * 「还能不能退回」。不放解释设计的句子。
     */
    function ConfirmDialog(props) {
      const { title, body, note, confirmLabel, tone, busy, onConfirm, onCancel } = props
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => { if (event.key === 'Escape') onCancel() }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
      }, [onCancel])
      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
        onClick: event => { if (event.target === event.currentTarget) onCancel() },
      }, h('div', {
        key: 'card',
        style: { ...S.modal, width: 'min(480px, 100%)', display: 'flex', flexDirection: 'column', gap: 14 },
      }, [
        h('div', { key: 't', style: S.cardTitle }, title),
        body === undefined || body === null
          ? null
          : h('div', {
            key: 'b',
            style: { ...TYPE.sub, color: C.boneDim, lineHeight: 1.8, whiteSpace: 'pre-wrap' },
          }, body),
        note === undefined || note === null ? null : h(Quiet, { key: 'n', tone: 'warn' }, note),
        h('div', {
          key: 'a',
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
        }, [
          h('button', { key: 'c', type: 'button', style: S.btn(false, busy), onClick: onCancel }, '取消'),
          h('button', {
            key: 'ok',
            type: 'button',
            style: S.btn(tone === 'tally' ? 'tally' : 'primary', busy),
            onClick: onConfirm,
          }, busy ? '处理中…' : confirmLabel),
        ]),
      ]))
    }

    /**
     * 重置一场面试的记录：**两种模式二选一**（AGENTS §6.14）。
     *
     * - **彻底清掉**：转录 / 报告 / 录音录像直接删掉（误触、试跑用）；
     * - **留副本再重置**：先把这三样搬到 `<工作区>/archive/<会话>/<时间>/`，
     *   再重置（面过一轮、想留证但要从头再来）。
     *
     * 两种模式都保留简历、JD、底稿与元信息；都要解绑两个助手会话。
     * 「重置」听起来像「重新开始」，用户最怕的是「我的简历和底稿还在吗」——
     * 所以清什么、留什么、副本去哪，都在弹层里写清楚。
     */
    function ResetDialog(props) {
      const { row, onCancel, onConfirm } = props
      const [mode, setMode] = useState('purge')
      const [busy, setBusy] = useState(false)
      const run = async () => {
        setBusy(true)
        try { await onConfirm(mode) } finally { setBusy(false) }
      }
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => { if (event.key === 'Escape') onCancel() }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
      }, [onCancel])
      const option = (key, title, detail) => h('label', {
        key,
        style: {
          display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px',
          borderRadius: RADIUS.sm, cursor: 'pointer',
          border: `1px solid ${mode === key ? C.rule : C.ruleSoft}`,
          background: mode === key ? C.surface2 : 'transparent',
        },
      }, [
        h('input', {
          key: 'r',
          type: 'radio',
          name: 'reset-mode',
          checked: mode === key,
          onChange: () => setMode(key),
          style: { marginTop: 2 },
        }),
        h('div', { key: 'b', style: { minWidth: 0 } }, [
          h('div', { key: 't', style: { ...TYPE.sub, color: C.bone, fontWeight: 600 } }, title),
          h('div', { key: 'd', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.7, marginTop: 2 } }, detail),
        ]),
      ])
      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': '重置这场面试的记录',
        onClick: event => { if (event.target === event.currentTarget) onCancel() },
      }, h('div', {
        key: 'card',
        style: { ...S.modal, width: 'min(560px, 100%)', display: 'flex', flexDirection: 'column', gap: 14 },
      }, [
        h('div', { key: 't', style: S.cardTitle }, '重置这场面试的记录'),
        h('div', {
          key: 'n',
          style: {
            ...TYPE.sub, color: C.boneDim, lineHeight: 1.75, minWidth: 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          },
          title: row?.title ?? '',
        }, row?.title ?? ''),
        h('div', { key: 'o', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
          option(
            'purge',
            '彻底清掉这一轮的记录',
            '转录、报告、录音录像直接删掉。误触开始、试跑留下的脏片段用这个。',
          ),
          option(
            'archive',
            '留副本再重置（推荐）',
            '转录、报告、录音录像先搬到工作区的 archive/ 目录，留一份副本；这一场只清掉记录与状态。',
          ),
        ]),
        h('div', {
          key: 'p',
          style: { display: 'flex', flexDirection: 'column', gap: 6 },
        }, [
          h('div', { key: 'keep', style: { ...TYPE.sub, color: C.boneDim, lineHeight: 1.75 } }, [
            h('span', { key: 'h', style: { color: C.jade, fontWeight: 600 } }, '都保留：'),
            h('span', { key: 'b' }, '简历、JD、考点清单本身，以及标题 / 公司 / 岗位。'),
          ]),
          h('div', { key: 'clear', style: { ...TYPE.sub, color: C.boneDim, lineHeight: 1.75 } }, [
            h('span', { key: 'h', style: { color: C.tally, fontWeight: 600 } }, '都清掉：'),
            h('span', { key: 'b' }, '计时与暂停账本、底稿上的「问过」标记与调整记录、等助手的任务。'),
          ]),
        ]),
        mode === 'archive'
          ? h(Quiet, { key: 'a', tone: 'ok' }, '副本位置：<工作区>/archive/<这场面试>/<时间>/（转录 + 报告 + 录音录像）')
          : null,
        h(Quiet, { key: 'q' }, '两个助手会话都会解绑（新的一轮用新对话）；旧对话仍在 DSH 里，可以自己归档。'),
        h('div', {
          key: 'act',
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
        }, [
          h('button', { key: 'c', type: 'button', style: S.btn(false, busy), onClick: onCancel }, '取消'),
          h('button', {
            key: 'ok',
            type: 'button',
            style: S.btn(mode === 'archive' ? 'primary' : 'tally', busy),
            onClick: () => { void run() },
          }, busy ? '重置中…' : (mode === 'archive' ? '留副本并重置' : '彻底清掉')),
        ]),
      ]))
    }

    /**
     * 记录清理：**勾选哪几场就删哪几场**，外加「空场次」的一键收拾。
     *
     * 为什么单独一个弹层，而不是在左栏逐行删：误触新建 / 试跑留下的场次
     * 往往是**一批**。逐行两步确认，十场就是二十次点击，用户会放弃。
     *
     * **数据只在打开时取**（`sessions/records` 要读每场的转录与录音大小）——
     * 它不能进 6 秒轮询。
     */
    function SessionsDialog(props) {
      const { onCancel, onApplied, notify } = props
      const [rows, setRows] = useState([])
      const [empties, setEmpties] = useState([])
      const [archives, setArchives] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(undefined)
      const [picked, setPicked] = useState({})
      const [armed, setArmed] = useState(false)
      const [busy, setBusy] = useState(false)
      const armTimerRef = useRef(undefined)

      const clearArmTimer = useCallback(() => {
        if (armTimerRef.current !== undefined) {
          clearTimeout(armTimerRef.current)
          armTimerRef.current = undefined
        }
      }, [])

      useEffect(() => () => { clearArmTimer() }, [clearArmTimer])

      const load = useCallback(async () => {
        setLoading(true)
        try {
          const [records, emptyResult, archived] = await Promise.all([
            apiGet('sessions/records'),
            apiGet('sessions/empty'),
            apiGet('sessions/archives'),
          ])
          setRows(Array.isArray(records?.sessions) ? records.sessions : [])
          setEmpties(Array.isArray(emptyResult?.candidates) ? emptyResult.candidates : [])
          setArchives(Array.isArray(archived?.archives) ? archived.archives : [])
          setError(undefined)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => { void load() }, [load])
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => { if (event.key === 'Escape') onCancel() }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
      }, [onCancel])

      // 选中的场次一变，两步确认就作废——否则「上膛」会跨选择生效。
      const ids = Object.keys(picked).filter(id => picked[id] === true)
      const idsKey = ids.join(',')
      useEffect(() => {
        clearArmTimer()
        setArmed(false)
      }, [idsKey, clearArmTimer])

      const toggle = id => setPicked(previous => {
        const next = { ...previous }
        if (next[id] === true) delete next[id]
        else next[id] = true
        return next
      })

      const removeSelected = async () => {
        if (ids.length === 0) return
        if (!armed) {
          clearArmTimer()
          setArmed(true)
          armTimerRef.current = setTimeout(() => {
            armTimerRef.current = undefined
            setArmed(false)
          }, 5000)
          return
        }
        clearArmTimer()
        setBusy(true)
        try {
          const result = await apiPost('sessions/delete-batch', { ids })
          const deleted = Number(result?.deletedCount ?? 0)
          const refused = Array.isArray(result?.refused) ? result.refused : []
          notify(
            deleted > 0 ? `删了 ${deleted} 场` : '一场都没删',
            refused.length > 0
              ? refused.map(item => `${item.id.slice(-6)}：${item.reason}`).join('；')
              : '卷宗目录已从磁盘删除。',
            refused.length > 0 ? 'warn' : 'ok',
          )
          setPicked({})
          setArmed(false)
          await load()
          onApplied?.()
        } catch (failure) {
          notify('没删掉', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }

      const purgeEmpty = async () => {
        setBusy(true)
        try {
          const result = await apiPost('sessions/cleanup', {})
          const removed = Array.isArray(result?.removed) ? result.removed.length : 0
          notify(removed > 0 ? `清掉 ${removed} 场空场次` : '没有空场次', undefined, 'ok')
          await load()
          onApplied?.()
        } catch (failure) {
          notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy(false)
        }
      }

      const rowNode = row => {
        const on = picked[row.id] === true
        const disabled = row.running === true
        return h('label', {
          key: row.id,
          title: disabled ? '正在进行中：先结束再删（避免把转录删到一半）' : row.title,
          style: {
            display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px',
            borderRadius: RADIUS.sm,
            borderBottom: `1px solid ${C.ruleSoft}`,
            background: on ? C.ink750 : 'transparent',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.5 : 1,
          },
        }, [
          h('input', {
            key: 'c',
            type: 'checkbox',
            checked: on,
            disabled,
            onChange: () => toggle(row.id),
            style: { flex: '0 0 auto' },
          }),
          h('div', { key: 'b', style: { flex: '1 1 auto', minWidth: 0 } }, [
            h('div', {
              key: 't',
              style: {
                ...TYPE.body, color: C.bone,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              },
            }, row.title),
            h('div', { key: 'm', style: { ...S.row, gap: 8, marginTop: 3 } }, [
              h(Meta, { key: 's' }, disabled ? '进行中' : `${row.status ?? 'draft'}`),
              h(Meta, { key: 'd' }, shortDate(row.updatedAt ?? row.createdAt ?? 0)),
              h(Meta, { key: 't' }, `转录 ${row.turns ?? 0} 轮`),
              (row.recordings ?? 0) > 0 ? h(Meta, { key: 'r' }, `录音 ${row.recordings}`) : null,
              h(Meta, { key: 'b' }, formatBytes(row.bytes ?? 0)),
              row.archived === true ? h(Meta, { key: 'a', tone: 'amber' }, '已归档') : null,
            ]),
          ]),
        ])
      }

      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': '记录清理',
        onClick: event => { if (event.target === event.currentTarget) onCancel() },
      }, h('div', {
        key: 'card',
        style: {
          ...S.modal, width: 'min(620px, 100%)', maxHeight: 'min(78vh, 720px)',
          display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0,
        },
      }, [
        h('div', {
          key: 'h',
          style: { display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' },
        }, [
          h('div', { key: 't', style: S.cardTitle }, '管理面试记录'),
          h(Meta, { key: 'n' }, `${rows.length} 场`),
          empties.length > 0
            ? h('button', {
              key: 'e',
              type: 'button',
              style: { ...S.btn(false, busy), marginLeft: 'auto', padding: '4px 10px' },
              title: '只删没有任何内容的场次',
              onClick: () => { void purgeEmpty() },
            }, `清理 ${empties.length} 场空场次`)
            : null,
        ]),
        error !== undefined
          ? h(Quiet, { key: 'err', tone: 'warn' }, `读不到场次：${error}`)
          : null,
        h('div', {
          key: 'list',
          style: {
            flex: '1 1 auto', minHeight: 120, overflowY: 'auto', overscrollBehavior: 'contain',
            background: C.ink850, border: `1px solid ${C.ruleSoft}`,
            borderRadius: RADIUS.sm, padding: '4px 6px',
          },
        }, loading
          ? [h(Quiet, { key: 'l' }, '正在读场次…')]
          : rows.length === 0
            ? [h(Quiet, { key: 'l' }, '还没有面试场次。')]
            : rows.map(rowNode)),
        // 「留副本再重置」留下的副本：**要让用户找得到**。
        // 只读列出（目录位置 + 里面有什么），删除请在文件管理器里做。
        archives.length === 0
          ? null
          : h('div', { key: 'arch', style: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 6 } }, [
            h(Meta, { key: 't', style: { display: 'block' } }, `留副本的归档 · ${archives.length}`),
            h('div', {
              key: 'l',
              style: { maxHeight: 132, overflowY: 'auto', overscrollBehavior: 'contain' },
            }, archives.slice(0, 12).map(item => h('div', {
              key: `${item.sessionId}:${item.stamp}`,
              title: item.dir,
              style: {
                display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap',
                padding: '4px 2px', borderBottom: `1px solid ${C.ruleSoft}`,
              },
            }, [
              h('span', {
                key: 'n',
                style: {
                  ...TYPE.sub, color: C.boneDim, minWidth: 0, flex: '1 1 120px',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                },
              }, item.title),
              h(Meta, { key: 'm' }, [
                item.turns > 0 ? `${item.turns} 轮` : '',
                item.reportChars > 0 ? `报告 ${item.reportChars} 字` : '',
                item.recordings.length > 0 ? `${item.recordings.length} 个录像` : '',
                item.stamp.replace('T', ' ').slice(0, 16),
              ].filter(part => part !== '').join(' · ')),
            ]))),
            h(Quiet, { key: 'q' }, '副本在 <工作区>/archive/ 下，可以直接用文件管理器打开或删掉。'),
          ]),
        h('div', {
          key: 'a',
          style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        }, [
          h(Meta, { key: 'c' }, ids.length > 0 ? `已选 ${ids.length} 场` : '勾选要删的场次'),
          h('div', { key: 'b', style: { display: 'flex', gap: 8, marginLeft: 'auto' } }, [
            h('button', { key: 'cancel', type: 'button', style: S.btn(false, busy), onClick: onCancel }, '关闭'),
            h('button', {
              key: 'del',
              type: 'button',
              style: S.btn('tally', busy || ids.length === 0),
              onClick: () => { void removeSelected() },
            }, busy ? '处理中…' : armed ? `再点一次确认删 ${ids.length} 场` : '删除选中的'),
          ]),
        ]),
      ]))
    }

    /**
     * The flow spine: where this session sits in the four-step arc.
     *
     * 一场面试要走四步：归档材料 → 底稿调研 → 面试中 → 评估表。
     * 画成一条**细的仪表条**——点 + 连线 + 等宽标签。它一眼回答「卡在哪」，
     * 不占版面，也不解释自己为什么这么画。
     */
    function FlowSpine(props) {
      const steps = [
        { key: 'materials', label: '归档材料' },
        { key: 'research', label: '底稿调研' },
        { key: 'live', label: '面试中' },
        { key: 'review', label: '评估表' },
      ]
      const items = []
      steps.forEach((step, index) => {
        const done = index < props.current
        const current = index === props.current
        items.push(h('div', {
          key: `s${step.key}`,
          style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '0 0 auto' },
        }, [
          h('span', {
            key: 'dot',
            className: current ? 'iv-breathe' : undefined,
            style: {
              width: 6, height: 6, borderRadius: RADIUS.pill, flex: '0 0 auto',
              background: done ? C.jade : current ? C.amber : 'transparent',
              border: `1px solid ${done ? C.jade : current ? C.amber : C.boneFaint}`,
            },
          }),
          h(Meta, { key: 'l', tone: current ? 'amber' : done ? 'jade' : undefined }, step.label),
        ]))
        if (index < steps.length - 1) {
          items.push(h('span', {
            key: `sep${step.key}`,
            style: {
              height: 1, background: C.ruleSoft,
              flex: '1 1 24px', minWidth: 12, maxWidth: 64, margin: '0 12px',
            },
          }))
        }
      })
      return h('div', {
        style: {
          display: 'flex', alignItems: 'center', flexWrap: 'wrap', rowGap: 6,
          marginBottom: 20, padding: '10px 16px',
          ...S.surface('raised'), borderRadius: RADIUS.md,
        },
      }, items)
    }
