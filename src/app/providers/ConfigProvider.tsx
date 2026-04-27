import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppConfig, loadConfig, migrateDotEnv } from '../../store/config.js';

const Ctx = createContext<AppConfig>({});

export function ConfigProvider({ children }: { children: React.ReactNode }) {
  const [cfg, setCfg] = useState<AppConfig>({});
  useEffect(() => {
    (async () => {
      await migrateDotEnv(process.cwd());
      setCfg(await loadConfig());
    })();
  }, []);
  return <Ctx.Provider value={cfg}>{children}</Ctx.Provider>;
}

export function useConfig(): AppConfig {
  return useContext(Ctx);
}
