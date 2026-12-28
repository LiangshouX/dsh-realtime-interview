# CONTRACTS-V1.md — 多 Agent 并行开发共享契约（v0.9.1 → v1.0.0）

> 本文档是 `Wave 1 → Wave 4` 多 Agent（Antigravity / Codex / DSH）并行开发的**冻结接口契约**。
> 任何工作包（`WP-*`）在独立 Worktree 开发时，涉及跨模块数据结构、锁语义、路由命名与前端模块分区时，**一律以本文档为准，不得私自发明第二套字段名**。

---

## 1. 客户端模块分区契约（`src/client/manifest.json`）

`80-views.js` 已在 `Wave 0` 拆解完毕，当前与后续波次的客户端文件分区固定如下：

| 文件名 | 职责边界 | 所属波次/模块 |
|---|---|---|
| `00-header.js` / `10-prelude.js` | 构建头注释与唯一 `require('react')` 解构 | 底座（冻结） |
| `20-locale.js` | 中英双语词典与 `t(key, vars)` 绑定辅助函数 | `WP-42` |
| `30-theme.js` | 暗房观片台设计 Token、四级阴影与六档字号（`F` / `S` / `C` / `RADIUS`） | 底座（只读复用） |
| `40-api.js` | `apiGet` / `apiPost`（带 `AbortSignal` 支持）与 WAV/重采样工具 | `WP-15` |
| `50-hooks.js` | `usePoll`、`useMedia`（非响应式 `readLevel`）、`useHostCamera`、`useChunkRecorder`、`mediaRegistry` | `WP-15` |
| `55-audio-worklet.js` | *（Wave 2 新增）* 内联 Blob `AudioWorklet` + 抗混叠 16kHz 下采样 + 自适应双门限 VAD + 250ms Pre-roll | `WP-22` |
| `60-voice.js` | `useSpeech`（保序播报队列/流式播放/合成口型包络）与 `useSegmentAsr`（保序转写队列） | `WP-15` → `WP-22` |
| `61-avatar.js` | `AvatarPiP` 与无摄像头「主舞台面试官」容器、`prefers-reduced-motion` 与 `webglcontextlost` 降级 | `WP-16` → `WP-31` |
| `70-primitives.js` | 原子 UI 组件（`Panel`、`Quiet`、`Meta`、`Pill`、`Hint`、`Markdown`、`GuardDialog`、`AgentTaskRow`） | `WP-16` |
| `80-dialogs.js` | 通用业务弹窗（`PaperPreview`、`MaterialDialog`、`NameResumeDialog`、`ConfirmDialog`、`ResetDialog`、`SessionsDialog`、`FlowSpine`） | `WP-16` |
| `81-settings.js` | 设置页（工作区根、语音预设/音色搜索试听/克隆、`.yxavatar` 导入、设备与隐私） | `WP-16` → `WP-35` |
| `82-prepare.js` | 准备页（元信息、简历/JD、难度/风格/语种/模型选择、底稿、岗位档案与一二三面递进入口） | `WP-16` → `WP-33` |
| `83-live.js` | 面试间主视图（舞台、话轮状态机、`enterRuntime`/`leaveRuntime`、SSE 订阅、右侧控制台与全量转录） | `WP-15` → `WP-31` |
| `84-report.js` | 报告页（内嵌 HTTP `Range` 音视频播放器、转录/报告时间轴跳转回放、评估正文） | `WP-16` → `WP-34` |
| `85-diagnostics.js` | *（Wave 3 新增）* 四链路集中诊断抽屉/面板（摄像头 / ASR / TTS / 凭据与助手会话） | `WP-35` |
| `86-scratchpad.js` | *（Wave 3 新增）* 技术面试「现场演算板」（代码 / SQL / 架构草稿，快捷键 `Ctrl+\``） | `WP-32` |
| `87-compare-export.js` | *（Wave 4 新增）* 岗位档案历场纵向对比视图与一键脱敏 HTML/MD 导出触发器 | `WP-41` |
| `90-panel.js` | 顶层面板壳、左侧场次栏、页签保活切换、提醒条浮层、离开守卫 `isHostChromeClick` | `WP-16` |

> **铁律**：所有 Worker 分支只改上述自己独占的 `src/client/*.js`，**提交前执行 `git checkout -- client.js`**，由 Gate 协调器统一拼装 `client.js`。

