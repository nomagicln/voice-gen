#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Command } from 'commander';
import { listDevices, record } from './record.js';
import {
  uploadFile, cloneVoice, listVoices,
  createT2ATask, queryT2ATask, waitForTask, downloadFileContent,
} from './minimax.js';
import { appendEvent, readEvents, aggregate, logPath } from './tasks.js';

const program = new Command();
program.name('voice-gen').description('MiniMax 语音克隆与合成 CLI');

program
  .command('devices')
  .description('列出 ffmpeg 可见的本机音视频输入设备')
  .action(async () => {
    const { audio, video } = await listDevices();
    console.log('音频输入设备:');
    audio.forEach((d) => console.log(`  [${d.index}] ${d.name}`));
    console.log('视频输入设备:');
    video.forEach((d) => console.log(`  [${d.index}] ${d.name}`));
    console.log('\n用 --device <index> 指定音频设备（默认 0）。');
  });

program
  .command('record')
  .description('用 ffmpeg 录制麦克风样本（wav 单声道 44.1kHz）')
  .option('-o, --output <path>', '输出文件路径', `samples/sample-${Date.now()}.wav`)
  .option('-d, --duration <sec>', '最长录制时长（秒）', '60')
  .option('--device <index>', '音频设备索引', '0')
  .option('--rate <hz>', '采样率', '44100')
  .option('--channels <n>', '声道数', '1')
  .action(async (opts) => {
    const r = await record({
      output: opts.output,
      durationSec: Number(opts.duration),
      deviceIndex: Number(opts.device),
      sampleRate: Number(opts.rate),
      channels: Number(opts.channels),
    });
    console.log(`[record] OK: ${r.path}  (${(r.bytes / 1024).toFixed(1)} KB)`);
  });

program
  .command('clone')
  .description('上传音频样本并创建复刻音色')
  .requiredOption('-f, --file <path>', '音频文件 (mp3/m4a/wav, 10s-5min, ≤20MB)')
  .requiredOption('-i, --voice-id <id>', '自定义音色 ID（≥8 位，首位字母，可含 0-9 a-z A-Z - _）')
  .option('--preview <text>', '试听文本（提供则一并合成 demo）')
  .option('--model <name>', '试听用模型', 'speech-2.8-hd')
  .option('--no-noise-reduction', '关闭降噪')
  .option('--no-volume-normalization', '关闭音量归一化')
  .action(async (opts) => {
    if (!/^[A-Za-z][A-Za-z0-9_-]{6,}[A-Za-z0-9]$/.test(opts.voiceId)) {
      throw new Error('voice-id 不合规：长度≥8、首字母、末位非 -/_、仅 0-9 a-z A-Z - _');
    }
    console.log(`[clone] 上传 ${opts.file} ...`);
    const file = await uploadFile(opts.file, 'voice_clone');
    console.log(`[clone] file_id = ${file.file_id}, ${file.bytes} bytes`);

    console.log(`[clone] 创建音色 voice_id = ${opts.voiceId} ...`);
    const r = await cloneVoice({
      fileId: file.file_id,
      voiceId: opts.voiceId,
      model: opts.model,
      previewText: opts.preview,
      noiseReduction: opts.noiseReduction,
      volumeNormalization: opts.volumeNormalization,
    });
    console.log('[clone] 完成。响应：');
    console.log(JSON.stringify(r, null, 2));
    if (r.demo_audio) console.log(`\n试听链接：${r.demo_audio}`);
    console.log(`\n以后用 --voice-id ${opts.voiceId} 即可。注意：7 天不调用会被自动删除。`);
  });

program
  .command('voices')
  .description('列出账号下可用音色')
  .option('-t, --type <kind>', 'system | voice_cloning | voice_generation | all', 'all')
  .action(async (opts) => {
    const r = await listVoices(opts.type);
    const groups = ['system_voice', 'voice_cloning', 'voice_generation'];
    for (const k of groups) {
      const list = r[k];
      if (!Array.isArray(list)) continue;
      console.log(`\n=== ${k} (${list.length}) ===`);
      list.slice(0, 200).forEach((v) => {
        const name = v.voice_name ? ` ${v.voice_name}` : '';
        const desc = Array.isArray(v.description) && v.description.length ? ` — ${v.description.join('; ')}` : '';
        const ct = v.created_time && v.created_time !== '1970-01-01' ? ` [${v.created_time}]` : '';
        console.log(`  ${v.voice_id}${name}${desc}${ct}`);
      });
    }
  });

