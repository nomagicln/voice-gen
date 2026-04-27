# voice-gen TUI 重构实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把现有 commander 子命令式 CLI 重写为 `@opentui/react` 驱动的 REPL 风格 TUI（带 headless 通道），状态搬到 `~/.config/voice-gen/`，并切换到 TypeScript。

**Architecture:** 单进程 Node 应用。入口区分两种模式：带子命令直跑 headless；无参进 TUI（React + opentui）。TUI 是单列 REPL：Header / Scrollback / Prompt / Hint。命令解析层（`repl/parser` + `repl/commands/*`）输出 React block，TaskProvider 集中管理任务生命周期与持久化（atomic-write 到 `~/.config/voice-gen/`）。API 层从现有 `src/minimax.js` 移植到 TS 并按 endpoint 拆分。

**Tech Stack:** TypeScript / Node 20+ / `@opentui/react` / `@opentui/core` / `tsx`（dev runner）/ `vitest`（测试）/ `commander`（headless 子命令）/ `dotenv`（迁移期，仅一次性读 `.env`）/ ffmpeg（外部，已存在）。

---

## File Structure

新结构（执行计划完成后）：

```
src/
  index.ts                     # 入口：分流 headless / TUI
  store/                       # 持久化层（独立于 React，可单测）
    paths.ts                   # XDG 路径解析
    config.ts                  # config.json 读写 + .env 迁移
    session.ts                 # session.json 读写
    tasks.ts                   # tasks.jsonl append / read / aggregate
    batch.ts                   # batch/<id>.json 读写
    history.ts                 # REPL 命令历史
    atomic.ts                  # atomic-write 工具
  api/
    client.ts                  # fetch 封装（auth header / base url / 错误归一化）
    files.ts                   # uploadFile / downloadFileContent
    voice.ts                   # cloneVoice / listVoices
    t2a.ts                     # createT2ATask / queryT2ATask / waitForTask
  audio/
    record.ts                  # ffmpeg 录音（从 src/record.js 移植）
    devices.ts                 # listDevices
  repl/
    parser.ts                  # 输入字符串 → {cmd, args, opts}
    types.ts                   # ParsedCommand / BlockResult / Ctx 等共享类型
    completion.ts              # Tab 补全
    commands/
      index.ts                 # 命令注册表
      synth.ts batch.ts record.ts clone.ts voices.ts tasks.ts
      use.ts show.ts help.ts auth.ts resume.ts quit.ts clear.ts history.ts
  app/
    App.tsx                    # 顶层布局
    providers/
      ConfigProvider.tsx
      SessionProvider.tsx
      TaskProvider.tsx
    layout/
      Header.tsx
      ResumeBanner.tsx
      Scrollback.tsx
      Prompt.tsx
      Hint.tsx
    blocks/
      CommandEcho.tsx
      VoicesTable.tsx
      TasksTable.tsx
      SynthCard.tsx
      BatchCard.tsx
      RecordCard.tsx
      TextBlock.tsx
      ErrorBlock.tsx
    theme.ts                   # 配色常量
  bin/
    headless.ts                # CLI 子命令分发（commander）
tests/
  store/*.test.ts
  api/*.test.ts
  repl/*.test.ts
  app/blocks/*.test.tsx
docs/
  superpowers/
    specs/2026-04-27-voice-gen-tui-design.md
    plans/2026-04-27-voice-gen-tui-implementation.md
```

旧文件最终被删除：`src/cli.js` `src/minimax.js` `src/record.js` `src/tasks.js` `synth.example.json`（保留为 JSON 模板用法已过时；批量仍读 `input/*.json`，模板文档化到 README）。

---

## Task 0: TypeScript 工程基线

**Files:**
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Modify: `package.json`
- Create: `.gitignore`（追加项）

- [ ] **Step 1: 切换到 TypeScript + 新依赖**

修改 `package.json`：

```json
{
  "name": "voice-gen",
  "version": "0.2.0",
  "private": true,
  "type": "module",
  "bin": {
    "voice-gen": "dist/index.js"
  },
  "scripts": {
    "dev": "tsx src/index.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/index.js",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@opentui/core": "^0.1.105",
    "@opentui/react": "^0.1.105",
    "commander": "^12.1.0",
    "react": "^18.3.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "@types/react": "^18.3.0",
    "tsx": "^4.0.0",
    "typescript": "^5.4.0",
    "vitest": "^1.5.0"
  },
  "engines": {
    "node": ">=20"
  }
}
```

创建 `tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "noImplicitAny": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "jsx": "react-jsx",
    "declaration": false,
    "sourceMap": true
  },
  "include": ["src/**/*"]
}
```

创建 `vitest.config.ts`：

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'node',
  },
});
```

追加到 `.gitignore`：

```
dist/
node_modules/
.env
samples/
output/
input/
*.log
.DS_Store
```

- [ ] **Step 2: 安装依赖并验证编译通过**

Run:
```bash
npm install
npx tsc --noEmit
```

Expected: `npm install` 成功，`tsc --noEmit` 因无源文件且未生成 `src/` 退出 0（或报 `error TS18003: No inputs were found`，此为正常，下一任务起即修复）。

- [ ] **Step 3: 把旧 JS 入口落成"挡板"，避免误用**

把 `src/cli.js` 重命名为 `src/cli.legacy.js`（先用 `git mv` 或 `mv`，文件内容暂不动）；同时在 `src/cli.legacy.js` 顶部加一行：

```js
console.error('[voice-gen] 0.1.x CLI 已废弃。请使用 npm run dev / npm run build && voice-gen。');
process.exit(2);
```

旧的 `src/minimax.js` `src/record.js` `src/tasks.js` 暂保留作为移植参考。

- [ ] **Step 4: Commit**

```bash
git init 2>/dev/null || true
git add -A
git commit -m "chore: bootstrap typescript toolchain and stub legacy entry"
```

---

## Task 1: store/paths.ts — XDG 路径解析

**Files:**
- Create: `src/store/paths.ts`
- Test: `tests/store/paths.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/store/paths.test.ts`：

```ts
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/paths.test.ts`
Expected: FAIL `Cannot find module '../../src/store/paths'`

- [ ] **Step 3: 实现**

`src/store/paths.ts`：

```ts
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
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/paths.test.ts`
Expected: PASS 3/3

- [ ] **Step 5: Commit**

```bash
git add src/store/paths.ts tests/store/paths.test.ts
git commit -m "feat(store): xdg-aware config paths"
```

---

## Task 2: store/atomic.ts — 原子写

**Files:**
- Create: `src/store/atomic.ts`
- Test: `tests/store/atomic.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/atomic.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
import fs from 'node:fs';
import path from 'node:path';

export async function atomicWrite(filePath: string, data: string | Buffer): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp';
  await fs.promises.writeFile(tmp, data);
  await fs.promises.rename(tmp, filePath);
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/atomic.test.ts`
Expected: PASS 3/3.

- [ ] **Step 5: Commit**

```bash
git add src/store/atomic.ts tests/store/atomic.test.ts
git commit -m "feat(store): atomic file write via tmp+rename"
```

---

## Task 3: store/config.ts — 配置 + .env 迁移

**Files:**
- Create: `src/store/config.ts`
- Test: `tests/store/config.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadConfig, saveConfig, migrateDotEnv } from '../../src/store/config';