---

## 2. Host 并发锁与原子写契约（`src/host/fsx.js`）

`Wave 0` 已在 `src/host/fsx.js` 提供：
- `writeTextAtomic(path, text)` / `writeJsonAtomic(path, value)`：内部使用 `${path}.${process.pid}.${seq}.${nonce}.tmp` + `renameWithRetry` + 异常自动清理 `.tmp`。
- `createKeyedLock()`：返回 `withLock(key, async () => { ... })`。

**`InterviewService` 接入规范（`WP-14` 执行）**：
- 在 `InterviewService` 构造函数创建 `this.sessionLock = createKeyedLock()` 与 `this.profileLock = createKeyedLock()`。
- 所有修改 `workspaces/<sessionId>/**` 元数据或清单的方法（`updateSession`、`touch`、`startSession`、`pauseSession`、`resumeSession`、`continueSession`、`finishSession`、`resetSession`、`deleteSession`、`saveChecklist`、`mutateChecklist`、`appendTurn`、`saveReport`、`recordAgentTask`、`clearAgentTask`、`dismissAgentTask`、`setAgentSessionId`、`noteAgentLog`、`clearAgentSession`）必须在 `this.sessionLock(sessionId, ...)` 内串行执行读-改-写（注意避免锁重入死锁：内部辅助函数拆出无锁 `_readModifySessionUnlocked` 供持锁外层组合调用！）。

---

## 3. `session.json` 扩展字段契约（向后兼容 v0.9.0）

老场次缺省字段一律按默认值惰性解释，不强制全盘迁移：

```json
{
  "id": "iv-20261228120000-a1b2",
  "title": "阿里云 · 高级后端工程师",
  "titleAuto": false,
  "company": "阿里云",
  "position": "高级后端工程师",
  "role": "candidate",
  "status": "draft | ready | running | paused | done",
  "level": "intern | junior | senior | staff",
  "style": "coaching | standard | stress",
  "language": "zh | en",
  "roundIndex": 1,
  "parentSessionId": "",
  "profileId": "",
  "recordingStartedAt": 0,
  "voicePrefs": {
    "ttsProvider": "",
    "ttsModel": "",
    "ttsVoice": "",
    "ttsRate": 1.0
  },
  "agentModels": {
    "prepare": "",
    "live": ""
  }
}
```

- 默认值：`level = 'senior'`（与 v0.9.0 既有资深社招口径保持向后兼容）、`style = 'standard'`、`language = 'zh'`、`roundIndex = 1`、`parentSessionId = ''`。
- **转录行（`transcript.jsonl`）扩展字段**：
  - 每行新增单调递增序号 `seq`（`1, 2, 3...`，老数据读取时按行号补齐）与相对本场首次录制起点的毫秒偏移 `offsetMs`（未开启录制时为 `undefined`）。

---

## 4. Wave 2/3 新增 HTTP 路由与独立模块导出契约

所有新路由统一挂在 `/interviewer` 前缀下，遵守 `isTrustedRequest` 同源与环回围栏：

1. **SSE 实时事件总线（`src/host/sse.js`，`WP-21`）**
   - 导出：`createSessionEventBus()` → `{ subscribe(sessionId, req, res, lastEventId), publish(sessionId, eventType, payload), closeAll() }`
   - 路由：`GET /interviewer/api/sessions/<id>/events`（`Content-Type: text/event-stream`）
   - 事件类型：`session.updated` | `turn.appended` | `checklist.updated` | `task.updated` | `scratchpad.updated` | `ping`
   - 增量转录：`GET /interviewer/api/sessions/<id>?afterSeq=<N>`（返回 `seq > N` 的新增行与 `transcriptTotal`）。

2. **HTTP `Range` 媒体回放流（`src/host/media-stream.js`，`WP-25`）**
   - 导出：`serveSessionMedia(req, res, sessionDir, filename)`
   - 路由：`GET /interviewer/media/<sessionId>/<filename>`
   - 契约：仅允许读取 `<sessionDir>/recordings/` 下的媒体文件（`.mp4` / `.webm` / `.mp3` / `.wav` / `.mjpeg`），支持 `Accept-Ranges: bytes` 与 `Range: bytes=start-end` → `206 Partial Content`。

