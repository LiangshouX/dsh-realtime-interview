/*!
 * dsh-realtime-interview — client half (browser bundle).
 *
 * 模拟面试间 —— 把「简历 + 目标岗位 JD」变成**一场有准备的面试**。
 *
 * 设计语言：**暗房里的观片台**。
 *
 * 一场面试就是一份案卷：简历与 JD 是卷内材料，考点清单是**面试官的底稿**
 * （真实面试里你看不到它），转录是速记，面试后的报告是评估表。
 * 这个隐喻不是装饰——它直接对应产品纪律：
 *
 *   ① **底稿默认收起。** 考点清单在准备阶段可查可改，但进了面试就不是
 *      「你将会被问到的问题」——那会把一场面试变成答题游戏。
 *   ② **舞台永远是主位。** 面试中，视频区占满左半屏；没有摄像头时也
 *      不塌成一行提示——那是一个**设计过的「未接通」状态**，因为画面
 *      本身就是面试室的一部分。
 *   ③ **权限被拒不是死路。** 拿不到摄像头是常事，所以插件会**主动发起
 *      授权申请**，并盯着系统设置里的变化自动接上，而不是甩一句错误。
 *   ④ **输入永远有两条路。** 语音识别是效率，键盘输入是保底。
 *   ⑤ **界面不解释自己。** 常驻版面只放标签、状态、数值与动作；
 *      为什么这样设计的说明进悬停/弹层，或者删掉。唯一必须留在明面上的
 *      长文字是**失败时的出路**。完整契约见 docs/DESIGN.md。
 *
 * 视觉：**素雅但高级**。
 *
 *   · 底是中性墨（不是纯黑），字是骨白（不是纯白）；强调色各有唯一职责：
 *     氧化朱红只给 REC 与危险动作，琥珀只给「当前提问」，青玉只表示就绪。
 *   · 立体感不靠描边大小，靠**三层表面**（纸面/浮起/舞台）：极细描边 +
 *     顶边内高光 + 柔和负扩散阴影，外加 2% 的胶片颗粒。见 30-theme.js 的
 *     `S.surface()` 与 `.iv-s1/.iv-s2/.iv-s3`。
 *   · 科技感来自**仪表语言**：等宽小标签、24px 点阵、tabular 数字、刻度式电平。
 *   · 灵动感来自**位移与呼吸**：40ms 错峰的入场、1px 的悬停、46s 的光斑漂移、
 *     6s 的呼吸灯——不是弹跳与闪烁。
 *   · 排版只有六档字号（display / title / body / sub / meta / nano），
 *     层级靠字重、颜色、留白区分，不靠半像素的字号差。
 *   · 主按钮用骨白反色而不是蓝——蓝按钮会让它退回通用后台的样子。
 *
 * Bundle format: the official DSH client-bundle shape — a lazy-CJS closure
 * registered with window.__ModuleLoader__.load({ id, factory }). `react` comes
 * from the browser module table at runtime; everything else is inlined, so the
 * plugin carries no build step and no runtime dependency.
 *
 * **这个文件是生成的**：源码在 src/client/，顺序见 manifest.json。
 */
/*!
 * dsh-realtime-interview — client half (browser bundle).
 *
 * ⚠ 这个文件是**生成物**：源码在 src/client/，由 scripts/build-client.mjs 拼装。
 *   要改界面请改 src/client/*.js，改这里会在下一次构建时被覆盖。
 *
 * 设计语言与 bundle 格式的完整说明在 src/client/00-header.js。
 */
window.__ModuleLoader__.load({
  id: 'dsh-realtime-interview',
  factory: (require) => {
    'use strict'
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo, useRef } = React

    // ── locale ────────────────────────────────────────────────────────────
    const LOCALE_NS = 'dsh-realtime-interview'
    /** The panel id: the sidebar entry's id and the `main` slot's key. */
    const PANEL_ID = 'interviewer'
    /** How often the interview view refreshes from the host. */
    const POLL_MS = 1500

    const DICT = {
      zh: {
        'brand.title': '模拟面试间',
        'tab.prepare': '准备',
        'tab.live': '面试中',
        'tab.report': '报告',
        'tab.settings': '设置',
        'action.new': '新建面试',
        'action.save': '保存',
        'action.fetch': '抓取',
        'action.submit': '提交回答',
        'action.copy': '复制',
        'action.start': '开始面试',
        'action.stop': '结束',
        'action.camera.on': '开摄像头',
        'action.camera.off': '关摄像头',
        'action.record.on': '开始录音',
        'action.record.off': '停止录音',
        'action.asr.on': '开始识别',
        'action.asr.off': '停止识别',
        'action.speak': '朗读问题',
        'action.upload': '上传文件',
        'action.browse': '浏览…',
        'action.closeNotice': '关闭通知',
        'action.archive': '归档',
        'action.unarchive': '取出',
        'action.delete': '删除',
        'state.empty': '还没有面试。',
        'state.ready': '准备就绪',
        'state.listening': '正在聆听…',
        'state.idle': '待命',
        'theme.dark': '暗色',
        'theme.light': '亮色',
        'theme.toDark': '切换到暗色主题',
        'theme.toLight': '切换到亮色主题',
        'action.retry': '重试',
        'state.loading': '加载中…',
        'state.draft': '草稿',
        'state.running': '进行中',
        'state.paused': '已暂停',
        'state.done': '已结束',
        'spec.level': '职级难度',
        'spec.style': '面试风格',
        'spec.language': '面试语种',
        'spec.intern': '实习生',
        'spec.junior': '初级',
        'spec.senior': '资深',
        'spec.staff': '专家',
        'spec.coaching': '引导式',
        'spec.standard': '标准',
        'spec.stress': '压力式',
        'spec.zh': '中文',
        'spec.en': '英语',
        'round.badge': '第 {n} 面',
        'round.next': '开始第 {n} 面',
        'scratchpad.title': '现场演算板',
        'scratchpad.short': '演算板',
        'scratchpad.language': '语言',
        'scratchpad.saved': '已保存',
        'scratchpad.saving': '保存中…',
        'replay.title': '回放',
        'replay.mux': '合成音视频',
        'replay.muxing': '合成中…',
        'replay.timeline': '时间轴',
        'diagnostics.title': '四链路诊断',
        'diagnostics.run': '运行诊断',
        'diagnostics.running': '诊断中…',
        'diagnostics.camera': '摄像头',
        'diagnostics.asr': '语音识别',
        'diagnostics.tts': '语音播报',
        'diagnostics.credentials': '凭据与助手',
        'compare.title': '同档案历场对比',
        'compare.empty': '当前档案暂无场次',
        'compare.one': '当前档案仅 1 场记录',
        'compare.duration': '有效时长 {duration}',
        'compare.coverage': '考点 {probed}/{total}',
        'compare.fluency': '语速 {rate} 单位/秒 · 长停顿 {pauses} 次',
        'compare.uncovered': '未覆盖核心考点',
        'compare.loadFailed': '对比加载失败：{reason}',
        'export.redact': '脱敏导出',
        'export.html': '导出 HTML',
        'export.md': '导出 MD',
        'export.exporting': '导出中…',
        'export.done': '已导出',
        'export.redacted': '已导出 · 脱敏 {count} 处',
        'export.failed': '导出失败：{reason}',
        'aria.tabs': '面试间页签',
        'aria.sessionActions': '场次操作',
        'aria.scratchpad': '现场演算板',
        'aria.scratchpadLanguage': '演算板语言',
        'aria.scratchpadClose': '关闭演算板',
        'aria.scratchpadEditor': '现场演算板内容',
        'aria.export': '导出复盘包',
      },
      en: {
        'brand.title': 'Mock interview room',
        'tab.prepare': 'Prepare',
        'tab.live': 'Live',
        'tab.report': 'Report',
        'tab.settings': 'Settings',
        'action.new': 'New interview',
        'action.save': 'Save',
        'action.fetch': 'Fetch',
        'action.submit': 'Submit answer',
        'action.copy': 'Copy',
        'action.start': 'Start',
        'action.stop': 'Finish',
        'action.camera.on': 'Camera on',
        'action.camera.off': 'Camera off',
        'action.record.on': 'Record',
        'action.record.off': 'Stop recording',
        'action.asr.on': 'Listen',
        'action.asr.off': 'Stop',
        'action.speak': 'Read question',
        'action.upload': 'Upload',
        'action.browse': 'Browse…',
        'action.closeNotice': 'Dismiss',
        'action.archive': 'Archive',
        'action.unarchive': 'Restore',
        'action.delete': 'Delete',
        'state.empty': 'No interview yet.',
        'state.ready': 'Ready',
        'state.listening': 'Listening…',
        'state.idle': 'Idle',
        'theme.dark': 'Dark',
        'theme.light': 'Light',
        'theme.toDark': 'Switch to the dark theme',
        'theme.toLight': 'Switch to the light theme',
        'action.retry': 'Retry',
        'state.loading': 'Loading…',
        'state.draft': 'Draft',
        'state.running': 'In progress',
        'state.paused': 'Paused',
        'state.done': 'Finished',
        'spec.level': 'Seniority',
        'spec.style': 'Interview style',
        'spec.language': 'Interview language',
        'spec.intern': 'Intern',
        'spec.junior': 'Junior',
        'spec.senior': 'Senior',
        'spec.staff': 'Staff',
        'spec.coaching': 'Coaching',
        'spec.standard': 'Standard',
        'spec.stress': 'Stress',
        'spec.zh': 'Chinese',
        'spec.en': 'English',
        'round.badge': 'Round {n}',
        'round.next': 'Start round {n}',
        'scratchpad.title': 'Interview scratchpad',
        'scratchpad.short': 'Scratchpad',
        'scratchpad.language': 'Language',
        'scratchpad.saved': 'Saved',
        'scratchpad.saving': 'Saving…',
        'replay.title': 'Playback',
        'replay.mux': 'Merge audio and video',
        'replay.muxing': 'Merging…',
        'replay.timeline': 'Timeline',
        'diagnostics.title': 'Diagnostics',
        'diagnostics.run': 'Run diagnostics',
        'diagnostics.running': 'Running diagnostics…',
        'diagnostics.camera': 'Camera',
        'diagnostics.asr': 'Speech recognition',
        'diagnostics.tts': 'Speech synthesis',
        'diagnostics.credentials': 'Credentials and assistant',
        'compare.title': 'Compare interviews',
        'compare.empty': 'No interviews in this profile',
        'compare.one': 'This profile has one interview',
        'compare.duration': 'Duration {duration}',
        'compare.coverage': 'Topics {probed}/{total}',
        'compare.fluency': '{rate} units/s · {pauses} long pauses',
        'compare.uncovered': 'Uncovered core topics',
        'compare.loadFailed': 'Could not load comparison: {reason}',
        'export.redact': 'Redact personal information',
        'export.html': 'Export HTML',
        'export.md': 'Export MD',
        'export.exporting': 'Exporting…',
        'export.done': 'Exported',
        'export.redacted': 'Exported · {count} redactions',
        'export.failed': 'Export failed: {reason}',
        'aria.tabs': 'Interview tabs',
        'aria.sessionActions': 'Interview actions',
        'aria.scratchpad': 'Interview scratchpad',
        'aria.scratchpadLanguage': 'Scratchpad language',
        'aria.scratchpadClose': 'Close scratchpad',
        'aria.scratchpadEditor': 'Scratchpad editor',
        'aria.export': 'Export interview dossier',
      },
    }

    let readHostUiLocale

    function normalizeUiLocale(raw) {
      return /^en(?:[-_]|$)/i.test(String(raw ?? '').trim()) ? 'en' : 'zh'
    }

    function currentUiLocale(hostLocale = readHostUiLocale?.()) {
      const explicit = typeof window !== 'undefined' ? window.__DSH_LOCALE__ : undefined
      return normalizeUiLocale(hostLocale) === 'en' || normalizeUiLocale(explicit) === 'en' ? 'en' : 'zh'
    }

    function t(key, params, langOverride) {
      const lang = langOverride === undefined ? currentUiLocale() : normalizeUiLocale(langOverride)
      const message = Object.hasOwn(DICT[lang], key)
        ? DICT[lang][key]
        : (Object.hasOwn(DICT.zh, key) ? DICT.zh[key] : key)
      return String(message).replace(/\{(\w+)\}/g, (token, name) =>
        params != null && Object.hasOwn(params, name) ? String(params[name]) : token)
    }

    function speechLocaleFor(interviewLanguage) {
      return normalizeUiLocale(interviewLanguage) === 'en' ? 'en-US' : 'zh-CN'
    }

    // ── type ──────────────────────────────────────────────────────────────
    //
    // 三档，各有职责：
    //   展现（衬线）—— 页面主标题、提问、报告大标题。它是「人说的话」，
    //                  不是界面标签。拉丁走 Georgia，中文落到思源宋
    //                  （Noto Serif SC / Source Han Serif SC）——这是本机
    //                  已经装好的一套，中文标题终于不是「加粗的雅黑」。
    //   界面（无衬线）—— 一切可点的、可读的。
    //   数据（等宽）—— 计时、电平、字数、路径、id。数字要能对齐着看。
    const F = {
      display:
        '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, '
        + '"Noto Serif SC", "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", serif',
      ui:
        'system-ui, -apple-system, "Segoe UI Variable Text", "Segoe UI", '
        + '"PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
      mono: '"SF Mono", "Cascadia Mono", "Cascadia Code", Consolas, "Roboto Mono", ui-monospace, monospace',
    }

    /**
     * 字号只允许这六档。
     *
     * **为什么要写死。** 上一版散落着 10.5 / 11 / 11.5 / 12 / 12.5 / 13 / 13.5
     * 八个字号——每个都略有不同，于是"看起来有点杂"永远说不清是哪里的问题。
     * 字阶收窄之后，层级靠**字重、颜色、留白**区分，而不是靠半像素的字号差。
     *
     * unit 只是标注，真正生效的是 style 里的值。
     */
    const TYPE = {
      display: { fontSize: 24, fontWeight: 600, lineHeight: 1.26, letterSpacing: '0.008em' },
      title: { fontSize: 17, fontWeight: 600, lineHeight: 1.45, letterSpacing: '0.008em' },
      body: { fontSize: 13.5, fontWeight: 400, lineHeight: 1.78 },
      sub: { fontSize: 12.5, fontWeight: 400, lineHeight: 1.72 },
      meta: { fontSize: 10.5, fontWeight: 500, lineHeight: 1.6, letterSpacing: '0.14em', textTransform: 'uppercase' },
      nano: { fontSize: 9.5, fontWeight: 500, lineHeight: 1.5, letterSpacing: '0.12em', textTransform: 'uppercase' },
    }

    /** 间距阶梯：4 / 8 / 12 / 16 / 20 / 24 / 28 / 40。中间值一律不许出现。 */
    const SPACE = [0, 4, 8, 12, 16, 20, 24, 28, 40]
    const RADIUS = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 }

    // ── palette ───────────────────────────────────────────────────────────
    //
    // 底是**墨**（偏冷的深灰蓝），不是纯黑——纯黑会让它变成一个网页。
    // 文字是**骨白**（带一点暖），不是纯白——纯白在深底上太刺眼。
    // 三个强调色各有唯一职责，不做装饰用：
    //   tally 氧化朱红 = 正在录制（唯一用到它的地方是 REC 灯与危险动作）
    //   amber 琥珀     = 面试官在提问（提问卡的竖线、当前问题）
    //   jade  青玉     = 已就绪 / 已完成 / 已保存
    //
    // **颜色一律写成 CSS 变量。**
    //
    // 为什么不是「两份 JS 调色板，切换时换一份」：那样每一处颜色都得改成
    // 「读当前主题」，漏一处就是一块不换色的斑。而变量是浏览器自己解析的——
    // 切换主题只需要改根节点上的自定义属性，其余一律自动跟着变。
    const C = {
      ink900: 'var(--iv-ink900)',
      ink850: 'var(--iv-ink850)',
      ink800: 'var(--iv-ink800)',
      ink750: 'var(--iv-ink750)',
      ink700: 'var(--iv-ink700)',
      rule: 'var(--iv-rule)',
      ruleSoft: 'var(--iv-rule-soft)',
      bone: 'var(--iv-bone)',
      boneDim: 'var(--iv-bone-dim)',
      boneFaint: 'var(--iv-bone-faint)',
      tally: 'var(--iv-tally)',
      amber: 'var(--iv-amber)',
      jade: 'var(--iv-jade)',
      accent: 'var(--iv-accent)',
      // 输入框底色：深色下比底再深一点，亮色下是纯白纸面。
      field: 'var(--iv-field)',
      // 「主色块上的字」：深色主题下是浅底深字，亮色主题下反过来。
      onBone: 'var(--iv-on-bone)',
      stage: 'var(--iv-stage)',
      plateTop: 'var(--iv-plate-top)',
      plateMid: 'var(--iv-plate-mid)',
      plateLow: 'var(--iv-plate-low)',
      cueTop: 'var(--iv-cue-top)',
      cueMid: 'var(--iv-cue-mid)',
      cueLow: 'var(--iv-cue-low)',
      band: 'var(--iv-band)',
      clock: 'var(--iv-clock)',
      shadow: 'var(--iv-shadow)',
      sheen: 'var(--iv-sheen)',
      fade: 'var(--iv-fade)',
      // ── 材质与层次 ──────────────────────────────────────────────────────
      //
      // 「立体」不是描边粗细的问题，是**光**的问题。每个表面都要回答三件事：
      // 它朝哪受光（顶部高光 + 底部暗边）、它离台面多高（接触影 + 环境影）、
      // 它是凸起还是凹陷（surface vs well）。
      surface1: 'var(--iv-surface-1)',
      surface2: 'var(--iv-surface-2)',
      surface3: 'var(--iv-surface-3)',
      /** 凹面：输入框、页签槽、电平表底。 */
      well: 'var(--iv-well)',
      inset: 'var(--iv-inset)',
      edge: 'var(--iv-edge)',
      hi: 'var(--iv-hi)',
      hiSoft: 'var(--iv-hi-soft)',
      lo: 'var(--iv-lo)',
      elev1: 'var(--iv-elev-1)',
      elev2: 'var(--iv-elev-2)',
      elev3: 'var(--iv-elev-3)',
      elev4: 'var(--iv-elev-4)',
      elevStage: 'var(--iv-elev-stage)',
      /** 主按钮的三段：上亮面、下暗面、字色。 */
      primaryTop: 'var(--iv-primary-top)',
      primaryBottom: 'var(--iv-primary-bottom)',
      primaryText: 'var(--iv-primary-text)',
      primaryShadow: 'var(--iv-primary-shadow)',
      /** 磨砂（页头压在内容上时用它，才有"层"）。 */
      glass: 'var(--iv-glass)',
      vignette: 'var(--iv-vignette)',
      accentWash: 'var(--iv-accent-wash)',
      ring: 'var(--iv-ring)',
    }

    /**
     * 语气色（tone）：一组「同色不同浓度」的颜色。
     *
     * 徽章、清单序号、提示条都要「同一种颜色配三种浓度」——
     * 文字色、描边色、底色。以前是拿十六进制拼 `${color}55`，
     * 换成 CSS 变量后那种拼法就不成立了（`var(--x)55` 不是合法颜色），
     * 所以每种语气在两套主题下都各配齐三样。
     */
    const TONES = {
      faint: { text: 'var(--iv-tone-faint-text)', edge: 'var(--iv-tone-faint-edge)', wash: 'var(--iv-tone-faint-wash)' },
      amber: { text: 'var(--iv-tone-amber-text)', edge: 'var(--iv-tone-amber-edge)', wash: 'var(--iv-tone-amber-wash)' },
      jade: { text: 'var(--iv-tone-jade-text)', edge: 'var(--iv-tone-jade-edge)', wash: 'var(--iv-tone-jade-wash)' },
      tally: {
        text: 'var(--iv-tone-tally-text)',
        edge: 'var(--iv-tone-tally-edge)',
        wash: 'var(--iv-tone-tally-wash)',
        glow: 'var(--iv-tone-tally-glow)',
      },
    }

    /**
     * 两套主题。
     *
     * **暗色**是原来的样子：墨底、骨白字。
     * **亮色**是纸面：卷宗本来就是纸，这套底色让「归档」那部分更像纸。
     *
     * 亮色下的强调色都**压深了一档**——同一个色相在白底上太浅，
     * 文字对比度会掉到读不清。
     */
    const THEMES = {
      // ── 素墨（暗色）──────────────────────────────────────────────────
      // 参考 dsh-media-desk 的做法：**不靠彩色取胜**。底是中性墨，
      // 只有极淡的环境光（蓝/粉/绿，2% 量级），强调色只在必要时出现。
      // 主按钮是高对比中性色（骨白），不是绿——绿按钮会立刻变成"后台"。
      dark: {
        '--iv-ink900': '#05070A',
        '--iv-ink850': '#080B0F',
        '--iv-ink800': '#0F1319',
        '--iv-ink750': '#161B22',
        '--iv-ink700': '#1E242D',
        // ── 表面：光从上方来 ────────────────────────────────────────────
        //
        // 一层表面要有三样东西才「立」得起来：
        //   ① **薄渐变**：顶部亮一点、底部暗一点（受光面 + 背光面）；
        //   ② **顶边高光**：`inset 0 1px 0 var(--iv-hi)`，像铣出来的倒角；
        //   ③ **两层影**：1–2px 的接触影 + 大模糊负扩散的环境影。
        // 少任何一样，它都只是一块贴着边框的色块——也就是「单薄的纸」。
        // 表面 = 高光带（左上斜扫）+ 竖向受光渐变 + 底色。
        // 中间那层斜向高光是**镜面反射**：它让"平的色块"变成"有涂层的表面"。
        '--iv-surface-1': 'linear-gradient(112deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.014) 26%, rgba(255,255,255,0) 48%), linear-gradient(178deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.05) 8%, rgba(255,255,255,0.008) 34%, rgba(2,4,9,0.28) 100%), #171D25',
        '--iv-surface-2': 'linear-gradient(112deg, rgba(255,255,255,0.075) 0%, rgba(255,255,255,0.018) 26%, rgba(255,255,255,0) 48%), linear-gradient(178deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.062) 8%, rgba(255,255,255,0.012) 32%, rgba(2,4,9,0.32) 100%), #1C232C',
        '--iv-surface-3': 'linear-gradient(112deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0) 34%), linear-gradient(178deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0) 22%), #080B0F',
        // 凹面：输入框、页签槽、电平表底。**凸 + 凹同时存在**，层次才可信。
        '--iv-well': 'linear-gradient(180deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.26) 100%), #080C10',
        '--iv-inset': 'inset 0 1px 0 rgba(0,0,0,0.55), inset 0 2px 7px rgba(0,0,0,0.62), inset 0 0 0 1px rgba(0,0,0,0.45), inset 0 -1px 0 rgba(255,255,255,0.045)',
        '--iv-hi': 'rgba(255,255,255,0.14)',
        '--iv-hi-soft': 'rgba(255,255,255,0.07)',
        '--iv-lo': 'rgba(2,4,9,0.58)',
        '--iv-edge': 'inset 0 1px 0 var(--iv-hi), inset 0 -1px 0 var(--iv-lo)',
        // 四级 elevation：contact（接触影）+ seam（外缝）+ ambient（环境影）。
        // 影是**蓝黑**的（rgba(2,4,9)）：真实场景里影由天光补色，纯黑影会显得像脏。
        //
        // **暗色下环境影要收着。** 页面底本身就是近黑（#04060A→#06080D），
        // 再叠一层 alpha≈1 的黑影，卡片下方那片区域会从「有层次」变成
        // 「一块糊住内容的黑」（底部的按钮与速记字被压得几乎看不见）。
        // 现在：接触影与外缝照旧，环境影的 alpha 收到 0.5–0.8、半径缩一档——
        // 四级**仍然分得开**（alpha 递增 + 半径递增），但不再吃掉内容。
        '--iv-elev-1': 'inset 0 1px 0 var(--iv-hi), inset 1px 0 0 rgba(255,255,255,0.025), inset 0 -1px 0 rgba(2,4,9,0.45), inset 0 -16px 24px -20px rgba(2,4,9,0.75), 0 1px 2px rgba(2,4,9,0.62), 0 0 0 1px rgba(2,4,9,0.50), 0 16px 34px -20px rgba(2,4,9,0.55)',
        '--iv-elev-2': 'inset 0 1px 0 var(--iv-hi), inset 1px 0 0 rgba(255,255,255,0.03), inset 0 -1px 0 rgba(2,4,9,0.48), inset 0 -16px 24px -20px rgba(2,4,9,0.78), 0 1px 3px rgba(2,4,9,0.68), 0 0 0 1px rgba(2,4,9,0.52), 0 24px 48px -22px rgba(2,4,9,0.66)',
        '--iv-elev-3': 'inset 0 1px 0 var(--iv-hi), inset 1px 0 0 rgba(255,255,255,0.03), inset 0 -1px 0 rgba(2,4,9,0.50), 0 2px 6px rgba(2,4,9,0.70), 0 0 0 1px rgba(2,4,9,0.55), 0 36px 72px -30px rgba(2,4,9,0.74)',
        '--iv-elev-4': 'inset 0 1px 0 var(--iv-hi), inset 1px 0 0 rgba(255,255,255,0.03), 0 2px 8px rgba(2,4,9,0.75), 0 0 0 1px rgba(2,4,9,0.60), 0 52px 96px -40px rgba(2,4,9,0.82)',
        // 舞台专用：比 elev-4 收一点——它下面还压着回答框，影太散会把下一条盖住。
        '--iv-elev-stage': 'inset 0 1px 0 var(--iv-hi), inset 1px 0 0 rgba(255,255,255,0.03), 0 2px 8px rgba(2,4,9,0.72), 0 0 0 1px rgba(2,4,9,0.58), 0 32px 62px -34px rgba(2,4,9,0.60)',
        // 主按钮：**一块被按在台面上的骨白键**。上亮下暗才是实体。
        '--iv-primary-top': '#F4F6F9',
        '--iv-primary-bottom': '#D2D7DE',
        '--iv-primary-text': '#080A0D',
        '--iv-primary-shadow': 'inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(0,0,0,0.22), 0 1px 2px rgba(0,0,0,0.55), 0 10px 22px -14px rgba(0,0,0,0.85)',
        '--iv-glass': 'rgba(7,9,13,0.72)',
        // 暗角：只收四角一点点光。**不许收到底部发暗**——页面底部压着
        // 回答框与速记，暗角一重，那些字就读不出来了（见 elevation 的注释）。
        '--iv-vignette': 'radial-gradient(132% 96% at 50% 2%, rgba(0,0,0,0) 46%, rgba(0,0,0,0.20) 84%, rgba(0,0,0,0.32) 100%)',
        '--iv-rule': 'rgba(255,255,255,0.115)',
        '--iv-rule-soft': 'rgba(255,255,255,0.06)',
        '--iv-bone': '#EBEDF0',
        '--iv-bone-dim': '#A9AFB9',
        '--iv-bone-faint': '#6C737D',
        '--iv-tally': '#E0563F',
        '--iv-amber': '#CDA96F',
        '--iv-jade': '#6FBF9A',
        '--iv-field': '#0A0E13',
        '--iv-on-bone': '#05070A',
        '--iv-stage': '#04060A',
        '--iv-plate-top': '#0E1218',
        '--iv-plate-mid': '#090C11',
        '--iv-plate-low': '#05070B',
        '--iv-cue-top': 'rgba(4,6,10,0)',
        '--iv-cue-mid': 'rgba(4,6,10,0.80)',
        '--iv-cue-low': 'rgba(4,6,10,0.96)',
        '--iv-band': 'rgba(8,10,14,0.94)',
        '--iv-clock': 'rgba(8,11,15,0.66)',
        '--iv-shadow': 'rgba(0,0,0,0.95)',
        '--iv-sheen': 'rgba(255,255,255,0.06)',
        '--iv-fade': 'rgba(5,7,10,0)',
        // 背景：一层中性底 + 三团 2% 的环境光（蓝/粉/绿），缓慢漂移。
        '--iv-bg': 'radial-gradient(52vmax 52vmax at -8% -14%, rgba(150,185,235,0.11), transparent 66%), '
          + 'radial-gradient(46vmax 46vmax at 108% -6%, rgba(225,170,200,0.075), transparent 64%), '
          + 'radial-gradient(50vmax 50vmax at 30% 116%, rgba(150,205,170,0.075), transparent 66%), '
          + 'linear-gradient(180deg, #04060A 0%, #06080D 100%)',
        '--iv-glow-jade': 'rgba(111,191,154,0.22)',
        '--iv-glow-cobalt': 'rgba(127,166,217,0.26)',
        '--iv-accent': '#7FA6D9',
        '--iv-accent-wash': 'rgba(127,166,217,0.12)',
        '--iv-ring': 'rgba(127,166,217,0.34)',
        '--iv-dot': 'rgba(233,235,238,0.09)',
        '--iv-tone-faint-text': '#6C737D',
        '--iv-tone-faint-edge': 'rgba(255,255,255,0.14)',
        '--iv-tone-faint-wash': 'rgba(255,255,255,0.05)',
        '--iv-tone-amber-text': '#CDA96F',
        '--iv-tone-amber-edge': 'rgba(205,169,111,0.30)',
        '--iv-tone-amber-wash': 'rgba(205,169,111,0.08)',
        '--iv-tone-jade-text': '#6FBF9A',
        '--iv-tone-jade-edge': 'rgba(111,191,154,0.30)',
        '--iv-tone-jade-wash': 'rgba(111,191,154,0.08)',
        '--iv-tone-tally-text': '#E0563F',
        '--iv-tone-tally-edge': 'rgba(224,86,63,0.36)',
        '--iv-tone-tally-wash': 'rgba(224,86,63,0.10)',
        '--iv-tone-tally-glow': 'rgba(224,86,63,0.40)',
      },
      // ── 纸白（亮色）──────────────────────────────────────────────────
      // 不是"人民币配色"：中性纸白 + 墨字，蓝灰做链接色；
      // 朱红只留给 REC，琥珀只留给提问，青玉只表示就绪。
      light: {
        '--iv-ink900': '#EEEDE7',
        '--iv-ink850': '#F3F2ED',
        '--iv-ink800': '#FFFFFF',
        '--iv-ink750': '#E9E8E1',
        '--iv-ink700': '#E0DED6',
        // 亮色下的立体感靠**白面 + 灰缝 + 暖影**：纸是白的，缝是灰的，
        // 影要偏暖（纯黑影在暖纸上会发脏）。
        '--iv-surface-1': 'linear-gradient(178deg, #FFFFFF 0%, #FEFDFB 52%, #F8F7F3 100%)',
        '--iv-surface-2': 'linear-gradient(178deg, #FFFFFF 0%, #FCFBF7 58%, #F4F3ED 100%)',
        '--iv-surface-3': 'linear-gradient(178deg, #FDFCF9 0%, #F2F1EA 100%)',
        '--iv-well': 'linear-gradient(180deg, #F1EFE9 0%, #FAF9F6 100%)',
        '--iv-inset': 'inset 0 1px 0 rgba(30,32,38,0.095), inset 0 2px 4px rgba(30,32,38,0.055), inset 0 0 0 1px rgba(30,32,38,0.06), inset 0 -1px 0 rgba(255,255,255,0.85)',
        '--iv-hi': 'rgba(255,255,255,1)',
        '--iv-hi-soft': 'rgba(255,255,255,0.75)',
        '--iv-lo': 'rgba(30,32,38,0.075)',
        '--iv-edge': 'inset 0 1px 0 var(--iv-hi), inset 0 -1px 0 var(--iv-lo)',
        '--iv-elev-1': 'inset 0 1px 0 var(--iv-hi), inset 0 -1px 0 var(--iv-lo), inset 0 -14px 20px -18px rgba(30,32,38,0.10), 0 1px 2px rgba(30,32,38,0.11), 0 0 0 1px rgba(30,32,38,0.045), 0 14px 28px -18px rgba(30,32,38,0.34)',
        '--iv-elev-2': 'inset 0 1px 0 var(--iv-hi), inset 0 -1px 0 var(--iv-lo), inset 0 -14px 20px -18px rgba(30,32,38,0.11), 0 1px 3px rgba(30,32,38,0.14), 0 0 0 1px rgba(30,32,38,0.05), 0 22px 44px -20px rgba(30,32,38,0.40)',
        '--iv-elev-3': 'inset 0 1px 0 var(--iv-hi), inset 0 -1px 0 var(--iv-lo), 0 2px 6px rgba(30,32,38,0.16), 0 0 0 1px rgba(30,32,38,0.05), 0 40px 80px -28px rgba(30,32,38,0.46)',
        '--iv-elev-4': 'inset 0 1px 0 var(--iv-hi), 0 2px 8px rgba(30,32,38,0.18), 0 0 0 1px rgba(30,32,38,0.06), 0 60px 110px -34px rgba(30,32,38,0.52)',
        // 舞台专用：亮色下**不能**用一级大模糊的向下投影——白底会把那团影
        // 读成"脏"，而不是"离桌面有距离"。收成贴身的一小段。
        '--iv-elev-stage': 'inset 0 1px 0 var(--iv-hi), 0 2px 6px rgba(30,32,38,0.16), 0 0 0 1px rgba(30,32,38,0.055), 0 16px 30px -22px rgba(30,32,38,0.36)',
        // 主按钮：亮色下是**一枚墨色键**。
        '--iv-primary-top': '#2E323A',
        '--iv-primary-bottom': '#14171C',
        '--iv-primary-text': '#FBFAF6',
        '--iv-primary-shadow': 'inset 0 1px 0 rgba(255,255,255,0.20), inset 0 -1px 0 rgba(0,0,0,0.35), 0 1px 2px rgba(30,32,38,0.22), 0 10px 20px -14px rgba(30,32,38,0.45)',
        '--iv-glass': 'rgba(244,243,238,0.76)',
        '--iv-vignette': 'radial-gradient(130% 90% at 50% 0%, rgba(30,32,38,0) 46%, rgba(30,32,38,0.055) 100%)',
        '--iv-rule': 'rgba(20,23,28,0.11)',
        '--iv-rule-soft': 'rgba(20,23,28,0.06)',
        '--iv-bone': '#1B1E23',
        '--iv-bone-dim': '#4F555D',
        '--iv-bone-faint': '#82888F',
        '--iv-tally': '#C24A34',
        '--iv-amber': '#8C6A2B',
        '--iv-jade': '#3F7D64',
        '--iv-field': '#FBF9F4',
        '--iv-on-bone': '#FAF9F6',
        // **亮色下的舞台要更深，不是更白。**
        // 纸白的页面里，如果舞台也接近白，视频区就不再是"主位"——它塌成了
        // 页面的一部分。所以亮色的舞台是一块**装裱用的厚卡纸**：比纸深一档、
        // 偏暖的灰，画面（或未接通板）落在它上面才立得住。
        '--iv-stage': '#DFDCD2',
        '--iv-plate-top': '#F0EEE6',
        '--iv-plate-mid': '#E0DDD3',
        '--iv-plate-low': '#CFCCC1',
        '--iv-cue-top': 'rgba(238,237,231,0)',
        '--iv-cue-mid': 'rgba(238,237,231,0.88)',
        '--iv-cue-low': 'rgba(236,235,229,0.97)',
        '--iv-band': 'rgba(247,246,241,0.96)',
        '--iv-clock': 'rgba(255,255,255,0.78)',
        '--iv-shadow': 'rgba(28,30,36,0.18)',
        '--iv-sheen': 'rgba(255,255,255,0.9)',
        '--iv-fade': 'rgba(238,237,231,0)',
        '--iv-bg': 'radial-gradient(50vmax 50vmax at -6% -12%, rgba(150,185,235,0.12), transparent 66%), '
          + 'radial-gradient(46vmax 46vmax at 106% -8%, rgba(225,180,200,0.09), transparent 64%), '
          + 'radial-gradient(48vmax 48vmax at 32% 112%, rgba(160,205,175,0.09), transparent 66%), '
          + 'linear-gradient(180deg, #EEEDE7 0%, #F2F1EB 100%)',
        '--iv-glow-jade': 'rgba(63,125,100,0.18)',
        '--iv-glow-cobalt': 'rgba(59,110,165,0.20)',
        '--iv-accent': '#3B6EA5',
        '--iv-accent-wash': 'rgba(59,110,165,0.10)',
        '--iv-ring': 'rgba(59,110,165,0.30)',
        '--iv-dot': 'rgba(28,31,36,0.11)',
        '--iv-tone-faint-text': '#82888F',
        '--iv-tone-faint-edge': 'rgba(20,23,28,0.14)',
        '--iv-tone-faint-wash': 'rgba(20,23,28,0.045)',
        '--iv-tone-amber-text': '#8C6A2B',
        '--iv-tone-amber-edge': 'rgba(140,106,43,0.30)',
        '--iv-tone-amber-wash': 'rgba(140,106,43,0.08)',
        '--iv-tone-jade-text': '#3F7D64',
        '--iv-tone-jade-edge': 'rgba(63,125,100,0.30)',
        '--iv-tone-jade-wash': 'rgba(63,125,100,0.08)',
        '--iv-tone-tally-text': '#C24A34',
        '--iv-tone-tally-edge': 'rgba(194,74,52,0.40)',
        '--iv-tone-tally-wash': 'rgba(194,74,52,0.10)',
        '--iv-tone-tally-glow': 'rgba(194,74,52,0.35)',
      },
    }
    /** 主题在 localStorage 里的键。存的是用户的**选择**，不是系统设置。 */
    const THEME_KEY = 'dsh-realtime-interview.theme'

    /** 「跟随 DSH 主题」开关的键。开了之后 THEME_KEY 就不再生效。 */
    const THEME_FOLLOW_KEY = 'dsh-realtime-interview.themeFollow'

    /**
     * 读用户上次选的主题。
     *
     * **读不到就用亮色。** 亮色是这一版的主形态：白面 + 灰缝 + 暖影，
     * 层次比暗色更容易读出来；暗色留给喜欢在夜里用的人。
     * localStorage 不可用（隐私模式）时也不能报错，所以整段都包起来。
     */
    function readTheme() {
      try {
        const stored = window.localStorage.getItem(THEME_KEY)
        if (stored === 'light' || stored === 'dark') return stored
      } catch {
        // 读不到就用默认。
      }
      return 'light'
    }

    /** 记住用户选的主题。存不进去也不该拦住切换。 */
    function saveTheme(theme) {
      try {
        window.localStorage.setItem(THEME_KEY, theme)
      } catch {
        // 存不下就算了，这次切换照样生效。
      }
    }

    /** 是否跟随 DSH 主题（默认关：插件有自己的两套配色，不跟宿主抢）。 */
    function readThemeFollow() {
      try {
        return window.localStorage.getItem(THEME_FOLLOW_KEY) === '1'
      } catch {
        return false
      }
    }

    /** 记住「跟随 DSH 主题」的选择。 */
    function saveThemeFollow(follow) {
      try {
        window.localStorage.setItem(THEME_FOLLOW_KEY, follow ? '1' : '0')
      } catch {
        // 存不下就算了，这次切换照样生效。
      }
    }

    /**
     * 宿主现在是亮还是暗。
     *
     * **读的是 `:root` 的 `color-scheme`。** DSH 的主题层在根节点上写
     * `color-scheme: light|dark`（装机包里读实：`@deepseek-ai/dsh-client-ui-theme`
     * 的两套 boot 样式就是这么写的），并且同时把 `body` 底色一起换掉。
     * 所以：先读 `color-scheme`，读不到再按 `body` 底色亮度猜，最后才退回
     * `prefers-color-scheme`——三层兜底，任何一层成都能回答。
     *
     * @returns {'light'|'dark'|undefined}
     */
    function hostColorScheme() {
      if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
      try {
        const root = document.documentElement
        const declared = window.getComputedStyle?.(root)?.colorScheme
        if (declared === 'light' || declared === 'dark') return declared
        if (typeof declared === 'string' && declared.includes('dark')) return 'dark'
        if (typeof declared === 'string' && declared.includes('light')) return 'light'
        // 底色亮度：宿主可能只用 CSS 变量换底，不写 color-scheme。
        const probe = document.body ?? root
        const background = window.getComputedStyle?.(probe)?.backgroundColor ?? ''
        const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(background)
        if (rgb !== null) {
          const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
          const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
          return luminance > 0.5 ? 'light' : 'dark'
        }
      } catch {
        // 读不到就走下面的系统偏好。
      }
      try {
        return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches === true ? 'dark' : 'light'
      } catch {
        return undefined
      }
    }

    /**
     * 盯着宿主主题的变化。
     *
     * **为什么不用定时器。** 每秒读一次 `getComputedStyle` 会逼浏览器做样式
     * 重算，而「空闲时不得重渲染 / 不得掉帧」是这个插件的红线。宿主换主题
     * 的方式只有两种：改根节点的行内样式，或者换 `<head>` 里的样式表——
     * 两件事都能被 `MutationObserver` 抓到，成本几乎为零。
     *
     * @param {(scheme: 'light'|'dark') => void} onChange
     * @returns {() => void} 停止观察
     */
    function watchHostScheme(onChange) {
      if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}
      let frame = 0
      let last
      const read = () => {
        const next = hostColorScheme()
        if (next === undefined || next === last) return
        last = next
        onChange(next)
      }
      read()
      const schedule = () => {
        if (frame !== 0) return
        if (typeof window.requestAnimationFrame === 'function') {
          frame = window.requestAnimationFrame(() => { frame = 0; read() })
        } else {
          frame = window.setTimeout(() => { frame = 0; read() }, 120)
        }
      }
      const disposers = []
      try {
        const media = window.matchMedia?.('(prefers-color-scheme: dark)')
        if (media !== undefined && typeof media.addEventListener === 'function') {
          media.addEventListener('change', schedule)
          disposers.push(() => media.removeEventListener('change', schedule))
        }
      } catch {
        // 有的 WebView 没有 matchMedia：那就只靠 MutationObserver。
      }
      try {
        const Observer = window.MutationObserver
        if (typeof Observer === 'function') {
          const observer = new Observer(schedule)
          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['style', 'class', 'data-theme'],
          })
          if (document.head !== null && document.head !== undefined) {
            observer.observe(document.head, { childList: true, subtree: true, characterData: true })
          }
          disposers.push(() => observer.disconnect())
        }
      } catch {
        // 观察不了就只在挂载时读一次。
      }
      return () => {
        if (frame !== 0) {
          if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(frame)
          else window.clearTimeout(frame)
          frame = 0
        }
        for (const dispose of disposers) dispose()
      }
    }

    /**
     * 三层表面。
     *
     * **为什么做成函数而不是每处手写 boxShadow。** 上一版每张卡片自己拼
     * `0 18px 44px -34px` 这种值，于是页面上有七八种投影——「明明每个都
     * 有阴影，却看起来全都浮在同一个平面上」就是这么来的。收成三档之后，
     * 亮暗两套主题各自定义一次，全部跟着变。
     *
     * 每一档的 boxShadow 里都已经带了**顶边高光 + 底边暗线 + 接触影 + 环境影**，
     * 所以调用方不要再自己加描边或投影，否则层次会被盖掉。
     */
    function surfaceStyle(tone) {
      const raised = tone === 'raised'
      const stage = tone === 'stage'
      return {
        background: stage ? C.surface3 : raised ? C.surface2 : C.surface1,
        border: `1px solid ${stage ? C.ruleSoft : C.rule}`,
        borderRadius: stage ? RADIUS.xl : RADIUS.lg,
        boxShadow: stage ? C.elev3 : raised ? C.elev2 : C.elev1,
      }
    }

    const S = {
      page: {
        display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0,
        // 背景是 **中性底 + 极淡环境光**（见 THEME_CSS 的 ::before 漂移层 + .iv-grid 点阵）。
        backgroundImage: 'var(--iv-bg)', backgroundColor: C.ink900,
        color: C.bone, fontFamily: F.ui, fontSize: TYPE.body.fontSize, lineHeight: TYPE.body.lineHeight,
        WebkitFontSmoothing: 'antialiased', position: 'relative', overflow: 'clip',
        fontVariantNumeric: 'tabular-nums',
      },
      /** `S.space(4)` → 16px；阶梯之外的中间值一律不许出现。 */
      space: step => SPACE[step] ?? step,
      radius: RADIUS,
      type: TYPE,
      font: F,
      surface: surfaceStyle,

      head: {
        display: 'flex', alignItems: 'center', gap: 20, padding: '16px 28px 13px',
        flex: '0 0 auto', position: 'relative', zIndex: 3,
        // 页头与主区上下分栏（内容不从下方穿过），使用高不透明实底替代实时毛玻璃，免去滚动期每帧背景高斯模糊。
        background: 'color-mix(in srgb, var(--iv-ink850) 94%, var(--iv-ink800))',
        borderBottom: `1px solid ${C.ruleSoft}`,
        boxShadow: `0 1px 0 ${C.hiSoft} inset, 0 10px 30px -24px ${C.shadow}`,
      },
      title: { fontFamily: F.display, ...TYPE.display },
      sub: { ...TYPE.sub, color: C.boneFaint, marginTop: 4, letterSpacing: '0.03em' },
      workspace: {
        fontFamily: F.mono, ...TYPE.nano, color: C.boneFaint,
        letterSpacing: '0.06em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      },
      // 页签：**凹槽 + 浮起的滑块**。凹与凸同框，是物理感的来源。
      tabs: {
        display: 'flex', gap: 2, marginLeft: 'auto', padding: 4,
        background: C.well, borderRadius: RADIUS.md,
        border: `1px solid ${C.ruleSoft}`, boxShadow: C.inset,
      },
      tab: (active) => ({
        padding: '6px 16px', borderRadius: RADIUS.sm, cursor: 'pointer', fontSize: TYPE.body.fontSize,
        background: active ? C.surface2 : 'transparent',
        color: active ? C.bone : C.boneDim,
        fontWeight: active ? 600 : 400,
        border: `1px solid ${active ? C.rule : 'transparent'}`,
        boxShadow: active ? C.elev1 : 'none',
        transition: 'background 180ms var(--iv-ease), color 180ms var(--iv-ease), box-shadow 180ms var(--iv-ease)',
        fontFamily: F.ui, letterSpacing: '0.02em', whiteSpace: 'nowrap',
      }),
      body: {
        flex: '1 1 auto', minHeight: 0, display: 'flex',
        // **显式取消层叠上下文（保护旧样式）。**
        // 页签槽/主区曾经被一条 `[data-iv-page] > * { z-index: 1 }` 统一抬过，
        // 于是主区自成层叠上下文，`fixed` 弹窗只能在里面比大小，顶部被页头切掉。
        // 规则已经删了，但「已经插进文档的旧 <style>」在热更新/复用页面里可能还活着；
        // 内联的 `z-index: auto` 优先级更高，能从根上把这层上下文拆掉。
        position: 'relative', zIndex: 'auto',
      },
      // 左栏是**凹进去的侧槽**：右边的内阴影让它读成"面板比里面低一层"。
      rail: {
        width: 244, flex: '0 0 244px', position: 'relative',
        overflowY: 'auto', overscrollBehaviorY: 'contain', padding: '16px 12px',
        background: C.surface3,
        boxShadow: `inset -1px 0 0 ${C.ruleSoft}, inset -18px 0 24px -24px ${C.shadow}`,
      },
      main: {
        flex: '1 1 auto', minWidth: 0, position: 'relative',
        overflowY: 'auto', overscrollBehaviorY: 'contain', padding: '18px 28px 48px',
      },

      card: {
        ...surfaceStyle('plain'),
        padding: '20px 22px',
        marginBottom: 16,
        transition: 'border-color 160ms var(--iv-ease)',
      },
      panel: { ...surfaceStyle('raised'), padding: '16px 18px' },
      stageFrame: { ...surfaceStyle('stage') },
      cardHead: { display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 16, minWidth: 0 },
      eyebrow: {
        fontFamily: F.mono, ...TYPE.meta, color: C.boneFaint, flex: '0 0 auto',
      },
      cardTitle: { fontFamily: F.display, ...TYPE.title, letterSpacing: '0.012em', minWidth: 0 },
      hint: { ...TYPE.sub, color: C.boneFaint },
      /** 一条宁静的提示行——每屏最多两条，且必须说「出路」或「来源」。 */
      quiet: {
        ...TYPE.sub, color: C.boneFaint, display: 'flex', alignItems: 'center', gap: 6,
        padding: '4px 0',
      },
      label: { ...TYPE.meta, color: C.boneFaint, marginBottom: 8, display: 'block' },
      // 输入框是**挖进台面的槽**（凹面 + 内阴影），聚焦时槽里亮起一圈光。
      input: {
        width: '100%', boxSizing: 'border-box', background: C.well, color: C.bone,
        border: `1px solid ${C.ruleSoft}`, borderRadius: RADIUS.md, padding: '9px 12px', fontSize: TYPE.body.fontSize,
        fontFamily: F.ui, outline: 'none', lineHeight: 1.5, boxShadow: C.inset,
        transition: 'border-color 150ms var(--iv-ease), background 150ms var(--iv-ease)',
      },
      textarea: {
        width: '100%', boxSizing: 'border-box', background: C.well, color: C.bone,
        border: `1px solid ${C.ruleSoft}`, borderRadius: RADIUS.md, padding: '13px 14px', fontSize: TYPE.body.fontSize,
        fontFamily: F.ui, outline: 'none', minHeight: 132, resize: 'vertical', lineHeight: 1.8,
        boxShadow: C.inset,
        transition: 'border-color 150ms var(--iv-ease)',
      },
      btn: (kind, disabled) => {
        // **长写边框，不用 `border` 简写。** React 在「上一次渲染是简写、
        // 这一次是 borderColor」时会报一条 style 冲突警告，而「React 警告 0 条」
        // 是这一版的闸门。所以统一成 width/style/color 三件套。
        const base = {
          padding: '8px 15px', borderRadius: RADIUS.md, fontSize: TYPE.body.fontSize,
          cursor: disabled ? 'not-allowed' : 'pointer',
          fontFamily: F.ui, letterSpacing: '0.02em', lineHeight: 1.5,
          transition: 'background 140ms var(--iv-ease), border-color 140ms var(--iv-ease), '
            + 'color 140ms var(--iv-ease), opacity 140ms var(--iv-ease)',
          borderWidth: 1, borderStyle: 'solid', borderColor: C.rule,
          display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap',
        }
        if (kind === 'primary') {
          // **一枚按在台面上的键**：上亮下暗的实体面 + 接触影 + 环境影。
          // 主色仍是高对比中性色（不是绿）——绿按钮会让整页退回"后台"。
          return {
            ...base,
            background: `linear-gradient(180deg, ${C.primaryTop} 0%, ${C.primaryBottom} 100%)`,
            color: C.primaryText, borderColor: C.primaryBottom, fontWeight: 600,
            opacity: disabled ? 0.45 : 1,
            boxShadow: C.primaryShadow,
          }
        }
        if (kind === 'tally') {
          return {
            ...base,
            background: `linear-gradient(180deg, ${TONES.tally.wash} 0%, color-mix(in srgb, ${TONES.tally.wash} 40%, transparent) 100%)`,
            color: C.tally, borderColor: TONES.tally.edge,
            opacity: disabled ? 0.45 : 1,
            boxShadow: `inset 0 1px 0 ${C.hiSoft}, 0 1px 2px ${C.shadow}`,
          }
        }
        // 次级按钮：平时是**一道细缝里的浅浮雕**，悬停才浮起来（见 THEME_CSS）。
        return {
          ...base, background: 'transparent', color: C.boneDim, opacity: disabled ? 0.45 : 1,
          boxShadow: `inset 0 1px 0 ${C.hiSoft}`,
        }
      },
      row: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
      mono: { fontFamily: F.mono },
      pill: (tone) => {
        const colors = TONES[tone] ?? TONES.faint
        return {
          fontFamily: F.mono, fontSize: TYPE.nano.fontSize, padding: '2px 9px', borderRadius: RADIUS.pill,
          border: `1px solid ${colors.edge}`, color: colors.text, background: colors.wash, whiteSpace: 'nowrap',
          letterSpacing: '0.1em', alignSelf: 'flex-start', lineHeight: 1.7, textTransform: 'uppercase',
          boxShadow: `inset 0 1px 0 ${C.hiSoft}`,
        }
      },
      overlay: {
        position: 'fixed', inset: 0, zIndex: 120,
        // 遮罩要**真的压暗**背景：一层浓色 + 一层模糊，弹窗才浮得起来。
        background: 'color-mix(in srgb, var(--iv-ink900) 72%, transparent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
        animation: 'ivFade 160ms var(--iv-ease) both',
        backdropFilter: 'blur(9px) saturate(0.9)',
      },
      modal: {
        width: 'min(460px, 100%)', ...surfaceStyle('stage'),
        padding: '22px 24px',
        boxShadow: C.elev4,
        animation: 'ivRise 220ms var(--iv-ease) both',
      },
    }

    /**
     * 全局样式：只在插件页面里生效（都挂在 `[data-iv-page]` 下）。
     *
     * **"灵"从哪来：** 不是更多颜色，而是极淡的环境光在缓慢漂移、
     * 内容入场有位移、悬停有反馈、点阵给出纵深、三层表面给出层次。
     */
    const THEME_CSS = `
      [data-iv-page] {
        --iv-ease: cubic-bezier(.2,.8,.2,1);
      }
      [data-iv-page] * { box-sizing: border-box; }
      /* 背景氛围层：三团极淡的静态环境光（不做 background-position + blur 逐帧重绘，保证 0 后台重绘与满帧滚动）。 */
      [data-iv-page]::before {
        content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
        background:
          radial-gradient(46% 46% at 18% 12%, color-mix(in srgb, var(--iv-accent) 10%, transparent), transparent 72%),
          radial-gradient(42% 42% at 88% 18%, color-mix(in srgb, var(--iv-tone-tally-text) 5%, transparent), transparent 72%),
          radial-gradient(48% 48% at 42% 96%, color-mix(in srgb, var(--iv-tone-jade-text) 6%, transparent), transparent 72%);
      }
      /* **不要给每个直接子节点 z-index。**
         给了 z-index: 1，主区就变成了一个层叠上下文；弹窗是 fixed + z-index 120，
         但它只会在这个上下文里比大小——于是整块弹窗永远压在页头（z-index: 3）
         下面，顶部标题与按钮被页头切掉。去掉 z-index 后，主区不再自成层叠上下文，
         弹窗才真的浮在页头之上（页头自己的 z-index 写在 S.head 里）。 */
      [data-iv-page] > * { position: relative; }

      /* ── 点阵：科技感来自仪表，不是网格线 ───────────────────────────────
         24px 的点阵，只在页面上半部隐约可见（径向遮罩淡出）。
         它给出纵深与"这块屏是仪表"的暗示，但永远不会抢文字的注意力。 */
      [data-iv-page] .iv-grid {
        position: absolute; inset: 0; z-index: 0; pointer-events: none;
        background-image: radial-gradient(circle, var(--iv-dot) 1px, transparent 1.1px);
        background-size: 24px 24px; background-position: 0 0;
        -webkit-mask-image: radial-gradient(120% 88% at 50% 0%, #000 0%, transparent 72%);
        mask-image: radial-gradient(120% 88% at 50% 0%, #000 0%, transparent 72%);
        opacity: .9;
      }

      /* 暗角：屏幕四角收一点光。它让整块面板读成「一台设备」而不是
         「一张铺开的纸」——但浓度必须低到说不出它在哪儿。 */
      [data-iv-page]::after {
        content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
        background: var(--iv-vignette);
      }

      /* ── 三层表面 ───────────────────────────────────────────────────── */
      [data-iv-page] .iv-s1 { background: var(--iv-surface-1); border: 1px solid var(--iv-rule); box-shadow: var(--iv-elev-1); }
      [data-iv-page] .iv-s2 { background: var(--iv-surface-2); border: 1px solid var(--iv-rule-soft); box-shadow: var(--iv-elev-2); }
      [data-iv-page] .iv-s3 { background: var(--iv-surface-3); border: 1px solid var(--iv-rule-soft); box-shadow: var(--iv-elev-3); }

      /* ── 凹面：输入框 / 页签槽 / 电平表底 ───────────────────────────── */
      [data-iv-page] .iv-well {
        background: var(--iv-well); box-shadow: var(--iv-inset);
        border: 1px solid var(--iv-rule-soft); border-radius: 14px;
      }
      /* 凹槽里的内容（电平柱、进度）不要自己再带阴影。 */
      [data-iv-page] .iv-well > * { position: relative; }

      /* ── 动效 ───────────────────────────────────────────────────────── */
      /* 入场用 backwards 而不是 both：动画结束后不保留样式，
         否则 keyframe 里的 "transform: none" 会把悬停的位移压掉。 */
      [data-iv-page] .iv-enter { animation: ivRise 320ms var(--iv-ease) backwards; animation-delay: calc(var(--iv-i, 0) * 40ms); }
      /* 可关注的卡片与按钮：悬停只做轻量的描边/底色过渡，不在滚动掠过指针时做多层大阴影补间或 translateY 抖动。 */
      [data-iv-page] .iv-lift { transition: border-color 160ms var(--iv-ease); }
      [data-iv-page] .iv-lift:hover { border-color: var(--iv-rule); }
      [data-iv-page] button { transition: background 140ms var(--iv-ease), border-color 140ms var(--iv-ease), color 140ms var(--iv-ease), opacity 140ms var(--iv-ease); }
      [data-iv-page] button:active {
        transform: scale(0.99);
        box-shadow: inset 0 2px 5px rgba(0,0,0,0.35) !important;
      }
      [data-iv-page] button:disabled { transform: none; }
      [data-iv-page] button:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--iv-ring) !important; }
      [data-iv-page] .iv-ghost { opacity: 0; transition: opacity 160ms var(--iv-ease); }
      [data-iv-page] .iv-row:hover .iv-ghost, [data-iv-page] .iv-ghost:focus-visible { opacity: 1; }
      /* 聚焦：槽里的内阴影**保留**，外面再套一圈光。只剩光圈会把"凹"丢掉。 */
      [data-iv-page] input:focus, [data-iv-page] textarea:focus, [data-iv-page] select:focus {
        border-color: var(--iv-accent) !important;
        box-shadow: var(--iv-inset), 0 0 0 3px var(--iv-ring) !important;
      }
      [data-iv-page] ::selection { background: var(--iv-accent-wash); }
      [data-iv-page] ::-webkit-scrollbar { width: 10px; height: 10px; }
      [data-iv-page] ::-webkit-scrollbar-track { background: transparent; }
      [data-iv-page] ::-webkit-scrollbar-thumb { background: var(--iv-rule); border-radius: 999px; border: 3px solid transparent; background-clip: content-box; }
      [data-iv-page] ::-webkit-scrollbar-thumb:hover { background: var(--iv-bone-faint); background-clip: content-box; }

      /* ── 仪表语言 ───────────────────────────────────────────────────── */
      /* 等宽数字：计时、计数、字数对齐着看。 */
      [data-iv-page] .iv-nums { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }
      /* 细分隔线：中间亮、两头淡——像一条被光扫过的缝，不是一条实线。 */
      [data-iv-page] .iv-hairline {
        height: 1px; width: 100%;
        background: linear-gradient(90deg, transparent, var(--iv-rule) 18%, var(--iv-rule) 82%, transparent);
      }
      /* 眉标前的一颗小灯：让「01 / 02」这种序号看起来像刻度而不是文字。 */
      [data-iv-page] .iv-tick::before {
        content: ''; display: inline-block; width: 4px; height: 4px; border-radius: 1px;
        background: currentColor; opacity: .55; margin-right: 8px; vertical-align: 2px;
      }

      /* 舞台：内阴影 + 右上角一点冷光，让"空画面"也有纵深。 */
      [data-iv-page] [data-iv-stage]::after {
        content: ''; position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
        box-shadow: inset 0 0 90px 24px color-mix(in srgb, var(--iv-stage) 70%, transparent);
        background: radial-gradient(70% 55% at 78% -8%, color-mix(in srgb, var(--iv-accent) 9%, transparent), transparent 62%);
      }
      /* 舞台是这一页最高的东西：一级专门的 elevation + 一圈内倒角。 */
      [data-iv-page] [data-iv-stage] {
        box-shadow: var(--iv-elev-stage), inset 0 0 0 1px color-mix(in srgb, var(--iv-bone) 8%, transparent) !important;
      }
      /* 未接通板：极淡的点阵，给"场"而不是"一块黑"。 */
      [data-iv-page] [data-iv-plate]::before {
        content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .5;
        background-image: radial-gradient(circle, color-mix(in srgb, var(--iv-bone) 10%, transparent) 1px, transparent 1.2px);
        background-size: 26px 26px;
      }
      /* 呼吸：未接通时的环、REC 灯。6s，慢到不惹眼。 */
      @keyframes ivBreathe { 0%, 100% { opacity: .45 } 50% { opacity: .85 } }
      [data-iv-page] .iv-breathe { animation: ivBreathe 6s ease-in-out infinite; }

      @keyframes ivFade { from { opacity: 0 } to { opacity: 1 } }
      @keyframes ivRise { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
      /* 提醒条：从页头下缘**落**下来（不是撑开一条），退场只做淡出。 */
      @keyframes ivToastIn {
        from { opacity: 0; transform: translateY(-10px) scale(0.985); }
        to { opacity: 1; transform: none; }
      }
      @keyframes ivShimmer { to { background-position: -220% 0; } }
      .iv-shimmer {
        background: linear-gradient(100deg, var(--iv-bone-faint) 30%, var(--iv-bone) 50%, var(--iv-bone-faint) 70%);
        background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
        animation: ivShimmer 1.6s linear infinite;
      }
      /* 等助手返回：一圈很淡的旋转环。只在真有等待时出现，**不是装饰**。 */
      @keyframes ivSpin { to { transform: rotate(360deg); } }
      [data-iv-page] .iv-spin { animation: ivSpin 1.1s linear infinite; }
      @media (prefers-reduced-motion: reduce) {
        [data-iv-page] *, [data-iv-page] *::before, [data-iv-page] *::after {
          animation-duration: 0.001ms !important; transition-duration: 0.001ms !important;
        }
      }
    `

    /** 把全局样式插进文档一次（重复调用无副作用）。 */
    function injectThemeCss() {
      try {
        if (typeof document === 'undefined') return
        const existing = document.getElementById('dsh-iv-style')
        if (existing !== null) {
          // **内容不同就更新。** 插件被热替换/重挂时，旧的 <style> 还在文档里；
          // 只按 id 判断「已注入」会让旧规则一直生效——弹窗被页头切掉的问题
          // 就可能是这样"修了但没生效"的。
          if (existing.textContent !== THEME_CSS) existing.textContent = THEME_CSS
          return
        }
        const style = document.createElement('style')
        style.id = 'dsh-iv-style'
        style.textContent = THEME_CSS
        document.head.appendChild(style)
      } catch {
        // 注入失败不影响功能：只是少一点悬停与动效。
      }
    }

    // ── api ───────────────────────────────────────────────────────────────
    const API = '/interviewer/api'

    /** Format query object safely across browsers and Node vm sandboxes. */
    function formatQuery(query) {
      if (query === undefined || query === null) return ''
      const text = typeof URLSearchParams === 'function'
        ? String(new URLSearchParams(query))
        : Object.entries(query)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
          .join('&')
      return text === '' ? '' : `?${text}`
    }

    /** Read one JSON resource. */
    async function apiGet(resource, query, options = {}) {
      const search = formatQuery(query)
      const response = await fetch(`${API}/${resource}${search}`, {
        credentials: 'same-origin',
        ...(options?.signal !== undefined ? { signal: options.signal } : {}),
      })
      const body = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }))
      if (!body.ok) throw new Error(body.error ?? `HTTP ${response.status}`)
      return body.data
    }

    /** Post one JSON action. */
    async function apiPost(resource, body, options = {}) {
      const response = await fetch(`${API}/${resource}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
        ...(options?.signal !== undefined ? { signal: options.signal } : {}),
      })
      const payload = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }))
      if (!payload.ok) throw new Error(payload.error ?? `HTTP ${response.status}`)
      return payload.data
    }

    /** Read a file as base64 (without the data-url prefix). */
    function readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('文件读不出来'))
        reader.onload = () => {
          const result = String(reader.result ?? '')
          const comma = result.indexOf(',')
          resolve(comma >= 0 ? result.slice(comma + 1) : result)
        }
        reader.readAsDataURL(file)
      })
    }

    /** Read a blob as base64 (without the data-url prefix). */
    function blobToBase64(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('读不出来'))
        reader.onload = () => {
          const result = String(reader.result ?? '')
          const comma = result.indexOf(',')
          resolve(comma >= 0 ? result.slice(comma + 1) : result)
        }
        reader.readAsDataURL(blob)
      })
    }

    /** Read raw bytes as base64 (no data-url wrapper). */
    function bufferToBase64(buffer) {
      const bytes = new Uint8Array(buffer)
      let binary = ''
      const step = 0x8000
      for (let index = 0; index < bytes.length; index += step) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, index + step))
      }
      return btoa(binary)
    }

    /**
     * 抗混叠重采样：降采样时先做零相位盒式均值低通，再按连续坐标线性插值。
     *
     * 直接 `Math.floor(index * ratio)` 抽点会把 8 kHz 以上的高频能量折叠进语音频带
     * （擦音/齿音混叠失真），且在 44.1 kHz → 16 kHz 非整数倍率下引入周期性相位抖动。
     *
     * @param {Float32Array} samples
     * @param {number} fromRate
     * @param {number} [toRate]
     * @returns {Float32Array}
     */
    function resampleFloat32(samples, fromRate, toRate = 16000) {
      if (!(samples instanceof Float32Array) || samples.length === 0) return new Float32Array(0)
      if (!Number.isFinite(fromRate) || fromRate <= 0 || fromRate === toRate) return samples
      const srcLength = samples.length
      const ratio = fromRate / toRate
      const outLength = Math.max(1, Math.floor(srcLength / ratio))

      let filtered = samples
      if (ratio > 1) {
        const kernel = Math.max(2, Math.round(ratio))
        const halfLeft = Math.floor((kernel - 1) / 2)
        const halfRight = kernel - 1 - halfLeft
        filtered = new Float32Array(srcLength)
        let windowSum = 0
        let lo = 0
        let hi = -1
        for (let index = 0; index < srcLength; index += 1) {
          const targetLo = Math.max(0, index - halfLeft)
          const targetHi = Math.min(srcLength - 1, index + halfRight)
          while (hi < targetHi) {
            hi += 1
            windowSum += samples[hi]
          }
          while (lo < targetLo) {
            windowSum -= samples[lo]
            lo += 1
          }
          filtered[index] = windowSum / (hi - lo + 1)
        }
      }

      const output = new Float32Array(outLength)
      for (let index = 0; index < outLength; index += 1) {
        const pos = Math.min(srcLength - 1, index * ratio)
        const i0 = Math.floor(pos)
        const i1 = Math.min(srcLength - 1, i0 + 1)
        const frac = pos - i0
        output[index] = filtered[i0] * (1 - frac) + filtered[i1] * frac
      }
      return output
    }

    /**
     * Decode a recording into 16 kHz mono float samples.
     *
     * **为什么必须转码。** 浏览器只会录 webm/opus，而主流识别服务
     * （MiniMax、Whisper 兼容接口）要 wav/aiff/flac/m4a/mp3/aac/opus/ogg——
     * **webm 不在其中**。不解码就上传，服务端会直接 400。
     *
     * @param {ArrayBuffer} arrayBuffer
     * @returns {Promise<{samples: Float32Array, sampleRate: number}>}
     */
    function decodeToMono16k(arrayBuffer) {
      const Ctor = window.AudioContext ?? window.webkitAudioContext
      if (Ctor === undefined) {
        return Promise.reject(new Error('这个环境没有 AudioContext，无法转码'))
      }
      return new Promise((resolve, reject) => {
        let context
        try {
          context = new Ctor({ sampleRate: 16000 })
        } catch {
          context = new Ctor()
        }
        context.decodeAudioData(arrayBuffer, buffer => {
          try {
            const channels = Math.max(1, buffer.numberOfChannels)
            let rawMono
            if (channels === 1) {
              rawMono = new Float32Array(buffer.getChannelData(0))
            } else {
              rawMono = new Float32Array(buffer.length)
              for (let channel = 0; channel < channels; channel += 1) {
                const channelData = buffer.getChannelData(channel)
                for (let index = 0; index < buffer.length; index += 1) {
                  rawMono[index] += channelData[index]
                }
              }
              const inv = 1 / channels
              for (let index = 0; index < buffer.length; index += 1) {
                rawMono[index] *= inv
              }
            }
            const mono = resampleFloat32(rawMono, buffer.sampleRate, 16000)
            context.close().catch(() => {})
            resolve({ samples: mono, sampleRate: 16000 })
          } catch (error) {
            context.close().catch(() => {})
            reject(error instanceof Error ? error : new Error(String(error)))
          }
        }, error => {
          context.close().catch(() => {})
          reject(new Error(`音频解码失败：${error && error.message ? error.message : String(error)}`))
        })
      })
    }

    /**
     * Encode mono float samples as 16-bit PCM WAV.
     *
     * @param {Float32Array} samples
     * @param {number} sampleRate
     * @returns {ArrayBuffer}
     */
    function encodeWav(samples, sampleRate) {
      const buffer = new ArrayBuffer(44 + samples.length * 2)
      const view = new DataView(buffer)
      const writeString = (offset, text) => {
        for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index))
      }
      writeString(0, 'RIFF')
      view.setUint32(4, 36 + samples.length * 2, true)
      writeString(8, 'WAVE')
      writeString(12, 'fmt ')
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, 1, true)
      view.setUint32(24, sampleRate, true)
      view.setUint32(28, sampleRate * 2, true)
      view.setUint16(32, 2, true)
      view.setUint16(34, 16, true)
      writeString(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      let offset = 44
      for (let index = 0; index < samples.length; index += 1, offset += 2) {
        const sample = Math.max(-1, Math.min(1, samples[index]))
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      }
      return buffer
    }

    /** Format a duration in milliseconds as `mm:ss`. */
    function formatClock(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const minutes = Math.floor(total / 60)
      const seconds = total % 60
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    }

    /**
     * Format a byte count with a unit a human reads.
     *
     * 录像动辄几 GB——写成「10240 KiB」没人读得下去。
     */
    function formatBytes(bytes) {
      const value = Number(bytes ?? 0)
      if (!Number.isFinite(value) || value <= 0) return '0 B'
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KiB`
      if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MiB`
      return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GiB`
    }

    /** Format a timestamp as a local clock string. */
    function formatTime(ts) {
      const date = new Date(ts)
      const pad = value => String(value).padStart(2, '0')
      return `${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    /**
     * 新建一场面试时的**占位元信息**。
     *
     * 必须与 Host 的 `defaultIdentity()` 保持一致：`新建公司 2026-11-17`
     * 这类值不是真名字，而是「还没填」。列表分组、简历入库命名、
     * 行的第二行小字都当它没有——不然「新建公司」会变成一个组名。
     */
    const STUB_COMPANY = /^新建公司 \d{4}-\d{2}-\d{2}$/
    const STUB_POSITION = /^新建岗位 \d{4}-\d{2}-\d{2}$/
    const STUB_TITLE = /^(?:面试 \d{4}-\d{2}-\d{2}|新建公司 \d{4}-\d{2}-\d{2} · 新建岗位 \d{4}-\d{2}-\d{2})$/

    function isPlaceholderCompany(value) {
      return STUB_COMPANY.test(String(value ?? '').trim())
    }

    function isPlaceholderPosition(value) {
      return STUB_POSITION.test(String(value ?? '').trim())
    }

    function isPlaceholderTitle(value) {
      return STUB_TITLE.test(String(value ?? '').trim())
    }

    /**
     * The monogram of a session title, for the no-signal plate.
     *
     * 中文标题不能按「首字母」处理——「字节 · 高级后端工程师」取首字母会得到
     * 「字高」，那是两个没意义的字。中文取**第一段的前两个字**，
     * 英文才取首字母。
     */
    function initialsOf(title) {
      const text = String(title ?? '').trim()
      if (text === '') return '—'
      const first = text.split(/[·・,，/]/)[0].trim()
      if (first === '') return text.slice(0, 2)
      if (/[\u4e00-\u9fff\u3040-\u30ff]/.test(first)) return first.slice(0, 2)
      const words = first.split(/\s+/).filter(word => word !== '')
      if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase()
      return first.slice(0, 2).toUpperCase()
    }

    // ── hooks ─────────────────────────────────────────────────────────────

    /**
     * Poll one async function on an interval.
     *
     * **没有变化就不要 setState。** 面板在面试中每 1.5 秒轮询一次；
     * 每次都 setState 意味着整个面板（可能包含几百行转录）重建一次——
     * 这正是「插件让 DSH 卡顿」最常见的来源。所以 loader 的结果里带一个
     * `revision`（或任何能表示"内容没变"的指纹）时，相同就跳过更新。
     *
     * @param {() => Promise<any>} loader
     * @param {number|null} intervalMs `null` pauses the poll
     * @param {any[]} deps
     * @param {(value: any) => string|undefined} revisionOf extracts the fingerprint
     */
    function usePoll(loader, intervalMs, deps, revisionOf) {
      const [data, setData] = useState(undefined)
      const [error, setError] = useState(undefined)
      const loaderRef = useRef(loader)
      loaderRef.current = loader
      const revisionOfRef = useRef(revisionOf)
      revisionOfRef.current = revisionOf
      const revisionRef = useRef(undefined)
      const errorRef = useRef(undefined)
      const generationRef = useRef(0)
      const inFlightRef = useRef(undefined)
      const queuedRef = useRef(undefined)

      const run = useCallback(async (isManual = true) => {
        const generation = generationRef.current
        if (inFlightRef.current !== undefined && inFlightRef.current.generation === generation) {
          // 轮询定时器遇到在途请求直接单飞跳过；手动 refresh 仅排一次尾随刷新，防并发堆叠。
          if (!isManual) return inFlightRef.current.promise
          if (queuedRef.current === undefined) {
            let resolveQueued
            const promise = new Promise(resolve => { resolveQueued = resolve })
            queuedRef.current = { promise, resolve: resolveQueued }
          }
          return queuedRef.current.promise
        }
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        const promise = (async () => {
          try {
            const value = await loaderRef.current(controller?.signal)
            if (generation !== generationRef.current || controller?.signal?.aborted) return
            const revFn = revisionOfRef.current
            if (typeof revFn === 'function') {
              const next = revFn(value)
              const previous = revisionRef.current
              revisionRef.current = next
              if (next !== undefined && previous !== undefined && next === previous) {
                if (errorRef.current !== undefined) {
                  errorRef.current = undefined
                  setError(undefined)
                }
                return
              }
            }
            setData(value)
            if (errorRef.current !== undefined) {
              errorRef.current = undefined
              setError(undefined)
            }
          } catch (failure) {
            if (generation !== generationRef.current || controller?.signal?.aborted) return
            if (failure?.name === 'AbortError') return
            const message = failure instanceof Error ? failure.message : String(failure)
            errorRef.current = message
            setError(message)
          } finally {
            if (inFlightRef.current?.promise === promise) {
              inFlightRef.current = undefined
            }
            if (generation === generationRef.current && queuedRef.current !== undefined) {
              const queued = queuedRef.current
              queuedRef.current = undefined
              void run(false).finally(() => queued.resolve())
            }
          }
        })()
        inFlightRef.current = { generation, controller, promise }
        return promise
      }, deps ?? [])

      const refresh = useCallback(() => run(true), [run])

      useEffect(() => {
        // 切换依赖（如 sessionId）时立刻递增请求代数、重置 revisionRef 并中止在途旧会话请求。
        generationRef.current += 1
        revisionRef.current = undefined
        if (queuedRef.current !== undefined) {
          queuedRef.current.resolve()
          queuedRef.current = undefined
        }
        if (inFlightRef.current !== undefined) {
          try { inFlightRef.current.controller?.abort() } catch { /* 已中止 */ }
          inFlightRef.current = undefined
        }
        void run(false)
        return () => {
          generationRef.current += 1
          revisionRef.current = undefined
          if (queuedRef.current !== undefined) {
            queuedRef.current.resolve()
            queuedRef.current = undefined
          }
          if (inFlightRef.current !== undefined) {
            try { inFlightRef.current.controller?.abort() } catch { /* 已中止 */ }
            inFlightRef.current = undefined
          }
        }
      }, [run])

      useEffect(() => {
        if (intervalMs === null || intervalMs === undefined) return undefined
        const timer = setInterval(() => { void run(false) }, intervalMs)
        return () => clearInterval(timer)
      }, [run, intervalMs])

      return { data, error, refresh }
    }

    /**
     * 量一个容器的实际宽度，并随它变化更新。
     *
     * **为什么必须量容器，而不是看屏幕。**
     * 这个面板是**被塞进别人家应用**的一块：桌面版 DSH 里它能分到 1200px，
     * 网页版 DSH 的侧栏里可能只有 250px。两种宽度下「一套固定布局」必然
     * 有一边是坏的——之前就坏在这里：右栏写死 396px 且不许收缩，
     * 容器一窄，**舞台被压成 0 宽**，用户连「申请摄像头」都点不到。
     *
     * 所以布局必须**按容器实际宽度换挡**。
     *
     * @returns {[React.RefObject<HTMLElement>, number]} ref 与宽度（px）
     */
    function useContainerWidth() {
      const ref = useRef(null)
      const [width, setWidth] = useState(0)
      useEffect(() => {
        const element = ref.current
        if (element === null || element === undefined) return undefined
        const update = () => {
          const next = element.getBoundingClientRect().width
          // 差不到 1px 就不动 state：ResizeObserver 在布局没变时也会回调，
          // 无脑 setState 会让「空闲时零重渲染」的红线破掉。
          setWidth(previous => (Math.abs(previous - next) < 1 ? previous : next))
        }
        update()
        if (typeof ResizeObserver === 'undefined') return undefined
        const observer = new ResizeObserver(update)
        observer.observe(element)
        return () => observer.disconnect()
      }, [])
      return [ref, width]
    }

    /**
     * `requestAnimationFrame` / `cancelAnimationFrame` 的安全包装。
     *
     * 有些宿主环境（测试沙箱、某些内嵌 WebView）没有这两个函数——
     * 裸调用会直接抛 ReferenceError，把整个面板挂掉。音量条失败
     * 不该影响面试本身，所以这里做存在性检查。
     */
    function requestFrame(callback) {
      if (typeof requestAnimationFrame !== 'function') return 0
      return requestAnimationFrame(callback)
    }

    /** @see requestFrame */
    function cancelFrame(handle) {
      if (typeof cancelAnimationFrame !== 'function') return
      cancelAnimationFrame(handle)
    }

    /**
     * 这个界面是不是跑在 **DSH 桌面端**（Electron）里。
     *
     * **为什么必须分清。** 桌面端宿主自己管权限：它的权限处理器只放行
     * 「mediaTypes 恰好是 ['audio']」的请求，摄像头会被**直接拒掉**，
     * 而且连系统窗口都不弹——用户看到的只是「被拒绝」，却在系统设置里
     * 找不到任何能改的地方。浏览器里则是操作系统/浏览器弹窗，去了设置
     * 就能改。同一个「拿不到摄像头」，两边的出路完全相反：
     * 说错一句，就等于让用户白跑一趟系统设置。
     *
     * 桌面端的应用页协议是 `dsh-app://app`；Electron 的 UA 里也带
     * `Electron`。两个都认，认不出就当普通浏览器处理（保守地说
     * 「去系统设置放行」，不会把人引到死路上）。
     */
    function inDesktopHost() {
      try {
        if (typeof location !== 'undefined' && location.protocol === 'dsh-app:') return true
        if (typeof navigator !== 'undefined' && /electron/i.test(navigator.userAgent ?? '')) return true
      } catch {
        // 取不到就当普通浏览器。
      }
      return false
    }

    /**
     * Camera + microphone, with a **主动授权** path.
     *
     * 拿不到权限是常事（没设备、系统关掉了、被拒过）。所以这里的契约是：
     *
     *   - 先按「摄像头+麦克风一起申请」的老路走一次——普通浏览器里
     *     这样只弹一次窗；
     *   - 被拒了再**分开**申请一次，分清**是哪一半**被挡：麦克风没有
     *     和摄像头没有，出路完全不一样；
     *   - 分清「没设备」「被占用」「页面不安全」「被拒绝」四种原因——
     *     它们的出路也完全不一样；
     *   - **说清楚是宿主挡的，还是系统挡的。** 这两件事看着像，
     *     但修的地方不同（见 `inDesktopHost`）。
     */
    // ── media registry（面试间保护用）──────────────────────────────────────
    //
    // 面板要回答「现在有没有摄像头 / 麦克风开着」。这两个 hook 各自管自己的
    // state，父组件拿不到；所以在这里登记一份**只读标记**，供「离开面试间」
    // 的确认弹窗与兜底清理使用。它不持有任何业务状态——真正的 state 还在
    // 各自的 hook 里，这里只是"当前有没有设备被占用"。
    //
    // **登记的是「所有」流，不只是当前那一条。**
    //
    // 为什么：申请设备的过程里可能拿到过**好几条**流。权限从「未决」变成
    // 「已放行」时，`navigator.permissions` 会推一个事件，插件据此自动重连
    // （见 `watch()`）——而那次重连可能和正在进行的申请撞在一起，两条链各自
    // 拿了一条流。最后只有**最后一条**被留在 `streamRef` 里，其余几条没人
    // 负责关：摄像头指示灯于是一直亮着，而界面上画面早就没了。
    //
    // 所以这里记的是一个**集合**，释放时逐条关。
    const mediaRegistry = { streams: new Set(), hostActive: false, hostStop: undefined }

    /**
     * 现在有没有设备被占用。
     *
     * **按「轨是不是还活着」判断，不按集合非空。**
     * 已经关掉的流还留在集合里（关掉不等于从集合里消失），
     * 按非空判断会让「离开面试间」的确认弹窗一直弹——设备明明已经放手了。
     */
    function mediaInUse() {
      let live = false
      for (const stream of mediaRegistry.streams) {
        try {
          if (stream.getTracks().some(track => track.readyState === 'live')) {
            live = true
            break
          }
        } catch { /* 流已经没了 */ }
      }
      return {
        any: live || mediaRegistry.hostActive,
        stream: live,
        hostCamera: mediaRegistry.hostActive,
      }
    }

    /**
     * 不论用户从哪条路离开，都把设备放掉。
     *
     * **这是兜底，不是主路径。** 正常离开会先弹确认框；只有用户确认
     * （或面板被宿主卸载）时才走到这里。设备没释放是最糟的结局——
     * 摄像头指示灯一直亮着，用户会以为插件在偷看。
     *
     * **要关的是集合里的每一条流**，不是「当前那一条」。
     */
    async function releaseAllMedia() {
      const streams = [...mediaRegistry.streams]
      mediaRegistry.streams.clear()
      for (const stream of streams) {
        try {
          for (const track of stream.getTracks()) track.stop()
        } catch { /* 已经停了 */ }
      }
      const hostStop = mediaRegistry.hostStop
      mediaRegistry.hostActive = false
      mediaRegistry.hostStop = undefined
      if (typeof hostStop === 'function') {
        try { await hostStop() } catch { /* 宿主重启时会释放 */ }
      }
    }

    function useMedia() {
      const [stream, setStream] = useState(undefined)
      const [error, setError] = useState(undefined)
      const [permission, setPermission] = useState({ camera: 'unknown', microphone: 'unknown' })
      const [busy, setBusy] = useState(false)
      const audioRef = useRef(undefined)
      const levelRef = useRef(0)
      const streamRef = useRef(undefined)
      const watchersRef = useRef([])
      const watchEpochRef = useRef(0)
      const mountedRef = useRef(true)
      /**
       * **正在进行的申请。**
       *
       * 同一时刻只允许一条申请链在跑，并发调用复用同一个 Promise，
       * 只申请一次、只留下一条流。
       */
      const pendingRef = useRef(undefined)

      /** 把一条流登记到全局 registry（面试间保护用）。 */
      const own = useCallback(acquired => {
        if (acquired === undefined) return
        mediaRegistry.streams.add(acquired)
      }, [])

      /**
       * 关掉**所有**登记过的流，并清空登记。
       *
       * 「所有」是这一版修的关键：只关 `streamRef` 那一条，
       * 申请过程中漏下的那几条会一直占着设备。
       */
      const releaseOwned = useCallback(() => {
        for (const acquired of mediaRegistry.streams) {
          try {
            for (const track of acquired.getTracks()) track.stop()
          } catch { /* 已经停了 */ }
        }
        mediaRegistry.streams.clear()
      }, [])

      /** 关闭并释放硬件 AudioContext，防止暂停/继续循环泄漏音频上下文。 */
      const closeAudioMeter = useCallback(() => {
        levelRef.current = 0
        const audio = audioRef.current
        audioRef.current = undefined
        if (audio !== undefined) {
          try { audio.source?.disconnect() } catch { /* 已断开 */ }
          try { audio.context.close().catch(() => {}) } catch { /* 已关闭 */ }
        }
      }, [])

      /**
       * 非响应式输入电平（0..1），恒定函数引用。
       *
       * 由叶子电平表组件在自己的 rAF 中直接读取并更新子 DOM，
       * 严禁在每帧调用 setState 引发 LiveView 全树 60fps 重渲染。
       */
      const readLevel = useCallback(() => {
        const entry = audioRef.current
        if (entry === undefined) {
          levelRef.current = 0
          return 0
        }
        const { analyser, data } = entry
        analyser.getByteTimeDomainData(data)
        let peak = 0
        for (let index = 0; index < data.length; index += 1) {
          const value = Math.abs(data[index] - 128) / 128
          if (value > peak) peak = value
        }
        const next = Math.min(1, peak * 1.8)
        levelRef.current = next
        return next
      }, [])

      /** Read the current permission state for camera and microphone. */
      const probe = useCallback(async () => {
        if (typeof navigator === 'undefined' || navigator.permissions === undefined) return
        const read = async name => {
          try {
            const status = await navigator.permissions.query({ name })
            return status.state
          } catch {
            return 'unknown'
          }
        }
        const camera = await read('camera')
        const microphone = await read('microphone')
        if (mountedRef.current) {
          setPermission(previous => {
            if (previous.camera === camera && previous.microphone === microphone) return previous
            return { camera, microphone }
          })
        }
        return { camera, microphone }
      }, [])

      /**
       * 监听权限状态变化以同步 UI 提示。
       *
       * 注意：异步 `permissions.query` 返回前可能已卸载或重入，必须核对代数与挂载态；
       * 且绝不在 `status.state === 'granted'` 时无视会话状态自动强开摄像头/麦克风。
       */
      const watch = useCallback(() => {
        if (typeof navigator === 'undefined' || navigator.permissions === undefined) return
        const epoch = ++watchEpochRef.current
        for (const dispose of watchersRef.current) dispose()
        watchersRef.current = []
        const disposers = []
        watchersRef.current = disposers
        for (const name of ['camera', 'microphone']) {
          try {
            navigator.permissions.query({ name }).then(status => {
              if (!mountedRef.current || epoch !== watchEpochRef.current) return
              const onChange = () => {
                if (!mountedRef.current || epoch !== watchEpochRef.current) return
                setPermission(previous => (
                  previous[name] === status.state ? previous : { ...previous, [name]: status.state }
                ))
              }
              if (typeof status.addEventListener === 'function') {
                status.addEventListener('change', onChange)
                disposers.push(() => {
                  try { status.removeEventListener('change', onChange) } catch { /* ignore */ }
                })
              } else {
                status.onchange = onChange
                disposers.push(() => { status.onchange = null })
              }
            }).catch(() => {})
          } catch {
            // 这个浏览器不认识这个权限名。
          }
        }
      }, [])

      /**
       * 关掉摄像头与麦克风，并关闭用于测电平的 AudioContext。
       */
      const stop = useCallback(() => {
        closeAudioMeter()
        releaseOwned()
        streamRef.current = undefined
        if (mountedRef.current) setStream(undefined)
      }, [closeAudioMeter, releaseOwned])

      /**
       * 申请一块媒体。
       *
       * **失败时把原因带回来，不要抛。** 我们要靠「哪一种设备拿不到」
       * 来判断出路：麦克风没有，多半是系统或宿主不放行；摄像头没有，
       * 在 DSH 桌面端里往往是宿主策略只放行纯音频请求的结果。
       */
      const request = useCallback(async constraints => {
        try {
          const media = await navigator.mediaDevices.getUserMedia(constraints)
          return { ok: true, media }
        } catch (failure) {
          return {
            ok: false,
            name: failure?.name ?? 'Error',
            message: failure instanceof Error ? failure.message : String(failure),
          }
        }
      }, [])

      /**
       * 「麦克风通了、摄像头没通」时给用户的说法。
       *
       * **桌面端和浏览器的出路是相反的**，所以必须分开写：
       * 桌面端改系统设置没用（是宿主策略挡的），浏览器里改了就能自动接上。
       */
      const cameraBlockedError = useCallback(() => (
        inDesktopHost()
          ? {
              kind: 'partial',
              text: '麦克风已接上；摄像头被 DSH 桌面端挡下了。',
              action: '桌面端只放行「只申请麦克风」的请求，摄像头这条路现在走不通——'
                + '改 Windows 设置也没用。面试照常：语音提问、文字回答、录音都不受影响。',
            }
          : {
              kind: 'partial',
              text: '麦克风已接上；摄像头被拒绝了。',
              action: '浏览器地址栏左侧的权限图标 → 允许摄像头；或 Windows'
                + '「设置 → 隐私和安全性 → 摄像头 → 允许桌面应用访问」。'
                + '放行后这里会自动接上，不用再点一次。',
            }
      ), [])

      /**
       * 真正去申请设备的那一段。
       *
       * **不要直接调它**——对外只有 `start()`，由它保证同一时刻只跑一条链。
       */
      const acquire = useCallback(async () => {
        if (navigator.mediaDevices?.getUserMedia === undefined) {
          setError({
            kind: 'unsupported',
            text: '这个环境没有摄像头/麦克风接口（需要 Electron 或浏览器，且页面在安全上下文里）。',
            action: '键盘输入仍然可用，面试照常进行。',
          })
          return undefined
        }
        setBusy(true)
        await probe()
        const videoConstraints = { width: { ideal: 1280 }, height: { ideal: 720 } }
        const audioConstraints = { echoCancellation: true, noiseSuppression: true }
        try {
          const existing = streamRef.current
          const hasVideoTrack = existing !== undefined
            && typeof existing.getVideoTracks === 'function'
            && existing.getVideoTracks().length > 0
          if (existing !== undefined && hasVideoTrack) return existing

          // **已经有流、但没有视频轨**——那是「麦克风通了、摄像头没通」。
          // 这时重试只补摄像头，别把已经在用的麦克风也断了重来。
          if (existing !== undefined) {
            const onlyVideo = await request({ video: videoConstraints })
            if (onlyVideo.ok) {
              // **这条流也要登记。** addTrack 失败时（有些 WebView 不让加），
              // 它自己那条视频轨就没人管了——设备会被它一直占着。
              own(onlyVideo.media)
              // **用 addTrack 往现有流里加，不要重新构造一条流。**
              // 构造器在有些 WebView 里认不得外来的轨，而 addTrack
              // 是给「已经开着的那条流」加轨，天然不丢麦克风。
              try {
                for (const track of onlyVideo.media.getVideoTracks()) existing.addTrack(track)
              } catch {
                // 加不进去就还是只有麦克风，如实说。
              }
              setStream(existing)
              setError(existing.getVideoTracks().length > 0 ? undefined : cameraBlockedError())
              return existing
            }
            setError(cameraBlockedError())
            return undefined
          }

          // 先按老路走一次：摄像头+麦克风**一起**申请。
          // 普通浏览器里这样只弹一次窗，体验最好。
          const combined = await request({ video: videoConstraints, audio: audioConstraints })
          let audio
          let video
          let failure = combined.ok ? undefined : combined
          if (combined.ok) {
            audio = combined.media
            video = combined.media
          } else {
            // 一起申请被拒 → **分开**再试一次，才知道是哪一半被挡。
            //
            // **为什么必须分开。** DSH 桌面端自己的权限处理器只放行
            // 「mediaTypes 恰好是 ['audio']」的请求；摄像头+麦克风一起申请
            // 会被它直接拒掉，而且**连系统窗口都不弹**——用户看到的只是
            // 一句「系统已记住拒绝」，却在设置里找不到任何可改的地方。
            // 分开申请，麦克风就能过；摄像头过不去时，我们能说清是谁挡的。
            const onlyAudio = await request({ audio: audioConstraints })
            const onlyVideo = await request({ video: videoConstraints })
            audio = onlyAudio.ok ? onlyAudio.media : undefined
            video = onlyVideo.ok ? onlyVideo.media : undefined
            if (onlyAudio.ok === false && onlyVideo.ok === false) {
              failure = { name: onlyAudio.name, message: onlyAudio.message }
            }
          }

          const tracks = []
          if (audio !== undefined) {
            // **中间那几条也要登记。** 合并流里用的是同一批轨对象，
            // 但一旦合并失败（构造器认不得外来的轨）而回落到其中一条，
            // 另一条就只剩「登记」这一条活路——不登记，它会一直占着设备。
            own(audio)
            tracks.push(...audio.getAudioTracks())
          }
          if (video !== undefined) {
            own(video)
            tracks.push(...video.getVideoTracks())
          }
          if (tracks.length === 0) {
            // 一块都没拿到：按失败原因分类，给出**能做的下一步**。
            const name = failure?.name
            if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
              setError({
                kind: 'missing',
                text: '没有找到摄像头或麦克风。',
                action: '接上设备后重试；键盘输入仍然可用。',
              })
            } else if (name === 'NotReadableError' || name === 'TrackStartError') {
              setError({
                kind: 'busy',
                text: '设备被别的程序占用了。',
                action: '关掉占用它的程序（会议软件、录屏工具），再重试。',
              })
            } else if (name === 'NotAllowedError' || name === 'SecurityError') {
              setError(inDesktopHost()
                ? {
                    kind: 'denied',
                    text: '麦克风被挡住了，摄像头也没接上。',
                    action: '桌面端只放行「只申请麦克风」的请求，麦克风这一步就卡住了——'
                      + '多半是 Windows 隐私设置或宿主帧的限制。查 Windows'
                      + '「设置 → 隐私和安全性 → 麦克风 → 允许桌面应用访问」，'
                      + '再点「重新检测授权状态」。',
                  }
                : {
                    kind: 'denied',
                    text: '系统或浏览器拒绝了这次申请。',
                    action: '浏览器地址栏左侧的权限图标 → 允许；或 Windows'
                      + '「设置 → 隐私和安全性 → 摄像头 / 麦克风 → 允许桌面应用访问」。'
                      + '放行后这里会自动接上，不用再点一次。',
                  })
            } else {
              setError({
                kind: 'other',
                text: `打不开摄像头/麦克风：${failure?.message ?? '未知原因'}`,
                action: '可以先用键盘继续面试。',
              })
            }
            return undefined
          }

          // 把两条轨并成一条流。**合并不了就用其中一条**——
          // 有些内嵌 WebView 的 MediaStream 构造器认不得外来的轨，
          // 宁可少一条轨，也不能让整条申请链断在这儿。
          let media
          try {
            media = new MediaStream(tracks)
          } catch {
            media = audio ?? video
          }
          if (media === undefined) {
            setError({
              kind: 'other',
              text: '拿到设备了，但拼不出可用的媒体流。',
              action: '可以先用键盘继续面试。',
            })
            return undefined
          }
          streamRef.current = media
          own(media)
          setStream(media)

          // **部分成功也要说话。** 麦克风通了、摄像头没有，面试照样能跑，
          // 但用户得知道「为什么没有画面」，而且不用他去白改设置。
          if (video === undefined) {
            setError(cameraBlockedError())
          } else {
            setError(undefined)
          }

          // 音量通道：只建分析器节点供 readLevel() 按需采样，不在 hook 内跑 setState 的 rAF 循环。
          closeAudioMeter()
          if (media.getAudioTracks().length > 0) {
            try {
              const AudioCtx = window.AudioContext ?? window.webkitAudioContext
              if (AudioCtx !== undefined) {
                const context = new AudioCtx()
                context.resume?.().catch?.(() => {})
                const source = context.createMediaStreamSource(media)
                const analyser = context.createAnalyser()
                analyser.fftSize = 512
                source.connect(analyser)
                const data = new Uint8Array(analyser.frequencyBinCount)
                audioRef.current = { context, source, analyser, data }
              }
            } catch {
              // 音量分析器失败不影响录音与识别。
            }
          }
          return media
        } catch (failure) {
          // 申请本身的失败已经被 `request()` 分类过了；能落到这里的，
          // 是拼流之类的意外（比如环境里没有 MediaStream 构造器）。
          if (mountedRef.current) {
            setError({
              kind: 'other',
              text: `打不开摄像头/麦克风：${failure instanceof Error ? failure.message : String(failure)}`,
              action: '可以先用键盘继续面试。',
            })
          }
          return undefined
        } finally {
          if (mountedRef.current) {
            setBusy(false)
            watch()
          }
        }
      }, [cameraBlockedError, closeAudioMeter, own, probe, request, watch])

      /**
       * 申请摄像头与麦克风（对外唯一入口）。
       */
      const start = useCallback(async () => {
        if (pendingRef.current !== undefined) return pendingRef.current
        const pending = acquire()
        pendingRef.current = pending
        try {
          return await pending
        } finally {
          if (pendingRef.current === pending) pendingRef.current = undefined
        }
      }, [acquire])

      useEffect(() => {
        mountedRef.current = true
        void probe()
        watch()
        return () => {
          // 卸载时仅拆掉权限监听与标记卸载；媒体流与 AudioContext 的停止顺序
          // 统一由 LiveView.leaveRuntime 按「先停 MediaRecorder 等尾块上传 → 再停流」收尾。
          mountedRef.current = false
          watchEpochRef.current += 1
          for (const dispose of watchersRef.current) dispose()
          watchersRef.current = []
        }
      }, [probe, watch])

      return { stream, error, level: 0, readLevel, busy, permission, start, stop, probe }
    }

    /**
     * The Host-side camera — the way to get a picture inside the desktop host.
     *
     * **为什么需要它。** DSH 桌面端的 Electron 权限处理器（读自 `app.asar`）
     * 只放行 `mediaTypes === ['audio']` 的纯音频请求，摄像头在**主进程**就被
     * `callback(false)` 拒了——连系统权限窗口都不弹。所以浏览器这条路在桌面端
     * 是死的，改 Windows 设置也没用。
     *
     * 但插件的 Host 半边跑在 Node 宿主进程里，**没有那道闸门**：它能用
     * ffmpeg 直接打开摄像头，把画面以 MJPEG 流推回来。
     *
     * **浏览器端一行 JS 都不用写**：`<img src>` 直接吃
     * `multipart/x-mixed-replace` 流。
     *
     * **和浏览器的摄像头是二选一。** 摄像头设备是独占的（实测：第二个进程
     * 打开直接 I/O error），所以两边不能同时开。这个 hook 只在浏览器的
     * `getUserMedia` 拿不到画面时才启用。
     */
    function useHostCamera() {
      const [state, setState] = useState({ active: false, busy: false, error: undefined, recording: false, epoch: 0 })
      const mountedRef = useRef(true)

      /**
       * Ask the Host to open the camera.
       *
       * @returns {Promise<boolean>} whether the camera came up
       */
      const start = useCallback(async () => {
        setState(previous => ({ ...previous, busy: true, error: undefined }))
        try {
          await apiPost('camera/start', {})
          if (mountedRef.current) {
            setState(previous => ({
              ...previous,
              active: true,
              busy: false,
              error: undefined,
              recording: false,
              // **每开一次就换一个号。**
              // 预览那张 `<img>` 的地址是不变的（同一个路由），浏览器可能
              // 沿用上一次的连接——那条连接早就断了，画面就停在退出前那一帧。
              // 换个查询串 = 强制重新请求。
              epoch: (previous.epoch ?? 0) + 1,
            }))
          }
          return true
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error)
          const needsFfmpeg = /ffmpeg|采集程序/i.test(text)
          if (mountedRef.current) {
            setState(previous => ({
              ...previous,
              active: false,
              busy: false,
              recording: false,
              error: {
                kind: 'host-camera',
                text,
                action: needsFfmpeg
                  ? '宿主侧没有找到 ffmpeg：在「设置」里填它的路径，或让插件帮你装一个。'
                    + '面试照常进行，语音提问、文字回答、录音都不受影响。'
                  : '原因与下一步见上一条。面试照常进行，语音提问、文字回答、录音都不受影响。',
              },
            }))
          }
          return false
        }
      }, [])

      /**
       * Ask the Host to release the camera.
       *
       * @returns {Promise<void>}
       */
      const stop = useCallback(async () => {
        mediaRegistry.hostActive = false
        mediaRegistry.hostStop = undefined
        try {
          await apiPost('camera/stop', {})
        } catch {
          // 停不掉也不要紧——宿主重启时会释放摄像头。
        }
        if (mountedRef.current) {
          setState(previous => ({
            ...previous,
            active: false,
            busy: false,
            error: undefined,
            recording: false,
          }))
        }
      }, [])

      // Host 摄像头也登记到 registry：离开面试间时要能关掉它（设备是独占的）。
      useEffect(() => {
        mediaRegistry.hostActive = state.active
        mediaRegistry.hostStop = state.active ? stop : undefined
      }, [state.active, stop])

      /**
       * Start recording on the Host side.
       *
       * @param {string} sessionId
       * @returns {Promise<boolean>}
       */
      const startRecording = useCallback(async sessionId => {
        if (sessionId === '') return false
        try {
          await apiPost('camera/record/start', { sessionId })
          if (mountedRef.current) setState(previous => ({ ...previous, recording: true }))
          return true
        } catch (error) {
          if (mountedRef.current) {
            setState(previous => ({
              ...previous,
              error: {
                kind: 'host-camera',
                text: error instanceof Error ? error.message : String(error),
                action: '录像开不了。画面本身不受影响，面试可以继续。',
              },
            }))
          }
          return false
        }
      }, [])

      /**
       * Stop recording; the finished file is already in the session's folder.
       *
       * @param {string} sessionId
       * @returns {Promise<object|undefined>}
       */
      const stopRecording = useCallback(async sessionId => {
        try {
          const result = await apiPost('camera/record/stop', { sessionId })
          if (mountedRef.current) setState(previous => ({ ...previous, recording: false }))
          return result
        } catch (error) {
          if (mountedRef.current) {
            setState(previous => ({
              ...previous,
              recording: false,
              error: {
                kind: 'host-camera',
                text: error instanceof Error ? error.message : String(error),
                action: '录像收尾没成功。面试可以继续。',
              },
            }))
          }
          return undefined
        }
      }, [])

      useEffect(() => {
        mountedRef.current = true
        return () => {
          // 卸载时不抢跑 camera/stop（避免赶在 stopRecording 前杀掉录制进程），
          // 统一由 LiveView.leaveRuntime 先 stopRecording 再 await hostCamera.stop()。
          mountedRef.current = false
        }
      }, [])

      return { ...state, start, stop, startRecording, stopRecording }
    }

    /**
     * Record the current stream into a blob.
     *
     * @param {MediaStream|undefined} stream
     */
    function useRecorder(stream) {
      const [recording, setRecording] = useState(false)
      const [clip, setClip] = useState(undefined)
      const recorderRef = useRef(undefined)
      const chunksRef = useRef([])

      const start = useCallback(() => {
        if (stream === undefined || recorderRef.current !== undefined) return false
        const mimeType = pickMimeType(stream)
        try {
          const recorder = mimeType === undefined
            ? new MediaRecorder(stream)
            : new MediaRecorder(stream, { mimeType })
          chunksRef.current = []
          recorder.ondataavailable = event => {
            if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
          }
          recorder.onstop = () => {
            const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' })
            setClip({ blob, mimeType: recorder.mimeType || 'video/webm' })
            chunksRef.current = []
          }
          recorder.start(1000)
          recorderRef.current = recorder
          setRecording(true)
          return true
        } catch {
          return false
        }
      }, [stream])

      const stop = useCallback(() => {
        const recorder = recorderRef.current
        if (recorder === undefined) return
        recorder.stop()
        recorderRef.current = undefined
        setRecording(false)
      }, [])

      const reset = useCallback(() => setClip(undefined), [])

      useEffect(() => () => {
        const recorder = recorderRef.current
        if (recorder !== undefined && recorder.state !== 'inactive') recorder.stop()
      }, [])

      return { recording, clip, start, stop, reset }
    }

    /**
     * 面试全程的连续录制：**每 5 秒把一块数据追加到 Host 的同一个文件里**。
     *
     * 为什么不沿用 `useRecorder`（整段录完再上传）：一小时 720p 的视频有几百 MB，
     * 先在浏览器内存里攒着、最后一次性 POST 上来——body 上限 8 MB，而且违背
     * AGENTS §11「大对象不进内存常驻」。分块追加的代价只是每 5 秒一次小请求。
     *
     * **崩了也不全丢。** 已经上传的块就在盘上（名字在 `recording/start` 时就定了），
     * 只是可能缺最后几秒——比「什么都没留下」好得多。
     *
     * @param {{stream?: MediaStream, sessionId?: string}} options
     */
    function useChunkRecorder(options = {}) {
      const [state, setState] = useState({ recording: false, busy: false, error: undefined, bytes: 0 })
      const recorderRef = useRef(undefined)
      const nameRef = useRef('')
      const activeSessionIdRef = useRef('')
      const queueRef = useRef(Promise.resolve())
      const bytesRef = useRef(0)
      const sessionRef = useRef(options.sessionId)
      sessionRef.current = options.sessionId
      const streamRef = useRef(options.stream)
      streamRef.current = options.stream
      const mountedRef = useRef(true)

      /**
       * @param {MediaStream} [streamOverride] 刚申请到的流（`media.stream` 这一帧
       *   还是旧值，不能靠 state 兜进来）
       * @returns {Promise<true|string>} true = 开始录了；字符串 = 为什么录不了
       */
      const start = useCallback(async streamOverride => {
        if (recorderRef.current !== undefined) return true
        const stream = streamOverride ?? streamRef.current
        const lockedSessionId = sessionRef.current
        if (stream === undefined || typeof MediaRecorder === 'undefined') {
          const reason = '这个环境不支持录制（没有 MediaRecorder）。'
          if (mountedRef.current) setState({ recording: false, busy: false, error: reason, bytes: 0 })
          return reason
        }
        if (typeof lockedSessionId !== 'string' || lockedSessionId === '') return '还没有选中的面试场次。'
        if (mountedRef.current) setState(previous => ({ ...previous, busy: true, error: undefined }))
        try {
          const hasVideo = typeof stream.getVideoTracks === 'function' && stream.getVideoTracks().length > 0
          const begun = await apiPost(`sessions/${lockedSessionId}/recording/start`, {
            kind: hasVideo ? 'video' : 'audio',
            tag: 'interview',
          })
          const lockedName = String(begun?.name ?? '')
          if (lockedName === '') throw new Error('宿主没有返回录像文件名')
          const mimeType = pickMimeType(stream)
          const recorder = mimeType === undefined ? new MediaRecorder(stream) : new MediaRecorder(stream, { mimeType })
          nameRef.current = lockedName
          activeSessionIdRef.current = lockedSessionId
          bytesRef.current = 0
          queueRef.current = Promise.resolve()
          let chunkIndex = 0
          let consecutiveFailures = 0
          let headerLost = false
          recorder.ondataavailable = event => {
            if (event.data === undefined || event.data.size === 0) return
            const blob = event.data
            const currentIndex = chunkIndex
            chunkIndex += 1
            // **串行上传**：并行 append 会让块顺序错乱，WebM 直接播不出来。
            queueRef.current = queueRef.current
              .then(async () => {
                const dataBase64 = await blobToBase64(blob)
                const result = await apiPost(`sessions/${lockedSessionId}/recording/chunk`, {
                  name: lockedName,
                  dataBase64,
                })
                bytesRef.current += Number(result?.bytes ?? 0)
                consecutiveFailures = 0
                if (!headerLost && mountedRef.current) {
                  setState(previous => (previous.error === undefined ? previous : { ...previous, error: undefined }))
                }
              })
              .catch(chunkError => {
                consecutiveFailures += 1
                if (currentIndex === 0) headerLost = true
                // 第 0 块携带 WebM EBML 容器头（丢了整份录像不可解码）；连续失败同样必须立即告知用户。
                if ((currentIndex === 0 || consecutiveFailures >= 2) && mountedRef.current) {
                  const detail = chunkError instanceof Error ? chunkError.message : String(chunkError)
                  const reason = currentIndex === 0
                    ? `首块写入失败（录像头丢失）：${detail}`
                    : `连续 ${consecutiveFailures} 块上传失败：${detail}`
                  setState(previous => ({ ...previous, error: reason }))
                }
              })
          }
          recorder.start(5000)
          recorderRef.current = recorder
          if (mountedRef.current) setState({ recording: true, busy: false, error: undefined, bytes: 0 })
          return true
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          if (mountedRef.current) setState({ recording: false, busy: false, error: reason, bytes: 0 })
          return reason
        }
      }, [])

      /**
       * 收尾：使用 start() 锁定的 sessionId 与文件名，等最后一块落盘后回 `{ name, bytes }`。
       * @returns {Promise<{name: string, bytes: number, empty?: boolean}|undefined>}
       */
      const stop = useCallback(async () => {
        const recorder = recorderRef.current
        if (recorder === undefined) return undefined
        recorderRef.current = undefined
        const lockedName = nameRef.current
        const lockedSessionId = activeSessionIdRef.current
        nameRef.current = ''
        activeSessionIdRef.current = ''
        // 先让 MediaRecorder 在流仍存活时吐出最后一块（在 Promise 执行器里同步调用 stop）。
        if (recorder.state !== 'inactive') {
          await new Promise(resolve => {
            recorder.onstop = () => resolve(undefined)
            try { recorder.stop() } catch { resolve(undefined) }
          })
        }
        await queueRef.current
        if (typeof lockedSessionId !== 'string' || lockedSessionId === '' || lockedName === '') {
          if (mountedRef.current) setState({ recording: false, busy: false, error: undefined, bytes: bytesRef.current })
          return undefined
        }
        try {
          const result = await apiPost(`sessions/${lockedSessionId}/recording/finish`, { name: lockedName })
          const bytes = Number(result?.bytes ?? bytesRef.current)
          if (mountedRef.current) setState({ recording: false, busy: false, error: undefined, bytes })
          return { name: lockedName, bytes, empty: bytes === 0 }
        } catch (error) {
          if (mountedRef.current) {
            setState(previous => ({
              ...previous,
              recording: false,
              busy: false,
              error: error instanceof Error ? error.message : String(error),
            }))
          }
          return { name: lockedName, bytes: bytesRef.current }
        }
      }, [])

      useEffect(() => {
        mountedRef.current = true
        return () => {
          // 移除无序卸载抢停，统一由 LiveView.leaveRuntime 按顺序等待尾块上传并调 finish。
          mountedRef.current = false
        }
      }, [])

      return { ...state, start, stop }
    }

    /**
     * The best mime type this browser supports for MediaRecorder.
     *
     * **要按流里有没有视频轨来挑。** 只有麦克风的时候还去用
     * `video/webm`，MediaRecorder 会因为「流和容器对不上」直接抛错，
     * 录音就录不成——而这时候录音恰恰是唯一还能用的那部分。
     */
    function pickMimeType(stream) {
      const withVideo = stream !== undefined
        && typeof stream.getVideoTracks === 'function'
        && stream.getVideoTracks().length > 0
      const candidates = withVideo
        ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'audio/webm']
        : ['audio/webm;codecs=opus', 'audio/webm']
      if (typeof MediaRecorder === 'undefined') return undefined
      for (const candidate of candidates) {
        try {
          if (MediaRecorder.isTypeSupported(candidate)) return candidate
        } catch {
          // 老浏览器没有 isTypeSupported；试下一个。
        }
      }
      return undefined
    }

    /**
     * Speech recognition via the Web Speech API.
     *
     * **必须能降级。** Chromium 的识别后端在很多网络环境里不可达，
     * 所以这里把「识别不可用」当成正常状态暴露出来，而不是抛错。
     */
    function useAsr(onFinal, locale = 'zh-CN') {
      const [active, setActive] = useState(false)
      const [interim, setInterim] = useState('')
      const [error, setError] = useState(undefined)
      const recognitionRef = useRef(undefined)
      const finalRef = useRef('')
      const onFinalRef = useRef(onFinal)
      onFinalRef.current = onFinal

      const supported = typeof window !== 'undefined'
        && (window.SpeechRecognition !== undefined || window.webkitSpeechRecognition !== undefined)

      const stop = useCallback(() => {
        const recognition = recognitionRef.current
        if (recognition !== undefined) {
          try { recognition.stop() } catch { /* 已经停了 */ }
        }
        recognitionRef.current = undefined
        setActive(false)
        setInterim('')
      }, [])

      const start = useCallback(() => {
        if (recognitionRef.current !== undefined) return false
        const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition
        if (Constructor === undefined) {
          setError('这个环境没有浏览器语音识别（Web Speech API）。请用键盘输入——面试照常进行。')
          return false
        }
        finalRef.current = ''
        const recognition = new Constructor()
        recognition.lang = locale
        recognition.continuous = true
        recognition.interimResults = true
        recognition.onresult = event => {
          let interimText = ''
          for (let index = event.resultIndex; index < event.results.length; index += 1) {
            const result = event.results[index]
            const transcript = result[0]?.transcript ?? ''
            if (result.isFinal) {
              finalRef.current += transcript
              onFinalRef.current?.(finalRef.current.trim(), { isFinal: true })
              finalRef.current = ''
            } else {
              interimText += transcript
            }
          }
          setInterim(interimText)
        }
        recognition.onerror = event => {
          const code = event?.error ?? 'unknown'
          setError(
            code === 'not-allowed'
              ? '语音识别被拒绝了权限。用键盘输入即可继续。'
              : `语音识别不可用（${code}）。这在离线或受限网络里很常见，请用键盘输入。`,
          )
          stop()
        }
        recognition.onend = () => {
          setActive(false)
          setInterim('')
          recognitionRef.current = undefined
        }
        try {
          recognition.start()
          recognitionRef.current = recognition
          setActive(true)
          setError(undefined)
          return true
        } catch {
          setError('语音识别启动失败，请用键盘输入。')
          return false
        }
      }, [stop, locale])

      useEffect(() => () => stop(), [stop, locale])

      return { supported, active, interim, error, start, stop }
    }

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

    // ── 虚拟面试官（预置形象：有摄像头右上角 PiP，无摄像头主舞台中央）───────
    //
    // **它是什么。** 一个 WebGL2 canvas，跑 mesh-avatar 运行时（MIT，随包分发），
    // 由话轮相态驱动姿态，由**面试官自己的 TTS 音频包络**驱动口型。
    //
    // **它不是什么。** 不是聊天框、不是第二套状态机、不持有任何面试规则。
    // 题目由宿主侧的 agent 写，形象只负责把「谁在说、说到哪了」演出来。
    //
    // 四条纪律：
    //  1. **按需加载。** 运行时 187KB；DSH 页面本来只加载一个 client.js，
    //     内联进去等于让所有用户都背着它。所以进面试间才取。
    //  2. **口型值不进 state。** 每帧都在变的值放进 useState 就是每帧重渲染
    //     整个面板 —— 直接踩穿「空闲轮询重渲染 = 0 次」的红线（AGENTS §11）。
    //     所以音频侧只给一个**恒定身份**的读取函数，值的生命在 ref 里。
    //  3. **只认已有状态。** 表演由 `turnPhase` 驱动，不再造一套「形象相位」：
    //     两份真相必然出现「状态机说在听、形象在说」的错位。
    //  4. **形象是增强，不是前提。** 运行时挂了、WebGL2 没有、资源 404 ——
    //     都只是舞台上没那张脸，面试照常。

    /** Host 的只读资源路由（src/host/avatar.js）。 */
    const AVATAR_ASSET_PATH = '/interviewer/avatar/asset/'
    const AVATAR_RUNTIME_URL = AVATAR_ASSET_PATH + 'vendor/mesh-avatar.js'
    /** `assets/avatar/<id>/` —— 包里放几份形象，这里就能取几份。 */
    const AVATAR_ROOT_URL = AVATAR_ASSET_PATH + 'avatar/'
    /** 默认那份（设置里没选、或选中的那份读不到时用它兜底）。 */
    const AVATAR_DEFAULT_ID = 'interviewer'

    /** 一份形象的资源地址。id 来自 Host 的清单，这里只拼路径。 */
    function avatarBaseUrl(avatarId) {
      return AVATAR_ROOT_URL + encodeURIComponent(avatarId) + '/'
    }

    /** 运行时只取一次；失败把 promise 清掉，下次进面试间再试。 */
    let avatarRuntimePromise

    /**
     * 取渲染运行时（classic script，挂 `window.MeshAvatar`）。
     *
     * @returns {Promise<object|undefined>}
     */
    function loadAvatarRuntime() {
      if (avatarRuntimePromise !== undefined) return avatarRuntimePromise
      avatarRuntimePromise = new Promise(settle => {
        if (typeof window === 'undefined' || typeof document === 'undefined') {
          settle(undefined)
          return
        }
        if (window.MeshAvatar !== undefined) {
          settle(window.MeshAvatar)
          return
        }
        const script = document.createElement('script')
        script.src = AVATAR_RUNTIME_URL
        script.async = true
        const removeScript = () => {
          if (typeof script.remove === 'function') script.remove()
          else if (script.parentNode !== null && script.parentNode !== undefined
            && typeof script.parentNode.removeChild === 'function') {
            script.parentNode.removeChild(script)
          }
        }
        script.onload = () => {
          if (window.MeshAvatar === undefined) {
            removeScript()
            avatarRuntimePromise = undefined
            settle(undefined)
            return
          }
          settle(window.MeshAvatar)
        }
        script.onerror = () => {
          // 不缓存失败：Host 刚起来、包刚换过版本时，下一次还能成；移除失败节点防 head 堆积。
          removeScript()
          avatarRuntimePromise = undefined
          settle(undefined)
        }
        document.head.appendChild(script)
      })
      return avatarRuntimePromise
    }

    /** 取一份形象 JSON；失败抛错（上层降级成「形象不可用」）。 */
    async function fetchAvatarJson(url) {
      const response = await fetch(url, { cache: 'no-cache' })
      if (!response.ok) throw new Error(`形象资源读不到（HTTP ${response.status}）`)
      return response.json()
    }

    /**
     * 读一份形象的绑定与清单。
     *
     * 两份 JSON 一起取：少一份就是这份形象没装好，直接抛错让上层回落默认那份。
     *
     * @param {string} avatarId
     * @returns {Promise<{root: string, rig: object, manifest: object}>}
     */
    async function loadAvatarFiles(avatarId) {
      const root = avatarBaseUrl(avatarId)
      const [rig, manifest] = await Promise.all([
        fetchAvatarJson(root + 'rig.json'),
        fetchAvatarJson(root + 'avatar.json'),
      ])
      return { root, rig, manifest }
    }

    /** 系统是否要求减少动效（AGENTS §10.0：所有动效都要尊重它）。 */
    function avatarReducedMotion() {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
      try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true
      } catch {
        return false
      }
    }

    /** 把 -1..1 夹到给定幅度（别让眼球转出眼眶）。 */
    function avatarClamp(value, limit) {
      if (!Number.isFinite(value)) return 0
      return Math.max(-limit, Math.min(limit, value))
    }

    /**
     * 面试官此刻的样子。
     *
     * **幅度刻意压小。** 面试官是真人，不是卡通：头最多偏 5°，身体几乎不动。
     * 手边这个函数是**纯函数**（输入相位与时间），不读 state、不写 state——
     * 它每帧被 rAF 调用一次。
     *
     * @param {string} phase 'idle' | 'questioning' | 'listening' | 'submitting' | 'thinking'
     * @param {number} clock 秒
     * @param {{x: number, y: number}} gaze 眼球偏移（-1..1，已限幅）
     * @param {number} blink 0..1（1 = 睁眼）
     * @param {boolean} reduced 减少动效
     */
    function avatarPose(phase, clock, gaze, blink, reduced) {
      if (reduced) {
        // prefers-reduced-motion：停掉头部俯仰/摇摆、视线漫游、呼吸与眨眼高频微动，
        // 仅保留静态正视姿态（说话口型由外部 setSpeaking / setVoiceLevel 驱动）。
        return {
          angleX: 0, angleY: 0, angleZ: 0,
          bodyAngleX: 0, bodyAngleZ: 0,
          breath: 0.32,
          eyeLOpen: 1, eyeROpen: 1,
          eyeSmile: 0, eyeSmileL: 0,
          gazeX: 0, gazeY: 0,
          browY: 0, browAngle: 0,
          mouthOpen: 0, mouthForm: 0,
        }
      }
      const pose = {
        // mesh-avatar 的参数表（PARAMS）：头/身体/眼/视线/嘴/呼吸。
        angleX: 0, angleY: 0, angleZ: 0,
        bodyAngleX: 0, bodyAngleZ: 0,
        breath: 0.3 + Math.sin(clock * 1.45) * 0.14,
        eyeLOpen: blink, eyeROpen: blink,
        eyeSmile: 0, eyeSmileL: 0,
        // ★ 运行时里这一对叫 gazeX / gazeY（不是 eyeBallX / eyeBallY）。
        gazeX: gaze.x, gazeY: gaze.y,
        browY: 0, browAngle: 0,
        mouthOpen: 0, mouthForm: 0,
      }
      if (phase === 'questioning') {
        // 说话：轻微前倾 + 极轻的头部起伏。
        pose.angleY = 2 + Math.sin(clock * 2.1) * 1
        pose.browY = 0.08
      } else if (phase === 'thinking') {
        pose.angleZ = 5
        pose.angleX = -1.5
        pose.gazeX = 0.14
        pose.gazeY = -0.32
      } else if (phase === 'listening') {
        // 听：头跟着视线走一点，视线由调用方给（跟指针）。
        pose.angleZ = gaze.x * 1.6
        pose.angleX = gaze.y * 1.2
        pose.angleY = 0.6
      } else if (phase === 'submitting') {
        pose.angleY = 3
        pose.angleX = 1.1 + Math.sin(clock * 1.4) * 0.8
      } else {
        // 待机：呼吸 + 视线缓慢游移 + 偶尔眨眼。**不能是一张贴纸。**
        pose.angleY = Math.sin(clock * 0.55) * 0.9
        pose.angleZ = Math.sin(clock * 0.42) * 0.8
      }
      pose.bodyAngleZ = Math.sin(clock * 0.7) * 0.5
      return pose
    }

    /**
     * The 2D interviewer on the stage.
     *
     * @param {object} props
     * @param {string} props.phase 话轮相态（唯一真源在 LiveView）
     * @param {string} [props.avatarId] `assets/avatar/<id>/` 的目录名（Host 解析过）
     * @param {boolean} [props.speaking] 播报**音频**正在播（`tts.speaking`）
     * @param {() => number} [props.readLevel] 读当前播报音量 0..1（**非响应式**）
     * @param {boolean} [props.enabled]
     */
    function useAvatar({ phase, avatarId = AVATAR_DEFAULT_ID, speaking = false, readLevel, enabled = true }) {
      const canvasRef = useRef(null)
      const [state, setState] = useState({ status: 'idle', error: undefined })
      const phaseRef = useRef(phase)
      phaseRef.current = phase
      const speakingRef = useRef(speaking)
      speakingRef.current = speaking
      const readLevelRef = useRef(readLevel)
      readLevelRef.current = readLevel

      // **换形象 = 拆掉重装，canvas 不换。**
      //
      // 为什么同一个 <canvas> 上能重建（这一点值得写下来，省得下次再查一遍）：
      // WebGL2 的上下文是**按 canvas 记**的——同一个 canvas 再要一次
      // `getContext('webgl2')`，拿回的是**同一个**上下文（规范如此），不会因为
      // 「已经有上下文了」而失败；运行时每次 `createMeshAvatar` 都从头建自己
      // 那套资源（着色器程序、纹理、缓冲全是新的），旧的那套在 `destroy()` 里
      // 删掉；每帧绘制前又会把 VAO 与纹理重新绑一遍——所以换人换得很干净。
      //
      // **反过来做才更糟**：给 canvas 加 key 让它整个重建，等于多要一个 WebGL
      // 上下文（浏览器有上限），而且换的瞬间舞台上会闪一帧空白。
      useEffect(() => {
        if (!enabled) return undefined
        if (typeof window === 'undefined') return undefined
        const canvas = canvasRef.current
        if (canvas === null || canvas === undefined) return undefined

        let disposed = false
        /** 循环内部的可变状态全部活在这个闭包里：不碰 React，也不触发渲染。 */
        let clock = 0
        let lastFrame = 0
        let frameHandle
        /** 指针在舞台里的归一化位置（-0.6..0.6），听的时候眼球跟着它。 */
        let pointer
        const gaze = { x: 0, y: 0 }
        const blink = { at: -1, next: 1.6 }
        let avatar
        let reduced = avatarReducedMotion()
        let mediaQuery
        const onMotionChange = event => {
          reduced = typeof event?.matches === 'boolean' ? event.matches : avatarReducedMotion()
          if (reduced) {
            pointer = undefined
            gaze.x = 0
            gaze.y = 0
          }
        }
        if (typeof window.matchMedia === 'function') {
          try {
            mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
            if (mediaQuery !== undefined && mediaQuery !== null) {
              if (typeof mediaQuery.addEventListener === 'function') {
                mediaQuery.addEventListener('change', onMotionChange)
              } else if (typeof mediaQuery.addListener === 'function') {
                mediaQuery.addListener(onMotionChange)
              }
            }
          } catch { /* 某些沙箱没有 matchMedia */ }
        }

        /** 眨眼节奏：3.4–6.6 秒一次，闭合 170ms。比机器更像人。 */
        const blinkValue = now => {
          if (now >= blink.next) {
            blink.at = now
            blink.next = now + 3.4 + Math.random() * 3.2
          }
          const since = now - blink.at
          if (since < 0 || since > 0.17) return 1
          const t = since / 0.17
          return 1 - 0.95 * (t < 0.45 ? t / 0.45 : (1 - t) / 0.55)
        }

        /** 视线的目标点：听的时候跟指针，想的时候往上，其余缓慢游移。 */
        const gazeTarget = now => {
          if (phaseRef.current === 'listening' && pointer !== undefined) return pointer
          if (phaseRef.current === 'thinking') return { x: 0.14, y: -0.32 }
          return { x: Math.sin(now * 0.31) * 0.16, y: Math.sin(now * 0.23) * 0.08 }
        }

        // **监听的是舞台，不是这个小窗。** 盯着小窗才跟指针 = 指针几乎永远不在
        // 里面，视线就跟死了一样。舞台上有 `data-iv-stage` 标记（80-views），
        // 用它往上找；找不到（测试桩）就退回直接父节点。
        const stage = typeof canvas.closest === 'function'
          ? (canvas.closest('[data-iv-stage]') ?? canvas.parentElement)
          : canvas.parentElement
        const onPointerMove = event => {
          if (reduced) return
          const rect = stage.getBoundingClientRect()
          if (rect.width <= 0 || rect.height <= 0) return
          pointer = {
            x: avatarClamp(((event.clientX - rect.left) / rect.width) * 2 - 1, 0.6),
            // gazeY 正值 = 往上看（运行时里已经做过符号翻转）。
            y: avatarClamp(1 - ((event.clientY - rect.top) / rect.height) * 2, 0.6),
          }
        }
        const onPointerLeave = () => { pointer = undefined }
        if (stage !== null && stage !== undefined && typeof stage.addEventListener === 'function') {
          stage.addEventListener('pointermove', onPointerMove, { passive: true })
          stage.addEventListener('pointerleave', onPointerLeave, { passive: true })
        }

        const onContextLost = event => {
          if (typeof event?.preventDefault === 'function') event.preventDefault()
          if (disposed) return
          stop()
          setState({ status: 'failed', error: 'WebGL 上下文丢失' })
        }
        if (typeof canvas.addEventListener === 'function') {
          canvas.addEventListener('webglcontextlost', onContextLost)
        }

        const tick = now => {
          if (disposed) return
          const dt = lastFrame === 0 ? 0.016 : Math.min(0.05, (now - lastFrame) / 1000)
          lastFrame = now
          clock += dt
          if (avatar !== undefined) {
            if (reduced) {
              gaze.x = 0
              gaze.y = 0
            } else {
              const target = gazeTarget(clock)
              // 平滑趋近：眼睛不会瞬移（0.18/帧 的量级，60fps 下 ~80ms 跟上）。
              gaze.x += (target.x - gaze.x) * 0.18
              gaze.y += (target.y - gaze.y) * 0.18
            }
            const level = Math.min(1, Math.max(0, Number(readLevelRef.current?.()) || 0))
            // **嘴跟着自己的音频动，不跟着状态机的意见动。**
            // 相态是"这一轮进行到哪"（提问 / 听 / 想），而播放可能发生在别的
            // 相态里（重播问题、助手追问）。所以口型只看两件事：**有音频在播**
            // 且**真的有声**。走浏览器音色时 `readLevel` 恒为 0 → 嘴不动，诚实降级。
            const talking = speakingRef.current === true && level > 0.02
            avatar.setSpeaking(talking)
            avatar.setVoiceLevel(talking ? level : 0)
            const currentBlink = reduced ? 1 : blinkValue(clock)
            avatar.setParameters(avatarPose(phaseRef.current, clock, gaze, currentBlink, reduced))
            avatar.advance(dt, 60)
          }
          frameHandle = typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(tick)
            : undefined
          // 没有 rAF（测试沙箱/内嵌 WebView）就不要空转：一次性画完就停。
          if (frameHandle === undefined) stop()
        }

        /** 卸下运行时：WebGL 上下文很贵，离开面试间要还回去。 */
        function stop() {
          if (typeof cancelAnimationFrame === 'function' && frameHandle !== undefined) {
            cancelAnimationFrame(frameHandle)
          }
          frameHandle = undefined
          if (typeof canvas.removeEventListener === 'function') {
            canvas.removeEventListener('webglcontextlost', onContextLost)
          }
          if (mediaQuery !== undefined && mediaQuery !== null) {
            try {
              if (typeof mediaQuery.removeEventListener === 'function') {
                mediaQuery.removeEventListener('change', onMotionChange)
              } else if (typeof mediaQuery.removeListener === 'function') {
                mediaQuery.removeListener(onMotionChange)
              }
            } catch { /* 忽略 */ }
            mediaQuery = undefined
          }
          if (stage !== null && stage !== undefined && typeof stage.removeEventListener === 'function') {
            stage.removeEventListener('pointermove', onPointerMove)
            stage.removeEventListener('pointerleave', onPointerLeave)
          }
          if (avatar !== undefined) {
            try { avatar.destroy() } catch { /* 已经没了 */ }
            avatar = undefined
          }
        }

        void (async () => {
          try {
            setState({ status: 'loading', error: undefined })
            const runtime = await loadAvatarRuntime()
            if (disposed) return
            if (runtime === undefined) throw new Error('形象运行时没装上')
            // **选中的那份读不到就回落默认那份**（不是回落到「没有脸」）：
            // 包升级把某份形象删掉、或手改了设置里的 id，都不该让舞台空掉。
            const wanted = typeof avatarId === 'string' && avatarId !== '' ? avatarId : AVATAR_DEFAULT_ID
            let loaded
            try {
              loaded = await loadAvatarFiles(wanted)
            } catch (error) {
              if (wanted === AVATAR_DEFAULT_ID) throw error
              loaded = await loadAvatarFiles(AVATAR_DEFAULT_ID)
            }
            if (disposed) return
            avatar = await runtime.createMeshAvatar(canvas, {
              rig: loaded.rig,
              assetsBase: loaded.root + 'built/',
              // manual：本模块自己推进时间（不再有内置 idle/眨眼/表情叠层）。
              // 代价是眨眼与视线必须自己算 —— avatarPose 就是干这个的。
              manual: true,
              padTop: loaded.rig?.view?.padTop,
              padSide: loaded.rig?.view?.padSide,
            })
            if (disposed) {
              try { avatar.destroy() } catch { /* 已经没了 */ }
              avatar = undefined
              return
            }
            // 内置的自动表演全关：表演层只有一处（avatarPose）。
            avatar.setAutoIdle(false)
            avatar.setAutoMotion(false)
            if (loaded.manifest?.lipSync !== undefined) avatar.setLipSync(loaded.manifest.lipSync)
            setState({ status: 'ready', error: undefined })
            if (typeof requestAnimationFrame === 'function') frameHandle = requestAnimationFrame(tick)
            else tick(performance.now())
          } catch (error) {
            if (disposed) return
            setState({
              status: 'failed',
              error: error instanceof Error ? error.message : String(error),
            })
          }
        })()

        return () => {
          disposed = true
          stop()
        }
      }, [enabled, avatarId])

      return { canvasRef, state }
    }

    /**
     * 舞台右上角的画中画：面试官。
     *
     * **为什么是右上角。** 视频会议里"远端参会者"的标准位置（Zoom/Teams 惯例）；
     * 左下角是提问字幕条（下三分之一，AGENTS §10.0 纪律 2），分屏又会缩小
     * 候选人画面 —— 舞台永远是主位。
     *
     * @param {object} props
     * @param {string} props.phase
     * @param {string} [props.avatarId]
     * @param {boolean} props.speaking
     * @param {() => number} props.readLevel
     */
    function AvatarPiP(props) {
      const { canvasRef, state } = useAvatar({
        phase: props.phase,
        avatarId: props.avatarId,
        speaking: props.speaking,
        readLevel: props.readLevel,
      })
      const failed = state.status === 'failed'
      return h('div', {
        key: 'avatar',
        'data-iv-avatar': '1',
        role: 'img',
        'aria-label': '虚拟面试官',
        title: failed ? `形象不可用：${state.error ?? '未知原因'}（面试照常）` : '虚拟面试官',
        style: {
          position: 'absolute', top: 12, right: 12, zIndex: 2,
          // 小窗但不至于看不清：窄面板上是 112px，宽舞台上封顶 200px。
          width: 'clamp(112px, 24%, 200px)', aspectRatio: '1 / 1',
          borderRadius: RADIUS.lg, overflow: 'hidden',
          background: `radial-gradient(circle at 50% 32%, ${C.plateTop} 0%, ${C.plateMid} 66%, ${C.plateLow} 100%)`,
          border: `1px solid ${C.ruleSoft}`,
          boxShadow: C.elev2,
          // 它只展示，不接管点击：底下的画面/按钮该怎么点还怎么点。
          pointerEvents: 'none',
        },
      }, [
        h('canvas', {
          key: 'c',
          ref: canvasRef,
          width: 320, height: 320,
          style: { display: 'block', width: '100%', height: '100%' },
        }),
        failed
          ? h('div', {
            key: 'fail',
            style: {
              position: 'absolute', inset: 0,
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: 4,
              background: `radial-gradient(circle at 50% 40%, ${C.plateTop} 0%, ${C.plateMid} 70%, ${C.plateLow} 100%)`,
              textAlign: 'center', padding: 8,
            },
          }, [
            h('div', {
              key: 'who',
              style: { ...TYPE.nano, fontFamily: F.mono, letterSpacing: '0.16em', color: C.boneFaint },
            }, '面试官'),
            h('div', { key: 'what', style: { ...TYPE.sub, color: C.boneDim } }, '形象不可用'),
            // 失败必须给出路（AGENTS §7）：出路就是——面试照常。
            h('div', { key: 'way', style: { ...TYPE.meta, color: C.boneFaint } }, '面试照常进行'),
          ])
          : null,
      ])
    }

    /**
     * 无摄像头时的主舞台虚拟面试官：居中自适应尺寸，替代冰冷的「未接通」占位。
     *
     * 复用同一个 `useAvatar`：保留 `prefers-reduced-motion`、`webglcontextlost` 降级
     * 与 `tts.readLevel()` 非响应式口型驱动；`pointerEvents: 'none'` 确保不遮挡任何按钮。
     *
     * @param {object} props
     * @param {string} props.phase
     * @param {string} [props.avatarId]
     * @param {boolean} props.speaking
     * @param {() => number} props.readLevel
     * @param {boolean} [props.compact] 舞台同时承载设备错误卡片时收紧尺寸，保证窄屏按钮可点
     */
    function AvatarStage(props) {
      const { canvasRef, state } = useAvatar({
        phase: props.phase,
        avatarId: props.avatarId,
        speaking: props.speaking,
        readLevel: props.readLevel,
      })
      const failed = state.status === 'failed'
      const compact = props.compact === true
      return h('div', {
        'data-iv-avatar': '1',
        'data-iv-avatar-stage': '1',
        role: 'img',
        'aria-label': '虚拟面试官',
        title: failed ? `形象不可用：${state.error ?? '未知原因'}（面试照常）` : '虚拟面试官',
        style: {
          position: 'relative',
          flex: '0 0 auto',
          width: compact ? 'clamp(136px, 30%, 204px)' : 'clamp(184px, 44%, 304px)',
          maxWidth: '100%',
          aspectRatio: '1 / 1',
          borderRadius: RADIUS.xl,
          overflow: 'hidden',
          background: `radial-gradient(circle at 50% 30%, ${C.plateTop} 0%, ${C.plateMid} 64%, ${C.plateLow} 100%)`,
          border: `1px solid ${C.ruleSoft}`,
          boxShadow: C.elev2,
          pointerEvents: 'none',
        },
      }, [
        h('canvas', {
          key: 'c',
          ref: canvasRef,
          width: 512,
          height: 512,
          style: { display: 'block', width: '100%', height: '100%' },
        }),
        failed
          ? h('div', {
            key: 'fail',
            style: {
              position: 'absolute', inset: 0,
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: 4,
              background: `radial-gradient(circle at 50% 40%, ${C.plateTop} 0%, ${C.plateMid} 70%, ${C.plateLow} 100%)`,
              textAlign: 'center', padding: 12,
            },
          }, [
            h('div', {
              key: 'who',
              style: { ...TYPE.nano, fontFamily: F.mono, letterSpacing: '0.16em', color: C.boneFaint },
            }, '面试官'),
            h('div', { key: 'what', style: { ...TYPE.sub, color: C.boneDim } }, '形象不可用'),
            h('div', { key: 'way', style: { ...TYPE.meta, color: C.boneFaint } }, '面试照常进行'),
          ])
          : null,
      ])
    }

    // ── small components ──────────────────────────────────────────────────
    //
    // 这一层是**共享语言的实现**（docs/DESIGN.md §7）。视图里不许再手写
    // 阴影、描边、字号、圆角——它们都在这里与 30-theme.js 里各定义一次。
    //
    // 纪律：
    //   1. 已有组件的**签名不许改**（并行开发时别人在按签名调用）；
    //   2. 数组 children 的每个元素都要 key（React 警告必须是 0）；
    //   3. 任何组件都不许在渲染期碰 document / window（SSR 探针会跑它）。

    /**
     * 三层表面之一。`tone` 决定它是纸面卡片、浮起面板、还是舞台。
     *
     * @param {{tone?: 'plain'|'raised'|'stage', pad?: number, style?: object, className?: string, children?: any}} props
     */
    function Panel(props) {
      const pad = props.pad === undefined ? 20 : props.pad
      return h('div', {
        className: `iv-s${props.tone === 'raised' ? '2' : props.tone === 'stage' ? '3' : '1'}${props.className === undefined ? '' : ` ${props.className}`}`,
        style: {
          position: 'relative',
          borderRadius: props.tone === 'stage' ? RADIUS.xl : RADIUS.lg,
          padding: pad,
          ...(props.style ?? {}),
        },
      }, props.children)
    }

    /**
     * 一行宁静的提示。
     *
     * **不是警告框，也不是说明段落。** 它只承担两件事：说清现在的**来源**，
     * 或说清**失败之后能做什么**（AGENTS.md §7）。每屏最多两条——
     * 想写第三段解释的时候，那条解释应该去 `Hint` 里，或者干脆删掉。
     *
     * @param {{tone?: 'muted'|'warn'|'ok', title?: string, style?: object, children?: any}} props
     */
    function Quiet(props) {
      const color = props.tone === 'warn' ? C.amber : props.tone === 'ok' ? C.jade : C.boneFaint
      return h('div', {
        title: props.title,
        style: { ...S.quiet, color, ...(props.style ?? {}) },
      }, props.children)
    }

    /**
     * 等宽小标签：眉标、计数、单位、时间。
     *
     * 仪表语言的基本单位——`meta` 档字号 + 字距 + 大写字形，
     * 让「5/14」「REC」「D:\…」在同一条视线里对齐。
     */
    function Meta(props) {
      const color = props.tone === 'amber' ? C.amber
        : props.tone === 'jade' ? C.jade
          : props.tone === 'tally' ? C.tally
            : props.tone === 'bone' ? C.boneDim
              : C.boneFaint
      return h('span', {
        title: props.title,
        className: props.className === undefined ? 'iv-nums' : `iv-nums ${props.className}`,
        style: {
          fontFamily: F.mono, ...TYPE.meta, letterSpacing: '0.14em',
          color, whiteSpace: 'nowrap', ...(props.style ?? {}),
        },
      }, props.children)
    }

    /** 圆角状态胶囊。`style` 只用来覆盖个别例外（例如品牌名不该被转成大写）。 */
    function Pill(props) {
      return h('span', { style: { ...S.pill(props.tone), ...(props.style ?? {}) } }, props.children)
    }

    /**
     * 「等助手返回」的状态行：转圈 / 失败 + 出路。
     *
     * **它是 loading 的唯一表现，而且必须有终点。** Host 的 `agentTasks`
     * 给出 `waiting` 或 `failed`：waiting 转圈；failed 立刻停转、说明原因、
     * 给「重试」与「忽略」。组件自己**不维护计时，也不自己决定何时结束**——
     * 靠客户端猜「应该还在跑」，就是假活空转的来源。
     */
    function AgentTaskRow(props) {
      const { task, waitingLabel, retryLabel, onRetry, onDismiss, style } = props
      if (task === undefined || task === null) return null
      const waiting = task.status !== 'failed'
      const reason = waiting ? (waitingLabel ?? '助手正在处理…') : (task.reason ?? '没有等到结果')
      const hint = waiting ? '' : (task.hint ?? '')
      return h('div', {
        role: 'status',
        'aria-live': 'polite',
        style: {
          display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap',
          marginTop: 10, padding: waiting ? '2px 0' : '9px 12px', borderRadius: RADIUS.sm,
          ...(waiting ? {} : { border: `1px solid ${TONES.amber.edge}`, background: TONES.amber.wash }),
          ...(style ?? {}),
        },
      }, [
        h('span', {
          key: 'dot',
          'aria-hidden': true,
          className: waiting ? 'iv-spin' : undefined,
          style: {
            width: 11, height: 11, marginTop: 4, flex: '0 0 auto', borderRadius: '50%',
            borderWidth: 1.5, borderStyle: 'solid',
            borderColor: waiting ? C.rule : TONES.amber.edge,
            borderTopColor: waiting ? C.accent : C.amber,
            background: waiting ? 'transparent' : C.amber,
          },
        }),
        h('div', { key: 'text', style: { flex: '1 1 200px', minWidth: 0, ...TYPE.sub, lineHeight: 1.6 } }, [
          h('div', { key: 'r', style: { color: waiting ? C.boneDim : C.amber } }, reason),
          hint === '' ? null : h('div', { key: 'h', style: { color: C.boneFaint, marginTop: 2 } }, hint),
        ]),
        waiting || typeof onRetry !== 'function'
          ? null
          : h('button', {
            key: 'retry',
            style: { ...S.btn(false, false), flex: '0 0 auto' },
            onClick: onRetry,
          }, retryLabel ?? '重试'),
        waiting || typeof onDismiss !== 'function'
          ? null
          : h('button', {
            key: 'dismiss',
            style: { ...S.btn(false, false), flex: '0 0 auto' },
            title: '清掉这条提示；助手那边照常跑',
            onClick: onDismiss,
          }, '忽略'),
      ])
    }

    /**
     * 图标按钮：行内动作，默认低调。
     *
     * `ghost` 为 true 时默认透明，悬停才显形（左栏的归档/删除用它）——
     * 一排文字按钮常驻会把「面试场次」变成一张表格。
     */
    function IconBtn(props) {
      const disabled = props.disabled === true
      const tone = props.tone
      const color = disabled ? C.boneFaint
        : tone === 'tally' ? C.tally
          : tone === 'amber' ? C.amber
            : C.boneDim
      return h('button', {
        type: 'button',
        title: props.title ?? props.label,
        'aria-label': props.label,
        disabled,
        className: props.ghost === true ? 'iv-ghost' : undefined,
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          padding: props.wide === true ? '6px 12px' : '6px',
          minWidth: props.wide === true ? undefined : 28, minHeight: 28,
          // 长写边框：调用方常常只覆盖 borderColor，简写+长写混用会被 React 警告。
          borderRadius: RADIUS.sm, borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
          background: 'transparent',
          color, cursor: disabled ? 'not-allowed' : 'pointer',
          fontFamily: F.ui, fontSize: TYPE.sub.fontSize, lineHeight: 1,
          ...(props.style ?? {}),
        },
        onClick: disabled ? undefined : props.onClick,
      }, props.children)
    }

    /** 标量读数：值 + 单位 + 标签。等宽数字，右对齐着看。 */
    function Stat(props) {
      const color = props.tone === 'amber' ? C.amber : props.tone === 'jade' ? C.jade : props.tone === 'tally' ? C.tally : C.bone
      return h('div', {
        style: {
          ...S.surface('raised'), borderRadius: RADIUS.md, padding: '10px 13px',
          minWidth: 0, flex: '1 1 0',
        },
      }, [
        h('div', {
          key: 'v',
          className: 'iv-nums',
          style: { fontFamily: F.mono, fontSize: TYPE.title.fontSize, fontWeight: 600, lineHeight: 1.25, color, letterSpacing: '0.02em' },
        }, [
          String(props.value ?? ''),
          props.unit === undefined
            ? null
            : h('span', { key: 'u', style: { fontSize: TYPE.meta.fontSize, color: C.boneFaint, marginLeft: 3 } }, props.unit),
        ]),
        h('div', { key: 'l', style: { ...TYPE.meta, fontFamily: F.mono, color: C.boneFaint, marginTop: 4, letterSpacing: '0.1em' } }, props.label),
      ])
    }

    /**
     * 空状态：**一句话 + 一个动作**。
     *
     * 不写说明书。空简历卡片不该解释「简历可以存进库重复使用」，
     * 只需要「还没有简历」和那个能点的地方。
     */
    function Empty(props) {
      return h('div', {
        style: {
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          gap: 10, padding: '26px 18px', borderRadius: RADIUS.md,
          border: `1px dashed ${C.rule}`, background: 'transparent', textAlign: 'center',
        },
      }, [
        props.icon === undefined ? null : h('div', {
          key: 'i',
          style: { color: C.boneFaint, opacity: 0.7, lineHeight: 0 },
        }, props.icon),
        h('div', { key: 't', style: { ...TYPE.sub, color: C.boneDim } }, props.title),
        props.action === undefined ? null : h('div', { key: 'a' }, props.action),
      ])
    }

    /**
     * 同时只允许一个「？」弹层活着。
     *
     * 上一版每个 `Hint` 各开各的：面试中右栏那四个状态 Pill 可以同时展开、
     * 互相盖住，不手动再点一次就永远挂在页面上。
     * 现在开一个就把别的关掉，并且点空白处 / Esc / 滚动都会收起。
     */
    const HINT_CLOSERS = new Set()
    function closeOtherHints(keep) {
      for (const close of [...HINT_CLOSERS]) {
        if (close !== keep) close()
      }
    }

    /**
     * 悬停/点击展开的说明层。
     *
     * **它是"设计说明书"的收容所。** 那些必须存在、但不该占常驻版面的
     * 解释（凭据从哪来、设备是谁挡的、模型下载到哪儿了）都进这里。
     *
     * 位置有三种，按容器形状选：
     *   · 默认 `align="left"`：弹层挂在触发点**左缘**；
     *   · `align="right"`：挂在**右缘**，适合右栏与卡片右侧；
     *   · `inline`：撑开一行，永远不会被裁掉，代价是会把后面的内容推下去。
     *
     * **非 inline 的弹层用 `position: fixed` + 打开时量一次坐标。**
     * 它经常活在 `overflow: auto/hidden` 的容器里（右栏、滚动的弹层层），
     * 绝对定位会被容器边缘裁掉——上一版「面试中」右栏的？弹层就是这样
     * 被截断的。fixed 不受容器裁剪；空间不够时自动翻到触发点上方。
     */
    function Hint(props) {
      const [open, setOpen] = useState(false)
      // 量出来的坐标只在客户端算；SSR 与首帧没有它，所以先不渲染弹层。
      const [spot, setSpot] = useState(undefined)
      const rootRef = useRef(null)
      const inline = props.inline === true
      const align = props.align === 'right' ? 'right' : 'left'
      const maxWidth = props.maxWidth ?? 300

      // 注册进「全局只留一个」的名单；卸载时退订。
      useEffect(() => {
        const close = () => setOpen(false)
        HINT_CLOSERS.add(close)
        return () => { HINT_CLOSERS.delete(close) }
      }, [])

      // 展开后：点别处、Esc、滚动/改窗口大小都收起。
      // 用 mousedown 而不是 click：触发按钮自己的 click 在 mousedown 之后，
      // 若在 mousedown 关掉，紧接着的 click 又把同一个打开——会闪一下。
      useEffect(() => {
        if (!open || inline) return undefined
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        const onDown = event => {
          const root = rootRef.current
          if (root !== null && event.target instanceof Node && root.contains(event.target)) return
          setOpen(false)
        }
        const onKey = event => { if (event.key === 'Escape') setOpen(false) }
        // 页面/容器滚动时收起（弹层是 fixed 的，不跟着滚，留着会脱位）。
        // 但弹层**自己**在滚时不算——长文案要能在弹层里滚着读。
        const onMove = event => {
          const root = rootRef.current
          if (root !== null && event.target instanceof Node && root.contains(event.target)) return
          setOpen(false)
        }
        if (typeof document.addEventListener === 'function') {
          document.addEventListener('mousedown', onDown, true)
          document.addEventListener('keydown', onKey)
        }
        if (typeof window.addEventListener === 'function') {
          window.addEventListener('scroll', onMove, true)
          window.addEventListener('resize', onMove)
        }
        return () => {
          if (typeof document.removeEventListener === 'function') {
            document.removeEventListener('mousedown', onDown, true)
            document.removeEventListener('keydown', onKey)
          }
          if (typeof window.removeEventListener === 'function') {
            window.removeEventListener('scroll', onMove, true)
            window.removeEventListener('resize', onMove)
          }
        }
      }, [open, inline])

      /** 打开：先量触发点的位置，再关掉别人。 */
      const openAt = () => {
        const root = rootRef.current
        if (root !== null && typeof window !== 'undefined' && typeof window.innerWidth === 'number') {
          const rect = root.getBoundingClientRect()
          const width = Math.min(maxWidth, Math.max(200, window.innerWidth - 16))
          let left = align === 'right' ? rect.right - width : rect.left
          left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - width - 8))
          // 下面放不下就翻到触发点上方（用 bottom 定位，不用 transform——
          // 入场动画也要用 transform，两者会打架）。
          const below = window.innerHeight - rect.bottom
          const flip = below < 200 && rect.top > below
          setSpot(flip
            ? { position: 'fixed', left, width, bottom: window.innerHeight - rect.top + 6 }
            : { position: 'fixed', left, width, top: rect.bottom + 6 })
        }
        closeOtherHints()
        setOpen(value => !value)
      }

      const toggle = () => {
        if (open) { setOpen(false); return }
        openAt()
      }

      return h('span', {
        ref: rootRef,
        style: { position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 },
      }, [
        h('span', { key: 'label', style: { minWidth: 0 } }, props.label),
        h('button', {
          key: 'toggle',
          type: 'button',
          'aria-expanded': open,
          'aria-haspopup': inline ? undefined : 'dialog',
          title: props.title ?? '说明',
          style: {
            flex: '0 0 auto', width: 24, height: 24, minWidth: 24, minHeight: 24,
            borderRadius: RADIUS.pill, cursor: 'pointer',
            border: `1px solid ${C.rule}`, background: open ? C.ink700 : 'transparent',
            color: open ? C.bone : C.boneFaint, fontFamily: F.mono, fontSize: TYPE.nano.fontSize, lineHeight: 1,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0,
          },
          onClick: toggle,
        }, '?'),
        open
          ? h('div', {
            key: 'body',
            role: inline ? undefined : 'dialog',
            style: {
              ...(inline
                ? {
                  flexBasis: '100%', width: '100%', marginTop: 6,
                  ...S.surface('stage'), padding: '10px 12px',
                  boxShadow: C.elev4,
                  ...TYPE.sub, color: C.boneDim, lineHeight: 1.7,
                  animation: 'ivRise 180ms var(--iv-ease) both',
                }
                : {
                  ...(spot ?? {}),
                  // 高到放不下时在弹层内部滚，而不是超出屏幕。
                  maxHeight: 'min(320px, calc(100vh - 24px))', overflowY: 'auto',
                  zIndex: 140,
                  ...S.surface('stage'), padding: '10px 12px',
                  // 弹层是**飘在一切之上**的：用最高一级 elevation。
                  boxShadow: C.elev4,
                  ...TYPE.sub, color: C.boneDim, lineHeight: 1.7,
                  animation: 'ivFade 140ms var(--iv-ease) backwards',
                }),
            },
          }, props.children)
          : null,
      ])
    }

    /**
     * A section with an eyebrow number, a serif title, and a right-hand slot.
     *
     * The eyebrow is a **step number** (01 / 02 / 03) — the preparation flow
     * really is a sequence (简历 → JD → 底稿), so numbering carries meaning
     * here rather than decorating.
     *
     * `index` 只影响入场错峰（`--iv-i`），不影响布局。
     */
    function Section(props) {
      return h('div', {
        className: 'iv-enter iv-lift',
        style: { ...S.card, ...(props.style ?? {}), ['--iv-i']: props.index ?? 0 },
      }, [
        h('div', { key: 'k1', style: S.cardHead }, [
          props.step !== undefined
            ? h('span', {
              key: 'step',
              className: 'iv-nums',
              style: { ...S.eyebrow, color: C.amber, paddingRight: 2, letterSpacing: '0.18em' },
            }, props.step)
            : null,
          h('span', { key: 'title', style: S.cardTitle }, props.title),
          props.extra !== undefined ? h('div', { key: 'extra', style: { marginLeft: 'auto', minWidth: 0 } }, props.extra) : null,
        ]),
        props.children,
      ])
    }

    /** A text field. */
    function Field(props) {
      return h('div', { style: { marginBottom: 10, minWidth: 0 } }, [
        h('label', { key: 'l', style: S.label }, props.label),
        h('input', {
          key: 'i',
          style: S.input,
          value: props.value ?? '',
          placeholder: props.placeholder,
          type: props.type ?? 'text',
          autoComplete: props.autoComplete ?? 'off',
          spellCheck: false,
          onChange: event => props.onChange(event.target.value),
        }),
      ])
    }

    /** A textarea. */
    function Area(props) {
      return h('div', { style: { marginBottom: 10, minWidth: 0 } }, [
        h('label', { key: 'l', style: S.label }, props.label),
        h('textarea', {
          key: 't',
          style: props.style === undefined ? S.textarea : { ...S.textarea, ...props.style },
          value: props.value ?? '',
          placeholder: props.placeholder,
          spellCheck: false,
          onChange: event => props.onChange(event.target.value),
          onKeyDown: props.onKeyDown,
        }),
      ])
    }

    /**
     * A collapsed block: the summary is always visible, the body is opt-in.
     *
     * Used for the **面试官底稿** — the checklist must be reachable in the
     * preparation phase but hidden by default, because a real candidate
     * never sees the interviewer's notes.
     */
    function Disclosure(props) {
      const [open, setOpen] = useState(props.defaultOpen === true)
      return h('div', null, [
        h('button', {
          key: 'toggle',
          type: 'button',
          style: {
            display: 'flex', alignItems: 'center', gap: 10, width: '100%',
            background: 'transparent', border: 'none', padding: '2px 0 10px',
            cursor: 'pointer', color: C.bone, fontFamily: F.ui, fontSize: TYPE.body.fontSize, textAlign: 'left',
          },
          onClick: () => setOpen(value => !value),
        }, [
          h('span', {
            key: 'chevron',
            style: {
              display: 'inline-block', width: 0, height: 0, flex: '0 0 auto',
              borderLeft: '4.5px solid transparent', borderRight: '4.5px solid transparent',
              borderTop: `5.5px solid ${C.boneFaint}`,
              transform: open ? 'rotate(0deg)' : 'rotate(-90deg)',
              transition: 'transform 160ms var(--iv-ease)',
            },
          }),
          h('span', {
            key: 'label',
            style: { flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
          }, props.summary),
          props.badge !== undefined ? h(Meta, { key: 'badge' }, props.badge) : null,
        ]),
        open
          ? h('div', { key: 'body', style: { borderTop: `1px solid ${C.ruleSoft}`, paddingTop: 12 } }, props.children)
          : null,
      ])
    }

    /** One checklist item row. */
    function ChecklistRow(props) {
      const item = props.item
      const levelTone = item.level === 'core' ? 'tally' : item.level === 'deep' ? 'amber' : 'faint'
      const levelText = item.level === 'core' ? '必问' : item.level === 'deep' ? '深挖' : '加分'
      return h('div', {
        style: {
          display: 'flex', gap: 12, alignItems: 'flex-start',
          padding: '9px 0', borderBottom: `1px solid ${C.ruleSoft}`,
        },
      }, [
        h(Pill, { key: 'lvl', tone: levelTone }, levelText),
        h('div', { key: 'body', style: { flex: '1 1 auto', minWidth: 0 } }, [
          h('div', {
            key: 'topic',
            style: {
              fontSize: TYPE.body.fontSize, lineHeight: 1.6,
              color: item.probed === true ? C.boneFaint : C.bone,
              textDecoration: item.probed === true ? 'line-through' : 'none',
            },
          }, item.topic),
          item.why !== undefined && item.why !== ''
            ? h('div', { key: 'why', style: { ...TYPE.sub, color: C.boneFaint, marginTop: 3 } }, item.why)
            : null,
        ]),
        h(Meta, { key: 'state', tone: item.probed === true ? 'jade' : undefined },
          item.probed === true ? '已问' : '待问'),
      ])
    }

    /**
     * The tally lamp — a real broadcast-style "on air" light.
     *
     * The one place in the whole plugin where oxidized red appears. Restraint
     * is what makes a signal read as a signal.
     */
    function Tally(props) {
      const on = props.on === true
      return h('span', {
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 7,
          fontFamily: F.mono, ...TYPE.meta, letterSpacing: '0.16em',
          color: on ? C.tally : C.boneFaint,
        },
      }, [
        h('span', {
          key: 'lamp',
          className: on ? 'iv-breathe' : undefined,
          style: {
            width: 7, height: 7, borderRadius: RADIUS.pill, display: 'block',
            background: on ? C.tally : 'transparent',
            border: `1px solid ${on ? C.tally : C.boneFaint}`,
            boxShadow: on ? `0 0 0 3px ${TONES.tally.wash}, 0 0 14px ${TONES.tally.glow}` : 'none',
            transition: 'box-shadow 200ms var(--iv-ease)',
          },
        }),
        h('span', { key: 'text' }, on ? 'REC' : 'STBY'),
      ])
    }

    /**
     * The clock + tally badge.
     *
     * 有摄像头时它压在画面右上角；没摄像头时它进板子的标题行——
     * 绝对定位的计时器在窄面板下会正好压住居中的标题。
     *
     * **它是个组件，不是工厂。** 工厂（`clockBadge(true)`）在数组里直接
     * 调用时，key 就没法由调用方给，`scripts/fix-keys.mjs` 会拦下。
     * 而且定义在渲染函数里的组件每帧都是新函数，React 会把它当成
     * 另一个组件卸载重建——所以它必须待在模块作用域。
     *
     * @param {{durationMs?: number, recording?: boolean, absolute?: boolean}} props
     */
    function ClockBadge(props) {
      const absolute = props.absolute === true
      return h('div', {
        style: {
          position: absolute ? 'absolute' : 'relative',
          top: absolute ? 14 : undefined,
          right: absolute ? 16 : undefined,
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '5px 11px', borderRadius: RADIUS.sm, background: C.clock,
          border: `1px solid ${C.rule}`, backdropFilter: 'blur(10px) saturate(1.2)',
          // 压在画面上的徽标要**浮**在画面之上：内高光 + 一层短影。
          boxShadow: `inset 0 1px 0 ${C.hiSoft}, 0 1px 3px rgba(0,0,0,0.45), 0 8px 20px -14px ${C.shadow}`,
        },
      }, [
        h(Meta, { key: 't', tone: 'bone', style: { letterSpacing: '0.08em', fontSize: TYPE.sub.fontSize } },
          formatClock(props.durationMs ?? 0)),
        h(Tally, { key: 'r', on: props.recording === true }),
      ])
    }

    /**
     * A segmented level meter — like the LED bar on a mixing desk.
     *
     * Segments (not a smooth bar) because a real meter is segmented: you
     * read "how close to clipping" at a glance, not "what is the percentage".
     */
    function SegmentedMeter(props) {
      const segments = 18
      const lit = Math.round(Math.min(1, props.level ?? 0) * segments)
      const hot = lit >= segments - 2
      // 电平表装在**凹槽**里：真调音台的表头是嵌进面板的，不是浮在上面。
      return h('div', {
        style: {
          display: 'flex', gap: 2, alignItems: 'flex-end',
          padding: '4px 7px', borderRadius: 7,
          background: C.well, boxShadow: C.inset,
          border: `1px solid ${C.ruleSoft}`,
        },
      },
        Array.from({ length: segments }, (_, index) => {
          const on = index < lit
          const height = 6 + Math.round((index / segments) * 10)
          const color = index < segments * 0.65 ? C.jade : index < segments * 0.85 ? C.amber : C.tally
          return h('span', {
            key: `s${index}`,
            style: {
              width: 4, height: `${height}px`, borderRadius: 1,
              background: on ? color : C.ink700,
              opacity: on ? 1 : 0.55,
              // 亮起的段自带一点自己的光——LED 是发光的，不是涂色的。
              boxShadow: on ? `0 0 6px ${color}` : 'none',
              transition: 'background 80ms linear, box-shadow 80ms linear',
            },
          })
        })
        .concat([
          h('span', {
            key: 'peak',
            style: {
              marginLeft: 6, fontFamily: F.mono, ...TYPE.nano,
              color: hot ? C.tally : C.boneFaint, letterSpacing: '0.08em',
            },
          }, hot ? 'PEAK' : ''),
        ]))
    }

    /** A minimal markdown renderer (fenced code, headings, ul/ol, hr, bold, code, quotes, aligned tables). */
    function Markdown(props) {
      const text = String(props.text ?? '')
      const blocks = text.split('\n')
      const rendered = []
      let listItems = []
      let listKind = undefined
      let listStart = 1
      let tableRows = []
      let tableHasHeader = false
      let tableAligns = []
      let codeFence = undefined

      const flushList = () => {
        if (listItems.length === 0) return
        const tag = listKind === 'ol' ? 'ol' : 'ul'
        rendered.push(h(tag, {
          key: `${tag}${rendered.length}`,
          ...(tag === 'ol' && listStart !== 1 ? { start: listStart } : {}),
          style: { margin: '6px 0 14px', paddingLeft: 20, lineHeight: 1.85 },
        }, listItems.map((item, index) => h('li', {
          key: `li${index}`,
          style: { fontSize: TYPE.body.fontSize, color: C.boneDim, marginBottom: 4 },
        }, inline(item)))))
        listItems = []
        listKind = undefined
        listStart = 1
      }

      const flushTable = () => {
        if (tableRows.length === 0) return
        const colCount = tableRows.reduce((max, row) => Math.max(max, row.length), 0)
        const headRow = tableHasHeader ? tableRows[0] : undefined
        const bodyRows = tableHasHeader ? tableRows.slice(1) : tableRows
        const aligns = tableAligns
        rendered.push(h('div', {
          key: `tblw${rendered.length}`,
          style: { overflowX: 'auto', margin: '8px 0 16px' },
        }, h('table', {
          key: 'tbl',
          style: {
            width: '100%', borderCollapse: 'collapse',
            fontSize: TYPE.sub.fontSize, lineHeight: 1.65,
          },
        }, [
          headRow === undefined
            ? null
            : h('thead', { key: 'th' }, h('tr', {
              style: { borderBottom: `1px solid ${C.rule}` },
            }, Array.from({ length: colCount }, (_, ci) => h('th', {
              key: `h${ci}`,
              style: {
                padding: '8px 12px 8px 0',
                textAlign: aligns[ci] ?? 'left',
                fontFamily: F.mono, fontSize: TYPE.meta.fontSize, fontWeight: 600,
                letterSpacing: '0.1em', color: C.boneFaint, whiteSpace: 'nowrap',
              },
            }, inline(headRow[ci] ?? ''))))),
          bodyRows.length === 0
            ? null
            : h('tbody', { key: 'tb' }, bodyRows.map((row, ri) => h('tr', {
              key: `r${ri}`,
              style: { borderBottom: `1px solid ${C.ruleSoft}` },
            }, Array.from({ length: colCount }, (_, ci) => h('td', {
              key: `c${ci}`,
              style: {
                padding: '8px 12px 8px 0',
                textAlign: aligns[ci] ?? 'left',
                color: ci === 0 ? C.bone : C.boneDim,
                verticalAlign: 'top',
              },
            }, inline(row[ci] ?? '')))))),
        ])))
        tableRows = []
        tableHasHeader = false
        tableAligns = []
      }

      const flushCodeFence = () => {
        if (codeFence === undefined) return
        const { lang, lines } = codeFence
        codeFence = undefined
        rendered.push(h('div', {
          key: `code${rendered.length}`,
          className: 'iv-well',
          style: {
            margin: '10px 0 14px', padding: '12px 14px',
            borderRadius: RADIUS.md, overflowX: 'auto',
          },
        }, [
          lang !== ''
            ? h(Meta, { key: 'lang', style: { display: 'block', marginBottom: 6 } }, lang)
            : null,
          h('pre', {
            key: 'pre',
            style: {
              margin: 0, fontFamily: F.mono, fontSize: TYPE.sub.fontSize,
              lineHeight: 1.72, color: C.bone, whiteSpace: 'pre', tabSize: 2,
            },
          }, h('code', { style: { fontFamily: F.mono } }, lines.join('\n'))),
        ]))
      }

      for (const rawLine of blocks) {
        const line = rawLine.replace(/\r$/, '')
        const trimmed = line.trim()

        // ① 围栏代码块：保留原始缩进，绝不把代码里的 # / - / * 解析成标题或列表。
        if (codeFence !== undefined) {
          const closeRe = new RegExp(`^${codeFence.marker}{${codeFence.len},}\\s*$`)
          if (closeRe.test(trimmed)) {
            flushCodeFence()
          } else {
            codeFence.lines.push(line)
          }
          continue
        }
        const openFence = /^(`{3,}|~{3,})\s*([^\s`~]*).*$/.exec(trimmed)
        if (openFence !== null) {
          flushList()
          flushTable()
          codeFence = {
            marker: openFence[1][0],
            len: openFence[1].length,
            lang: openFence[2] ?? '',
            lines: [],
          }
          continue
        }

        // ④ 多列表格：连续行聚合为原生 <table>，保证列宽对齐。
        if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length >= 2) {
          flushList()
          const cells = trimmed.slice(1, -1).split('|').map(cell => cell.trim())
          const isSeparator = cells.length > 0 && cells.every(cell => cell === '' || /^:?-{2,}:?$/.test(cell))
          if (isSeparator) {
            if (tableRows.length > 0) tableHasHeader = true
            tableAligns = cells.map(cell => {
              if (cell.startsWith(':') && cell.endsWith(':')) return 'center'
              if (cell.endsWith(':')) return 'right'
              return 'left'
            })
          } else {
            tableRows.push(cells)
          }
          continue
        }
        flushTable()

        // ③ 水平分割线（--- / *** / ___，须在列表前判定）。
        if (/^(?:-\s*){3,}$|^(?:\*\s*){3,}$|^(?:_\s*){3,}$/.test(trimmed)) {
          flushList()
          rendered.push(h('hr', {
            key: `hr${rendered.length}`,
            style: { border: 'none', borderTop: `1px solid ${C.ruleSoft}`, margin: '16px 0' },
          }))
          continue
        }

        // **列表项的折行。** 简历里一条 bullet 经常被手工折成两行（第二行缩进两个空格）。
        if (listItems.length > 0 && /^\s{2,}\S/.test(line)
          && !/^[-*+]\s+/.test(trimmed) && !/^\d+\.\s+/.test(trimmed)) {
          listItems[listItems.length - 1] = `${listItems[listItems.length - 1]} ${trimmed}`
          continue
        }
        const unordered = /^[-*+]\s+(.*)$/.exec(trimmed)
        if (unordered !== null) {
          if (listKind !== 'ul') {
            flushList()
            listKind = 'ul'
          }
          listItems.push(unordered[1])
          continue
        }
        // ② 有序列表（1. 2. 3.）。
        const ordered = /^(\d+)\.\s+(.*)$/.exec(trimmed)
        if (ordered !== null) {
          if (listKind !== 'ol') {
            flushList()
            listKind = 'ol'
            listStart = Number(ordered[1]) || 1
          }
          listItems.push(ordered[2])
          continue
        }

        flushList()
        if (trimmed === '') continue

        // ③ 标题（# ~ ######），收敛至 DESIGN.md §2 六档标准字号。
        const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
        if (heading !== null) {
          const level = heading[1].length
          const sizes = [
            TYPE.display.fontSize,
            TYPE.title.fontSize,
            TYPE.title.fontSize,
            TYPE.body.fontSize,
            TYPE.sub.fontSize,
            TYPE.meta.fontSize,
          ]
          rendered.push(h('div', {
            key: `h${rendered.length}`,
            style: {
              fontFamily: level <= 3 ? F.display : level === 6 ? F.mono : F.ui,
              fontSize: sizes[level - 1],
              fontWeight: 600,
              marginTop: level === 1 ? 8 : level <= 3 ? 20 : 14,
              marginBottom: level <= 3 ? 8 : 6,
              color: level <= 4 ? C.bone : level === 5 ? C.boneDim : C.boneFaint,
              letterSpacing: level === 6 ? '0.14em' : '0.012em',
              lineHeight: 1.35,
              paddingBottom: level <= 2 ? 8 : 0,
              borderBottom: level <= 2 ? `1px solid ${C.ruleSoft}` : 'none',
            },
          }, inline(heading[2])))
          continue
        }
        if (trimmed.startsWith('> ') || trimmed === '>') {
          rendered.push(h('div', {
            key: `q${rendered.length}`,
            style: {
              borderLeft: `2px solid ${C.amber}`, paddingLeft: 14, margin: '12px 0',
              color: C.boneDim, fontFamily: F.display, fontSize: TYPE.body.fontSize, lineHeight: 1.75,
            },
          }, inline(trimmed.slice(1).trim())))
          continue
        }
        rendered.push(h('div', {
          key: `p${rendered.length}`,
          style: { fontSize: TYPE.body.fontSize, color: C.boneDim, lineHeight: 1.85, marginBottom: 11 },
        }, inline(trimmed)))
      }
      flushCodeFence()
      flushList()
      flushTable()
      return h('div', { style: { lineHeight: 1.7 } }, rendered)
    }

    /** Inline markdown: `code`, **bold** (including inner * like **O(N * M)**), *italic*. */
    function inline(text, prefix = 'i') {
      const pieces = []
      const pattern = /(`[^`]+`|\*\*\S(?:.*?\S)?\*\*|\*[^\s*](?:[^*]*?[^\s*])?\*)/g
      let last = 0
      let match
      let key = 0
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) pieces.push(text.slice(last, match.index))
        const token = match[0]
        const itemKey = `${prefix}${key++}`
        if (token.startsWith('`')) {
          pieces.push(h('code', {
            key: itemKey,
            style: {
              ...S.mono, background: C.field, padding: '2px 6px', borderRadius: 5,
              fontSize: TYPE.sub.fontSize, color: C.amber, border: `1px solid ${C.ruleSoft}`,
            },
          }, token.slice(1, -1)))
        } else if (token.startsWith('**')) {
          pieces.push(h('strong', {
            key: itemKey,
            style: { color: C.bone, fontWeight: 600 },
          }, inline(token.slice(2, -2), `${itemKey}_`)))
        } else {
          pieces.push(h('em', {
            key: itemKey,
            style: { color: C.boneFaint },
          }, inline(token.slice(1, -1), `${itemKey}_`)))
        }
        last = match.index + token.length
      }
      if (last < text.length) pieces.push(text.slice(last))
      return pieces
    }

    /**
     * One statistic tile.
     *
     * 走 `h(...)` 而不是裸调用组件——裸调用时 React 没法给它 key
     * （key 不能从 props 透传，React 会把它摘掉）。这里用数据驱动
     * 的 map，每行自带 key，key 由 React 直接管理。
     *
     * @param {{key: string, label: string, value: string|number, unit?: string, tone?: string}} row
     */
    function statTile(row) {
      return h(Stat, { key: row.key, value: row.value, unit: row.unit, label: row.label, tone: row.tone })
    }

    /**
     * 离开面试间前的确认弹窗。
     *
     * **两件事必须说清楚**：会关掉什么（摄像头/麦克风）、以及现在是不是
     * 正在面试（二次确认，防误触）。`second` 为 true 时按钮文案变成
     * 「再次点击确认离开」——不是防呆，是防手滑。
     */
    function GuardDialog(props) {
      const { guard, onCancel, onToggleRemember, onConfirm } = props
      const danger = guard.inInterview === true
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onCancel?.()
          }
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
      }, [onCancel])
      return h('div', {
        style: S.overlay,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': danger ? '正在面试中，确定要离开？' : '离开面试间？',
        onClick: event => { if (event.target === event.currentTarget) onCancel?.() },
      }, [
        h('div', { key: 'm', style: S.modal }, [
          h('div', { key: 't', style: { ...S.cardTitle, marginBottom: 8 } },
            danger ? '正在面试中，确定要离开？' : '离开面试间？'),
          h('div', { key: 'd', style: S.hint },
            danger
              ? '这场面试正在进行。离开会关闭摄像头与麦克风，并中断当前这一轮。'
              : '离开会关闭正在使用的摄像头与麦克风。'),
          h('label', {
            key: 'r',
            style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, fontSize: TYPE.sub.fontSize, color: C.boneDim, cursor: 'pointer' },
          }, [
            h('input', {
              key: 'c', type: 'checkbox', checked: guard.remember === true,
              onChange: event => onToggleRemember(event.target.checked),
            }),
            h('span', { key: 's' }, '以后不再提醒（可在设置页恢复）'),
          ]),
          h('div', { key: 'b', style: { display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 18 } }, [
            h('button', { key: 'cancel', style: S.btn(false, false), onClick: onCancel }, '留在面试间'),
            h('button', {
              key: 'ok',
              style: S.btn(danger ? 'tally' : 'primary', false),
              // 文案跟**点击进度**走：第一次是「确认离开」，点过之后才提示
              // 「再次点击确认离开」——否则一上来就让人"再次"，会读成废话。
              onClick: onConfirm,
            }, danger && guard.second === true ? '再次点击确认离开' : '确认离开'),
          ]),
        ]),
      ])
    }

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

    // ── live interview view ───────────────────────────────────────────────

    /**
     * 非响应式叶子电平表：内部独立跑 rAF 直接更新 18 段 LED 与 PEAK 节点样式。
     *
     * 外观与 `SegmentedMeter` 完全同构，但全程 0 次 React `setState`，
     * 彻底消灭开麦期间 `LiveView` 60–120 fps 全树重渲染风暴。
     *
     * @param {{readLevel?: () => number, active?: boolean}} props
     */
    function LiveSegmentedMeter(props) {
      const { readLevel, active } = props
      const segments = 18
      const barRefs = useRef([])
      const peakRef = useRef(null)
      const lastLitRef = useRef(-1)

      useEffect(() => {
        const paint = lit => {
          if (lit === lastLitRef.current) return
          lastLitRef.current = lit
          const hot = lit >= segments - 2
          for (let index = 0; index < segments; index += 1) {
            const node = barRefs.current[index]
            if (node === null || node === undefined) continue
            const on = index < lit
            const color = index < segments * 0.65 ? C.jade : index < segments * 0.85 ? C.amber : C.tally
            node.style.background = on ? color : C.ink700
            node.style.opacity = on ? '1' : '0.55'
            node.style.boxShadow = on ? `0 0 6px ${color}` : 'none'
          }
          const peakNode = peakRef.current
          if (peakNode !== null && peakNode !== undefined) {
            peakNode.textContent = hot ? 'PEAK' : ''
            peakNode.style.color = hot ? C.tally : C.boneFaint
          }
        }

        if (!active || typeof readLevel !== 'function') {
          paint(0)
          return undefined
        }

        let raf = 0
        const tick = () => {
          const level = readLevel()
          const lit = Math.round(Math.min(1, Math.max(0, level)) * segments)
          paint(lit)
          raf = requestFrame(tick)
        }
        raf = requestFrame(tick)
        return () => {
          cancelFrame(raf)
          paint(0)
        }
      }, [active, readLevel])

      return h('div', {
        style: {
          display: 'flex', gap: 2, alignItems: 'flex-end',
          padding: '4px 7px', borderRadius: 7,
          background: C.well, boxShadow: C.inset,
          border: `1px solid ${C.ruleSoft}`,
        },
      },
        Array.from({ length: segments }, (_, index) => {
          const height = 6 + Math.round((index / segments) * 10)
          return h('span', {
            key: `lms${index}`,
            ref: node => { barRefs.current[index] = node },
            style: {
              width: 4, height: `${height}px`, borderRadius: 1,
              background: C.ink700,
              opacity: 0.55,
              boxShadow: 'none',
              transition: 'background 80ms linear, box-shadow 80ms linear',
            },
          })
        }).concat([
          h('span', {
            key: 'lmpeak',
            ref: peakRef,
            style: {
              marginLeft: 6, fontFamily: F.mono, ...TYPE.nano,
              color: C.boneFaint, letterSpacing: '0.08em',
            },
          }, ''),
        ]))
    }

    const SESSION_SSE_EVENTS = [
      'turn.appended',
      'checklist.updated',
      'session.updated',
      'task.updated',
      'scratchpad.updated',
      'recording.updated',
      'sync.required',
    ]

    /**
     * 订阅单场面试的 SSE 实时事件流（`/interviewer/api/sessions/<id>/events`）。
     *
     * - 内部不持有 React state，空闲期（含服务端心跳注释帧）0 次重渲染；
     * - 断线按 1s → 2s → 4s → 8s → 15s 指数退避重连，重连携带 `lastEventId` 游标；
     * - 环境无 `EventSource`（SSR / 渲染探针）或静态假数据预览无后端时静默退化为原轮询；
     * - 连接状态变化时通过 `handlers.onRealtime(connected)` 通知外层面板。
     *
     * @param {string|undefined} sessionId
     * @param {{
     *   onEvent?: (eventType: string, payload: any) => void,
     *   onTurnAppended?: (turn: object, payload: any) => void,
     *   onRecordingUpdated?: (payload: any) => void,
     *   onRealtime?: (connected: boolean) => void,
     * }} handlers
     */
    function useSessionEvents(sessionId, handlers) {
      const handlersRef = useRef(handlers)
      handlersRef.current = handlers

      useEffect(() => {
        if (typeof sessionId !== 'string' || sessionId === '') return undefined
        const EventSourceCtor = typeof EventSource === 'function'
          ? EventSource
          : (typeof window !== 'undefined' && typeof window.EventSource === 'function' ? window.EventSource : undefined)
        if (typeof EventSourceCtor !== 'function') return undefined
        // 静态预览环境（dev/preview.html 用 __FIXTURES__ 劫持 fetch，无真实 SSE 路由）且未注入测试桩时静默退化。
        if (typeof window !== 'undefined'
          && window.__FIXTURES__ !== undefined
          && /\[native code\]/.test(Function.prototype.toString.call(EventSourceCtor))) {
          return undefined
        }

        let disposed = false
        let source
        let retryTimer
        let retryAttempt = 0
        let connected = false
        let lastEventId

        const reportRealtime = next => {
          if (connected === next) return
          connected = next
          handlersRef.current?.onRealtime?.(next)
        }

        const clearRetry = () => {
          if (retryTimer !== undefined) {
            clearTimeout(retryTimer)
            retryTimer = undefined
          }
        }

        const closeSource = () => {
          if (source !== undefined) {
            const current = source
            source = undefined
            current.onopen = null
            current.onerror = null
            try { current.close() } catch { /* 已关闭 */ }
          }
        }

        const parsePayload = raw => {
          if (typeof raw !== 'string' || raw === '') return undefined
          try {
            return JSON.parse(raw)
          } catch {
            return undefined
          }
        }

        const rememberCursor = (event, payload) => {
          if (typeof event?.lastEventId === 'string' && event.lastEventId !== '') {
            lastEventId = event.lastEventId
          } else if (payload !== null && typeof payload === 'object'
            && Number.isSafeInteger(payload.lastEventId) && payload.lastEventId >= 0) {
            lastEventId = String(payload.lastEventId)
          }
        }

        const scheduleReconnect = () => {
          if (disposed || retryTimer !== undefined) return
          const delay = Math.min(15000, 1000 * (2 ** retryAttempt))
          retryAttempt = Math.min(retryAttempt + 1, 10)
          retryTimer = setTimeout(() => {
            retryTimer = undefined
            connect()
          }, delay)
        }

        const connect = () => {
          if (disposed) return
          clearRetry()
          closeSource()
          const baseUrl = `/interviewer/api/sessions/${encodeURIComponent(sessionId)}/events`
          const url = lastEventId !== undefined
            ? `${baseUrl}?lastEventId=${encodeURIComponent(lastEventId)}`
            : baseUrl
          let instance
          try {
            instance = new EventSourceCtor(url)
          } catch {
            reportRealtime(false)
            scheduleReconnect()
            return
          }
          source = instance

          instance.onopen = () => {
            if (disposed || source !== instance) return
            retryAttempt = 0
            reportRealtime(true)
          }

          if (typeof instance.addEventListener === 'function') {
            instance.addEventListener('connected', event => {
              if (disposed || source !== instance) return
              const payload = parsePayload(event?.data)
              rememberCursor(event, payload)
              retryAttempt = 0
              reportRealtime(true)
            })

            for (const eventType of SESSION_SSE_EVENTS) {
              instance.addEventListener(eventType, event => {
                if (disposed || source !== instance) return
                const payload = parsePayload(event?.data)
                rememberCursor(event, payload)
                if (eventType === 'turn.appended' && payload?.turn !== undefined) {
                  handlersRef.current?.onTurnAppended?.(payload.turn, payload)
                }
                if (eventType === 'recording.updated') {
                  handlersRef.current?.onRecordingUpdated?.(payload)
                }
                handlersRef.current?.onEvent?.(eventType, payload)
              })
            }
          }

          instance.onerror = () => {
            if (disposed || source !== instance) return
            closeSource()
            reportRealtime(false)
            scheduleReconnect()
          }
        }

        connect()

        return () => {
          disposed = true
          clearRetry()
          closeSource()
          reportRealtime(false)
        }
      }, [sessionId])
    }

    /** The live interview view: the stage is the main event. */
    function LiveView(props) {
      const { session, config, onChanged, onRealtime, notify } = props
      const sessionId = session?.session?.id
      const media = useMedia()
      // **面试全程的连续录制**（不是「录一段」）：每 5 秒把一块推到 Host 的
      // 同一个文件里，人在面试中不用管它（AGENTS §6.15）。
      const autoRecorder = useChunkRecorder({
        stream: media.stream,
        sessionId: sessionId ?? '',
      })
      // 服务端识别要**纯音频**：从音视频合流里单独取音轨。
      const audioOnly = useMemo(() => {
        if (media.stream === undefined) return undefined
        const tracks = media.stream.getAudioTracks()
        return tracks.length > 0 ? new MediaStream(tracks) : undefined
      }, [media.stream])
      const audioRecorder = useRecorder(audioOnly)
      // 语音链路：识别走宿主 / 服务端 / 浏览器，播报走模型 / 免密钥自然音 / 浏览器。
      // 4 秒轮询：带 signal 与指纹比对，内容不变绝不触发重渲染。
      const voiceStatus = usePoll(
        signal => apiGet('voice', undefined, { signal }),
        4000,
        [],
        data => (data === undefined ? undefined : JSON.stringify(data)),
      )
      const interviewLanguage = session?.session?.language
      const speechLocale = typeof speechLocaleFor === 'function' ? speechLocaleFor(interviewLanguage) : 'zh-CN'
      const speechConfig = useMemo(() => ({ ...config, sessionId, interviewLanguage }), [config, sessionId, interviewLanguage])
      const tts = useSpeech(voiceStatus.data?.tts, speechConfig)
      const videoRef = useRef(null)
      const [answer, setAnswer] = useState('')
      const [speaking, setSpeaking] = useState(false)
      // 一条按钮走完整条申请链路时的分步反馈。
      const [acquireStage, setAcquireStage] = useState(undefined)
      // 「开始面试」里正在准备设备的中间态（按钮文案要跟着走）。
      const [preparing, setPreparing] = useState(false)
      const lastQuestionRef = useRef('')

      // ── 话轮状态机（docs/TURN-TAKING.md §3）─────────────────────────────
      //
      // 唯一真源在客户端（它拥有麦克风/VAD/TTS 的实时状态）；Host 只持久化
      // 粗粒度会话状态（running/paused），不镜像细粒度话轮相态。
      const status = session?.session?.status
      const running = status === 'running'
      const paused = status === 'paused'
      // 已结束 ≠ 作废：还能续接（见 continueSession / continueBoard）。
      const isDone = status === 'done'
      /** idle | questioning（播报提问）| listening | submitting（反悔窗口）| thinking */
      const [turnPhase, setTurnPhase] = useState('idle')
      const turnPhaseRef = useRef(turnPhase)
      turnPhaseRef.current = turnPhase
      // 自动/手动：本地覆盖立即生效（Live 页快捷切换），异步写 settings（§4.3）。
      const [modeOverride, setModeOverride] = useState(undefined)
      // 自动链路失败只降级**本会话**、不偷改用户设置（§4.4）；恢复要显式再点「自动」。
      const [autoDegraded, setAutoDegraded] = useState(false)
      // 反悔窗口倒计时（§3.2，固定 2s）：{deadline, remaining}。
      const [countdown, setCountdown] = useState(undefined)
      const countdownRef = useRef(undefined)
      countdownRef.current = countdown
      const countdownTimerRef = useRef(undefined)
      // 长沉默的提示/派活结果（§3.3）。
      const [longSilence, setLongSilence] = useState(undefined)
      // thinking 超时或宿主 live 会话已停跑但没收到新提问时的唤醒提示。
      const [thinkingStalled, setThinkingStalled] = useState(undefined)
      const [wakingInterviewer, setWakingInterviewer] = useState(false)
      const thinkingStartedAtRef = useRef(0)
      const wakeAttemptRef = useRef(0)
      // 截断转录按需加载的全量历史缓存。
      const [fullTranscript, setFullTranscript] = useState({ sessionId: undefined, rows: undefined, loading: false })
      // SSE turn.appended 本地即时合并缓冲（按 seq 去重，轮询赶上后自动消解无闪烁）。
      const [sseTurns, setSseTurns] = useState({ sessionId: undefined, rows: [] })
      const sseTurnsRef = useRef(sseTurns)
      sseTurnsRef.current = sseTurns
      // 单场音色与语速覆盖（初值派生自 session.voicePrefs，本地改动立即响应并写回 POST sessions/<id>）。
      const [localVoicePrefs, setLocalVoicePrefs] = useState({ sessionId: undefined, ttsVoice: undefined, ttsRate: undefined })
      const [voiceOptions, setVoiceOptions] = useState([])
      const voiceOptionsRef = useRef(voiceOptions)
      voiceOptionsRef.current = voiceOptions
      const voiceSaveFlightRef = useRef({ busy: false, queued: undefined })
      const answerRef = useRef(answer)
      answerRef.current = answer
      /** 倒计时到点要调「当前这一版」submitAnswer：用 ref，避免定时器拿旧闭包。 */
      const submitRef = useRef(undefined)
      const autoStartTriedRef = useRef(false)
      const spokeRef = useRef(false)
      const speakingRef = useRef(speaking)
      speakingRef.current = speaking
      const ttsRef = useRef(tts)
      ttsRef.current = tts
      const configRef = useRef(config)
      configRef.current = config

      const answerSegmentsRef = useRef([])
      /** 识别到的一句追加进草稿（用户可以改，所以只追加不覆盖）。 */
      const appendRecognized = useCallback((text, meta) => {
        if (typeof text !== 'string' || text.trim() === '') return
        // 每一段都带一份语流原始测量；这一轮回答结束时一起上报。
        if (meta?.segment !== undefined) {
          answerSegmentsRef.current = [...answerSegmentsRef.current, meta.segment]
        }
        setLongSilence(undefined)
        setAnswer(previous => `${previous}${previous.trim() === '' ? '' : ' '}${text.trim()}`)
      }, [])

      const asrMode = voiceStatus.data?.asr?.mode ?? 'browser'
      // 宿主/服务端模式用分段识别（它们只收整段录音）；浏览器模式用 Web Speech。
      const serverAsr = asrMode === 'host' || asrMode === 'server'

      // ── 自动 / 手动（§4）：开关只管「话轮结束判定 + 自动提交」，不管派活 ──
      //
      // manual 下手动点「提交回答」同样唤醒助手（P0 联动在 Host 的
      // appendTurn 里，永远生效）——手动是完整平行主线，不是降级品。
      const answerModeSetting = modeOverride ?? config?.answerMode ?? 'manual'
      const autoDetectWanted = answerModeSetting === 'auto' && !autoDegraded
      // 判定依赖分段识别的 VAD 时间线与「转写完成」信号：浏览器识别下不可用（§4.4）。
      const autoDetectAvailable = serverAsr
      const autoDetectActive = running && !paused && autoDetectWanted && autoDetectAvailable
      const turnEndSilenceMs = Number.isFinite(config?.turnEndSilenceMs) ? config.turnEndSilenceMs : 2000

      /** 取消反悔窗口。reason='edit' = 用户动了草稿：本会话切手动（§3.2）。 */
      const cancelCountdown = useCallback(reason => {
        if (countdownRef.current === undefined) return
        if (countdownTimerRef.current !== undefined) {
          clearInterval(countdownTimerRef.current)
        }
        countdownTimerRef.current = undefined
        setCountdown(undefined)
        if (reason === 'edit') setModeOverride('manual')
        if (turnPhaseRef.current === 'submitting') setTurnPhase('listening')
      }, [])

      /** 卸载清理：不留悬空的倒计时定时器。 */
      useEffect(() => () => {
        if (countdownTimerRef.current !== undefined) {
          clearInterval(countdownTimerRef.current)
        }
      }, [])

      /** 话轮结束判定 → 进 2 秒反悔窗口（自动提交 ≠ 静默发送，§3.2）。 */
      const scheduleCountdown = useCallback(() => {
        if (typeof setInterval !== 'function') return
        if (turnPhaseRef.current !== 'listening') return
        // 空草稿永远不自动提交（那是长沉默的路，不是答完）。
        if (answerRef.current.trim() === '') return
        const deadline = Date.now() + 2000
        setTurnPhase('submitting')
        setCountdown({ deadline, remaining: 2000 })
        countdownTimerRef.current = setInterval(() => {
          const remaining = deadline - Date.now()
          if (remaining <= 0) {
            if (countdownTimerRef.current !== undefined) clearInterval(countdownTimerRef.current)
            countdownTimerRef.current = undefined
            setCountdown(undefined)
            // 走**现有** submitAnswer 同一条路（同一个 service 方法，§6 纪律）。
            void submitRef.current?.(true)
            return
          }
          setCountdown({ deadline, remaining })
        }, 100)
      }, [])

      const webAsr = useAsr(appendRecognized, speechLocale)
      const segmentAsr = useSegmentAsr(appendRecognized, {
        stream: audioOnly,
        sessionId,
        language: interviewLanguage === 'en' ? 'en' : (voiceStatus.data?.asr?.language ?? 'zh'),
        realtime: config?.asrRealtime !== false,
        // 双层静音（§3.1）：450ms 转写分段照旧不动；这里是第二层话轮判定，
        // 共用同一条 VAD 帧时间线。armed/judge 每帧从 ref 读最新值。
        turnEnd: {
          // submitting 期间也要听见「重新开口」（取消倒计时），所以 armed 覆盖它；
          // 与模式无关——长沉默观察在 manual 下也要工作（只提示，不派活）。
          armed: running && !paused && (turnPhase === 'listening' || turnPhase === 'submitting'),
          // 半双工门控：播报提问期间不判定（扬声器回声）；thinking 期间不判定
          // （一次回答只派活一次——新问题到达前，说的话进草稿不自动提交）。
          judge: autoDetectActive && turnPhase === 'listening' && !tts.speaking,
          listen: running && !paused && turnPhase === 'listening',
          // 回声治理：面试官正在播报（questioning 相位或 tts.speaking）时屏蔽转写，
          // 并在退出 echoGuard 时立刻清空残余回声尾巴与跨轮停顿基线。
          echoGuard: running && !paused && (turnPhase === 'questioning' || tts.speaking),
          silenceMs: turnEndSilenceMs,
        },
        onVoiceStart: () => {
          setLongSilence(undefined)
          if (turnPhaseRef.current === 'submitting') cancelCountdown()
        },
        onTurnEnd: () => { scheduleCountdown() },
        onLongSilence: info => {
          // 长沉默 ≠ 答完（§3.3）：auto 派**事实**给助手换小切口重问；
          // manual 只显示提示，不派活。
          const seconds = Number(info?.seconds ?? 0)
          if (!autoDetectActive) {
            setLongSilence({ seconds, dispatched: false })
            return
          }
          void apiPost(`sessions/${sessionId}/silence`, { seconds })
            .then(() => { setLongSilence({ seconds, dispatched: true }) })
            .catch(failure => {
              setLongSilence({ seconds, dispatched: false })
              notify('长沉默没派出去', failure instanceof Error ? failure.message : String(failure), 'error')
            })
        },
      })
      const asr = serverAsr ? segmentAsr : webAsr

      /** 让宿主开始准备它的语音模型（首次要下载）。 */
      const prepareSpeech = useCallback(async () => {
        try {
          const result = await apiPost('voice/prepare', {})
          notify(result.ok === true ? '已开始准备' : '准备没启动', result.reason ?? '', result.ok === true ? 'ok' : 'error')
          voiceStatus.refresh()
        } catch (failure) {
          notify('准备失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, voiceStatus.refresh])

      // 摄像头画面挂到 <video> 上。
      useEffect(() => {
        const element = videoRef.current
        if (element === null || element === undefined) return
        element.srcObject = media.stream ?? null
      }, [media.stream])

      const rawTranscript = session?.transcript ?? []
      const rawTranscriptRef = useRef(rawTranscript)
      rawTranscriptRef.current = rawTranscript

      const sameTurnRow = (a, b) => (
        a?.seq !== undefined && b?.seq !== undefined
          ? a.seq === b.seq
          : a?.ts === b?.ts && a?.role === b?.role && a?.text === b?.text
      )

      useSessionEvents(sessionId, {
        onRealtime,
        onEvent: () => { onChanged?.() },
        onTurnAppended: turn => {
          if (turn === null || typeof turn !== 'object' || typeof turn.text !== 'string') return
          if (rawTranscriptRef.current.some(row => sameTurnRow(row, turn))) return
          const buffered = sseTurnsRef.current.sessionId === sessionId ? sseTurnsRef.current.rows : []
          if (buffered.some(row => sameTurnRow(row, turn))) return
          setSseTurns(previous => {
            const base = previous.sessionId === sessionId ? previous.rows : []
            if (base.some(row => sameTurnRow(row, turn))) return previous
            const pruned = base.filter(row => !rawTranscriptRef.current.some(existing => sameTurnRow(existing, row)))
            return { sessionId, rows: [...pruned, turn] }
          })
        },
        onRecordingUpdated: payload => {
          const action = payload?.action
          if (action === 'muxed') {
            notify('已合成回放录像', undefined, 'ok')
          } else if (action === 'mux-failed') {
            const detail = [payload?.reason, payload?.hint]
              .filter(part => typeof part === 'string' && part.trim() !== '')
              .join(' ')
            notify('回放录像合成失败', detail !== '' ? detail : '原始录像与录音已保留。', 'error')
          }
        },
      })

      const transcript = useMemo(() => {
        if (sseTurns.sessionId !== sessionId || sseTurns.rows.length === 0) return rawTranscript
        const seenSeq = new Set()
        for (const row of rawTranscript) {
          if (row?.seq !== undefined) seenSeq.add(row.seq)
        }
        const extras = sseTurns.rows.filter(row => {
          if (row?.seq !== undefined) {
            if (seenSeq.has(row.seq)) return false
            seenSeq.add(row.seq)
            return true
          }
          return !rawTranscript.some(existing => sameTurnRow(existing, row))
        })
        return extras.length === 0 ? rawTranscript : [...rawTranscript, ...extras]
      }, [rawTranscript, sseTurns, sessionId])

      // ── 单场音色覆盖（CONTRACTS-V1 §3 / WP-31 #3）────────────────────────
      const savedVoicePrefs = session?.session?.voicePrefs ?? session?.voicePrefs
      const savedTtsVoice = typeof savedVoicePrefs?.ttsVoice === 'string' ? savedVoicePrefs.ttsVoice : ''
      const savedTtsRate = Number.isFinite(savedVoicePrefs?.ttsRate)
        ? Math.min(2, Math.max(0.5, Number(savedVoicePrefs.ttsRate)))
        : (Number.isFinite(config?.ttsRate) ? Math.min(2, Math.max(0.5, Number(config.ttsRate))) : 1)
      const activeVoiceOverride = localVoicePrefs.sessionId === sessionId ? localVoicePrefs : undefined
      const currentSessionVoice = activeVoiceOverride?.ttsVoice !== undefined ? activeVoiceOverride.ttsVoice : savedTtsVoice
      const currentSessionRate = activeVoiceOverride?.ttsRate !== undefined ? activeVoiceOverride.ttsRate : savedTtsRate

      const activeTtsModel = String(
        savedVoicePrefs?.ttsModel || voiceStatus.data?.tts?.model || config?.ttsModel || '',
      ).trim()
      const rawTtsProvider = String(
        savedVoicePrefs?.ttsProvider || voiceStatus.data?.tts?.vendor || voiceStatus.data?.tts?.provider || config?.ttsProvider || '',
      ).trim().toLowerCase()
      const activeTtsProvider = rawTtsProvider.startsWith('mimo')
        ? 'mimo'
        : rawTtsProvider.startsWith('minimax')
          ? 'minimax'
          : rawTtsProvider.startsWith('openai')
            ? 'openai'
            : (rawTtsProvider === 'auto' || rawTtsProvider === 'none' || rawTtsProvider === 'browser' ? '' : rawTtsProvider)

      useEffect(() => {
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        let cancelled = false
        void apiGet(
          'voice/voices',
          { model: activeTtsModel, provider: activeTtsProvider },
          controller !== undefined ? { signal: controller.signal } : undefined,
        ).then(result => {
          if (cancelled || controller?.signal?.aborted) return
          const next = Array.isArray(result?.voices) ? result.voices : []
          const cur = voiceOptionsRef.current
          if (cur.length === next.length
            && cur.every((item, idx) => item.id === next[idx]?.id && item.label === next[idx]?.label)) {
            return
          }
          setVoiceOptions(next)
        }).catch(() => {
          // 音色表读取失败不阻塞面试，保留「跟随默认」与已保存音色选项。
        })
        return () => {
          cancelled = true
          try { controller?.abort() } catch { /* 已中止 */ }
        }
      }, [activeTtsModel, activeTtsProvider])

      const flushSessionVoicePrefs = useCallback(async (targetId, patch) => {
        const state = voiceSaveFlightRef.current
        if (state.busy) {
          state.queued = { targetId, patch }
          return
        }
        state.busy = true
        let currentTarget = targetId
        let currentPatch = patch
        try {
          while (currentPatch !== undefined) {
            state.queued = undefined
            await apiPost(`sessions/${currentTarget}`, { voicePrefs: currentPatch })
            onChanged?.()
            if (state.queued !== undefined) {
              currentTarget = state.queued.targetId
              currentPatch = state.queued.patch
            } else {
              currentPatch = undefined
            }
          }
        } catch (failure) {
          notify('音色没存上', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          state.busy = false
        }
      }, [onChanged, notify])

      const updateSessionVoicePrefs = useCallback((nextVoice, nextRate) => {
        if (typeof sessionId !== 'string' || sessionId === '') return
        const cleanVoice = typeof nextVoice === 'string' ? nextVoice.trim() : ''
        const cleanRate = Math.round(Math.min(2, Math.max(0.5, Number.isFinite(nextRate) ? nextRate : 1)) * 20) / 20
        setLocalVoicePrefs({ sessionId, ttsVoice: cleanVoice, ttsRate: cleanRate })
        void flushSessionVoicePrefs(sessionId, { ttsVoice: cleanVoice, ttsRate: cleanRate })
      }, [sessionId, flushSessionVoicePrefs])
      const lastQuestion = useMemo(() => {
        for (let index = transcript.length - 1; index >= 0; index -= 1) {
          if (transcript[index].role === 'interviewer') return transcript[index]
        }
        return undefined
      }, [transcript])
      const lastQuestionKey = lastQuestion === undefined ? '' : `${lastQuestion.ts}|${lastQuestion.text}`

      const questionIndex = useMemo(() => {
        let count = 0
        for (const row of transcript) if (row.role === 'interviewer') count += 1
        return count
      }, [transcript])
      const displayQuestionNo = session?.stats?.asked || questionIndex

      // 挂载 LiveView 或切换 sessionId（首包到达）时：同步将 lastQuestionRef 与 lastSeenQuestionRef
      // 初始化为当前已存在问题的唯一键（`${ts}|${text}`），彻底杜绝切回页面时在 listening 态重播旧问题，
      // 同时允许面试官在新一轮合法重复相同问句。
      const seededSessionIdRef = useRef(undefined)
      const lastSeenQuestionRef = useRef('')
      if (sessionId !== undefined && seededSessionIdRef.current !== sessionId) {
        seededSessionIdRef.current = sessionId
        lastQuestionRef.current = lastQuestionKey
        lastSeenQuestionRef.current = lastQuestionKey
      }
      if (transcript.length === 0 && lastQuestionRef.current !== '') {
        lastQuestionRef.current = ''
        lastSeenQuestionRef.current = ''
      }

      const fullTranscriptLoaded = fullTranscript.sessionId === sessionId && Array.isArray(fullTranscript.rows)
      const shownTranscript = useMemo(() => {
        if (!fullTranscriptLoaded || transcript.length === 0) return transcript
        const history = fullTranscript.rows
        const firstVisible = transcript[0]
        const cutIndex = history.findIndex(row => (
          row.seq !== undefined && firstVisible.seq !== undefined
            ? row.seq === firstVisible.seq
            : row.ts === firstVisible.ts && row.role === firstVisible.role && row.text === firstVisible.text
        ))
        if (cutIndex >= 0) return [...history.slice(0, cutIndex), ...transcript]
        const prefix = history.filter(row => (row.ts ?? 0) < (firstVisible.ts ?? 0))
        return [...prefix, ...transcript]
      }, [fullTranscriptLoaded, fullTranscript.rows, transcript])

      const loadFullTranscript = useCallback(async () => {
        if (typeof sessionId !== 'string' || sessionId === '' || fullTranscript.loading) return
        const targetId = sessionId
        setFullTranscript(previous => ({ ...previous, sessionId: targetId, loading: true }))
        try {
          const result = await apiGet('transcript', { session: targetId })
          if (sessionIdRef.current !== targetId) return
          const rows = Array.isArray(result?.transcript) ? result.transcript : []
          setFullTranscript({ sessionId: targetId, rows, loading: false })
        } catch (failure) {
          if (sessionIdRef.current !== targetId) return
          setFullTranscript(previous => ({ ...previous, loading: false }))
          notify('完整转录没读出来', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [sessionId, fullTranscript.loading, notify])

      /**
       * 最近一轮回答的语流观察。
       *
       * **它从会话状态里读，不从客户端本地攒。** Host 端是唯一算指标的地方，
       * 面板只是显示——这样报告、agent、面板看到的是同一份数字。
       */
      const lastFluency = useMemo(() => {
        for (let index = transcript.length - 1; index >= 0; index -= 1) {
          const row = transcript[index]
          if (row.role === 'candidate' && row.meta?.fluency !== undefined) return row.meta.fluency
        }
        return undefined
      }, [transcript])

      // ── 自动朗读：**面试在跑就开口**（除非用户手动关掉）──────────────────
      //
      // 以前 `speaking` 只能靠点「朗读问题」打开，于是每次刷新 / 继续面试，
      // 面试官就哑了。现在它跟着面试状态走：进入 running 就开（播报没关时），
      // 用户点「关闭朗读」记在本场（`readMutedRef`），暂停/续接不会把它重置。
      useEffect(() => {
        if (!running || paused) return
        if (configRef.current?.ttsProvider === 'none') return
        if (readMutedRef.current === true) return
        setSpeaking(true)
      }, [running, paused, config?.ttsProvider])

      // 新问题自动朗读（可关）。按 `${ts}|${text}` 判重，支持新一轮合法重复相同问句。
      const speakLine = tts.speak
      useEffect(() => {
        if (lastQuestion === undefined || lastQuestionKey === '') return
        if (!speaking) return
        if (lastQuestionKey === lastQuestionRef.current) return
        lastQuestionRef.current = lastQuestionKey
        if (config?.ttsProvider === 'none') return
        // 播不出来要说一次（自动播放被拦、宿主模型没准备好…），不能静默。
        Promise.resolve(speakLine(lastQuestion.text, { rate: currentSessionRate }))
          .then(played => {
            if (played === true || readFailedRef.current === true) return
            readFailedRef.current = true
            notify(
              '这一问没能自动朗读',
              tts.notice ?? '播报链路不可用；问题仍以文字显示，点「朗读问题」可以再试一次。',
              'warn',
            )
          })
          .catch(() => { /* 播报失败不该影响面试 */ })
      }, [lastQuestion, lastQuestionKey, speaking, speakLine, config?.ttsProvider, currentSessionRate, notify, tts.notice])

      /**
       * 提交回答 —— **手动点按钮与自动倒计时走的是这同一个函数**。
       *
       * Host 端 appendTurn 收到 `meta.source:'panel'` 的 candidate 行且会话
       * running 时，会异步派活唤醒助手出下一题（TURN-TAKING §5.1）——
       * 派活与自动/手动开关无关，manual 模式下这条链路同样生效。
       *
       * @param {boolean} [auto] true = 反悔窗口倒计时到点的自动提交
       */
      const submitAnswer = useCallback(async (auto = false) => {
        const text = answer.trim()
        if (text === '') return
        const segments = answerSegmentsRef.current
        try {
          await apiPost(`sessions/${session.session.id}/turn`, {
            role: 'candidate',
            text,
            // 语流只上报**原始测量**：Host 端统一算指标（单一实现）。
            // 判定与语流测量共用同一条 VAD 时间线，自动提交一点数据不少（§3.1）。
            meta: {
              source: 'panel',
              ...(auto === true ? { auto: true } : {}),
              ...(segments.length > 0 ? { fluency: { segments } } : {}),
            },
          })
          answerSegmentsRef.current = []
          setAnswer('')
          setLongSilence(undefined)
          setThinkingStalled(undefined)
          // 助手正在生成下一问：进入 thinking（舞台显示状态，§3.4）。
          setTurnPhase('thinking')
          onChanged()
          if (auto === true) {
            notify('已自动提交', '有补充或修正？接着说或打字，再手动提交一次即可。', 'ok')
          } else {
            notify('回答已记录', undefined, 'ok')
          }
        } catch (failure) {
          notify('没记上', failure instanceof Error ? failure.message : String(failure), 'error')
          if (auto === true) {
            // 自动提交失败：草稿保留 + 本会话降 manual（不写 settings；§4.4）。
            setAutoDegraded(true)
            setTurnPhase('listening')
          }
        }
      }, [answer, session?.session?.id, onChanged, notify])
      // 倒计时定时器到点时调「当前这一版」submitAnswer。
      submitRef.current = submitAnswer

      const copyAnswer = useCallback(async () => {
        const text = answer.trim()
        if (text === '') return
        try {
          await navigator.clipboard.writeText(text)
          notify('已复制', '粘到 DSH 对话框里发给助手。', 'ok')
        } catch {
          notify('复制失败', '浏览器拒绝了剪贴板权限，手动选中文本复制。', 'error')
        }
      }, [answer, notify])

      /**
       * 手动控制**这一场的连续录制**（和开始面试时自动开的是同一条）。
       *
       * 停止不需要「保存」这一步：文件一直在追加，收尾只是把最后一块传完。
       */
      const toggleCapture = useCallback(async () => {
        if (autoRecorder.recording) {
          const result = await autoRecorder.stop()
          captureRef.current.browser = false
          if (result?.name !== undefined) {
            if (result.empty === true) notify('这段录像没录到内容', '设备可能没接通，或者没开几秒就停了。', 'warn')
            else notify('录像已保存', `${result.name}（${formatBytes(result.bytes)}）留在卷宗目录里。`, 'ok')
          }
          onChanged()
          return
        }
        const began = await autoRecorder.start(media.stream)
        captureRef.current.browser = began === true
        if (began !== true) notify('录不了', typeof began === 'string' ? began : '设备没接通。', 'warn')
      }, [autoRecorder, media.stream, onChanged, notify])

      /** Send the recorded clip to the server-side recognizer. */
      const transcribeClip = useCallback(async () => {
        if (audioRecorder.clip === undefined) return
        try {
          // 浏览器只会录 webm/opus，而识别服务要 wav/aiff/flac/m4a/mp3/aac/opus。
          // **先转成 16 kHz 单声道 WAV 再上传**，否则服务端直接 400。
          let dataBase64
          let mimeType = 'audio/wav'
          let filename = 'clip.wav'
          try {
            const arrayBuffer = await audioRecorder.clip.blob.arrayBuffer()
            const decoded = await decodeToMono16k(arrayBuffer)
            dataBase64 = bufferToBase64(encodeWav(decoded.samples, decoded.sampleRate))
          } catch (failure) {
            // 转码失败就退回原始格式——OpenAI 兼容接口接受 webm，
            // 但如果服务端不收，用户会看到明确的报错而不是静默失败。
            dataBase64 = await blobToBase64(audioRecorder.clip.blob)
            mimeType = audioRecorder.clip.mimeType
            filename = 'clip.webm'
            notify('没转成 WAV，按原始格式上传', failure instanceof Error ? failure.message : String(failure))
          }
          const result = await apiPost('asr/transcribe', { dataBase64, mimeType, filename })
          if (result.ok === true) {
            setAnswer(previous => `${previous}${previous.trim() === '' ? '' : ' '}${result.text}`)
            audioRecorder.reset()
            notify('识别完成', '文本已追加到回答草稿，可以改。', 'ok')
          } else {
            notify('识别没成功', (result.warnings ?? []).join(' ') || result.reason || '', 'error')
          }
        } catch (failure) {
          notify('识别失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [audioRecorder, notify])

      // 「开始面试」要先判断宿主摄像头开没开，而 `hostCamera` 在下面才创建
      // （hooks 顺序决定的）。**依赖数组是渲染期求值的**，直接引用会踩 TDZ
      // （`ReferenceError: Cannot access 'hostCamera' before initialization`）；
      // 用 ref 在点击那一刻读最新值。
      const hostCameraRef = useRef(undefined)

      // ── 面试运行时：设备 + 录制 + 朗读，**所有入口只走这一对函数** ────────
      //
      // 之前每个按钮各做各的（开始只开设备、继续只开设备、暂停忘了收录制），
      // 于是「暂停后继续」漏了录制和朗读。现在把这套生命周期收成两个函数，
      // 开始 / 继续 / 续接 / 恢复板 / 暂停 / 结束 / 重置 / 卸载全部走它们。
      const runtimeRef = useRef(false)
      const runtimeEpochRef = useRef(0)
      const pendingRunningRef = useRef(false)
      if (status === 'running') pendingRunningRef.current = false
      // 用户手动关掉朗读：这一场不再自动开口（暂停/续接不重置它）。
      const readMutedRef = useRef(false)
      // 自动朗读失败已经说过一次了（不刷屏）。
      const readFailedRef = useRef(false)
      // 这一轮录制开了哪几路（浏览器 / 宿主）。
      const captureRef = useRef({ browser: false, host: false })
      const sessionIdRef = useRef(session?.session?.id)
      sessionIdRef.current = session?.session?.id
      const mediaApiRef = useRef(media)
      mediaApiRef.current = media
      const autoRecorderRef = useRef(autoRecorder)
      autoRecorderRef.current = autoRecorder

      /**
       * 开录像：**按「谁在出画面」决定录什么。**
       */
      const startAutoCapture = useCallback(async stream => {
        const cfg = configRef.current
        const sid = sessionIdRef.current
        if (typeof sid !== 'string' || sid === '') return
        const wantVideo = cfg?.recordVideo !== false
        const wantAudio = cfg?.recordAudio !== false
        const host = hostCameraRef.current
        const hostRecording = host?.active === true && typeof host.startRecording === 'function'
        if (wantVideo && hostRecording && captureRef.current.host !== true) {
          const ok = await host.startRecording(sid)
          captureRef.current.host = ok === true
          if (ok !== true) notify('宿主录像没开起来', '画面还在，但这一场可能没有视频文件。', 'warn')
        }
        const browserWanted = wantAudio || (wantVideo && !hostRecording)
        if (!browserWanted || captureRef.current.browser === true) return
        const began = await autoRecorderRef.current.start(stream)
        captureRef.current.browser = began === true
        if (began !== true) notify('录制没开起来', typeof began === 'string' ? began : '设备没接通。', 'warn')
      }, [notify])

      /**
       * 收录像：把两路都停掉并落盘（暂停 / 结束 / 重置 / 切会话 / 卸载都会走这里）。
       *
       * **先同步调用 recorder.stop() 等尾块上传**，再由上层释放设备流。
       */
      const stopAutoCapture = useCallback(async targetSessionId => {
        const captured = captureRef.current
        const sid = targetSessionId ?? sessionIdRef.current
        const needBrowserStop = captured.browser === true || autoRecorderRef.current?.recording === true
        const needHostStop = captured.host === true || hostCameraRef.current?.recording === true
        captureRef.current = { browser: false, host: false }
        const saved = []
        if (needBrowserStop) {
          const result = await autoRecorderRef.current.stop()
          if (result?.name !== undefined) {
            if (result.empty === true) notify('这段录像没录到内容', '设备可能没接通，或者没开几秒就停了。', 'warn')
            else saved.push(`${result.name}（${formatBytes(result.bytes)}）`)
          }
        }
        if (needHostStop && typeof sid === 'string' && sid !== '') {
          const result = await hostCameraRef.current?.stopRecording(sid)
          if (typeof result?.name === 'string') saved.push(`${result.name}（${formatBytes(result.bytes)}）`)
        }
        if (saved.length > 0) notify('录像已保存', `${saved.join('、')} 留在本场面试的卷宗目录里。`, 'ok')
      }, [notify])

      /**
       * **进入面试运行时**：接设备 → 开录制 → 开自动朗读。
       *
       * 每一次 `await` 之后核对 `epoch === runtimeEpochRef.current && runtimeRef.current === true`，
       * 若期间已被 `leaveRuntime` 取消则立即清理退出，绝不留下孤儿流或亮着的摄像头灯。
       */
      const enterRuntime = useCallback(async reason => {
        if (runtimeRef.current === true) return undefined
        runtimeRef.current = true
        const epoch = ++runtimeEpochRef.current
        const isCancelled = () => epoch !== runtimeEpochRef.current || runtimeRef.current !== true
        const cleanupCancelled = async () => {
          ttsRef.current.stop()
          try {
            await stopAutoCapture()
          } finally {
            mediaApiRef.current.stop()
            if (hostCameraRef.current?.active === true || mediaRegistry.hostActive) {
              await hostCameraRef.current?.stop()
            }
          }
        }
        let ready
        try {
          const stream = mediaApiRef.current.stream
          const micOk = stream !== undefined && (stream.getAudioTracks?.() ?? []).length > 0
          if (stream === undefined || !micOk) {
            setAcquireStage({ text: '正在准备摄像头与麦克风…' })
            ready = await acquireMediaRef.current?.()
            if (isCancelled()) {
              await cleanupCancelled()
              return undefined
            }
          } else {
            const hasBrowserCam = (stream.getVideoTracks?.() ?? []).length > 0
            const hasHostCam = hostCameraRef.current?.active === true
            ready = {
              mic: true,
              cam: hasBrowserCam || hasHostCam,
              host: hasHostCam,
              stream,
            }
          }
          await startAutoCapture(ready?.stream ?? stream)
          if (isCancelled()) {
            await cleanupCancelled()
            return undefined
          }
          const ttsOff = configRef.current?.ttsProvider === 'none'
          if (!ttsOff && readMutedRef.current !== true) setSpeaking(true)
          return ready
        } catch (error) {
          if (isCancelled()) {
            await cleanupCancelled()
            return undefined
          }
          // 进不了运行时也不能挡住面试（AGENTS §6.3）：如实说，然后继续。
          notify('面试环境没准备好', error instanceof Error ? error.message : String(error), 'warn')
          return ready
        }
      }, [notify, startAutoCapture, stopAutoCapture])

      /**
       * **退出面试运行时**：停朗读 → 停 MediaRecorder 等尾块上传与宿主录像落盘 → 停流与宿主摄像头。
       */
      const leaveRuntime = useCallback(async (reason, targetSessionId = undefined) => {
        runtimeEpochRef.current += 1
        runtimeRef.current = false
        pendingRunningRef.current = false
        ttsRef.current.stop()
        try {
          await stopAutoCapture(targetSessionId)
        } finally {
          mediaApiRef.current.stop()
          if (hostCameraRef.current?.active === true || mediaRegistry.hostActive) {
            await hostCameraRef.current?.stop()
          }
        }
      }, [stopAutoCapture])

      // 状态驱动的那半边走 ref：effect 的依赖里不放函数，避免每次渲染重跑。
      const runtimeApiRef = useRef({ enter: enterRuntime, leave: leaveRuntime })
      runtimeApiRef.current = { enter: enterRuntime, leave: leaveRuntime }

      /**
       * 开始面试：**先把设备准备好，再让面试开始。**
       */
      const startInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/start`, {})
          pendingRunningRef.current = true
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          const ready = await runtimeApiRef.current.enter('start')
          onChanged()
          const micReady = ready?.mic === true
          const camReady = ready?.cam === true || ready?.host === true
          if (ready === undefined || (!micReady && !camReady)) {
            notify('面试开始了', '设备没接上：提问照常、回答用键盘，面试不会中断。', 'warn')
          } else if (micReady && !camReady) {
            notify('面试开始了', '麦克风已接通；摄像头没接上——舞台会给画面留位置，随时可以补。', 'warn')
          } else if (camReady && !micReady) {
            notify('面试开始了', '摄像头已接通；麦克风没接上，回答用键盘。', 'warn')
          } else {
            notify('面试开始了', '摄像头与麦克风已接通。', 'ok')
          }
        } catch (failure) {
          pendingRunningRef.current = false
          notify('没能开始', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      /**
       * 续接一场**已结束**的面试：状态回 running，进入 thinking 相态并接通设备与录制。
       */
      const continueInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/continue`, {})
          pendingRunningRef.current = true
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          await runtimeApiRef.current.enter('continue')
          onChanged()
          notify('续接上了', '助手会从上一问接着问，不会重新开场。', 'ok')
        } catch (failure) {
          pendingRunningRef.current = false
          notify('没法续接', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      const finishInterview = useCallback(async () => {
        // 先开始收录像（同步 stop），再置 done；宿主转码可能要几秒，
        // 不挡「已结束」的响应，保存好后再刷新一次产物列表。
        const stopping = leaveRuntime('finish')
        try {
          await apiPost(`sessions/${session.session.id}/finish`, {})
          onChanged()
          notify('面试已结束', '去「报告」页让助手写分析；录像正在收尾，存好会再提示。', 'ok')
        } catch (failure) {
          notify('没能结束', failure instanceof Error ? failure.message : String(failure), 'error')
        }
        void stopping.finally(() => { onChanged?.() })
      }, [session?.session?.id, onChanged, notify, leaveRuntime])

      // `running` / `paused` / `status` 已在话轮状态机区块里提前定义。
      /**
       * 「有画面」= 流里真的有**视频轨**。
       *
       * **不能只看流存不存在。** 桌面端里常常是「麦克风通了、摄像头没通」，
       * 流照样存在——那时候如果按流判断，舞台会变成一块黑屏，
       * 用户看到的是「画面黑了」，而不是「摄像头没接上」。
       */
      const hasVideo = media.stream !== undefined
        && typeof media.stream.getVideoTracks === 'function'
        && media.stream.getVideoTracks().length > 0
      /**
       * Host 侧的摄像头画面。
       *
       * **桌面端里它是唯一有画面的可能。** 浏览器的 `getUserMedia` 在桌面端
       * 拿不到摄像头（宿主只放行纯音频请求），画面只能由 Host 用 ffmpeg 采。
       *
       * 它和浏览器的摄像头**互斥**——设备是独占的，两边同时开必然有一个失败。
       */
      const hostCamera = useHostCamera()
      // 「开始面试」在点击那一刻读它（见上面的 hostCameraRef 注释）。
      hostCameraRef.current = hostCamera
      const hasHostVideo = hostCamera.active
      /**
       * 宿主画面是不是真的接上了。
       *
       * **MJPEG 握手失败时 `<img>` 会变成一张破图**，而用户看到的是「画面坏了」。
       * 那时应该退回有设计的未接通板，并说清下一步——而不是在舞台中间留一张碎图。
       */
      const [hostVideoFailed, setHostVideoFailed] = useState(false)
      useEffect(() => { setHostVideoFailed(false) }, [hasHostVideo])
      const hasAnyVideo = hasVideo || (hasHostVideo && !hostVideoFailed)

      /**
       * 一条按钮走完整条链路：浏览器麦克风 → 宿主摄像头。
       *
       * **为什么不再让用户去点第二个按钮。** 桌面端里「麦克风成功、摄像头失败」
       * 是常态；兜底路径（宿主采集）既然通，就不该让用户自己发现它。
       *
       * 返回**实际接上了什么**：调用方（开始面试）要用它如实汇报结果，
       * 而不是自己猜「应该接上了」。
       *
       * @returns {Promise<{mic: boolean, cam: boolean, host: boolean}>}
       */
      const acquireMedia = async () => {
        setAcquireStage({ text: '正在申请麦克风…' })
        const stream = await media.start()
        const micOk = (stream?.getAudioTracks?.() ?? []).length > 0
        const camOk = (stream?.getVideoTracks?.() ?? []).length > 0
        if (camOk) {
          setAcquireStage({ text: '✓ 麦克风与摄像头已接入' })
          return { mic: micOk, cam: true, host: false, stream }
        }
        if (!inDesktopHost()) {
          setAcquireStage({ text: micOk ? '✓ 麦克风已接入；摄像头没拿到（可再试一次）' : '麦克风与摄像头都没接上；键盘输入可用。' })
          return { mic: micOk, cam: false, host: false, stream }
        }
        setAcquireStage({ text: `${micOk ? '✓ 麦克风已接入 · ' : ''}摄像头被桌面端挡下，正在尝试宿主采集…` })
        const started = await hostCamera.start()
        setAcquireStage({
          text: `${micOk ? '✓ 麦克风已接入 · ' : ''}${started ? '✓ 摄像头已通过宿主接入' : '摄像头仍未接上（可点「用宿主摄像头」重试）'}`,
        })
        return { mic: micOk, cam: started === true, host: started === true, stream }
      }

      // 手动点「开宿主摄像头」重试成功时，分步文案也要跟着变成成功态。
      useEffect(() => {
        if (!hostCamera.active) return
        setAcquireStage(previous => (previous === undefined ? previous : { text: '✓ 摄像头已通过宿主接入' }))
      }, [hostCamera.active])

      // ── 话轮状态机编排（docs/TURN-TAKING.md §3/§6）──────────────────────

      const acquireMediaRef = useRef(undefined)
      acquireMediaRef.current = acquireMedia
      const resumeArmedRef = useRef(undefined)

      /** 切场次：强制复位运行时（按旧场次收尾录制并释放设备），全量清零本地状态。 */
      const lastSessionIdRef = useRef(sessionId)
      useEffect(() => {
        if (lastSessionIdRef.current === sessionId) return
        const previousSessionId = lastSessionIdRef.current
        lastSessionIdRef.current = sessionId
        if (previousSessionId !== undefined) {
          void runtimeApiRef.current.leave('switch-session', previousSessionId)
        } else {
          runtimeEpochRef.current += 1
          runtimeRef.current = false
          pendingRunningRef.current = false
        }
        resumeArmedRef.current = undefined
        cancelCountdown()
        setAnswer('')
        answerSegmentsRef.current = []
        setLongSilence(undefined)
        setThinkingStalled(undefined)
        wakeAttemptRef.current = 0
        setFullTranscript({ sessionId: undefined, rows: undefined, loading: false })
        setSseTurns({ sessionId: undefined, rows: [] })
        setLocalVoicePrefs({ sessionId: undefined, ttsVoice: undefined, ttsRate: undefined })
        voiceSaveFlightRef.current.queued = undefined
        setAutoDegraded(false)
        setModeOverride(undefined)
        setTurnPhase('idle')
        autoStartTriedRef.current = false
        spokeRef.current = false
        readMutedRef.current = false
        readFailedRef.current = false
        ttsRef.current.stop()
        try { segmentAsr.stop() } catch { /* 没开过 */ }
        try { webAsr.stop() } catch { /* 没开过 */ }
      }, [sessionId, cancelCountdown])

      // 卸载（切页签 / 关面板）：录制要收尾，设备要关灯。
      // 面板层的 GuardDialog 负责先问一句；这里只负责「真的走」。
      useEffect(() => () => { void runtimeApiRef.current.leave('unmount') }, [])

      /**
       * 初始相态推导（§6.6：崩溃/刷新恢复与手动继续走**同一条路**）。
       */
      useEffect(() => {
        if (status !== 'running') {
          if (!pendingRunningRef.current && turnPhaseRef.current !== 'idle') setTurnPhase('idle')
          return
        }
        if (turnPhaseRef.current !== 'idle') return
        const rows = session?.transcript ?? []
        let lastRow
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          if (rows[index].role !== 'system') { lastRow = rows[index]; break }
        }
        // 最后一行是 interviewer 提问 → 直接 listening；否则 thinking 等助手。
        setTurnPhase(lastRow !== undefined && lastRow.role === 'interviewer' ? 'listening' : 'thinking')
      }, [status, session?.transcript])

      /** 新 interviewer turn 到达（轮询发现）→ questioning（§3 状态机）。 */
      useEffect(() => {
        if (lastQuestionKey === '' || lastQuestionKey === lastSeenQuestionRef.current) return
        lastSeenQuestionRef.current = lastQuestionKey
        if (status !== 'running' && !pendingRunningRef.current) return
        spokeRef.current = false
        setLongSilence(undefined)
        setThinkingStalled(undefined)
        setTurnPhase('questioning')
      }, [lastQuestionKey, status])

      /**
       * questioning → listening：**TTS 播报结束才武装判定**（半双工门控）。
       *
       * 当 `tts.speaking` 尚未变为 `true` 但服务端 TTS 请求仍在拉取首包（`tts.loading`）期间，
       * 不按 8s 盲目掐掉 `echoGuard`；只有 `tts` 既不在 `loading` 也不在 `speaking` 时才做超时兜底。
       */
      useEffect(() => {
        if (turnPhase !== 'questioning' || typeof setInterval !== 'function') return undefined
        let idleSince = Date.now()
        const timer = setInterval(() => {
          if (turnPhaseRef.current !== 'questioning') { clearInterval(timer); return }
          if (ttsRef.current.speaking) {
            spokeRef.current = true
            idleSince = Date.now()
            return
          }
          if (ttsRef.current.loading) {
            idleSince = Date.now()
            return
          }
          if (spokeRef.current) {
            clearInterval(timer)
            setTurnPhase('listening')
            return
          }
          const idleWaited = Date.now() - idleSince
          const ttsExpected = speakingRef.current && configRef.current?.ttsProvider !== 'none'
          if (!ttsExpected && idleWaited > 700) {
            clearInterval(timer)
            setTurnPhase('listening')
            return
          }
          if (idleWaited > 8000) {
            clearInterval(timer)
            setTurnPhase('listening')
          }
        }, 250)
        const cap = setTimeout(() => {
          if (turnPhaseRef.current === 'questioning') setTurnPhase('listening')
        }, 120000)
        return () => { clearInterval(timer); clearTimeout(cap) }
      }, [turnPhase])

      /**
       * 暂停（不管从哪条路来：面板按钮 / 助手 interview_pause / 轮询发现）。
       */
      useEffect(() => {
        if (!paused || pendingRunningRef.current) return
        void runtimeApiRef.current.leave('paused')
        cancelCountdown()
        setLongSilence(undefined)
        setThinkingStalled(undefined)
        if (turnPhaseRef.current !== 'idle') setTurnPhase('idle')
        try { segmentAsr.stop() } catch { /* 已停 */ }
        try { webAsr.stop() } catch { /* 已停 */ }
      }, [paused, cancelCountdown])

      /**
       * **不在面试中 → 运行时要退干净。**
       */
      useEffect(() => {
        if (status === 'running' || pendingRunningRef.current) return
        void runtimeApiRef.current.leave(`status:${status}`)
        cancelCountdown()
        setThinkingStalled(undefined)
        if (turnPhaseRef.current !== 'idle') setTurnPhase('idle')
        try { segmentAsr.stop() } catch { /* 没开过 */ }
        try { webAsr.stop() } catch { /* 没开过 */ }
      }, [status, cancelCountdown])

      /**
       * 自动模式下自动开分段识别：判定依赖它，不能让用户开两个开关。
       * 用户手动停过就不偷偷再开（autoStartTriedRef）；出错时如实显示
       * 原因、不无限重试——键盘 + 手动发送照常（§6.3 纪律）。
       */
      useEffect(() => {
        if (!autoDetectActive || turnPhase === 'idle') return
        if (segmentAsr.active) { autoStartTriedRef.current = false; return }
        if (segmentAsr.error !== undefined) return
        if (media.stream === undefined) return
        if (autoStartTriedRef.current) return
        autoStartTriedRef.current = true
        void segmentAsr.start()
      }, [autoDetectActive, turnPhase, segmentAsr.active, segmentAsr.error, media.stream])

      /** 暂停面试：先收录制（要读流），再置状态；设备由状态 effect 收。 */
      const pauseInterview = useCallback(async () => {
        // **先同步开始收尾**：recorder.stop() 要赶在设备被释放之前吐最后一块。
        const stopping = leaveRuntime('pause')
        try {
          await apiPost(`sessions/${session.session.id}/pause`, {})
          cancelCountdown()
          setTurnPhase('idle')
          setLongSilence(undefined)
          try { segmentAsr.stop() } catch { /* 已停 */ }
          try { webAsr.stop() } catch { /* 已停 */ }
          onChanged()
          notify('面试已暂停', '摄像头与麦克风已关闭、计时停走；回来点「继续面试」，助手会带着原上下文接着问。', 'ok')
        } catch (failure) {
          notify('没能暂停', failure instanceof Error ? failure.message : String(failure), 'error')
        }
        void stopping
      }, [session?.session?.id, cancelCountdown, segmentAsr, webAsr, onChanged, notify, leaveRuntime])

      /**
       * 继续面试：Host 端 resumeSession 累计暂停时长并**异步派活唤醒助手**
       * （§6.4）；进入 thinking 相态，媒体 / 录制 / 朗读在用户手势内重新起来。
       */
      const resumeInterview = useCallback(async () => {
        unlockAudio()
        setPreparing(true)
        try {
          await apiPost(`sessions/${session.session.id}/unpause`, {})
          pendingRunningRef.current = true
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          await runtimeApiRef.current.enter('resume')
          onChanged()
          notify('面试继续', '助手正在重新对齐上下文，下一问马上来。', 'ok')
        } catch (failure) {
          pendingRunningRef.current = false
          notify('没能继续', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPreparing(false)
        }
      }, [session?.session?.id, onChanged, notify])

      /**
       * 最近一条**没被补发成功**的派活失败（§4.4）。
       *
       * 从转录尾部往前扫：ok:true 的 requestId 记入已解决集合，遇到
       * 不在集合里的 ok:false 就是要显示重发按钮的那条。与 Host 的
       * retryAgentDispatch 用同一套判定（单一语义，两处实现同构）。
       */
      const dispatchFailure = useMemo(() => {
        const rows = session?.transcript ?? []
        const resolved = new Set()
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          const row = rows[index]
          const dispatch = row.role === 'system' && row.meta !== undefined && typeof row.meta === 'object'
            ? row.meta.dispatch
            : undefined
          if (dispatch === undefined || typeof dispatch?.requestId !== 'string') continue
          if (dispatch.ok === true) { resolved.add(dispatch.requestId); continue }
          if (dispatch.ok === false && !resolved.has(dispatch.requestId)) return dispatch
        }
        return undefined
      }, [session?.transcript])

      const retryDispatch = useCallback(async () => {
        try {
          const result = await apiPost(`sessions/${session.session.id}/agent-retry`, {})
          if (result?.retried === true) {
            setThinkingStalled(undefined)
            setTurnPhase('thinking')
          }
          notify(
            result?.retried === true ? '已重新发给助手' : '不用重发',
            result?.reason ?? result?.message,
            result?.retried === true ? 'ok' : 'info',
          )
          onChanged()
        } catch (failure) {
          notify('重发失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [session?.session?.id, notify, onChanged])

      // ── thinking 相态防永久卡死：宿主 live 会话已不再 running 或超过 90s 无新提问时自动回退 listening ──
      const liveAgentSnapshot = session?.session?.agents?.live ?? session?.liveAgent
      const liveTaskSnapshot = session?.agentTasks?.live
      const hostLiveSettled = liveAgentSnapshot?.running === false
        || (typeof liveAgentSnapshot?.phase === 'string' && ['settled', 'blocked', 'gone'].includes(liveAgentSnapshot.phase))
        || liveTaskSnapshot?.status === 'failed'
      const hostLiveSettledRef = useRef(false)
      hostLiveSettledRef.current = hostLiveSettled
      const dispatchFailureRef = useRef(undefined)
      dispatchFailureRef.current = dispatchFailure

      useEffect(() => {
        if (turnPhase !== 'thinking' || typeof setInterval !== 'function') {
          thinkingStartedAtRef.current = 0
          return undefined
        }
        const startedAt = Date.now()
        thinkingStartedAtRef.current = startedAt
        const checkStalled = () => {
          if (turnPhaseRef.current !== 'thinking') return
          const elapsed = Date.now() - startedAt
          const failedNow = dispatchFailureRef.current !== undefined
            && (dispatchFailureRef.current.at ?? startedAt) >= startedAt - 1000
          // 留 12s 入队宽限期（与 Host AGENT_TASK_GRACE_MS 对齐），防止刚派活宿主尚未置 running 误判。
          const settledNow = elapsed >= 12000 && hostLiveSettledRef.current === true
          if (failedNow || settledNow || elapsed >= 90000) {
            setTurnPhase('listening')
            setThinkingStalled({ at: Date.now(), reason: failedNow ? 'failed' : settledNow ? 'settled' : 'timeout' })
          }
        }
        const timer = setInterval(checkStalled, 1000)
        return () => clearInterval(timer)
      }, [turnPhase])

      const wakeInterviewer = useCallback(async () => {
        if (typeof sessionId !== 'string' || sessionId === '' || wakingInterviewer) return
        setWakingInterviewer(true)
        try {
          if (dispatchFailure !== undefined) {
            const retried = await apiPost(`sessions/${sessionId}/agent-retry`, {})
            if (retried?.retried === true) {
              setThinkingStalled(undefined)
              setTurnPhase('thinking')
              notify('已重新唤醒面试官', '请稍候，新提问到达后会自动播报。', 'ok')
              onChanged?.()
              return
            }
          }
          const hasAnyDialogue = transcript.some(row => row.role === 'interviewer' || row.role === 'candidate')
          const useStart = !hasAnyDialogue && wakeAttemptRef.current === 0
          wakeAttemptRef.current += 1
          if (useStart) {
            await apiPost('agent/start', { sessionId })
          } else {
            await apiPost('agent/resume', { sessionId, pausedMinutes: 0 })
          }
          setThinkingStalled(undefined)
          setTurnPhase('thinking')
          notify('已重新唤醒面试官', '请稍候，新提问到达后会自动播报。', 'ok')
          onChanged?.()
        } catch (failure) {
          notify('唤醒失败', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setWakingInterviewer(false)
        }
      }, [sessionId, wakingInterviewer, dispatchFailure, transcript, notify, onChanged])

      /** Live 页快捷切换（§4.3）：即时生效、写入 settings（下次面试保持）。 */
      const setAnswerMode = useCallback(mode => {
        setModeOverride(mode)
        // 显式切回「自动」= 从降级恢复（恢复自动要用户显式再点，§4.4）。
        if (mode === 'auto') setAutoDegraded(false)
        cancelCountdown()
        void apiPost('settings', { answerMode: mode }).then(() => {
          onChanged?.()
        }).catch(failure => {
          notify('设置没存上', failure instanceof Error ? failure.message : String(failure), 'error')
        })
      }, [cancelCountdown, notify, onChanged])

      /** auto 想要但不可用时的**原因**（失败必须给出路，不许静默降级）。 */
      const autoHint = !autoDetectWanted
        ? undefined
        : autoDegraded
          ? '自动提交失败过一次：本场已降为手动。要恢复就再点一次「自动」。'
          : !serverAsr
            ? '浏览器识别没有话轮结束判定：自动不可用，手动发送照常（识别切到宿主/服务端即可启用）。'
            : segmentAsr.error !== undefined
              ? `分段识别不可用（${segmentAsr.error}）：自动判定暂停，手动发送照常。`
              : undefined

      const reportReady = (session?.report ?? '') !== ''
      // 报告派活后的真实状态（Host 判定）：waiting 转圈、failed 给原因与重试。
      const reportTask = session?.agentTasks?.report
      const reportWaiting = reportTask?.status === 'waiting'
      const durationMs = session?.stats?.durationMs ?? 0
      const tooShortForReport = durationMs > 0 && durationMs < 3 * 60 * 1000
      const dismissTask = async kind => {
        try {
          await apiPost('agent/task', { sessionId, kind, action: 'dismiss' })
          onChanged?.()
        } catch (failure) {
          notify('没清掉', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }
      const dispatchReport = async () => {
        if (reportWaiting) return
        try {
          const result = await apiPost('agent/report', { sessionId })
          notify('已让助手写报告', result?.message ?? '产出后会自动出现在「报告」页。', 'ok')
          onChanged?.()
        } catch (failure) {
          notify('派不出去', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }
      const title = session?.session?.title ?? '面试'
      const questionText = lastQuestion?.text

      // 链路名称：面板必须能直接回答「现在到底在用哪条链路」，
      // 而不是只给一个 mode 枚举。
      const asrInfo = voiceStatus.data?.asr
      const ttsInfo = voiceStatus.data?.tts
      const asrLabel = asrMode === 'host'
        ? `宿主语音 · ${asrInfo?.host?.provider?.name ?? asrInfo?.host?.provider?.id ?? '本地模型'}`
        : asrMode === 'server'
          ? `服务端识别 · ${asrInfo?.server?.model ?? 'HTTP'}`
          : asrMode === 'none'
            ? '识别已关闭'
            : '浏览器识别'
      const ttsLabel = ttsInfo?.mode === 'server'
        ? `模型播报 · ${ttsInfo.label ?? ttsInfo.provider ?? ''}`
        : ttsInfo?.mode === 'none'
          ? '播报已关闭'
          : '浏览器音色'
      // Pill 里只放得下**一家的名字**。状态条不是日志，链路的完整理由在 Hint 里。
      const ttsShort = ttsInfo?.mode === 'server'
        ? ({
          mimo: 'MiMo',
          openai: 'OpenAI',
          minimax: 'MiniMax',
          baidu: '百度',
          edge: 'Edge',
          host: '宿主',
        }[ttsInfo.provider] ?? '模型')
        : (ttsInfo?.mode === 'none' ? '关' : '音色')
      const needsPrepare = asrMode === 'host' && asrInfo?.host?.needsPreparation === true

      /**
       * 播一句并给出**真实**结果：播不出来必须说出来，不能静默空操作。
       *
       * **为什么放在 questionText 之后。** 依赖数组在渲染期求值，提前引用
       * 会踩 TDZ——这条被布局闸门抓到过一次（ReferenceError）。
       */
      const trySpeak = useCallback(async text => {
        unlockAudio()
        const played = await tts.speak(text, { rate: currentSessionRate })
        if (played !== true) {
          notify('这轮没播出来', tts.notice ?? '模型与浏览器音色都不可用；问题仍以文字显示。', 'error')
          setSpeaking(false)
        }
        return played
      }, [tts, currentSessionRate, notify])

      /** 「朗读问题」的真实入口：没有问题就播测试音频，并说明是测试。 */
      const speakButton = useCallback(() => {
        if (speaking) {
          // 手动关掉 = 这一场不再自动开口（暂停/续接也不自动开回来）。
          readMutedRef.current = true
          tts.stop()
          setSpeaking(false)
          notify('朗读已关闭', '这一场不再自动朗读；点「朗读问题」可以重新开启。', 'ok')
          return
        }
        readMutedRef.current = false
        readFailedRef.current = false
        setSpeaking(true)
        if (questionText !== undefined) {
          lastQuestionRef.current = lastQuestionKey
          void trySpeak(questionText)
          return
        }
        // 「点了没反应」是最糟的反馈：用户会以为语音功能坏了。
        notify('还没有可朗读的问题', '先播一句测试音频，确认音色与音箱。', 'ok')
        void trySpeak('你好，我是本次面试官。这是一段语音测试。')
      }, [speaking, tts, questionText, trySpeak, notify])

      // 窄容器里**纵向堆叠**：舞台在上、回答在中、控件在下，整页内部滚动。
      //
      // 为什么不是「让右栏变窄」——右栏一窄，控件就挤成两行字，等于把功能
      // 藏起来；而舞台是这一页的主角，窄的时候更该它占满。
      const [liveRef, liveWidth] = useContainerWidth()
      const stacked = liveWidth > 0 && liveWidth < 760

      /** 计时器 + REC 灯。组件在模块作用域，key 由调用点给。 */
      const captureActive = autoRecorder.recording || hostCamera.recording
      const clockProps = absolute => ({
        absolute,
        durationMs: session?.stats?.durationMs ?? 0,
        recording: captureActive,
      })

      // 麦克风是否真的接通：看音轨，不看流存不存在。
      const micOn = media.stream !== undefined
        && typeof media.stream.getAudioTracks === 'function'
        && media.stream.getAudioTracks().length > 0

      /**
       * 提问：**压在画面下缘的下三分之一**。
       *
       * 为什么提问要压在画面上而不是放在旁边的框里——真实线上面试里，
       * 提问是**对面那个人说的**，它和你的人像在同一块画面上。挪进侧栏，
       * 它就变成「界面上的一个字段」，现场感就没了。
       *
       * 没有画面时提问落在舞台下方的带子里（仍然紧贴舞台、仍然吃满左半屏），
       * 免得和「未接通板」上的申请按钮抢地方——那个按钮是权限被拒时唯一的出口。
       */
      const questionRule = h('div', {
        key: 'rule',
        style: {
          display: 'flex', gap: 16, alignItems: 'flex-start',
          borderLeft: `3px solid ${questionText === undefined ? C.rule : C.amber}`,
          paddingLeft: 16,
        },
      }, [
        h('div', { key: 'body', style: { minWidth: 0 } }, [
          // 把等待**演出来**（§3.4）：有状态提示的沉默是自然的，
          // 无提示的沉默是死机。呼吸灯用现有 6s token（iv-breathe）。
          h(Meta, {
            key: 'eyebrow',
            tone: turnPhase === 'thinking' ? 'jade' : questionText === undefined ? undefined : 'amber',
            style: { display: 'block', marginBottom: 8 },
          }, turnPhase === 'thinking'
            ? h('span', { key: 'th', className: 'iv-breathe', style: { display: 'inline-block' } }, '面试官正在思考…')
            : turnPhase === 'questioning'
              ? '正在播报提问'
              : questionText === undefined ? '等待提问' : `第 ${displayQuestionNo} 问`),
          questionText === undefined
            ? h('div', {
              key: 'idle',
              style: { ...TYPE.body, color: C.boneDim },
            }, turnPhase === 'thinking'
              ? '开场白准备中，请稍候。'
              : running
                ? '面试官马上提问。'
                // 旧文案「在 DSH 对话区让助手开始这一轮」描述的是断链的旧设计：
                // 现在开始面试会自动派活开场（§5.1），不需要用户去对话区做任何事。
                : '点「开始面试」，面试官会自动开场。')
            : h('div', {
              key: 'text',
              style: {
                fontFamily: F.display, ...TYPE.display,
                // 窄面板里一句提问会折成三行；22px 的衬线三行会把下三分之一
                // 撑成一堵墙，反而看不见画面。窄的时候降一档，仍然是最亮的元素。
                fontSize: liveWidth > 0 && liveWidth < 820 ? 18 : TYPE.display.fontSize,
                lineHeight: 1.5, color: C.bone,
                letterSpacing: '0.006em',
                maxHeight: hasAnyVideo ? 132 : 200, overflow: 'hidden',
                // thinking 时上一问压暗一点：主角是「面试官正在思考」。
                ...(turnPhase === 'thinking' ? { opacity: 0.72 } : {}),
              },
            }, questionText),
        ]),
      ])

      /** 有画面：压在画面下缘。没有：落在舞台下方的一条带子。 */
      const lowerThird = hasAnyVideo
        ? h('div', {
          key: 'cue',
          style: {
            position: 'absolute', left: 0, right: 0, bottom: 0,
            padding: '64px 28px 22px',
            background: 'linear-gradient(180deg, ' + C.cueTop + ' 0%, ' + C.cueMid + ' 52%, ' + C.cueLow + ' 100%)',
            pointerEvents: 'none',
          },
        }, [questionRule])
        : h('div', {
          key: 'band',
          style: {
            flex: '0 0 auto',
            // 舞台长高时提问带贴底——它就是「压在画面下三分之一」的那条。
            marginTop: 'auto',
            padding: '16px 26px 18px',
            background: C.band,
            borderTop: `1px solid ${C.rule}`,
          },
        }, [questionRule])

      // 宿主画面握手失败的实情要**压过**「已接入」的乐观反馈——
      // 否则右栏写着「✓ 摄像头已通过宿主接入」，舞台上却是一块未接通板。
      // （定义在舞台之前：恢复板也要显示这条分步文案。）
      const acquireText = hostVideoFailed && hostCamera.active
        ? '宿主画面没出帧——重开一次「用宿主摄像头」，或改用浏览器摄像头。'
        : (acquireStage === undefined ? undefined : acquireStage.text)

      /**
       * running 但设备没接 = **恢复态**（§6.6：刷新/崩溃/非意图中断与手动
       * 继续走同一条路）：舞台给「继续面试」板，而不是冷冰冰的申请板。
       *
       * **只在挂载时判定一次**：本次挂载里用户自己点「开始面试」进入
       * running 的，不算中断恢复——那时该显示的还是常规的申请板。
       */
      if (resumeArmedRef.current === undefined && session !== undefined) {
        resumeArmedRef.current = status === 'running' && media.stream === undefined && !hostCamera.active
      }
      const isResumeState = resumeArmedRef.current === true
        && running && media.stream === undefined && !hasHostVideo

      const plateInnerStyle = {
        flex: '1 1 auto', margin: 'auto', width: '100%', maxWidth: 540,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center',
        gap: 16, padding: '28px 30px 24px', textAlign: 'center',
      }

      const plateHeader = [
        h('div', {
          key: 't',
          style: {
            fontFamily: F.display, ...TYPE.title, color: C.bone,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260,
          },
        }, title),
        // 暂停板的计时是**冻结显示**：durationMs 在 Host 端已扣暂停时长。
        h(ClockBadge, { key: 'clock', ...clockProps(false) }),
      ]

      /** 错误框（权限被拒/宿主摄像头失败）：常规板与恢复板**共用**——失败必须给出路（§7）。 */
      const plateErrors = [
        hostCamera.error !== undefined
          ? h('div', {
            key: 'herr',
            style: {
              width: '100%', maxWidth: 460,
              padding: '10px 14px', borderRadius: RADIUS.sm,
              border: `1px solid ${TONES.amber.edge}`,
              background: TONES.amber.wash,
            },
          }, [
            h('div', { key: 't', style: { ...TYPE.sub, color: C.amber, marginBottom: 4 } }, hostCamera.error.text),
            h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, hostCamera.error.action),
          ])
          : null,
        media.error !== undefined
          ? h('div', {
            key: 'err',
            style: {
              width: '100%', maxWidth: 460,
              padding: '10px 14px', borderRadius: RADIUS.sm,
              border: `1px solid ${media.error.kind === 'denied' ? TONES.tally.edge : TONES.amber.edge}`,
              background: media.error.kind === 'denied' ? TONES.tally.wash : TONES.amber.wash,
            },
          }, [
            h('div', {
              key: 't',
              style: { ...TYPE.sub, color: media.error.kind === 'denied' ? C.tally : C.amber, marginBottom: 4 },
            }, media.error.text),
            h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, media.error.action),
          ])
          : null,
        acquireText === undefined
          ? null
          : h(Quiet, { key: 'stage', tone: acquireText.startsWith('✓') ? 'ok' : 'muted' }, acquireText),
      ]

      /** 权限被拒时的「重新检测授权状态」：常规板与恢复板共用。 */
      const permissionRetryButton = media.permission?.camera === 'denied' || media.permission?.microphone === 'denied'
        ? h('button', {
          key: 'retry',
          style: S.btn(false, media.busy),
          onClick: () => { void media.probe().then(() => media.start()) },
        }, '重新检测授权状态')
        : null

      /** 桌面端的第二条路（宿主采集）：常规板与恢复板共用。 */
      const hostCameraButton = inDesktopHost() && !hasAnyVideo
        ? h('button', {
          key: 'host-cam',
          style: S.btn(false, hostCamera.busy),
          onClick: () => { void hostCamera.start() },
        }, hostCamera.busy ? '正在开摄像头…' : (hostCamera.active ? '重连宿主摄像头' : '用宿主摄像头'))
        : null

      /** 暂停板（§6.3）：REC 灭、计时冻结、大按钮「继续面试」+ 次按钮「结束面试」。 */
      const pauseBoard = h('div', { key: 'inner', style: plateInnerStyle }, [
        h(Meta, { key: 'e', tone: 'amber', style: { display: 'block' } }, '面试已暂停'),
        h('div', {
          key: 'hdr',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
          },
        }, plateHeader),
        // 草稿是瞬态物（不做持久化），但**必须说出来**它刷新会丢。
        answer.trim() !== ''
          ? h(Quiet, { key: 'draft', tone: 'warn' }, '有未提交的回答草稿：刷新页面会丢，恢复后可重新口述或粘贴。')
          : null,
        h(Quiet, { key: 'q' }, '摄像头与麦克风已关闭，计时已停走；助手会话留在原地，上下文不丢。'),
        h('div', {
          key: 'act',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
        }, [
          h('button', {
            key: 'resume',
            style: S.btn('primary', false),
            onClick: () => { void resumeInterview() },
          }, '继续面试'),
          h('button', {
            key: 'finish',
            style: S.btn(false, false),
            onClick: () => { void finishInterview() },
          }, '结束面试'),
        ]),
      ])

      /**
       * 恢复板（§6.6）：这场面试还在进行——继续 / 结束。
       *
       * 权限错误框、宿主摄像头按钮、重新检测授权**一个不少**：恢复板在
       * 权限被拒时同样是唯一出口（AGENTS §7），不能因为换了主角就丢出路。
       */
      const resumeBoard = h('div', { key: 'inner', style: plateInnerStyle }, [
        h(Meta, { key: 'e', tone: 'amber', style: { display: 'block' } }, '这场面试还在进行'),
        h('div', {
          key: 'hdr',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
          },
        }, plateHeader),
        h(Quiet, { key: 'q' }, '离开页面时设备已被释放——点「继续面试」重新接通麦克风与摄像头；转录停在原地，键盘输入始终可用。'),
        ...plateErrors,
        h('div', {
          key: 'act',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
        }, [
          h('button', {
            key: 'go',
            style: S.btn('primary', media.busy || preparing),
            onClick: () => {
              unlockAudio()
              void runtimeApiRef.current.enter('resume-board')
            },
          }, media.busy || hostCamera.busy || preparing ? '正在申请…' : '继续面试'),
          hostCameraButton,
          permissionRetryButton,
          h('button', {
            key: 'finish',
            style: S.btn(false, false),
            onClick: () => { void finishInterview() },
          }, '结束面试'),
        ]),
      ])

      /**
       * 续接板：这场面试**已经结束**，但还能接着面。
       *
       * 「结束」不等于「作废」——很多人是聊到一半临时有事，先把数据落定
       * 拿去分析；回来时应该能接着上一轮继续，而不是重开一场
       * （转录、底稿、计时都还在，见 `continueSession`）。
       */
      const continueBoard = h('div', { key: 'inner', style: plateInnerStyle }, [
        h(Meta, { key: 'e', tone: 'jade', style: { display: 'block' } }, '这场面试已经结束'),
        h('div', {
          key: 'hdr',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
          },
        }, plateHeader),
        h(Quiet, { key: 'q' }, '转录、底稿、计时都还在——点「续接面试」从上一问接着问，助手不会重新开场。'),
        ...plateErrors,
        h('div', {
          key: 'act',
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
        }, [
          h('button', {
            key: 'go',
            style: S.btn('primary', preparing || media.busy),
            onClick: () => { void continueInterview() },
          }, preparing || media.busy || hostCamera.busy ? '正在准备…' : '续接面试'),
          hostCameraButton,
          permissionRetryButton,
        ]),
      ])

      /**
       * The stage: video when we have it, a designed "standby" plate when we don't.
       *
       * 没接通时它不能是一块黑框：姓名章 + 两圈呼吸环 + 还在跳的电平 + 计时，
       * 让「待机」和「坏了」看起来不一样。
       */
      const stage = h('div', {
        key: 'stage',
        'data-iv-stage': '1',
        style: {
          position: 'relative', minWidth: 0,
          // 有画面时舞台吃满可用高度；没画面时**长高不缩短**（flex-grow 1 / shrink 0）：
          // 高屏上它照样是主位，矮屏上按内容定高、由外层滚动，
          // 未接通板里的按钮永远不会被压没。
          flex: hasAnyVideo ? '1 1 auto' : '1 0 auto',
          minHeight: hasAnyVideo ? 260 : (stacked ? 320 : 360),
          borderRadius: RADIUS.lg, overflow: 'hidden',
          background: C.stage,
          border: `1px solid ${C.ruleSoft}`,
          // 舞台是这一页**最高的东西**：专用的一级 elevation（不是最重的那级——
          // 太重的向下投影会把下面的回答框压住，亮色下还会读成一片脏）。
          boxShadow: C.elevStage,
          display: hasAnyVideo ? 'block' : 'flex',
          flexDirection: hasAnyVideo ? undefined : 'column',
        },
      }, [
        h('video', {
          key: 'v',
          ref: videoRef,
          autoPlay: true,
          muted: true,
          playsInline: true,
          style: {
            width: '100%', height: '100%', objectFit: 'cover',
            transform: 'scaleX(-1)', display: hasVideo ? 'block' : 'none',
          },
        }),
        // Host 侧的摄像头画面：`<img>` 直接吃 multipart/x-mixed-replace 流。
        //
        // **地址上带一个号**：每次开摄像头都换一个，否则浏览器可能沿用上一次的
        // 连接——那条连接早就断了，画面就停在退出前那一帧。
        hasHostVideo && !hostVideoFailed
          ? h('img', {
            key: 'host-v',
            'data-iv-host-video': '1',
            src: `/interviewer/camera/stream?n=${hostCamera.epoch ?? 0}`,
            alt: '摄像头画面',
            // 流接不上就退回未接通板，别把一张破图摆在舞台中间。
            onError: () => setHostVideoFailed(true),
            style: {
              width: '100%', height: '100%', objectFit: 'cover',
              transform: 'scaleX(-1)', display: 'block',
            },
          })
          : null,
        // 面试官：画中画，贴右上角（不改主布局，绝对定位天然被舞台裁切）。
        //
        // 只在**舞台有画面**时出现：未接通板/暂停板/续接板是那个时刻的主角，
        // 一张脸浮在报错板上会读成"坏了还叠一层"（AGENTS §7 的降级纪律）。
        hasAnyVideo && !paused && !isDone && config?.interviewerAvatar !== 'off'
          ? h(AvatarPiP, {
            key: 'avatar',
            phase: turnPhase,
            // 挂哪一份形象：Host 解析过的 id（设置里选的那一份，不存在则默认）。
            avatarId: config?.interviewerStyle,
            // 嘴只跟**音频**走：这是 `useSpeech` 的真实播放状态（浏览器音色时
            // 也是 true，但那时音量恒为 0 → 嘴不动，诚实降级）。
            speaking: tts.speaking === true,
            // **非响应式**音量通道：每帧读，不进 state（AGENTS §11）。
            readLevel: tts.readLevel,
          })
          : null,
        hasAnyVideo
          ? null
          : h('div', {
            key: 'plate',
            'data-iv-plate': '1',
            style: {
              position: 'relative', flex: '1 1 auto',
              display: 'flex', flexDirection: 'column',
              background: 'radial-gradient(circle at 50% 36%, ' + C.plateTop + ' 0%, ' + C.plateMid + ' 62%, ' + C.plateLow + ' 100%)',
            },
          // 暂停板 / 恢复板优先于通用「未接通」板（§6.3/§6.6）：同一个
          // 舞台位、同一套设计语言，只是主角从「申请设备」换成「继续面试」。
          }, paused || isResumeState || isDone
            ? [paused ? pauseBoard : isDone ? continueBoard : resumeBoard]
            : [
            // 板子随舞台长高，内容整体居中；无摄像头且开启面试官形象时中央显示大尺寸面试官，
            // 同时保留设备错误说明与动作按钮在同一列里（权限被拒时的唯一出口）。
            h('div', {
              key: 'inner',
              style: {
                flex: '1 1 auto', margin: 'auto', width: '100%', maxWidth: 540,
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center',
                gap: config?.interviewerAvatar !== 'off' ? 12 : 16,
                padding: config?.interviewerAvatar !== 'off' ? '20px 24px 18px' : '28px 30px 24px',
                textAlign: 'center',
              },
            }, [
              config?.interviewerAvatar !== 'off'
                ? h(AvatarStage, {
                  key: 'stage-avatar',
                  phase: turnPhase,
                  avatarId: config?.interviewerStyle,
                  speaking: tts.speaking === true,
                  readLevel: tts.readLevel,
                  compact: media.error !== undefined || hostCamera.error !== undefined,
                })
                // 关掉面试官形象时退回姓名章待机位；有错误时错误本身是主角，姓名章让位。
                : media.error === undefined
                  ? h('div', {
                    key: 'mono',
                    style: {
                      position: 'relative', width: 92, height: 92, flex: '0 0 auto',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    },
                  }, [
                    h('span', {
                      key: 'r1',
                      className: 'iv-breathe',
                      style: {
                        position: 'absolute', inset: 0,
                        borderRadius: RADIUS.pill, border: `1px solid ${C.rule}`,
                      },
                    }),
                    h('span', {
                      key: 'r2',
                      style: {
                        position: 'absolute', inset: 9, borderRadius: RADIUS.pill,
                        border: `1px solid ${C.ruleSoft}`, background: C.ink850,
                      },
                    }),
                    h('span', {
                      key: 'm',
                      style: { position: 'relative', fontFamily: F.display, ...TYPE.display, color: C.boneDim },
                    }, initialsOf(title)),
                  ])
                  : null,
              h('div', {
                key: 'hdr',
                style: {
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  gap: 12, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%',
                },
              }, [
                h('div', {
                  key: 't',
                  style: {
                    fontFamily: F.display, ...TYPE.title, color: C.bone,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260,
                  },
                }, title),
                h(ClockBadge, { key: 'clock', ...clockProps(false) }),
              ]),
              // 电平表：没画面也在跳，证明机器活着（叶子节点独立 rAF，不触发 LiveView 重渲染）。
              media.error === undefined
                ? h('div', {
                  key: 'level',
                  style: { display: 'flex', alignItems: 'center', gap: 10, flex: '0 0 auto' },
                }, [
                  h(Meta, { key: 'l' }, '输入电平'),
                  h(LiveSegmentedMeter, { key: 'm', readLevel: media.readLevel, active: micOn }),
                ])
                : null,
              media.error === undefined && (hostVideoFailed || config?.interviewerAvatar === 'off')
                ? h(Quiet, { key: 'q' }, hostVideoFailed
                  ? '宿主画面没接上——再点一次「关宿主摄像头」重开，或改用浏览器摄像头。'
                  : '摄像头未接通——面试照常进行，键盘输入随时可用')
                : null,
              // **桌面端：浏览器的摄像头是被宿主挡住的，改系统设置没用。**
              // 所以这里说清「还有一条路」——Host 侧用 ffmpeg 直接采。
              hostCamera.error !== undefined
                ? h('div', {
                  key: 'herr',
                  style: {
                    width: '100%', maxWidth: 460,
                    padding: '10px 14px', borderRadius: RADIUS.sm,
                    border: `1px solid ${TONES.amber.edge}`,
                    background: TONES.amber.wash,
                  },
                }, [
                  h('div', { key: 't', style: { ...TYPE.sub, color: C.amber, marginBottom: 4 } }, hostCamera.error.text),
                  h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, hostCamera.error.action),
                ])
                : null,
              // 权限错误说清是谁挡的，以及现在能做什么（AGENTS §7 的红线）。
              media.error !== undefined
                ? h('div', {
                  key: 'err',
                  style: {
                    width: '100%', maxWidth: 460,
                    padding: '10px 14px', borderRadius: RADIUS.sm,
                    border: `1px solid ${media.error.kind === 'denied' ? TONES.tally.edge : TONES.amber.edge}`,
                    background: media.error.kind === 'denied' ? TONES.tally.wash : TONES.amber.wash,
                  },
                }, [
                  h('div', {
                    key: 't',
                    style: { ...TYPE.sub, color: media.error.kind === 'denied' ? C.tally : C.amber, marginBottom: 4 },
                  }, media.error.text),
                  h('div', { key: 'a', style: { ...TYPE.sub, color: C.boneFaint, lineHeight: 1.65 } }, media.error.action),
                ])
                : null,
              h('div', {
                key: 'act',
                style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 },
              }, [
                // **主按钮就是「开始面试」**：点它会把摄像头与麦克风一起准备好，
                // 再置 running（AGENTS §6.15）——不该让用户先点设备、再点开始。
                h('button', {
                  key: 'start',
                  style: S.btn('primary', preparing || media.busy),
                  title: '开始面试：先接通摄像头与麦克风，再让面试官开场',
                  onClick: () => { void startInterview() },
                }, preparing
                  ? '正在准备…'
                  : media.busy || hostCamera.busy ? '正在申请…' : '开始面试'),
                // 只申请设备（不开始）：权限被拒时的自查出口，永远留着。
                h('button', {
                  key: 'ask',
                  style: S.btn(false, media.busy),
                  title: '只申请设备：用来确认是权限挡着，还是设备坏了',
                  onClick: () => { void acquireMedia() },
                }, media.busy || hostCamera.busy
                  ? '正在申请…'
                  // 麦克风已经通了的时候，这按钮是去**补摄像头**的。
                  : (media.stream !== undefined && !hasVideo ? '补上摄像头' : '申请摄像头与麦克风')),
                // 桌面端的第二条路：让 Host 侧采。摄像头独占，只在没画面时出现。
                inDesktopHost() && !hasAnyVideo
                  ? h('button', {
                    key: 'host-cam',
                    style: S.btn(false, hostCamera.busy),
                    onClick: () => { void hostCamera.start() },
                  }, hostCamera.busy ? '正在开摄像头…' : (hostCamera.active ? '重连宿主摄像头' : '用宿主摄像头'))
                  : null,
                media.permission?.camera === 'denied' || media.permission?.microphone === 'denied'
                  ? h('button', {
                    key: 'retry',
                    style: S.btn(false, media.busy),
                    onClick: () => { void media.probe().then(() => media.start()) },
                  }, '重新检测授权状态')
                  : null,
              ]),
            ]),
          ]),
        // 录制指示灯：只有真正在录的时候才亮。
        captureActive
          ? h('div', { key: 'rec', style: { position: 'absolute', top: 14, left: 16 } }, h(Tally, { on: true }))
          : null,
        // 计时器：有画面时压在右上角；没画面时它进板子的标题行（见上）。
        hasAnyVideo ? h(ClockBadge, { key: 'clock-stage', ...clockProps(true) }) : null,
        lowerThird,
      ])

      /**
       * 右栏状态条：**一条，不是五行说明。**
       *
       * 每项一个 Pill，详情（谁的错、怎么改）在 `Hint` 里点开才看。
       * Pill 的颜色只说明状态：青玉=接通，灰=没接通，琥珀=有情况要处理。
       *
       * 数据驱动（`.map()`）而不是直接调用工厂：数组里的每个元素都要由
       * React 直接拿得到 `key`——手写工厂调用拿不到。
       */

      const micDetail = [
        h('div', { key: 's' }, micOn ? '麦克风已接通。' : '麦克风未接通。'),
        media.error !== undefined && !micOn
          ? h('div', { key: 'e', style: { color: C.amber } }, `${media.error.text}${media.error.action}`)
          : null,
        h('div', { key: 'k', style: { color: C.boneFaint } }, '麦克风不通也能面试：提问照常，回答用键盘。'),
      ]

      const cameraDetail = [
        h('div', { key: 's' }, hasAnyVideo
          ? (hasHostVideo ? '摄像头已接通（宿主采集）。' : '摄像头已接通（浏览器采集）。')
          : '摄像头未接通。'),
        hasAnyVideo
          ? null
          : h('div', { key: 'e' }, hostCamera.error !== undefined
            ? `${hostCamera.error.text}${hostCamera.error.action}`
            : media.error !== undefined
              ? `${media.error.text}${media.error.action}`
              : (inDesktopHost()
                ? '桌面端的浏览器摄像头被宿主挡下——点「用宿主摄像头」让 Host 直接采；也可以用键盘完成面试。'
                : '点「申请摄像头与麦克风」允许后会自动接上；没有画面也能面试，语音提问与文字回答照常。')),
      ]

      const asrDetail = [
        h('div', { key: 'm' }, `现在用：${asrLabel}`),
        asrInfo?.reason !== undefined ? h('div', { key: 'r' }, asrInfo.reason) : null,
        asr.error !== undefined ? h('div', { key: 'e', style: { color: C.amber } }, asr.error) : null,
        needsPrepare && asrInfo?.hint !== undefined
          ? h('div', { key: 'h', style: { color: C.amber } }, asrInfo.hint)
          : null,
        serverAsr && segmentAsr.timing !== undefined
          ? h('div', { key: 't', style: { color: C.jade } },
            `上一段：${segmentAsr.timing.audioSeconds.toFixed(1)}s 音频 → ${segmentAsr.timing.inferenceSeconds.toFixed(2)}s 转写`)
          : null,
        h('div', { key: 'k', style: { color: C.boneFaint } }, '识别不可用时用键盘，面试不会中断。'),
      ]

      const ttsDetail = [
        h('div', { key: 'm' }, `现在用：${ttsLabel}`),
        tts.notice !== undefined ? h('div', { key: 'n', style: { color: C.amber } }, tts.notice) : null,
        h('div', { key: 'k', style: { color: C.boneFaint } }, '播不出来时，问题仍以文字显示。'),
      ]

      // `acquireText`（分步反馈文案）已上移到舞台之前定义——恢复板也要用它。

      const statusRows = [
        { key: 'mic', tone: micOn ? 'jade' : 'faint', label: `${micOn ? '●' : '○'} 麦克风`, title: '麦克风状态与出路', detail: micDetail },
        { key: 'cam', tone: hasAnyVideo ? 'jade' : 'faint', label: `${hasAnyVideo ? '●' : '○'} 摄像头`, title: '摄像头状态与出路', detail: cameraDetail, narrow: true },
        { key: 'asr', tone: asr.error !== undefined ? 'amber' : 'faint', label: `${asr.error === undefined ? '○' : '●'} 识别 ${asrMode === 'host' ? '宿主' : asrMode === 'server' ? '服务端' : asrMode === 'none' ? '关' : '浏览器'}`, title: '识别链路与出路', detail: asrDetail },
        { key: 'tts', tone: tts.notice !== undefined ? 'amber' : 'faint', label: `${tts.notice === undefined ? '○' : '●'} 播报 ${ttsShort}`, title: '播报链路与出路', detail: ttsDetail, narrow: true },
      ]

      const statusStrip = h('div', {
        key: 'status',
        // 2×2 的仪表簇：右栏只有 396px，四个状态一行排不下——
        // 与其让它们自顾自折行，不如排成对齐的两列。
        style: {
          display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8, alignItems: 'center',
        },
      }, statusRows.map(row => h(Hint, {
        key: row.key,
        label: h(Pill, {
          tone: row.tone,
          // 品牌名保留自己的大小写：`MINIMAX` 是代码，`MiniMax` 才是产品。
          ...(row.key === 'tts' ? { style: { textTransform: 'none', letterSpacing: '0.06em' } } : {}),
        }, row.label),
        title: row.title,
        // 右栏在 `overflow: hidden` 的容器里：**右列**的 Pill 只有半栏宽度，
        // 弹层要按那个宽度收窄，否则右边缘会把文字裁掉。
        children: h('div', { style: row.narrow === true ? { width: 150 } : undefined }, row.detail),
      })))

      const mediaButtons = h('div', { key: 'gr', style: S.row }, [
        h('button', {
          key: 'cam',
          style: S.btn(false, false),
          onClick: () => (media.stream === undefined ? void acquireMedia() : void media.stop()),
        }, media.stream === undefined
          ? (media.busy || hostCamera.busy ? '正在申请…' : '开摄像头与麦克风')
          : (hasVideo ? '关摄像头' : '关麦克风')),
        inDesktopHost()
          ? h('button', {
            key: 'host-cam',
            style: S.btn(hasHostVideo ? 'primary' : false, hostCamera.busy),
            onClick: () => (hasHostVideo ? void hostCamera.stop() : void hostCamera.start()),
          }, hasHostVideo ? '关宿主摄像头' : '开宿主摄像头')
          : null,
        config?.recordVideo === false
          ? null
          : hasHostVideo
            ? h('button', {
              key: 'host-rec',
              style: S.btn(hostCamera.recording ? 'tally' : false, false),
              onClick: () => {
                const sid = session?.session?.id ?? ''
                if (hostCamera.recording) {
                  captureRef.current.host = false
                  void hostCamera.stopRecording(sid).then(result => {
                    if (result !== undefined) {
                      notify('录像已存到本机', `${result.name} 留在本场面试的卷宗目录里。`, 'ok')
                      onChanged?.()
                    }
                  })
                } else {
                  void hostCamera.startRecording(sid).then(ok => {
                    if (ok === true) captureRef.current.host = true
                  })
                }
              },
            }, hostCamera.recording ? '停止录制' : '开始录制')
            : h('button', {
              key: 'rec',
              // 连续录制（自动保存）——和开始面试时自动开的是同一条。
              style: S.btn(captureActive ? 'tally' : false, media.stream === undefined || autoRecorder.busy),
              title: captureActive
                ? '停止并收尾（文件一直在写，不需要另外保存）'
                : '开始录制这一场（自动保存到本场卷宗）',
              onClick: () => { void toggleCapture() },
            }, autoRecorder.busy ? '准备中…' : captureActive ? '停止录制' : (hasVideo ? '开始录制' : '开始录音')),
      ])

      const voiceButtons = h('div', { key: 'gr', style: S.row }, [
        config?.recordAudio === false
          ? null
          : h('button', {
            key: 'arec',
            style: S.btn(audioRecorder.recording ? 'tally' : false, media.stream === undefined),
            onClick: () => (audioRecorder.recording ? audioRecorder.stop() : audioRecorder.start()),
          }, audioRecorder.recording ? '停止录音' : '录一段'),
        h('button', {
          key: 'asr',
          style: S.btn(asr.active ? 'tally' : false, !asr.supported),
          onClick: () => (asr.active ? asr.stop() : void asr.start()),
        }, asr.active ? '停止识别' : (serverAsr ? '分段识别' : '语音识别')),
        h('button', {
          key: 'tts',
          style: S.btn(false, !tts.supported),
          onClick: speakButton,
        }, speaking ? '关闭朗读' : '朗读问题'),
        needsPrepare
          ? h('button', { key: 'prep', style: S.btn('primary', false), onClick: prepareSpeech }, '准备语音模型')
          : null,
        audioRecorder.clip !== undefined
          ? h('button', { key: 'trans', style: S.btn('primary', false), onClick: transcribeClip }, '识别这段录音')
          : null,
      ])

      const fluencyLine = lastFluency === undefined
        ? null
        : h('div', {
          key: 'flu',
          title: `长停顿 ${lastFluency.pauseCount} 次（最长 ${(lastFluency.longestPauseMs / 1000).toFixed(1)}s）`
            + ` · 口头语 ${lastFluency.fillerCount} 次 · 重复 ${lastFluency.repeats} 次`
            + ' · 观察值，不是评分',
          style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
        }, [
          h(Meta, { key: 'l' }, '语流'),
          h('span', {
            key: 'v',
            style: { ...TYPE.sub, fontFamily: F.mono, color: C.boneDim, letterSpacing: '0.02em' },
          }, `说 ${(lastFluency.speechMs / 1000).toFixed(1)}s · 停 ${(lastFluency.silenceMs / 1000).toFixed(1)}s · 语速 ${lastFluency.speechRate}`),
        ])

      const controlPanel = h(Panel, {
        key: 'ctrl',
        tone: 'raised',
        pad: 16,
        style: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 12 },
      }, [
        statusStrip,
        h('div', { key: 'hair1', style: { height: 1, background: C.ruleSoft } }),
        h('div', { key: 'g-cam' }, [
          h(Meta, { key: 'l', style: { display: 'block', marginBottom: 6 } }, '画面'),
          mediaButtons,
          // **录制状态必须看得见**：自动录制开没开、有没有报错，
          // 不能等面试结束才发现「什么都没留下」（AGENTS §6.15）。
          h(Quiet, {
            key: 'cap',
            tone: autoRecorder.error !== undefined ? 'warn' : captureActive ? 'ok' : 'muted',
            style: { display: 'block', marginTop: 6 },
          }, autoRecorder.error !== undefined
            ? `录制有问题：${autoRecorder.error}`
            : captureActive
              ? `● 正在录制（${autoRecorder.recording ? '浏览器' : '宿主'}）· 自动存进本场卷宗`
              : (config?.recordVideo === false && config?.recordAudio === false
                ? '录制已在设置里关掉'
                : '未在录制：开始面试会自动开；也可以点上面的「开始录制」')),
        ]),
        h('div', { key: 'g-voice' }, [
          h(Meta, { key: 'l', style: { display: 'block', marginBottom: 6 } }, '声音'),
          voiceButtons,
        ]),
        h('div', { key: 'g-session-voice', 'data-iv-session-voice': '1' }, [
          h('div', {
            key: 'hd',
            style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
          }, [
            h(Meta, { key: 'l' }, '本场声音'),
            h(Meta, { key: 'rv', tone: 'bone' }, `${currentSessionRate.toFixed(2).replace(/\.?0+$/, '')}×`),
          ]),
          h('div', {
            key: 'row',
            style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 },
          }, [
            h('select', {
              key: 'voice',
              'aria-label': '本场音色',
              disabled: sessionId === undefined || sessionId === '',
              value: currentSessionVoice,
              style: {
                ...S.input,
                flex: '1 1 116px',
                minWidth: 0,
                padding: '6px 8px',
                fontSize: TYPE.sub.fontSize,
              },
              onChange: event => { updateSessionVoicePrefs(event.target.value, currentSessionRate) },
            }, [
              h('option', { key: '__default', value: '' },
                (ttsInfo?.voice || config?.ttsVoice)
                  ? `默认 · ${ttsInfo?.voice || config?.ttsVoice}`
                  : '默认音色'),
              ...voiceOptions.map(item => h('option', {
                key: item.id,
                value: item.id,
              }, item.label || item.id)),
              currentSessionVoice !== '' && !voiceOptions.some(item => item.id === currentSessionVoice)
                ? h('option', { key: '__custom', value: currentSessionVoice }, currentSessionVoice)
                : null,
            ]),
            h('input', {
              key: 'rate',
              type: 'range',
              'aria-label': '本场语速',
              title: `本场语速 ${currentSessionRate.toFixed(2)}×（0.5–2.0）`,
              disabled: sessionId === undefined || sessionId === '',
              min: 0.5,
              max: 2,
              step: 0.05,
              value: currentSessionRate,
              style: {
                flex: '1 1 84px',
                minWidth: 64,
                maxWidth: '100%',
                margin: 0,
                accentColor: C.accent,
                cursor: sessionId === undefined || sessionId === '' ? 'not-allowed' : 'pointer',
              },
              onChange: event => {
                const parsed = Number(event.target.value)
                if (!Number.isFinite(parsed)) return
                updateSessionVoicePrefs(currentSessionVoice, parsed)
              },
            }),
          ]),
        ]),
        // 自动/手动总开关（§4.3）：「我现在就想切」是面试进行中的即时需求，
        // 不该去设置页翻三层。开关只管自动判定，不管派活——手动发送同样
        // 唤醒面试官。切换即时生效并写入 settings（下次面试保持）。
        h('div', { key: 'g-mode' }, [
          h(Meta, { key: 'l', style: { display: 'block', marginBottom: 6 } }, '回答节奏'),
          h('div', { key: 'r', style: { ...S.row } }, [
            h('button', {
              key: 'auto',
              'aria-pressed': answerModeSetting === 'auto',
              title: '自动：说完约 2 秒静音后自动提交并唤醒面试官；倒计时内重新开口即取消',
              style: S.btn(answerModeSetting === 'auto' ? 'primary' : false, false),
              onClick: () => setAnswerMode('auto'),
            }, '自动'),
            h('button', {
              key: 'manual',
              'aria-pressed': answerModeSetting === 'manual',
              title: '手动：答完自己点「提交回答」——手动发送同样会唤醒面试官',
              style: S.btn(answerModeSetting === 'manual' ? 'primary' : false, false),
              onClick: () => setAnswerMode('manual'),
            }, '手动'),
            // 判定武装状态一眼可见：armed 才有「说完自动交」。
            autoDetectActive
              ? h(Meta, {
                key: 's',
                tone: segmentAsr.active ? 'jade' : 'amber',
              }, segmentAsr.active
                ? (turnPhase === 'listening' ? '判定武装' : '判定挂起')
                : '识别未开')
              : null,
          ]),
        ]),
        h('div', { key: 'hair2', style: { height: 1, background: C.ruleSoft } }),
        h('div', {
          key: 'meter',
          style: { display: 'flex', alignItems: 'center', gap: 10 },
        }, [
          h(Meta, { key: 'l' }, '输入电平'),
          h('div', { key: 'm', style: { flex: '1 1 auto', minWidth: 0 } },
            h(LiveSegmentedMeter, { readLevel: media.readLevel, active: micOn })),
          segmentAsr.realtime?.active
            ? h(Pill, {
              key: 'rt',
              tone: 'jade',
              style: { alignSelf: 'center', padding: '1px 7px' },
            }, '实时')
            : null,
          h(Meta, { key: 's', tone: asr.active ? 'jade' : undefined }, asr.active ? '识别中' : '待命'),
        ]),
        acquireText === undefined
          ? null
          : h(Quiet, {
            key: 'stage',
            tone: acquireText.startsWith('✓') ? 'ok' : 'muted',
          }, acquireText),
        fluencyLine,
        asr.error !== undefined ? h(Quiet, { key: 'ae', tone: 'warn' }, asr.error) : null,
        // 自动不可用/降级必须**说出来**（§4.4：不许静默换链路，同理不许静默降级）。
        autoHint === undefined ? null : h(Quiet, { key: 'ah', tone: 'warn' }, autoHint),
        // 长沉默（§3.3）：auto 已把事实派给助手；manual 只提示、不派活。
        longSilence === undefined
          ? null
          : h(Quiet, { key: 'ls', tone: 'muted' }, longSilence.dispatched === true
            ? `已沉默约 ${longSilence.seconds} 秒：面试官正在换更小的切口重问。`
            : `已沉默约 ${longSilence.seconds} 秒——可以直接打字说想法，或开口请面试官换个问法。`),
        // 播报回落**说出来**：不静默换链路，也不让人以为听到的是模型。
        tts.notice !== undefined ? h(Quiet, { key: 'tn', tone: 'warn' }, tts.notice) : null,
        asr.interim !== ''
          ? h('div', {
            key: 'ai',
            style: { ...TYPE.sub, color: C.boneFaint, fontStyle: 'italic' },
          }, asr.interim)
          : null,
      ])

      const transcriptPanel = h(Panel, {
        key: 'tr',
        tone: 'raised',
        pad: 16,
        style: stacked
          ? { maxHeight: 420, overflowY: 'auto' }
          : { flex: '1 1 auto', minHeight: 240, overflowY: 'auto' },
      }, [
        h('div', {
          key: 'h',
          style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 },
        }, [
          h(Meta, { key: 't' }, '速记'),
          h(Meta, { key: 'n' }, `${Math.max(session?.transcriptTotal ?? 0, shownTranscript.length)} 轮`),
        ]),
        session?.transcriptTruncated === true && !fullTranscriptLoaded
          ? h('div', {
            key: 'trunc',
            style: {
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
              padding: '6px 10px', marginBottom: 8, borderRadius: RADIUS.sm,
              background: C.well, border: `1px solid ${C.ruleSoft}`,
            },
          }, [
            h(Quiet, { key: 'tq', style: { padding: 0 } },
              `仅显示最近 ${transcript.length} 条（共 ${session?.transcriptTotal ?? transcript.length} 条）`),
            h('button', {
              key: 'tbtn',
              type: 'button',
              disabled: fullTranscript.loading,
              style: { ...S.btn(false, fullTranscript.loading), padding: '4px 10px', fontSize: TYPE.sub.fontSize },
              onClick: () => { void loadFullTranscript() },
            }, fullTranscript.loading ? '正在加载…' : '加载完整历史转录'),
          ])
          : null,
        shownTranscript.length === 0
          // 空速记不能只是一行小字挂在半空的浮起面板里——那会让右栏
          // 「只剩按钮 + 一大片空」，立体感整个塌掉。给一个占满的凹位。
          ? h('div', {
            key: 'e',
            style: {
              flex: '1 1 auto', minHeight: 96, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            },
          }, h(Empty, { key: 'empty', title: '还没有速记' }))
          : h('div', { key: 'l' }, shownTranscript.map((row, index) => {
            const asked = row.role === 'interviewer'
            const answered = row.role === 'candidate'
            return h('div', {
              key: `${row.seq ?? row.ts}-${index}`,
              style: {
                display: 'flex', gap: 10, alignItems: 'baseline', padding: '7px 0',
                borderBottom: `1px solid ${C.ruleSoft}`,
              },
            }, [
              h(Meta, { key: 'r', tone: asked ? 'amber' : answered ? 'jade' : undefined },
                asked ? '问' : answered ? '答' : '系统'),
              h('span', {
                key: 'x',
                style: { flex: '1 1 auto', minWidth: 0, ...TYPE.sub, color: C.boneDim, lineHeight: 1.7 },
              }, row.text),
              h(Meta, { key: 't', style: { flex: '0 0 auto' } }, formatTime(row.ts)),
            ])
          })),
      ])

      const answerCard = h(Panel, {
        key: 'ans',
        tone: 'raised',
        pad: 16,
        style: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 8 },
      }, [
        h('div', {
          key: 'h',
          style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
        }, [
          h(Meta, { key: 'l' }, '我的回答'),
          // 状态 chip 跟着话轮相态走：舞台演出来的等待，这里给出名字。
          h(Meta, {
            key: 's',
            tone: paused ? 'amber' : isDone ? undefined : running ? (turnPhase === 'listening' ? 'jade' : 'amber') : undefined,
          }, paused
            ? '已暂停'
            : isDone
              // 已结束 ≠ 未开始：这一场聊过，只是结束了——答案卡不该把它说成还没开始。
              ? '已结束'
              : !running
                ? '未开始'
                : turnPhase === 'questioning'
                  ? '正在播报提问'
                  : turnPhase === 'listening'
                    ? '请作答'
                    : turnPhase === 'submitting'
                      ? '即将自动提交'
                      : turnPhase === 'thinking'
                        ? '面试官思考中'
                        : '进行中'),
        ]),
        // 反悔窗口（§3.2）：草稿区上沿一条窄倒计时进度条。重新开口自动
        // 取消；点「取消并修改」= 用户意图优先，本会话切手动。
        countdown === undefined
          ? null
          : h('div', { key: 'cd', style: { display: 'flex', flexDirection: 'column', gap: 5 } }, [
            h('div', {
              key: 'bar',
              style: { height: 3, borderRadius: 2, background: C.ruleSoft, overflow: 'hidden' },
            }, h('div', {
              key: 'fill',
              style: {
                height: '100%',
                width: `${Math.max(0, Math.min(100, (countdown.remaining / 2000) * 100))}%`,
                background: C.jade,
                transition: 'width 120ms linear',
              },
            })),
            h('div', { key: 't', style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } }, [
              h(Meta, { key: 'm', tone: 'jade' }, `回答完成，${(Math.max(0, countdown.remaining) / 1000).toFixed(1)} 秒后自动提交`),
              h(Meta, { key: 'h', tone: 'faint' }, '重新开口即取消'),
              h('button', {
                key: 'x',
                style: { ...S.btn(false, false), padding: '3px 10px', marginLeft: 'auto' },
                onClick: () => cancelCountdown('edit'),
              }, '取消并修改'),
            ]),
          ]),
        h('textarea', {
          key: 't',
          style: { ...S.textarea, minHeight: 92 },
          value: answer,
          placeholder: '说话或打字…',
          onChange: event => {
            // 倒计时内打字 = 要修改：取消并本会话切手动（§3.2）。
            if (countdownRef.current !== undefined) cancelCountdown('edit')
            setAnswer(event.target.value)
          },
          onFocus: () => {
            if (countdownRef.current !== undefined) cancelCountdown('edit')
          },
        }),
        // 派活失败必须可见、可重发（§4.4）：回答已落盘不回滚，
        // 重发用原 requestId——宿主幂等去重，不会让助手跑两遍。
        dispatchFailure === undefined
          ? null
          : h('div', {
            key: 'df',
            style: {
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '8px 12px', borderRadius: RADIUS.sm,
              border: `1px solid ${TONES.amber.edge}`,
              background: TONES.amber.wash,
            },
          }, [
            h('div', {
              key: 't',
              style: { ...TYPE.sub, color: C.amber, minWidth: 0, flex: '1 1 auto', lineHeight: 1.6 },
            }, `助手没收到这一轮：${dispatchFailure.error ?? ''}`),
            h('button', {
              key: 'r',
              style: { ...S.btn(false, false), flex: '0 0 auto' },
              title: dispatchFailure.hint ?? '重新发给助手',
              onClick: () => { void retryDispatch() },
            }, '重新发给助手'),
          ]),
        thinkingStalled !== undefined && running && !paused
          ? h('div', {
            key: 'wake',
            style: {
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '8px 12px', borderRadius: RADIUS.sm,
              border: `1px solid ${TONES.amber.edge}`,
              background: TONES.amber.wash,
            },
          }, [
            h('div', {
              key: 'wt',
              style: { ...TYPE.sub, color: C.amber, minWidth: 0, flex: '1 1 auto', lineHeight: 1.6 },
            }, '暂未收到面试官的新提问，已为你切回可作答状态。'),
            h('button', {
              key: 'wb',
              type: 'button',
              disabled: wakingInterviewer,
              style: { ...S.btn(false, wakingInterviewer), flex: '0 0 auto' },
              onClick: () => { void wakeInterviewer() },
            }, wakingInterviewer ? '正在唤醒…' : '未收到新提问 · 重新唤醒面试官'),
          ])
          : null,
        // 报告派出去之后：loading 由 Host 的 task 状态驱动（成功即消失，
        // 失败/超时带原因与下一步），客户端不自己计时——没有终点的转圈是假活。
        h(AgentTaskRow, {
          key: 'report-task',
          task: reportTask,
          waitingLabel: '助手正在写报告…写好后会自动出现在「报告」页',
          retryLabel: '再派一次',
          onRetry: () => { void dispatchReport() },
          onDismiss: () => { void dismissTask('report') },
        }),
        h('div', { key: 'a', style: { ...S.row } }, [
          // **手动发送永远在**（§7 纪律：键盘兜底是硬纪律，自动只是叠加）。
          // 但**不在面试中就不收回答**：暂停 / 已结束 / 还没开始时提交，
          // 只会写进一条没有下文的转录——那正是要清理的脏片段。
          h('button', {
            key: 's',
            style: S.btn('primary', answer.trim() === '' || !running),
            title: running
              ? undefined
              : paused
                ? '面试暂停中：先点「继续面试」再作答'
                : isDone
                  ? '这场已结束：点「续接面试」接着面，再提交回答'
                  : '还没开始：点「开始面试」再作答',
            onClick: () => { void submitAnswer(false) },
          }, '提交回答'),
          h('button', { key: 'c', style: S.btn(false, answer.trim() === ''), onClick: copyAnswer }, '复制'),
          h('div', { key: 'sp', style: { marginLeft: 'auto', display: 'flex', gap: 8 } }, [
            // 面板永远保留「暂停」「手动发送」与「结束面试」的物理出口（§3 规则 3）。
            running
              ? h('button', {
                key: 'p',
                style: S.btn(false, false),
                title: '暂停：设备关灯、计时停走；助手会话留在原地，继续时上下文不丢',
                onClick: () => { void pauseInterview() },
              }, '暂停面试')
              : null,
            running
              ? h('button', { key: 'f', style: S.btn(false, false), onClick: () => { void finishInterview() } }, '结束面试')
              : paused
                ? h('button', { key: 'rs', style: S.btn('primary', false), onClick: () => { void resumeInterview() } }, '继续面试')
                : isDone
                  // 已结束：接着面，而不是重开一场（转录/底稿/计时都还在）。
                  ? h('button', {
                    key: 'cs',
                    style: S.btn('primary', preparing),
                    title: '续接：从上一问接着问，中断的时间不算面试时长',
                    onClick: () => { void continueInterview() },
                  }, preparing ? '正在准备…' : '续接面试')
                  : h('button', {
                    key: 'st',
                    style: S.btn('primary', preparing || media.busy),
                    title: '开始面试：先接通摄像头与麦克风，再让面试官开场',
                    onClick: () => { void startInterview() },
                  }, preparing ? '正在准备…' : '开始面试'),
            !running && !paused && !reportReady
              ? h('button', {
                key: 'report',
                style: S.btn(tooShortForReport ? false : 'primary', reportWaiting),
                title: reportWaiting
                  ? '助手正在写，写好后会自动出现在「报告」页'
                  : tooShortForReport
                    ? '这场太短，报告分析不出什么；真需要可以让助手在对话里写'
                    : '让助手写事后分析报告',
                onClick: () => { void dispatchReport() },
              }, reportWaiting ? '助手正在写报告…' : tooShortForReport ? '太短，仍可生成' : '生成事后报告')
              : null,
          ]),
        ]),
      ])

      return h('div', {
        ref: liveRef,
        'data-iv-live': '1',
        style: {
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          flex: '1 1 auto',
          minWidth: 0,
          minHeight: 0,
          overflow: 'hidden',
        },
      }, [
        h('div', {
          key: 'layout',
          style: stacked
            // 窄：一列，舞台在上、控件在下，整页内部滚。
            ? { display: 'flex', flexDirection: 'column', gap: 14, flex: '1 1 auto', minWidth: 0, minHeight: 0, overflowY: 'auto' }
            // 宽：左右两栏。**内容放不下时整块可滚**（高度不够时总有路走），
            // 但舞台有 minHeight，不会被压成一条。
            : { display: 'flex', gap: 16, flex: '1 1 auto', minWidth: 0, minHeight: 0, overflowY: 'auto' },
        }, [
          // ── 左：舞台 + 回答 ────────────────────────────────────────────
          h('div', {
            key: 'left',
            style: {
              flex: stacked ? '0 0 auto' : '1 1 auto',
              minWidth: 0,
              display: 'flex', flexDirection: 'column', gap: 14,
            },
          }, [stage, answerCard]),

          // ── 右：状态条 + 控件 + 速记 ──────────────────────────────────
          h('div', {
            key: 'rail',
            'data-iv-rail': '1',
            style: stacked
              ? { flex: '0 0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }
              // 宽：右栏**按比例让位**。舞台才是这一页的主角——以前这里写死 396px，
              // 宿主侧边栏一展开，被压扁的永远是视频区，而控件区一寸不让。
              // 现在：最窄 268（按钮还排得下），最宽 396（宽屏不浪费），中间取 32%。
              : {
                flex: '0 0 auto',
                width: 'clamp(268px, 32%, 396px)',
                display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0,
              },
          }, [controlPanel, transcriptPanel]),
        ]),
        typeof ScratchpadDrawer === 'function'
          ? h(ScratchpadDrawer, {
            key: 'scratchpad',
            sessionId,
            active: Boolean(running && !paused),
          })
          : null,
      ])
    }

    // ── report view ───────────────────────────────────────────────────────

    /** 判断录制项是否为音画合成产物（`muxed-*.mp4`）。 */
    function isReportMuxedRecording(item) {
      if (item === null || typeof item !== 'object') return false
      return item.muxed === true || /^muxed[-_.]/i.test(String(item.name ?? ''))
    }

    /** 判断录制项是否为纯音频文件（`kind === 'audio'` 或音频扩展名）。 */
    function isReportAudioRecording(item) {
      if (item === null || typeof item !== 'object') return false
      if (isReportMuxedRecording(item)) return false
      if (item.kind === 'audio') return true
      const name = String(item.name ?? '').toLowerCase()
      return /\.(?:mp3|wav|ogg|opus|m4a|aac|flac)$/.test(name) || /^audio[-_.]/.test(name)
    }

    /** 过滤掉不可直接在浏览器媒体元素回放的中间帧流或元数据临时文件。 */
    function isReportPlayableRecording(item) {
      if (item === null || typeof item !== 'object') return false
      const name = String(item.name ?? '').trim()
      if (name === '') return false
      return !/\.(?:mjpeg|txt|tmp|json|ffconcat|ffmeta)$/i.test(name)
    }

    /**
     * 选择报告页回放源与可切换分段：
     *   默认源优先级：最新 `muxed` → 最新摄像头 `.mp4` → 最新 `.webm`（视频优先于纯音频）。
     *   分段列表取当前最高可用层级并按 `startedAt`（缺省 `modifiedAt`）升序排列。
     */
    function selectReportPlayback(recordings, pickedName) {
      const all = Array.isArray(recordings) ? recordings : []
      const playable = all.filter(isReportPlayableRecording)
      if (playable.length === 0) {
        return { playable: [], segments: [], active: undefined, canManualMux: false }
      }
      const indexed = playable.map((item, idx) => ({ item, idx }))
      const sortByStartAsc = list => [...list].sort((a, b) => {
        const ta = Number.isFinite(a.item.startedAt) && a.item.startedAt > 0
          ? a.item.startedAt
          : (Number.isFinite(a.item.modifiedAt) ? a.item.modifiedAt : 0)
        const tb = Number.isFinite(b.item.startedAt) && b.item.startedAt > 0
          ? b.item.startedAt
          : (Number.isFinite(b.item.modifiedAt) ? b.item.modifiedAt : 0)
        if (ta !== tb) return ta - tb
        return a.idx - b.idx
      }).map(entry => entry.item)

      const muxedList = sortByStartAsc(indexed.filter(({ item }) => isReportMuxedRecording(item)))
      const cameraMp4List = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && !isReportAudioRecording(item)
        && /\.mp4$/i.test(String(item.name ?? ''))))
      const webmVideoList = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && !isReportAudioRecording(item)
        && /\.webm$/i.test(String(item.name ?? ''))))
      const webmAudioList = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && isReportAudioRecording(item)
        && /\.webm$/i.test(String(item.name ?? ''))))
      const otherList = sortByStartAsc(indexed.filter(({ item }) =>
        !isReportMuxedRecording(item)
        && !/\.(?:mp4|webm)$/i.test(String(item.name ?? ''))))

      const segments = muxedList.length > 0
        ? muxedList
        : cameraMp4List.length > 0
          ? cameraMp4List
          : webmVideoList.length > 0
            ? webmVideoList
            : webmAudioList.length > 0
              ? webmAudioList
              : otherList

      const nonEmptySegments = segments.filter(item => item.bytes === undefined || Number(item.bytes) > 0)
      const defaultItem = (nonEmptySegments.length > 0 ? nonEmptySegments : segments).at(-1)
      const picked = typeof pickedName === 'string' && pickedName !== ''
        ? playable.find(item => item.name === pickedName)
        : undefined
      const active = picked ?? defaultItem

      const hasCameraMp4 = cameraMp4List.some(item => item.bytes === undefined || Number(item.bytes) > 0)
      const hasNonEmptyAudio = all.some(item => isReportAudioRecording(item) && Number(item.bytes) > 0)
      const canManualMux = muxedList.length === 0 && hasCameraMp4 && hasNonEmptyAudio

      return { playable, segments, active, canManualMux }
    }

    /** 分段按钮文案：按 `startedAt` 升序标「第 k 段 · mm:ss」（未知结束时刻时标「第 k 段 · HH:MM」）。 */
    function formatReportSegmentLabel(item, index) {
      const k = index + 1
      const hasStart = Number.isFinite(item?.startedAt) && item.startedAt > 0
      const hasEnd = Number.isFinite(item?.endedAt) && item.endedAt > (item?.startedAt ?? 0)
      if (hasStart && hasEnd) {
        return `第 ${k} 段 · ${formatClock(item.endedAt - item.startedAt)}`
      }
      if (hasStart) {
        return `第 ${k} 段 · ${formatTime(item.startedAt)}`
      }
      if (Number.isFinite(item?.modifiedAt) && item.modifiedAt > 0) {
        return `第 ${k} 段 · ${formatTime(item.modifiedAt)}`
      }
      return `第 ${k} 段`
    }

    /**
     * 计算单轮转录相对当前激活录制分段的跳转秒数。
     * `seekSec = recording.startedAt ? (turn.ts - recording.startedAt) / 1000 : turn.offsetMs / 1000`
     * 小于 0 或明显超出分段结束时刻 / 媒体时长时返回 `null`。
     */
    function computeReportTurnSeekSec(turn, recording, mediaDurationSec) {
      if (!turn || !recording) return null
      const hasStartedAt = Number.isFinite(recording.startedAt) && recording.startedAt > 0
      let rawSec = null
      if (hasStartedAt) {
        if (Number.isFinite(turn.ts)) {
          rawSec = (turn.ts - recording.startedAt) / 1000
        }
      } else if (typeof turn.offsetMs === 'number' && Number.isFinite(turn.offsetMs)) {
        rawSec = turn.offsetMs / 1000
      }
      if (rawSec === null || !Number.isFinite(rawSec) || rawSec < 0) return null

      const segDurationSec = hasStartedAt && Number.isFinite(recording.endedAt) && recording.endedAt > recording.startedAt
        ? (recording.endedAt - recording.startedAt) / 1000
        : null
      const maxSec = Number.isFinite(mediaDurationSec) && mediaDurationSec > 0
        ? mediaDurationSec
        : segDurationSec
      if (maxSec !== null && rawSec > maxSec + 1.5) return null
      return maxSec !== null ? Math.min(rawSec, maxSec) : rawSec
    }

    /** 剥离围栏代码块，避免把代码字面量误识别为报告时间戳。 */
    function stripReportCodeFences(markdown) {
      const lines = String(markdown ?? '').split(/\r?\n/)
      const kept = []
      let fence = null
      for (const line of lines) {
        const trimmed = line.trim()
        if (fence !== null) {
          const closeRe = new RegExp(`^${fence.ch}{${fence.len},}\\s*$`)
          if (closeRe.test(trimmed)) fence = null
          continue
        }
        const open = /^(`{3,}|~{3,})/.exec(trimmed)
        if (open !== null) {
          fence = { ch: open[1][0], len: open[1].length }
          continue
        }
        kept.push(line)
      }
      return kept.join('\n')
    }

    /**
     * 从报告 Markdown 正文中提取 `[#Q3 · 12:34]`、`[12:34]`、`(12:34)` 等时刻（支持 `mm:ss` 与 `hh:mm:ss`）并按秒数去重。
     */
    function extractReportMoments(markdown) {
      const clean = stripReportCodeFences(markdown)
      if (clean.trim() === '') return []
      const pattern = /([\[（(])\s*(?:(#?(?:Q\d+|第\s*\d+\s*[轮问题])|#\d+)\s*(?:[·・:：\-—]\s*|\s+))?(\d{1,2}:\d{2}(?::\d{2})?)(?:\s*[-–—~～]\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*([\]）)])/gi
      const bySeconds = new Map()
      let match
      while ((match = pattern.exec(clean)) !== null) {
        const open = match[1]
        const rawTag = typeof match[2] === 'string' ? match[2].replace(/\s+/g, ' ').trim() : ''
        const rawClock = match[3]
        const close = match[4]
        const pairOk = (open === '[' && close === ']')
          || (open === '(' && close === ')')
          || (open === '（' && close === '）')
        if (!pairOk) continue

        // 跳过形如 `[12:34](https://...)` 的外链锚文本。
        if (close === ']' && clean[match.index + match[0].length] === '(') {
          const tail = clean.slice(match.index + match[0].length, match.index + match[0].length + 16)
          if (/^\(\s*(?:https?:|\/)/i.test(tail)) continue
        }

        const parts = rawClock.split(':').map(Number)
        let seconds = -1
        let normalizedClock = ''
        if (parts.length === 3) {
          const [hh, mm, ss] = parts
          if (mm >= 60 || ss >= 60) continue
          seconds = hh * 3600 + mm * 60 + ss
          normalizedClock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
        } else if (parts.length === 2) {
          const [mm, ss] = parts
          if (ss >= 60) continue
          seconds = mm * 60 + ss
          normalizedClock = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
        } else {
          continue
        }
        if (!Number.isFinite(seconds) || seconds < 0) continue

        const label = rawTag !== '' ? `${rawTag} · ${normalizedClock}` : normalizedClock
        const existing = bySeconds.get(seconds)
        if (existing === undefined) {
          bySeconds.set(seconds, { seconds, clock: normalizedClock, tag: rawTag, label })
        } else if (existing.tag === '' && rawTag !== '') {
          existing.tag = rawTag
          existing.label = label
        }
      }
      return [...bySeconds.values()]
    }

    /**
     * The report view: reading layout first, instrument readings second.
     *
     * 报告是**评估表**：衬线大标题 + 13.5/1.85 的正文，一列读下来；
     * 统计收成一行仪表读数，别让数字和正文抢注意力。
     */
    function ReportView(props) {
      const { session, notify, onChanged } = props
      const sessionId = session?.session?.id ?? ''
      const report = session?.report ?? ''
      const durationMs = session?.stats?.durationMs ?? 0
      const tooShortForReport = durationMs > 0 && durationMs < 3 * 60 * 1000
      const reportTask = session?.agentTasks?.report
      const reportWaiting = reportTask?.status === 'waiting'
      const [busy, setBusy] = useState('')

      // ── 录制分段选择、媒体时长与同步高亮状态（按场次自然隔离） ──────────
      const [pickedState, setPickedState] = useState({ sessionId: '', name: '' })
      const [durationState, setDurationState] = useState({ key: '', seconds: 0 })
      const [activeTurnSeq, setActiveTurnSeq] = useState(null)
      const [muxing, setMuxing] = useState(false)
      const [muxFailureState, setMuxFailureState] = useState(null)

      // ── 演算板快照（按需拉取，空文本或 404 静默不展示） ────────────────
      const [scratchpadState, setScratchpadState] = useState(null)
      const [scratchpadOpenState, setScratchpadOpenState] = useState({ sessionId: '', open: false })

      // ── 超长转录按需补全（不进入轮询） ──────────────────────────────────
      const [fullTranscriptState, setFullTranscriptState] = useState(null)
      const [loadingFullTranscript, setLoadingFullTranscript] = useState(false)

      const mediaRef = useRef(null)
      const lastMediaElRef = useRef(null)
      const attachMediaRef = useCallback(node => {
        mediaRef.current = node
        if (node !== null && node !== undefined) {
          lastMediaElRef.current = node
        }
      }, [])
      const pendingSeekRef = useRef(null)
      const lastTimeUpdateRef = useRef(0)
      const activeSeqRef = useRef(null)
      const timedTurnsRef = useRef([])

      const recordings = session?.recordings ?? []
      const pickedName = pickedState.sessionId === sessionId ? pickedState.name : ''
      const playback = useMemo(
        () => selectReportPlayback(recordings, pickedName),
        [recordings, pickedName],
      )
      const activeRecording = playback.active
      const activeIsAudio = activeRecording !== undefined && isReportAudioRecording(activeRecording)
      const activeIsMuxed = activeRecording !== undefined && isReportMuxedRecording(activeRecording)
      const activeMediaUrl = typeof activeRecording?.url === 'string' && activeRecording.url !== ''
        ? activeRecording.url
        : undefined
      const activeMediaKey = activeRecording !== undefined ? `${sessionId}:${activeRecording.name}` : ''
      const mediaDurationSec = durationState.key === activeMediaKey && durationState.seconds > 0
        ? durationState.seconds
        : null

      // 切场次或切分段时重置高亮轮次并暂停旧媒体元素；卸载时彻底暂停并释放媒体缓冲。
      useEffect(() => {
        activeSeqRef.current = null
        pendingSeekRef.current = null
        lastTimeUpdateRef.current = 0
        setActiveTurnSeq(previous => (previous === null ? previous : null))
        const el = mediaRef.current
        return () => {
          if (el !== null && el !== undefined && typeof el.pause === 'function') {
            try { el.pause() } catch { /* 忽略非活动元素异常 */ }
          }
        }
      }, [sessionId, activeMediaKey])

      useEffect(() => () => {
        const el = lastMediaElRef.current
        lastMediaElRef.current = null
        if (el !== null && el !== undefined) {
          try { if (typeof el.pause === 'function') el.pause() } catch { /* ignore */ }
          try {
            if (typeof el.removeAttribute === 'function') el.removeAttribute('src')
            if (typeof el.load === 'function') el.load()
          } catch { /* ignore */ }
        }
      }, [])

      // 挂载或切场次（以及本场 scratchpad.updatedAt 推进）时按需拉取演算板快照。
      const scratchpadUpdatedAt = session?.scratchpad?.updatedAt ?? 0
      useEffect(() => {
        if (sessionId === '') return undefined
        let cancelled = false
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        apiGet(
          `sessions/${encodeURIComponent(sessionId)}/scratchpad`,
          undefined,
          controller !== undefined ? { signal: controller.signal } : {},
        ).then(data => {
          if (cancelled) return
          const pad = data?.scratchpad
          const rawText = typeof pad?.text === 'string' ? pad.text : ''
          if (rawText.trim() === '') {
            setScratchpadState(previous => (previous === null ? previous : null))
            return
          }
          const lines = Number.isFinite(pad?.lines) && pad.lines > 0
            ? pad.lines
            : rawText.split(/\r\n?|\n/).length
          const language = typeof pad?.language === 'string' && pad.language.trim() !== ''
            ? pad.language.trim()
            : 'markdown'
          setScratchpadState({
            sessionId,
            text: rawText,
            language,
            lines,
            chars: Number.isFinite(pad?.chars) ? pad.chars : rawText.length,
          })
        }).catch(() => {
          if (cancelled) return
          setScratchpadState(previous => (previous === null ? previous : null))
        })
        return () => {
          cancelled = true
          controller?.abort()
        }
      }, [sessionId, scratchpadUpdatedAt])

      const activeScratchpad = scratchpadState !== null && scratchpadState.sessionId === sessionId
        ? scratchpadState
        : null
      const scratchpadOpen = scratchpadOpenState.sessionId === sessionId && scratchpadOpenState.open === true

      const baseTranscript = session?.transcript ?? []
      const fullTranscriptRows = fullTranscriptState !== null && fullTranscriptState.sessionId === sessionId
        ? fullTranscriptState.rows
        : null
      const shownTranscript = fullTranscriptRows !== null && fullTranscriptRows.length >= baseTranscript.length
        ? fullTranscriptRows
        : baseTranscript

      const timedTurns = useMemo(() => shownTranscript.map((row, index) => {
        const seqKey = Number.isFinite(row?.seq) ? row.seq : index + 1
        const seekSec = activeRecording !== undefined
          ? computeReportTurnSeekSec(row, activeRecording, mediaDurationSec)
          : null
        return {
          row,
          seqKey,
          seekSec,
          seekLabel: seekSec !== null ? formatClock(seekSec * 1000) : '',
        }
      }), [shownTranscript, activeRecording, mediaDurationSec])
      timedTurnsRef.current = timedTurns

      const reportMoments = useMemo(() => extractReportMoments(report), [report])

      const syncHighlightAt = useCallback(currentSec => {
        if (!Number.isFinite(currentSec)) return
        let hitSeq = null
        const list = timedTurnsRef.current
        for (let index = 0; index < list.length; index += 1) {
          const item = list[index]
          if (item.seekSec !== null && item.seekSec <= currentSec + 0.25) {
            hitSeq = item.seqKey
          }
        }
        if (hitSeq !== activeSeqRef.current) {
          activeSeqRef.current = hitSeq
          setActiveTurnSeq(hitSeq)
        }
      }, [])

      const handleTimeUpdate = useCallback(() => {
        const now = Date.now()
        if (now - lastTimeUpdateRef.current < 250) return
        lastTimeUpdateRef.current = now
        const el = mediaRef.current
        if (el === null || el === undefined) return
        syncHighlightAt(el.currentTime)
      }, [syncHighlightAt])

      const handleLoadedMetadata = useCallback(() => {
        const el = mediaRef.current
        if (el === null || el === undefined) return
        const dur = el.duration
        if (Number.isFinite(dur) && dur > 0 && activeMediaKey !== '') {
          setDurationState(previous =>
            (previous.key === activeMediaKey && Math.abs(previous.seconds - dur) < 0.05
              ? previous
              : { key: activeMediaKey, seconds: dur }))
        }
        if (pendingSeekRef.current !== null) {
          const target = pendingSeekRef.current
          pendingSeekRef.current = null
          const clamped = Number.isFinite(dur) && dur > 0
            ? Math.min(target, Math.max(0, dur - 0.05))
            : target
          try { el.currentTime = clamped } catch { /* ignore */ }
          syncHighlightAt(clamped)
        }
      }, [activeMediaKey, syncHighlightAt])

      const seekToSeconds = useCallback(targetSec => {
        if (!Number.isFinite(targetSec) || targetSec < 0) return
        const el = mediaRef.current
        if (el === null || el === undefined) return
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined
        const clamped = dur !== undefined ? Math.min(targetSec, Math.max(0, dur - 0.05)) : targetSec
        if (typeof el.readyState === 'number' && el.readyState === 0) {
          pendingSeekRef.current = targetSec
        }
        try {
          el.currentTime = clamped
        } catch {
          pendingSeekRef.current = targetSec
        }
        syncHighlightAt(clamped)
        if (typeof el.scrollIntoView === 'function') {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) } catch { /* ignore */ }
        }
        try {
          const playResult = typeof el.play === 'function' ? el.play() : undefined
          if (playResult !== undefined && playResult !== null && typeof playResult.catch === 'function') {
            playResult.catch(() => { /* 自动播放被拒或无有效源时静默保留定位进度 */ })
          }
        } catch { /* ignore */ }
      }, [syncHighlightAt])

      const runManualMux = async () => {
        if (muxing || sessionId === '') return
        setMuxing(true)
        setMuxFailureState(null)
        try {
          const result = await apiPost(`sessions/${encodeURIComponent(sessionId)}/mux`, {})
          if (result?.ok === false) {
            setMuxFailureState({
              sessionId,
              reason: result.reason ?? '音视频合成未完成',
              hint: result.hint ?? '原始录像与录音都已完整保留，可在下方分别回放或检查 ffmpeg 配置后重试。',
            })
            return
          }
          setPickedState({
            sessionId,
            name: typeof result?.name === 'string' ? result.name : '',
          })
          notify?.('已合成回放', typeof result?.name === 'string' && result.name !== '' ? result.name : '音视频已合成为单文件回放。', 'ok')
          onChanged?.()
        } catch (failure) {
          setMuxFailureState({
            sessionId,
            reason: failure instanceof Error ? failure.message : String(failure),
            hint: '原始录像与录音都已完整保留，可在下方分别回放或检查设置页中的 ffmpeg 路径后重试。',
          })
        } finally {
          setMuxing(false)
        }
      }

      const loadFullTranscript = async () => {
        if (loadingFullTranscript || sessionId === '') return
        setLoadingFullTranscript(true)
        try {
          const data = await apiGet('transcript', { session: sessionId })
          if (Array.isArray(data?.transcript)) {
            setFullTranscriptState({ sessionId, rows: data.transcript })
          }
        } catch (failure) {
          notify?.('转录没读全', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setLoadingFullTranscript(false)
        }
      }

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

      const activeMuxFailure = muxFailureState !== null && muxFailureState.sessionId === sessionId
        ? muxFailureState
        : null

      return h('div', {
        style: { maxWidth: 840, margin: '0 auto', width: '100%', minWidth: 0 },
      }, [
        h('div', {
          key: 'head',
          style: { display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 16 },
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

        session?.session?.id && typeof SessionExportBar === 'function'
          ? h('div', { key: 'export-bar', style: { marginBottom: 16 } }, h(SessionExportBar, {
            sessionId: session.session.id,
            sessionTitle: session.session.title,
            notify,
          }))
          : null,
        session?.session?.profileId && typeof ProfileComparePanel === 'function'
          ? h('div', { key: 'report-profile-compare', style: { marginBottom: 16 } }, h(ProfileComparePanel, {
            profileId: session.session.profileId,
            currentSessionId: session.session.id,
            onSelectSession: props.onSelectSession,
          }))
          : null,

        h(AgentTaskRow, {
          key: 'report-task',
          task: reportTask,
          waitingLabel: '助手正在写报告…写好后会自动出现在这里',
          retryLabel: '再派一次',
          onRetry: () => { void dispatchReport() },
          onDismiss: () => { void dismissTask('report') },
          style: { marginTop: 0, marginBottom: 16 },
        }),

        h('div', {
          key: 'stats',
          style: { display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 },
        }, stats.map(row => statTile(row))),

        // ── 内嵌回放器：无录制时不渲染 ──────────────────────────────────
        activeRecording === undefined
          ? null
          : h(Panel, {
            key: 'player',
            tone: 'raised',
            pad: 16,
            style: { marginBottom: 16, minWidth: 0 },
          }, [
            h('div', {
              key: 'phead',
              style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12, minWidth: 0 },
            }, [
              h(Meta, { key: 'lbl' }, currentUiLocale() === 'en' ? t('replay.title') : '现场回放'),
              h(Pill, {
                key: 'kind',
                tone: activeIsMuxed ? 'jade' : activeIsAudio ? 'faint' : 'amber',
              }, activeIsMuxed ? '合成' : activeIsAudio ? '录音' : '录像'),
              h(Meta, {
                key: 'name',
                title: activeRecording.name,
                style: {
                  minWidth: 0, flex: '1 1 120px', overflow: 'hidden', textOverflow: 'ellipsis',
                  textTransform: 'none', letterSpacing: '0.04em',
                },
              }, `${activeRecording.name} · ${formatBytes(activeRecording.bytes)}`),
              playback.canManualMux
                ? h('button', {
                  key: 'mux',
                  type: 'button',
                  disabled: muxing,
                  title: '将摄像头 MP4 画面与录音合成为单文件回放',
                  style: { ...S.btn(false, muxing), padding: '4px 12px', fontSize: TYPE.sub.fontSize, marginLeft: 'auto' },
                  onClick: () => { void runManualMux() },
                }, muxing ? t('replay.muxing') : (currentUiLocale() === 'en' ? t('replay.mux') : '合成回放'))
                : null,
            ]),

            playback.segments.length > 1
              ? h('div', {
                key: 'segs',
                role: 'group',
                'aria-label': '录制分段切换',
                style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
              }, playback.segments.map((seg, index) => {
                const isCurrent = seg.name === activeRecording.name
                const segLabel = formatReportSegmentLabel(seg, index)
                return h('button', {
                  key: `seg-${seg.name}`,
                  type: 'button',
                  'aria-pressed': isCurrent,
                  title: seg.name,
                  className: 'iv-nums',
                  style: {
                    fontFamily: F.mono, fontSize: TYPE.meta.fontSize, lineHeight: 1.5,
                    letterSpacing: '0.06em', padding: '4px 12px', borderRadius: RADIUS.sm,
                    borderWidth: 1, borderStyle: 'solid',
                    borderColor: isCurrent ? TONES.amber.edge : C.ruleSoft,
                    background: isCurrent ? TONES.amber.wash : C.well,
                    color: isCurrent ? C.amber : C.boneDim,
                    cursor: 'pointer',
                  },
                  onClick: () => setPickedState({ sessionId, name: seg.name }),
                }, segLabel)
              }))
              : null,

            activeIsAudio
              ? h('audio', {
                key: `media-${activeRecording.name}`,
                ref: attachMediaRef,
                controls: true,
                preload: 'metadata',
                ...(activeMediaUrl !== undefined ? { src: activeMediaUrl } : {}),
                onLoadedMetadata: handleLoadedMetadata,
                onTimeUpdate: handleTimeUpdate,
                onSeeked: () => {
                  const el = mediaRef.current
                  if (el !== null && el !== undefined) syncHighlightAt(el.currentTime)
                },
                style: { width: '100%', maxWidth: '100%', display: 'block' },
              })
              : h('video', {
                key: `media-${activeRecording.name}`,
                ref: attachMediaRef,
                controls: true,
                preload: 'metadata',
                playsInline: true,
                ...(activeMediaUrl !== undefined ? { src: activeMediaUrl } : {}),
                onLoadedMetadata: handleLoadedMetadata,
                onTimeUpdate: handleTimeUpdate,
                onSeeked: () => {
                  const el = mediaRef.current
                  if (el !== null && el !== undefined) syncHighlightAt(el.currentTime)
                },
                style: {
                  width: '100%', maxWidth: '100%', maxHeight: 420, display: 'block',
                  borderRadius: RADIUS.md, background: C.stage,
                },
              }),

            activeMuxFailure !== null
              ? h('div', {
                key: 'mux-err',
                role: 'alert',
                style: {
                  marginTop: 12, padding: '8px 12px', borderRadius: RADIUS.sm,
                  borderWidth: 1, borderStyle: 'solid', borderColor: TONES.amber.edge,
                  background: TONES.amber.wash,
                },
              }, [
                h('div', { key: 'r', style: { ...TYPE.sub, color: C.amber } }, activeMuxFailure.reason),
                activeMuxFailure.hint !== ''
                  ? h('div', { key: 'h', style: { ...TYPE.sub, color: C.boneFaint, marginTop: 4 } }, activeMuxFailure.hint)
                  : null,
              ])
              : null,
          ]),

        report !== ''
          ? h(Panel, {
            key: 'body',
            tone: 'plain',
            pad: 0,
            style: { padding: '24px 28px', minWidth: 0 },
          }, [
            reportMoments.length > 0
              ? h('div', {
                key: 'moments',
                style: {
                  display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                  marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid ${C.ruleSoft}`,
                },
              }, [
                h(Meta, { key: 'lbl' }, '报告提到的时刻'),
                ...reportMoments.map(moment => {
                  const canJump = activeRecording !== undefined
                  return h('button', {
                    key: `m-${moment.seconds}`,
                    type: 'button',
                    disabled: !canJump,
                    className: 'iv-nums',
                    title: canJump ? `跳转到 ${moment.clock}` : '本场没有可跳转的录音录像',
                    style: {
                      fontFamily: F.mono, fontSize: TYPE.meta.fontSize, lineHeight: 1.5,
                      letterSpacing: '0.06em', padding: '2px 8px', borderRadius: RADIUS.pill,
                      borderWidth: 1, borderStyle: 'solid',
                      borderColor: canJump ? TONES.amber.edge : C.ruleSoft,
                      background: canJump ? TONES.amber.wash : 'transparent',
                      color: canJump ? C.amber : C.boneFaint,
                      cursor: canJump ? 'pointer' : 'not-allowed',
                      opacity: canJump ? 1 : 0.6,
                    },
                    onClick: canJump ? () => seekToSeconds(moment.seconds) : undefined,
                  }, moment.label)
                }),
              ])
              : null,
            h(Markdown, { key: 'md', text: report }),
          ])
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

        // ── 现场演算板快照：404 或空文本时静默不展示 ────────────────────
        activeScratchpad === null
          ? null
          : h(Panel, {
            key: 'scratchpad',
            tone: 'plain',
            pad: 16,
            style: { marginTop: 16, minWidth: 0 },
          }, [
            h('button', {
              key: 'toggle',
              type: 'button',
              'aria-expanded': scratchpadOpen,
              style: {
                display: 'flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 0,
                background: 'transparent', borderWidth: 0, padding: 0,
                cursor: 'pointer', color: C.bone, fontFamily: F.ui, fontSize: TYPE.body.fontSize, textAlign: 'left',
              },
              onClick: () => setScratchpadOpenState({ sessionId, open: !scratchpadOpen }),
            }, [
              h('span', {
                key: 'chev',
                'aria-hidden': 'true',
                style: {
                  display: 'inline-block', width: 0, height: 0, flex: '0 0 auto',
                  borderLeft: '4.5px solid transparent', borderRight: '4.5px solid transparent',
                  borderTop: `5.5px solid ${C.boneFaint}`,
                  transform: scratchpadOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 160ms var(--iv-ease)',
                },
              }),
              h('span', {
                key: 'title',
                style: { flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
              }, '现场演算板'),
              h(Meta, { key: 'meta' }, `${activeScratchpad.language} · ${activeScratchpad.lines} 行`),
            ]),
            scratchpadOpen
              ? h('div', {
                key: 'code-wrap',
                className: 'iv-well',
                style: {
                  marginTop: 12, padding: '12px 16px', borderRadius: RADIUS.md,
                  overflowX: 'auto',
                },
              }, h('pre', {
                key: 'pre',
                style: {
                  margin: 0, fontFamily: F.mono, fontSize: TYPE.sub.fontSize,
                  lineHeight: 1.72, color: C.bone, whiteSpace: 'pre', tabSize: 2,
                },
              }, h('code', { key: 'code', style: { fontFamily: F.mono } }, activeScratchpad.text)))
              : null,
          ]),

        // ── 转录时间轴与同步高亮 ─────────────────────────────────────────
        timedTurns.length === 0
          ? null
          : h(Panel, {
            key: 'transcript',
            tone: 'plain',
            pad: 20,
            style: { marginTop: 16, minWidth: 0 },
          }, [
            h('div', {
              key: 'thead',
              style: {
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 8, flexWrap: 'wrap', marginBottom: 12,
              },
            }, [
              h(Meta, { key: 'lbl' }, '对话记录'),
              h(Meta, { key: 'cnt' }, `${session?.transcriptTotal ?? timedTurns.length} 轮`),
            ]),
            session?.transcriptTruncated === true && fullTranscriptRows === null
              ? h('div', {
                key: 'trunc',
                style: {
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 8, flexWrap: 'wrap', padding: '8px 12px', marginBottom: 12,
                  borderRadius: RADIUS.sm, background: C.well, border: `1px solid ${C.ruleSoft}`,
                },
              }, [
                h(Quiet, { key: 'q', style: { padding: 0 } },
                  `当前显示最近 ${timedTurns.length} 条（共 ${session?.transcriptTotal ?? timedTurns.length} 条）`),
                h('button', {
                  key: 'more',
                  type: 'button',
                  disabled: loadingFullTranscript,
                  style: { ...S.btn(false, loadingFullTranscript), padding: '4px 12px', fontSize: TYPE.sub.fontSize },
                  onClick: () => { void loadFullTranscript() },
                }, loadingFullTranscript ? '加载中…' : '加载完整转录'),
              ])
              : null,
            h('div', {
              key: 'tlist',
            }, timedTurns.map(item => {
              const { row, seqKey, seekSec, seekLabel } = item
              const asked = row.role === 'interviewer'
              const answered = row.role === 'candidate'
              const isCurrent = activeTurnSeq !== null && activeTurnSeq === seqKey
              const canSeek = seekSec !== null && activeRecording !== undefined
              return h('div', {
                key: `turn-${seqKey}`,
                'data-iv-turn-active': isCurrent ? '1' : undefined,
                style: {
                  display: 'flex', gap: 8, alignItems: 'baseline',
                  padding: '8px', borderRadius: isCurrent ? RADIUS.sm : 0,
                  background: isCurrent ? C.accentWash : 'transparent',
                  borderLeft: isCurrent ? `2px solid ${C.amber}` : '2px solid transparent',
                  borderBottom: `1px solid ${C.ruleSoft}`,
                },
              }, [
                canSeek
                  ? h('button', {
                    key: 'seek',
                    type: 'button',
                    className: 'iv-nums',
                    title: `定位到 ${seekLabel}`,
                    style: {
                      flex: '0 0 auto', fontFamily: F.mono, fontSize: TYPE.meta.fontSize, lineHeight: 1.5,
                      letterSpacing: '0.06em', padding: '2px 8px', borderRadius: RADIUS.sm,
                      borderWidth: 1, borderStyle: 'solid',
                      borderColor: isCurrent ? TONES.amber.edge : C.ruleSoft,
                      background: isCurrent ? TONES.amber.wash : C.well,
                      color: isCurrent ? C.amber : C.accent,
                      cursor: 'pointer',
                    },
                    onClick: () => seekToSeconds(seekSec),
                  }, seekLabel)
                  : null,
                h(Meta, {
                  key: 'role',
                  tone: asked ? 'amber' : answered ? 'jade' : undefined,
                  style: { flex: '0 0 auto' },
                }, asked ? '问' : answered ? '答' : '系统'),
                h('span', {
                  key: 'txt',
                  style: {
                    flex: '1 1 auto', minWidth: 0, ...TYPE.sub,
                    color: isCurrent ? C.bone : C.boneDim,
                    wordBreak: 'break-word',
                  },
                }, row.text),
                Number.isFinite(row.ts)
                  ? h(Meta, { key: 'ts', style: { flex: '0 0 auto' } }, formatTime(row.ts))
                  : null,
              ])
            })),
          ]),

        recordings.length === 0
          ? null
          : h('div', { key: 'files', style: { marginTop: 16 } }, [
            h(Meta, { key: 'h', style: { display: 'block', marginBottom: 8 } }, '卷宗材料'),
            h('div', { key: 'l' }, recordings.map(item => {
              const itemMuxed = isReportMuxedRecording(item)
              const itemAudio = isReportAudioRecording(item)
              const itemPlayable = isReportPlayableRecording(item)
              const isCurrent = activeRecording?.name === item.name
              return h('div', {
                key: item.name,
                style: {
                  display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0',
                  borderBottom: `1px solid ${C.ruleSoft}`, minWidth: 0,
                },
              }, [
                h(Pill, {
                  key: 'k',
                  tone: itemMuxed ? 'jade' : itemAudio ? 'faint' : 'amber',
                }, itemMuxed ? '合成' : itemAudio ? '录音' : '录像'),
                itemPlayable && recordings.length > 1
                  ? h('button', {
                    key: 'n',
                    type: 'button',
                    title: isCurrent ? `当前回放：${item.name}` : `切换回放源到 ${item.name}`,
                    style: {
                      flex: '1 1 auto', minWidth: 0, ...TYPE.sub,
                      color: isCurrent ? C.bone : C.boneDim,
                      fontWeight: isCurrent ? 600 : 400,
                      background: 'transparent', borderWidth: 0, padding: 0,
                      textAlign: 'left', cursor: 'pointer', fontFamily: F.ui,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    },
                    onClick: () => setPickedState({ sessionId, name: item.name }),
                  }, item.name)
                  : h('span', {
                    key: 'n',
                    style: {
                      flex: '1 1 auto', minWidth: 0, ...TYPE.sub, color: C.boneDim,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    },
                  }, item.name),
                isCurrent && recordings.length > 1
                  ? h(Meta, { key: 'cur', tone: 'amber' }, '当前')
                  : null,
                h(Meta, { key: 's' }, formatBytes(item.bytes)),
              ])
            })),
          ]),
      ])
    }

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
          className: 'iv-s2',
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

    // ── panel ─────────────────────────────────────────────────────────────

    /**
     * 按**公司**给场次分组。
     *
     * **为什么是公司，不是岗位。** 左栏只有 244px，一个「公司 · 岗位」的
     * 组头在这里必然被截断——截断之后既认不出公司，也认不出岗位，
     * 那行字就白占了。公司名短，一行放得下，而且「我在跟谁谈」本来就是
     * 整理时第一层的分类。岗位留给行内的第二行小字。
     *
     * 认不出公司的场次归到「未整理」，放在最后，而不是混在有名字的组里。
     *
     * @param {Array<object>} rows
     * @returns {Array<{key: string, label: string, items: Array<object>}>}
     */
    function groupSessions(rows) {
      const LOOSE = '\u0000unfiled'
      const buckets = new Map()
      for (const row of rows) {
        const raw = typeof row.company === 'string' ? row.company.trim() : ''
        // 占位公司（`新建公司 2026-11-17`）不是真名字：归到「未整理」，
        // 别让每一天都长出一个「新建公司」分组。
        const company = isPlaceholderCompany(raw) ? '' : raw
        const key = company !== '' ? company : LOOSE
        if (!buckets.has(key)) {
          buckets.set(key, { key, label: company !== '' ? company : '未整理', items: [] })
        }
        buckets.get(key).items.push(row)
      }
      const groups = [...buckets.values()]
      // 组内最近一场排前面；有名字的组按最近一场的时间排， 「未整理」永远垫底。
      for (const group of groups) {
        group.items.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      }
      groups.sort((a, b) => {
        const aLoose = a.key === LOOSE
        const bLoose = b.key === LOOSE
        if (aLoose !== bLoose) return aLoose ? 1 : -1
        return (b.items[0]?.updatedAt ?? 0) - (a.items[0]?.updatedAt ?? 0)
      })
      return groups
    }

    /**
     * 页签：顺序就是面试的流程顺序。
     *
     * **为什么是常量而不是每次渲染现拼。** 页签是壳层的骨架，
     * 它不该跟着任何一次轮询重建；而且「设置」必须和另外三个一样
     * 是一等页签——截图闸门与布局闸门都按这张表点。
     */
    const PANEL_TABS = [
      { key: 'prepare', guard: '切换到「准备」' },
      { key: 'live', guard: '切换到「面试中」' },
      { key: 'report', guard: '切换到「报告」' },
      { key: 'settings', guard: '切换到「设置」' },
    ]

    /**
     * 品牌记号：**一个卷宗折角 + 一道声波**。
     *
     * 整个插件只出现这一次。它是「一份卷宗」和「一场面试」的共同形状——
     * 记号长对了，页头就不用再写一句「简历 + JD → 一场有准备的面试」
     * 来解释自己是什么。
     *
     * 用内联 SVG 而不是图片文件：它要跟着主题取色（`currentColor`），
     * 而且在两套主题下都得是同一种笔画粗细。
     */
    function BrandMark(props) {
      const size = props.size ?? 24
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, focusable: 'false',
        style: { display: 'block', pointerEvents: 'none' },
      }, [
        // 卷宗：一张纸，右上角折起来。
        h('path', {
          key: 'case',
          d: 'M5.5 4h7.1L18 9.4v10.1A1.5 1.5 0 0 1 16.5 21h-11A1.5 1.5 0 0 1 4 19.5v-14A1.5 1.5 0 0 1 5.5 4Z',
          stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round',
        }),
        h('path', {
          key: 'fold',
          d: 'M12.5 4.2v5.3h5.2',
          stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round',
        }),
        // 一道声波：面试是「说」出来的，不是填表填出来的。
        h('path', {
          key: 'wave',
          d: 'M7.4 16.4c1.1-2.3 1.9-2.3 3 0s1.9 2.3 3 0 1.9-2.3 3 0',
          stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', opacity: 0.82,
        }),
      ])
    }

    /** 行内小图标：归档（盒子 + 向下的箭头）。 */
    function ArchiveGlyph() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
        style: { display: 'block', pointerEvents: 'none' },
      }, [
        h('path', {
          key: 'box',
          d: 'M2.6 5.6h10.8v7a1 1 0 0 1-1 1H3.6a1 1 0 0 1-1-1z',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
        }),
        h('path', { key: 'lid', d: 'M2 3.6h12v2H2z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
        h('path', {
          key: 'arrow',
          d: 'M8 7.4v3.4m-1.4-1.4L8 10.8l1.4-1.4',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      ])
    }

    /** 行内小图标：删除（垃圾桶）。 */
    function TrashGlyph() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
        style: { display: 'block', pointerEvents: 'none' },
      }, [
        h('path', {
          key: 'lid',
          d: 'M3 4.5h10M6.2 4.5V3.2h3.6v1.3',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('path', {
          key: 'can',
          d: 'M4.4 4.5l.6 8a1 1 0 0 0 1 .9h4a1 1 0 0 0 1-.9l.6-8',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
        }),
      ])
    }

    /**
     * 页头上只显示路径的**末两段**。
     *
     * AGENTS.md §3 要求界面能回答「数据存到哪儿、为什么」——它要求的是
     * 这个能力不许消失，**不是**要求路径常驻占掉两行。完整路径与来源理由
     * 在芯片的 `title=` 里，点一下就是宿主的目录选择器。
     */
    function shortRootPath(path) {
      const text = String(path ?? '')
      const parts = text.split(/[\\/]+/).filter(part => part !== '')
      if (parts.length === 0) return ''
      const separator = text.includes('\\') ? '\\' : '/'
      const tail = parts.slice(-2).join(separator)
      return parts.length > 2 ? `…${separator}${tail}` : tail
    }

    /** 场次状态 → 语气：running 用琥珀（进行中），done 用青玉（已完成）。 */
    function statusTone(status) {
      if (status === 'running') return 'amber'
      if (status === 'done') return 'jade'
      return 'faint'
    }

    /**
     * 面板外的一次点击，是不是**宿主的窗口陈设**？
     *
     * 保护只该拦「离开面试间」的动作——换场次、切到别的插件面板。
     * 而侧栏的**折叠/展开**按钮、窗口标题栏控制按钮，点完人还在面试间里，放行。
     *
     * 三条边界：
     *   ① 不再用 `closest('[aria-label]...')` 匹配到整个 `<aside data-testid="sidebar">`；
     *   ② 不再用 `event.clientY <= 44` 放过键盘回车（`clientX === 0 && clientY === 0` 且 `detail === 0`）；
     *   ③ 只认明确的窗口标题栏与侧栏折叠/展开控件本身。
     *
     * @param {MouseEvent} event
     */
    const HOST_CHROME_BTN_HINT = /收起|展开|折叠|切换侧(?:边)?栏|最小化|最大化|还原|关闭窗口|collapse|expand|sidebar[-_]?toggle|toggle[-_]?sidebar|panel[-_]?toggle|toggle[-_]?panel|collapse[-_]?panel|window[-_]?(?:min|max|close)/i
    function isKeyboardClickEvent(event) {
      return event?.detail === 0 && (event?.clientX ?? 0) === 0 && (event?.clientY ?? 0) === 0
    }
    function isHostChromeClick(event) {
      const target = event?.target
      if (target === null || target === undefined || typeof target.closest !== 'function') return false
      const titlebar = target.closest(
        'header, [role="banner"], [data-dsh-titlebar], [class*="titlebar"], [class*="title-bar"], '
        + '[class*="topbar"], [class*="top-bar"], [class*="app-header"], [class*="window-control"]',
      )
      if (titlebar !== null) return true
      if (!isKeyboardClickEvent(event)
        && typeof event.clientY === 'number' && event.clientY > 0 && event.clientY <= 32
        && target.closest('aside, nav, [role="navigation"]') === null) {
        return true
      }
      const control = target.closest('button, a, [role="button"], [role="switch"]') ?? target
      const tag = typeof control.tagName === 'string' ? control.tagName.toUpperCase() : ''
      if (tag === 'ASIDE' || tag === 'NAV' || tag === 'MAIN' || tag === 'SECTION' || tag === 'BODY' || tag === 'HTML') {
        return false
      }
      const nodes = control === target ? [control] : [target, control]
      const text = nodes
        .flatMap(node => (typeof node.getAttribute === 'function'
          ? ['aria-label', 'title', 'data-testid', 'data-tooltip'].map(name => node.getAttribute(name))
          : []))
        .filter(item => typeof item === 'string' && item !== '')
        .join(' ')
      return text !== '' && HOST_CHROME_BTN_HINT.test(text)
    }

    /** 过滤宿主侧栏空白区/分组标题/滚动条等非导航点击，防止误弹离开守卫。 */
    function findHostNavTarget(target) {
      if (target === null || target === undefined || typeof target.closest !== 'function') return null
      const candidate = target.closest(
        'a[href], button, [role="button"], [role="tab"], [role="menuitem"], '
        + '[role="treeitem"], [role="option"], [role="link"], '
        + '[data-route], [data-panel], [data-nav], [tabindex]:not([tabindex="-1"])',
      )
      if (candidate === null) return null
      const tag = typeof candidate.tagName === 'string' ? candidate.tagName.toUpperCase() : ''
      if (tag === 'ASIDE' || tag === 'NAV' || tag === 'MAIN' || tag === 'BODY' || tag === 'HTML') return null
      return candidate
    }

    let subscribeHostUiLocale = () => () => {}

    /** The whole panel. */
    function Interviewer() {
      React.useSyncExternalStore(subscribeHostUiLocale, currentUiLocale, () => 'zh')
      const [tab, setTab] = useState('prepare')
      const [selected, setSelected] = useState(undefined)
      const [notice, setNotice] = useState(undefined)
      // ── 主题 ──────────────────────────────────────────────────────────
      //
      // 两条路，用户选一条：
      //   ① 自己选亮/暗（默认**亮色**：白面 + 灰缝 + 暖影，层次最清楚）；
      //   ② 勾「跟随 DSH 主题」——那就完全听宿主的，切换按钮失效。
      // 勾了②之后 `themeChoice` 仍在内存里留着，取消勾选时立刻回到原来的选择。
      const [themeChoice, setThemeChoice] = useState(readTheme)
      const [themeFollow, setThemeFollowState] = useState(readThemeFollow)
      const [hostScheme, setHostScheme] = useState(() => hostColorScheme() ?? 'light')
      const theme = themeFollow ? hostScheme : themeChoice
      const setTheme = useCallback(next => {
        const value = typeof next === 'function' ? next(themeChoice) : next
        setThemeChoice(value)
        saveTheme(value)
      }, [themeChoice])
      const setThemeFollow = useCallback(follow => {
        setThemeFollowState(follow)
        saveThemeFollow(follow)
        // 刚打开「跟随」时先对齐一次宿主，避免要等到下一次宿主换主题才生效。
        if (follow) {
          const scheme = hostColorScheme()
          if (scheme !== undefined) setHostScheme(scheme)
        }
      }, [])

      // 跟随宿主时，盯住宿主的明暗切换（MutationObserver，不轮询）。
      useEffect(() => {
        if (!themeFollow) return undefined
        return watchHostScheme(scheme => setHostScheme(scheme))
      }, [themeFollow])

      const notify = useCallback((title, detail, kind = 'info', action = undefined) => {
        setNotice({ title, detail, kind, action, at: Date.now() })
      }, [])

      /**
       * 成功/信息通知 **4 秒后自己退场**，并且分两步：先淡出，再卸载。
       *
       * 为什么不直接卸载：卸载是瞬间的，一条从页头落下来的提醒条
       * 会"啪"地消失。先标 `leaving`，让 CSS 过渡把它推上去、淡掉，
       * 260ms 后再从树上摘掉。
       *
       * 失败要常驻（AGENTS.md §7：失败必须给出路，用户还没读完不能消失），
       * 带动作的也不自动关（「撤销新建」「放弃修改并关闭」这些动作
       * 需要一个稳定的落点，不能被计时器抢走）。
       *
       * 这是**一次性定时器**，不是轮询：通知出现才计时，消失即清掉——
       * 空闲时它一次都不跑（`render-probe` 的重渲染必须仍是 0）。
       */
      useEffect(() => {
        if (notice === undefined) return undefined
        if (notice.leaving === true) {
          const gone = setTimeout(() => {
            setNotice(current => (current === notice ? undefined : current))
          }, 280)
          return () => clearTimeout(gone)
        }
        if (notice.kind === 'error' || notice.action !== undefined) return undefined
        const fade = setTimeout(() => {
          setNotice(current => (current === notice ? { ...current, leaving: true } : current))
        }, 3400)
        return () => clearTimeout(fade)
      }, [notice])

      const sessionsPoll = usePoll(
        () => apiGet('sessions'),
        6000,
        [],
        data => (data?.sessions ?? []).map(row => `${row.id}:${row.updatedAt}:${row.checklistCount}:${row.probedCount}:${row.hasReport}`).join(','),
      )
      // **有效配置：启动时取一次，不轮询。**
      //
      // 它很少变（面试官形象、播报服务、录像开关），跟着 6 秒轮询只是白烧 CPU；
      // 会变的是「谁改了它」——所以刷新由**明确的事件**触发，而不是靠定时器：
      //   ① 设置页保存（SettingsView 的 onChanged）；
      //   ② 切进「面试中」（见下面的 effect）。
      //
      // **漏掉这一声，面试间就一直用旧的那份**——改了面试官形象，舞台上的脸
      // 纹丝不动，就是这么来的（要退出重进才生效）。
      const configPoll = usePoll(() => apiGet('config'), undefined, [])

      // ── 面试间保护 ────────────────────────────────────────────────
      //
      // 设备开着时，离开面板（切页签、切面试、宿主卸载）要先确认。
      // 确认后**一定**释放设备：指示灯一直亮着是最糟的结局。
      const [guard, setGuard] = useState(undefined)
      // 删除要两步：第一次点只是"上膛"，四秒内再点才真删。
      const [pendingDelete, setPendingDelete] = useState(undefined)
      const pendingDeleteTimerRef = useRef(undefined)
      // 哪一行的「⋯」菜单是打开的（同一时刻只开一个，存 { id, spot }）。
      const [rowMenu, setRowMenu] = useState(undefined)
      // 记录清理（批量删场次 + 空场次清理）与重置确认：两个弹层。
      const [managerOpen, setManagerOpen] = useState(false)
      const [resetTarget, setResetTarget] = useState(undefined)
      // 页签切换保活：访问过面试中且处于 running 或有未提交草稿时保活 LiveView。
      const [liveVisitedId, setLiveVisitedId] = useState(undefined)
      const [liveHasDraft, setLiveHasDraft] = useState(false)
      const [liveLeaving, setLiveLeaving] = useState(false)
      const keepLiveMountedRef = useRef(false)
      const liveWrapRef = useRef(null)

      const clearPendingDeleteTimer = useCallback(() => {
        if (pendingDeleteTimerRef.current !== undefined) {
          clearTimeout(pendingDeleteTimerRef.current)
          pendingDeleteTimerRef.current = undefined
        }
      }, [])

      useEffect(() => () => { clearPendingDeleteTimer() }, [clearPendingDeleteTimer])
      const settingsPoll = usePoll(
        () => apiGet('settings'),
        8000,
        [],
        val => (val === undefined ? undefined : `${val.settings?.guardQuiet === true}:${val.settings?.guardEnabled !== false}`),
      )
      const guardQuiet = settingsPoll.data?.settings?.guardQuiet === true
      // 保护总开关：关掉后不再弹确认，但**设备仍然在离开时释放**。
      const guardEnabled = settingsPoll.data?.settings?.guardEnabled !== false

      // 深空仪表盘的全局样式（悬停、聚焦环、入场动效）只注入一次。
      useEffect(() => { injectThemeCss() }, [])

      // 宿主卸载面板时（切会话、切插件、关页签）设备必须被放掉。
      useEffect(() => () => {
        if (!mediaInUse().any) return
        void releaseAllMedia()
        try { sessionStorage.setItem('dsh-iv-left', '1') } catch { /* 隐私模式 */ }
      }, [])
      useEffect(() => {
        let left = false
        try {
          left = sessionStorage.getItem('dsh-iv-left') === '1'
          sessionStorage.removeItem('dsh-iv-left')
        } catch { /* 忽略 */ }
        if (left) notify('你离开了面试间', '摄像头与麦克风已被关闭。', 'info')
      }, [])
      // 关页签/刷新走浏览器原生确认（这是唯一能"拦住"卸载的入口）。
      useEffect(() => {
        // 探针/SSR 里的 window 是桩，没有 addEventListener——先确认再用。
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const handler = event => {
          if (!mediaInUse().any) return
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', handler)
        return () => window.removeEventListener('beforeunload', handler)
      }, [])

      const config = configPoll.data
      /** The session list; declared early because the header and the workspace picker both read it. */
      const rows = sessionsPoll.data?.sessions ?? []

      // ── 归档 ────────────────────────────────────────────────────────
      //
      // **归档不是删除。** 它只是把老的场次从日常列表里收起来，
      // 内容、报告、底稿一样都在，随时能翻出来——所以它是「整理」，
      // 不是「丢东西」。
      const [showArchived, setShowArchived] = useState(false)
      const archivedRows = useMemo(() => rows.filter(row => row.archived === true), [rows])
      const visibleRows = useMemo(
        () => (showArchived ? rows : rows.filter(row => row.archived !== true)),
        [rows, showArchived],
      )
      // 按公司分组：同一家的几场聚在一起。
      const groups = useMemo(() => groupSessions(visibleRows), [visibleRows])
      // 哪几个组是收起的。默认全展开——收起来是为了让列表短，
      // 但刚打开时用户还在找最近的场次，不该先让他点两下。
      const [collapsedGroups, setCollapsedGroups] = useState({})

      /**
       * 行里显示的标题：组头已经写了公司，行内就不再重复一遍
       * （「字节跳动 / 字节 · 高级后端工程师」是同一件事说两次）。
       * 完整标题一直在 `title=` 里，悬停能看全。
       */
      const shortTitle = row => {
        const title = String(row.title ?? '')
        const company = (row.company ?? '').trim()
        if (company === '') return title
        const prefix = `${company} · `
        return title.startsWith(prefix) ? title.slice(prefix.length).trim() : title
      }

      /**
       * 一行下面的那串小字：**只写标题里没有的东西**。
       *
       * 标题通常已经带了公司 / 岗位，再重复一遍只会把两行都挤到截断。
       * 只有当用户把标题改成认不出岗位的名字时，才把岗位补到这里。
       *
       * @param {object} row
       * @param {string} shownTitle 这一行实际显示出来的标题
       */
      const rowMeta = (row, shownTitle) => {
        const parts = []
        const rawPosition = (row.position ?? '').trim()
        // 占位岗位也不是真名字，别把「新建岗位 2026-11-17」当第二行小字。
        const position = isPlaceholderPosition(rawPosition) ? '' : rawPosition
        if (position !== '' && !shownTitle.includes(position)) parts.push(position)
        parts.push(`${row.status ?? 'draft'} · 考点 ${row.probedCount}/${row.checklistCount}`)
        return parts.join(' · ')
      }

      // 默认选中最近一场。
      useEffect(() => {
        const rows = sessionsPoll.data?.sessions ?? []
        if (selected === undefined && rows.length > 0) setSelected(rows[0].id)
      }, [sessionsPoll.data, selected])

      /**
       * 暂停是**静止态**（docs/TURN-TAKING.md §6.3）：高频轮询降为低频，
       * 空闲轮询不许引发重渲染（§11 红线）。用 state 而不是 ref——
       * interval 是渲染期参数，ref 变了不会触发重新注册。
       */
      const [livePaused, setLivePaused] = useState(false)
      const [liveRealtime, setLiveRealtime] = useState(false)
      const handleLiveRealtime = useCallback(connected => {
        const next = connected === true
        setLiveRealtime(previous => (previous === next ? previous : next))
      }, [])
      const sessionPoll = usePoll(
        () => (selected === undefined ? Promise.resolve(undefined) : apiGet(`sessions/${selected}`)),
        selected === undefined ? null : (tab === 'live' && !livePaused ? (liveRealtime ? 12000 : POLL_MS) : 6000),
        [selected],
        // **内容没变就不重渲染**——面试中每 1.5 秒轮询一次，
        // 每次都重建整个面板（含几百行转录）就是卡顿的来源。
        data => data?.revision,
      )

      const session = sessionPoll.data

      useEffect(() => {
        const pausedNow = session?.session?.status === 'paused'
        setLivePaused(previous => (previous === pausedNow ? previous : pausedNow))
      }, [session])

      useEffect(() => {
        setLiveHasDraft(false)
        setLiveRealtime(false)
      }, [selected])

      useEffect(() => {
        const sid = session?.session?.id
        if (tab === 'live' && sid !== undefined && liveVisitedId !== sid) {
          setLiveVisitedId(sid)
        }
      }, [tab, session?.session?.id, liveVisitedId])

      /** 通知当前 LiveView 优雅退出运行时（先同步收录制并上传收尾，再断流）。 */
      const gracefulExitLive = useCallback(async () => {
        if (!mediaInUse().any) return
        if (keepLiveMountedRef.current) {
          setLiveLeaving(true)
          const deadline = Date.now() + 1500
          while (mediaInUse().any && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 25))
          }
        }
        await releaseAllMedia()
        setLiveLeaving(false)
      }, [])

      /** 带保护的跳转：设备开着且没勾「不再提醒」时先弹确认；关闭提醒时仍先优雅收录制再断流。 */
      const guardRun = useCallback((label, action) => {
        if (!mediaInUse().any) { action(); return }
        if (guardQuiet || !guardEnabled) {
          void gracefulExitLive().then(() => action())
          return
        }
        setGuard({
          label,
          action,
          remember: false,
          second: false,
          inInterview: session?.session?.status === 'running',
        })
      }, [guardEnabled, guardQuiet, session?.session?.status, gracefulExitLive])

      /**
       * 会话不见了 —— 多半是**换了卷宗库**，原来那一场不在新目录里了。
       *
       * 这时候正确做法是取消选中（列表会自己落到新目录的第一场），
       * 而不是一直挂着「读不到会话状态」——用户什么都没做错，
       * 不该让他面对一条他无法消除的红字。
       */
      const sessionGone = sessionPoll.error !== undefined && /会话不存在/.test(sessionPoll.error)
      useEffect(() => {
        if (sessionGone) setSelected(undefined)
      }, [sessionGone])

      const refreshAll = useCallback(() => {
        void sessionsPoll.refresh()
        void sessionPoll.refresh()
        // Live 页的「自动/手动」快捷切换会写 settings，而面板读的是
        // config 端点的有效值——一并刷新，切换才「即时生效」。
        void configPoll.refresh()
      }, [sessionsPoll, sessionPoll, configPoll])

      /** 归档/取回一场面试。 */
      const archiveRow = useCallback(async row => {
        const archived = row.archived === true
        try {
          await apiPost(`sessions/${row.id}/archive`, { archived: !archived })
          notify(
            archived ? '取回来了' : '归档了',
            archived
              ? '它又回到日常列表里。'
              : '内容、报告、底稿都还在，只是收起来了。',
            'ok',
          )
          refreshAll()
        } catch (failure) {
          notify('归档失败', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, refreshAll])

      /**
       * 重读一次**有效配置**。
       *
       * 换卷宗库之后，标题里的路径要立刻跟上；设置页存完之后，面试官形象、
       * 播报服务、录像开关也要立刻跟上——它们都在 `config` 这个端点里。
       *
       * 依赖写 `configPoll.refresh` 而不是 `configPoll`：`refresh` 本身是稳定的
       * （usePoll 里它的依赖是空数组），而 `configPoll` 这个壳每次渲染都是
       * 新对象——拿它当依赖，这个回调每次渲染都会变，依赖它的 effect 也会
       * 跟着每次渲染都重跑。
       */
      const refreshConfig = useCallback(() => {
        void configPoll.refresh()
      }, [configPoll.refresh])

      /**
       * **切进「面试中」时重读一次有效配置。**
       *
       * 面试官形象是这一页唯一会**当场**换掉的设置，而它可能来自任何一路：
       * 设置页、agent 工具、手改配置文件。进面试间之前拉一次，舞台就不会拿
       * 一份过期的形象去见候选人（也不必退出重进）。
       *
       * 放在 effect 里而不是点击处理里，是为了**不漏路径**：页签按钮、
       * 准备页的「去面试」、报告页的「续接面试」，最后都落到 `tab` 上——
       * 盯住 `tab` 就都盖住了。
       */
      useEffect(() => {
        if (tab !== 'live') return
        void configPoll.refresh()
      }, [tab, configPoll.refresh])

      /** 删除一场面试（连同卷宗目录）。两步确认，避免手滑。 */
      const deleteSession = useCallback(async id => {
        try {
          const result = await apiPost(`sessions/${id}/delete`, {})
          if (result?.ok === false) {
            notify('删不掉', `${result.error ?? ''}${result.hint !== undefined ? ` ${result.hint}` : ''}`, 'error')
            return
          }
          clearPendingDeleteTimer()
          setPendingDelete(undefined)
          if (selected === id) setSelected(undefined)
          notify('已删除', `${result.title ?? id} 的卷宗目录已从磁盘删除。`, 'ok')
          refreshAll()
        } catch (failure) {
          notify('删不掉', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [clearPendingDeleteTimer, notify, refreshAll, selected])

      /**
       * 续接一场**已结束**的面试（AGENTS §6.14）。
       *
       * 与「暂停后继续」不同：这是 done → running，不重开一轮，
       * 中断的那段时间记进 pausedMs（不算面试时长）。
       */
      const continueSession = useCallback(async row => {
        try {
          await apiPost(`sessions/${row.id}/continue`, {})
          setSelected(row.id)
          setTab('live')
          notify('续接上了', '助手会带着这场面试的转录与底稿，接着中断处继续问。', 'ok')
          refreshAll()
        } catch (failure) {
          notify('没法续接', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, refreshAll])

      /**
       * 重置一场面试的记录：**两种模式**（彻底清掉 / 留副本再重置）。
       *
       * 界面照抄 Host 返回的 `cleared` 数字，不自己编「清掉了什么」。
       */
      const resetSession = useCallback(async (row, mode) => {
        try {
          const result = await apiPost(`sessions/${row.id}/reset`, { mode })
          const cleared = result?.cleared ?? {}
          const parts = []
          if (cleared.turns > 0) parts.push(`${cleared.turns} 条转录`)
          if (cleared.report === true) parts.push('报告')
          if (cleared.recordings > 0) parts.push(`${cleared.recordings} 个录音录像`)
          if (cleared.checklistProbed > 0) parts.push(`${cleared.checklistProbed} 个「问过」标记`)
          setResetTarget(undefined)
          const archived = typeof result?.archivedTo === 'string' ? result.archivedTo : ''
          notify(
            archived === '' ? '已彻底清掉这一轮' : '已留副本并重置',
            archived === ''
              ? `${parts.length > 0 ? `清掉 ${parts.join('、')}；` : ''}简历、JD、底稿都还在。`
              : `${parts.length > 0 ? `清掉 ${parts.join('、')}；` : ''}副本在 ${archived}`,
            'ok',
          )
          refreshAll()
        } catch (failure) {
          notify('没重置成', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, refreshAll])

      const createSession = useCallback(async () => {
        try {
          const result = await apiPost('sessions', {})
          setSelected(result.session.id)
          setTab('prepare')
          // 误触新建是常事——给一次"撤销"，比事后去列表里删更顺手。
          setNotice({
            title: '新面试已建好',
            detail: '先从简历库挑一份（或上传新的），再放 JD。误触了可以撤销。',
            kind: 'ok',
            at: Date.now(),
            action: { label: '撤销新建', run: () => { void deleteSession(result.session.id) } },
          })
          refreshAll()
        } catch (failure) {
          notify('建不了', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, refreshAll])

      // ── 卷宗库目录 ────────────────────────────────────────────────────
      //
      // **两步走：先选，再切。**
      //
      // 选目录是宿主的事（原生对话框），切目录是插件的事（写设置、搬数据）。
      // 混在一起就会出现「对话框都还没关，设置已经改了」这种半途而废的状态。
      const [picking, setPicking] = useState(false)

      /** 把旧根里的卷宗复制到新根。复制，不是移动。 */
      const migrateWorkspace = useCallback(async (from, to) => {
        try {
          const result = await apiPost('config/workspace-root', { path: to, migrateFrom: from })
          setSelected(undefined)
          refreshAll()
          refreshConfig()
          const migrated = result?.migrated ?? {}
          if (migrated.error !== undefined) {
            notify('没搬成', migrated.error, 'error')
            return
          }
          notify(
            '搬完了',
            `${migrated.sessions ?? 0} 场面试、${migrated.profiles ?? 0} 份档案已复制到新目录。`
            + '老目录原样还在，确认无误后可以自己删。',
            'ok',
          )
        } catch (failure) {
          notify('没搬成', failure instanceof Error ? failure.message : String(failure), 'error')
        }
      }, [notify, refreshAll, refreshConfig])

      /** 弹宿主原生目录选择器，把卷宗库换到用户选的地方。 */
      const pickWorkspaceRoot = useCallback(async () => {
        if (picking) return
        setPicking(true)
        const previous = config?.workspaceRoot?.path
        const previousCount = rows.length
        try {
          const result = await apiPost('config/workspace-root/pick', {})
          const picker = result?.picker ?? {}
          if (picker.available !== true) {
            notify('弹不出目录选择器', picker.reason ?? '这个宿主没有提供目录选择器。', 'error')
            return
          }
          // 用户在系统对话框里点了「取消」——那不是错误，是「不改」。
          if (typeof picker.picked !== 'string' || picker.picked === '') return
          if (picker.picked === previous) {
            notify('没换地方', '选的还是当前这个目录。', 'info')
            return
          }
          const applied = await apiPost('config/workspace-root', { path: picker.picked })
          setSelected(undefined)
          refreshAll()
          refreshConfig()
          if (applied?.warning !== undefined) {
            notify('换了，但不生效', applied.warning, 'error')
            return
          }
          if (previousCount > 0 && previous !== undefined) {
            setNotice({
              title: `卷宗库已换到 ${picker.picked}`,
              detail: `旧目录 ${previous} 里还有 ${previousCount} 场面试。`,
              kind: 'info',
              action: { label: '搬过去', run: () => { void migrateWorkspace(previous, picker.picked) } },
            })
            return
          }
          notify('卷宗库已换', `现在存在 ${picker.picked}`, 'ok')
        } catch (failure) {
          notify('换不了', failure instanceof Error ? failure.message : String(failure), 'error')
        } finally {
          setPicking(false)
        }
      }, [config?.workspaceRoot?.path, migrateWorkspace, notify, picking, refreshAll, refreshConfig, rows.length])

      // 面板实际有多宽，由**宿主**说了算：桌面版 DSH 里是 1200px，
      // 网页版侧栏里可能只有 250px。窄到一定程度，场次列表就从左边一栏
      // 变成顶部一条横向的场次带——不然它会吃掉一半宽度，
      // 把「面试中」那一页挤到连舞台都放不下。
      const [pageRef, pageWidth] = useContainerWidth()

      // ── 面板外的离开拦截 ──────────────────────────────────────────────
      //
      // 侧栏切到「会话 / 自媒体工作台 / Skill-MCP」这类导航由 DSH 完成，
      // 不是我们的按钮——只能在这里**捕获阶段拦一次**：设备开着时，
      // 点击落在面板左侧（DSH 侧栏）就先问；确认后把这次点击重放回去。
      // 顶部菜单栏允许通过，避免把无关点击也拦住。
      const guardStateRef = useRef({ quiet: false, running: false, enabled: true })
      guardStateRef.current = {
        quiet: guardQuiet,
        enabled: guardEnabled,
        running: session?.session?.status === 'running',
      }
      useEffect(() => {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const handler = event => {
          if (!mediaInUse().any || guardStateRef.current.quiet || !guardStateRef.current.enabled) return
          const root = pageRef.current
          if (root === null || root === undefined || typeof root.getBoundingClientRect !== 'function') return
          const target = event.target
          // 面板内部点击（含键盘回车触发的 clientX=0, clientY=0）绝不作为宿主外部导航拦截。
          if (typeof root.contains === 'function' && target !== null && target !== undefined && root.contains(target)) {
            return
          }
          const keyboard = isKeyboardClickEvent(event)
          const rect = root.getBoundingClientRect()
          if (!keyboard && event.clientX >= rect.left) return
          // 宿主的窗口陈设（明确的折叠侧栏按钮、窗口标题栏按钮）不会离开面试间——放行。
          if (isHostChromeClick(event)) return
          // 过滤宿主侧栏空白区/分组标题/滚动条等非导航点击防误弹。
          const navTarget = findHostNavTarget(target)
          if (navTarget === null) return
          event.preventDefault()
          event.stopPropagation()
          const point = { x: event.clientX, y: event.clientY }
          setGuard({
            label: '离开面试间',
            remember: false,
            second: false,
            inInterview: guardStateRef.current.running,
            action: () => {
              // 确认后把这次导航动作重放回原控件（兼容键盘回车与指针点击）。
              setTimeout(() => {
                try {
                  if (navTarget.isConnected !== false && typeof navTarget.click === 'function') {
                    navTarget.click()
                    return
                  }
                  const hit = !keyboard && typeof document.elementFromPoint === 'function'
                    ? document.elementFromPoint(point.x, point.y)
                    : null
                  if (hit === null) return
                  hit.dispatchEvent(new MouseEvent('click', {
                    bubbles: true, cancelable: true, view: window,
                    clientX: point.x, clientY: point.y,
                  }))
                } catch { /* 重放不了就让用户再点一次，设备已经释放 */ }
              }, 0)
            },
          })
        }
        document.addEventListener('click', handler, true)
        return () => document.removeEventListener('click', handler, true)
      }, [])
      const narrow = pageWidth > 0 && pageWidth < 760

      // ── 页头要用的派生值 ──────────────────────────────────────────────
      //
      // 全部由**已有状态**算出来（会话快照 + 页签 + 主题），不新增任何取数。
      // 页头是每 1.5 秒跟着轮询重绘的那一层，多一个请求就是多一份卡顿。
      const current = session?.session
      const tabIndex = Math.max(0, PANEL_TABS.findIndex(item => item.key === tab))
      const probedCount = session?.stats?.checklistProbed ?? 0
      const checklistTotal = session?.stats?.checklistTotal
        ?? (Array.isArray(session?.checklist?.items) ? session.checklist.items.length : 0)
      const statusChipText = checklistTotal > 0 ? `考点 ${probedCount}/${checklistTotal}` : ''
      const nextThemeLabel = theme === 'dark' ? '切换到亮色主题' : '切换到暗色主题'
      const rootInfo = config?.workspaceRoot

      // 页签：分段控件 + 一条**滑动**的 2px 指示条。
      //
      // 指示条不是每格画一条，而是一条跟着 index 走：四格等宽，
      // 所以位置能用百分比算出来，不需要量 DOM——没有 ResizeObserver、
      // 没有额外 state，切换时只改一个行内样式。
      const tabStrip = h('div', {
        key: 'tabs',
        role: 'tablist',
        'aria-label': currentUiLocale() === 'en' ? t('aria.tabs') : '面试阶段',
        style: {
          ...S.tabs,
          marginLeft: 0,
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 2,
          flex: narrow ? '1 1 260px' : '0 0 auto',
        },
      }, [
        h('span', {
          key: 'indicator',
          'aria-hidden': true,
          style: {
            position: 'absolute', bottom: 3, height: 2, width: 22, borderRadius: RADIUS.pill,
            background: C.accent,
            // 四格等宽：第 i 格的中心 = padding + (内容宽 × (i + .5) / 4)。
            left: `calc(4px + (100% - 8px) * ${(tabIndex + 0.5) / 4} - 11px)`,
            boxShadow: `0 0 10px ${C.accentWash}`,
            transition: 'left 260ms var(--iv-ease)',
            pointerEvents: 'none',
          },
        }),
        ...PANEL_TABS.map(item => h('div', {
          key: item.key,
          role: 'tab',
          tabIndex: 0,
          'aria-selected': tab === item.key,
          title: t('tab.' + item.key),
          style: {
            ...S.tab(tab === item.key),
            // 选中项：**从槽里抬起来的那一格**——用统一的 elev-1（内高光 +
            // 接触影 + 环境影三件套），而不是手写一句投影。
            boxShadow: tab === item.key ? C.elev1 : 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '6px 10px',
          },
          onClick: () => {
            if (tab === item.key) return
            guardRun(item.guard, () => setTab(item.key))
          },
          onKeyDown: event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            if (tab === item.key) return
            guardRun(item.guard, () => setTab(item.key))
          },
        }, t('tab.' + item.key))),
      ])

      // 主题切换：**一个图标**，不写「亮色/暗色」四个字。
      // 可见的 ◐ 是「半明半暗」；切到哪套写在 title / aria-label 里。
      //
      // 勾了「跟随 DSH 主题」之后这个按钮**失效**（但还在原位，不跳）：
      // 明暗由宿主决定，点它不会有结果，所以点下去要**说明为什么**，
      // 而不是让按钮毫无反应——没反应的按钮会被当成坏了。
      const themeButton = h(IconBtn, {
        key: 'theme',
        label: themeFollow ? '主题跟随 DSH（设置页可关）' : nextThemeLabel,
        title: themeFollow
          ? `主题跟随 DSH：现在是${theme === 'dark' ? '暗色' : '亮色'}（在设置页取消「跟随 DSH 主题」才能自己选）`
          : `${nextThemeLabel}（当前：${theme === 'dark' ? '暗色' : '亮色'}）`,
        // **不真 disable**：真 disable 的按钮点不动，也就没法解释"为什么不生效"。
        // 视觉上已经淡下去（看得见它失效），点下去给一句说明（知道该去哪儿改）。
        style: {
          flex: '0 0 auto', minWidth: 34, minHeight: 34, borderRadius: RADIUS.md,
          border: `1px solid ${C.ruleSoft}`,
          color: themeFollow ? C.boneFaint : C.boneDim,
          opacity: themeFollow ? 0.55 : 1,
          cursor: 'help',
        },
        onClick: themeFollow
          ? () => notify('主题在跟随 DSH', '现在由 DSH 的明暗决定。想自己选，去设置页取消「跟随 DSH 主题」。', 'info')
          : () => setTheme(previous => (previous === 'dark' ? 'light' : 'dark')),
      }, h('span', {
        key: 'glyph',
        'aria-hidden': true,
        style: { fontSize: TYPE.body.fontSize, lineHeight: 1 },
      }, theme === 'dark' ? '◑' : '◐'))

      const newSessionButton = h('button', {
        key: 'new',
        type: 'button',
        style: { ...S.btn('primary', false), flex: '0 0 auto', padding: '8px 14px' },
        onClick: () => guardRun('新建面试', createSession),
      }, t('action.new'))

      /**
       * 卷宗库：**收进一枚芯片，但仍然可查、可换。**
       *
       * `title=` 里是完整路径 + 来源理由（`AGENTS.md §3` 的红线：
       * 界面必须能回答「数据在哪、为什么是这个目录」），点一下走宿主的
       * 原生目录选择器——不给用户手打路径的机会，路径是机器上的事实。
       */
      const rootChip = rootInfo === undefined ? null : h('button', {
        key: 'root',
        type: 'button',
        'data-iv-root': '1',
        disabled: picking,
        title: `${rootInfo.path}\n${rootInfo.reason ?? ''}\n点击用系统目录选择器换一个位置`,
        'aria-label': `卷宗库位置：${rootInfo.path}。点击更换`,
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0, maxWidth: '100%',
          padding: '2px 10px', borderRadius: RADIUS.pill, cursor: picking ? 'progress' : 'pointer',
          background: 'transparent', border: `1px solid ${C.ruleSoft}`, color: C.boneFaint,
          fontFamily: F.ui,
        },
        onClick: () => guardRun('更换卷宗库', () => { void pickWorkspaceRoot() }),
      }, [
        h(Meta, {
          key: 'p',
          tone: 'faint',
          style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
        }, `卷宗库 · ${shortRootPath(rootInfo.path)}`),
        h('span', {
          key: 'b',
          style: {
            fontFamily: F.mono, ...TYPE.meta, color: C.accent,
            whiteSpace: 'nowrap', letterSpacing: '0.1em', flex: '0 0 auto',
          },
        }, picking ? '…' : '浏览…'),
      ])

      /** 删除是两步：第一次只是「上膛」，四秒内再点才真删。 */
      const armDelete = row => {
        if (pendingDelete === row.id) {
          clearPendingDeleteTimer()
          void deleteSession(row.id)
          return
        }
        clearPendingDeleteTimer()
        setPendingDelete(row.id)
        pendingDeleteTimerRef.current = setTimeout(() => {
          pendingDeleteTimerRef.current = undefined
          setPendingDelete(current => (current === row.id ? undefined : current))
        }, 4000)
      }

      // 菜单打开时，点别处、Esc、列表滚动或窗口改尺寸就收起（菜单为 position: fixed 防裁切）。
      useEffect(() => {
        if (rowMenu === undefined) return undefined
        const close = event => {
          const target = event.target
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && target.closest('[data-iv-rowmenu]') !== null) return
          setRowMenu(undefined)
        }
        const onKey = event => { if (event.key === 'Escape') setRowMenu(undefined) }
        const onMove = event => {
          const target = event?.target
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && target.closest('[data-iv-rowmenu]') !== null) return
          setRowMenu(undefined)
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('click', close, true)
          document.addEventListener('keydown', onKey)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('scroll', onMove, true)
          window.addEventListener('resize', onMove)
        }
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('click', close, true)
            document.removeEventListener('keydown', onKey)
          }
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('scroll', onMove, true)
            window.removeEventListener('resize', onMove)
          }
        }
      }, [rowMenu])

      const toggleRowMenu = (rowId, event) => {
        if (rowMenu?.id === rowId) {
          setRowMenu(undefined)
          return
        }
        let spot = { position: 'fixed', right: 16, top: 80, zIndex: 140 }
        const trigger = event?.currentTarget
        if (trigger !== null && trigger !== undefined && typeof trigger.getBoundingClientRect === 'function'
          && typeof window !== 'undefined' && typeof window.innerHeight === 'number') {
          const rect = trigger.getBoundingClientRect()
          const menuWidth = 148
          const left = Math.min(
            Math.max(8, rect.right - menuWidth),
            Math.max(8, (window.innerWidth || 800) - menuWidth - 8),
          )
          const below = window.innerHeight - rect.bottom
          // 靠近底部时向上展开，彻底避免被滚动容器与底部「管理面试记录」栏裁切。
          const flip = below < 210 && rect.top > below
          spot = flip
            ? { position: 'fixed', left, bottom: window.innerHeight - rect.top + 4, zIndex: 140 }
            : { position: 'fixed', left, top: rect.bottom + 4, zIndex: 140 }
        }
        setRowMenu({ id: rowId, spot })
      }

      /** 菜单里的一项：淡底、悬停提亮，危险项用自己的语气色。 */
      const menuItemStyle = () => ({
        display: 'flex', alignItems: 'center', gap: 8, width: '100%',
        padding: '7px 10px', borderRadius: RADIUS.sm, border: '1px solid transparent',
        background: 'transparent', color: C.boneDim, cursor: 'pointer',
        fontFamily: F.ui, fontSize: TYPE.sub.fontSize, textAlign: 'left',
      })

      /**
       * 左栏的一行：**标题 + 一行 Meta + 一个「⋯」**。
       *
       * 归档/删除**必须不挡标题**——上一版把两个图标绝对定位在行尾，
       * 悬停时正好压在截断的标题上（用户第一眼看到的就是"按钮把字盖住了"）。
       * 现在改成：常驻一枚 26px 的「⋯」，点开才出现两项动作。
       * 好处是三重的：不遮挡、不跳动（宽度始终占着）、触屏也点得到。
       */
      const sessionRow = row => {
        const active = row.id === selected
        const armed = pendingDelete === row.id
        const open = rowMenu?.id === row.id
        return h('div', {
          key: row.id,
          className: 'iv-row',
          style: {
            position: 'relative', display: 'flex', alignItems: 'center',
            marginBottom: 4, borderRadius: RADIUS.sm,
            background: active ? C.surface2 : 'transparent',
            border: `1px solid ${active ? C.ruleSoft : 'transparent'}`,
            // 选中的那一行是**从列表里抬起来的一张纸**，不是涂深的一格。
            boxShadow: active ? C.elev1 : 'none',
            transition: 'background 160ms var(--iv-ease), border-color 160ms var(--iv-ease), box-shadow 160ms var(--iv-ease)',
          },
        }, [
          h('button', {
            key: 'b',
            type: 'button',
            title: row.title,
            'aria-current': active ? 'true' : undefined,
            style: {
              flex: '1 1 auto', minWidth: 0, textAlign: 'left', cursor: 'pointer',
              padding: '8px 4px 8px 10px', border: 'none', background: 'transparent',
              fontFamily: F.ui, color: active ? C.bone : C.boneDim,
            },
            onClick: () => {
              if (selected === row.id) return
              guardRun('切换面试', () => setSelected(row.id))
            },
          }, [
            h('div', {
              key: 't',
              style: {
                ...TYPE.body, lineHeight: 1.4,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              },
            }, shortTitle(row)),
            h(Meta, {
              key: 'm',
              tone: 'faint',
              style: {
                display: 'block', marginTop: 2, letterSpacing: '0.1em',
                overflow: 'hidden', textOverflow: 'ellipsis',
              },
            }, rowMeta(row, shortTitle(row))),
          ]),
          h('div', {
            key: 'act',
            'data-iv-rowmenu': '1',
            style: { position: 'relative', flex: '0 0 auto', display: 'flex', alignItems: 'center', paddingRight: 2 },
          }, [
            h(IconBtn, {
              key: 'more',
              label: open ? '收起场次操作' : '场次操作',
              title: '存档、删除这场面试',
              style: {
                minWidth: 26, minHeight: 26, padding: '4px',
                background: open ? C.ink700 : 'transparent',
                color: open || active ? C.boneDim : C.boneFaint,
              },
              onClick: event => toggleRowMenu(row.id, event),
            }, h('span', {
              key: 'g',
              'aria-hidden': true,
              style: { fontFamily: F.mono, fontSize: TYPE.body.fontSize, lineHeight: 1, letterSpacing: 0 },
            }, '⋯')),
            open
              ? h('div', {
                key: 'menu',
                role: 'menu',
                style: {
                  ...(rowMenu?.spot ?? { position: 'fixed', right: 16, top: 80, zIndex: 140 }),
                  minWidth: 144, padding: 4, display: 'flex', flexDirection: 'column', gap: 2,
                  ...S.surface('stage'), boxShadow: C.elev4,
                  animation: 'ivRise 160ms var(--iv-ease) backwards',
                },
              }, [
                row.status === 'done'
                  ? h('button', {
                    key: 'cont',
                    type: 'button',
                    title: '接着这场面试继续（转录与底稿都保留）',
                    style: menuItemStyle(),
                    onClick: () => {
                      setRowMenu(undefined)
                      guardRun('续接面试', () => { void continueSession(row) })
                    },
                  }, '续接面试')
                  : null,
                h('button', {
                  key: 'reset',
                  type: 'button',
                  title: '清掉这一轮面试的记录（转录 / 报告 / 录音），保留简历、JD 与底稿',
                  style: menuItemStyle(),
                  onClick: () => {
                    setRowMenu(undefined)
                    guardRun('重置这一轮', () => setResetTarget(row))
                  },
                }, '重置这一轮…'),
                h('button', {
                  key: 'mgr',
                  type: 'button',
                  title: '管理面试记录：勾选删除、查看留副本的归档',
                  style: menuItemStyle(),
                  onClick: () => { setRowMenu(undefined); setManagerOpen(true) },
                }, '管理所有记录…'),
                h('button', {
                  key: 'arch',
                  type: 'button',
                  title: row.archived ? '取消归档（内容都还在）' : '归档这场面试（只是收起来，内容都还在）',
                  style: menuItemStyle(),
                  onClick: () => { setRowMenu(undefined); archiveRow(row) },
                }, row.archived ? '取消归档' : '归档'),
                h('button', {
                  key: 'del',
                  type: 'button',
                  title: armed ? '再点一次确认删除（卷宗目录一起删，不可恢复）' : '删除这场面试（连同卷宗目录，不可恢复）',
                  style: { ...menuItemStyle(), color: armed ? C.tally : C.boneDim },
                  onClick: () => {
                    if (armed) { setRowMenu(undefined); void deleteSession(row.id); return }
                    armDelete(row)
                  },
                }, armed ? '确认删除' : '删除'),
              ])
              : null,
          ]),
        ])
      }

      /** 窄面板里的横向场次卡：动作常驻（触屏没有 hover，藏起来就点不到）。 */
      const sessionCard = row => {
        const active = row.id === selected
        const armed = pendingDelete === row.id
        return h('div', {
          key: row.id,
          style: {
            flex: '0 0 184px', width: 184, display: 'flex', alignItems: 'stretch',
            borderRadius: RADIUS.sm, overflow: 'hidden',
            background: active ? C.ink750 : 'transparent',
            border: `1px solid ${active ? C.ruleSoft : 'transparent'}`,
          },
        }, [
          h('button', {
            key: 'b',
            type: 'button',
            title: row.title,
            'aria-current': active ? 'true' : undefined,
            style: {
              flex: '1 1 auto', minWidth: 0, textAlign: 'left', cursor: 'pointer',
              padding: '7px 8px', border: 'none', background: 'transparent',
              fontFamily: F.ui, color: active ? C.bone : C.boneDim,
            },
            onClick: () => {
              if (selected === row.id) return
              guardRun('切换面试', () => setSelected(row.id))
            },
          }, [
            h('div', {
              key: 't',
              style: {
                ...TYPE.body, lineHeight: 1.35,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              },
            },
            // 窄布局没有公司组头，所以标题**保留完整写法**（通常就是「公司 · 岗位」），
            // 只把状态与考点放进第二行——两行都截断得干干净净。
            row.title),
            h(Meta, {
              key: 'm',
              tone: 'faint',
              style: {
                display: 'block', marginTop: 2,
                overflow: 'hidden', textOverflow: 'ellipsis',
              },
            }, rowMeta(row, row.title)),
          ]),
          h('div', {
            key: 'act',
            style: { display: 'flex', alignItems: 'center', flex: '0 0 auto', paddingRight: 2 },
          }, [
            h(IconBtn, {
              key: 'arch',
              label: row.archived ? '取消归档' : '归档这场面试',
              title: row.archived ? '取消归档（内容都还在）' : '归档这场面试（只是收起来，内容都还在）',
              style: { minWidth: 22, minHeight: 22, padding: '4px' },
              onClick: () => archiveRow(row),
            }, h(ArchiveGlyph, { key: 'g' })),
            h(IconBtn, {
              key: 'del',
              tone: 'tally',
              label: '删除这场面试',
              title: armed ? '再点一次确认删除' : '删除这场面试（连同卷宗目录）',
              style: {
                minWidth: 22, minHeight: 22, padding: '4px',
                background: armed ? TONES.tally.wash : 'transparent',
                borderColor: armed ? TONES.tally.edge : 'transparent',
              },
              onClick: () => armDelete(row),
            }, h(TrashGlyph, { key: 'g' })),
          ]),
        ])
      }

      const currentSessionId = session?.session?.id
      const keepLiveMounted = session !== undefined && (
        tab === 'live'
        || (currentSessionId !== undefined
          && liveVisitedId === currentSessionId
          && (session?.session?.status === 'running' || liveHasDraft || liveLeaving))
      )
      keepLiveMountedRef.current = keepLiveMounted
      const liveSession = liveLeaving && session?.session !== undefined
        ? { ...session, session: { ...session.session, status: 'leaving' } }
        : session

      useEffect(() => {
        const wrap = liveWrapRef.current
        if (wrap === null || wrap === undefined || typeof wrap.querySelector !== 'function') return
        const area = wrap.querySelector('textarea')
        if (area !== null) {
          const has = String(area.value ?? '').trim() !== ''
          setLiveHasDraft(previous => (previous === has ? previous : has))
        }
      }, [session?.transcriptTotal, tab])

      useEffect(() => {
        const wrap = liveWrapRef.current
        if (wrap === null || wrap === undefined || typeof wrap.querySelector !== 'function') return
        if (tab === 'live') {
          const parked = wrap.querySelector('[data-iv-stage-parked]')
          if (parked !== null) {
            parked.removeAttribute('data-iv-stage-parked')
            parked.setAttribute('data-iv-stage', '1')
          }
        } else {
          const activeStage = wrap.querySelector('[data-iv-stage]')
          if (activeStage !== null) {
            activeStage.removeAttribute('data-iv-stage')
            activeStage.setAttribute('data-iv-stage-parked', '1')
          }
        }
      }, [tab, keepLiveMounted, session?.revision])

      return h('div', {
        ref: pageRef,
        'data-iv-page': '1',
        'data-iv-theme': theme,
        // 布局闸门用它验证「点了页签，真的换页了」——
        // 截图闸门曾经把设置页截成准备页，就是因为没人验证这一步。
        'data-iv-tab': tab,
        className: 'iv-root',
        // **主题变量挂在根节点上。**
        // 自定义属性会被后代继承，所以下面所有 `var(--iv-*)` 都跟着变；
        // 切换主题只需要根节点换一套值，其余元素一个都不用重渲染。
        style: { ...S.page, ...THEMES[theme] },
      }, [
        // 点阵层：在页面上半部隐约可见（径向遮罩写在 30-theme 的 .iv-grid 里）。
        // 它不是装饰网格——它是「这块屏是仪表」的暗示，给页头与舞台一点纵深。
        h('div', { key: 'grid', className: 'iv-grid', 'aria-hidden': 'true' }),
        // 页头：**一行的身份 + 一行的仪表**。
        //
        // 旧版是三行常驻文字（产品名 / 一句设计说明 / 常驻路径行），
        // 把页头撑得比内容还高，整页看起来「上面全是小字」。
        // 现在：第一行 = 记号 + 产品名 + 当前场次 + 控件；
        //       第二行 = 状态芯片 + 卷宗库芯片。
        // 「简历 + JD → 一场有准备的面试」是**设计说明书**，删掉——
        // 记号与页面已经在说这件事（docs/DESIGN.md §1）。
        h('div', {
          key: 'head',
          'data-iv-head': '1',
          style: {
            ...S.head,
            flexDirection: 'column', alignItems: 'stretch', gap: 8,
            ...(narrow ? { padding: '12px 14px 10px' } : {}),
            borderBottom: `1px solid ${C.ruleSoft}`,
          },
        }, [
          h('div', {
            key: 'top',
            style: {
              display: 'flex', alignItems: 'center', flexWrap: 'wrap',
              gap: narrow ? 10 : 16, minWidth: 0,
            },
          }, [
            h('div', {
              key: 'id',
              'data-iv-brand': '1',
              style: {
                display: 'flex', alignItems: 'center', gap: 12, minWidth: 0,
                flex: narrow ? '1 1 100%' : '1 1 auto',
              },
            }, [
              // 记号：一块很薄的「铭牌」托着它，让它在明暗两套底色上
              // 都像被装上去的，而不是飘在页面上的一个图标。
              h('div', {
                key: 'mark',
                'data-iv-mark': '1',
                style: {
                  flex: '0 0 auto', width: 36, height: 36, display: 'grid', placeItems: 'center',
                  borderRadius: RADIUS.md, color: C.bone,
                  background: C.surface2, border: `1px solid ${C.ruleSoft}`, boxShadow: C.elev1,
                },
              }, [h(BrandMark, { key: 'svg', size: 22 })]),
              h('div', {
                key: 'names',
                style: { display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 },
              }, [
                h('span', {
                  key: 'brand',
                  style: { ...S.title, flex: '0 0 auto', whiteSpace: 'nowrap' },
                }, t('brand.title')),
                current === undefined
                  ? null
                  : h('span', {
                    key: 'sep',
                    style: { fontFamily: F.mono, ...TYPE.meta, color: C.boneFaint, flex: '0 0 auto' },
                  }, '·'),
                // 当前这场面试的标题：页头要能回答「我现在在哪一场里」。
                // 窄面板下它会先被省略号吃掉（minWidth: 0 是这条的开关），
                // 但产品名永远在。
                current === undefined
                  ? null
                  : h('span', {
                    key: 'name',
                    title: current.title,
                    style: {
                      ...TYPE.body, color: C.boneDim, minWidth: 0,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    },
                  }, current.title),
              ]),
            ]),
            h('div', {
              key: 'ctl',
              style: {
                display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8,
                marginLeft: narrow ? 0 : 'auto', minWidth: 0,
                flex: narrow ? '1 1 100%' : '0 0 auto',
              },
            }, [tabStrip, themeButton, newSessionButton]),
          ]),
          h('div', {
            key: 'meta',
            style: {
              display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8,
              minWidth: 0, paddingLeft: narrow ? 0 : 48,
            },
          }, [
            // 状态：一条芯片说完「在不在面试、底稿问到哪了」。
            current === undefined
              ? h(Pill, { key: 'status', tone: 'faint' }, '未建场次')
              : h(Pill, { key: 'status', tone: statusTone(current.status) }, [
                h('span', {
                  key: 'dot',
                  style: {
                    display: 'inline-block', width: 5, height: 5, borderRadius: RADIUS.pill,
                    background: 'currentColor', marginRight: 6, verticalAlign: 1,
                  },
                }),
                `${current.status ?? 'draft'}${statusChipText === '' ? '' : ` · ${statusChipText}`}`,
              ]),
            rootChip,
          ]),
        ]),

        // 通知条：**浮在页面上的一层**，不占布局。
        //
        // 旧版把它当一个正常的 flex 行插在页头下面：弹出一条，整页内容
        // 就往下跳一次，关掉又跳回来——用户感受到的是「页面大幅抖动」。
        // 现在外层是一个**零高度**的托盘（它自己在页头之后，所以就是页头
        // 下缘），提醒条按内容宽度居中、浮在内容之上；
        // 4 秒后先淡出再卸载（见上面的定时器）。
        notice === undefined
          ? null
          : h('div', {
            key: 'notice-tray',
            // 零高度 + 不遮挡 ：托盘自己不接收点击，只有那条提醒接收。
            // `alignItems: flex-start` 不能省——默认 stretch 会把提醒条
            // 拉成 0 高（托盘只有 0 高）。
            style: {
              display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
              height: 0, flex: '0 0 auto', zIndex: 200, pointerEvents: 'none',
              padding: '0 16px', boxSizing: 'border-box',
            },
          }, h('div', {
            key: 'notice',
            'data-iv-notice': notice.kind,
            role: notice.kind === 'error' ? 'alert' : 'status',
            'aria-live': notice.kind === 'error' ? 'assertive' : 'polite',
            style: {
              // **按内容收窄**：一条「已保存」不该铺满整页宽，那会把
              // 面板最亮的位置让给一条系统消息。
              marginTop: 8,
              width: 'max-content', maxWidth: 'min(640px, 100%)',
              display: 'flex', alignItems: 'center', gap: 12,
              flexWrap: narrow ? 'wrap' : 'nowrap',
              padding: narrow ? '9px 12px' : '9px 12px 9px 14px',
              // 磨砂 + 一级浮起的影：它盖在内容上，所以必须**看得出来是浮着的**。
              background: C.glass,
              backdropFilter: 'blur(12px) saturate(1.1)',
              WebkitBackdropFilter: 'blur(12px) saturate(1.1)',
              borderWidth: 1, borderStyle: 'solid',
              borderColor: notice.kind === 'error' ? TONES.tally.edge
                : notice.kind === 'ok' ? TONES.jade.edge
                  : notice.kind === 'warn' ? TONES.amber.edge : C.rule,
              borderRadius: RADIUS.md,
              boxShadow: C.elev3,
              pointerEvents: 'auto',
              opacity: notice.leaving === true ? 0 : 1,
              transform: notice.leaving === true ? 'translateY(-6px)' : 'none',
              transition: 'opacity 240ms var(--iv-ease), transform 240ms var(--iv-ease)',
              animation: 'ivToastIn 220ms var(--iv-ease) backwards',
            },
          }, [
            // 一条 2px 的语气刻度：颜色只说明「这是什么性质的通知」，
            // 不整条铺色——铺色会把面板最亮的位置让给一条系统消息。
            h('span', {
              key: 'tick',
              'aria-hidden': 'true',
              style: {
                flex: '0 0 auto', width: 2, height: 16, borderRadius: RADIUS.pill,
                background: notice.kind === 'error' ? C.tally
                  : notice.kind === 'ok' ? C.jade
                    : notice.kind === 'warn' ? C.amber : C.accent,
              },
            }),
            h('span', {
              key: 't',
              style: {
                ...TYPE.sub, fontWeight: 600, flex: '0 0 auto',
                color: notice.kind === 'error' ? C.tally
                  : notice.kind === 'ok' ? C.jade
                    : notice.kind === 'warn' ? C.amber : C.bone,
              },
            }, notice.title),
            notice.detail !== undefined
              ? h('span', {
                key: 'd',
                style: {
                  ...TYPE.sub, color: C.boneFaint, minWidth: 0,
                  overflow: 'hidden', textOverflow: 'ellipsis',
                  whiteSpace: narrow ? 'normal' : 'nowrap',
                },
              }, notice.detail)
              : null,
            // 通知条也能带一个动作（「撤销新建」「放弃修改并关闭」）。
            //
            // **为什么动作在通知里，而不是弹一个模态框。** 通知已经在
            // 视线最上方；而模态框会挡住面试页——面试进行中弹模态框，
            // 是最不该做的事。
            notice.action !== undefined
              ? h('button', {
                key: 'a',
                type: 'button',
                style: {
                  flex: '0 0 auto', padding: '3px 12px', borderRadius: RADIUS.sm,
                  cursor: 'pointer', fontFamily: F.ui, ...TYPE.sub,
                  color: C.bone, background: C.ink700, border: `1px solid ${C.rule}`,
                },
                onClick: () => {
                  const action = notice.action
                  setNotice(undefined)
                  action.run()
                },
              }, notice.action.label)
              : null,
            h(IconBtn, {
              key: 'x',
              label: '关闭通知',
              title: '关闭通知',
              onClick: () => setNotice(undefined),
              style: { marginLeft: 'auto', flex: '0 0 auto', minWidth: 26, minHeight: 26 },
            }, h('span', {
              key: 'g',
              'aria-hidden': true,
              style: { fontSize: TYPE.body.fontSize, lineHeight: 1 },
            }, '×')),
          ])),

        h('div', {key: 'k18',  style: narrow ? { ...S.body, flexDirection: 'column' } : S.body }, [
          // 会话列表
          h('div', {
            key: 'k23',
            'data-iv-sessions': '1',
            style: narrow
              // 窄：从左边一栏变成顶部一条**横向**的场次带。
              // 竖排的 216px 一栏在 400px 宽的面板里会吃掉一半，
              // 剩下的宽度连舞台都放不下。
              //
              // `boxSizing: border-box` 不能省：这个面板跑在别人的页面里，
              // 宿主不一定做过 `* { box-sizing: border-box }` 全局重置，
              // 于是 `width: 100%` 加上左右内边距就会把面板撑宽 24px。
              ? {
                boxSizing: 'border-box',
                width: '100%', flex: '0 0 auto', display: 'flex', alignItems: 'stretch', gap: 8,
                overflowX: 'auto', overflowY: 'hidden', padding: '10px 12px',
                borderRight: 'none', borderBottom: `1px solid ${C.rule}`, background: C.surface3,
                boxShadow: `inset 0 -1px 0 ${C.ruleSoft}`,
              }
              // 宽：**三段式**——表头固定、列表自己滚、管理入口固定贴底。
              // 管理入口如果跟着列表滚，场次一多用户就再也看不见它
              // （上一版就是把「清理」塞在表头的小字里，结果没人找到）。
              : { ...S.rail, display: 'flex', flexDirection: 'column', overflow: 'hidden', gap: 8 },
          }, [
            h('div', {
              key: 'h',
              style: narrow
                ? { display: 'flex', alignItems: 'center', gap: 8, flex: '0 0 auto' }
                : { display: 'flex', alignItems: 'center', gap: 8, padding: '2px 8px 2px', flex: '0 0 auto' },
            }, [
              h(Meta, { key: 'l', tone: 'faint' }, '面试场次'),
              // 归档只是「收起来」——收起来之后得有个地方把它再翻出来。
              archivedRows.length > 0
                ? h('div', {
                  key: 'acts',
                  style: { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, flex: '0 0 auto' },
                }, [
                  h(IconBtn, {
                    key: 'a',
                    label: showArchived ? '收起已归档的场次' : `显示已归档的 ${archivedRows.length} 场`,
                    title: showArchived ? '收起已归档的场次' : `显示已归档的 ${archivedRows.length} 场`,
                    style: { flex: '0 0 auto', minWidth: 0, minHeight: 0, padding: '2px 8px' },
                    onClick: () => setShowArchived(value => !value),
                  }, showArchived ? '收起' : `归档 ${archivedRows.length}`),
                ])
                : null,
            ]),
            // 列表：只有这一段滚（窄布局里它是横向场次带，不滚纵向）。
            h('div', {
              key: 'list',
              style: narrow
                ? { display: 'flex', alignItems: 'stretch', gap: 8, flex: '0 0 auto', minWidth: 0 }
                : { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', paddingRight: 2 },
            }, [
              // 空状态：一句话 + 一个动作（Empty 自带虚线框，不写说明书）。
              visibleRows.length === 0
                ? h('div', { key: 'e', style: { paddingTop: 4 } }, [
                  h(Empty, {
                    key: 'empty',
                    title: '还没有面试场次',
                    action: h('button', {
                      key: 'new',
                      type: 'button',
                      style: S.btn('primary', false),
                      onClick: () => guardRun('新建面试', createSession),
                    }, t('action.new')),
                  }),
                ])
                : narrow
                  // 窄：一条横向的场次带。分组在这种形态里没有意义
                  // （一行放不下一个组头），所以只平铺。
                  ? visibleRows.map(row => sessionCard(row))
                  // 宽：按公司分组。组头 = 公司名 + 场数，可点开/收起。
                  // 行内的岗位名放第二行小字——组头短了，行才认得出。
                  : groups.map(group => {
                    const collapsed = collapsedGroups[group.key] === true
                    return h('div', { key: group.key, style: { marginBottom: 12 } }, [
                      h('button', {
                        key: 'gh',
                        type: 'button',
                        'aria-expanded': !collapsed,
                        title: collapsed ? `展开「${group.label}」` : `收起「${group.label}」`,
                        style: {
                          display: 'flex', alignItems: 'center', gap: 8,
                          width: '100%', padding: '3px 6px 6px', minWidth: 0,
                          background: 'transparent', border: 'none', cursor: 'pointer',
                          fontFamily: F.ui, textAlign: 'left',
                        },
                        onClick: () => setCollapsedGroups(previous => ({
                          ...previous,
                          [group.key]: !collapsed,
                        })),
                      }, [
                        h('span', {
                          key: 'chev',
                          'aria-hidden': 'true',
                          style: {
                            display: 'inline-block', width: 0, height: 0, flex: '0 0 auto',
                            borderLeft: '4px solid transparent', borderRight: '4px solid transparent',
                            borderTop: `5px solid ${C.boneFaint}`,
                            transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                            transition: 'transform 160ms var(--iv-ease)',
                          },
                        }),
                        h('span', {
                          key: 'n',
                          style: {
                            ...TYPE.sub, color: C.boneDim, minWidth: 0,
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          },
                        }, group.label),
                        h(Meta, {
                          key: 'c',
                          tone: 'faint',
                          style: { marginLeft: 'auto', flex: '0 0 auto' },
                        }, `${group.items.length} 场`),
                      ]),
                      collapsed ? null : group.items.map(row => sessionRow(row)),
                    ])
                  }),
            ]),
            // **管理面试记录：常驻在左栏底部。**
            //
            // 上一版把它做成表头里一枚小「清理」，用户根本没看见——
            // 「找不到」等于「没做」。所以这里给足位置：整行按钮 +
            // 说明它管什么（删除 / 重置 / 留副本的归档）。
            narrow
              ? h('button', {
                key: 'mgr-narrow',
                type: 'button',
                title: '管理面试记录：勾选删除、重置、查看归档副本',
                style: { ...S.btn(false, false), flex: '0 0 auto', padding: '6px 10px' },
                onClick: () => setManagerOpen(true),
              }, '记录…')
              : h('button', {
                key: 'mgr',
                type: 'button',
                'data-iv-manage': '1',
                title: '管理面试记录：勾选删除、重置这一轮、查看留副本的归档',
                style: {
                  flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 8,
                  width: '100%', padding: '9px 10px', borderRadius: RADIUS.sm,
                  background: 'transparent', border: `1px solid ${C.ruleSoft}`,
                  color: C.boneDim, cursor: 'pointer', fontFamily: F.ui,
                  fontSize: TYPE.sub.fontSize, textAlign: 'left',
                },
                onClick: () => setManagerOpen(true),
              }, [
                h('span', { key: 'g', 'aria-hidden': true, style: { fontFamily: F.mono, fontSize: TYPE.sub.fontSize } }, '⌦'),
                h('span', { key: 't', style: { flex: '1 1 auto', minWidth: 0 } }, '管理面试记录'),
                h(Meta, { key: 'c', tone: 'faint' }, `${rows.length} 场`),
              ]),
          ]),

          // 主区
          h('div', {
            key: 'k24',
            style: {
              ...S.main,
              ...(narrow ? { padding: 14 } : {}),
              ...(tab === 'live' ? { display: 'flex', flexDirection: 'column', overflowY: 'hidden' } : {}),
            },
          }, [
            keepLiveMounted
              ? h('div', {
                key: 'live-wrap',
                ref: liveWrapRef,
                onChange: event => {
                  if (event?.target?.tagName === 'TEXTAREA') {
                    const has = String(event.target.value ?? '').trim() !== ''
                    setLiveHasDraft(previous => (previous === has ? previous : has))
                  }
                },
                style: tab === 'live'
                  ? { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 }
                  : { display: 'none' },
              }, h(LiveView, {
                key: `live-${currentSessionId ?? 'current'}`,
                session: liveSession,
                config,
                onChanged: refreshAll,
                onRealtime: handleLiveRealtime,
                notify,
              }))
              : null,
            tab === 'settings'
              ? h(SettingsView, {
                key: 'settings',
                session,
                config,
                notify,
                onManageRecords: () => setManagerOpen(true),
                onChanged: refreshConfig,
                theme,
                themeFollow,
                hostScheme,
                onChangeTheme: setTheme,
                onChangeThemeFollow: setThemeFollow,
              })
              : session === undefined
                ? h('div', {
                  key: 'k25',
                  style: { padding: '48px 0', display: 'flex', justifyContent: 'center' },
                }, h(Meta, { key: 'empty', tone: 'faint' }, '没有进行中的面试'))
                : tab === 'prepare'
                  ? h(PrepareView, {
                    key: 'prepare',
                    session,
                    config,
                    onChanged: refreshAll,
                    onSelectSession: nextId => guardRun('切换场次', () => setSelected(nextId)),
                    notify,
                    onGoLive: () => guardRun('去面试', () => setTab('live')),
                  })
                  : tab === 'report'
                    ? h(ReportView, {
                      key: 'report',
                      session,
                      config,
                      onChanged: refreshAll,
                      onSelectSession: nextId => guardRun('切换场次', () => setSelected(nextId)),
                      notify,
                      onGoLive: () => guardRun('续接面试', () => setTab('live')),
                    })
                    : null,
            sessionPoll.error !== undefined && !sessionGone
              ? h('div', {key: 'k26',  style: { ...S.hint, color: C.amber, marginTop: 12 } }, `读不到会话状态：${sessionPoll.error}`)
              : null,
          ]),
        ]),
        guard === undefined ? null : h(GuardDialog, {
          key: 'guard',
          guard,
          onCancel: () => setGuard(undefined),
          onToggleRemember: checked => setGuard(previous => ({ ...previous, remember: checked })),
          onConfirm: async () => {
            if (guard.inInterview === true && guard.second !== true) {
              setGuard(previous => ({ ...previous, second: true }))
              return
            }
            if (guard.remember === true) {
              try { await apiPost('settings', { guardQuiet: true }) } catch { /* 存不下也继续 */ }
            }
            const action = guard.action
            setGuard(undefined)
            await gracefulExitLive()
            action()
          },
        }),
        // 记录清理与重置确认都**浮在面板之上**：它们改的是磁盘上的卷宗，
        // 不是这一页的临时状态——所以必须能在任何页签下打开。
        managerOpen
          ? h(SessionsDialog, {
            key: 'manager',
            onCancel: () => setManagerOpen(false),
            onApplied: refreshAll,
            notify,
          })
          : null,
        resetTarget === undefined
          ? null
          : h(ResetDialog, {
            key: 'reset',
            row: resetTarget,
            onCancel: () => setResetTarget(undefined),
            onConfirm: mode => { void resetSession(resetTarget, mode) },
          }),
      ])
    }

    /** The sidebar glyph. */
    function InterviewerIcon(props) {
      const size = props.size ?? 18
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
        style: { display: 'block', pointerEvents: 'none' },
      }, [
        h('rect', { key: 'a', x: 2, y: 3, width: 16, height: 14, rx: 2.5, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('circle', { key: 'b', cx: 7.5, cy: 12, r: 2.6, fill: 'currentColor', opacity: 0.85 }),
        h('circle', { key: 'c', cx: 12.5, cy: 12, r: 2.6, stroke: 'currentColor', strokeWidth: 1.5 }),
        // 这个红点是**宿主侧边栏**里的图标，不是面板的一部分——
        // 它不在面板根节点里，拿不到主题变量；而且 SVG 的 fill 是
        // 表现属性，不认 var()。所以这里只能是字面值，
        // 也因此**不随主题变化**（侧边栏归宿主管）。
        h('circle', { key: 'd', cx: 10, cy: 5.4, r: 1.3, fill: '#E0563F' }),
      ])
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale
        readHostUiLocale = () => locale?.getLocale?.()?.active
        if (typeof locale?.subscribe === 'function') subscribeHostUiLocale = locale.subscribe.bind(locale)
        try {
          ctx.effect(() => ctx.locale.register(LOCALE_NS, DICT), 'interviewer: dictionaries')
        } catch {
          // 没有 locale 服务也不该让面板起不来。
        }

        // The panel itself: a root-scoped keyed slot. Clicking the sidebar
        // entry selects this panel.
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, Interviewer))

        // The sidebar entry, level with the other plugin entries.
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 7,
          label: () => t('brand.title'),
        }, InterviewerIcon))
      },
    }
  },
})
