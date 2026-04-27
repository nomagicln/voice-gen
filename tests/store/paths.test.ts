import { describe, it, expect, beforeEach } from 'vitest';
import { configDir, paths } from '../../src/store/paths';

describe('paths', () => {
  beforeEach(() => {
    delete process.env.XDG_CONFIG_HOME;
    delete process.env.HOME;
  });

  it('uses XDG_CONFIG_HOME when set', () => {
    process.env.XDG_CONFIG_HOME = '/tmp/xdg';
    expect(configDir()).toBe('/tmp/xdg/voice-gen');
  });

  it('falls back to ~/.config when XDG not set', () => {
    process.env.HOME = '/Users/x';
    expect(configDir()).toBe('/Users/x/.config/voice-gen');
  });

  it('exposes named files', () => {
    process.env.HOME = '/Users/x';
    const p = paths();
    expect(p.config).toBe('/Users/x/.config/voice-gen/config.json');
    expect(p.session).toBe('/Users/x/.config/voice-gen/session.json');
    expect(p.tasks).toBe('/Users/x/.config/voice-gen/tasks.jsonl');
    expect(p.batchDir).toBe('/Users/x/.config/voice-gen/batch');
    expect(p.history).toBe('/Users/x/.config/voice-gen/history');
  });
});
