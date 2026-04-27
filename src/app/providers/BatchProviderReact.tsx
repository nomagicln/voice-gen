import React, { createContext, useContext, useEffect, useState } from 'react';
import { BatchBus, BatchRef } from './BatchProvider.js';
import { BatchState } from '../../store/batch.js';
import { ApiClient } from '../../api/client.js';
import { useConfig } from './ConfigProvider.js';

const Ctx = createContext<BatchBus | null>(null);

export function BatchProviderReact({ children }: { children: React.ReactNode }) {
  const cfg = useConfig();
  const [bus, setBus] = useState<BatchBus | null>(null);
  useEffect(() => {
    if (!cfg.apiKey) return;
    setBus(new BatchBus(new ApiClient({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || 'https://api.minimaxi.com' })));
  }, [cfg.apiKey, cfg.baseUrl]);
  return <Ctx.Provider value={bus}>{children}</Ctx.Provider>;
}

export function useBatchBus(): BatchBus {
  const bus = useContext(Ctx);
  if (!bus) throw new Error('BatchBus 未就绪：请先 /auth set --api-key');
  return bus;
}

export function useBatchState(ref: BatchRef): BatchState {
  const bus = useBatchBus();
  const [s, setS] = useState<BatchState>(bus.getState(ref));
  useEffect(() => bus.subscribe(ref, setS), [bus, ref]);
  return s;
}
