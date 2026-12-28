# `dsh-realtime-interview` 多 Agent 接力统筹开发规划书（Codex 接手版）

> **当前接力断点**：**Wave 0 → Wave 3 + Gate 3 已全部完成并验收打标（`gate3-ui`）**。
> **剩余任务范围**：由 **Codex** 接力统筹并完成 **Wave 4（`wp-41` ~ `wp-43`）** 与 **Wave 5 / Gate 5（`v1.0.0` 终验打包）**。

---

## 一、仓库当前状态快照（接手基线）

- **项目目录**：`D:\Code\Node\HASEE-DSH-INTERVIEWER-ROOT\dsh-realtime-interview`
- **分支策略**：
  - `main`（`96eeb9d`）：保持原始 `v0.9.0` 基线未动（发布终验确认前不要直接强推/破坏 `main`）。
  - `dev/v1.0`：**当前活跃集成主分支**，所有波次均在此分支扇出 worktree 并合流。
- **已达成的里程碑与全量指标（截至 `gate3-ui`）**：
  - **单元测试与集成测试**：`415 / 415` 全部通过（0 失败，0 跳过）。
  - **前端渲染与性能红线**：`空闲轮询引发的重渲染 = 0 次`、`React 警告 = 0 条`、`8 个宽度 × 4 个页签` 响应式布局闸门 100% 无溢出无遮挡。
  - **浏览器端到端探针**：`dev/check-flows.mjs`、`dev/check-runtime.mjs`、`dev/check-camera-release.mjs` 全部通过，`scripts/check-plan-anchors.mjs` `46 / 46` 全部命中。

### 已完成波次速览（请勿重复返工）

| 波次 / 闸门 | Git 标签 / 节点 | 已落地核心成果 |
|---|---|---|
| **Wave 0 + Gate 0** | `558da48` | 拆分巨型 `80-views.js` → `80-dialogs.js` / `82-prepare.js` / `83-live.js` / `84-report.js`；`fsx.js` 补 `createKeyedLock` 异步互斥锁与随机后缀原子写；`paths.js` 统一 `SETTING_SPECS`/`BUNDLE_DEFAULTS`；建立 `docs/CONTRACTS-V1.md` 与 `scripts/wave.mjs` 编排器。 |
| **Wave 1 + Gate 1** | `gate1-v0.9.1` (`9c81fd2`) | 6 个工作包修复全部存量缺陷：PDF 双字节 CID/DOCX/GB18030 解析、JD SSRF 防护、语流纠偏；6 套 TTS/ASR 协议修复、密钥全路径脱敏、`auto` 故障回落与 `ws-client.js`；摄像头崩溃/误删原片修复与桥接 Token 鉴权；`service.js` 会话写锁与工具按工作区 `cwd` 收敛；前端 `readLevel()` 根治 60fps 全树重渲染、双音重叠与回声自激；离开守卫与 Avatar 降级修复。 |
| **Wave 2 + Gate 2 & 2.1** | `gate2-engines` (`03aab48`) + `5fa1389` | 6 大底层引擎全部建成并挂载进 `service.js`/`api.js`/`tools.js`：`sse.js` 会话实时事件总线与 `?afterSeq` 增量游标；`55-audio-worklet.js` 抗混叠 16kHz 采样 + 自适应底噪校准 VAD + 250ms 预卷缓冲；`voice/{stream-tts,stream-asr,probe}.js` 流式语音与非计费探测；`muxer.js` PTS 帧时间轴转码 + **录制停止后自动双轨合流带问题章节的 `muxed-*.mp4`**（`autoMuxRecording` 默认开启，失败保留原片）；`media-stream.js` HTTP `Range` 媒体流、`.yxavatar` 自定义形象导入、`scratchpad.js` 演算板存储；`agent-routing.js` 与双语多轮 `SKILL.md` 升级。 |
| **Wave 3 + Gate 3** | `gate3-ui` (`5307ea9`) | 7 个工作包完成全界面质变与准实时识别闭环：`83-live.js` 接入 `EventSource` SSE（连上后 `90-panel.js` 自动将轮询从 `1.5s` 降至 `12s` 心跳兜底）、无摄像头主舞台大尺寸 `AvatarStage`、单场音色/语速覆盖条；`86-scratchpad.js` 现场演算板抽屉（`Ctrl+\``、800ms 防抖保存）；`82-prepare.js` 职级/风格/语种选择器、角色模型下拉与「开始第 N+1 面」递进链；`84-report.js` 内嵌 Range 回放器、转录/报告时间戳双向跳转、演算板快照与手动合成入口；`81-settings.js` + `85-diagnostics.js` 可搜索分组音色与试听、自定义音色、形象包导入删除、四链路按需诊断屏；`realtime-relay.js` + `60-voice.js` 端到端准实时 PCM16 流式识别与无损分段回落、浏览器 TTS 合成口型包络。 |