3. **自定义形象包管理（`src/host/avatar.js`，`WP-25`）**
   - 导出扩展：`createAvatarService({ getWorkspaceRoot })` 支持合并包内 `assets/avatar/*`（`source: 'bundled'`，只读）与 `<workspaceRoot>/avatars/*`（`source: 'custom'`，可导入/删除）。
   - 路由：`POST /interviewer/api/avatars/import`（`{ filename, dataBase64 }`，校验四件套与 ≤15MB 解压上限）与 `POST /interviewer/api/avatars/<id>/delete`。

4. **现场演算板（`src/host/scratchpad.js`，`WP-25` + `WP-32`）**
   - 存储：`<sessionDir>/scratchpad.md`
   - 导出：`getScratchpad(sessionDir)` / `saveScratchpad(sessionDir, { text, language })`
   - 路由：`GET /interviewer/api/sessions/<id>/scratchpad` 与 `POST /interviewer/api/sessions/<id>/scratchpad`。

5. **桌面端 PTS 转码与双轨合流器（`src/host/muxer.js`，`WP-24`）**
   - 导出：`transcodeConcatMjpeg({ ffmpegPath, mjpegPath, concatListPath, outputPath })`、`muxInterviewMedia({ ffmpegPath, videoPath, audioPath, chapters, outputPath })`。
   - 失败铁律：任何转码/合流步骤失败时，**必须保留原始 `.mjpeg` / `.webm` 文件**，绝不删除唯一证据源。

7. **准实时识别 HTTP 中继（`src/host/voice/realtime-relay.js`，`WP-36`；客户端 `WP-37`；Gate 3 接线）**
   - 导出：`createRealtimeAsrRelay({ openSession, idleMs = 15000, maxStreams = 4, maxChunkBytes = 65536 })` →
     `{ open(options), push(streamId, pcm), finish(streamId), abort(streamId), size(), closeAll() }`
     - `openSession(options)` 由 Gate 注入（= `service.openRealtimeAsr(options)`，即 `createRealtimeAsrSession` 的返回对象）。
     - `open` → `{ ok: true, streamId, provider, model }` | `{ ok: false, reason, hint }`；`streamId` 为 128 位随机十六进制。
     - `push` / `finish` → `{ ok, results: Array<{ text, final, beginMs?, endMs? }>, reason?, hint? }`：**结果随请求捎回**（无需第二条长连接）。
   - 路由（全部 JSON，挂在 `readResource`/`runAction` 内）：
     - `POST /interviewer/api/asr/realtime/open`  body `{ sessionId?, language? }`
     - `POST /interviewer/api/asr/realtime/<streamId>/audio`  body `{ pcmBase64 }`（16 kHz 单声道 PCM16 LE，单块 ≤ 64 KB，建议 ~200 ms 一块）
     - `POST /interviewer/api/asr/realtime/<streamId>/finish` / `.../abort`
   - 闸门：仅当有效配置 `asrRealtime !== false` 且识别服务为百炼（DashScope 协议）或 `auto` 时 `open` 才会成功；否则 `ok:false` + 原因，客户端无缝回落分段识别。

8. **录制时间轴与自动合成（Gate 2.1 已落地）**
   - `session.json.recordingSegments[<文件名去扩展名>] = { kind, source: 'camera'|'browser', startedAt, endedAt? }`。
   - `getState().recordings[]` 每项追加：`url`（`/interviewer/media/<id>/<name>`）、`muxed`（是否 `muxed-*.mp4`）、`startedAt?`、`endedAt?`、`source?`。合成文件的时间轴 = 它所合成的那段画面。
   - 播放进度换算：`seekSeconds = (turn.ts - recording.startedAt) / 1000`；无 `startedAt` 时回落 `turn.offsetMs / 1000`。
   - `autoMuxRecording`（默认 `true`）：摄像头停录或录音收尾后后台自动合成 `muxed-<画面文件名>.mp4`；SSE `recording.updated` 的 `action` 取值：`started` / `finished` / `camera-started` / `camera-stopped` / `saved` / `muxed` / `mux-failed`（带 `reason` + `hint`）。手动重试：`POST /interviewer/api/sessions/<id>/mux`。

6. **纵向对比与脱敏导出器（`src/host/exporter.js`，`WP-41`）**
   - 导出：`compareProfileSessions(profile, sessionsData)`、`exportSessionDossier(sessionBundle, { format: 'html' | 'md', redact: boolean })`。
   - 路由：`GET /interviewer/api/profiles/<id>/compare`、`POST /interviewer/api/sessions/<id>/export`。

