import fs from 'node:fs';
import path from 'node:path';

const exe = (name: string) => process.platform === 'win32' ? `${name}.exe` : name;

export function resolveFfmpeg(): string {
  const override = process.env.VOICE_GEN_FFMPEG;
  if (override && override.trim()) return override.trim();

  const sibling = (() => {
    try {
      const dir = path.dirname(process.execPath);
      const candidate = path.join(dir, exe('ffmpeg'));
      return fs.existsSync(candidate) ? candidate : null;
    } catch {
      return null;
    }
  })();
  if (sibling) return sibling;

  return exe('ffmpeg');
}
