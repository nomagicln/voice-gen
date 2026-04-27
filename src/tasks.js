import fs from 'node:fs';
import path from 'node:path';

const LOG_DIR = '.voice-gen';
const LOG_FILE = 'tasks.jsonl';

export function logPath() {
  return path.resolve(LOG_DIR, LOG_FILE);
}

export function appendEvent(event) {
  const dir = path.resolve(LOG_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n';
  fs.appendFileSync(path.join(dir, LOG_FILE), line, 'utf8');
}

export function readEvents() {
  const p = logPath();
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line, i) => {
      try { return JSON.parse(line); }
      catch { return { ts: '', _bad: true, _line: i + 1, _raw: line }; }
    });
}

// Fold the event stream into one record per task_id, keeping the latest non-empty
// value for each field. Latest event's status wins.
export function aggregate(events) {
  const byId = new Map();
  for (const ev of events) {
    if (ev._bad || !ev.task_id) continue;
    const id = String(ev.task_id);
    const cur = byId.get(id) || { task_id: id, history: [] };
    for (const [k, v] of Object.entries(ev)) {
      if (v === undefined || v === null || v === '') continue;
      if (k === 'ts') {
        cur.first_ts = cur.first_ts || v;
        cur.last_ts = v;
      } else {
        cur[k] = v;
      }
    }
    cur.history.push({ ts: ev.ts, event: ev.event, status: ev.status });
    byId.set(id, cur);
  }
  return [...byId.values()].sort((a, b) => (a.first_ts < b.first_ts ? 1 : -1));
}
