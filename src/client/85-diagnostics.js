/**
 * 四链路集中诊断面板（摄像头 / 语音识别 / 语音播报 / 凭据与助手）。
 *
 * 纪律：
 *   1. **只在用户点击「运行诊断」时按需并发请求**，挂载时不发请求、绝不轮询；
 *   2. 每条链路一行：状态圆点 + 一句话结论 + 失败/受限时的 `reason` 与 `hint`；
 *   3. 严格只用 `TYPE` 六档字号与 `SPACE` 阶梯间距，数组子节点稳定 `key`。
 */
function summarizeDiagnosticTelemetry(telemetry, kind) {
  const entries = Array.isArray(telemetry?.entries)
    ? telemetry.entries.filter(row => row !== null && typeof row === 'object' && row.kind === kind)
    : []
  if (entries.length > 0) {
    const total = entries.length
    const successes = entries.filter(row => row.ok === true).length
    const latencies = entries
      .map(row => (Number.isFinite(row.firstByteMs) && row.firstByteMs >= 0 ? row.firstByteMs : null))
      .filter(ms => ms !== null)
      .sort((a, b) => a - b)
    const percentile = fraction => (
      latencies.length > 0 ? latencies[Math.max(0, Math.ceil(latencies.length * fraction) - 1)] : null
    )
    return {
      total,
      successes,
      successRate: total > 0 ? successes / total : 0,
      p50FirstByteMs: percentile(0.5),
      p95FirstByteMs: percentile(0.95),
    }
  }
  const sum = telemetry?.summary
  if (kind === 'tts' && sum !== null && typeof sum === 'object' && Number(sum.total) > 0) {
    return {
      total: Number(sum.total) || 0,
      successes: Number(sum.successes) || 0,
      successRate: Number.isFinite(sum.successRate) ? sum.successRate : 0,
      p50FirstByteMs: Number.isFinite(sum.p50FirstByteMs) ? sum.p50FirstByteMs : null,
      p95FirstByteMs: Number.isFinite(sum.p95FirstByteMs) ? sum.p95FirstByteMs : null,
    }
  }
  return { total: 0, successes: 0, successRate: 0, p50FirstByteMs: null, p95FirstByteMs: null }
}

function buildCameraDiagRow(settled) {
  if (settled.status === 'rejected') {
    const err = settled.reason
    return {
      status: 'fail',
      summary: '摄像头诊断请求失败',
      reason: err instanceof Error ? err.message : String(err ?? '未知错误'),
      hint: '无摄像头画面也可继续语音或键盘面试。',
    }
  }
  const res = settled.value ?? {}
  if (res.ok === true) {
    const backend = res.backend === 'chromium-mf'
      ? 'Media Foundation'
      : (res.backend === 'ffmpeg' ? 'ffmpeg' : '已就绪')
    const count = Array.isArray(res.devices?.video) ? res.devices.video.length : 0
    return {
      status: 'ok',
      summary: count > 0 ? `可用 · ${backend}（${count} 台设备）` : (res.reason || `可用 · ${backend}`),
      reason: '',
      hint: '',
    }
  }
  return {
    status: 'fail',
    summary: '不可用',
    reason: typeof res.reason === 'string' && res.reason !== '' ? res.reason : '未检测到可用摄像头',
    hint: typeof res.hint === 'string' && res.hint !== '' ? res.hint : '无画面不影响语音与键盘面试。',
  }
}

function buildAsrDiagRow(probeSettled, telemetry, config) {
  const stats = summarizeDiagnosticTelemetry(telemetry, 'asr')
  const statText = stats.total > 0
    ? `最近 ${stats.successes}/${stats.total} 成功（${Math.round(stats.successRate * 100)}%）`
    : '暂无识别记录'
  if (config?.asrProvider === 'none') {
    return {
      status: 'warn',
      summary: `已关闭 · ${statText}`,
      reason: '语音识别已在设置中关闭。',
      hint: '需要语音转文字时将识别服务切回「自动」，或直接用键盘作答。',
    }
  }
  if (probeSettled.status === 'rejected') {
    const err = probeSettled.reason
    return {
      status: 'fail',
      summary: `预探测失败 · ${statText}`,
      reason: err instanceof Error ? err.message : String(err ?? '请求异常'),
      hint: '识别不通时可直接用键盘输入继续面试。',
    }
  }
  const probe = probeSettled.value ?? {}
  if (probe.ok === true) {
    return {
      status: 'ok',
      summary: `端点可达 · ${statText}`,
      reason: '',
      hint: '',
    }
  }
  return {
    status: 'warn',
    summary: `未接通服务端端点 · ${statText}`,
    reason: typeof probe.reason === 'string' && probe.reason !== '' ? probe.reason : '识别端点未就绪',
    hint: typeof probe.hint === 'string' && probe.hint !== '' ? probe.hint : '可回落浏览器识别或使用键盘输入。',
  }
}

