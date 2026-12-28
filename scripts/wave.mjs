#!/usr/bin/env node
/**
 * Multi-Agent Wave & Worktree Orchestrator.
 *
 * Usage:
 *   node scripts/wave.mjs list [wave1|wave2|wave3|wave4]
 *   node scripts/wave.mjs init <wave1|wave2|wave3|wave4>
 *   node scripts/wave.mjs status
 *   node scripts/wave.mjs verify <wave1|wave2|wave3|wave4>
 *   node scripts/wave.mjs clean <wave1|wave2|wave3|wave4>
 *
 * Enforces physical Git Worktree isolation under `.agents/worktrees/<wp-id>`
 * and verifies Exclusive File Ownership (`owns`) + zero `client.js` commits
 * before any worker branch is merged at a Wave Gate.
 */
import { existsSync, lstatSync, unlinkSync } from 'node:fs'
import { mkdir, rm, symlink } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WORKTREES_DIR = join(ROOT, '.agents', 'worktrees')

/**
 * Canonical Work Package ownership table across Waves 1–4.
 * Patterns support exact repo-relative POSIX paths or prefix globs ending in `/**` or `/*.test.js`.
 */
export const WAVES = {
  wave1: [
    {
      id: 'wp-11',
      agent: 'Codex',
      title: '文档解析 (PDF CID/DOCX/GB18030) + JD SSRF + 语流算法纠偏',
      taskDoc: 'dev/tasks/WP-11.md',
      owns: [
        'src/host/extract.js',
        'src/host/jd.js',
        'src/host/html.js',
        'src/host/fluency.js',
        'tests/extract.test.js',
        'tests/html.test.js',
        'tests/fluency.test.js',
        'tests/jd.test.js',
      ],
    },
    {
      id: 'wp-12',
      agent: 'Codex',
      title: 'Host 语音安全脱敏、auto 运行时回落与 6 套 TTS/ASR 协议修复',
      taskDoc: 'dev/tasks/WP-12.md',
      owns: [
        'src/host/voice/**',
        'tests/voice.test.js',
        'tests/asr.test.js',
        'tests/asr-presets.test.js',
      ],
    },
    {
      id: 'wp-13',
      agent: 'Codex',
      title: 'Host 摄像头崩溃/误删原片修复、桥接 Token 鉴权与卸载释放',
      taskDoc: 'dev/tasks/WP-13.md',
      owns: [
        'src/host/camera.js',
        'src/host/camera-browser.js',
        'index.js',
        'tests/camera.test.js',
      ],
    },
    {
      id: 'wp-14',
      agent: 'DSH',
      title: 'Service 会话写锁、迁移/报告/档案修复与工具按工作区收敛',
      taskDoc: 'dev/tasks/WP-14.md',
      owns: [
        'src/host/service.js',
        'src/host/api.js',
        'src/host/tools.js',
        'src/host/skills.js',
        'tests/service.test.js',
        'tests/lifecycle.test.js',
        'tests/library.test.js',
        'tests/tools.test.js',
        'tests/skills.test.js',
        'tests/api.test.js',
        'tests/turn-taking.test.js',
        'tests/agent.test.js',
        'tests/settings.test.js',
      ],
    },
    {
      id: 'wp-15',
      agent: 'Antigravity',
      title: '前端媒体 60fps 根治、AudioContext 释放、回声/叠音与话轮竞态修复',
      taskDoc: 'dev/tasks/WP-15.md',
      owns: [
        'src/client/40-api.js',
        'src/client/50-hooks.js',
        'src/client/60-voice.js',
        'src/client/83-live.js',
      ],
    },
    {
      id: 'wp-16',
      agent: 'Antigravity',
      title: '设置页初始态/草稿测试、Markdown 代码块、离开守卫与 Avatar 降级修复',
      taskDoc: 'dev/tasks/WP-16.md',
      owns: [
        'src/client/61-avatar.js',
        'src/client/70-primitives.js',
        'src/client/80-dialogs.js',
        'src/client/81-settings.js',
        'src/client/82-prepare.js',
        'src/client/84-report.js',
        'src/client/90-panel.js',
        'scripts/render-probe.mjs',
      ],
    },
  ],
  wave2: [
    {
      id: 'wp-21',
      agent: 'Antigravity',
      title: 'Host SSE 实时事件总线与增量转录游标',
      owns: ['src/host/sse.js', 'tests/sse.test.js'],
    },
    {
      id: 'wp-22',
      agent: 'Antigravity',
      title: 'AudioWorklet + 自适应底噪校准 VAD + 250ms 预卷缓冲',
      owns: ['src/client/55-audio-worklet.js', 'src/client/60-voice.js'],
    },
    {
      id: 'wp-23',
      agent: 'Codex',
      title: '流式 TTS + 实时流式 ASR + 端点预探测与语音可观测性',
      owns: ['src/host/voice/stream-tts.js', 'src/host/voice/stream-asr.js', 'src/host/voice/probe.js', 'tests/voice-stream.test.js'],
    },
    {
      id: 'wp-24',
      agent: 'Codex',
      title: '桌面端 PTS 帧时间轴转码、双音轨合流 MP4 与问题章节书签',
      owns: ['src/host/muxer.js', 'src/host/camera.js', 'tests/muxer.test.js'],
    },
    {
      id: 'wp-25',
      agent: 'Codex',
      title: 'HTTP Range 媒体流服务、.yxavatar 导入服务与演算板存储',
      owns: ['src/host/media-stream.js', 'src/host/avatar.js', 'src/host/scratchpad.js', 'tests/media-stream.test.js', 'tests/avatar.test.js', 'tests/scratchpad.test.js'],
    },
    {
      id: 'wp-26',
      agent: 'DSH',
      title: '面试难度/风格档位、按角色模型预设路由与多轮/双语 Skill 升级',
      owns: ['src/skills/interview-prep/SKILL.md', 'src/skills/interview-conduct/SKILL.md', 'src/host/agent-routing.js', 'tests/agent-routing.test.js'],
    },
  ],
  wave3: [
    {
      id: 'wp-31',
      agent: 'Antigravity',
      title: 'LiveView SSE 接入、无摄像头主舞台虚拟面试官、单场音色条与演算板挂载',
      taskDoc: 'dev/tasks/WP-31.md',
      owns: ['src/client/83-live.js', 'src/client/61-avatar.js'],
    },
    {
      id: 'wp-32',
      agent: 'Codex',
      title: '技术面试现场演算板 UI (Live Scratchpad)',
      taskDoc: 'dev/tasks/WP-32.md',
      owns: ['src/client/86-scratchpad.js'],
    },
    {
      id: 'wp-33',
      agent: 'Antigravity',
      title: '准备页难度/风格/语种/模型选择器与一二三面递进面试链 UI',
      taskDoc: 'dev/tasks/WP-33.md',
      owns: ['src/client/82-prepare.js'],
    },
    {
      id: 'wp-34',
      agent: 'Antigravity',
      title: '报告页内嵌 Range 音视频回放与转录/报告时间轴跳转',
      taskDoc: 'dev/tasks/WP-34.md',
      owns: ['src/client/84-report.js'],
    },
    {
      id: 'wp-35',
      agent: 'Antigravity',
      title: '设置页音色搜索/试听/自定义音色、形象包导入、录制/识别开关与四链路诊断',
      taskDoc: 'dev/tasks/WP-35.md',
      owns: ['src/client/81-settings.js', 'src/client/85-diagnostics.js'],
    },
    {
      id: 'wp-36',
      agent: 'Codex',
      title: '准实时识别 HTTP 中继（Host）',
      taskDoc: 'dev/tasks/WP-36.md',
      owns: ['src/host/voice/realtime-relay.js', 'tests/realtime-relay.test.js'],
    },
    {
      id: 'wp-37',
      agent: 'Antigravity',
      title: '客户端准实时识别通路、单场音色透传与浏览器音色合成口型',
      taskDoc: 'dev/tasks/WP-37.md',
      owns: ['src/client/60-voice.js'],
    },
  ],
  wave4: [
    {
      id: 'wp-41',
      agent: 'Codex',
      title: '岗位档案历场纵向对比与单文件脱敏 HTML/MD 复盘包导出',
      taskDoc: 'dev/tasks/WP-41.md',
      owns: ['src/host/exporter.js', 'src/client/87-compare-export.js', 'tests/exporter.test.js'],
    },
    {
      id: 'wp-42',
      agent: 'Codex',
      title: '全界面 zh/en 国际化词典绑定与无障碍收口',
      taskDoc: 'dev/tasks/WP-42.md',
      owns: ['src/client/20-locale.js', 'locale/zh.json', 'locale/en.json'],
    },
    {
      id: 'wp-43',
      agent: 'Codex',
      title: '高并发锁压测、500+ 轮超长面试与多轮递进端到端回归矩阵',
      taskDoc: 'dev/tasks/WP-43.md',
      owns: ['tests/e2e-concurrency.test.js', 'tests/multi-round.test.js', 'scripts/perf.mjs'],
    },
  ],
}

