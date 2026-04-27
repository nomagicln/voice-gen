import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { atomicWrite } from '../../src/store/atomic';

const tmp = path.join(os.tmpdir(), `vg-atomic-${Date.now()}`);
fs.mkdirSync(tmp, { recursive: true });

describe('atomicWrite', () => {
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
  });

  it('creates file if missing', async () => {
    const p = path.join(tmp, 'a.json');
    await atomicWrite(p, '{"a":1}');
    expect(fs.readFileSync(p, 'utf8')).toBe('{"a":1}');
  });

  it('overwrites existing file atomically', async () => {
    const p = path.join(tmp, 'a.json');
    fs.writeFileSync(p, 'old');
    await atomicWrite(p, 'new');
    expect(fs.readFileSync(p, 'utf8')).toBe('new');
    expect(fs.existsSync(p + '.tmp')).toBe(false);
  });

  it('creates parent directories', async () => {
    const p = path.join(tmp, 'sub/dir/a.json');
    await atomicWrite(p, 'x');
    expect(fs.readFileSync(p, 'utf8')).toBe('x');
  });
});