const home = path.join(os.tmpdir(), `vg-cfg-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('config', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('returns empty config when file missing', async () => {
    const c = await loadConfig();
    expect(c).toEqual({});
  });

  it('saves and reloads config', async () => {
    await saveConfig({ apiKey: 'sk-x', baseUrl: 'https://api.minimaxi.com' });
    const c = await loadConfig();
    expect(c.apiKey).toBe('sk-x');
    expect(c.baseUrl).toBe('https://api.minimaxi.com');
  });

  it('migrates .env when present and config absent', async () => {
    const repoDir = path.join(home, 'repo');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.env'),
      'MINIMAX_API_KEY=sk-from-env\nMINIMAX_BASE_URL=https://api.minimaxi.com\n'
    );
    const result = await migrateDotEnv(repoDir);
    expect(result.migrated).toBe(true);
    const c = await loadConfig();
    expect(c.apiKey).toBe('sk-from-env');
  });

  it('migration is no-op when config already exists', async () => {
    await saveConfig({ apiKey: 'sk-existing' });
    const repoDir = path.join(home, 'repo2');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(path.join(repoDir, '.env'), 'MINIMAX_API_KEY=sk-other\n');
    const result = await migrateDotEnv(repoDir);
    expect(result.migrated).toBe(false);
    const c = await loadConfig();
    expect(c.apiKey).toBe('sk-existing');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/config.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';
import { atomicWrite } from './atomic.js';

export interface AppConfig {
  apiKey?: string;
  baseUrl?: string;
}

export async function loadConfig(): Promise<AppConfig> {
  const p = paths().config;
  if (!fs.existsSync(p)) return {};
  const raw = await fs.promises.readFile(p, 'utf8');
  try {
    return JSON.parse(raw) as AppConfig;
  } catch {
    return {};
  }
}

export async function saveConfig(c: AppConfig): Promise<void> {
  await atomicWrite(paths().config, JSON.stringify(c, null, 2) + '\n');
}

function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

export async function migrateDotEnv(repoDir: string): Promise<{ migrated: boolean; reason?: string }> {
  const envPath = path.join(repoDir, '.env');
  if (!fs.existsSync(envPath)) return { migrated: false, reason: 'no .env' };
  const existing = await loadConfig();
  if (existing.apiKey) return { migrated: false, reason: 'config exists' };
  const env = parseDotEnv(await fs.promises.readFile(envPath, 'utf8'));
  const apiKey = env.MINIMAX_API_KEY;
  if (!apiKey || apiKey === 'replace_me') return { migrated: false, reason: 'no api key' };
  await saveConfig({
    apiKey,
    baseUrl: env.MINIMAX_BASE_URL || 'https://api.minimaxi.com',
  });
  return { migrated: true };
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/config.test.ts`
Expected: PASS 4/4.

- [ ] **Step 5: Commit**

```bash
git add src/store/config.ts tests/store/config.test.ts
git commit -m "feat(store): config load/save and .env migration"
```

---

## Task 4: store/session.ts — 会话默认值

**Files:**
- Create: `src/store/session.ts`
- Test: `tests/store/session.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadSession, setSessionKey, unsetSessionKey } from '../../src/store/session';

const home = path.join(os.tmpdir(), `vg-sess-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('session', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('returns empty session when missing', async () => {
    expect(await loadSession()).toEqual({});
  });

  it('setSessionKey persists value', async () => {
    await setSessionKey('voice', 'myvoice001');
    expect((await loadSession()).voice).toBe('myvoice001');
  });

  it('setSessionKey overwrites previous', async () => {
    await setSessionKey('voice', 'a');
    await setSessionKey('voice', 'b');
    expect((await loadSession()).voice).toBe('b');
  });

  it('unsetSessionKey removes key', async () => {
    await setSessionKey('voice', 'a');
    await unsetSessionKey('voice');
    expect((await loadSession()).voice).toBeUndefined();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/session.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
import fs from 'node:fs';
import { paths } from './paths.js';
import { atomicWrite } from './atomic.js';

export interface Session {
  voice?: string;
  model?: string;
  speed?: number;
  format?: 'mp3' | 'flac' | 'pcm';
  emotion?: string;
  language?: string;
}

export type SessionKey = keyof Session;

export async function loadSession(): Promise<Session> {
  const p = paths().session;
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(await fs.promises.readFile(p, 'utf8')) as Session;
  } catch {
    return {};
  }
}

async function saveSession(s: Session): Promise<void> {
  await atomicWrite(paths().session, JSON.stringify(s, null, 2) + '\n');
}

export async function setSessionKey<K extends SessionKey>(k: K, v: Session[K]): Promise<void> {
  const s = await loadSession();
  s[k] = v;
  await saveSession(s);
}

export async function unsetSessionKey(k: SessionKey): Promise<void> {
  const s = await loadSession();
  delete s[k];
  await saveSession(s);
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/session.test.ts`
Expected: PASS 4/4.

- [ ] **Step 5: Commit**

```bash
git add src/store/session.ts tests/store/session.test.ts
git commit -m "feat(store): session defaults persistence"
```

---

## Task 5: store/tasks.ts — 任务事件流（移植 + 增强）

**Files:**
- Create: `src/store/tasks.ts`
- Test: `tests/store/tasks.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  appendTaskEvent, readTaskEvents, aggregateTasks, listUnfinishedRecent,
  TaskEvent,
} from '../../src/store/tasks';

const home = path.join(os.tmpdir(), `vg-tasks-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('tasks store', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('append + read round-trip', async () => {
    await appendTaskEvent({ event: 'create', task_id: '1', status: 'submitted' });
    const ev = await readTaskEvents();
    expect(ev.length).toBe(1);
    expect(ev[0].task_id).toBe('1');
    expect(ev[0].ts).toBeDefined();
  });

  it('aggregate latest non-empty wins', async () => {
    await appendTaskEvent({ event: 'create', task_id: '1', status: 'submitted', voice_id: 'v1' });
    await appendTaskEvent({ event: 'wait', task_id: '1', status: 'success' });
    const agg = aggregateTasks(await readTaskEvents());
    expect(agg.length).toBe(1);
    expect(agg[0].status).toBe('success');
    expect(agg[0].voice_id).toBe('v1');
  });

  it('listUnfinishedRecent returns processing within 9h window', async () => {
    const recent = new Date(Date.now() - 60_000).toISOString();
    const stale = new Date(Date.now() - 10 * 3600_000).toISOString();
    await appendTaskEvent({ event: 'create', task_id: 'r', status: 'processing', ts: recent } as TaskEvent);
    await appendTaskEvent({ event: 'create', task_id: 's', status: 'processing', ts: stale } as TaskEvent);
    const out = await listUnfinishedRecent();
    expect(out.map((t) => t.task_id)).toEqual(['r']);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/tasks.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';

export type TaskStatus =
  | 'submitted' | 'processing' | 'polling'
  | 'success' | 'failed' | 'expired'
  | 'downloaded' | 'abandoned';

export interface TaskEvent {
  ts?: string;
  event: 'create' | 'query' | 'wait' | 'download' | 'abandon';
  task_id?: string;
  file_id?: string | number;
  voice_id?: string;
  model?: string;
  status?: TaskStatus | string;
  text_preview?: string;
  output?: string;
  bytes?: number;
  source?: string;
  usage_characters?: number;
  error?: string;
}

export interface AggregatedTask extends TaskEvent {
  task_id: string;
  first_ts: string;
  last_ts: string;
  history: { ts?: string; event: string; status?: string }[];
}

export async function appendTaskEvent(ev: TaskEvent): Promise<void> {
  const p = paths().tasks;
  await fs.promises.mkdir(path.dirname(p), { recursive: true });
  const line = JSON.stringify({ ts: ev.ts || new Date().toISOString(), ...ev }) + '\n';
  await fs.promises.appendFile(p, line, 'utf8');
}

export async function readTaskEvents(): Promise<TaskEvent[]> {
  const p = paths().tasks;
  if (!fs.existsSync(p)) return [];
  const text = await fs.promises.readFile(p, 'utf8');
  const out: TaskEvent[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try { out.push(JSON.parse(line)); } catch {}
  }
  return out;
}

export function aggregateTasks(events: TaskEvent[]): AggregatedTask[] {
  const byId = new Map<string, AggregatedTask>();
  for (const ev of events) {
    if (!ev.task_id) continue;
    const id = String(ev.task_id);
    const cur: AggregatedTask = byId.get(id) || {
      event: 'create', task_id: id, first_ts: '', last_ts: '', history: [],
    };
    for (const [k, v] of Object.entries(ev)) {
      if (v === undefined || v === null || v === '') continue;
      if (k === 'ts') {
        cur.first_ts = cur.first_ts || (v as string);
        cur.last_ts = v as string;
      } else {
        (cur as Record<string, unknown>)[k] = v;
      }
    }
    cur.history.push({ ts: ev.ts, event: ev.event, status: ev.status });
    byId.set(id, cur);
  }
  return [...byId.values()].sort((a, b) => (a.first_ts < b.first_ts ? 1 : -1));
}

const NINE_HOURS_MS = 9 * 3600 * 1000;
const UNFINISHED = new Set(['submitted', 'processing', 'polling']);

export async function listUnfinishedRecent(): Promise<AggregatedTask[]> {
  const all = aggregateTasks(await readTaskEvents());
  const cutoff = Date.now() - NINE_HOURS_MS;
  return all.filter((t) => {
    if (!UNFINISHED.has(String(t.status || ''))) return false;
    const ts = t.last_ts || t.first_ts;
    return ts && new Date(ts).getTime() >= cutoff;
  });
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/tasks.test.ts`
Expected: PASS 3/3.

- [ ] **Step 5: Commit**

```bash
git add src/store/tasks.ts tests/store/tasks.test.ts
git commit -m "feat(store): tasks event log + aggregate + recent-unfinished filter"
```

---

## Task 6: store/batch.ts — 批量持久化

**Files:**
- Create: `src/store/batch.ts`
- Test: `tests/store/batch.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  saveBatch, loadBatch, listOpenBatches, deleteBatch,
  BatchState,
} from '../../src/store/batch';

const home = path.join(os.tmpdir(), `vg-batch-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

const sample: BatchState = {
  id: 'b1',
  started_at: new Date().toISOString(),
  inputDir: '/tmp/in',
  outputDir: '/tmp/out',
  voice: 'myvoice',
  items: [
    { input: 'a.json', output: 'a.mp3', status: 'pending' },
    { input: 'b.json', output: 'b.mp3', status: 'success' },
  ],
};

describe('batch store', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('save + load round trip', async () => {
    await saveBatch(sample);
    const loaded = await loadBatch('b1');
    expect(loaded?.items.length).toBe(2);
    expect(loaded?.voice).toBe('myvoice');
  });

  it('listOpenBatches returns saved ids', async () => {
    await saveBatch(sample);
    const ids = await listOpenBatches();
    expect(ids).toContain('b1');
  });

  it('deleteBatch removes file', async () => {
    await saveBatch(sample);
    await deleteBatch('b1');
    expect(await loadBatch('b1')).toBeNull();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/batch.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';
import { atomicWrite } from './atomic.js';

export type BatchItemStatus =
  | 'pending' | 'submitted' | 'processing' | 'polling'
  | 'success' | 'failed' | 'abandoned' | 'skipped';

export interface BatchItem {
  input: string;
  output: string;
  status: BatchItemStatus;
  task_id?: string;
  file_id?: string | number;
  bytes?: number;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface BatchState {
  id: string;
  started_at: string;
  finished_at?: string;
  inputDir: string;
  outputDir: string;
  voice?: string;
  model?: string;
  concurrency?: number;
  overwrite?: boolean;
  continueOnError?: boolean;
  items: BatchItem[];
}

function batchPath(id: string): string {
  return path.join(paths().batchDir, `${id}.json`);
}

export async function saveBatch(b: BatchState): Promise<void> {
  await atomicWrite(batchPath(b.id), JSON.stringify(b, null, 2) + '\n');
}

export async function loadBatch(id: string): Promise<BatchState | null> {
  const p = batchPath(id);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(await fs.promises.readFile(p, 'utf8')) as BatchState;
  } catch {
    return null;
  }
}

export async function listOpenBatches(): Promise<string[]> {
  const dir = paths().batchDir;
  if (!fs.existsSync(dir)) return [];
  return (await fs.promises.readdir(dir))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''));
}

export async function deleteBatch(id: string): Promise<void> {
  const p = batchPath(id);
  if (fs.existsSync(p)) await fs.promises.unlink(p);
}

export function newBatchId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${Math.random().toString(36).slice(2, 6)}`;
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/batch.test.ts`
Expected: PASS 3/3.

- [ ] **Step 5: Commit**

```bash
git add src/store/batch.ts tests/store/batch.test.ts
git commit -m "feat(store): batch state persistence"
```

---

## Task 7: store/history.ts — REPL 命令历史

**Files:**
- Create: `src/store/history.ts`
- Test: `tests/store/history.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { appendHistory, readHistory } from '../../src/store/history';

const home = path.join(os.tmpdir(), `vg-hist-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('history', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('returns empty when missing', async () => {
    expect(await readHistory()).toEqual([]);
  });

  it('appends and reads in order', async () => {
    await appendHistory('/help');
    await appendHistory('/voices');
    expect(await readHistory()).toEqual(['/help', '/voices']);
  });

  it('skips dup of last line', async () => {
    await appendHistory('/voices');
    await appendHistory('/voices');
    expect(await readHistory()).toEqual(['/voices']);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/store/history.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';

const MAX_LINES = 1000;

export async function readHistory(): Promise<string[]> {
  const p = paths().history;
  if (!fs.existsSync(p)) return [];
  const text = await fs.promises.readFile(p, 'utf8');
  return text.split('\n').filter(Boolean);
}

export async function appendHistory(line: string): Promise<void> {
  const trimmed = line.trim();
  if (!trimmed) return;
  const cur = await readHistory();
  if (cur.length > 0 && cur[cur.length - 1] === trimmed) return;
  cur.push(trimmed);
  const trimmedHistory = cur.slice(-MAX_LINES);
  const p = paths().history;
  await fs.promises.mkdir(path.dirname(p), { recursive: true });
  await fs.promises.writeFile(p, trimmedHistory.join('\n') + '\n', 'utf8');
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/store/history.test.ts`
Expected: PASS 3/3.

- [ ] **Step 5: Commit**

```bash
git add src/store/history.ts tests/store/history.test.ts
git commit -m "feat(store): repl history persistence"
```

---

## Task 8: api/client.ts — fetch 封装

**Files:**
- Create: `src/api/client.ts`
- Test: `tests/api/client.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ApiClient, ApiError } from '../../src/api/client';

describe('ApiClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('throws ApiError when api key missing', async () => {
    const client = new ApiClient({ apiKey: '', baseUrl: 'https://api.minimaxi.com' });
    await expect(client.get('/v1/get_voice')).rejects.toBeInstanceOf(ApiError);
  });

  it('attaches Authorization header', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new ApiClient({ apiKey: 'sk-x', baseUrl: 'https://api.minimaxi.com' });
    await client.get('/v1/get_voice');
    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-x');
  });

  it('throws ApiError on http 500', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('oops', { status: 500, statusText: 'ISE' })));
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    await expect(client.get('/x')).rejects.toMatchObject({ status: 500 });
  });

  it('throws ApiError when base_resp.status_code != 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ base_resp: { status_code: 1004, status_msg: 'auth failed' } }),
      { status: 200 }
    )));
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    await expect(client.get('/x')).rejects.toMatchObject({ providerCode: 1004 });
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/api/client.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现**

```ts
export class ApiError extends Error {
  status?: number;
  providerCode?: number;
  body?: string;
  constructor(message: string, opts?: { status?: number; providerCode?: number; body?: string }) {
    super(message);
    this.name = 'ApiError';
    this.status = opts?.status;
    this.providerCode = opts?.providerCode;
    this.body = opts?.body;
  }
}

export interface ApiClientOptions {
  apiKey: string;
  baseUrl: string;
}

export interface RequestOptions {
  body?: BodyInit | null;
  headers?: Record<string, string>;
  query?: Record<string, string | number | undefined | null>;
  raw?: boolean;
  signal?: AbortSignal;
}

export class ApiClient {
  constructor(private opts: ApiClientOptions) {}

  private buildUrl(p: string, query?: RequestOptions['query']): string {
    const url = new URL(this.opts.baseUrl.replace(/\/$/, '') + p);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      }
    }
    return url.toString();
  }

  async request(method: string, p: string, ro: RequestOptions = {}): Promise<unknown> {
    if (!this.opts.apiKey) {
      throw new ApiError('MINIMAX_API_KEY 未配置；用 /auth set --api-key … 或 voice-gen auth set 设置');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.opts.apiKey}`,
      ...(ro.headers || {}),
    };
    const res = await fetch(this.buildUrl(p, ro.query), {
      method, headers, body: ro.body, signal: ro.signal,
    });
    if (ro.raw) return res;

    const text = await res.text();
    let json: unknown = null;
    try { json = JSON.parse(text); } catch {}

    if (!res.ok) {
      throw new ApiError(`HTTP ${res.status} ${res.statusText}`, {
        status: res.status, body: text.slice(0, 500),
      });
    }
    if (json && typeof json === 'object' && 'base_resp' in json) {
      const base = (json as { base_resp?: { status_code?: number; status_msg?: string } }).base_resp;
      if (base && base.status_code !== 0) {
        throw new ApiError(`MiniMax error ${base.status_code}: ${base.status_msg || 'unknown'}`, {
          providerCode: base.status_code, body: text.slice(0, 500),
        });
      }
    }
    return json ?? text;
  }

  get(p: string, ro: RequestOptions = {}): Promise<unknown> {
    return this.request('GET', p, ro);
  }
  post(p: string, ro: RequestOptions = {}): Promise<unknown> {
    return this.request('POST', p, ro);
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/api/client.test.ts`
Expected: PASS 4/4.

- [ ] **Step 5: Commit**

```bash
git add src/api/client.ts tests/api/client.test.ts
git commit -m "feat(api): ApiClient with auth + error normalization"
```

---

## Task 9: api/files.ts + api/voice.ts + api/t2a.ts — 端点封装（移植）

**Files:**
- Create: `src/api/files.ts`
- Create: `src/api/voice.ts`
- Create: `src/api/t2a.ts`
- Test: `tests/api/endpoints.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, vi } from 'vitest';
import { ApiClient } from '../../src/api/client';
import * as voice from '../../src/api/voice';
import * as t2a from '../../src/api/t2a';

describe('voice endpoints', () => {
  it('listVoices posts to /v1/get_voice', async () => {
    const post = vi.fn(async () => ({ system_voice: [], voice_cloning: [] }));
    const client = { post } as unknown as ApiClient;
    await voice.listVoices(client, 'all');
    expect(post.mock.calls[0][0]).toBe('/v1/get_voice');
  });
});

