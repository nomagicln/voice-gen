import fs from 'node:fs';
import { paths } from './paths.js';
import { atomicWrite } from './atomic.js';

export interface Session {
  voice?: string;
  model?: string;
  speed?: number;
  format?: 'mp3' | 'flac' | 'pcm';
  emotion?: string;
  language?: string;
}

export type SessionKey = keyof Session;

type Listener = (s: Session) => void;
const listeners = new Set<Listener>();

export function subscribeSession(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function notify(s: Session): void {
  for (const fn of listeners) fn(s);
}

export async function loadSession(): Promise<Session> {
  const p = paths().session;
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(await fs.promises.readFile(p, 'utf8')) as Session;
  } catch {
    return {};
  }
}

async function saveSession(s: Session): Promise<void> {
  await atomicWrite(paths().session, JSON.stringify(s, null, 2) + '\n');
  notify(s);
}

export async function setSessionKey<K extends SessionKey>(k: K, v: Session[K]): Promise<void> {
  const s = await loadSession();
  s[k] = v;
  await saveSession(s);
}

export async function unsetSessionKey(k: SessionKey): Promise<void> {
  const s = await loadSession();
  delete s[k];
  await saveSession(s);
}