---

## 二、不可逾越的架构与工程红线（必读）

在执行 Wave 4 与 Gate 5 时，协调器与所有子任务必须严格遵守以下铁律：

1. **零运行时 npm 依赖（`AGENTS.md §5`）**：`package.json` 只能有 `devDependencies`；所有 Host 代码只能使用 `node:` 内置模块。
2. **`client.js` 是构建生成物，严禁手改、严禁在 Worker 分支提交**：
   - `client.js` 由 `src/client/*.js` 按 `src/client/manifest.json` 顺序拼入**同一个工厂函数作用域**（通过 `node scripts/build-client.mjs` 或 `node scripts/build.mjs` 生成）。
   - 任何 Worker 分支在本地运行 `build.mjs` 验证后，**提交前必须执行**：
     `git checkout -- client.js scripts/check-plan-anchors.mjs`（若临时改了 `src/client/manifest.json` 做自检，也一并 `checkout` 还原）。
   - 只有在主分支执行 **Gate 5** 合流时，才统一修改 `manifest.json`、生成提交 `client.js` 并运行 `node scripts/check-plan-anchors.mjs --update`。
3. **插件职责硬边界（`AGENTS.md §5–§7`）**：
   - 插件**绝不自己写面试题、不生成主观评语或综合打分**（如「综合得分 85」「表现优秀」一律禁止硬编码计算，内容判断归 LLM + Skill，插件只做客观事实记录、对比与透传）。
   - **单一真源在磁盘**：不把业务状态长期缓存在内存里，跨进程/面板/工具始终以工作区文件为准。
   - **一个操作，两个调用者**：HTTP API 与 Agent Tool 共享同一个 `InterviewService` 方法。
   - **失败必须给出路**：任何失败返回诚实的 `reason` 与可执行的下一步 `hint`，绝不静默吞错或无限 loading。
4. **视觉与性能红线（`docs/DESIGN.md` & `AGENTS.md §10.0.1 / §11`）**：
   - 全面板只允许使用 `TYPE` / `F` 定义的 **6 档字号**（`24 / 17 / 13.5 / 12.5 / 10.5 / 9.5`），颜色只取 `C` / `TONES`，遵循暗房观片台表面层级（`.iv-s1` / `.iv-s2` / `.iv-s3` / `.iv-well`）。
   - 文案简短直白，**不写自我解释的说明小字**。
   - 所有数组渲染节点必须有稳定的 `key`（`render-probe.mjs` 以 **React 警告 = 0** 和 **空闲轮询重渲染 = 0** 作为硬闸门）。
   - 任何测试涉及 `InterviewService` 配置读取时，务必在测试中将 `process.env.DSH_PROFILE_DIR` 指向临时目录并在 `finally` 还原，防止读取本机 `~/.dsh` 真实设置造成环境耦合。
5. **Windows 环境注意事项**：
   - 在 Windows PowerShell 5.1 下不要使用 `&&` / `||`；运行 Node 单测通配符时务必加引号：`node --test "tests/*.test.js"`（不要直接传目录 `node --test tests/`）。

---

## 三、Wave 4 并行编排与执行流程（`wp-41` ~ `wp-43`）

仓库内置了多 Agent 工作树与独占写范围校验工具 `scripts/wave.mjs`，Wave 4 的 3 个工作包**写范围 100% 物理互斥**，既可由 Codex 拉起 3 个并行子代理同时推进，也可按序在独立 worktree 中逐个推进：

| 工作包 | 任务卡路径 | 独占可写范围（ONLY Write Scope） | 核心交付物 |
|---|---|---|---|
| **`wp-41`** | `dev/tasks/WP-41.md` | `src/host/exporter.js`<br/>`src/client/87-compare-export.js`<br/>`tests/exporter.test.js` | 同岗位档案历场纵向客观对比（`compareProfileSessions` + `ProfileComparePanel`）+ 单文件暗房可打印 HTML/MD 复盘包导出与一键正则脱敏（`exportSessionDossier` + `redactDossierText` + `SessionExportBar`） |
| **`wp-42`** | `dev/tasks/WP-42.md` | `src/client/20-locale.js`<br/>`locale/zh.json`<br/>`locale/en.json` | 补齐中英双语词典、`t(key, params, lang)` 与 `speechLocaleFor(interviewLanguage)` 语种映射（**保持默认回退 `'zh'`**，确保全部既有中文 Playwright 探针零回归） |
| **`wp-43`** | `dev/tasks/WP-43.md` | `tests/e2e-concurrency.test.js`<br/>`tests/multi-round.test.js`<br/>`scripts/perf.mjs` | 单场 12 路混合并发写锁压测、520 轮超长面试 `?afterSeq` 增量与 `getAgentContext` 不截断测试、一面→二面→三面递进继承闭环测试、`perf.mjs` 增量切片基准 |

