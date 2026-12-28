    // ── report view ───────────────────────────────────────────────────────
    /**
     * The report view: reading layout first, instrument readings second.
     *
     * 报告是**评估表**：衬线大标题 + 13.5/1.85 的正文，一列读下来；
     * 统计收成一行仪表读数，别让数字和正文抢注意力。
     */
    function ReportView(props) {
      const { session, notify, onChanged } = props
      const report = session?.report ?? ''
      const durationMs = session?.stats?.durationMs ?? 0
      const tooShortForReport = durationMs > 0 && durationMs < 3 * 60 * 1000
      const reportTask = session?.agentTasks?.report
      const reportWaiting = reportTask?.status === 'waiting'
      const [busy, setBusy] = useState('')
      const dismissTask = async kind => {
        if (busy !== '') return
        setBusy('dismiss')
        try {
          await apiPost('agent/task', { sessionId: session?.session?.id, kind, action: 'dismiss' })
          onChanged?.()
        } catch (failure) {
          notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy('')
        }
      }
      const dispatchReport = async () => {
        if (reportWaiting || busy !== '') return
        setBusy('report')
        try {
          const result = await apiPost('agent/report', { sessionId: session?.session?.id })
          notify('已让助手写报告', result?.message ?? '产出后会自动出现在这里。', 'ok')
          onChanged?.()
        } catch (failure) {
          notify('派不出去', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy('')
        }
      }
      /** 看完报告还能接着面：续接回面试间（转录、底稿、计时都保留）。 */
      const continueSession = async () => {
        if (busy !== '') return
        setBusy('continue')
        try {
          await apiPost(`sessions/${session?.session?.id}/continue`, {})
          notify('续接上了', '去「面试中」，助手会从上一问接着问。', 'ok')
          onChanged?.()
          props.onGoLive?.()
        } catch (failure) {
          notify('没法续接', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const stats = [
        { key: 'st-asked', label: '提问', value: session?.stats?.asked ?? 0 },
        { key: 'st-answered', label: '回答', value: session?.stats?.answered ?? 0 },
        { key: 'st-cover', label: '考点覆盖', value: `${session?.stats?.checklistProbed ?? 0}/${session?.stats?.checklistTotal ?? 0}` },
        { key: 'st-adj', label: '底稿调整', value: session?.stats?.adjustments ?? 0 },
        { key: 'st-dur', label: '时长', value: formatClock(durationMs) },
      ]

      const recordings = session?.recordings ?? []

      return h('div', {
        style: { maxWidth: 840, margin: '0 auto', width: '100%' },
      }, [
        h('div', {
          key: 'head',
          style: { display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 18 },
        }, [
          h('div', { key: 'l', style: { minWidth: 0, flex: '1 1 auto' } }, [
            h(Meta, { key: 'e', className: 'iv-tick' }, '评估表'),
            h('div', {
              key: 't',
              style: { ...S.title, marginTop: 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
            }, session?.session?.title ?? '面试报告'),
            h('div', { key: 'm', style: { ...S.row, marginTop: 8 } }, [
              h(Meta, { key: 'd' }, formatClock(durationMs)),
              h(Meta, { key: 'c' }, report !== '' ? `${report.length} 字` : '待生成'),
            ]),
          ]),
          h('div', {
            key: 'acts',
            style: { marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
          }, [
            // 报告不是终点：这场面试还能接着面（AGENTS §6.14）。
            session?.session?.status === 'done'
              ? h('button', {
                key: 'cont',
                style: S.btn(false, busy !== ''),
                disabled: busy !== '',
                title: '续接这场面试：转录、底稿、计时都保留，接着上一问继续',
                onClick: () => { void continueSession() },
              }, busy === 'continue' ? '续接中…' : '续接面试')
              : null,
            report === ''
              ? null
              : h('button', {
                key: 're',
                style: S.btn(false, reportWaiting || busy !== ''),
                disabled: reportWaiting || busy !== '',
                title: '让助手重新写一份',
                onClick: () => { void dispatchReport() },
              }, reportWaiting || busy === 'report' ? '生成中…' : '重新生成'),
          ]),
        ]),

        h(AgentTaskRow, {
          key: 'report-task',
          task: reportTask,
          waitingLabel: '助手正在写报告…写好后会自动出现在这里',
          retryLabel: '再派一次',
          onRetry: () => { void dispatchReport() },
          onDismiss: () => { void dismissTask('report') },
          style: { marginTop: 0, marginBottom: 18 },
        }),

        h('div', {
          key: 'stats',
          style: { display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 },
        }, stats.map(row => statTile(row))),

        report !== ''
          ? h(Panel, {
            key: 'body',
            tone: 'plain',
            pad: 0,
            style: { padding: '28px 34px' },
          }, h(Markdown, { key: 'md', text: report }))
          : h('div', { key: 'empty', style: { display: 'flex', flexDirection: 'column', gap: 12 } }, [
            h(Empty, {
              key: 'e',
              title: tooShortForReport ? `这场只有 ${formatClock(durationMs)}` : '还没有报告',
              action: h('button', {
                key: 'go',
                style: S.btn('primary', reportWaiting || busy !== ''),
                disabled: reportWaiting || busy !== '',
                onClick: () => { void dispatchReport() },
              }, reportWaiting || busy === 'report' ? '助手正在写报告…' : tooShortForReport ? '仍然生成' : '让助手写报告'),
            }),
            tooShortForReport
              ? h(Quiet, { key: 'q', tone: 'warn' }, '太短的一场分析不出什么；真需要就点「仍然生成」。')
              : null,
          ]),

        recordings.length === 0
          ? null
          : h('div', { key: 'files', style: { marginTop: 18 } }, [
            h(Meta, { key: 'h', style: { display: 'block', marginBottom: 6 } }, '卷宗材料'),
            h('div', { key: 'l' }, recordings.map(item => h('div', {
              key: item.name,
              style: {
                display: 'flex', gap: 12, alignItems: 'center', padding: '7px 0',
                borderBottom: `1px solid ${C.ruleSoft}`,
              },
            }, [
              h(Pill, { key: 'k', tone: item.kind === 'video' ? 'amber' : 'jade' }, item.kind === 'video' ? '录像' : '录音'),
              h('span', {
                key: 'n',
                style: {
                  flex: '1 1 auto', minWidth: 0, ...TYPE.sub, color: C.boneDim,
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                },
              }, item.name),
              h(Meta, { key: 's' }, formatBytes(item.bytes)),
            ]))),
          ]),
      ])
    }