const FORBIDDEN_GENERATED = new Set(['client.js', 'scripts/check-plan-anchors.mjs'])

function git(args, cwd = ROOT) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
  return {
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim(),
  }
}

/** Match a repo-relative POSIX path against an ownership pattern. */
export function matchesPattern(filePath, pattern) {
  const normalized = filePath.replace(/\\/g, '/')
  if (pattern.endsWith('/**')) {
    const prefix = pattern.slice(0, -3)
    return normalized === prefix || normalized.startsWith(`${prefix}/`)
  }
  return normalized === pattern
}

/** Assert zero overlap across all WPs within each wave. */
function assertDisjointWaves() {
  for (const [waveName, packages] of Object.entries(WAVES)) {
    for (let i = 0; i < packages.length; i += 1) {
      for (let j = i + 1; j < packages.length; j += 1) {
        const a = packages[i]
        const b = packages[j]
        for (const pa of a.owns) {
          for (const pb of b.owns) {
            if (matchesPattern(pa.replace('/**', '/x'), pb) || matchesPattern(pb.replace('/**', '/x'), pa)) {
              throw new Error(`${waveName} 写集合冲突：${a.id} (${pa}) 与 ${b.id} (${pb}) 重叠`)
            }
          }
        }
      }
    }
  }
}

