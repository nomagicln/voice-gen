import { useEffect, useState } from 'react';
import { listUnfinishedRecent } from '../../store/tasks.js';
import { listOpenBatches } from '../../store/batch.js';
import { COLORS } from '../theme.js';

export default function ResumeBanner() {
  const [tasks, setTasks] = useState<string[]>([]);
  const [batches, setBatches] = useState<string[]>([]);
  useEffect(() => {
    listUnfinishedRecent().then((ts) => setTasks(ts.map((t) => t.task_id)));
    listOpenBatches().then(setBatches);
  }, []);
  if (tasks.length === 0 && batches.length === 0) return null;
  return (
    <box border paddingLeft={1} paddingRight={1} flexDirection="column" flexShrink={0}>
      {tasks.length > 0 ? (
        <text fg={COLORS.warn}>{`⚠ ${tasks.length} 个未完成任务: ${tasks.slice(0, 3).join(', ')} — /resume <id>`}</text>
      ) : null}
      {batches.length > 0 ? (
        <text fg={COLORS.err}>{`⚠ ${batches.length} 个未完成批量: ${batches.slice(0, 3).join(', ')} — /batch resume <id>`}</text>
      ) : null}
    </box>
  );
}
