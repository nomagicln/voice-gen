import { useEffect, useState } from 'react';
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
    ? <text fg={fail ? COLORS.err : COLORS.ok}>{`${fail ? ICONS.err : ICONS.ok} batch ${s.id} done`}</text>
    : <text fg={COLORS.warn}>{`${SPINNER[tick % SPINNER.length]} batch ${s.id}`}</text>;

  const colorForItem = (st: string) =>
    st === 'success' ? COLORS.ok :
    st === 'failed' ? COLORS.err :
    st === 'pending' ? COLORS.meta : COLORS.warn;

  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      {head}
      <text fg={COLORS.meta}>{`${bar(done, total)}  ${done}/${total}  ✓${ok}  ⚠${sk}  ✗${fail}`}</text>
      {s.items.map((it) => (
        <box key={it.input} flexDirection="row">
          <text fg={colorForItem(it.status)}>{it.status.padEnd(10)}</text>
          <text>{` ${it.input}`}</text>
        </box>
      ))}
    </box>
  );
}