// ------------------ synth subcommands ------------------

const synth = program.command('synth').description('文本转语音：分步使用 create / query / download，或一次性 run');

function loadConfig(configPath) {
  if (!configPath) return {};
  const abs = path.resolve(configPath);
  if (!fs.existsSync(abs)) throw new Error(`config 文件不存在: ${abs}`);
  const raw = fs.readFileSync(abs, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('config 必须是 JSON 对象');
    return parsed;
  } catch (e) {
    throw new Error(`解析 config 失败: ${e.message}`);
  }
}

function setIfDefined(obj, key, value) {
  if (value !== undefined && value !== null && value !== '') obj[key] = value;
}

function payloadHasVoiceId(p) {
  return Boolean(p?.voice_setting?.voice_id);
}

// Build the MiniMax t2a request body from a JSON config + CLI overrides.
// JSON config mirrors the API body shape, so any future field works without CLI updates.
function buildT2APayload(config, opts) {
  const payload = JSON.parse(JSON.stringify(config || {}));
  payload.voice_setting = payload.voice_setting || {};
  payload.audio_setting = payload.audio_setting || {};

  setIfDefined(payload, 'model', opts.model);
  setIfDefined(payload, 'language_boost', opts.languageBoost);
  setIfDefined(payload, 'text', opts.text);
  if (opts.textFromFile) {
    payload.text = fs.readFileSync(path.resolve(opts.textFromFile), 'utf8');
  }
  setIfDefined(payload, 'text_file_id', opts.textFileId !== undefined ? Number(opts.textFileId) : undefined);

  setIfDefined(payload.voice_setting, 'voice_id', opts.voiceId);
  setIfDefined(payload.voice_setting, 'speed', opts.speed !== undefined ? Number(opts.speed) : undefined);
  setIfDefined(payload.voice_setting, 'vol', opts.vol !== undefined ? Number(opts.vol) : undefined);
  setIfDefined(payload.voice_setting, 'pitch', opts.pitch !== undefined ? Number(opts.pitch) : undefined);
  setIfDefined(payload.voice_setting, 'emotion', opts.emotion);

  setIfDefined(payload.audio_setting, 'format', opts.format);
  setIfDefined(payload.audio_setting, 'audio_sample_rate', opts.rate !== undefined ? Number(opts.rate) : undefined);
  setIfDefined(payload.audio_setting, 'bitrate', opts.bitrate !== undefined ? Number(opts.bitrate) : undefined);
  setIfDefined(payload.audio_setting, 'channel', opts.channels !== undefined ? Number(opts.channels) : undefined);

  if (Object.keys(payload.voice_setting).length === 0) delete payload.voice_setting;
  if (Object.keys(payload.audio_setting).length === 0) delete payload.audio_setting;

  return payload;
}

// Reusable option set for create/run (everything except output paths).
function addPayloadOptions(cmd) {
  return cmd
    .option('-c, --config <path>', 'JSON 配置文件，按 MiniMax 请求体结构。CLI 参数会覆盖其中字段')
    .option('-i, --voice-id <id>', '音色 ID（覆盖 config.voice_setting.voice_id）')
    .option('-t, --text <s>', '要合成的文本（覆盖 config.text）')
    .option('--text-from-file <path>', '从本地文件读 text 内容')
    .option('--text-file-id <id>', 'MiniMax 上传的长文本 file_id（覆盖 config.text_file_id）')
    .option('--model <name>', '模型，如 speech-2.8-hd / speech-2.8-turbo')
    .option('--language-boost <name>', '语种增强，如 auto')
    .option('--format <fmt>', 'mp3 | pcm | flac')
    .option('--rate <hz>', '采样率')
    .option('--bitrate <bps>', '比特率')
    .option('--channels <n>', '声道数')
    .option('--speed <n>', '语速 [0.5, 2]')
    .option('--vol <n>', '音量 (0, 10]')
    .option('--pitch <n>', '语调 [-12, 12]')
    .option('--emotion <name>', 'happy/sad/angry/fearful/disgusted/surprised/calm/fluent/whisper');
}

