import path from 'node:path';
import os from 'node:os';

export function configDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME;
  if (xdg && xdg.length > 0) return path.join(xdg, 'voice-gen');
  const home = process.env.HOME || os.homedir();
  return path.join(home, '.config', 'voice-gen');
}

export interface Paths {
  root: string;
  config: string;
  session: string;
  tasks: string;
  batchDir: string;
  history: string;
}

export function paths(): Paths {
  const root = configDir();
  return {
    root,
    config: path.join(root, 'config.json'),
    session: path.join(root, 'session.json'),
    tasks: path.join(root, 'tasks.jsonl'),
    batchDir: path.join(root, 'batch'),
    history: path.join(root, 'history'),
  };
}