describe('t2a endpoints', () => {
  it('createT2ATask requires voice_id', async () => {
    const post = vi.fn(async () => ({}));
    const client = { post } as unknown as ApiClient;
    await expect(t2a.createT2ATask(client, { model: 'speech-2.8-hd', text: 'hi' } as any))
      .rejects.toThrow(/voice_id/);
  });

  it('createT2ATask posts to /v1/t2a_async_v2', async () => {
    const post = vi.fn(async () => ({ task_id: '1', file_id: '2' }));
    const client = { post } as unknown as ApiClient;
    await t2a.createT2ATask(client, {
      model: 'speech-2.8-hd', text: 'hi', voice_setting: { voice_id: 'v' },
    });
    expect(post.mock.calls[0][0]).toBe('/v1/t2a_async_v2');
  });

  it('queryT2ATask GETs /v1/query/t2a_async_query_v2 with task_id', async () => {
    const get = vi.fn(async () => ({ status: 'success', file_id: '2' }));
    const client = { get } as unknown as ApiClient;
    await t2a.queryT2ATask(client, '95157322');
    expect(get.mock.calls[0][0]).toBe('/v1/query/t2a_async_query_v2');
    expect(get.mock.calls[0][1].query.task_id).toBe('95157322');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/api/endpoints.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 files.ts**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { ApiClient } from './client.js';

export interface UploadedFile {
  file_id: string | number;
  bytes: number;
  filename?: string;
}

export async function uploadFile(client: ApiClient, filePath: string, purpose: string): Promise<UploadedFile> {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) throw new Error(`文件不存在: ${abs}`);
  const fd = new FormData();
  fd.append('purpose', purpose);
  const buf = await fs.promises.readFile(abs);
  fd.append('file', new Blob([buf]), path.basename(abs));
  const res = (await client.post('/v1/files/upload', { body: fd })) as { file?: UploadedFile };
  if (!res?.file?.file_id) throw new Error(`上传响应缺少 file.file_id: ${JSON.stringify(res)}`);
  return res.file;
}

export async function downloadFileContent(
  client: ApiClient, fileId: string | number, outputPath: string,
): Promise<{ path: string; bytes: number }> {
  const res = (await client.get('/v1/files/retrieve_content', {
    query: { file_id: String(fileId) }, raw: true,
  })) as Response;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`下载失败 HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.promises.writeFile(outputPath, buf);
  return { path: outputPath, bytes: buf.length };
}
```

- [ ] **Step 4: 实现 voice.ts**

```ts
import { ApiClient } from './client.js';

export type VoiceType = 'all' | 'system_voice' | 'voice_cloning' | 'voice_generation';

export interface VoiceEntry {
  voice_id: string;
  voice_name?: string;
  description?: string[];
  created_time?: string;
}

export interface ListVoicesResponse {
  system_voice?: VoiceEntry[];
  voice_cloning?: VoiceEntry[];
  voice_generation?: VoiceEntry[];
}

export async function listVoices(client: ApiClient, type: VoiceType = 'all'): Promise<ListVoicesResponse> {
  return (await client.post('/v1/get_voice', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice_type: type }),
  })) as ListVoicesResponse;
}

export interface CloneVoiceArgs {
  fileId: string | number;
  voiceId: string;
  model?: string;
  previewText?: string;
  noiseReduction?: boolean;
  volumeNormalization?: boolean;
}

export interface CloneVoiceResponse {
  voice_id?: string;
  demo_audio?: string;
  [k: string]: unknown;
}

export async function cloneVoice(client: ApiClient, args: CloneVoiceArgs): Promise<CloneVoiceResponse> {
  const payload: Record<string, unknown> = {
    file_id: Number(args.fileId),
    voice_id: args.voiceId,
    need_noise_reduction: args.noiseReduction !== false,
    need_volume_normalization: args.volumeNormalization !== false,
  };
  if (args.previewText) {
    payload.text = args.previewText;
    payload.model = args.model || 'speech-2.8-hd';
  }
  return (await client.post('/v1/voice_clone', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })) as CloneVoiceResponse;
}
```

- [ ] **Step 5: 实现 t2a.ts**

```ts
import { ApiClient } from './client.js';

export interface T2APayload {
  model: string;
  language_boost?: string;
  text?: string;
  text_file_id?: number;
  voice_setting: { voice_id: string; speed?: number; vol?: number; pitch?: number; emotion?: string };
  audio_setting?: { format?: string; audio_sample_rate?: number; bitrate?: number; channel?: number };
}

export interface T2ACreateResponse {
  task_id: string;
  file_id: string;
  usage_characters: number;
  base_resp?: { status_code: number; status_msg: string };
}

export interface T2AQueryResponse {
  task_id: string;
  status: string;
  file_id?: string;
  base_resp?: { status_code: number; status_msg: string };
}

export async function createT2ATask(client: ApiClient, payload: T2APayload): Promise<T2ACreateResponse> {
  if (!payload || typeof payload !== 'object') throw new Error('createT2ATask 需要 payload 对象');
  if (!payload.model) throw new Error('payload.model 必填');
  if (!payload.voice_setting?.voice_id) throw new Error('payload.voice_setting.voice_id 必填');
  if (payload.text == null && payload.text_file_id == null) {
    throw new Error('payload 需要 text 或 text_file_id');
  }
  return (await client.post('/v1/t2a_async_v2', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })) as T2ACreateResponse;
}

export async function queryT2ATask(client: ApiClient, taskId: string): Promise<T2AQueryResponse> {
  return (await client.get('/v1/query/t2a_async_query_v2', {
    query: { task_id: taskId },
  })) as T2AQueryResponse;
}

export interface WaitOptions {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onTick?: (r: T2AQueryResponse) => void;
}

export async function waitForTask(
  client: ApiClient, taskId: string, opts: WaitOptions = {},
): Promise<T2AQueryResponse> {
  const interval = opts.intervalMs ?? 2000;
  const timeout = opts.timeoutMs ?? 10 * 60 * 1000;
  const start = Date.now();
  while (true) {
    if (opts.signal?.aborted) throw new Error('abort');
    const r = await queryT2ATask(client, taskId);
    opts.onTick?.(r);
    const s = String(r.status || '').toLowerCase();
    if (s === 'success') return r;
    if (s === 'failed' || s === 'expired') {
      throw new Error(`任务 ${taskId} ${r.status}: ${JSON.stringify(r)}`);
    }
    if (Date.now() - start > timeout) throw new Error(`任务 ${taskId} 等待超时`);
    await new Promise((res) => setTimeout(res, interval));
  }
}
```

- [ ] **Step 6: 跑测试确认通过**

Run: `npx vitest run tests/api/endpoints.test.ts`
Expected: PASS 4/4.

- [ ] **Step 7: Commit**

```bash
git add src/api/files.ts src/api/voice.ts src/api/t2a.ts tests/api/endpoints.test.ts
git commit -m "feat(api): files / voice / t2a endpoint wrappers"
```

---

## Task 10: audio/devices.ts + audio/record.ts — 录音模块（移植）

**Files:**
- Create: `src/audio/devices.ts`
- Create: `src/audio/record.ts`
- Test: `tests/audio/parse-devices.test.ts`

- [ ] **Step 1: 写失败测试（仅设备列表解析，可纯逻辑测）**

```ts
import { describe, it, expect } from 'vitest';
import { parseDeviceList } from '../../src/audio/devices';

describe('parseDeviceList', () => {
  it('parses ffmpeg avfoundation listing', () => {
    const sample = `
[AVFoundation indev @ 0x7] AVFoundation video devices:
[AVFoundation indev @ 0x7] [0] FaceTime HD Camera
[AVFoundation indev @ 0x7] AVFoundation audio devices:
[AVFoundation indev @ 0x7] [0] MacBook Pro Microphone
[AVFoundation indev @ 0x7] [1] External USB Mic
`;
    const r = parseDeviceList(sample);
    expect(r.video).toEqual([{ index: 0, name: 'FaceTime HD Camera' }]);
    expect(r.audio.map((d) => d.name)).toEqual(['MacBook Pro Microphone', 'External USB Mic']);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/audio/parse-devices.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 devices.ts**

```ts
import { spawn } from 'node:child_process';

export interface Device { index: number; name: string }
export interface DeviceList { audio: Device[]; video: Device[] }

export function parseDeviceList(text: string): DeviceList {
  const audio: Device[] = [];
  const video: Device[] = [];
  let mode: 'audio' | 'video' | null = null;
  for (const line of text.split('\n')) {
    if (/AVFoundation video devices/i.test(line)) { mode = 'video'; continue; }
    if (/AVFoundation audio devices/i.test(line)) { mode = 'audio'; continue; }
    const m = line.match(/\[(\d+)\]\s+(.*?)\s*$/);
    if (m && mode) {
      (mode === 'audio' ? audio : video).push({ index: Number(m[1]), name: m[2].trim() });
    }
  }
  return { audio, video };
}

export async function listDevices(): Promise<DeviceList> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', '']);
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d.toString(); });
    proc.on('close', () => resolve(parseDeviceList(buf)));
  });
}
```

- [ ] **Step 4: 实现 record.ts**

```ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface RecordArgs {
  output: string;
  durationSec?: number;
  deviceIndex?: number;
  sampleRate?: number;
  channels?: number;
  signal?: AbortSignal;
  onProgress?: (sec: number) => void;
}

export interface RecordResult { path: string; bytes: number; durationRequested: number }

export async function record(args: RecordArgs): Promise<RecordResult> {
  const {
    output, durationSec = 60, deviceIndex = 0,
    sampleRate = 44100, channels = 1, signal, onProgress,
  } = args;
  const abs = path.resolve(output);
  await fs.promises.mkdir(path.dirname(abs), { recursive: true });
  if (fs.existsSync(abs)) await fs.promises.unlink(abs);

  const ffArgs = [
    '-hide_banner', '-loglevel', 'warning',
    '-f', 'avfoundation', '-i', `:${deviceIndex}`,
    '-ac', String(channels), '-ar', String(sampleRate),
    '-t', String(durationSec), abs,
  ];

  return new Promise<RecordResult>((resolve, reject) => {
    const proc = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    const start = Date.now();
    const tick = setInterval(() => {
      onProgress?.(Math.min(durationSec, (Date.now() - start) / 1000));
    }, 250);
    const onAbort = () => { try { proc.stdin.write('q'); } catch {} };
    signal?.addEventListener('abort', onAbort);

    proc.on('close', (code) => {
      clearInterval(tick);
      signal?.removeEventListener('abort', onAbort);
      if (code === 0 || code === 255) {
        if (!fs.existsSync(abs)) return reject(new Error('ffmpeg 未生成文件'));
        const stat = fs.statSync(abs);
        resolve({ path: abs, bytes: stat.size, durationRequested: durationSec });
      } else {
        reject(new Error(`ffmpeg 退出码 ${code}`));
      }
    });
    proc.on('error', reject);
  });
}
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npx vitest run tests/audio/parse-devices.test.ts`
Expected: PASS 1/1.

- [ ] **Step 6: Commit**

```bash
git add src/audio/devices.ts src/audio/record.ts tests/audio/parse-devices.test.ts
git commit -m "feat(audio): port ffmpeg device listing and recorder, abort-aware"
```

---

## Task 11: repl/parser.ts — 命令解析

**Files:**
- Create: `src/repl/types.ts`
- Create: `src/repl/parser.ts`
- Test: `tests/repl/parser.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/repl/parser.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 types.ts**

```ts
export interface ParsedCommand {
  name: string;
  positional: string[];
  options: Record<string, string | boolean>;
}
```

- [ ] **Step 4: 实现 parser.ts**

```ts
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
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npx vitest run tests/repl/parser.test.ts`
Expected: PASS 6/6.

- [ ] **Step 6: Commit**

```bash
git add src/repl/types.ts src/repl/parser.ts tests/repl/parser.test.ts
git commit -m "feat(repl): slash-command parser with quotes and short/long flags"
```

---

## Task 12: repl/commands/index.ts + 命令骨架

**Files:**
- Create: `src/repl/commands/index.ts`
- Create: `src/repl/commands/help.ts`
- Create: `src/repl/commands/quit.ts`
- Create: `src/repl/commands/clear.ts`
- Create: `src/repl/commands/history.ts`

每个命令模块导出 `{ name, summary, run(ctx, parsed) → Promise<BlockSpec> }`，由 `repl/commands/index.ts` 装载。这一步只搭骨架与三个最简单命令，让命令注册表能跑起来；其余命令在后续 task 里实现。

- [ ] **Step 1: 定义 BlockSpec / RunCtx 类型**

追加到 `src/repl/types.ts`：

```ts
export type BlockSpec =
  | { kind: 'text'; lines: string[] }
  | { kind: 'error'; title: string; detail?: string }
  | { kind: 'voices'; entries: { id: string; name?: string; created?: string; group: string }[] }
  | { kind: 'tasks'; rows: { task_id: string; status: string; voice?: string; output?: string }[] }
  | { kind: 'synth'; taskRef: string }
  | { kind: 'batch'; batchId: string }
  | { kind: 'record'; recordRef: string };

export interface RunCtx {
  config: import('../store/config.js').AppConfig;
  session: import('../store/session.js').Session;
  api: import('../api/client.js').ApiClient;
  // 后续 task 注入：tasks bus / batch bus
}
```

- [ ] **Step 2: 写命令注册表**

`src/repl/commands/index.ts`：

```ts
import { ParsedCommand } from '../types.js';
import { BlockSpec, RunCtx } from '../types.js';
import * as help from './help.js';
import * as quit from './quit.js';
import * as clear from './clear.js';
import * as history from './history.js';

export interface CommandModule {
  name: string;
  summary: string;
  run(ctx: RunCtx, parsed: ParsedCommand): Promise<BlockSpec>;
}

const REGISTRY: Record<string, CommandModule> = {};
function register(m: CommandModule) { REGISTRY[m.name] = m; }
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
```

- [ ] **Step 3: 实现 help.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { listCommands, getCommand } from './index.js';

export const name = 'help';
export const summary = '显示命令列表或某个命令的帮助';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.positional.length === 0) {
    const lines = ['Commands:', ...listCommands().map((c) => `  /${c.name.padEnd(10)} ${c.summary}`)];
    return { kind: 'text', lines };
  }
  const c = getCommand(p.positional[0]);
  if (!c) return { kind: 'error', title: `未知命令: /${p.positional[0]}` };
  return { kind: 'text', lines: [`/${c.name}`, '', c.summary] };
}
```

- [ ] **Step 4: 实现 quit.ts / clear.ts / history.ts**

```ts
// quit.ts
import { BlockSpec, RunCtx } from '../types.js';
export const name = 'quit';
export const summary = '退出 REPL';
export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  process.exit(0);
}
```

```ts
// clear.ts
import { BlockSpec, RunCtx } from '../types.js';
export const name = 'clear';
export const summary = '清空当前屏幕（不清历史日志）';
export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  return { kind: 'text', lines: ['__CLEAR__'] };
}
```

```ts
// history.ts
import { BlockSpec, RunCtx } from '../types.js';
import { readHistory } from '../../store/history.js';
export const name = 'history';
export const summary = '列出最近的 REPL 命令历史';
export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  const lines = (await readHistory()).slice(-50);
  return { kind: 'text', lines: lines.length ? lines : ['(no history)'] };
}
```

- [ ] **Step 5: 验证编译通过**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 无错误。

- [ ] **Step 6: Commit**

```bash
git add src/repl/types.ts src/repl/commands/
git commit -m "feat(repl): command registry skeleton + help/quit/clear/history"
```

---

## Task 13: repl/commands/use.ts + show.ts + auth.ts + voices.ts

**Files:**
- Create: `src/repl/commands/use.ts`
- Create: `src/repl/commands/show.ts`
- Create: `src/repl/commands/auth.ts`
- Create: `src/repl/commands/voices.ts`
- Modify: `src/repl/commands/index.ts`
- Test: `tests/repl/use.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import * as use from '../../src/repl/commands/use';
import { loadSession } from '../../src/store/session';
import { ApiClient } from '../../src/api/client';

