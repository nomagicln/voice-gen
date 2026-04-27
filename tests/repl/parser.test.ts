import { describe, it, expect } from 'vitest';
import { parseCommand, ParseError } from '../../src/repl/parser';

describe('parseCommand', () => {
  it('rejects non-slash input', () => {
    expect(() => parseCommand('hello')).toThrow(ParseError);
  });

  it('parses bare command', () => {
    expect(parseCommand('/voices')).toEqual({ name: 'voices', positional: [], options: {} });
  });

  it('parses positional + options', () => {
    const r = parseCommand('/synth "今天天气真好" --voice myvoice -o out/h.mp3 --speed 1.1');
    expect(r.name).toBe('synth');
    expect(r.positional).toEqual(['今天天气真好']);
    expect(r.options.voice).toBe('myvoice');
    expect(r.options.o).toBe('out/h.mp3');
    expect(r.options.speed).toBe('1.1');
  });

  it('parses boolean flags', () => {
    const r = parseCommand('/batch --overwrite --continue-on-error');
    expect(r.options.overwrite).toBe(true);
    expect(r.options['continue-on-error']).toBe(true);
  });

  it('parses subcommand /batch resume', () => {
    const r = parseCommand('/batch resume 20260427-101010-abcd');
    expect(r.name).toBe('batch');
    expect(r.positional).toEqual(['resume', '20260427-101010-abcd']);
  });

  it('handles double-quoted values with spaces', () => {
    const r = parseCommand('/use voice "my voice"');
    expect(r.positional).toEqual(['voice', 'my voice']);
  });
});
