import { T2APayload } from '../../api/t2a.js';

export type TaskRef = string;

export interface TaskState {
  ref: TaskRef;
  status: 'creating' | 'submitted' | 'processing' | 'polling' | 'success' | 'failed' | 'abandoned';
  task_id?: string;
  file_id?: string;
  voice_id?: string;
  text_preview?: string;
  output: string;
  pollCount: number;
  startedAt: number;
  endedAt?: number;
  error?: string;
}

export interface StartSynthArgs {
  payload: T2APayload;
  output: string;
}
