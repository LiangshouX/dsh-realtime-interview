# 任务卡 GATE-5：Wave 4 合流接线、`v1.0.0` 终验与发布包打包

- **执行分支**：主工作树 `dev/v1.0`（在 `wp-41`、`wp-42`、`wp-43` 全部完成并通过 `node scripts/wave.mjs verify wave4` 之后执行）
- **必读规范**：`AGENTS.md`（特别是 §1 安装纪律、§5–§7 边界、§10–§11 视觉与性能红线）、`docs/CONTRACTS-V1.md`（§4.6、§6）

## 一、合并 Wave 4 与清理工作树

```powershell
node scripts/wave.mjs verify wave4
git merge --no-ff feat/wp-41 -m "merge(feat/wp-41): longitudinal profile compare and redacted dossier exporter"
git merge --no-ff feat/wp-42 -m "merge(feat/wp-42): bilingual zh/en locale dictionaries and speech locale helpers"
git merge --no-ff feat/wp-43 -m "merge(feat/wp-43): concurrency stress, 500-turn sync, and multi-round regression suite"
node scripts/wave.mjs clean wave4
```

## 二、Gate 5 门面接线清单

1. **Host 服务层（`src/host/service.js`）**：
   - 导入 `compareProfileSessions`、`exportSessionDossier`（来自 `./exporter.js`）。
   - 新增 `async compareProfile(profileId)`：
     - 读取 `await this.getProfile(profileId)`；
     - 遍历关联场次（或当前工作区所有 `meta.profileId === profile.id` 的场次，容忍已被删除的历史场次 ID 而不报错），加载每场的 `getState(id, { transcriptLimit: Infinity })`（或轻量读取 `session.json` + `checklist.json` + `transcript.jsonl` + `report.md` 存在性），调用 `compareProfileSessions(profile, sessionsData)` 返回对比快照。
   - 新增 `async exportSession(sessionId, options = {})`：
     - 校验 `sessionId`，读取 `_loadStateBundle(sessionId, { transcriptLimit: Infinity })`（一次拿到 `state`、`documents`、`scratchpad`），调用 `exportSessionDossier({ session: state.session, documents, checklist: state.checklist, scratchpad, transcript: state.transcript, fluency: state.fluency, stats: state.stats, report: state.report }, { format: options.format, redact: options.redact !== false, candidateName: options.candidateName })` 并返回结果。

2. **HTTP 路由层（`src/host/api.js`）**：
   - `readResource` 中 `if (head === 'profiles')`：
     - `if (rest[0] !== undefined && rest[1] === 'compare') return await service.compareProfile(rest[0])`
   - `runAction` 中 `case 'sessions':` 的 `switch (action)`：
     - `case 'export': return await service.exportSession(sessionId, body)`

3. **Agent 工具层（`src/host/tools.js`，满足「一个操作，两个调用者」`AGENTS.md §6`）**：
   - 可选/推荐在 `interview_get_profile` / 新增 `interview_export_session`（或在对应工具描述）中暴露相同 `service.compareProfile` / `service.exportSession` 能力，并补充对应单测断言（注意检查 `tests/tools.test.js` 中对工具列表数量的断言，若 `tools.test.js` 断言了精确工具名集合，请同步更新该测试断言！）。

4. **客户端拼装与视图挂载**：
   - `src/client/manifest.json`：在 `"86-scratchpad.js"` 之后加入 `"87-compare-export.js"`。
   - `src/client/82-prepare.js`：当 `session?.session?.profileId` 非空时，在岗位档案区域下方以 `typeof ProfileComparePanel === 'function' ? h(ProfileComparePanel, { key: 'profile-compare', profileId: session.session.profileId, currentSessionId: session.session.id, onSelectSession: props.onSelectSession }) : null` 挂载历场对比入口。
   - `src/client/84-report.js`：
     - 在报告操作栏附近挂载 `typeof SessionExportBar === 'function' ? h(SessionExportBar, { key: 'export-bar', sessionId: session.session.id, sessionTitle: session.session.title, notify: props.notify }) : null`；
     - 当 `session?.session?.profileId` 非空时，挂载 `typeof ProfileComparePanel === 'function' ? h(ProfileComparePanel, { key: 'report-profile-compare', profileId: session.session.profileId, currentSessionId: session.session.id, onSelectSession: props.onSelectSession }) : null`（并在 `90-panel.js` 给 `ReportView` 同样传入 `onSelectSession: nextId => guardRun('切换场次', () => setSelected(nextId))`）。
   - `src/client/60-voice.js` / `83-live.js`（轻量双语收口）：英文面试场次（`session?.session?.language === 'en'`）下，让 Web Speech `useAsr` 与浏览器原生 `speechSynthesis` 朗读可通过 `typeof speechLocaleFor === 'function' ? speechLocaleFor(language) : 'zh-CN'` 自动匹配 `'en-US'`，避免英文面试用 `zh-CN` 语音引擎识别/朗读。
   - `dev/fixtures.js`：补充 `GET /profiles/<id>/compare` 与 `POST /sessions/<id>/export` 的预览桩数据。

5. **版本与变更日志升级（`v1.0.0`）**：
   - `package.json`：`"version": "1.0.0"`。
   - `CHANGELOG.md`（若存在则更新，不存在则新建）：清晰记录 `v0.9.1`（全链路缺陷集中止血）与 `v1.0.0`（SSE 实时通道、AudioWorklet 自适应底噪 VAD + 250ms 预卷、百炼流式 TTS & 准实时流式 ASR、PTS 精准帧率转码与自动双轨章节合流 MP4、HTTP Range 内嵌回放与时间轴跳读、现场演算板、职级/风格/语种/按角色模型路由与一二三面递进链、自定义音色与 `.yxavatar` 形象导入、四链路诊断面板、岗位档案纵向对比与单文件脱敏导出）。

## 三、`v1.0.0` 终验全套流水线（必须 100% 绿灯）

```powershell
# 1. 构建 + 语法全扫 + SSR 冒烟 + 性能基准 + 0 空闲重渲染 / 0 React 警告 + 8×4 布局闸门
node scripts/build.mjs

# 2. 全量单元测试、并发压测与端到端集成测试
node --test "tests/*.test.js"

# 3. 更新并校验源码计划锚点表（46/46 命中）
node scripts/check-plan-anchors.mjs --update
node scripts/check-plan-anchors.mjs

# 4. Playwright 浏览器交互探针、录制运行时探针与摄像头物理释放回归
node dev/check-flows.mjs
node dev/check-runtime.mjs
node dev/check-camera-release.mjs

# 5. 生成全套亮/暗/窄屏视觉巡检截图
node dev/shoot.mjs

# 6. 产出标准离线发布包（严禁把源码目录软链安装进 DSH！）
node scripts/pack.mjs
```

确认产出 `release/dsh-realtime-interview-1.0.0.tgz`，提交并打标签 `v1.0.0`（是否合并回 `main` 按用户最终指令执行）。
