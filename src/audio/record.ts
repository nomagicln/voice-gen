import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface RecordArgs {
  output: string;
  durationSec?: number;
  deviceIndex?: number;
  sampleRate?: number;
  channels?: number;
  signal?: AbortSignal;
  onProgress?: (sec: number) => void;
}

export interface RecordResult { path: string; bytes: number; durationRequested: number }

export async function record(args: RecordArgs): Promise<RecordResult> {
  const {
    output, durationSec = 60, deviceIndex = 0,
    sampleRate = 44100, channels = 1, signal, onProgress,
  } = args;
  const abs = path.resolve(output);
  await fs.promises.mkdir(path.dirname(abs), { recursive: true });
  if (fs.existsSync(abs)) await fs.promises.unlink(abs);

  const ffArgs = [
    '-hide_banner', '-loglevel', 'warning',
    '-f', 'avfoundation', '-i', `:${deviceIndex}`,
    '-ac', String(channels), '-ar', String(sampleRate),
    '-t', String(durationSec), abs,
  ];

  return new Promise<RecordResult>((resolve, reject) => {
    const proc = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    const start = Date.now();
    const tick = setInterval(() => {
      onProgress?.(Math.min(durationSec, (Date.now() - start) / 1000));
    }, 250);
    const onAbort = () => { try { proc.stdin.write('q'); } catch {} };
    signal?.addEventListener('abort', onAbort);

    proc.on('close', (code) => {
      clearInterval(tick);
      signal?.removeEventListener('abort', onAbort);
      if (code === 0 || code === 255) {
        if (!fs.existsSync(abs)) return reject(new Error('ffmpeg 未生成文件'));
        const stat = fs.statSync(abs);
        resolve({ path: abs, bytes: stat.size, durationRequested: durationSec });
      } else {
        reject(new Error(`ffmpeg 退出码 ${code}`));
      }
    });
    proc.on('error', reject);
  });
}