const home = path.join(os.tmpdir(), `vg-use-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

const fakeCtx = () => ({
  config: {},
  session: {},
  api: new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' }),
});

describe('/use', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('sets default voice', async () => {
    await use.run(fakeCtx(), { name: 'use', positional: ['voice', 'myvoice001'], options: {} });
    expect((await loadSession()).voice).toBe('myvoice001');
  });

  it('rejects unknown key', async () => {
    const r = await use.run(fakeCtx(), { name: 'use', positional: ['weird', 'x'], options: {} });
    expect(r.kind).toBe('error');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/repl/use.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 use.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { setSessionKey, SessionKey } from '../../store/session.js';

export const name = 'use';
export const summary = '设置会话默认值：/use voice <id> | /use model <name> | ...';

const KEYS: Record<string, SessionKey> = {
  voice: 'voice', model: 'model', speed: 'speed',
  format: 'format', emotion: 'emotion', language: 'language',
};

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const [rawKey, ...rest] = p.positional;
  if (!rawKey || rest.length === 0) {
    return { kind: 'error', title: '用法: /use <key> <value>', detail: `key ∈ {${Object.keys(KEYS).join('|')}}` };
  }
  const k = KEYS[rawKey];
  if (!k) return { kind: 'error', title: `未知 key: ${rawKey}`, detail: `key ∈ {${Object.keys(KEYS).join('|')}}` };
  const value = rest.join(' ');
  if (k === 'speed') {
    const n = Number(value);
    if (!Number.isFinite(n)) return { kind: 'error', title: 'speed 必须是数字' };
    await setSessionKey(k, n);
  } else if (k === 'format') {
    if (!['mp3', 'flac', 'pcm'].includes(value)) return { kind: 'error', title: 'format 必须是 mp3 / flac / pcm' };
    await setSessionKey(k, value as 'mp3' | 'flac' | 'pcm');
  } else {
    await setSessionKey(k, value);
  }
  return { kind: 'text', lines: [`set ${rawKey} = ${value}`] };
}
```

- [ ] **Step 4: 实现 show.ts**

```ts
import { BlockSpec, RunCtx } from '../types.js';
import { loadSession } from '../../store/session.js';
import { paths } from '../../store/paths.js';

export const name = 'show';
export const summary = '打印当前会话默认值与配置文件路径';

export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  const s = await loadSession();
  const lines = [
    `config: ${paths().config}`,
    `session: ${paths().session}`,
    '',
    `voice    = ${s.voice ?? '(未设置)'}`,
    `model    = ${s.model ?? '(未设置)'}`,
    `speed    = ${s.speed ?? '(未设置)'}`,
    `format   = ${s.format ?? '(未设置)'}`,
    `emotion  = ${s.emotion ?? '(未设置)'}`,
    `language = ${s.language ?? '(未设置)'}`,
  ];
  return { kind: 'text', lines };
}
```

- [ ] **Step 5: 实现 auth.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { loadConfig, saveConfig } from '../../store/config.js';

export const name = 'auth';
export const summary = '认证管理：/auth | /auth set --api-key sk-xxx [--base-url URL]';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.positional[0] === 'set') {
    const apiKey = String(p.options['api-key'] ?? p.options.k ?? '');
    if (!apiKey) return { kind: 'error', title: '缺少 --api-key' };
    const baseUrl = (p.options['base-url'] as string | undefined) || undefined;
    const cur = await loadConfig();
    await saveConfig({ ...cur, apiKey, ...(baseUrl ? { baseUrl } : {}) });
    return { kind: 'text', lines: ['api key 已保存'] };
  }
  const c = await loadConfig();
  const masked = c.apiKey ? c.apiKey.slice(0, 4) + '…' + c.apiKey.slice(-3) : '(未配置)';
  return { kind: 'text', lines: [`api key: ${masked}`, `base url: ${c.baseUrl ?? '(默认)'}`] };
}
```

- [ ] **Step 6: 实现 voices.ts**

```ts
import { BlockSpec, RunCtx } from '../types.js';
import { listVoices } from '../../api/voice.js';

export const name = 'voices';
export const summary = '列出账号下可用音色';

export async function run(ctx: RunCtx): Promise<BlockSpec> {
  const r = await listVoices(ctx.api, 'all');
  const groups: Array<keyof typeof r> = ['system_voice', 'voice_cloning', 'voice_generation'];
  const entries: { id: string; name?: string; created?: string; group: string }[] = [];
  for (const g of groups) {
    for (const v of r[g] || []) {
      entries.push({ id: v.voice_id, name: v.voice_name, created: v.created_time, group: String(g) });
    }
  }
  return { kind: 'voices', entries };
}
```

- [ ] **Step 7: 注册到命令表**

修改 `src/repl/commands/index.ts`，在 `register(...)` 一段加四行：

```ts
import * as use from './use.js';
import * as show from './show.js';
import * as auth from './auth.js';
import * as voices from './voices.js';
register(use);
register(show);
register(auth);
register(voices);
```

- [ ] **Step 8: 跑测试确认通过 + tsc 通过**

Run:
```bash
npx vitest run tests/repl/use.test.ts
npx tsc -p tsconfig.json --noEmit
```
Expected: PASS 2/2，编译无错误。

- [ ] **Step 9: Commit**

```bash
git add src/repl/commands/{use,show,auth,voices,index}.ts tests/repl/use.test.ts
git commit -m "feat(repl): /use /show /auth /voices commands"
```

---

## Task 14: TaskProvider 之外的同步命令：/record /clone

**Files:**
- Create: `src/repl/commands/record.ts`
- Create: `src/repl/commands/clone.ts`
- Modify: `src/repl/commands/index.ts`

`/record` 和 `/clone` 都是单步动作（录音是阻塞 ffmpeg、clone 是单次 API 调用），暂时不进 TaskProvider。先做最小版本，把"卡片状态"通过返回 `record / text` 表达。`record` 卡的实时进度刷新留到 Task 18 RecordCard 真做出来时回填——此处先返回 text。

- [ ] **Step 1: 实现 record.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { record } from '../../audio/record.js';
import path from 'node:path';

export const name = 'record';
export const summary = '/record <out>  -d, --duration <sec>  录音到 samples/<out>';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const out = p.positional[0];
  if (!out) return { kind: 'error', title: '用法: /record <output>' };
  const outPath = path.isAbsolute(out) ? out : path.join('samples', out);
  const duration = Number(p.options.d ?? p.options.duration ?? 60);
  const r = await record({ output: outPath, durationSec: duration });
  return { kind: 'text', lines: [`录音完成: ${r.path}  (${(r.bytes / 1024).toFixed(1)} KB)`] };
}
```

- [ ] **Step 2: 实现 clone.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { uploadFile } from '../../api/files.js';
import { cloneVoice } from '../../api/voice.js';

const VOICE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{6,}[A-Za-z0-9]$/;

export const name = 'clone';
export const summary = '/clone <sample> --voice <id>  [--preview <text>]';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const sample = p.positional[0];
  const voiceId = String(p.options.voice ?? '');
  if (!sample) return { kind: 'error', title: '用法: /clone <sample> --voice <id>' };
  if (!voiceId) return { kind: 'error', title: '缺少 --voice <id>' };
  if (!VOICE_ID_RE.test(voiceId)) {
    return { kind: 'error', title: 'voice id 不合规', detail: '长度≥8、首字母、末位非 -/_、仅 0-9 a-z A-Z - _' };
  }
  const file = await uploadFile(ctx.api, sample, 'voice_clone');
  const r = await cloneVoice(ctx.api, {
    fileId: file.file_id, voiceId,
    previewText: p.options.preview ? String(p.options.preview) : undefined,
  });
  const lines = [`已上传样本，file_id=${file.file_id}`, `复刻完成: voice_id=${voiceId}`];
  if (r.demo_audio) lines.push(`试听: ${r.demo_audio}`);
  lines.push('提示: 7 天未调用会被自动删除，建议立刻 /synth 一次。');
  return { kind: 'text', lines };
}
```

- [ ] **Step 3: 注册命令**

```ts
import * as record from './record.js';
import * as clone from './clone.js';
register(record);
register(clone);
```

- [ ] **Step 4: 验证编译**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 通过。

- [ ] **Step 5: Commit**

```bash
git add src/repl/commands/{record,clone,index}.ts
git commit -m "feat(repl): /record and /clone commands"
```

---

## Task 15: TaskProvider 之外的同步命令：/tasks

**Files:**
- Create: `src/repl/commands/tasks.ts`
- Modify: `src/repl/commands/index.ts`

- [ ] **Step 1: 实现 tasks.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { aggregateTasks, readTaskEvents } from '../../store/tasks.js';

export const name = 'tasks';
export const summary = '/tasks [--status processing|success|failed] [--limit N]';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const events = await readTaskEvents();
  let rows = aggregateTasks(events);
  const status = p.options.status as string | undefined;
  if (status) rows = rows.filter((r) => String(r.status || '').toLowerCase() === status.toLowerCase());
  const limit = Number(p.options.limit ?? 50);
  rows = rows.slice(0, limit);
  return {
    kind: 'tasks',
    rows: rows.map((r) => ({
      task_id: r.task_id,
      status: String(r.status || '?'),
      voice: r.voice_id,
      output: r.output,
    })),
  };
}
```

- [ ] **Step 2: 注册命令**

`register(require('./tasks.js'))` 不行，要 ES import：

```ts
import * as tasks from './tasks.js';
register(tasks);
```

- [ ] **Step 3: 验证编译**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 通过。

- [ ] **Step 4: Commit**

```bash
git add src/repl/commands/{tasks,index}.ts
git commit -m "feat(repl): /tasks command"
```

---

## Task 16: TaskProvider — 长任务总线

**Files:**
- Create: `src/app/providers/TaskProvider.tsx`
- Create: `src/app/providers/types.ts`
- Test: `tests/app/task-bus.test.ts`

TaskProvider 负责：起任务（create → wait → download）、订阅状态、写 `tasks.jsonl`、暴露 `useTask(taskRef)` 给 SynthCard。React 组件依赖也要进来，但**不依赖任何 opentui 渲染**，所以可以纯 Node 单测核心 store 部分（不测 React）。这一步先把核心 store 做出来。

