import { COLORS } from '../theme.js';
export default function Hint() {
  return (
    <box paddingLeft={1} paddingRight={1} flexShrink={0}>
      <text fg={COLORS.meta}>Tab 补全 · PgUp/PgDn 翻页 · Shift+↑↓ 单步 · Ctrl-C×2 退出 · /help</text>
    </box>
  );
}