async function initWave(waveName) {
  const packages = WAVES[waveName]
  if (packages === undefined) throw new Error(`未知波次：${waveName}（可选：${Object.keys(WAVES).join(', ')}）`)
  const baseBranch = git(['branch', '--show-current']).stdout || 'HEAD'
  await mkdir(WORKTREES_DIR, { recursive: true })

  for (const pkg of packages) {
    const wtPath = join(WORKTREES_DIR, pkg.id)
    const branch = `feat/${pkg.id}`
    if (existsSync(wtPath)) {
      console.log(`· 已存在工作树：${pkg.id} (${wtPath}) [${pkg.agent}]`)
      continue
    }
    const branchExists = git(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).ok
    const args = branchExists
      ? ['worktree', 'add', wtPath, branch]
      : ['worktree', 'add', '-b', branch, wtPath, baseBranch]
    const res = git(args)
    if (!res.ok) throw new Error(`创建工作树 ${pkg.id} 失败：${res.stderr}`)
    const rootModules = join(ROOT, 'node_modules')
    const wtModules = join(wtPath, 'node_modules')
    if (existsSync(rootModules) && !existsSync(wtModules)) {
      try {
        await symlink(rootModules, wtModules, 'junction')
      } catch {
        // 无法建联接也不阻塞纯 Node 单测。
      }
    }
    console.log(`✓ 已就绪：${pkg.id.padEnd(6)} | 建议 Agent: ${pkg.agent.padEnd(11)} | 分支: ${branch.padEnd(12)} | 目录: ${wtPath}`)
  }
}

