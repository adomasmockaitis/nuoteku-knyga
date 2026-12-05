import { useCallback, useEffect, useState } from 'react';
import { BottomBar } from './components/BottomBar';
import { PageView } from './components/PageView';
import { TopBar } from './components/TopBar';
import { UnlockScreen } from './components/UnlockScreen';
import { BackupImportModal } from './features/backup/BackupImportModal';
import type { BackupValidationResult } from './features/backup/backupFormat';
import { readAndValidateBackupFile } from './features/backup/backupService';
import { PrintModal } from './features/print/PrintModal';
import { TocPanel } from './features/toc/TocPanel';
import { UI_STRINGS } from './i18n';
import { NotesLayer } from './notes/NotesLayer';
import { NotesToolbar } from './notes/NotesToolbar';
import { useNotesStore } from './notes/useNotesStore';
import { useAppStore } from './store/useAppStore';
import './styles/features.css';
import { useUiStore } from './ui/uiStore';

export function App() {
  const initialized = useAppStore((s) => s.initialized);
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const manifest = useAppStore((s) => s.manifest);
  const currentPage = useAppStore((s) => s.currentPage);
  const init = useAppStore((s) => s.init);
  const setPageNotice = useAppStore((s) => s.setPageNotice);

  const drawingMode = useUiStore((s) => s.drawingMode);
  const overlayActive = useUiStore((s) => s.overlayActive);

  const [tocOpen, setTocOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [importResult, setImportResult] = useState<BackupValidationResult | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    useUiStore.getState().setPageLayers({
      overlay: (page) => <NotesLayer page={page} kind="pen" />,
      underlay: (page) => <NotesLayer page={page} kind="marker" />,
    });
    return () => {
      useUiStore.getState().setPageLayers({ overlay: null, underlay: null });
    };
  }, []);

  useEffect(() => {
    if (cryptoKey && manifest) {
      void useNotesStore.getState().loadAllStrokes();
    }
  }, [cryptoKey, manifest]);

  const handleImportBackupFile = useCallback(async (file: File) => {
    const result = await readAndValidateBackupFile(file);
    setImportResult(result);
  }, []);

  const handleBackupImported = useCallback(() => {
    const msg = UI_STRINGS[useAppStore.getState().lang].backupImportDone;
    setImportResult(null);
    setBackupNotice(msg);
    setPageNotice(msg);
    window.setTimeout(() => setBackupNotice(null), 3500);
  }, [setPageNotice]);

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

  return (
    <div className="app-shell app-shell--reader">
      <TopBar
        tocOpen={tocOpen}
        onOpenToc={() => setTocOpen((prev) => !prev)}
        onOpenPrint={() => setPrintOpen(true)}
        onImportBackupFile={(file) => void handleImportBackupFile(file)}
        backupNotice={backupNotice}
      />
      <PageView />
      <BottomBar />
      <NotesToolbar visible={drawingMode && !overlayActive} />
      <TocPanel open={tocOpen} onClose={() => setTocOpen(false)} />
      <PrintModal
        open={printOpen}
        currentPage={currentPage ?? 0}
        onClose={() => setPrintOpen(false)}
      />
      <BackupImportModal
        open={importResult !== null}
        validationResult={importResult}
        onClose={() => setImportResult(null)}
        onImported={handleBackupImported}
      />
    </div>
  );
}

export default App;
