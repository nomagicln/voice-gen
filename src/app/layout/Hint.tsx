import { COLORS } from '../theme.js';
export default function Hint() {
  return (
    <box paddingLeft={1} paddingRight={1} flexShrink={0}>
      <text fg={COLORS.meta}>Tab 补全 · ↑↓ 历史 · Shift+↑↓ 滚动 · Opt+拖动 选中 · Ctrl-L 清屏 · Ctrl-C×2 退出</text>
    </box>
  );
}
