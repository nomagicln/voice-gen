import type { ParsedCommand, BlockSpec, RunCtx } from '../types.js';

export interface CommandModule {
  name: string;
  summary: string;
  run(ctx: RunCtx, parsed: ParsedCommand): Promise<BlockSpec>;
}

const REGISTRY: Record<string, CommandModule> = {};

function register(m: CommandModule): void {
  REGISTRY[m.name] = m;
}

import * as help from './help.js';
import * as quit from './quit.js';
import * as clear from './clear.js';
import * as history from './history.js';
import * as use from './use.js';
import * as show from './show.js';
import * as auth from './auth.js';
import * as voices from './voices.js';
import * as record from './record.js';
import * as clone from './clone.js';
import * as tasks from './tasks.js';
import * as synth from './synth.js';
import * as resume from './resume.js';
import * as batch from './batch.js';

register(help);
register(quit);
register(clear);
register(history);
register(use);
register(show);
register(auth);
register(voices);
register(record);
register(clone);
register(tasks);
register(synth);
register(resume);
register(batch);

export function getCommand(name: string): CommandModule | undefined {
  return REGISTRY[name];
}

export function listCommands(): CommandModule[] {
  return Object.values(REGISTRY).sort((a, b) => a.name.localeCompare(b.name));
}
