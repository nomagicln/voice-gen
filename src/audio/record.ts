import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { resolveFfmpeg } from './ffmpeg.js';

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

export class RecordError extends Error {
  code: number | null;
  stderrTail: string;
  constructor(message: string, code: number | null, stderrTail: string) {
    super(message);
    this.name = 'RecordError';
    this.code = code;
    this.stderrTail = stderrTail;
  }
}

function tail(text: string, lines: number): string {
  const arr = text.split(/\r?\n/).filter((l) => l.trim());
  return arr.slice(-lines).join('\n');
}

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
    let proc;
    try {
      proc = spawn(resolveFfmpeg(), ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    } catch (e) {
      reject(e);
      return;
    }
    let stderrBuf = '';
    proc.stderr.on('data', (d) => { stderrBuf += d.toString(); });
    proc.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') {
        reject(new RecordError('找不到 ffmpeg：请安装（macOS: brew install ffmpeg）', null, ''));
      } else {
        reject(e);
      }
    });

    const start = Date.now();
    const tick = setInterval(() => {
      onProgress?.(Math.min(durationSec, (Date.now() - start) / 1000));
    }, 250);
    const onAbort = () => { try { proc!.stdin.write('q'); } catch {} };
    signal?.addEventListener('abort', onAbort);

    proc.on('close', (code) => {
      clearInterval(tick);
      signal?.removeEventListener('abort', onAbort);
      if (code === 0 || code === 255) {
        if (!fs.existsSync(abs)) {
          return reject(new RecordError('ffmpeg 未生成文件', code, tail(stderrBuf, 8)));
        }
        const stat = fs.statSync(abs);
        resolve({ path: abs, bytes: stat.size, durationRequested: durationSec });
      } else {
        const hint = /Input/.test(stderrBuf) || code === 234
          ? '\n（提示：avfoundation 输入设备打开失败。/record --list-devices 列出可用设备，再用 --device <索引>。macOS 首次需在系统设置 → 隐私 → 麦克风里授予权限。）'
          : '';
        reject(new RecordError(
          `ffmpeg 退出码 ${code}${hint}`,
          code,
          tail(stderrBuf, 8),
        ));
      }
    });
  });
}
