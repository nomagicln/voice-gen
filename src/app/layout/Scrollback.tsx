import { useEffect, useRef, useState } from 'react';
import type { ScrollBoxRenderable } from '@opentui/core';
import CommandEcho from '../blocks/CommandEcho.js';
import TextBlock from '../blocks/TextBlock.js';
import ErrorBlock from '../blocks/ErrorBlock.js';
import VoicesTable from '../blocks/VoicesTable.js';
import TasksTable from '../blocks/TasksTable.js';
import SynthCard from '../blocks/SynthCard.js';
import BatchCard from '../blocks/BatchCard.js';
import RecordCard from '../blocks/RecordCard.js';
import PendingBlock from '../blocks/PendingBlock.js';
import { BlockSpec } from '../../repl/types.js';

export interface BlockEntry { id: number; line: string; spec: BlockSpec | null }

const subs = new Set<(b: BlockEntry[]) => void>();
let blocks: BlockEntry[] = [];
let nextId = 1;
let scrollboxRef: ScrollBoxRenderable | null = null;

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

export function scrollBy(delta: number): void {
  scrollboxRef?.scrollBy({ x: 0, y: delta });
}

export function scrollPage(direction: 1 | -1): void {
  scrollboxRef?.scrollBy({ x: 0, y: direction }, 'viewport');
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
    case 'pending': return <PendingBlock label={s.label} />;
  }
}

export default function Scrollback() {
  const [list, setList] = useState<BlockEntry[]>(blocks);
  const localRef = useRef<ScrollBoxRenderable | null>(null);
  useEffect(() => {
    const fn = (b: BlockEntry[]) => setList(b);
    subs.add(fn);
    return () => { subs.delete(fn); };
  }, []);
  useEffect(() => {
    scrollboxRef = localRef.current;
    return () => { scrollboxRef = null; };
  }, []);
  return (
    <scrollbox ref={localRef as never} flexGrow={1} stickyScroll stickyStart="bottom">
      {list.map((b) => (
        <box flexDirection="column" key={b.id}>
          <CommandEcho line={b.line} />
          {renderSpec(b.spec)}
        </box>
      ))}
    </scrollbox>
  );
}
