import React, { createContext, useContext, useEffect, useState } from 'react';
import { TaskBus } from './TaskProvider.js';
import { TaskState, TaskRef } from './types.js';
import { ApiClient } from '../../api/client.js';
import { useConfig } from './ConfigProvider.js';

const Ctx = createContext<TaskBus | null>(null);

export function TaskProviderReact({ children }: { children: React.ReactNode }) {
  const cfg = useConfig();
  const [bus, setBus] = useState<TaskBus | null>(null);
  useEffect(() => {
    if (!cfg.apiKey) return;
    setBus(new TaskBus(new ApiClient({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' })));
  }, [cfg.apiKey, cfg.baseUrl]);
  return <Ctx.Provider value={bus}>{children}</Ctx.Provider>;
}

export function useTaskBus(): TaskBus {
  const bus = useContext(Ctx);
  if (!bus) throw new Error('TaskBus 未就绪：请先 /auth set --api-key');
  return bus;
}

export function useTaskState(ref: TaskRef): TaskState {
  const bus = useTaskBus();
  const [s, setS] = useState<TaskState>(bus.getState(ref));
  useEffect(() => bus.subscribe(ref, setS), [bus, ref]);
  return s;
}
