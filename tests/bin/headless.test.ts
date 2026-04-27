import { describe, it, expect } from 'vitest';
import { buildHeadlessProgram } from '../../src/bin/headless';

describe('headless cli', () => {
  it('exposes synth subcommand with --voice', async () => {
    const program = buildHeadlessProgram();
    const synth = program.commands.find((c) => c.name() === 'synth');
    expect(synth).toBeTruthy();
    expect(synth!.options.some((o) => o.long === '--voice')).toBe(true);
  });

  it('exposes batch subcommand', async () => {
    const program = buildHeadlessProgram();
    expect(program.commands.find((c) => c.name() === 'batch')).toBeTruthy();
  });
});
