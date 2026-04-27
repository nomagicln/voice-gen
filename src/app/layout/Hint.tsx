import { COLORS } from '../theme.js';
export default function Hint() {
  return (
    <box paddingLeft={1} paddingRight={1} flexShrink={0}>
      <text fg={COLORS.meta}>Tab 补全 · Shift+↑↓ 单行 · Shift+←→ 翻页 · Ctrl-C×2 退出 · /help</text>
    </box>
  );
}
