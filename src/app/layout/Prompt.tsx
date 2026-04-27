import { useState } from 'react';
import { dispatch } from '../../repl/run.js';
import { useConfig } from '../providers/ConfigProvider.js';
import { useSession } from '../providers/SessionProvider.js';
import { useTaskBus } from '../providers/TaskProviderReact.js';
import { useBatchBus } from '../providers/BatchProviderReact.js';
import { ApiClient } from '../../api/client.js';
import { TaskBus } from '../providers/TaskProvider.js';
import { BatchBus } from '../providers/BatchProvider.js';
import { pushBlock, updateBlockSpec, clearBlocks } from './Scrollback.js';

export default function Prompt() {
  const cfg = useConfig();
  const session = useSession();
  let taskBus: TaskBus | null = null;
  let batchBus: BatchBus | null = null;
  try { taskBus = useTaskBus(); } catch { taskBus = null; }
  try { batchBus = useBatchBus(); } catch { batchBus = null; }

  const [val, setVal] = useState('');

  const onSubmit = async (line: string) => {
    if (!line.trim()) return;
    const id = pushBlock(line, null);
    if (line.trim() === '/clear') { clearBlocks(); setVal(''); return; }
    const api = new ApiClient({ apiKey: cfg.apiKey || '', baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' });
    const spec = await dispatch(
      { config: cfg, session, api, taskBus: taskBus as TaskBus, batchBus: batchBus as BatchBus },
      line,
    );
    updateBlockSpec(id, spec);
    setVal('');
  };

  return (
    <box paddingLeft={1} paddingRight={1}>
      <input
        value={val}
        onChange={setVal as never}
        onSubmit={onSubmit as never}
        placeholder="/help"
        focused
      />
    </box>
  );
}
