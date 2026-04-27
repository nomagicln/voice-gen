# voice-gen TUI 重构设计

> Date: 2026-04-27
> Status: Draft (awaiting user review)

## 目标

把现有的 commander 子命令式 CLI 重写为基于 `@opentui/react` 的 REPL 风格 TUI（类似 `psql` / `redis-cli`），同时保留一条 headless 通道供脚本和 CI 使用。语言从 JS 迁到 TypeScript。仓库的业务边界不变：录音、复刻、合成。

## 非目标

- 不引入流式合成（mmx 的 `--stream`），现有异步 t2a 流程不变。
- 不做"页面式"布局（Tab、侧栏、模态都不要）。
- 不把任何状态保存到仓库目录。

## 命令面（Command Surface）

斜杠命令，参数命名向 mmx 看齐。

### 核心动作

| 命令 | 主要参数 | 说明 |
|---|---|---|
| `/record <out>` | `-d, --duration <sec>` | 录音到 `samples/<out>` |
| `/clone <sample>` | `--voice <id>`, `[--preview <txt>]` | 上传样本并复刻 |
| `/voices` | — | 列已有音色 |
| `/synth <text>` | `--voice <id>`, `-o <out>`, `--speed`, `--pitch`, `--vol`, `--emotion`, `--format`, `--rate`, `--bitrate`, `--channels`, `--model`, `--language-boost` | 单段合成 |
| `/synth -f <textfile>` | 同上 | 从文件读 text，对齐 mmx `--text-file` |
| `/batch` | `--input-dir`, `--output-dir`, `--voice`, `--concurrency`, `--overwrite`, `--continue-on-error` | 批量合成 `input/*.json` → `output/*.<fmt>` |
| `/batch resume <id>` | — | 从中断状态续跑 |
| `/tasks` | `[--status processing\|success\|failed]` | 列任务 |
| `/resume <task_id>` | — | 恢复轮询某未完成任务 |

### 会话默认值

| 命令 | 说明 |
|---|---|
| `/use voice <id>` | 设默认 voice |
| `/use model <name>` | 设默认 model |
| `/use speed <n>` / `/use format` / `/use emotion` / `/use language` | 其它默认值 |
| `/show` | 打印当前默认值 |
| `/unset <key>` | 清除某项默认 |

### 实用工具

| 命令 | 说明 |
|---|---|
| `/help [cmd]` | 帮助 |
| `/clear` | 清屏（不清历史） |
| `/history` | 列命令历史 |
| `/auth` / `/auth set --api-key sk-xxx` | 认证管理 |
| `/config show` | 打印当前配置文件路径与生效值 |
| `/quit` 或 `Ctrl-D` | 退出 |

### Headless 入口

调用方式：`voice-gen <subcommand> <args>`。

- 带子命令调用 → 一律 headless，**永远不**进 TUI；必填参数缺失则 headless 报错并退出非零。
- 不带任何参数 → 进 TUI。
- 子命令对应一一映射 REPL 命令（去掉斜杠）：`record / clone / voices / synth / batch / tasks / resume / use / show / auth / help`。
- headless 输出走 stdout（成功）/ stderr（错误）；退出码：0 成功、1 失败、130 用户中断。

## 屏幕布局

整体单列，分三块：

```
┌─ voice-gen · myvoice · speech-2.8-hd · 32k/128k mp3 ─────── ⬤ api ok ─┐  Header
│  [Resume banner — 仅在有未完成任务/批量时出现]                        │
│                                                                       │
│  > /voices                                                            │
│  ┌──────────────────────────────────────┐                             │
│  │ id           created     preview     │   Scrollback
│  │ myvoice001   2026-04-25  ▶ 8s        │
│  │ work_voice   2026-04-26  ▶ 6s        │
│  └──────────────────────────────────────┘
│
│  > /synth "今天天气真好" -o output/hello.mp3
│  ┌─ task 95157322514444 ─ ⠋ processing 3.2s ───────────────┐
│  │  voice  myvoice001     model  speech-2.8-hd            │
│  │  text   今天天气真好                                    │
│  │  poll   #2 · est ~2s remaining                          │
│  └─────────────────────────────────────────────────────────┘
│
│  > _                                                                  │  Prompt
└─ ↑↓ history · Tab complete · Ctrl-C cancel · /help ───────────────────┘  Hint
```

