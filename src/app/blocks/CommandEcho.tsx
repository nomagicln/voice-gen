import { COLORS } from '../theme.js';
export default function CommandEcho({ line }: { line: string }) {
  return (
    <box paddingLeft={1} paddingRight={1}>
      <text fg={COLORS.cmd}>{`> ${line}`}</text>
    </box>
  );
}