addPayloadOptions(
  synth.command('create')
    .description('仅创建合成任务，打印 task_id 与 file_id（不轮询、不下载）')
).action(async (opts) => {
  const config = loadConfig(opts.config);
  const payload = buildT2APayload(config, opts);
  const r = await createT2ATask(payload);
  appendEvent({
    event: 'create',
    task_id: r.task_id,
    file_id: r.file_id,
    voice_id: payload.voice_setting?.voice_id,
    model: payload.model,
    text_preview: typeof payload.text === 'string' ? payload.text.slice(0, 80) : undefined,
    usage_characters: r.usage_characters,
    status: 'submitted',
  });
  console.log(JSON.stringify(r, null, 2));
  console.log(`\n[create] task_id=${r.task_id}  file_id=${r.file_id}  计费字符=${r.usage_characters}`);
  console.log(`已记录到 ${logPath()}`);
  console.log(`下一步：node src/cli.js synth query --task-id ${r.task_id}`);
});

synth.command('query')
  .description('查询任务状态（不轮询）')
  .requiredOption('--task-id <id>', '任务 ID')
  .action(async (opts) => {
    const r = await queryT2ATask(opts.taskId);
    appendEvent({ event: 'query', task_id: opts.taskId, status: r.status, file_id: r.file_id });
    console.log(JSON.stringify(r, null, 2));
    const s = String(r.status || '').toLowerCase();
    if (s === 'success') {
      console.log(`\n[query] 已完成。下一步：node src/cli.js synth download --file-id ${r.file_id} -o output/xxx.mp3`);
    } else if (s === 'processing') {
      console.log(`\n[query] 处理中。稍后再查：node src/cli.js synth query --task-id ${opts.taskId}`);
    }
  });

synth.command('wait')
  .description('轮询直到任务完成（不下载）')
  .requiredOption('--task-id <id>', '任务 ID')
  .option('--interval <ms>', '轮询间隔毫秒', '2000')
  .option('--timeout <ms>', '超时毫秒', String(10 * 60 * 1000))
  .action(async (opts) => {
    let last = '';
    const r = await waitForTask(opts.taskId, {
      intervalMs: Number(opts.interval),
      timeoutMs: Number(opts.timeout),
      onTick: (t) => {
        if (t.status !== last) { last = t.status; console.log(`[wait] status=${t.status}`); }
      },
    });
    appendEvent({ event: 'wait', task_id: opts.taskId, status: r.status, file_id: r.file_id });
    console.log(JSON.stringify(r, null, 2));
  });

synth.command('download')
  .description('按 file_id 下载音频内容')
  .requiredOption('--file-id <id>', '音频文件 ID')
  .requiredOption('-o, --output <path>', '输出路径')
  .option('--task-id <id>', '关联任务 ID（仅用于日志）')
  .action(async (opts) => {
    const r = await downloadFileContent(opts.fileId, opts.output);
    appendEvent({
      event: 'download',
      task_id: opts.taskId,
      file_id: opts.fileId,
      output: r.path,
      bytes: r.bytes,
      status: 'downloaded',
    });
    console.log(`[download] 已保存 ${r.path}  (${(r.bytes / 1024).toFixed(1)} KB)`);
  });

