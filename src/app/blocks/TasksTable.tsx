import { COLORS } from '../theme.js';

interface Row { task_id: string; status: string; voice?: string; output?: string }

const colorFor = (s: string) =>
  s === 'success' ? COLORS.ok : s === 'failed' || s === 'expired' ? COLORS.err : COLORS.warn;

export default function TasksTable({ rows }: { rows: Row[] }) {
  if (rows.length === 0) {
    return (
      <box paddingLeft={1} paddingRight={1}>
        <text fg={COLORS.meta}>(no tasks)</text>
      </box>
    );
  }
  const header = `${'task_id'.padEnd(20)}${'status'.padEnd(12)}${'voice'.padEnd(20)}output`;
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      <text fg={COLORS.meta}>{header}</text>
      {rows.map((r) => (
        <box key={r.task_id} flexDirection="row">
          <text fg={COLORS.hi}>{r.task_id.padEnd(20)}</text>
          <text fg={colorFor(r.status)}>{r.status.padEnd(12)}</text>
          <text fg={COLORS.meta}>{(r.voice || '-').padEnd(20)}</text>
          <text>{r.output || ''}</text>
        </box>
      ))}
    </box>
  );
}
