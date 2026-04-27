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

export function buildHeadlessProgram(): Command {
  const program = new Command('voice-gen');

  program.command('voices').action(async () => {
    const { api } = await makeBuses();
    const r = await listVoices(api, 'all');
    console.log(JSON.stringify(r, null, 2));
  });

  program.command('record <out>')
    .option('-d, --duration <sec>', '', '60')
    .action(async (out: string, opts: { duration: string }) => {
      const r = await recordAudio({ output: path.isAbsolute(out) ? out : `samples/${out}`, durationSec: Number(opts.duration) });
      console.log(`recorded ${r.path} (${r.bytes} bytes)`);
    });

  program.command('clone <sample>')
    .requiredOption('--voice <id>')
    .option('--preview <text>')
    .action(async (sample: string, opts: { voice: string; preview?: string }) => {
      const { api } = await makeBuses();
      const file = await uploadFile(api, sample, 'voice_clone');
      const r = await cloneVoice(api, { fileId: file.file_id, voiceId: opts.voice, previewText: opts.preview });
      console.log(JSON.stringify(r, null, 2));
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
    .action(async (text: string, opts: Record<string, string | undefined>) => {
      const { api: _api, tasks } = await makeBuses();
      const session = await loadSession();
      const payload = buildT2APayload({
        session, text,
        textFromFile: opts['text-file'],
        opts: opts as Record<string, string | boolean>,
      });
      const out = path.resolve(opts.output || `output/synth-${Date.now()}.mp3`);
      const ref = tasks.startSynth({ payload, output: out });
      const final = await tasks.waitForFinish(ref);
      console.log(JSON.stringify({ task_id: final.task_id, output: final.output, status: final.status }));
    });

  program.command('batch')
    .option('-d, --input-dir <dir>', '', 'input')
    .option('-O, --output-dir <dir>', '', 'output')
    .option('--voice <id>')
    .option('--concurrency <n>', '', '1')
    .option('--overwrite')
    .option('--continue-on-error')
    .option('--pattern <glob>', '', '*.json')
    .action(async (opts: {
      inputDir: string; outputDir: string; voice?: string; concurrency: string;
      overwrite?: boolean; continueOnError?: boolean; pattern: string;
    }) => {
      const { batches } = await makeBuses();
      const session = await loadSession();
      const ref = batches.start({
        inputDir: path.resolve(opts.inputDir),
        outputDir: path.resolve(opts.outputDir),
        voice: opts.voice ?? session.voice,
        concurrency: Number(opts.concurrency || 1),
        overwrite: !!opts.overwrite,
        continueOnError: !!opts.continueOnError,
        pattern: opts.pattern,
      });
      const final = await batches.waitForFinish(ref);
      const fail = final.items.filter((i) => i.status === 'failed').length;
      const ok = final.items.filter((i) => i.status === 'success').length;
      console.log(`batch ${final.id}: ok=${ok} failed=${fail} total=${final.items.length}`);
      if (fail > 0) process.exit(1);
    });

  program.command('tasks')
    .option('--status <s>')
    .option('--limit <n>', '', '50')
    .action(async (opts: { status?: string; limit: string }) => {
      const events = await readTaskEvents();
      let rows = aggregateTasks(events);
      if (opts.status) rows = rows.filter((r) => String(r.status || '').toLowerCase() === opts.status!.toLowerCase());
      console.log(JSON.stringify(rows.slice(0, Number(opts.limit)), null, 2));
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

  program.command('show').action(async () => {
    console.log(JSON.stringify(await loadSession(), null, 2));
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