addPayloadOptions(
  synth.command('run')
    .description('端到端：create → wait → download')
).option('-o, --output <path>', '单段输出路径', `output/synth-${Date.now()}.mp3`)
  .option('--interval <ms>', '轮询间隔毫秒', '2000')
  .option('--timeout <ms>', '超时毫秒', String(10 * 60 * 1000))
  .action(async (opts) => {
    const config = loadConfig(opts.config);
    const payload = buildT2APayload(config, opts);
    console.log(`[run] 创建任务 ...`);
    const created = await createT2ATask(payload);
    appendEvent({
      event: 'create',
      task_id: created.task_id,
      file_id: created.file_id,
      voice_id: payload.voice_setting?.voice_id,
      model: payload.model,
      text_preview: typeof payload.text === 'string' ? payload.text.slice(0, 80) : undefined,
      usage_characters: created.usage_characters,
      status: 'submitted',
    });
    console.log(`[run] task_id=${created.task_id} file_id=${created.file_id} 计费字符=${created.usage_characters}`);

    let last = '';
    const finished = await waitForTask(created.task_id, {
      intervalMs: Number(opts.interval),
      timeoutMs: Number(opts.timeout),
      onTick: (t) => { if (t.status !== last) { last = t.status; console.log(`[run] status=${t.status}`); } },
    });
    appendEvent({ event: 'wait', task_id: created.task_id, status: finished.status, file_id: finished.file_id });

    const fileId = finished.file_id || created.file_id;
    const dl = await downloadFileContent(fileId, opts.output);
    appendEvent({
      event: 'download',
      task_id: created.task_id,
      file_id: fileId,
      output: dl.path,
      bytes: dl.bytes,
      status: 'downloaded',
    });
    console.log(`[run] 已保存 ${dl.path}  (${(dl.bytes / 1024).toFixed(1)} KB)`);
  });

addPayloadOptions(
  synth.command('batch')
    .description('批量合成：遍历目录中的 *.json，每个文件作为独立任务')
).option('-d, --input-dir <dir>', '输入目录', 'input')
  .option('-O, --output-dir <dir>', '输出目录', 'output')
  .option('--pattern <glob>', '文件名匹配（简单 glob，仅 * 通配）', '*.json')
  .option('--concurrency <n>', '并发任务数', '1')
  .option('--interval <ms>', '轮询间隔毫秒', '2000')
  .option('--timeout <ms>', '超时毫秒', String(10 * 60 * 1000))
  .option('--overwrite', '已存在的输出文件也重新合成')
  .option('--continue-on-error', '某个文件失败时继续处理其余文件')
  .option('--dry-run', '只打印将要合成的文件清单和首个 payload，不实际调用 API')
  .action(async (opts) => {
    const inputDir = path.resolve(opts.inputDir);
    const outputDir = path.resolve(opts.outputDir);
    if (!fs.existsSync(inputDir)) throw new Error(`输入目录不存在: ${inputDir}`);

    const re = new RegExp('^' + opts.pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    const files = fs.readdirSync(inputDir)
      .filter((f) => re.test(f))
      .sort()
      .map((f) => path.join(inputDir, f));

    if (files.length === 0) {
      console.log(`(空) ${inputDir} 下没有匹配 ${opts.pattern} 的文件`);
      return;
    }

    fs.mkdirSync(outputDir, { recursive: true });

    const jobs = files.map((file) => {
      const config = loadConfig(file);
      const payload = buildT2APayload(config, opts);
      const fmt = payload.audio_setting?.format || 'mp3';
      const ext = fmt === 'pcm' ? 'pcm' : fmt === 'flac' ? 'flac' : 'mp3';
      const base = path.basename(file, path.extname(file));
      const output = path.join(outputDir, `${base}.${ext}`);
      return { file, payload, output, base };
    });

    console.log(`[batch] 输入 ${inputDir}  共 ${jobs.length} 个文件，输出到 ${outputDir}`);
    if (!payloadHasVoiceId(jobs[0].payload)) {
      throw new Error('未指定 voice_id：请用 --voice-id 传入，或在 config 里加上 voice_setting.voice_id');
    }

    if (opts.dryRun) {
      console.log(`\n[dry-run] 第 1 个 payload 预览（${jobs[0].file}）：`);
      console.log(JSON.stringify(jobs[0].payload, null, 2));
      console.log('\n所有任务：');
      jobs.forEach((j, i) => console.log(`  ${String(i + 1).padStart(2, '0')}. ${j.base}  →  ${j.output}`));
      console.log(`\n（dry-run，未调用 API）`);
      return;
    }

    let skipped = 0, ok = 0, failed = 0;
    const errors = [];
    const concurrency = Math.max(1, Number(opts.concurrency) || 1);

    let cursor = 0;
    const next = () => (cursor < jobs.length ? jobs[cursor++] : null);

    async function worker(workerId) {
      while (true) {
        const job = next();
        if (!job) return;
        const idx = jobs.indexOf(job) + 1;
        const tag = `[batch ${idx}/${jobs.length}]`;

        if (!opts.overwrite && fs.existsSync(job.output)) {
          console.log(`${tag} skip (已存在): ${job.output}`);
          skipped++;
          continue;
        }

        try {
          console.log(`${tag} ${job.base} → 创建任务 ...`);
          const created = await createT2ATask(job.payload);
          appendEvent({
            event: 'create',
            task_id: created.task_id,
            file_id: created.file_id,
            voice_id: job.payload.voice_setting?.voice_id,
            model: job.payload.model,
            text_preview: typeof job.payload.text === 'string' ? job.payload.text.slice(0, 80) : undefined,
            usage_characters: created.usage_characters,
            source: job.file,
            status: 'submitted',
          });
          console.log(`${tag} task_id=${created.task_id} file_id=${created.file_id} 计费=${created.usage_characters}`);

          let last = '';
          const finished = await waitForTask(created.task_id, {
            intervalMs: Number(opts.interval),
            timeoutMs: Number(opts.timeout),
            onTick: (t) => { if (t.status !== last) { last = t.status; console.log(`${tag} status=${t.status}`); } },
          });
          appendEvent({ event: 'wait', task_id: created.task_id, status: finished.status, file_id: finished.file_id });

          const fileId = finished.file_id || created.file_id;
          const dl = await downloadFileContent(fileId, job.output);
          appendEvent({
            event: 'download',
            task_id: created.task_id,
            file_id: fileId,
            output: dl.path,
            bytes: dl.bytes,
            status: 'downloaded',
          });
          console.log(`${tag} ✓ ${job.output}  (${(dl.bytes / 1024).toFixed(1)} KB)`);
          ok++;
        } catch (e) {
          failed++;
          errors.push({ file: job.file, error: e.message });
          console.error(`${tag} ✗ ${job.base}: ${e.message}`);
          if (!opts.continueOnError) throw e;
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i + 1)));
    } finally {
      console.log(`\n[batch] 完成：成功 ${ok}，跳过 ${skipped}，失败 ${failed}`);
      if (errors.length) {
        console.log('失败列表：');
        errors.forEach((e) => console.log(`  ${e.file} — ${e.error}`));
      }
    }
    if (failed > 0 && !opts.continueOnError) process.exit(1);
  });

