import { COLORS } from '../theme.js';

interface Entry { id: string; name?: string; created?: string; group: string }

export default function VoicesTable({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) {
    return (
      <box paddingLeft={1} paddingRight={1}>
        <text fg={COLORS.meta}>(没有音色)</text>
      </box>
    );
  }
  const header = `${'id'.padEnd(24)}${'group'.padEnd(18)}${'created'.padEnd(12)}name`;
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      <text fg={COLORS.meta}>{header}</text>
      {entries.map((e) => {
        const meta = `${e.group.padEnd(18)}${(e.created || '-').padEnd(12)}`;
        return (
          <box key={e.id + e.group} flexDirection="row">
            <text fg={COLORS.hi}>{e.id.padEnd(24)}</text>
            <text fg={COLORS.meta}>{meta}</text>
            <text>{e.name || ''}</text>
          </box>
        );
      })}
    </box>
  );
}
