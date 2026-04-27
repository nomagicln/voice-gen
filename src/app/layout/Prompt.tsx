import { useEffect, useRef, useState } from 'react';
import { useKeyboard } from '@opentui/react';
import { RenderableEvents, type InputRenderable } from '@opentui/core';
import { dispatch } from '../../repl/run.js';
import { listCommands } from '../../repl/commands/index.js';
import { useConfig } from '../providers/ConfigProvider.js';
import { useSession } from '../providers/SessionProvider.js';
import { useTaskBus } from '../providers/TaskProviderReact.js';
import { useBatchBus } from '../providers/BatchProviderReact.js';
import { ApiClient } from '../../api/client.js';
import { TaskBus } from '../providers/TaskProvider.js';
import { BatchBus } from '../providers/BatchProvider.js';
import { pushBlock, updateBlockSpec, clearBlocks, scrollBy, scrollPage } from './Scrollback.js';
import { COLORS } from '../theme.js';

function commonPrefix(strs: string[]): string {
  if (strs.length === 0) return '';
  let p = strs[0];
  for (let i = 1; i < strs.length; i++) {
    while (!strs[i].startsWith(p)) p = p.slice(0, -1);
    if (!p) return '';
  }
  return p;
}

export default function Prompt() {
  const cfg = useConfig();
  const session = useSession();
  let taskBus: TaskBus | null = null;
  let batchBus: BatchBus | null = null;
  try { taskBus = useTaskBus(); } catch { taskBus = null; }
  try { batchBus = useBatchBus(); } catch { batchBus = null; }

  const [val, setVal] = useState('');
  const inputRef = useRef<InputRenderable | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const refocus = () => {
      queueMicrotask(() => {
        if (inputRef.current) inputRef.current.focus();
      });
    };
    el.on(RenderableEvents.BLURRED, refocus);
    return () => { el.off(RenderableEvents.BLURRED, refocus); };
  }, []);

  useKeyboard((e) => {
    if (e.ctrl && e.name === 'l') {
      clearBlocks();
      inputRef.current?.focus();
      return;
    }
    if (e.name === 'escape') {
      inputRef.current?.focus();
      return;
    }
    if (e.shift && e.name === 'up') { scrollBy(-1); return; }
    if (e.shift && e.name === 'down') { scrollBy(1); return; }
    if (e.shift && e.name === 'left') { scrollPage(-1); return; }
    if (e.shift && e.name === 'right') { scrollPage(1); return; }
    if (e.name !== 'tab') return;
    const m = val.match(/^\/([A-Za-z][A-Za-z0-9_-]*)?$/);
    if (!m) return;
    const prefix = m[1] ?? '';
    const matches = listCommands()
      .map((c) => c.name)
      .filter((n) => n.startsWith(prefix));
    if (matches.length === 0) return;
    if (matches.length === 1) {
      setVal(`/${matches[0]} `);
      return;
    }
    const cp = commonPrefix(matches);
    if (cp.length > prefix.length) {
      setVal(`/${cp}`);
    } else {
      pushBlock(val, { kind: 'text', lines: [matches.map((n) => `/${n}`).join('  ')] });
    }
  });

  const onSubmit = async (line: string) => {
    if (!line.trim()) {
      pushBlock('', null);
      setVal('');
      inputRef.current?.focus();
      return;
    }
    const id = pushBlock(line, { kind: 'pending', label: line.trim().slice(0, 60) });
    if (line.trim() === '/clear') { clearBlocks(); setVal(''); inputRef.current?.focus(); return; }
    const api = new ApiClient({ apiKey: cfg.apiKey || '', baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' });
    const spec = await dispatch(
      { config: cfg, session, api, taskBus: taskBus as TaskBus, batchBus: batchBus as BatchBus },
      line,
    );
    updateBlockSpec(id, spec);
    setVal('');
    inputRef.current?.focus();
  };

  return (
    <box border={['top', 'bottom']} paddingLeft={1} paddingRight={1} flexShrink={0} flexDirection="row">
      <text fg={COLORS.cmd}>{'> '}</text>
      <input
        ref={inputRef as never}
        value={val}
        onInput={setVal as never}
        onSubmit={onSubmit as never}
        placeholder="/help"
        focused
        flexGrow={1}
      />
    </box>
  );
}
