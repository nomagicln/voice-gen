import { useEffect, useState } from 'react';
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
    s.status === 'success'
      ? <text fg={COLORS.ok}>{`${ICONS.ok} done in ${elapsed.toFixed(1)}s`}</text>
      : s.status === 'failed'
      ? <text fg={COLORS.err}>{`${ICONS.err} ${s.error || 'failed'}`}</text>
      : <text fg={COLORS.warn}>{`${SPINNER[tick % SPINNER.length]} ${s.status} ${elapsed.toFixed(1)}s`}</text>;

  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      <box flexDirection="row">
        <text fg={COLORS.meta}>{'task '}</text>
        <text fg={COLORS.hi}>{s.task_id || '...'}</text>
        <text>{' · '}</text>
        {head}
      </box>
      <text fg={COLORS.meta}>{`voice ${s.voice_id || '?'}    poll #${s.pollCount}`}</text>
      {s.text_preview ? <text fg={COLORS.meta}>{`text  ${s.text_preview}`}</text> : null}
      {s.status === 'success' ? <text>{`→ ${s.output}`}</text> : null}
    </box>
  );
}