function showList(waveFilter) {
  const entries = waveFilter ? [[waveFilter, WAVES[waveFilter]]] : Object.entries(WAVES)
  for (const [waveName, packages] of entries) {
    if (!packages) throw new Error(`未知波次：${waveFilter}`)
    console.log(`\n=== ${waveName.toUpperCase()} (${packages.length} 并行工作包) ===`)
    for (const pkg of packages) {
      console.log(`  ${pkg.id} [${pkg.agent}] — ${pkg.title}`)
      console.log(`    独占写范围: ${pkg.owns.join(', ')}`)
    }
  }
}

function showStatus() {
  const res = git(['worktree', 'list'])
  console.log(res.stdout)
}

function verifyWave(waveName) {
  const packages = WAVES[waveName]
  if (packages === undefined) throw new Error(`未知波次：${waveName}`)
  const baseBranch = git(['branch', '--show-current']).stdout || 'HEAD'
  let failed = false

  for (const pkg of packages) {
    const branch = `feat/${pkg.id}`
    if (!git(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).ok) {
      console.log(`· ${pkg.id}: 分支 ${branch} 尚未创建`)
      continue
    }
    const diff = git(['diff', '--name-only', `${baseBranch}...${branch}`])
    const changed = diff.stdout === '' ? [] : diff.stdout.split(/\r?\n/).filter(Boolean)
    const violations = []
    for (const file of changed) {
      if (FORBIDDEN_GENERATED.has(file)) {
        violations.push(`${file}（严禁在 Worker 分支提交生成物/锚点表）`)
        continue
      }
      if (!pkg.owns.some(pattern => matchesPattern(file, pattern))) {
        violations.push(`${file}（超出 ${pkg.id} 独占写范围）`)
      }
    }
    if (violations.length > 0) {
      failed = true
      console.error(`✗ ${pkg.id} (${branch}) 越界修改：`)
      for (const v of violations) console.error(`    - ${v}`)
    } else {
      console.log(`✓ ${pkg.id} (${branch})：改动 ${changed.length} 个文件，100% 符合独占写边界`)
    }
  }
  if (failed) process.exit(1)
}

async function cleanWave(waveName) {
  const packages = WAVES[waveName]
  if (packages === undefined) throw new Error(`未知波次：${waveName}`)
  for (const pkg of packages) {
    const wtPath = join(WORKTREES_DIR, pkg.id)
    if (!existsSync(wtPath)) continue
    const wtModules = join(wtPath, 'node_modules')
    try {
      if (lstatSync(wtModules).isSymbolicLink()) unlinkSync(wtModules)
    } catch { /* 无联接 */ }
    const res = git(['worktree', 'remove', '--force', wtPath])
    if (!res.ok) await rm(wtPath, { recursive: true, force: true })
    console.log(`✓ 已移除工作树：${wtPath}`)
  }
  git(['worktree', 'prune'])
}

assertDisjointWaves()

const invokedDirectly = process.argv[1] !== undefined
  && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (invokedDirectly) {
  const [command = 'list', target] = process.argv.slice(2)
  if (command === 'list') showList(target)
  else if (command === 'init') await initWave(target ?? 'wave1')
  else if (command === 'status') showStatus()
  else if (command === 'verify') verifyWave(target ?? 'wave1')
  else if (command === 'clean') await cleanWave(target ?? 'wave1')
  else {
    console.error(`未知命令：${command}（支持 list | init | status | verify | clean）`)
    process.exit(1)
  }
}
