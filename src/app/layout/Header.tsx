import { useSession } from '../providers/SessionProvider.js';
import { useConfig } from '../providers/ConfigProvider.js';
import { COLORS } from '../theme.js';

export default function Header() {
  const s = useSession();
  const cfg = useConfig();
  const ok = !!cfg.apiKey;
  const crumbs = [s.voice ?? 'no voice', s.model ?? 'no model', s.format ?? 'mp3'].join(' · ');
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="row" flexShrink={0}>
      <text fg={COLORS.fg}>{`voice-gen · ${crumbs}    `}</text>
      <text fg={ok ? COLORS.ok : COLORS.err}>{ok ? '● api ok' : '● not authed'}</text>
    </box>
  );
}
