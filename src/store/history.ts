import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';

const MAX_LINES = 1000;

export async function readHistory(): Promise<string[]> {
  const p = paths().history;
  if (!fs.existsSync(p)) return [];
  const text = await fs.promises.readFile(p, 'utf8');
  return text.split('\n').filter(Boolean);
}

export async function appendHistory(line: string): Promise<void> {
  const trimmed = line.trim();
  if (!trimmed) return;
  const cur = await readHistory();
  if (cur.length > 0 && cur[cur.length - 1] === trimmed) return;
  cur.push(trimmed);
  const trimmedHistory = cur.slice(-MAX_LINES);
  const p = paths().history;
  await fs.promises.mkdir(path.dirname(p), { recursive: true });
  await fs.promises.writeFile(p, trimmedHistory.join('\n') + '\n', 'utf8');
}