- [ ] **Step 1: 写失败测试（核心 store，不挂 React）**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TaskBus } from '../../src/app/providers/TaskProvider';
import { ApiClient } from '../../src/api/client';
import * as t2a from '../../src/api/t2a';
import * as files from '../../src/api/files';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const home = path.join(os.tmpdir(), `vg-tb-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('TaskBus', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('runs create -> wait -> download and notifies subscribers', async () => {
    vi.spyOn(t2a, 'createT2ATask').mockResolvedValue({ task_id: '99', file_id: '88', usage_characters: 1 } as any);
    vi.spyOn(t2a, 'queryT2ATask').mockResolvedValue({ task_id: '99', status: 'success', file_id: '88' } as any);
    vi.spyOn(files, 'downloadFileContent').mockResolvedValue({ path: '/tmp/x.mp3', bytes: 100 });
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    const bus = new TaskBus(client);
    const states: string[] = [];
    const ref = bus.startSynth({
      payload: { model: 'speech-2.8-hd', text: 'hi', voice_setting: { voice_id: 'v' } } as any,
      output: '/tmp/x.mp3',
    });
    bus.subscribe(ref, (s) => states.push(s.status));
    await bus.waitForFinish(ref);
    expect(states).toContain('success');
  });

  it('reports failed when create rejects', async () => {
    vi.spyOn(t2a, 'createT2ATask').mockRejectedValue(new Error('boom'));
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    const bus = new TaskBus(client);
    const ref = bus.startSynth({
      payload: { model: 'm', text: 'hi', voice_setting: { voice_id: 'v' } } as any,
      output: '/tmp/y.mp3',
    });
    await expect(bus.waitForFinish(ref)).rejects.toThrow('boom');
    expect(bus.getState(ref).status).toBe('failed');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/app/task-bus.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 types.ts**

```ts
import { T2APayload } from '../../api/t2a.js';

export type TaskRef = string;

export interface TaskState {
  ref: TaskRef;
  status: 'creating' | 'submitted' | 'processing' | 'polling' | 'success' | 'failed' | 'abandoned';
  task_id?: string;
  file_id?: string;
  voice_id?: string;
  text_preview?: string;
  output: string;
  pollCount: number;
  startedAt: number;
  endedAt?: number;
  error?: string;
}

export interface StartSynthArgs {
  payload: T2APayload;
  output: string;
}
```

- [ ] **Step 4: 实现 TaskProvider.tsx（核心 TaskBus 类先写出来；React provider 在 Task 21 装配）**

```tsx
import { createT2ATask, queryT2ATask, T2AQueryResponse } from '../../api/t2a.js';
import { downloadFileContent } from '../../api/files.js';
import { ApiClient } from '../../api/client.js';
import { appendTaskEvent } from '../../store/tasks.js';
import { TaskRef, TaskState, StartSynthArgs } from './types.js';

type Sub = (s: TaskState) => void;

export class TaskBus {
  private states = new Map<TaskRef, TaskState>();
  private subs = new Map<TaskRef, Set<Sub>>();
  private finishWaiters = new Map<TaskRef, Promise<TaskState>>();

  constructor(private client: ApiClient, private intervalMs = 2000, private timeoutMs = 10 * 60 * 1000) {}

  getState(ref: TaskRef): TaskState {
    const s = this.states.get(ref);
    if (!s) throw new Error(`unknown task ref ${ref}`);
    return s;
  }

  subscribe(ref: TaskRef, fn: Sub): () => void {
    const set = this.subs.get(ref) || new Set<Sub>();
    set.add(fn);
    this.subs.set(ref, set);
    fn(this.getState(ref));
    return () => set.delete(fn);
  }

  private update(ref: TaskRef, patch: Partial<TaskState>): void {
    const cur = this.getState(ref);
    const next = { ...cur, ...patch };
    this.states.set(ref, next);
    this.subs.get(ref)?.forEach((fn) => fn(next));
  }

  startSynth(args: StartSynthArgs): TaskRef {
    const ref = `synth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const initial: TaskState = {
      ref, status: 'creating',
      voice_id: args.payload.voice_setting.voice_id,
      text_preview: typeof args.payload.text === 'string' ? args.payload.text.slice(0, 80) : undefined,
      output: args.output, pollCount: 0, startedAt: Date.now(),
    };
    this.states.set(ref, initial);
    const p = this.runSynth(ref, args).catch((e) => {
      this.update(ref, { status: 'failed', error: e.message, endedAt: Date.now() });
      throw e;
    });
    this.finishWaiters.set(ref, p);
    return ref;
  }

  private async runSynth(ref: TaskRef, args: StartSynthArgs): Promise<TaskState> {
    const created = await createT2ATask(this.client, args.payload);
    await appendTaskEvent({
      event: 'create', task_id: created.task_id, file_id: created.file_id,
      voice_id: args.payload.voice_setting.voice_id, model: args.payload.model,
      text_preview: typeof args.payload.text === 'string' ? args.payload.text.slice(0, 80) : undefined,
      usage_characters: created.usage_characters, status: 'submitted',
    });
    this.update(ref, { status: 'submitted', task_id: created.task_id, file_id: created.file_id });

    const start = Date.now();
    let last: T2AQueryResponse | null = null;
    while (true) {
      if (Date.now() - start > this.timeoutMs) {
        await appendTaskEvent({ event: 'wait', task_id: created.task_id, status: 'failed', error: 'timeout' });
        throw new Error(`任务 ${created.task_id} 等待超时`);
      }
      const r = await queryT2ATask(this.client, created.task_id);
      last = r;
      const s = String(r.status || '').toLowerCase();
      this.update(ref, { status: s === 'success' ? 'success' : 'polling', pollCount: this.getState(ref).pollCount + 1 });
      await appendTaskEvent({ event: 'query', task_id: created.task_id, status: r.status, file_id: r.file_id });
      if (s === 'success') break;
      if (s === 'failed' || s === 'expired') {
        throw new Error(`任务 ${created.task_id} ${r.status}`);
      }
      await new Promise((res) => setTimeout(res, this.intervalMs));
    }

    const fileId = last?.file_id || created.file_id;
    const dl = await downloadFileContent(this.client, fileId, args.output);
    await appendTaskEvent({
      event: 'download', task_id: created.task_id, file_id: fileId,
      output: dl.path, bytes: dl.bytes, status: 'downloaded',
    });
    this.update(ref, { status: 'success', endedAt: Date.now() });
    return this.getState(ref);
  }

  waitForFinish(ref: TaskRef): Promise<TaskState> {
    const p = this.finishWaiters.get(ref);
    if (!p) throw new Error(`no waiter for ${ref}`);
    return p;
  }
}
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npx vitest run tests/app/task-bus.test.ts`
Expected: PASS 2/2.

- [ ] **Step 6: Commit**

```bash
git add src/app/providers/TaskProvider.tsx src/app/providers/types.ts tests/app/task-bus.test.ts
git commit -m "feat(app): TaskBus core (create/poll/download with persistence)"
```

---

## Task 17: /synth 命令 + payload 构造

**Files:**
- Create: `src/repl/commands/synth.ts`
- Create: `src/repl/payload.ts`
- Modify: `src/repl/types.ts`（RunCtx 加 taskBus）
- Modify: `src/repl/commands/index.ts`
- Test: `tests/repl/payload.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/repl/payload.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 payload.ts**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { Session } from '../store/session.js';
import { T2APayload } from '../api/t2a.js';

export interface BuildArgs {
  session: Session;
  text?: string;
  textFromFile?: string;
  textFileId?: number;
  opts: Record<string, string | boolean>;
  configFile?: string;
}

function readFileAsString(p: string): string {
  return fs.readFileSync(path.resolve(p), 'utf8');
}

export function buildT2APayload(args: BuildArgs): T2APayload {
  let base: Partial<T2APayload> = {};
  if (args.configFile) {
    base = JSON.parse(readFileAsString(args.configFile)) as Partial<T2APayload>;
  }
  const o = args.opts;
  const voice = String(o.voice ?? base.voice_setting?.voice_id ?? args.session.voice ?? '');
  if (!voice) throw new Error('需要 voice：传 --voice、在 config 中指定或先 /use voice <id>');

  const model = String(o.model ?? base.model ?? args.session.model ?? 'speech-2.8-hd');
  const text = args.text ?? (args.textFromFile ? readFileAsString(args.textFromFile) : base.text);
  if (text == null && args.textFileId == null && base.text_file_id == null) {
    throw new Error('需要 text、--text-file 或 --text-file-id');
  }

  const voice_setting: T2APayload['voice_setting'] = {
    ...(base.voice_setting || {}),
    voice_id: voice,
  };
  if (o.speed !== undefined) voice_setting.speed = Number(o.speed);
  else if (args.session.speed !== undefined) voice_setting.speed = args.session.speed;
  if (o.vol !== undefined) voice_setting.vol = Number(o.vol);
  if (o.pitch !== undefined) voice_setting.pitch = Number(o.pitch);
  if (o.emotion !== undefined) voice_setting.emotion = String(o.emotion);
  else if (args.session.emotion) voice_setting.emotion = args.session.emotion;

  const audio_setting: T2APayload['audio_setting'] = { ...(base.audio_setting || {}) };
  if (o.format !== undefined) audio_setting.format = String(o.format);
  else if (args.session.format) audio_setting.format = args.session.format;
  if (o.rate !== undefined) audio_setting.audio_sample_rate = Number(o.rate);
  if (o.bitrate !== undefined) audio_setting.bitrate = Number(o.bitrate);
  if (o.channels !== undefined) audio_setting.channel = Number(o.channels);

  const payload: T2APayload = {
    model, voice_setting,
    ...(text != null ? { text } : {}),
    ...(args.textFileId != null ? { text_file_id: args.textFileId } : {}),
    ...(Object.keys(audio_setting).length ? { audio_setting } : {}),
    ...(o['language-boost'] ? { language_boost: String(o['language-boost']) }
      : args.session.language ? { language_boost: args.session.language } : {}),
  };
  return payload;
}
```

- [ ] **Step 4: 把 TaskBus 接到 RunCtx**

修改 `src/repl/types.ts` 的 `RunCtx`：

```ts
import type { TaskBus } from '../app/providers/TaskProvider.js';

export interface RunCtx {
  config: import('../store/config.js').AppConfig;
  session: import('../store/session.js').Session;
  api: import('../api/client.js').ApiClient;
  taskBus: TaskBus;
}
```

- [ ] **Step 5: 实现 synth.ts**

```ts
import path from 'node:path';
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { buildT2APayload } from '../payload.js';

export const name = 'synth';
export const summary = '/synth <text> --voice <id> -o <out> [--speed --pitch --vol --emotion --format --rate --bitrate --channels --model --language-boost]';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const text = p.options.f || p.options['text-file']
    ? undefined
    : p.positional[0];
  if (!text && !p.options.f && !p.options['text-file']) {
    return { kind: 'error', title: '用法: /synth "<text>" --voice <id> -o <output>' };
  }
  const out = String(p.options.o ?? p.options.output ?? `output/synth-${Date.now()}.mp3`);
  const payload = buildT2APayload({
    session: ctx.session,
    text,
    textFromFile: (p.options.f || p.options['text-file']) as string | undefined,
    opts: p.options,
    configFile: p.options.config as string | undefined,
  });
  const ref = ctx.taskBus.startSynth({ payload, output: path.resolve(out) });
  return { kind: 'synth', taskRef: ref };
}
```

- [ ] **Step 6: 注册命令**

`src/repl/commands/index.ts`：

```ts
import * as synth from './synth.js';
register(synth);
```

- [ ] **Step 7: 跑测试 + tsc**

```bash
npx vitest run tests/repl/payload.test.ts
npx tsc -p tsconfig.json --noEmit
```
Expected: PASS 3/3 + 编译过。

- [ ] **Step 8: Commit**

```bash
git add src/repl/payload.ts src/repl/commands/{synth,index}.ts src/repl/types.ts tests/repl/payload.test.ts
git commit -m "feat(repl): /synth command + payload builder"
```

---

## Task 18: /resume 命令

**Files:**
- Create: `src/repl/commands/resume.ts`
- Modify: `src/repl/commands/index.ts`
- Modify: `src/app/providers/TaskProvider.tsx` — 加 `attachExisting(taskId, output)`

- [ ] **Step 1: 给 TaskBus 加 attachExisting**

在 `TaskBus` 类内追加方法：

```ts
attachExisting(taskId: string, output: string, voice_id?: string): TaskRef {
  const ref = `resume-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const initial: TaskState = {
    ref, status: 'polling', task_id: taskId, voice_id, output,
    pollCount: 0, startedAt: Date.now(),
  };
  this.states.set(ref, initial);
  const p = (async () => {
    const start = Date.now();
    while (true) {
      if (Date.now() - start > this.timeoutMs) throw new Error(`任务 ${taskId} 等待超时`);
      const r = await queryT2ATask(this.client, taskId);
      this.update(ref, { status: 'polling', pollCount: this.getState(ref).pollCount + 1 });
      await appendTaskEvent({ event: 'query', task_id: taskId, status: r.status, file_id: r.file_id });
      const s = String(r.status || '').toLowerCase();
      if (s === 'success') {
        const dl = await downloadFileContent(this.client, r.file_id || '', output);
        await appendTaskEvent({
          event: 'download', task_id: taskId, file_id: r.file_id,
          output: dl.path, bytes: dl.bytes, status: 'downloaded',
        });
        this.update(ref, { status: 'success', endedAt: Date.now(), file_id: r.file_id });
        return this.getState(ref);
      }
      if (s === 'failed' || s === 'expired') {
        throw new Error(`任务 ${taskId} ${r.status}`);
      }
      await new Promise((res) => setTimeout(res, this.intervalMs));
    }
  })().catch((e) => {
    this.update(ref, { status: 'failed', error: e.message, endedAt: Date.now() });
    throw e;
  });
  this.finishWaiters.set(ref, p);
  return ref;
}
```

- [ ] **Step 2: 实现 resume.ts**

```ts
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';

export const name = 'resume';
export const summary = '/resume <task_id> [-o <output>]';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const taskId = p.positional[0];
  if (!taskId) return { kind: 'error', title: '用法: /resume <task_id> [-o <output>]' };
  const out = String(p.options.o ?? p.options.output ?? `output/resume-${taskId}.mp3`);
  const ref = ctx.taskBus.attachExisting(taskId, out);
  return { kind: 'synth', taskRef: ref };
}
```

- [ ] **Step 3: 注册**

```ts
import * as resume from './resume.js';
register(resume);
```

- [ ] **Step 4: 验证编译**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 通过。

- [ ] **Step 5: Commit**

```bash
git add src/repl/commands/{resume,index}.ts src/app/providers/TaskProvider.tsx
git commit -m "feat(repl): /resume to reattach to a server-side task"
```

---

## Task 19: BatchBus + /batch 命令

**Files:**
- Create: `src/app/providers/BatchProvider.tsx`
- Create: `src/repl/commands/batch.ts`
- Modify: `src/repl/types.ts`（RunCtx 加 batchBus）
- Modify: `src/repl/commands/index.ts`
- Test: `tests/app/batch-bus.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BatchBus } from '../../src/app/providers/BatchProvider';
import { ApiClient } from '../../src/api/client';
import * as t2a from '../../src/api/t2a';
import * as files from '../../src/api/files';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const tmp = path.join(os.tmpdir(), `vg-bb-${Date.now()}`);
fs.mkdirSync(tmp, { recursive: true });

