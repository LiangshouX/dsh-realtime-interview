    // These views are mounted at Gate 5, together with the locale helpers.
    function ProfileComparePanel({ profileId, currentSessionId, onSelectSession }) {
      return profileId ? h(ProfileCompareDetails, { key: profileId, profileId, currentSessionId, onSelectSession }) : null
    }

    function ProfileCompareDetails({ profileId, currentSessionId, onSelectSession }) {
      const [expanded, setExpanded] = useState(false)
      const [attempt, setAttempt] = useState(0)
      const [result, setResult] = useState(undefined)

      useEffect(() => {
        if (!expanded) return undefined
        const controller = new AbortController()
        apiGet('profiles/' + encodeURIComponent(profileId) + '/compare', undefined, { signal: controller.signal })
          .then(data => { if (!controller.signal.aborted) setResult({ data }) })
          .catch(error => { if (!controller.signal.aborted) setResult({ error: error.message }) })
        return () => controller.abort()
      }, [profileId, expanded, attempt])

      const data = result?.data
      const details = data?.sessions?.length >= 2 ? [
        h('div', { key: 'sessions', style: { display: 'grid', gap: 8 } }, data.sessions.map(row => {
          const canSelect = row.id !== currentSessionId && typeof onSelectSession === 'function'
          const fluency = row.fluency
          return h('div', {
            key: row.id,
            className: 'iv-well',
            'aria-current': row.id === currentSessionId ? 'true' : undefined,
            style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: 8, borderRadius: RADIUS.sm, minWidth: 0 },
          }, [
            h(canSelect ? 'button' : 'span', {
              key: 'session', type: canSelect ? 'button' : undefined,
              style: { ...(canSelect ? S.btn(false, false) : TYPE.body), minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'left' },
              onClick: canSelect ? () => onSelectSession(row.id) : undefined,
            }, t('round.badge', { n: row.roundIndex }) + ' · ' + row.title),
            h(Meta, { key: 'stats', style: { minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' } }, [
              t('compare.duration', { duration: formatClock(row.durationMs) }),
              t('compare.coverage', { probed: row.checklistProbed, total: row.checklistTotal }),
              fluency?.turns > 0 ? t('compare.fluency', { rate: fluency.speechRate ?? 0, pauses: fluency.pauseCount ?? 0 }) : null,
            ].filter(Boolean).join(' · ')),
          ])
        })),
        data.uncoveredCoreTopics?.length > 0 ? h('div', {
          key: 'uncovered', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, overflowWrap: 'anywhere' },
        }, [
          h(Meta, { key: 'label' }, t('compare.uncovered')),
          ...data.uncoveredCoreTopics.map(topic => h(Pill, { key: 'topic:' + topic, tone: 'faint', style: { minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' } }, topic)),
        ]) : null,
      ] : [
        h(Quiet, { key: 'status' }, t(data?.sessions?.length === 1 ? 'compare.one' : 'compare.empty')),
      ]

      return h(Panel, { pad: 12, style: { display: 'grid', gap: 8, minWidth: 0 } }, [
        h('div', { key: 'trigger' }, h('button', {
          type: 'button', 'aria-expanded': expanded, style: S.btn(false, false),
          onClick: () => {
            setResult(undefined)
            setExpanded(value => !value)
          },
        }, t('compare.title'))),
        !expanded ? null : result === undefined
          ? h('div', { key: 'loading', role: 'status' }, h(Quiet, null, t('state.loading')))
          : result.error !== undefined
            ? h('div', { key: 'error', role: 'alert', style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } }, [
              h(Quiet, { key: 'reason', tone: 'warn' }, t('compare.loadFailed', { reason: result.error })),
              h('button', {
                key: 'retry', type: 'button', style: S.btn(false, false),
                onClick: () => {
                  setResult(undefined)
                  setAttempt(value => value + 1)
                },
              }, t('action.retry')),
            ])
            : details,
      ])
    }

    function SessionExportBar({ sessionId, sessionTitle, notify }) {
      return sessionId ? h(SessionExportActions, { key: sessionId, sessionId, sessionTitle, notify }) : null
    }

    function SessionExportActions({ sessionId, sessionTitle, notify }) {
      const [redact, setRedact] = useState(true)
      const [pending, setPending] = useState(undefined)
      const [status, setStatus] = useState(undefined)
      const currentRequest = useRef(undefined)
      useEffect(() => () => currentRequest.current?.abort(), [])

      const download = useCallback(async format => {
        if (currentRequest.current !== undefined) return
        const controller = new AbortController()
        currentRequest.current = controller
        setPending(format)
        setStatus(undefined)
        try {
          const result = await apiPost('sessions/' + encodeURIComponent(sessionId) + '/export',
            { format, redact }, { signal: controller.signal })
          if (controller.signal.aborted) return
          const url = URL.createObjectURL(new Blob([result.content], { type: result.mimeType }))
          const anchor = document.createElement('a')
          try {
            anchor.href = url
            anchor.download = result.filename
            document.body.appendChild(anchor)
            anchor.click()
          } finally {
            anchor.remove()
            setTimeout(() => URL.revokeObjectURL(url), 0)
          }
          const message = redact ? t('export.redacted', { count: result.redactedCount }) : t('export.done')
          if (notify) notify(message, undefined, 'ok')
          else setStatus({ message })
        } catch (error) {
          if (controller.signal.aborted) return
          const message = t('export.failed', { reason: error.message })
          if (notify) notify(message, undefined, 'error')
          else setStatus({ message, error: true })
        } finally {
          currentRequest.current = undefined
          if (!controller.signal.aborted) setPending(undefined)
        }
      }, [sessionId, redact, notify])

      return h('div', {
        role: 'group', 'aria-label': t('aria.export'), 'aria-busy': pending !== undefined, title: sessionTitle,
        style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0, ...TYPE.sub },
      }, [
        h('label', { key: 'redact', style: { display: 'inline-flex', gap: 4, alignItems: 'center' } }, [
          h('input', { key: 'input', type: 'checkbox', checked: redact, disabled: pending !== undefined, onChange: event => setRedact(event.target.checked) }),
          t('export.redact'),
        ]),
        ...['html', 'md'].map(format => h('button', {
          key: format, type: 'button', disabled: pending !== undefined, style: S.btn(false, pending !== undefined),
          onClick: () => { void download(format) },
        }, t(pending === format ? 'export.exporting' : 'export.' + format))),
        status ? h('span', { key: 'status', role: status.error ? 'alert' : 'status' }, status.message) : null,
      ])
    }
