import { ConfigProvider } from './providers/ConfigProvider.js';
import { SessionProvider } from './providers/SessionProvider.js';
import { TaskProviderReact } from './providers/TaskProviderReact.js';
import { BatchProviderReact } from './providers/BatchProviderReact.js';
import ResumeBanner from './layout/ResumeBanner.js';
import Scrollback from './layout/Scrollback.js';
import Prompt from './layout/Prompt.js';
import StatusBar from './layout/StatusBar.js';
import Hint from './layout/Hint.js';
import ExitGuard from './layout/ExitGuard.js';

export default function App() {
  return (
    <ConfigProvider>
      <SessionProvider>
        <TaskProviderReact>
          <BatchProviderReact>
            <box flexDirection="column" width="100%" height="100%">
              <ResumeBanner />
              <Scrollback />
              <Prompt />
              <ExitGuard />
              <StatusBar />
              <Hint />
            </box>
          </BatchProviderReact>
        </TaskProviderReact>
      </SessionProvider>
    </ConfigProvider>
  );
}
