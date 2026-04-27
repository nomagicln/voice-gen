import { useEffect, useRef, useState } from 'react';
import { useKeyboard } from '@opentui/react';
import { COLORS } from '../theme.js';

const WINDOW_MS = 1500;

export default function ExitGuard() {
  const [armed, setArmed] = useState(false);
  const lastRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useKeyboard((e) => {
    if (!(e.ctrl && e.name === 'c')) return;
    const now = Date.now();
    if (armed && now - lastRef.current <= WINDOW_MS) {
      process.exit(0);
    }
    lastRef.current = now;
    setArmed(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setArmed(false), WINDOW_MS);
  });

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  if (!armed) return null;
  return (
    <box paddingLeft={1} paddingRight={1} flexShrink={0}>
      <text fg={COLORS.warn}>再按一次 Ctrl-C 退出</text>
    </box>
  );
}
