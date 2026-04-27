import { COLORS } from '../theme.js';
import { padRight, visibleWidth } from '../../util/width.js';

interface Row { task_id: string; status: string; voice?: string; output?: string }

const ID_W = 24;
const STATUS_W = 12;
const VOICE_W = 20;

function clip(s: string, n: number): string {
  return visibleWidth(s) <= n ? s : s.slice(0, Math.max(0, n - 1)) + '…';
}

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
  const header = `${padRight('task_id', ID_W)}${padRight('status', STATUS_W)}${padRight('voice', VOICE_W)}output`;
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      <text fg={COLORS.meta}>{header}</text>
      {rows.map((r) => (
        <box key={r.task_id} flexDirection="row">
          <text fg={COLORS.hi}>{padRight(clip(r.task_id, ID_W - 1), ID_W)}</text>
          <text fg={colorFor(r.status)}>{padRight(r.status, STATUS_W)}</text>
          <text fg={COLORS.meta}>{padRight(clip(r.voice || '-', VOICE_W - 1), VOICE_W)}</text>
          <text>{r.output || ''}</text>
        </box>
      ))}
    </box>
  );
}