---

## 5. Wave 3 客户端跨文件契约（单作用域 bundle）

所有 `src/client/*.js` 被拼进**同一个**工厂函数作用域，函数声明会提升。跨文件引用**尚未合入的**组件时一律用 `typeof X === 'function'` 守卫（`typeof` 未声明标识符不会抛错），Gate 合入后自动生效。

| 提供方 | 符号 | 签名 / 语义 | 消费方 |
|---|---|---|---|
| `86-scratchpad.js`（WP-32） | `ScratchpadDrawer` | `h(ScratchpadDrawer, { sessionId, active })`：自带浮动入口按钮、开合状态、`Ctrl+\`` 快捷键、读写 `sessions/<id>/scratchpad`；**定位为 `position: absolute`，相对最近的定位祖先** | `83-live.js`（WP-31）在 `position: relative` 的面试间根容器内挂载 |
| `85-diagnostics.js`（WP-35） | `DiagnosticsPanel` | `h(DiagnosticsPanel, { sessionId?, config? })` | `81-settings.js`（同一 WP） |
| `60-voice.js`（WP-37） | `useSpeech(status, config)` | 签名不变；**读取 `config.sessionId`** 并随 `tts/speak`、`tts/stream` 请求体发送（单场音色覆盖生效）；浏览器音色朗读时 `readLevel()` 返回合成口型包络 | `83-live.js` 传 `{ ...config, sessionId }` |
| `60-voice.js`（WP-37） | `useSegmentAsr(onText, options)` | 签名与返回字段不变；可新增 `realtime: { active, provider }`；`interim` 在准实时模式下返回当前部分识别文本 | `83-live.js` 可选读取 `segmentAsr.realtime?.active` |
| `83-live.js`（WP-31） | `LiveView` props | 新增可选回调 `props.onRealtime?.(connected: boolean)`：SSE 连上/断开时通知面板，Gate 3 在 `90-panel.js` 据此放慢轮询 | `90-panel.js`（Gate 3） |

---

## 6. Wave 4 & Gate 5 跨文件契约（纵向对比、脱敏导出与双语收口）

| 提供方 | 符号 | 签名 / 语义 | 消费方 |
|---|---|---|---|
| `src/host/exporter.js`（WP-41） | `compareProfileSessions(profile, sessionsData)` | 纯函数汇总同一岗位档案下多场面试的轮次进展、考点覆盖率、长停顿/语速趋势与未覆盖/薄弱考点清单 | `service.js` → `GET /interviewer/api/profiles/<id>/compare`（Gate 5） |
| `src/host/exporter.js`（WP-41） | `exportSessionDossier(sessionBundle, options)` | `options: { format: 'html' \| 'md', redact?: boolean }` → `{ filename, mimeType, content, redactedCount }`；单文件离线可打印暗房排版 HTML（严格转义防 XSS）或 Markdown，内置手机号/邮箱/证件号/姓名/目标公司一键脱敏 | `service.js` → `POST /interviewer/api/sessions/<id>/export`（Gate 5） |
| `src/client/87-compare-export.js`（WP-41） | `ProfileComparePanel` | `h(ProfileComparePanel, { profileId, currentSessionId, onSelectSession })`：按需请求 `GET profiles/<id>/compare`，零轮询展示同档案历场对比表与跳转 | `82-prepare.js` & `84-report.js`（Gate 5 以 `typeof ProfileComparePanel === 'function'` 挂载） |
| `src/client/87-compare-export.js`（WP-41） | `SessionExportBar` | `h(SessionExportBar, { sessionId, sessionTitle, notify })`：提供「脱敏」勾选 + 「导出 HTML」/「导出 Markdown」按钮，触发浏览器 Blob 下载 | `84-report.js`（Gate 5 以 `typeof SessionExportBar === 'function'` 挂载） |
| `src/client/20-locale.js`（WP-42） | `t(key, params?, langOverride?)` / `speechLocaleFor(lang)` | 优先读宿主/显式语种词典，**默认回退 `'zh'`**（保证既有中文自动化探针 100% 兼容）；`speechLocaleFor('en') === 'en-US'`、`speechLocaleFor('zh') === 'zh-CN'` | 全面板及英文面试语音识别/播报（Gate 5 可选透传） |
