import { COLORS } from '../theme.js';
import { padRight, visibleWidth } from '../../util/width.js';

interface Entry { id: string; name?: string; created?: string; group: string }

const ID_W = 32;
const GROUP_W = 18;
const DATE_W = 12;

function clip(s: string, n: number): string {
  return visibleWidth(s) <= n ? s : s.slice(0, Math.max(0, n - 1)) + '…';
}

export default function VoicesTable({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) {
    return (
      <box paddingLeft={1} paddingRight={1}>
        <text fg={COLORS.meta}>(没有音色)</text>
      </box>
    );
  }
  const header = `${padRight('id', ID_W)}${padRight('group', GROUP_W)}${padRight('created', DATE_W)}name`;
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      <text fg={COLORS.meta}>{header}</text>
      {entries.map((e) => {
        const id = padRight(clip(e.id, ID_W - 1), ID_W);
        const group = padRight(e.group, GROUP_W);
        const created = padRight((e.created || '-').slice(0, 10), DATE_W);
        return (
          <box key={e.id + e.group} flexDirection="row">
            <text fg={COLORS.hi}>{id}</text>
            <text fg={COLORS.meta}>{`${group}${created}`}</text>
            <text>{e.name || ''}</text>
          </box>
        );
      })}
    </box>
  );
}
