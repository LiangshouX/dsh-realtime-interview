![暗房里的模拟面试——镜头前的候选人、虚拟面试官、评估报告](https://raw.githubusercontent.com/LiangshouX/dsh-realtime-interview/main/docs/media/poster.jpg)



<h1 align="center">
  <img src="https://raw.githubusercontent.com/LiangshouX/dsh-realtime-interview/main/assets/brand/icon-180.png" 
       width="48" height="48" alt="logo" style="vertical-align: middle;"> 
  模拟面试间
</h1>

<p align="center"><strong>把一份简历和一份岗位 JD，变成一场有准备的模拟面试。</strong></p>

<p align="center">DeepSeek Harness 插件 · 中英双语 · 简历 / JD / 转录 / 录像全部留在本机</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-realtime-interview"><img src="https://img.shields.io/npm/v/dsh-realtime-interview.svg" alt="npm 版本"></a>
  <a href="https://www.npmjs.com/package/dsh-realtime-interview"><img src="https://img.shields.io/npm/dm/dsh-realtime-interview.svg" alt="npm 月下载量"></a>
  <a href="https://github.com/LiangshouX/dsh-realtime-interview/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/dsh-realtime-interview.svg" alt="MIT 许可证"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D20-5FA04E.svg" alt="Node.js ≥ 20"></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DeepSeek%20Harness-%3E%3D0.1.7-4D6BFE.svg" alt="DeepSeek Harness ≥ 0.1.7"></a>
  <a href="https://github.com/LiangshouX/dsh-realtime-interview"><img src="https://img.shields.io/github/stars/LiangshouX/dsh-realtime-interview?style=flat" alt="GitHub stars"></a>
  <a href="https://awesome-dsh-plugin.com"><img src="https://awesome-dsh-plugin.com/badge.svg" alt="Awesome DSH Plugin"></a>
</p>



插件不写面试题，也不写报告——题目与判断由模型产出，插件负责结构、状态与留痕。

面试在 DSH 侧栏的「模拟面试间」面板里进行，提问与对话在 DSH 对话区。每一场面试是一个**卷宗目录**，全部数据集中在一个工作区根下（Windows 上优先挑非系统盘，没有别的盘才用用户目录；可在设置页换位置）。

<p align="center">
  <img src="https://raw.githubusercontent.com/LiangshouX/dsh-realtime-interview/main/docs/media/flow.jpg" width="860" alt="四步流程：简历 + JD → ① 准备底稿（助手读 JD、拆岗位要求、映射你的经历，落一份分级考点清单）→ ② 逐轮面试（按清单提问，按你的回答追问，你说的每一句都进转录）→ ③ 实时摄像与语音（摄像头画面、麦克风转写、问题朗读、整场连续录制）→ ④ 事后报告（逐考点评估、亮点与风险点、清单调整回顾、改进建议）">
  <br>
  <sub>简历 + JD → ① 准备底稿 → ② 逐轮面试 → ③ 实时摄像与语音 → ④ 事后报告</sub>
</p>

---

## 安装

### 从插件市场安装（推荐）

本插件已收录至 DSH 插件市场。DSH Desktop 里点击「插件」→ 搜索 `dsh-realtime-interview` → 安装并启用即可。

### 从 npm 安装

npm 包名 `dsh-realtime-interview`（当前版本：**1.0.0**）。由 DSH 自己装进当前 profile：

```bash
dsh plugin --profile web add dsh-realtime-interview
```

或者直接跟助手说「装一下 dsh-realtime-interview」，它会调 `plugin_manager` 的 `install_bundle`。装完刷新页面，左侧栏出现「模拟面试间」。已发布版本：`npm view dsh-realtime-interview versions`。

### 从源码安装（开发者）

```bash
node scripts/build.mjs     # 构建 + 全部闸门
node scripts/pack.mjs      # → release/dsh-realtime-interview-<version>.tgz
```

再让 `plugin_manager` 的 `install_bundle` 指向那个 tgz。**不要指向源码目录**——理由见 [AGENTS.md §1](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/AGENTS.md)。

---

## 它能做什么

- **材料归档与规格定制。** 简历收 txt / md / docx / pdf（含双字节 CID 中文 PDF 与 GB18030 文本），也能粘贴；JD 收 txt / md 或链接直抓（失败如实说明并给粘贴兜底）。支持按场次设定**职级难度**（实习 / 初级 / 社招高级 / 资深专家）、**面试官风格**（引导陪练 / 标准 / 高压深挖）、**中英双语**与准备/面试双角色独立模型。
- **面试官底稿与一二三面递进。** 分级考点清单（core / deep / bonus），每条写明「为什么问它」，盘中增删改均留痕。面完可一键「开始第 N+1 面」，自动继承简历、JD 与岗位档案，并读取上一面报告风险点与未覆盖考点递进深挖。

![准备阶段：上传简历、助手一键拉取岗位 JD、根据简历与 JD 产出面试官底稿](https://raw.githubusercontent.com/LiangshouX/dsh-realtime-interview/main/docs/media/prepare.jpg)

- **逐轮面试与现场演算板。** 点「开始面试」助手自动开场，SSE 实时推送毫秒级出题；支持手动提交或静音自动提交（带 2 秒反悔窗口）。按 `Ctrl+\`` 滑出**现场演算板**（支持 8 种语言与 Tab 缩进），手写代码、SQL 或架构草稿自动同步进面试官追问上下文。
- **流式语音与自动合流录像。** AudioWorklet 16 kHz 抗混叠采样 + 自适应底噪双门限 VAD + 250 ms 预卷防吞字；支持百炼流式播报与准实时流式识别（异常自动无损回落分段），支持单场独立音色/语速覆盖。桌面录像按真实帧时间戳转码，停录后后台**自动合成为带提问章节书签的单文件有声 MP4**（失败保留原片）。
- **全场景虚拟面试官。** 摄像头开启时为右上角画中画，未开摄像头时自动切为主舞台中央形象；支持导入 `.yxavatar` 自定义形象包；服务端音频与浏览器系统音色均驱动自然口型。
- **暂停与续接。** 暂停时释放设备、计时停走；续接从上一问接着问，转录与底稿沿用，中断的时间不算面试时长。

![面试间：舞台上是虚拟面试官，下缘是提问字幕，右侧是速记与现场控制台](https://raw.githubusercontent.com/LiangshouX/dsh-realtime-interview/main/docs/media/interview-room.jpg)

- **事后报告、内嵌回放与脱敏导出。** 报告页内嵌 HTTP `Range` 音视频回放器，点击转录 `mm:ss` 或报告正文中的 `[#Q3 · 12:34]` 时刻标签直接跳到对应原片画面并同步高亮跟读，附带演算板终稿快照。支持一键导出**默认脱敏**（自动掩码姓名、手机、邮箱、证件号与目标公司）的单文件可打印 HTML 或 Markdown 复盘包。

![事后报告：逐考点评估的阅读版式](https://raw.githubusercontent.com/LiangshouX/dsh-realtime-interview/main/docs/media/report.jpg)

- **纵向对比与复用。** 简历库存一次、多场复用；岗位档案不仅继承考点基线，还能在准备页和报告页展开**同档案历场对比**（轮次时长、考点覆盖率、语流观察与未覆盖核心考点）。
- **音色试听与四链路诊断。** 设置页支持音色分组搜索、一键试听、自定义/克隆音色登记，并提供「摄像头 / 语音识别 / 语音播报 / 凭据与助手」四链路按需诊断面板。
- **收拾干净。** 归档（收起来）、删除、批量清理、重置这一轮（彻底删或留副本）、续接——五种动作语义分明，互不顶替。
- **隐私开关。** 录像与录音可在设置页关掉；关掉后不会自动开录。

---

## 隐私

- 简历、JD、转录、录像、报告全部写在你自己机器上的卷宗目录里。插件不上传。
- 对外只发两种请求：你自己给的 JD 链接，以及你在设置页配置的语音服务端点。
- 语音供应商（Qwen / MiMo / MiniMax / 任意 OpenAI 兼容 / 百度 / Edge）都是按需开启的：不配凭据就走浏览器自带能力。**注意**：Chromium 自带的语音识别会把音频送到浏览器厂商的服务，不是纯本地；介意就用键盘输入，或在设置页指定一家你信得过的供应商。面板永远显示**现在走的是哪条链路、为什么**。
- 密钥写进 DSH 的凭据存储，不进插件配置文件，界面永不回显。机器上已经配好的凭据会直接列出来供选择。
- 面试工作区会登记进 DSH 的项目列表，助手派活默认落在同一个目录，不会把请求发到别的项目去。

---

## 环境要求

- **Node ≥ 20**（`package.json` 的 `engines`）。
- **DeepSeek Harness ≥ 0.1.7**（`package.json` 的 `engines.dsh`）：需要支持 bundle 与客户端模块注入的版本。本插件在 **0.2.2-rc.3** 上开发与实测；声明的下界取 0.1.7，是因为插件对宿主的新能力一律**降级而不是报错**（没有 `ctx.credentials` 就把 key 退回环境变量，没有 `ctx.speechToText` 就走浏览器识别），用不着把门关死。若你的 DSH 更老而插件仍要装，宿主会给出 `allow-version` 的具体命令，或用插件管理器的版本豁免放行。升级插件后 Host 半边要重启 DSH 才生效，只改浏览器半边刷新页面就够。
- **摄像头（可选）**：DSH 桌面端的 Electron 权限处理只放行纯音频，浏览器拿不到摄像头。所以桌面端改走 Host 侧 ffmpeg 采集；机器上没有 ffmpeg 时，插件如实说「这台机器没有摄像头采集程序」，面试本身不受影响——麦克风、键盘、报告照常。
  - 装 ffmpeg：`winget install Gyan.FFmpeg`（或 `choco install ffmpeg` / `brew install ffmpeg`），或把 `ffmpeg.exe` 的绝对路径填进设置页。
  - DirectShow 采集失败的机器会自动回落到 Chromium 的 Media Foundation 通道；面板会显示现在走的是哪一条。
- **语音（可选）**：不配置也能面试——走浏览器自带能力，或直接用键盘输入。配置供应商后才是真模型。
- **WebGL2**：虚拟面试官需要它。没有时舞台上显示「形象不可用 · 面试照常进行」。

---

## 文档

| 文档 | 读者 | 内容 |
|---|---|---|
| [docs/PRD.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/PRD.md) | 人 | 产品定义：问题、用户、主流程、不做什么 |
| [docs/DETAIL.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/DETAIL.md) | 人 | 插件详情页：怎么用、要准备什么、已知限制、数据在哪；末尾附实现要点 |
| [docs/API.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/API.md) | 开发者 | Host ⇄ Client 的 HTTP 契约、Agent 工具契约 |
| [docs/DESIGN.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/DESIGN.md) | 界面开发者 | 视觉 token、字号档位、组件签名、各屏结构、验收闸门 |
| [docs/TURN-TAKING.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/TURN-TAKING.md) | 开发者 | 话轮状态机、派活、暂停与继续 |
| [docs/VOICE.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/VOICE.md) | 开发者 | 语音链路、预设表、凭据规则、失败语义 |
| [docs/VOICE-ASR.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/VOICE-ASR.md) | 接入者 | ASR 模型 ID、端点、协议、坑 |
| [docs/VOICE-TTS.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/VOICE-TTS.md) | 接入者 | TTS 模型 ID、音色表、端点、协议、坑 |
| [docs/BRAND.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/BRAND.md) | 维护者 | 品牌素材：图标、徽标、宣传海报的提示词 |
| [docs/MARKET.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/MARKET.md) | 维护者 | 发到 DSH 插件市场：给 awesome-dsh-plugin 提一个 PR |
| [docs/RELEASE.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/RELEASE.md) | 维护者 | 发版流程：手动发布的每一步、验证与回滚 |
| [AGENTS.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/AGENTS.md) | 开发者 / Agent | 开发纪律 |
| [ROADMAP.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/ROADMAP.md) | 人 | 未来计划与待优化项 |
| [CHANGELOG.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/CHANGELOG.md) | 人 | 版本记录 |

分工作法：**VOICE.md 管插件侧**（预设、凭据、回落、失败语义），**VOICE-ASR.md / VOICE-TTS.md 管厂商侧**（全部可用模型、音色、协议细节、官方文档链接）。接入不用再去翻官方文档。

---

## 给 Agent

插件向 DSH 注册 35 个工具与 2 个技能。

| 阶段 | 工具 |
|---|---|
| 建场次、归档材料 | `interview_prepare` `interview_save_resume` `interview_save_jd` `interview_apply_resume` `interview_list_resumes` `interview_delete_resume` `interview_save_profile` `interview_apply_profile` `interview_sync_profile` `interview_list_profiles` `interview_delete_profile` `interview_compare_profile` |
| 底稿 | `interview_save_checklist` `interview_mutate_checklist` |
| 面试中 | `interview_record_turn` `interview_get_context` `interview_scratchpad` `interview_pause` `interview_resume` `interview_continue_session` `interview_request_agent` `interview_agent_session` |
| 收尾与导出 | `interview_finish` `interview_export_session` |
| 整理场次 | `interview_list_sessions` `interview_archive_session` `interview_reset_session` `interview_delete_session` `interview_purge_empty_sessions` |
| 语音与设备 | `interview_voice_status` `interview_asr_status` `interview_voice_prepare` `interview_camera_diagnose` |
| 卷宗库 | `interview_workspace_root` `interview_set_workspace_root` |

两个技能：

- **`interview-prep`** — 面试前：读简历与目标岗位 JD，拆解 JD 要求，映射到候选人的真实经历，产出一份分级的考点清单并落盘。
- **`interview-conduct`** — 面试中：按流程提问（自我介绍 → 项目介绍 → 清单深挖 → 收尾），边问边调整考点清单，最后写事后分析报告。

这两个技能**只在面试工作区里露头**：别的会话（写代码、别的项目）不会看到它们，技能目录不会因此多出与当前任务无关的两条。

工具与技能逐项签名见 [docs/API.md §3–§4](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/docs/API.md)。每个工具都是 `src/host/service.js` 的一个方法，与界面按钮走同一条路。

---

## 开发

```bash
node scripts/build.mjs               # 构建 + 语法 / SSR / 性能 / 布局闸门
node --test tests/*.test.js          # 单测
node dev/shoot.mjs                   # 截图到 dev/shots/
node dev/check-camera-release.mjs    # 摄像头释放回归闸门
node scripts/check-plan-anchors.mjs  # 复核方案里引用的代码位置
```

源码在 `src/`，`client.js` 是生成物，跑起来的是 `release/` 里的 tarball。纪律见 [AGENTS.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/AGENTS.md)。

虚拟面试官形象按目录装：`assets/avatar/<id>/` 凑齐 `avatar.json` / `rig.json` / `built/layers.json` / `built/base.png` 就是一份形象，设置页下拉里多一项。每份形象自带 `NOTICE.txt`（原画出处、授权与复现步骤）。运行时是 mesh-avatar（MIT），随包分发，零下载、零联网。

---

## 许可

MIT，© LiangshouX。包内第三方资源各自保留原始许可，见 `assets/` 下的 `NOTICE.txt`。

## 贡献

仓库在 [github.com/LiangshouX/dsh-realtime-interview](https://github.com/LiangshouX/dsh-realtime-interview)。提 PR 前请读 [AGENTS.md](https://github.com/LiangshouX/dsh-realtime-interview/blob/main/AGENTS.md) 的开发纪律，并跑通 `node scripts/build.mjs` 与 `node --test tests/*.test.js`。

## 问题

[github.com/LiangshouX/dsh-realtime-interview/issues](https://github.com/LiangshouX/dsh-realtime-interview/issues)。
