import { ParsedCommand } from './types.js';

export class ParseError extends Error {}

function tokenize(input: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '"' || c === "'") {
      const quote = c;
      i++;
      let buf = '';
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) { buf += input[i + 1]; i += 2; }
        else { buf += input[i++]; }
      }
      if (input[i] !== quote) throw new ParseError('未闭合的引号');
      i++;
      out.push(buf);
    } else {
      let buf = '';
      while (i < input.length && input[i] !== ' ' && input[i] !== '\t') {
        buf += input[i++];
      }
      out.push(buf);
    }
  }
  return out;
}

export function parseCommand(line: string): ParsedCommand {
  const trimmed = line.trim();
  if (!trimmed.startsWith('/')) throw new ParseError('命令必须以 / 开头');
  const tokens = tokenize(trimmed.slice(1));
  if (tokens.length === 0) throw new ParseError('空命令');

  const name = tokens.shift()!;
  const positional: string[] = [];
  const options: Record<string, string | boolean> = {};

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.startsWith('--')) {
      const key = t.slice(2);
      const next = tokens[i + 1];
      if (next === undefined || next.startsWith('--') || next.startsWith('-')) {
        options[key] = true;
      } else {
        options[key] = next; i++;
      }
    } else if (t.startsWith('-') && t.length > 1) {
      const key = t.slice(1);
      const next = tokens[i + 1];
      if (next === undefined || next.startsWith('-')) {
        options[key] = true;
      } else {
        options[key] = next; i++;
      }
    } else {
      positional.push(t);
    }
  }

  return { name, positional, options };
}
