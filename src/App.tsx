import { useEffect } from 'react';
import { PageView } from './components/PageView';
import { TopBar } from './components/TopBar';
import { UnlockScreen } from './components/UnlockScreen';
import { useAppStore } from './store/useAppStore';

export function App() {
  const initialized = useAppStore((s) => s.initialized);
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const manifest = useAppStore((s) => s.manifest);
  const init = useAppStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  if (!initialized) {
    return (
      <div className="app-shell">
        <main className="unlock-wrap">
          <span className="spinner" aria-label="Loading" />
        </main>
      </div>
    );
  }

  if (!cryptoKey || !manifest) {
    return (
      <div className="app-shell">
        <UnlockScreen />
      </div>
    );
  }

  const firstPage = manifest.pages['0'] !== undefined
    ? 0
    : Number(Object.keys(manifest.pages)[0] ?? 0);

  return (
    <div className="app-shell">
      <TopBar pageNumber={firstPage} />
      <PageView pageNumber={firstPage} />
    </div>
  );
}

export default App;
