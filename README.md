# voice-gen

录制麦克风样本 → 在 MiniMax 复刻音色 → 用该音色合成音频。

## 用法

两种模式：REPL（默认）和 headless（带子命令）。

### REPL

```bash
voice-gen
```

进入 TUI 后：

- 第一次先 `/auth set --api-key sk-...`
- `/voices` 列音色，`/use voice <id>` 设默认
- `/synth "你好" -o output/hello.mp3`
- 批量：`/batch --input-dir input --voice <id>`
- `/help` 看全部命令

### Headless（脚本 / CI）

```bash
voice-gen synth "你好" --voice myvoice -o output/hello.mp3
voice-gen batch --voice myvoice
voice-gen tasks --status processing
```

## 数据位置

- 配置 / 任务记录 / 批量状态：`~/.config/voice-gen/`
- 仓库内：`samples/`（录音）、`input/`（批量配置 *.json）、`output/`（成品）

## 准备

```bash
brew install ffmpeg bun
bun install
bun run package      # 产出 dist/voice-gen 单二进制（约 70 MB）
./dist/voice-gen auth set --api-key sk-...
```

也可以不打 binary，直接用 `bun src/index.tsx` 跑（dev 模式）或 `bun run build && bun dist/index.js`（bundled JS，需要 bun 环境）。

## 注意

- 复刻音色 7 天未调用会被自动删除。
- 异步合成下载链接 9 小时内有效。
- 样本要求：mp3 / m4a / wav，10 秒 – 5 分钟，≤ 20 MB。
