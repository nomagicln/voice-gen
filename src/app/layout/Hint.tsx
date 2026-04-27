import { COLORS } from '../theme.js';
export default function Hint() {
  return (
    <box paddingLeft={1} paddingRight={1} flexShrink={0}>
      <text fg={COLORS.meta}>↑↓ history · Tab complete · Ctrl-C cancel · /help</text>
    </box>
  );
}