function buildTtsDiagRow(probeSettled, telemetry, config) {
  const stats = summarizeDiagnosticTelemetry(telemetry, 'tts')
  const latencyText = stats.p50FirstByteMs !== null
    ? `首包 P50 ${Math.round(stats.p50FirstByteMs)} ms / P95 ${Math.round(stats.p95FirstByteMs ?? stats.p50FirstByteMs)} ms`
    : '暂无首包耗时'
  const statText = stats.total > 0
    ? `成功率 ${Math.round(stats.successRate * 100)}%（${stats.successes}/${stats.total}）· ${latencyText}`
    : '暂无播报记录'
  if (config?.ttsProvider === 'none') {
    return {
      status: 'warn',
      summary: `已关闭 · ${statText}`,
      reason: '语音播报已在设置中关闭。',
      hint: '面试官提问仅以字幕展示；需要声音时将播报服务切回「自动」。',
    }
  }
  if (probeSettled.status === 'rejected') {
    const err = probeSettled.reason
    return {
      status: 'fail',
      summary: `预探测失败 · ${statText}`,
      reason: err instanceof Error ? err.message : String(err ?? '请求异常'),
      hint: '服务端不可用时会自动回落系统音色或字幕。',
    }
  }
  const probe = probeSettled.value ?? {}
  if (probe.ok === true) {
    return {
      status: 'ok',
      summary: `端点可达 · ${statText}`,
      reason: '',
      hint: '',
    }
  }
  return {
    status: 'warn',
    summary: `未接通服务端端点 · ${statText}`,
    reason: typeof probe.reason === 'string' && probe.reason !== '' ? probe.reason : '播报端点未就绪',
    hint: typeof probe.hint === 'string' && probe.hint !== '' ? probe.hint : '未配置模型凭据时将回落免密钥或系统音色。',
  }
}

function buildCredsAndAgentDiagRow(credsSettled, modelsSettled) {
  if (credsSettled.status === 'rejected' || modelsSettled.status === 'rejected') {
    const err = credsSettled.status === 'rejected' ? credsSettled.reason : modelsSettled.reason
    return {
      status: 'fail',
      summary: '凭据或助手目录读取失败',
      reason: err instanceof Error ? err.message : String(err ?? '请求异常'),
      hint: '请确认宿主服务运行正常后重试。',
    }
  }
  const credsList = Array.isArray(credsSettled.value?.credentials) ? credsSettled.value.credentials : []
  const configuredCount = credsList.filter(item => item?.configured === true).length
  const credText = credsList.length > 0
    ? `凭据已配 ${configuredCount}/${credsList.length}`
    : '凭据已配 0 项'

  const catalog = modelsSettled.value ?? {}
  const models = Array.isArray(catalog.models) ? catalog.models : []
  const presets = Array.isArray(catalog.presets) ? catalog.presets : []
  const toolModels = models.filter(item => item?.supportsTools !== false)
  const roleWarn = catalog.roles?.prepare?.warning || catalog.roles?.live?.warning || ''

  if (roleWarn !== '') {
    return {
      status: 'warn',
      summary: `${credText} · 所选助手模型不支持工具`,
      reason: roleWarn,
      hint: '请切换为支持工具调用的模型，或改回「宿主默认」。',
    }
  }
  if (models.length > 0 && toolModels.length === 0) {
    return {
      status: 'warn',
      summary: `${credText} · 0/${models.length} 模型支持工具`,
      reason: '宿主模型目录中没有支持工具调用的模型。',
      hint: '请在 DSH 中启用支持工具调用的模型以记录话轮与底稿。',
    }
  }
  const agentText = models.length > 0
    ? `助手模型 ${toolModels.length}/${models.length} 可用`
    : (presets.length > 0 ? `助手预设 ${presets.length} 个可用` : '助手沿用宿主默认会话')
  return {
    status: 'ok',
    summary: `${credText} · ${agentText}`,
    reason: '',
    hint: '',
  }
}

