import { describe, it, expect } from 'vitest';
import { buildT2APayload } from '../../src/repl/payload';

describe('buildT2APayload', () => {
  it('builds payload from session defaults + cli opts', () => {
    const p = buildT2APayload({
      session: { voice: 'myvoice', model: 'speech-2.8-hd', speed: 1.1 },
      text: '你好',
      opts: { format: 'mp3' },
    });
    expect(p.voice_setting.voice_id).toBe('myvoice');
    expect(p.model).toBe('speech-2.8-hd');
    expect(p.voice_setting.speed).toBe(1.1);
    expect(p.audio_setting?.format).toBe('mp3');
    expect(p.text).toBe('你好');
  });

  it('cli opts override session', () => {
    const p = buildT2APayload({
      session: { voice: 'myvoice', model: 'speech-2.8-hd' },
      text: 'x',
      opts: { voice: 'override', model: 'speech-2.8-turbo' },
    });
    expect(p.voice_setting.voice_id).toBe('override');
    expect(p.model).toBe('speech-2.8-turbo');
  });

  it('throws when no voice resolvable', () => {
    expect(() => buildT2APayload({ session: {}, text: 'x', opts: {} })).toThrow(/voice/);
  });
});
