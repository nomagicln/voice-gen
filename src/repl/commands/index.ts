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

register(help);
register(quit);
register(clear);
register(history);

export function getCommand(name: string): CommandModule | undefined {
  return REGISTRY[name];
}

export function listCommands(): CommandModule[] {
  return Object.values(REGISTRY).sort((a, b) => a.name.localeCompare(b.name));
}