function DiagnosticsPanel({ sessionId, config }) {
  const [running, setRunning] = useState(false)
  const [rows, setRows] = useState(undefined)
  const abortRef = useRef(undefined)

  useEffect(() => () => {
    if (abortRef.current !== undefined) {
      try { abortRef.current.abort() } catch { /* 已中止 */ }
      abortRef.current = undefined
    }
  }, [])

  const runDiagnostics = useCallback(async () => {
    if (abortRef.current !== undefined) {
      try { abortRef.current.abort() } catch { /* 已中止 */ }
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined
    abortRef.current = controller
    const signal = controller?.signal
    setRunning(true)
    try {
      const sessionQuery = typeof sessionId === 'string' && sessionId !== '' ? { session: sessionId } : undefined
      const [camRes, asrRes, ttsRes, telRes, credRes, modRes] = await Promise.allSettled([
        apiGet('camera/diagnose', undefined, { signal }),
        apiGet('voice/probe', { kind: 'asr' }, { signal }),
        apiGet('voice/probe', { kind: 'tts' }, { signal }),
        apiGet('voice/telemetry', sessionQuery, { signal }),
        apiGet('voice/credentials', undefined, { signal }),
        apiGet('agent/models', sessionQuery, { signal }),
      ])
      if (signal?.aborted) return
      const telemetry = telRes.status === 'fulfilled' ? telRes.value : undefined
      setRows({
        camera: buildCameraDiagRow(camRes),
        asr: buildAsrDiagRow(asrRes, telemetry, config),
        tts: buildTtsDiagRow(ttsRes, telemetry, config),
        agent: buildCredsAndAgentDiagRow(credRes, modRes),
      })
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = undefined
        setRunning(false)
      }
    }
  }, [sessionId, config])

  const items = [
    { key: 'camera', label: '摄像头', data: rows?.camera },
    { key: 'asr', label: '语音识别', data: rows?.asr },
    { key: 'tts', label: '语音播报', data: rows?.tts },
    { key: 'agent', label: '凭据与助手', data: rows?.agent },
  ]

  return h(Panel, { tone: 'plain', pad: 16 }, [
    h('div', {
      key: 'head',
      style: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12, minWidth: 0 },
    }, [
      h('span', { key: 'title', style: S.cardTitle }, t('diagnostics.title')),
      h('button', {
        key: 'run',
        type: 'button',
        disabled: running,
        style: { ...S.btn('primary', running), marginLeft: 'auto' },
        onClick: runDiagnostics,
      }, t(running ? 'diagnostics.running' : 'diagnostics.run')),
    ]),
    h('div', { key: 'list', style: { display: 'flex', flexDirection: 'column' } },
      items.map((item, index) => {
        const entry = item.data
        const status = running && entry === undefined ? 'running' : (entry?.status ?? 'idle')
        const dotColor = status === 'ok'
          ? C.jade
          : status === 'warn'
            ? C.amber
            : status === 'fail'
              ? C.tally
              : 'transparent'
        const borderColor = status === 'ok'
          ? C.jade
          : status === 'warn'
            ? C.amber
            : status === 'fail'
              ? C.tally
              : C.boneFaint
        const hasDetail = entry !== undefined && status !== 'ok' && (entry.reason !== '' || entry.hint !== '')
        return h('div', {
          key: item.key,
          style: {
            padding: '8px 0',
            borderTop: index === 0 ? `1px solid ${C.ruleSoft}` : 'none',
            borderBottom: `1px solid ${C.ruleSoft}`,
          },
        }, [
          h('div', {
            key: 'main',
            style: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minWidth: 0 },
          }, [
            h('span', {
              key: 'dot',
              'aria-hidden': true,
              className: status === 'running' ? 'iv-spin' : undefined,
              style: {
                width: 8,
                height: 8,
                flex: '0 0 auto',
                borderRadius: RADIUS.pill,
                borderWidth: 1.5,
                borderStyle: 'solid',
                borderColor: status === 'running' ? C.rule : borderColor,
                borderTopColor: status === 'running' ? C.accent : borderColor,
                background: status === 'running' ? 'transparent' : dotColor,
                boxShadow: status === 'ok' ? `0 0 6px ${C.jade}` : 'none',
              },
            }),
            h(Meta, {
              key: 'label',
              tone: 'bone',
              style: { width: 88, flex: '0 0 auto' },
            }, item.label),
            h('span', {
              key: 'summary',
              className: 'iv-nums',
              style: {
                ...TYPE.sub,
                flex: '1 1 180px',
                minWidth: 0,
                color: entry === undefined ? C.boneFaint : C.bone,
                wordBreak: 'break-word',
              },
            }, entry === undefined ? (running ? '正在探测…' : '未运行') : entry.summary),
          ]),
          hasDetail
            ? h('div', {
              key: 'detail',
              style: { paddingLeft: 20, marginTop: 4, ...TYPE.sub, wordBreak: 'break-word' },
            }, [
              entry.reason !== ''
                ? h('div', { key: 'r', style: { color: status === 'fail' ? C.tally : C.amber } }, entry.reason)
                : null,
              entry.hint !== ''
                ? h('div', { key: 'h', style: { color: C.boneFaint, marginTop: 4 } }, entry.hint)
                : null,
            ])
            : null,
        ])
      })),
  ])
}
