import { COLORS } from '../theme.js';
export default function CommandEcho({ line }: { line: string }) {
  if (!line) return <box paddingLeft={1} paddingRight={1}><text> </text></box>;
  return (
    <box paddingLeft={1} paddingRight={1} flexDirection="row">
      <text fg={COLORS.meta}>{'› '}</text>
      <text fg={COLORS.fg}>{line}</text>
    </box>
  );
}
