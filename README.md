# voice-gen

录制麦克风样本 → 在 MiniMax 复刻音色 → 用该音色合成音频。

## 准备

```bash
brew install ffmpeg
npm install
cp .env.example .env        # 填入 MINIMAX_API_KEY
```

首次运行 ffmpeg 录音时，macOS 会弹窗请求麦克风权限，允许即可。

## 用法

```bash
# 录音 → 复刻
node src/cli.js record --duration 60 --output samples/me.wav
node src/cli.js clone --file samples/me.wav --voice-id myvoice001

# 单段合成
node src/cli.js synth run -i myvoice001 -t "你好" -o output/hello.mp3

# 批量合成 input/*.json → output/*.mp3
node src/cli.js synth batch --voice-id myvoice001
```

合成参数以 MiniMax t2a 请求体的 JSON 形式给出，模板见 `synth.example.json`。完整子命令和参数列表：

```bash
node src/cli.js --help
node src/cli.js synth --help
```

## 目录约定

- `samples/` 录音原始 wav
- `input/`   批量合成的 JSON 配置（每个文件一段）
- `output/`  合成出的音频
- `.voice-gen/tasks.jsonl` 任务记录（不入 git）
- `.env`     凭据，**不要提交**

## 注意

- 复刻音色 7 天未调用会被自动删除，复刻后建议立刻 synth 一次。
- 异步合成下载链接 9 小时内有效。
- 样本要求：mp3 / m4a / wav，10 秒 – 5 分钟，≤ 20 MB，安静环境，自然朗读。
