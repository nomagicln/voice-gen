export interface ParsedCommand {
  name: string;
  positional: string[];
  options: Record<string, string | boolean>;
}

export type BlockSpec =
  | { kind: 'text'; lines: string[] }
  | { kind: 'error'; title: string; detail?: string }
  | { kind: 'voices'; entries: { id: string; name?: string; created?: string; group: string }[] }
  | { kind: 'tasks'; rows: { task_id: string; status: string; voice?: string; output?: string }[] }
  | { kind: 'synth'; taskRef: string }
  | { kind: 'batch'; batchId: string }
  | { kind: 'record'; recordRef: string }
  | { kind: 'pending'; label?: string };

import type { TaskBus } from '../app/providers/TaskProvider.js';
import type { BatchBus } from '../app/providers/BatchProvider.js';
import type { AppConfig } from '../store/config.js';
import type { Session } from '../store/session.js';
import type { ApiClient } from '../api/client.js';

export interface RunCtx {
  config: AppConfig;
  session: Session;
  api: ApiClient;
  taskBus: TaskBus;
  batchBus: BatchBus;
}