describe('BatchBus', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = tmp;
    process.env.HOME = tmp;
    fs.rmSync(path.join(tmp, 'voice-gen'), { recursive: true, force: true });
    fs.rmSync(path.join(tmp, 'inout'), { recursive: true, force: true });
    fs.mkdirSync(path.join(tmp, 'inout/in'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'inout/out'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'inout/in/a.json'),
      JSON.stringify({ model: 'm', text: 'a', voice_setting: { voice_id: 'v' } }),
    );
    fs.writeFileSync(
      path.join(tmp, 'inout/in/b.json'),
      JSON.stringify({ model: 'm', text: 'b', voice_setting: { voice_id: 'v' } }),
    );
    vi.restoreAllMocks();
  });

  it('runs all items and clears state on success', async () => {
    vi.spyOn(t2a, 'createT2ATask').mockResolvedValue({ task_id: 'T', file_id: 'F', usage_characters: 1 } as any);
    vi.spyOn(t2a, 'queryT2ATask').mockResolvedValue({ task_id: 'T', status: 'success', file_id: 'F' } as any);
    vi.spyOn(files, 'downloadFileContent').mockResolvedValue({ path: '/x', bytes: 1 });
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    const bus = new BatchBus(client);
    const ref = bus.start({
      inputDir: path.join(tmp, 'inout/in'),
      outputDir: path.join(tmp, 'inout/out'),
      voice: 'v',
      concurrency: 1,
    });
    await bus.waitForFinish(ref);
    const state = bus.getState(ref);
    expect(state.items.every((i) => i.status === 'success')).toBe(true);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/app/batch-bus.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 BatchProvider.tsx**

```tsx
import fs from 'node:fs';
import path from 'node:path';
import { ApiClient } from '../../api/client.js';
import { createT2ATask, queryT2ATask } from '../../api/t2a.js';
import { downloadFileContent } from '../../api/files.js';
import { appendTaskEvent } from '../../store/tasks.js';
import {
  BatchState, BatchItem, BatchItemStatus, saveBatch, loadBatch, deleteBatch, newBatchId,
} from '../../store/batch.js';

export type BatchRef = string;

export interface StartBatchArgs {
  inputDir: string;
  outputDir: string;
  voice?: string;
  model?: string;
  concurrency?: number;
  overwrite?: boolean;
  continueOnError?: boolean;
  pattern?: string;
}

type Sub = (s: BatchState) => void;

export class BatchBus {
  private states = new Map<BatchRef, BatchState>();
  private subs = new Map<BatchRef, Set<Sub>>();
  private finishWaiters = new Map<BatchRef, Promise<BatchState>>();

  constructor(private client: ApiClient, private intervalMs = 2000, private timeoutMs = 10 * 60 * 1000) {}

  getState(ref: BatchRef): BatchState {
    const s = this.states.get(ref);
    if (!s) throw new Error(`unknown batch ref ${ref}`);
    return s;
  }

  subscribe(ref: BatchRef, fn: Sub): () => void {
    const set = this.subs.get(ref) || new Set<Sub>();
    set.add(fn);
    this.subs.set(ref, set);
    fn(this.getState(ref));
    return () => set.delete(fn);
  }

  private async writeAndNotify(ref: BatchRef, mutator: (s: BatchState) => void): Promise<void> {
    const cur = this.getState(ref);
    mutator(cur);
    this.states.set(ref, cur);
    await saveBatch(cur);
    this.subs.get(ref)?.forEach((fn) => fn(cur));
  }

  start(args: StartBatchArgs): BatchRef {
    const id = newBatchId();
    const re = new RegExp('^' + (args.pattern || '*.json').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    const items: BatchItem[] = fs.readdirSync(args.inputDir)
      .filter((f) => re.test(f))
      .sort()
      .map((f) => {
        const ext = path.extname(f);
        const base = path.basename(f, ext);
        return {
          input: path.join(args.inputDir, f),
          output: path.join(args.outputDir, `${base}.mp3`),
          status: 'pending' as BatchItemStatus,
        };
      });

    const state: BatchState = {
      id, started_at: new Date().toISOString(),
      inputDir: args.inputDir, outputDir: args.outputDir,
      voice: args.voice, model: args.model,
      concurrency: args.concurrency ?? 1,
      overwrite: args.overwrite, continueOnError: args.continueOnError,
      items,
    };
    this.states.set(id, state);
    saveBatch(state);
    fs.mkdirSync(args.outputDir, { recursive: true });

    const p = this.runBatch(id).catch(async (e) => {
      await this.writeAndNotify(id, (s) => { s.finished_at = new Date().toISOString(); });
      throw e;
    });
    this.finishWaiters.set(id, p);
    return id;
  }

  resume(id: string): BatchRef {
    const state = this.states.get(id);
    if (!state) throw new Error(`batch ${id} 未加载到内存，请先 loadBatch 然后 hydrate`);
    const p = this.runBatch(id);
    this.finishWaiters.set(id, p);
    return id;
  }

  async hydrate(id: string): Promise<BatchRef> {
    const s = await loadBatch(id);
    if (!s) throw new Error(`未找到 batch ${id}`);
    this.states.set(id, s);
    return id;
  }

  private async runItem(state: BatchState, idx: number): Promise<void> {
    const item = state.items[idx];
    if (item.status === 'success') return;
    if (!state.overwrite && fs.existsSync(item.output)) {
      await this.writeAndNotify(state.id, (s) => { s.items[idx].status = 'skipped'; });
      return;
    }
    await this.writeAndNotify(state.id, (s) => {
      s.items[idx].status = 'submitted';
      s.items[idx].startedAt = new Date().toISOString();
    });
    try {
      const cfg = JSON.parse(fs.readFileSync(item.input, 'utf8'));
      if (state.voice) cfg.voice_setting = { ...(cfg.voice_setting || {}), voice_id: state.voice };
      if (state.model) cfg.model = cfg.model || state.model;
      const created = await createT2ATask(this.client, cfg);
      await this.writeAndNotify(state.id, (s) => {
        s.items[idx].task_id = created.task_id;
        s.items[idx].file_id = created.file_id;
        s.items[idx].status = 'processing';
      });
      const start = Date.now();
      while (true) {
        if (Date.now() - start > this.timeoutMs) throw new Error('timeout');
        const r = await queryT2ATask(this.client, created.task_id);
        const st = String(r.status || '').toLowerCase();
        if (st === 'success') {
          const dl = await downloadFileContent(this.client, r.file_id || created.file_id, item.output);
          await appendTaskEvent({
            event: 'download', task_id: created.task_id, file_id: r.file_id,
            output: dl.path, bytes: dl.bytes, status: 'downloaded', source: item.input,
          });
          await this.writeAndNotify(state.id, (s) => {
            s.items[idx].status = 'success';
            s.items[idx].bytes = dl.bytes;
            s.items[idx].finishedAt = new Date().toISOString();
          });
          return;
        }
        if (st === 'failed' || st === 'expired') throw new Error(r.status);
        await new Promise((res) => setTimeout(res, this.intervalMs));
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      await this.writeAndNotify(state.id, (s) => {
        s.items[idx].status = 'failed';
        s.items[idx].error = msg;
        s.items[idx].finishedAt = new Date().toISOString();
      });
      if (!state.continueOnError) throw e;
    }
  }

  private async runBatch(id: BatchRef): Promise<BatchState> {
    const state = this.getState(id);
    let cursor = 0;
    const next = (): number | null => (cursor < state.items.length ? cursor++ : null);
    const concurrency = Math.max(1, state.concurrency || 1);
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (true) {
          const i = next();
          if (i === null) return;
          await this.runItem(state, i);
        }
      })
    );
    await this.writeAndNotify(id, (s) => { s.finished_at = new Date().toISOString(); });
    const final = this.getState(id);
    if (final.items.every((i) => i.status === 'success' || i.status === 'skipped')) {
      await deleteBatch(id);
    }
    return final;
  }

  waitForFinish(ref: BatchRef): Promise<BatchState> {
    const p = this.finishWaiters.get(ref);
    if (!p) throw new Error(`no waiter for ${ref}`);
    return p;
  }
}
```

- [ ] **Step 4: 实现 batch.ts 命令**

```ts
import path from 'node:path';
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';

export const name = 'batch';
export const summary = '/batch [--input-dir input] [--output-dir output] [--voice id] [--concurrency 1] [--overwrite] [--continue-on-error]  |  /batch resume <id>';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.positional[0] === 'resume') {
    const id = p.positional[1];
    if (!id) return { kind: 'error', title: '用法: /batch resume <id>' };
    await ctx.batchBus.hydrate(id);
    const ref = ctx.batchBus.resume(id);
    return { kind: 'batch', batchId: ref };
  }
  const ref = ctx.batchBus.start({
    inputDir: path.resolve(String(p.options['input-dir'] ?? p.options.d ?? 'input')),
    outputDir: path.resolve(String(p.options['output-dir'] ?? p.options.O ?? 'output')),
    voice: (p.options.voice as string) ?? ctx.session.voice,
    model: (p.options.model as string) ?? ctx.session.model,
    concurrency: p.options.concurrency ? Number(p.options.concurrency) : 1,
    overwrite: Boolean(p.options.overwrite),
    continueOnError: Boolean(p.options['continue-on-error']),
    pattern: (p.options.pattern as string) || '*.json',
  });
  return { kind: 'batch', batchId: ref };
}
```

- [ ] **Step 5: RunCtx 加 batchBus**

```ts
import type { BatchBus } from '../app/providers/BatchProvider.js';
export interface RunCtx {
  config: import('../store/config.js').AppConfig;
  session: import('../store/session.js').Session;
  api: import('../api/client.js').ApiClient;
  taskBus: TaskBus;
  batchBus: BatchBus;
}
```

- [ ] **Step 6: 注册命令**

```ts
import * as batch from './batch.js';
register(batch);
```

- [ ] **Step 7: 跑测试 + tsc**

```bash
npx vitest run tests/app/batch-bus.test.ts
npx tsc -p tsconfig.json --noEmit
```
Expected: PASS 1/1，编译过。

- [ ] **Step 8: Commit**

```bash
git add src/app/providers/BatchProvider.tsx src/repl/commands/{batch,index}.ts src/repl/types.ts tests/app/batch-bus.test.ts
git commit -m "feat(app): BatchBus + /batch (start / resume) with persistent state"
```

---

## Task 20: theme.ts + UI 基础组件（不依赖 React 渲染的样式常量）

**Files:**
- Create: `src/app/theme.ts`

仅常量；不写测试。后续 React 组件全部从这里取色 / 边框 / 图标。

- [ ] **Step 1: 实现 theme.ts**

```ts
export const COLORS = {
  cmd: '#5fd7ff',
  meta: '#808080',
  ok: '#5fd75f',
  warn: '#ffd75f',
  err: '#ff5f5f',
  hi: '#ff5fd7',
  fg: '#e4e4e4',
  bgDim: '#262626',
};

export const SPINNER = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];

export const ICONS = { ok: '✓', err: '✗', warn: '⚠', dot: '●', play: '⏵', pause: '⏸' };

export const BORDERS = {
  rounded: { tl:'╭', tr:'╮', bl:'╰', br:'╯', h:'─', v:'│' },
  single:  { tl:'┌', tr:'┐', bl:'└', br:'┘', h:'─', v:'│' },
  double:  { tl:'╔', tr:'╗', bl:'╚', br:'╝', h:'═', v:'║' },
};

export function bar(filled: number, total: number, width = 24): string {
  const pct = total === 0 ? 0 : filled / total;
  const n = Math.round(pct * width);
  return '█'.repeat(n) + '░'.repeat(width - n);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/theme.ts
git commit -m "feat(app): theme tokens (colors / icons / borders / progress bar)"
```

---

## Task 21: App.tsx 与 Provider 装配

**Files:**
- Create: `src/app/App.tsx`
- Create: `src/app/providers/ConfigProvider.tsx`
- Create: `src/app/providers/SessionProvider.tsx`
- Create: `src/app/providers/TaskProviderReact.tsx`（React Context wrapper for TaskBus）
- Create: `src/app/providers/BatchProviderReact.tsx`
- Modify: `src/app/providers/TaskProvider.tsx`（加导出 React provider/hook，复用上面 TaskBus）

为避免一个文件做太多事，**TaskBus 类**留在 `TaskProvider.tsx`，**React Provider/hook** 放到 `TaskProviderReact.tsx`。BatchBus 同理。

- [ ] **Step 1: ConfigProvider.tsx**

```tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppConfig, loadConfig, migrateDotEnv } from '../../store/config.js';

const Ctx = createContext<AppConfig>({});

export function ConfigProvider({ children }: { children: React.ReactNode }) {
  const [cfg, setCfg] = useState<AppConfig>({});
  useEffect(() => {
    (async () => {
      await migrateDotEnv(process.cwd());
      setCfg(await loadConfig());
    })();
  }, []);
  return <Ctx.Provider value={cfg}>{children}</Ctx.Provider>;
}

export function useConfig(): AppConfig {
  return useContext(Ctx);
}
```

- [ ] **Step 2: SessionProvider.tsx**

```tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, loadSession } from '../../store/session.js';

const Ctx = createContext<Session>({});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<Session>({});
  useEffect(() => { loadSession().then(setS); }, []);
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  return useContext(Ctx);
}
```

- [ ] **Step 3: TaskProviderReact.tsx**

```tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import { TaskBus } from './TaskProvider.js';
import { TaskState, TaskRef } from './types.js';
import { ApiClient } from '../../api/client.js';
import { useConfig } from './ConfigProvider.js';

const Ctx = createContext<TaskBus | null>(null);

export function TaskProviderReact({ children }: { children: React.ReactNode }) {
  const cfg = useConfig();
  const [bus, setBus] = useState<TaskBus | null>(null);
  useEffect(() => {
    if (!cfg.apiKey) return;
    setBus(new TaskBus(new ApiClient({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' })));
  }, [cfg.apiKey, cfg.baseUrl]);
  return <Ctx.Provider value={bus}>{children}</Ctx.Provider>;
}

export function useTaskBus(): TaskBus {
  const bus = useContext(Ctx);
  if (!bus) throw new Error('TaskBus 未就绪：请先 /auth set --api-key');
  return bus;
}

export function useTaskState(ref: TaskRef): TaskState {
  const bus = useTaskBus();
  const [s, setS] = useState<TaskState>(bus.getState(ref));
  useEffect(() => bus.subscribe(ref, setS), [bus, ref]);
  return s;
}
```

- [ ] **Step 4: BatchProviderReact.tsx**

```tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import { BatchBus, BatchRef } from './BatchProvider.js';
import { BatchState } from '../../store/batch.js';
import { ApiClient } from '../../api/client.js';
import { useConfig } from './ConfigProvider.js';

const Ctx = createContext<BatchBus | null>(null);

export function BatchProviderReact({ children }: { children: React.ReactNode }) {
  const cfg = useConfig();
  const [bus, setBus] = useState<BatchBus | null>(null);
  useEffect(() => {
    if (!cfg.apiKey) return;
    setBus(new BatchBus(new ApiClient({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' })));
  }, [cfg.apiKey, cfg.baseUrl]);
  return <Ctx.Provider value={bus}>{children}</Ctx.Provider>;
}

export function useBatchBus(): BatchBus {
  const bus = useContext(Ctx);
  if (!bus) throw new Error('BatchBus 未就绪：请先 /auth set --api-key');
  return bus;
}

export function useBatchState(ref: BatchRef): BatchState {
  const bus = useBatchBus();
  const [s, setS] = useState<BatchState>(bus.getState(ref));
  useEffect(() => bus.subscribe(ref, setS), [bus, ref]);
  return s;
}
```

- [ ] **Step 5: App.tsx 骨架**

```tsx
import React from 'react';
import { box } from '@opentui/react';
import { ConfigProvider } from './providers/ConfigProvider.js';
import { SessionProvider } from './providers/SessionProvider.js';
import { TaskProviderReact } from './providers/TaskProviderReact.js';
import { BatchProviderReact } from './providers/BatchProviderReact.js';
import Header from './layout/Header.js';
import Scrollback from './layout/Scrollback.js';
import Prompt from './layout/Prompt.js';
import Hint from './layout/Hint.js';

export default function App() {
  return (
    <ConfigProvider>
      <SessionProvider>
        <TaskProviderReact>
          <BatchProviderReact>
            <box flexDirection="column" width="100%" height="100%">
              <Header />
              <Scrollback />
              <Prompt />
              <Hint />
            </box>
          </BatchProviderReact>
        </TaskProviderReact>
      </SessionProvider>
    </ConfigProvider>
  );
}
```

- [ ] **Step 6: 验证 tsc 通过**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 通过（layout 子组件还没写，App.tsx 暂时引用了未存在的模块——下一任务立刻补上；本任务最后不必 build）。

- [ ] **Step 7: Commit（先合到下一任务最后再 push 不影响；这里独立 commit）**

```bash
git add src/app/App.tsx src/app/providers/{Config,Session}Provider.tsx src/app/providers/{Task,Batch}ProviderReact.tsx src/app/providers/TaskProvider.tsx
git commit -m "feat(app): React providers and App skeleton"
```

注：如 `tsc` 因 layout 缺失报错，把本任务 commit 与 Task 22 合并提交，不阻塞流程。

---

## Task 22: layout 组件 — Header / Hint / Scrollback / Prompt

**Files:**
- Create: `src/app/layout/Header.tsx`
- Create: `src/app/layout/Hint.tsx`
- Create: `src/app/layout/Scrollback.tsx`
- Create: `src/app/layout/Prompt.tsx`
- Create: `src/app/layout/ResumeBanner.tsx`
- Create: `src/app/blocks/CommandEcho.tsx`
- Create: `src/app/blocks/TextBlock.tsx`
- Create: `src/app/blocks/ErrorBlock.tsx`
- Create: `src/repl/run.ts`（解析+执行 + history 追加）
- Modify: `src/app/App.tsx`（接 ResumeBanner）

opentui/react 的 API 我们假定 `<box>` `<text>` `<input>`；具体 prop 名以官方为准。先按最小可运行实现，后面 Task 26 联调时再调整。

- [ ] **Step 1: Header.tsx**

```tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { useSession } from '../providers/SessionProvider.js';
import { useConfig } from '../providers/ConfigProvider.js';
import { COLORS } from '../theme.js';

export default function Header() {
  const s = useSession();
  const cfg = useConfig();
  const ok = !!cfg.apiKey;
  const crumbs = [s.voice ?? 'no voice', s.model ?? 'no model', s.format ?? 'mp3'].join(' · ');
  return (
    <box borderStyle="single" paddingX={1}>
      <text color={COLORS.fg}>voice-gen · {crumbs}    </text>
      <text color={ok ? COLORS.ok : COLORS.err}>{ok ? '● api ok' : '● not authed'}</text>
    </box>
  );
}
```

- [ ] **Step 2: Hint.tsx**

```tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { COLORS } from '../theme.js';

export default function Hint() {
  return (
    <box paddingX={1}>
      <text color={COLORS.meta}>↑↓ history · Tab complete · Ctrl-C cancel · /help</text>
    </box>
  );
}
```

- [ ] **Step 3: ResumeBanner.tsx**

```tsx
import React, { useEffect, useState } from 'react';
import { box, text } from '@opentui/react';
import { listUnfinishedRecent } from '../../store/tasks.js';
import { listOpenBatches } from '../../store/batch.js';
import { COLORS } from '../theme.js';

export default function ResumeBanner() {
  const [tasks, setTasks] = useState<string[]>([]);
  const [batches, setBatches] = useState<string[]>([]);
  useEffect(() => {
    listUnfinishedRecent().then((ts) => setTasks(ts.map((t) => t.task_id)));
    listOpenBatches().then(setBatches);
  }, []);
  if (tasks.length === 0 && batches.length === 0) return null;
  return (
    <box borderStyle="double" paddingX={1}>
      {tasks.length > 0 && <text color={COLORS.warn}>⚠ {tasks.length} 个未完成任务: {tasks.slice(0, 3).join(', ')} — /resume &lt;id&gt;</text>}
      {batches.length > 0 && <text color={COLORS.err}>⚠ {batches.length} 个未完成批量: {batches.slice(0, 3).join(', ')} — /batch resume &lt;id&gt;</text>}
    </box>
  );
}
```

- [ ] **Step 4: CommandEcho / TextBlock / ErrorBlock**

```tsx
// CommandEcho.tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { COLORS } from '../theme.js';
export default function CommandEcho({ line }: { line: string }) {
  return <box paddingX={1}><text color={COLORS.cmd}>&gt; {line}</text></box>;
}
```

```tsx
// TextBlock.tsx
import React from 'react';
import { box, text } from '@opentui/react';
export default function TextBlock({ lines }: { lines: string[] }) {
  return (
    <box flexDirection="column" paddingX={1}>
      {lines.map((l, i) => <text key={i}>{l}</text>)}
    </box>
  );
}
```

```tsx
// ErrorBlock.tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { COLORS } from '../theme.js';
export default function ErrorBlock({ title, detail }: { title: string; detail?: string }) {
  return (
    <box borderStyle="single" paddingX={1}>
      <text color={COLORS.err}>✗ {title}</text>
      {detail && <text color={COLORS.meta}>{detail}</text>}
    </box>
  );
}
```

- [ ] **Step 5: Scrollback.tsx + 全局 block 状态**

历史 block 流通过模块级状态广播给 Scrollback 重渲染：

```tsx
import React, { useEffect, useState } from 'react';
import { box } from '@opentui/react';
import CommandEcho from '../blocks/CommandEcho.js';
import TextBlock from '../blocks/TextBlock.js';
import ErrorBlock from '../blocks/ErrorBlock.js';
import VoicesTable from '../blocks/VoicesTable.js';
import TasksTable from '../blocks/TasksTable.js';
import SynthCard from '../blocks/SynthCard.js';
import BatchCard from '../blocks/BatchCard.js';
import RecordCard from '../blocks/RecordCard.js';
import { BlockSpec } from '../../repl/types.js';

export interface BlockEntry { id: number; line: string; spec: BlockSpec | null }

const subs = new Set<(b: BlockEntry[]) => void>();
let blocks: BlockEntry[] = [];
let nextId = 1;

export function pushBlock(line: string, spec: BlockSpec | null = null): number {
  const id = nextId++;
  blocks = [...blocks, { id, line, spec }];
  subs.forEach((s) => s(blocks));
  return id;
}

export function updateBlockSpec(id: number, spec: BlockSpec): void {
  blocks = blocks.map((b) => (b.id === id ? { ...b, spec } : b));
  subs.forEach((s) => s(blocks));
}

export function clearBlocks(): void {
  blocks = [];
  subs.forEach((s) => s(blocks));
}

export default function Scrollback() {
  const [list, setList] = useState<BlockEntry[]>(blocks);
  useEffect(() => {
    const fn = (b: BlockEntry[]) => setList(b);
    subs.add(fn);
    return () => { subs.delete(fn); };
  }, []);
  return (
    <box flexDirection="column" flexGrow={1}>
      {list.map((b) => (
        <box flexDirection="column" key={b.id}>
          <CommandEcho line={b.line} />
          {renderSpec(b.spec)}
        </box>
      ))}
    </box>
  );
}

function renderSpec(s: BlockSpec | null) {
  if (!s) return null;
  switch (s.kind) {
    case 'text': return <TextBlock lines={s.lines} />;
    case 'error': return <ErrorBlock title={s.title} detail={s.detail} />;
    case 'voices': return <VoicesTable entries={s.entries} />;
    case 'tasks': return <TasksTable rows={s.rows} />;
    case 'synth': return <SynthCard taskRef={s.taskRef} />;
    case 'batch': return <BatchCard batchId={s.batchId} />;
    case 'record': return <RecordCard recordRef={s.recordRef} />;
  }
}
```

- [ ] **Step 6: Prompt.tsx + repl/run.ts**

`src/repl/run.ts`：

```ts
import { parseCommand, ParseError } from './parser.js';
import { getCommand } from './commands/index.js';
import { BlockSpec, RunCtx } from './types.js';
import { appendHistory } from '../store/history.js';

export async function dispatch(ctx: RunCtx, line: string): Promise<BlockSpec> {
  await appendHistory(line);
  try {
    const parsed = parseCommand(line);
    const cmd = getCommand(parsed.name);
    if (!cmd) return { kind: 'error', title: `未知命令: /${parsed.name}` };
    return await cmd.run(ctx, parsed);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof ParseError) return { kind: 'error', title: '语法错误', detail: msg };
    return { kind: 'error', title: '执行错误', detail: msg };
  }
}
```

`src/app/layout/Prompt.tsx`：

```tsx
import React, { useState } from 'react';
import { box, input } from '@opentui/react';
import { dispatch } from '../../repl/run.js';
import { useConfig } from '../providers/ConfigProvider.js';
import { useSession } from '../providers/SessionProvider.js';
import { useTaskBus } from '../providers/TaskProviderReact.js';
import { useBatchBus } from '../providers/BatchProviderReact.js';
import { ApiClient } from '../../api/client.js';
import { pushBlock, updateBlockSpec, clearBlocks } from './Scrollback.js';

export default function Prompt() {
  const cfg = useConfig();
  const session = useSession();
  let taskBus, batchBus;
  try { taskBus = useTaskBus(); } catch { taskBus = null as any; }
  try { batchBus = useBatchBus(); } catch { batchBus = null as any; }

  const [val, setVal] = useState('');

  const onSubmit = async (line: string) => {
    if (!line.trim()) return;
    const id = pushBlock(line, null);
    if (line.trim() === '/clear') { clearBlocks(); setVal(''); return; }
    const api = new ApiClient({ apiKey: cfg.apiKey || '', baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' });
    const spec = await dispatch({ config: cfg, session, api, taskBus, batchBus }, line);
    updateBlockSpec(id, spec);
    setVal('');
  };

  return (
    <box paddingX={1}>
      <input value={val} onChange={setVal} onSubmit={onSubmit} placeholder="/help" />
    </box>
  );
}
```

- [ ] **Step 7: App.tsx 接 ResumeBanner**

```tsx
import ResumeBanner from './layout/ResumeBanner.js';
// ...在 <Header /> 下面加：
<ResumeBanner />
```

- [ ] **Step 8: 验证编译**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 仅因为 VoicesTable / TasksTable / SynthCard / BatchCard / RecordCard 还没写而报缺失 module 错误。下一任务 23 立即补齐 — 暂可加 `// @ts-ignore` 或先跳过 commit，建议把 22+23 一次提交。

- [ ] **Step 9: Commit（与 Task 23 合并）**

不立即 commit。Task 23 完成后一次性 commit。

---

## Task 23: blocks 组件 — VoicesTable / TasksTable / SynthCard / BatchCard / RecordCard

**Files:**
- Create: `src/app/blocks/VoicesTable.tsx`
- Create: `src/app/blocks/TasksTable.tsx`
- Create: `src/app/blocks/SynthCard.tsx`
- Create: `src/app/blocks/BatchCard.tsx`
- Create: `src/app/blocks/RecordCard.tsx`

- [ ] **Step 1: VoicesTable.tsx**

```tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { COLORS } from '../theme.js';

interface Entry { id: string; name?: string; created?: string; group: string }

export default function VoicesTable({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) return <box paddingX={1}><text color={COLORS.meta}>(没有音色)</text></box>;
  return (
    <box flexDirection="column" borderStyle="single" paddingX={1}>
      <text color={COLORS.meta}>{'id'.padEnd(24)}{'group'.padEnd(18)}{'created'.padEnd(12)}name</text>
      {entries.map((e) => (
        <text key={e.id + e.group}>
          <text color={COLORS.hi}>{e.id.padEnd(24)}</text>
          <text color={COLORS.meta}>{e.group.padEnd(18)}{(e.created || '-').padEnd(12)}</text>
          {e.name || ''}
        </text>
      ))}
    </box>
  );
}
```

- [ ] **Step 2: TasksTable.tsx**

```tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { COLORS } from '../theme.js';

interface Row { task_id: string; status: string; voice?: string; output?: string }

const colorFor = (s: string) =>
  s === 'success' ? COLORS.ok : s === 'failed' || s === 'expired' ? COLORS.err : COLORS.warn;

export default function TasksTable({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <box paddingX={1}><text color={COLORS.meta}>(no tasks)</text></box>;
  return (
    <box flexDirection="column" borderStyle="single" paddingX={1}>
      <text color={COLORS.meta}>{'task_id'.padEnd(20)}{'status'.padEnd(12)}{'voice'.padEnd(20)}output</text>
      {rows.map((r) => (
        <text key={r.task_id}>
          <text color={COLORS.hi}>{r.task_id.padEnd(20)}</text>
          <text color={colorFor(r.status)}>{r.status.padEnd(12)}</text>
          <text color={COLORS.meta}>{(r.voice || '-').padEnd(20)}</text>
          {r.output || ''}
        </text>
      ))}
    </box>
  );
}
```

- [ ] **Step 3: SynthCard.tsx**

```tsx
import React, { useEffect, useState } from 'react';
import { box, text } from '@opentui/react';
import { useTaskState } from '../providers/TaskProviderReact.js';
import { COLORS, SPINNER, ICONS } from '../theme.js';

export default function SynthCard({ taskRef }: { taskRef: string }) {
  const s = useTaskState(taskRef);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (s.status === 'success' || s.status === 'failed' || s.status === 'abandoned') return;
    const id = setInterval(() => setTick((x) => x + 1), 100);
    return () => clearInterval(id);
  }, [s.status]);

  const elapsed = ((s.endedAt || Date.now()) - s.startedAt) / 1000;
  const head =
    s.status === 'success' ? <text color={COLORS.ok}>{ICONS.ok} done in {elapsed.toFixed(1)}s</text> :
    s.status === 'failed'  ? <text color={COLORS.err}>{ICONS.err} {s.error || 'failed'}</text> :
                             <text color={COLORS.warn}>{SPINNER[tick % SPINNER.length]} {s.status} {elapsed.toFixed(1)}s</text>;

  return (
    <box borderStyle="single" paddingX={1} flexDirection="column">
      <text>
        <text color={COLORS.meta}>task </text>
        <text color={COLORS.hi}>{s.task_id || '...'}</text>
        <text> · </text>
        {head}
      </text>
      <text color={COLORS.meta}>voice {s.voice_id || '?'}    poll #{s.pollCount}</text>
      {s.text_preview && <text color={COLORS.meta}>text  {s.text_preview}</text>}
      {s.status === 'success' && <text>→ {s.output}</text>}
    </box>
  );
}
```

- [ ] **Step 4: BatchCard.tsx**

```tsx
import React, { useEffect, useState } from 'react';
import { box, text } from '@opentui/react';
import { useBatchState } from '../providers/BatchProviderReact.js';
import { COLORS, SPINNER, ICONS, bar } from '../theme.js';

export default function BatchCard({ batchId }: { batchId: string }) {
  const s = useBatchState(batchId);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (s.finished_at) return;
    const id = setInterval(() => setTick((x) => x + 1), 100);
    return () => clearInterval(id);
  }, [s.finished_at]);

  const ok = s.items.filter((i) => i.status === 'success').length;
  const sk = s.items.filter((i) => i.status === 'skipped').length;
  const fail = s.items.filter((i) => i.status === 'failed').length;
  const total = s.items.length;
  const done = ok + sk + fail;

  const head = s.finished_at
    ? <text color={fail ? COLORS.err : COLORS.ok}>{fail ? ICONS.err : ICONS.ok} batch {s.id} done</text>
    : <text color={COLORS.warn}>{SPINNER[tick % SPINNER.length]} batch {s.id}</text>;

  return (
    <box borderStyle="single" paddingX={1} flexDirection="column">
      {head}
      <text color={COLORS.meta}>{bar(done, total)}  {done}/{total}  ✓{ok}  ⚠{sk}  ✗{fail}</text>
      {s.items.map((it) => (
        <text key={it.input}>
          <text color={
            it.status === 'success' ? COLORS.ok :
            it.status === 'failed' ? COLORS.err :
            it.status === 'pending' ? COLORS.meta : COLORS.warn
          }>{it.status.padEnd(10)}</text>
          {' '}{it.input}
        </text>
      ))}
    </box>
  );
}
```

- [ ] **Step 5: RecordCard.tsx — 当前先做静态版本**

```tsx
import React from 'react';
import { box, text } from '@opentui/react';
import { COLORS, ICONS } from '../theme.js';
export default function RecordCard({ recordRef }: { recordRef: string }) {
  return (
    <box borderStyle="single" paddingX={1}>
      <text color={COLORS.ok}>{ICONS.ok} {recordRef}</text>
    </box>
  );
}
```

（实时录音电平条留作未来 nice-to-have；当前 `/record` 命令仍走 `text` block，本组件留接口。）

- [ ] **Step 6: 验证编译**

Run: `npx tsc -p tsconfig.json --noEmit`
Expected: 通过。

- [ ] **Step 7: Commit（22+23 合并提交）**

```bash
git add src/app/layout/ src/app/blocks/ src/repl/run.ts src/app/App.tsx
git commit -m "feat(app): TUI layout + blocks (Header/Hint/Scrollback/Prompt + cards/tables)"
```

---

## Task 24: bin/headless.ts — 子命令直跑

**Files:**
- Create: `src/bin/headless.ts`
- Test: `tests/bin/headless.test.ts`（仅参数解析与 dispatcher 路由，不真打 API）

- [ ] **Step 1: 写失败测试**

```ts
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/bin/headless.test.ts`
Expected: FAIL.

- [ ] **Step 3: 实现 headless.ts**

```ts
import { Command } from 'commander';
import path from 'node:path';
import { ApiClient } from '../api/client.js';
import { loadConfig, migrateDotEnv } from '../store/config.js';
import { loadSession, setSessionKey, SessionKey } from '../store/session.js';
import { listVoices } from '../api/voice.js';
import { TaskBus } from '../app/providers/TaskProvider.js';
import { BatchBus } from '../app/providers/BatchProvider.js';
import { buildT2APayload } from '../repl/payload.js';
import { record as recordAudio } from '../audio/record.js';
import { uploadFile } from '../api/files.js';
import { cloneVoice } from '../api/voice.js';
import { aggregateTasks, readTaskEvents } from '../store/tasks.js';

async function makeBuses(): Promise<{ api: ApiClient; tasks: TaskBus; batches: BatchBus }> {
  await migrateDotEnv(process.cwd());
  const cfg = await loadConfig();
  if (!cfg.apiKey) {
    console.error('未配置 api key。先运行: voice-gen auth set --api-key sk-...');
    process.exit(2);
  }
  const api = new ApiClient({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' });
  return { api, tasks: new TaskBus(api), batches: new BatchBus(api) };
}

export function buildHeadlessProgram(): Command {
  const program = new Command('voice-gen');

  program.command('voices').action(async () => {
    const { api } = await makeBuses();
    const r = await listVoices(api, 'all');
    console.log(JSON.stringify(r, null, 2));
  });

  program.command('record <out>')
    .option('-d, --duration <sec>', '', '60')
    .action(async (out: string, opts: { duration: string }) => {
      const r = await recordAudio({ output: path.isAbsolute(out) ? out : `samples/${out}`, durationSec: Number(opts.duration) });
      console.log(`recorded ${r.path} (${r.bytes} bytes)`);
    });

  program.command('clone <sample>')
    .requiredOption('--voice <id>')
    .option('--preview <text>')
    .action(async (sample: string, opts: { voice: string; preview?: string }) => {
      const { api } = await makeBuses();
      const file = await uploadFile(api, sample, 'voice_clone');
      const r = await cloneVoice(api, { fileId: file.file_id, voiceId: opts.voice, previewText: opts.preview });
      console.log(JSON.stringify(r, null, 2));
    });

  program.command('synth <text>')
    .option('--voice <id>')
    .option('-o, --output <path>')
    .option('--speed <n>')
    .option('--pitch <n>')
    .option('--vol <n>')
    .option('--emotion <name>')
    .option('--format <fmt>')
    .option('--rate <hz>')
    .option('--bitrate <bps>')
    .option('--channels <n>')
    .option('--model <name>')
    .option('--language-boost <name>')
    .option('-f, --text-file <path>')
    .action(async (text: string, opts: Record<string, string | undefined>) => {
      const { api, tasks } = await makeBuses();
      const session = await loadSession();
      const payload = buildT2APayload({
        session, text,
        textFromFile: opts['text-file'],
        opts: opts as Record<string, string | boolean>,
      });
      const out = path.resolve(opts.output || `output/synth-${Date.now()}.mp3`);
      const ref = tasks.startSynth({ payload, output: out });
      const final = await tasks.waitForFinish(ref);
      console.log(JSON.stringify({ task_id: final.task_id, output: final.output, status: final.status }));
    });

  program.command('batch')
    .option('-d, --input-dir <dir>', '', 'input')
    .option('-O, --output-dir <dir>', '', 'output')
    .option('--voice <id>')
    .option('--concurrency <n>', '', '1')
    .option('--overwrite')
    .option('--continue-on-error')
    .option('--pattern <glob>', '', '*.json')
    .action(async (opts) => {
      const { batches } = await makeBuses();
      const session = await loadSession();
      const ref = batches.start({
        inputDir: path.resolve(opts.inputDir),
        outputDir: path.resolve(opts.outputDir),
        voice: opts.voice ?? session.voice,
        concurrency: Number(opts.concurrency || 1),
        overwrite: !!opts.overwrite,
        continueOnError: !!opts.continueOnError,
        pattern: opts.pattern,
      });
      const final = await batches.waitForFinish(ref);
      const fail = final.items.filter((i) => i.status === 'failed').length;
      const ok = final.items.filter((i) => i.status === 'success').length;
      console.log(`batch ${final.id}: ok=${ok} failed=${fail} total=${final.items.length}`);
      if (fail > 0) process.exit(1);
    });

  program.command('tasks')
    .option('--status <s>')
    .option('--limit <n>', '', '50')
    .action(async (opts) => {
      const events = await readTaskEvents();
      let rows = aggregateTasks(events);
      if (opts.status) rows = rows.filter((r) => String(r.status || '').toLowerCase() === opts.status.toLowerCase());
      console.log(JSON.stringify(rows.slice(0, Number(opts.limit)), null, 2));
    });

  program.command('use <key> <value>').action(async (key: string, value: string) => {
    const allowed: SessionKey[] = ['voice', 'model', 'speed', 'format', 'emotion', 'language'];
    if (!allowed.includes(key as SessionKey)) {
      console.error(`未知 key: ${key}`);
      process.exit(2);
    }
    if (key === 'speed') await setSessionKey('speed', Number(value));
    else if (key === 'format') {
      if (!['mp3', 'flac', 'pcm'].includes(value)) { console.error('format 必须是 mp3 / flac / pcm'); process.exit(2); }
      await setSessionKey('format', value as 'mp3' | 'flac' | 'pcm');
    } else await setSessionKey(key as SessionKey, value as never);
    console.log(`set ${key} = ${value}`);
  });

  program.command('show').action(async () => {
    console.log(JSON.stringify(await loadSession(), null, 2));
  });

  program.command('auth').command('set')
    .requiredOption('--api-key <k>')
    .option('--base-url <u>')
    .action(async (opts: { apiKey: string; baseUrl?: string }) => {
      const { saveConfig, loadConfig } = await import('../store/config.js');
      const cur = await loadConfig();
      await saveConfig({ ...cur, apiKey: opts.apiKey, ...(opts.baseUrl ? { baseUrl: opts.baseUrl } : {}) });
      console.log('saved');
    });

  return program;
}
```

- [ ] **Step 4: 跑测试确认通过 + tsc**

```bash
npx vitest run tests/bin/headless.test.ts
npx tsc -p tsconfig.json --noEmit
```
Expected: PASS 2/2，编译过。

- [ ] **Step 5: Commit**

```bash
git add src/bin/headless.ts tests/bin/headless.test.ts
git commit -m "feat(bin): headless cli for ci/scripts"
```

---

## Task 25: src/index.ts — 入口分流

**Files:**
- Create: `src/index.ts`

- [ ] **Step 1: 实现入口**

```ts
#!/usr/bin/env node
import { buildHeadlessProgram } from './bin/headless.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    const program = buildHeadlessProgram();
    await program.parseAsync(process.argv);
    return;
  }
  const { render } = await import('@opentui/react');
  const { default: App } = await import('./app/App.js');
  render(<App />);
}

main().catch((e) => {
  console.error(`[error] ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
```

注：因 `index.ts` 含 JSX，文件名应保留 `.ts`+`tsx` JSX 配置，或改为 `index.tsx`。这里改为 `src/index.tsx` 更稳。

- [ ] **Step 2: 调整 tsconfig 与 package.json**

如果改 `index.tsx`：

`package.json` 不需要改（`bin` 仍然指向 `dist/index.js`，tsc 会 emit `dist/index.js`）。

- [ ] **Step 3: tsc 编译通过**

Run: `npx tsc -p tsconfig.json`
Expected: 0 errors。`dist/index.js` 已生成。

- [ ] **Step 4: Commit**

```bash
git add src/index.tsx
git commit -m "feat(bin): unified entry — headless when args, TUI when bare"
```

---

## Task 26: 端到端验证 + 旧文件清理

**Files:**
- Modify: README.md
- Delete: `src/cli.legacy.js` `src/minimax.js` `src/record.js` `src/tasks.js` `synth.example.json`
- Modify: `.claude/skills/using-voice-gen/SKILL.md`

- [ ] **Step 1: 手动跑一次 headless（mock 不上 API 时直接看错处理）**

不需要真 key，先跑 `--help`：

```bash
npm run build
node dist/index.js --help
node dist/index.js show
node dist/index.js auth set --api-key sk-test
node dist/index.js show
```

期望：`--help` 列出所有子命令；`auth set` 把 key 写到 `~/.config/voice-gen/config.json`；`show` 打印当前 session。

- [ ] **Step 2: 手动 TUI smoke**

```bash
node dist/index.js
```

期望：终端进入 TUI，Header 显示当前 voice/model/format，Prompt 在底部。输入 `/help` 回车后看到命令列表。`/quit` 或 Ctrl-D 退出。

- [ ] **Step 3: 删除旧文件**

```bash
git rm src/cli.legacy.js src/minimax.js src/record.js src/tasks.js synth.example.json
```

- [ ] **Step 4: 重写 README.md**

```md
# voice-gen

录制麦克风样本 → 在 MiniMax 复刻音色 → 用该音色合成音频。

## 用法

两种模式：REPL（默认）和 headless（带子命令）。

### REPL

```bash
voice-gen
```

进入 TUI 后：

- 第一次先 `/auth set --api-key sk-...`
- `/voices` 列音色，`/use voice <id>` 设默认
- `/synth "你好" -o output/hello.mp3`
- 批量：`/batch --input-dir input --voice <id>`
- `/help` 看全部命令

### Headless（脚本 / CI）

```bash
voice-gen synth "你好" --voice myvoice -o output/hello.mp3
voice-gen batch --voice myvoice
voice-gen tasks --status processing
```

## 数据位置

- 配置 / 任务记录 / 批量状态：`~/.config/voice-gen/`
- 仓库内：`samples/`（录音）、`input/`（批量配置 *.json）、`output/`（成品）

## 准备

```bash
brew install ffmpeg
npm install
npm run build
voice-gen auth set --api-key sk-...
```

## 注意

- 复刻音色 7 天未调用会被自动删除。
- 异步合成下载链接 9 小时内有效。
- 样本要求：mp3 / m4a / wav，10 秒 – 5 分钟，≤ 20 MB。
```

- [ ] **Step 5: 重写 using-voice-gen skill**

把 `.claude/skills/using-voice-gen/SKILL.md` 的所有 `node src/cli.js synth …` 示例替换成两套：

- REPL 例：`/synth "你好" -o output/hello.mp3`
- Headless 例：`voice-gen synth "你好" --voice myvoice -o output/hello.mp3`

「目录约定」段把 `.voice-gen/tasks.jsonl` 改为 `~/.config/voice-gen/tasks.jsonl`，把 `.env` 改为 `~/.config/voice-gen/config.json`。

`/synth -f` 取代 `--text-from-file`；`--voice` 取代 `--voice-id` / `-i`。其它写稿、多角色 review、停顿打磨章节保留不动。

- [ ] **Step 6: 跑全套测试**

Run: `npm test`
Expected: 所有 `tests/` 全部通过。

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: drop legacy js sources and synth.example.json; rewrite README and skill"
```

---

## Self-Review

**Spec coverage:**

- 入口形态 B（headless + TUI）→ Task 24/25 ✓
- REPL 斜杠命令 → Task 11/12/13/14/15/17/18/19 ✓
- 单列 Header/Scrollback/Prompt/Hint 布局 → Task 22 ✓
- ResumeBanner（task + batch）→ Task 22 + Task 5 `listUnfinishedRecent` + Task 6 `listOpenBatches` ✓
- 持久化到 `~/.config/voice-gen/` → Task 1/3/4/5/6/7 ✓
- atomic-write → Task 2 ✓
- `.env` 迁移 → Task 3 + Task 21 ConfigProvider 启动调用 ✓
- 任务状态机 + 9 小时未完成扫描 → Task 5/16 ✓
- 批量持久化 + resume → Task 6/19 ✓
- TypeScript 重写 → Task 0 起 ✓
- mmx 风格命名 (`--voice` / `-o` / `-f --text-file` / 位置文本) → Task 17 synth、Task 24 headless ✓
- TUI 视觉规则（颜色/边框/spinner/进度条/卡片定格）→ Task 20 theme + Task 23 cards ✓
- Ctrl-C 取消任务、Ctrl-D 退出 → **GAP**：Prompt 当前没有显式接 Ctrl-C 取消 in-flight task 的逻辑（opentui input 的具体事件留待 Task 26 联调时补；如不可行则记录到 follow-up）。
- 多行命令 `\` 续行 → **GAP**：未实现，留作 follow-up（spec 提到但优先级不高）。
- Tab 补全 → **GAP**：未实现，留作 follow-up。
- 终端 < 10 行拒绝启动 → **GAP**：未实现，留 follow-up。

**Placeholder scan:** 无 TBD/TODO；所有步骤含完整代码或具体命令。

**Type consistency:**
- TaskBus / BatchBus 方法签名 (`startSynth` / `start` / `attachExisting` / `hydrate` / `resume` / `waitForFinish` / `getState` / `subscribe`) 在 Task 16/18/19/21/24 中保持一致。
- BlockSpec 的 `kind: 'record'` 在 types 里有但当前没有命令产出 record block（Task 14 `/record` 返回 text）；Task 23 的 RecordCard 仅占位，spec 一致。
- `Session` 的 `format` 类型 `'mp3' | 'flac' | 'pcm'` 与 `/use format` 校验一致（Task 4/13/24）。

**Scope check:** 计划聚焦在仓库 TUI 重构，不跨子系统；可单 plan 完成。

**Gaps to follow-up（可在执行后补）：**
1. Ctrl-C 在 in-flight task 上写 `abandoned` 事件并取消轮询。
2. 多行命令、Tab 补全、终端尺寸守卫。
3. RecordCard 实时进度条（接 `record({ onProgress })`）。