- **Header**：1 行 breadcrumb（voice / model / format）+ 右侧 API 健康灯。窄终端依次降级为 `voice · model` → `voice`。
- **Resume banner**：仅在开屏检测到未完成任务/批量时显示一条，黄色（task）或红色（batch）。
- **Scrollback**：每条命令一个 block（命令回显 + 输出卡片），block 间一行空隙。整体可 PgUp/PgDn 翻。
- **Prompt**：固定底部，`<input>` 组件；行末 `\` 续行。
- **Hint**：1 行，上下文相关；任务进行时变 `Ctrl-C cancel current task`。

## 视觉规则

- 配色：青 = 命令 / 灰 = 元数据 / 绿 = 成功 / 黄 = 进行中 / 红 = 失败 / 品红 = id 高亮。其余靠 dim/bright。
- 边框：卡片 `rounded`、表格 `single`、banner `double`。
- 图标（基础 Unicode，不依赖 Nerd Font）：spinner `⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`、状态 `✓ ✗ ⏵ ⚠ ⏸ ●`。
- 卡片内 2 列 `key  value` 对齐；长 text 截断 `…`；id 类用 monospace + 品红。
- 进度条 `█████░░░░░ 5/12 41%`，宽度随终端 resize。
- 任务结束后 block 定格成最终态（spinner → `✓`/`✗`，颜色变绿/红），不再重绘。

## 持久化

所有状态搬到用户配置目录，仓库内只剩用户素材。

### 路径

按 XDG，`$XDG_CONFIG_HOME` 优先；否则 `~/.config/voice-gen/`。

```
~/.config/voice-gen/
  config.json           # MINIMAX_API_KEY / MINIMAX_BASE_URL
  session.json          # 默认值（current_voice / current_model / ...）
  tasks.jsonl           # 任务事件流（append-only）
  batch/<batch-id>.json # 批量中途状态；正常完成后删除
  history               # REPL 命令历史
```

### 仓库目录

仓库内只保留用户素材，全部不入 git：

```
samples/   # 录音原始 wav
input/     # 批量合成 JSON 配置
output/    # 合成出的音频
```

`.voice-gen/` 目录从代码里彻底拿掉。`.env` 不再读取。

### 迁移

首次启动时若仓库内存在 `.env` 或 `.voice-gen/`：

1. 检测 `.env` → 读出 `MINIMAX_API_KEY` / `MINIMAX_BASE_URL`，写入 `~/.config/voice-gen/config.json`，不删除原 `.env`，但启动时打印一条迁移提示，建议手动删除。
2. 检测 `.voice-gen/tasks.jsonl` → 追加合并到 `~/.config/voice-gen/tasks.jsonl`，原文件保留并打印迁移提示。
3. 不自动迁移 `.voice-gen/` 内的其他文件。

### 写盘策略

所有 JSON 文件 atomic-write（tmp + rename），避免崩溃损坏。

### 任务状态机

`creating → processing → polling → success | failed | abandoned`

- `Ctrl-C` 单任务：写 `abandoned` 事件，服务端任务仍活；后续 `/resume <task_id>` 可继续。
- `Ctrl-C` 批量：当前 in-flight item 标 `abandoned`，未启动的标 `pending`，立刻 atomic-write `batch/<id>.json`；下次 `/batch resume <id>` 跳过 `success` 的、重试 `failed/abandoned/pending` 的。
- 进 REPL 时扫 `tasks.jsonl` 中状态仍为 `processing` / `polling` 且 `created_at` 在 9 小时（MiniMax 异步任务窗口）内的任务，再扫 `batch/` 目录所有非空文件 → 显 Resume banner。

## 组件 / 模块拆分

```
src/
  index.tsx                       # 入口：带子命令 → bin/headless.ts；无参数 → mount <App/>
  app/
    App.tsx                       # 顶层：Provider + 三块布局
    providers/
      ConfigProvider.tsx          # 读 config.json，提供 API client
      SessionProvider.tsx         # 读 session.json，暴露默认值
      TaskProvider.tsx            # 任务总线：起任务、轮询、广播状态、写 tasks.jsonl
    layout/
      Header.tsx
      ResumeBanner.tsx
      Scrollback.tsx
      Prompt.tsx                  # input + history 上下翻 + Tab 补全 + 行末 \ 续行
      Hint.tsx
    blocks/                       # 一条命令的输出 = 一个 block
      CommandEcho.tsx
      VoicesTable.tsx
      TasksTable.tsx
      SynthCard.tsx               # processing/success/failed 三态
      BatchCard.tsx               # 标题进度条 + 行级文件状态表
      RecordCard.tsx              # 时长进度条
      TextBlock.tsx               # /help, /show, /clear 等
      ErrorBlock.tsx
  repl/
    parser.ts                     # 输入字符串 → {cmd, args, opts}
    commands/                     # 每个 / 命令一个文件
      synth.ts batch.ts record.ts clone.ts voices.ts tasks.ts
      use.ts show.ts help.ts auth.ts resume.ts
    history.ts
    completion.ts                 # 命令名 / voice id / 文件路径
  store/                          # ~/.config/voice-gen/* 读写
    paths.ts config.ts session.ts tasks.ts batch.ts
  api/                            # MiniMax 客户端（从现有 src/minimax.js 移植到 ts）
    client.ts t2a.ts voice.ts files.ts
  audio/
    record.ts                     # 沿用现有 ffmpeg 录音
  bin/
    headless.ts                   # CLI 直跑模式