synth.command('list')
  .description('列出本地记录的合成任务（来自 .voice-gen/tasks.jsonl）')
  .option('--status <s>', '按最新状态过滤：submitted/processing/success/failed/expired/downloaded')
  .option('--json', '原样输出聚合后的 JSON')
  .option('--limit <n>', '只显示前 N 条', '50')
  .action(async (opts) => {
    const events = readEvents();
    if (events.length === 0) {
      console.log(`(空) 还没有任务记录。日志文件：${logPath()}`);
      return;
    }
    let rows = aggregate(events);
    if (opts.status) {
      const want = String(opts.status).toLowerCase();
      rows = rows.filter((r) => String(r.status || '').toLowerCase() === want);
    }
    rows = rows.slice(0, Number(opts.limit));

    if (opts.json) {
      console.log(JSON.stringify(rows, null, 2));
      return;
    }

    console.log(`日志: ${logPath()}  (共 ${events.length} 条事件，${rows.length} 个任务)`);
    console.log('');
    for (const r of rows) {
      const preview = r.text_preview ? ` "${r.text_preview}${r.text_preview.length >= 80 ? '…' : ''}"` : '';
      const out = r.output ? `  → ${r.output}` : '';
      console.log(`task_id=${r.task_id}  status=${r.status || '?'}  voice=${r.voice_id || '?'}  file_id=${r.file_id || '?'}`);
      console.log(`  first=${r.first_ts}  last=${r.last_ts}  model=${r.model || '?'}${preview}${out}`);
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(`\n[error] ${err.message}`);
  process.exit(1);
});
