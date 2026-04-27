import { COLORS, ICONS } from '../theme.js';

export default function RecordCard({ recordRef }: { recordRef: string }) {
  return (
    <box border paddingLeft={1} paddingRight={1}>
      <text fg={COLORS.ok}>{`${ICONS.ok} ${recordRef}`}</text>
    </box>
  );
}