### 标准调度命令序列

```powershell
# Step 1: 在 dev/v1.0 上一键初始化 Wave 4 的 3 个独立 git worktree（自动建立 node_modules 目录联接）
node scripts/wave.mjs list wave4
node scripts/wave.mjs init wave4

# Step 2: 在 .agents/worktrees/wp-41、wp-42、wp-43 中分别按对应任务卡开发并各自提交到 feat/wp-41..43
#         （提醒：提交前务必 git checkout -- client.js scripts/check-plan-anchors.mjs src/client/manifest.json）

# Step 3: 回到主工作树校验所有分支 100% 遵守独占写边界且未混入生成物
node scripts/wave.mjs verify wave4
```

---

## 四、Wave 5 / Gate 5：合流接线、`v1.0.0` 终验与离线 `.tgz` 打包

当 `node scripts/wave.mjs verify wave4` 全绿后，严格按照 **`dev/tasks/GATE-5.md`** 执行最终收口：

1. `--no-ff` 合并 `feat/wp-41`、`feat/wp-42`、`feat/wp-43` 到 `dev/v1.0`，并执行 `node scripts/wave.mjs clean wave4` 清理临时工作树。
2. 完成 Gate 5 薄门面接线（详见 `dev/tasks/GATE-5.md` §二）：
   - `src/host/service.js`：`compareProfile(profileId)` 与 `exportSession(sessionId, options)`；
   - `src/host/api.js`：`GET /interviewer/api/profiles/<id>/compare` 与 `POST /interviewer/api/sessions/<id>/export`；
   - `src/client/manifest.json`：挂载 `"87-compare-export.js"`；
   - `src/client/82-prepare.js` & `src/client/84-report.js` & `src/client/90-panel.js`：挂载 `ProfileComparePanel` 与 `SessionExportBar`；
   - `src/client/60-voice.js` / `83-live.js`：英文场次（`language === 'en'`）下浏览器 Web Speech / 系统 TTS 自动使用 `speechLocaleFor('en')` (`en-US`)；
   - `dev/fixtures.js`：补齐 `/profiles/<id>/compare` 与 `/sessions/<id>/export` 预览假数据；
   - `package.json` 版本号升至 `"1.0.0"`，更新 `CHANGELOG.md`，并补充 Gate 5 HTTP 集成测试（如 `tests/gate5-integration.test.js`）。
3. 串行跑通 `dev/tasks/GATE-5.md` §三 的 **6 道终验闸门**：
   - `node scripts/build.mjs`
   - `node --test "tests/*.test.js"`
   - `node scripts/check-plan-anchors.mjs --update` + `node scripts/check-plan-anchors.mjs`
   - `node dev/check-flows.mjs` + `node dev/check-runtime.mjs` + `node dev/check-camera-release.mjs`
   - `node dev/shoot.mjs`
   - `node scripts/pack.mjs` → 产出 `release/dsh-realtime-interview-1.0.0.tgz`（严守 `AGENTS.md §1`：只产出 `.tgz` 安装包，绝不将源码目录软链进 DSH profile）。

---

## 五、给 Codex 的一键启动指令（可直接复制粘贴投递）

```text
请接手 D:\Code\Node\HASEE-DSH-INTERVIEWER-ROOT\dsh-realtime-interview（当前位于分支 dev/v1.0，已完成 Wave 0 ~ Wave 3 及 Gate 3 验收）。
请先依次阅读：
1. AGENTS.md 与 docs/DESIGN.md
2. docs/CONTRACTS-V1.md
3. dev/CODEX-HANDOFF-PLAN.md
4. dev/tasks/WP-41.md、dev/tasks/WP-42.md、dev/tasks/WP-43.md 与 dev/tasks/GATE-5.md

然后统筹推进剩余的 Wave 4（wp-41 ~ wp-43，使用 node scripts/wave.mjs init/verify/clean wave4 保持工作树与文件边界隔离）以及 Gate 5 合流接线、全套终验与 v1.0.0 tarball 打包（node scripts/pack.mjs）。
```
