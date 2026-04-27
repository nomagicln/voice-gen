import { spawn } from 'node:child_process';
import { resolveFfmpeg } from './ffmpeg.js';

export interface Device { index: number; name: string }
export interface DeviceList { audio: Device[]; video: Device[] }

export function parseDeviceList(text: string): DeviceList {
  const audio: Device[] = [];
  const video: Device[] = [];
  let mode: 'audio' | 'video' | null = null;
  for (const line of text.split('\n')) {
    if (/AVFoundation video devices/i.test(line)) { mode = 'video'; continue; }
    if (/AVFoundation audio devices/i.test(line)) { mode = 'audio'; continue; }
    const m = line.match(/\[(\d+)\]\s+(.*?)\s*$/);
    if (m && mode) {
      (mode === 'audio' ? audio : video).push({ index: Number(m[1]), name: m[2].trim() });
    }
  }
  return { audio, video };
}

export async function listDevices(): Promise<DeviceList> {
  return new Promise((resolve) => {
    const proc = spawn(resolveFfmpeg(), ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', '']);
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d.toString(); });
    proc.on('close', () => resolve(parseDeviceList(buf)));
  });
}
