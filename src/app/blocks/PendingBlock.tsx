import { useEffect, useState } from 'react';
import { COLORS, SPINNER } from '../theme.js';

export default function PendingBlock({ label }: { label?: string }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), 80);
    return () => clearInterval(id);
  }, []);
  return (
    <box paddingLeft={1} paddingRight={1} flexDirection="row">
      <text fg={COLORS.warn}>{SPINNER[tick % SPINNER.length]}</text>
      <text fg={COLORS.meta}>{` ${label || 'running…'}`}</text>
    </box>
  );
}
