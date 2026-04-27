import { COLORS } from '../theme.js';
export default function ErrorBlock({ title, detail }: { title: string; detail?: string }) {
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column">
      <text fg={COLORS.err}>{`✗ ${title}`}</text>
      {detail ? <text fg={COLORS.meta}>{detail}</text> : null}
    </box>
  );
}
