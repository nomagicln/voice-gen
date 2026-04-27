import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { configDir, paths } from '../../src/store/paths';

describe('paths', () => {
  beforeEach(() => {
    delete process.env.XDG_CONFIG_HOME;
    delete process.env.HOME;
  });

  it('uses XDG_CONFIG_HOME when set', () => {
    process.env.XDG_CONFIG_HOME = '/tmp/xdg';
    expect(configDir()).toBe(path.join('/tmp/xdg', 'voice-gen'));
  });

  it('falls back to ~/.config when XDG not set', () => {
    process.env.HOME = '/Users/x';
    expect(configDir()).toBe(path.join('/Users/x', '.config', 'voice-gen'));
  });

  it('exposes named files', () => {
    process.env.HOME = '/Users/x';
    const p = paths();
    const root = path.join('/Users/x', '.config', 'voice-gen');
    expect(p.config).toBe(path.join(root, 'config.json'));
    expect(p.session).toBe(path.join(root, 'session.json'));
    expect(p.tasks).toBe(path.join(root, 'tasks.jsonl'));
    expect(p.batchDir).toBe(path.join(root, 'batch'));
    expect(p.history).toBe(path.join(root, 'history'));
  });
});
