import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export async function listDevices() {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', '']);
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d.toString(); });
    proc.on('close', () => resolve(parseDeviceList(buf)));
  });
}

function parseDeviceList(text) {
  const audio = [];
  const video = [];
  let mode = null;
  for (const line of text.split('\n')) {
    if (/AVFoundation video devices/i.test(line)) { mode = 'video'; continue; }
    if (/AVFoundation audio devices/i.test(line)) { mode = 'audio'; continue; }
    const m = line.match(/\[(\d+)\]\s+(.*?)\s*$/);
    if (m && mode) {
      const entry = { index: Number(m[1]), name: m[2].trim() };
      (mode === 'audio' ? audio : video).push(entry);
    }
  }
  return { audio, video };
}

export async function record({ output, durationSec = 60, deviceIndex = 0, sampleRate = 44100, channels = 1 }) {
  const abs = path.resolve(output);
  await fs.promises.mkdir(path.dirname(abs), { recursive: true });
  if (fs.existsSync(abs)) await fs.promises.unlink(abs);

  const args = [
    '-hide_banner',
    '-loglevel', 'warning',
    '-f', 'avfoundation',
    '-i', `:${deviceIndex}`,
    '-ac', String(channels),
    '-ar', String(sampleRate),
    '-t', String(durationSec),
    abs,
  ];

  console.log(`[record] ffmpeg ${args.join(' ')}`);
  console.log(`[record] 开始录音，最长 ${durationSec}s。按 q 或 Ctrl+C 提前结束。`);

  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });

    const onStdin = (chunk) => {
      const s = chunk.toString();
      if (s.includes('q') || s.includes('')) {
        try { proc.stdin.write('q'); } catch {}
      }
    };
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.on('data', onStdin);
    }
    const onSigint = () => { try { proc.stdin.write('q'); } catch {} };
    process.on('SIGINT', onSigint);

    proc.on('close', (code) => {
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.off('data', onStdin);
      }
      process.off('SIGINT', onSigint);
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
