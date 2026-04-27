#!/usr/bin/env node
import { buildHeadlessProgram } from './bin/headless.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    const program = buildHeadlessProgram();
    await program.parseAsync(process.argv);
    return;
  }
  const { createCliRenderer } = await import('@opentui/core');
  const { createRoot } = await import('@opentui/react');
  const { default: App } = await import('./app/App.js');
  const renderer = await createCliRenderer({ useMouse: false, exitOnCtrlC: false });
  createRoot(renderer).render(<App />);
}

main().catch((e) => {
  console.error(`[error] ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