```

## 交互细节

- **Ctrl-C**：进行中任务时 → 取消当前任务（不退出 REPL）；空 prompt → 退出。
- **Ctrl-D / `/quit`**：退出。
- **Tab**：补全命令名 → voice id（SessionProvider 缓存）→ 文件路径。
- **多行命令**：行末 `\` 续行；闭合后提交。
- **`/help` / `/show` / `/clear`** → `TextBlock`，无卡片。
- **窗口 resize**：进度条、表格列宽、Header breadcrumb 自适应。

## 错误与边界

- API 错误（4xx / 5xx）→ `ErrorBlock`，红边框，列出 status / message / 命令；写入 `tasks.jsonl` 一行 `failed` 事件。
- 网络中断 → 同上，附"将在 5s 后自动重试"提示并自动重试一次；二次失败转 `abandoned`。
- 配置缺失 `MINIMAX_API_KEY` → 进 REPL 时 Header 红灯 + Resume banner 区域显 `/auth set --api-key …` 提示，所有需 API 的命令直接拒绝。
- 终端不支持彩色（`NO_COLOR` 或非 TTY）→ 整体降级为无色 ASCII，但布局保留。
- 终端高度 < 10 行 → 启动时拒绝并打印提示。

## 测试策略

- **单测**：`store/`、`repl/parser.ts`、`api/` 走 Vitest。
- **快照**：每个 block 组件用 opentui 的 test-render 快照（成功态、进行中态、失败态各一）。
- **集成**：headless 子命令端到端跑一次（mock MiniMax client）；REPL 模式用脚本注入按键序列验证 Prompt → block 流。
- **手动**：录音、批量恢复、resize、Ctrl-C 三种语义、迁移 `.env` 路径手动跑一遍。

## 兼容/迁移

- `package.json` `bin.voice-gen` 指向新入口；`type: "module"` 保留；新增 `tsx` / `vitest` / `@opentui/react` 依赖。
- README 改写以"REPL + headless"两个用法范式为主线，CLI 子命令表保留。
- `using-voice-gen` skill 同步重写：命令样例改成 `/synth …`，目录约定改写为 `~/.config/voice-gen/*` + 仓内 `samples/ input/ output/`。
- 旧 `node src/cli.js` 命令在过渡期保留一个 shim：执行时打印 deprecation + 转发到 headless 入口。下一版本删除。

## 范围与里程碑

按可交付分三段：

1. **基线 TUI + headless**：TS 工程、`api/`/`store/` 模块、App 骨架（Header + Scrollback + Prompt）、`/voices` `/use` `/show` `/help` `/quit`、headless 子命令调度。能进 REPL、读配置、列音色、设默认值。
2. **核心动作 + 长任务**：`/synth`、`/record`、`/clone`、`/tasks`、`/resume`，`SynthCard` `RecordCard` `TasksTable` `ErrorBlock`；TaskProvider + tasks.jsonl 持久化 + Resume banner（仅 task 部分）。
3. **批量 + 收尾**：`/batch`、`/batch resume`、`BatchCard`、`batch/<id>.json` 持久化 + Resume banner（batch 部分）；测试补齐；README + skill 同步更新；旧 `src/cli.js` 转 deprecation shim。
