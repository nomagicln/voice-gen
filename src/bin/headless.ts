import { Command } from 'commander';
import path from 'node:path';
import { ApiClient } from '../api/client.js';
import { loadConfig, migrateDotEnv } from '../store/config.js';
import { loadSession, setSessionKey, SessionKey } from '../store/session.js';
import { listVoices } from '../api/voice.js';
import { TaskBus } from '../app/providers/TaskProvider.js';
import { BatchBus } from '../app/providers/BatchProvider.js';
import { buildT2APayload } from '../repl/payload.js';
import { record as recordAudio } from '../audio/record.js';
import { uploadFile } from '../api/files.js';
import { cloneVoice } from '../api/voice.js';
import { aggregateTasks, readTaskEvents } from '../store/tasks.js';
import { table, kv } from './format.js';
import { Reporter } from './progress.js';

async function makeBuses(): Promise<{ api: ApiClient; tasks: TaskBus; batches: BatchBus }> {
  await migrateDotEnv(process.cwd());
  const cfg = await loadConfig();
  if (!cfg.apiKey) {
    console.error('未配置 api key。先运行: voice-gen auth set --api-key sk-...');
    process.exit(2);
  }
  const api = new ApiClient({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' });
  return { api, tasks: new TaskBus(api), batches: new BatchBus(api) };
}

function isJson(opts: Record<string, unknown>): boolean {
  return Boolean(opts.json);
}

export function buildHeadlessProgram(): Command {
  const program = new Command('voice-gen');

  program.command('voices')
    .option('--json', 'output JSON instead of a table')
    .action(async (opts: { json?: boolean }) => {
      const { api } = await makeBuses();
      const r = await listVoices(api, 'all');
      if (isJson(opts)) {
        console.log(JSON.stringify(r, null, 2));
        return;
      }
      const rows: Array<[string, string, string, string]> = [];
      for (const group of ['system_voice', 'voice_cloning', 'voice_generation'] as const) {
        for (const v of r[group] || []) {
          rows.push([v.voice_id, group, v.created_time || '-', v.voice_name || '']);
        }
      }
      console.log(table(['id', 'group', 'created', 'name'], rows));
    });

  program.command('record [out]')
    .option('-d, --duration <sec>', '', '60')
    .option('--device <i>', 'avfoundation device index', '0')
    .option('--list-devices', 'list audio input devices and exit')
    .option('--json', 'output JSON instead of plain text')
    .action(async (out: string | undefined, opts: { duration: string; device: string; listDevices?: boolean; json?: boolean }) => {
      if (opts.listDevices) {
        const { listDevices } = await import('../audio/devices.js');
        const dl = await listDevices();
        if (opts.json) { console.log(JSON.stringify(dl, null, 2)); return; }
        if (dl.audio.length === 0) { console.log('(no audio devices)'); return; }
        for (const d of dl.audio) console.log(`[${d.index}] ${d.name}`);
        return;
      }
      if (!out) {
        console.error('用法: voice-gen record <out> [--device <i>] [-d <sec>]  |  voice-gen record --list-devices');
        process.exit(2);
      }
      const reporter = new Reporter(!!opts.json);
      const total = Number(opts.duration);
      reporter.log(`recording ${total}s -> ${out} (device ${opts.device})`);
      const r = await recordAudio({
        output: path.isAbsolute(out) ? out : `samples/${out}`,
        durationSec: total,
        deviceIndex: Number(opts.device),
        onProgress: (sec) => {
          reporter.tick(`  recording ${sec.toFixed(1)}/${total}s`);
        },
      });
      reporter.endTick();
      if (opts.json) {
        console.log(JSON.stringify({ path: r.path, bytes: r.bytes, duration: r.durationRequested }, null, 2));
      } else {
        console.log(`recorded ${r.path} (${r.bytes} bytes)`);
      }
    });

  program.command('clone <sample>')
    .requiredOption('--voice <id>')
    .option('--preview <text>')
    .option('--json', 'output JSON instead of a summary')
    .action(async (sample: string, opts: { voice: string; preview?: string; json?: boolean }) => {
      const { api } = await makeBuses();
      const reporter = new Reporter(!!opts.json);
      reporter.log(`uploading ${sample}`);
      const file = await uploadFile(api, sample, 'voice_clone');
      reporter.log(`uploaded file_id=${file.file_id} (${file.bytes} bytes)`);
      reporter.log(`cloning voice_id=${opts.voice}${opts.preview ? ' (with preview)' : ''}`);
      const r = await cloneVoice(api, { fileId: file.file_id, voiceId: opts.voice, previewText: opts.preview });
      reporter.log('clone done');
      if (isJson(opts)) {
        console.log(JSON.stringify(r, null, 2));
      } else {
        console.log(kv([
          ['file_id', String(file.file_id)],
          ['voice_id', opts.voice],
          ['demo', r.demo_audio || '-'],
        ]));
      }
    });

  program.command('synth <text>')
    .option('--voice <id>')
    .option('-o, --output <path>')
    .option('--speed <n>')
    .option('--pitch <n>')
    .option('--vol <n>')
    .option('--emotion <name>')
    .option('--format <fmt>')
    .option('--rate <hz>')
    .option('--bitrate <bps>')
    .option('--channels <n>')
    .option('--model <name>')
    .option('--language-boost <name>')
    .option('-f, --text-file <path>')
    .option('--json', 'output JSON instead of a summary')
    .action(async (text: string, opts: Record<string, string | undefined> & { json?: boolean }) => {
      const { api: _api, tasks } = await makeBuses();
      const session = await loadSession();
      const payload = buildT2APayload({
        session, text,
        textFromFile: opts['text-file'],
        opts: opts as Record<string, string | boolean>,
      });
      const out = path.resolve(opts.output || `output/synth-${Date.now()}.mp3`);
      const reporter = new Reporter(!!opts.json);
      const ref = tasks.startSynth({ payload, output: out });
      let last: { status?: string; pollCount?: number; task_id?: string } = {};
      const unsub = tasks.subscribe(ref, (s) => {
        if (s.status !== last.status || s.pollCount !== last.pollCount || s.task_id !== last.task_id) {
          if (s.status === 'submitted' && last.status !== 'submitted') {
            reporter.log(`submitted task_id=${s.task_id}`);
          } else if (s.status === 'polling') {
            reporter.tick(`  polling #${s.pollCount} task_id=${s.task_id}`);
          } else if (s.status === 'success') {
            reporter.endTick();
            reporter.log('downloaded');
          } else if (s.status === 'failed') {
            reporter.endTick();
            reporter.log(`failed: ${s.error || '?'}`);
          } else if (s.status === 'creating') {
            reporter.log(`creating synth voice=${s.voice_id ?? '-'}`);
          }
          last = { status: s.status, pollCount: s.pollCount, task_id: s.task_id };
        }
      });
      let final;
      try {
        final = await tasks.waitForFinish(ref);
      } finally {
        unsub();
        reporter.endTick();
      }
      if (isJson(opts)) {
        console.log(JSON.stringify({ task_id: final.task_id, output: final.output, status: final.status }));
      } else {
        console.log(kv([
          ['task_id', final.task_id || '-'],
          ['status', final.status],
          ['output', final.output],
        ]));
      }
    });

  program.command('batch')
    .option('-d, --input-dir <dir>', '', 'input')
    .option('-O, --output-dir <dir>', '', 'output')
    .option('--voice <id>')
    .option('--concurrency <n>', '', '1')
    .option('--overwrite')
    .option('--continue-on-error')
    .option('--pattern <glob>', '', '*.json')
    .option('--json', 'output JSON instead of a summary')
    .action(async (opts: {
      inputDir: string; outputDir: string; voice?: string; concurrency: string;
      overwrite?: boolean; continueOnError?: boolean; pattern: string; json?: boolean;
    }) => {
      const { batches } = await makeBuses();
      const session = await loadSession();
      const reporter = new Reporter(!!opts.json);
      const ref = batches.start({
        inputDir: path.resolve(opts.inputDir),
        outputDir: path.resolve(opts.outputDir),
        voice: opts.voice ?? session.voice,
        concurrency: Number(opts.concurrency || 1),
        overwrite: !!opts.overwrite,
        continueOnError: !!opts.continueOnError,
        pattern: opts.pattern,
      });
      const seen = new Map<number, string>();
      const unsub = batches.subscribe(ref, (s) => {
        const total = s.items.length;
        s.items.forEach((it, idx) => {
          const prev = seen.get(idx);
          if (prev === it.status) return;
          seen.set(idx, it.status);
          const base = path.basename(it.input);
          if (it.status === 'submitted') {
            reporter.log(`[${idx + 1}/${total}] submitted ${base}`);
          } else if (it.status === 'processing') {
            reporter.log(`[${idx + 1}/${total}] processing ${base} task_id=${it.task_id ?? '-'}`);
          } else if (it.status === 'success') {
            reporter.log(`[${idx + 1}/${total}] ok ${base} (${it.bytes ?? 0} bytes) -> ${it.output}`);
          } else if (it.status === 'skipped') {
            reporter.log(`[${idx + 1}/${total}] skip ${base} (exists)`);
          } else if (it.status === 'failed') {
            reporter.log(`[${idx + 1}/${total}] FAIL ${base}: ${it.error ?? '?'}`);
          }
        });
      });
      let final;
      try {
        final = await batches.waitForFinish(ref);
      } finally {
        unsub();
        reporter.endTick();
      }
      const fail = final.items.filter((i) => i.status === 'failed').length;
      const ok = final.items.filter((i) => i.status === 'success').length;
      const skipped = final.items.filter((i) => i.status === 'skipped').length;
      if (isJson(opts)) {
        console.log(JSON.stringify({ id: final.id, ok, failed: fail, skipped, total: final.items.length, items: final.items }, null, 2));
      } else {
        console.log(kv([
          ['batch', final.id],
          ['ok', String(ok)],
          ['skipped', String(skipped)],
          ['failed', String(fail)],
          ['total', String(final.items.length)],
        ]));
        console.log('');
        console.log(table(
          ['status', 'input', 'output', 'task_id'],
          final.items.map((i) => [i.status, i.input, i.output, i.task_id || '-']),
        ));
      }
      if (fail > 0) process.exit(1);
    });

  program.command('tasks')
    .option('--status <s>')
    .option('--limit <n>', '', '50')
    .option('--json', 'output JSON instead of a table')
    .action(async (opts: { status?: string; limit: string; json?: boolean }) => {
      const events = await readTaskEvents();
      let rows = aggregateTasks(events);
      if (opts.status) rows = rows.filter((r) => String(r.status || '').toLowerCase() === opts.status!.toLowerCase());
      rows = rows.slice(0, Number(opts.limit));
      if (isJson(opts)) {
        console.log(JSON.stringify(rows, null, 2));
      } else {
        console.log(table(
          ['task_id', 'status', 'voice', 'output'],
          rows.map((r) => [r.task_id, String(r.status || '?'), r.voice_id || '-', r.output || '-']),
        ));
      }
    });

  program.command('use <key> <value>').action(async (key: string, value: string) => {
    const allowed: SessionKey[] = ['voice', 'model', 'speed', 'format', 'emotion', 'language'];
    if (!allowed.includes(key as SessionKey)) {
      console.error(`未知 key: ${key}`);
      process.exit(2);
    }
    if (key === 'speed') await setSessionKey('speed', Number(value));
    else if (key === 'format') {
      if (!['mp3', 'flac', 'pcm'].includes(value)) { console.error('format 必须是 mp3 / flac / pcm'); process.exit(2); }
      await setSessionKey('format', value as 'mp3' | 'flac' | 'pcm');
    } else await setSessionKey(key as SessionKey, value as never);
    console.log(`set ${key} = ${value}`);
  });

  program.command('show')
    .option('--json', 'output JSON instead of a key/value list')
    .action(async (opts: { json?: boolean }) => {
      const s = await loadSession();
      if (isJson(opts)) {
        console.log(JSON.stringify(s, null, 2));
      } else {
        console.log(kv([
          ['voice', s.voice ?? '(未设置)'],
          ['model', s.model ?? '(未设置)'],
          ['speed', s.speed ?? '(未设置)'],
          ['format', s.format ?? '(未设置)'],
          ['emotion', s.emotion ?? '(未设置)'],
          ['language', s.language ?? '(未设置)'],
        ]));
      }
    });

  program.command('auth').command('set')
    .requiredOption('--api-key <k>')
    .option('--base-url <u>')
    .action(async (opts: { apiKey: string; baseUrl?: string }) => {
      const { saveConfig, loadConfig } = await import('../store/config.js');
      const cur = await loadConfig();
      await saveConfig({ ...cur, apiKey: opts.apiKey, ...(opts.baseUrl ? { baseUrl: opts.baseUrl } : {}) });
      console.log('saved');
    });

  return program;
}
