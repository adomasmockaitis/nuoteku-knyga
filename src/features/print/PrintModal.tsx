import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookPageRenderer } from '../../components/BookPageRenderer';
import { loadAssetUrl, loadPage } from '../../crypto/loader';
import { UI_STRINGS } from '../../i18n';
import { NotesSvg } from '../../notes/NotesSvg';
import { DEFAULT_PAGE_ASPECT } from '../../notes/strokeMath';
import type { Stroke } from '../../notes/types';
import { useNotesStore } from '../../notes/useNotesStore';
import { getPageStrokes } from '../../store/db';
import { useAppStore } from '../../store/useAppStore';
import type { BookPage, Language } from '../../types/book';
import { getAvailablePages } from '../../utils/pagination';
import { useOverlayLock } from '../common/useOverlayLock';
import { formatAvailableRanges, parsePageRange } from './pageRange';

type PrintScope = 'current' | 'all' | 'range';

interface PreparedPrintPage {
  pageData: BookPage;
  assetUrls: Record<string, string>;
  strokes: Stroke[];
}

export interface PrintModalProps {
  open: boolean;
  currentPage: number;
  onClose: () => void;
}

const noop = () => {};

async function waitForPrintImages(container: HTMLElement): Promise<void> {
  const imgs = [...container.querySelectorAll('img')];
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export function PrintModal({ open, currentPage, onClose }: PrintModalProps) {
  const lang = useAppStore((s) => s.lang);
  const manifest = useAppStore((s) => s.manifest);
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const translateLabels = useAppStore((s) => s.translateLabels);

  const [scope, setScope] = useState<PrintScope>('current');
  const [rangeInput, setRangeInput] = useState('');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [printLang, setPrintLang] = useState<Language>(lang);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [printPages, setPrintPages] = useState<PreparedPrintPage[] | null>(null);

  const cancelledRef = useRef(false);
  const createdUrlsRef = useRef<string[]>([]);
  const printRootRef = useRef<HTMLDivElement>(null);

  useOverlayLock(open);

  useEffect(() => {
    if (open) {
      setPrintLang(lang);
      setRangeError(null);
    }
  }, [open, lang]);

  const cleanupPrintArtifacts = useCallback(() => {
    for (const url of createdUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    createdUrlsRef.current = [];
    setPrintPages(null);
    setPreparing(false);
    setProgress(null);
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      for (const url of createdUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      createdUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preparing) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, preparing, onClose]);

  useEffect(() => {
    if (!printPages || !printRootRef.current) return;
    let active = true;

    const runPrint = async () => {
      if (!printRootRef.current) return;
      await waitForPrintImages(printRootRef.current);
      if (!active || cancelledRef.current) return;

      let cleaned = false;
      const handleAfterPrint = () => {
        if (cleaned) return;
        cleaned = true;
        window.removeEventListener('afterprint', handleAfterPrint);
        cleanupPrintArtifacts();
        onClose();
      };
      window.addEventListener('afterprint', handleAfterPrint);

      try {
        window.print();
      } finally {
        // Fallback cleanup if browser does not fire afterprint synchronously or at all
        window.setTimeout(() => {
          if (!cleaned) {
            handleAfterPrint();
          }
        }, 500);
      }
    };

    void runPrint();
    return () => {
      active = false;
    };
  }, [printPages, cleanupPrintArtifacts, onClose]);

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );
  const availableHint = useMemo(() => formatAvailableRanges(availablePages), [availablePages]);

  if (!open || !manifest || !cryptoKey) return null;

  const t = UI_STRINGS[lang];
  const aspect = manifest.pageAspect || DEFAULT_PAGE_ASPECT;

  const handleStartPrint = async () => {
    if (preparing) return;
    setRangeError(null);

    let targetPages: number[] = [];
    if (scope === 'current') {
      targetPages = [currentPage];
    } else if (scope === 'all') {
      targetPages = availablePages;
    } else {
      const parsed = parsePageRange(rangeInput, availablePages);
      if (!parsed.ok) {
        if (parsed.errorCode === 'unavailable_pages') {
          setRangeError(t.printRangeErrors.unavailable_pages(parsed.missingPages ?? []));
        } else {
          setRangeError(t.printRangeErrors[parsed.errorCode]);
        }
        return;
      }
      targetPages = parsed.pages;
    }

    if (targetPages.length === 0) {
      setRangeError(t.printRangeErrors.no_matching_pages);
      return;
    }

    cancelledRef.current = false;
    setPreparing(true);
    setProgress({ done: 0, total: targetPages.length });

    try {
      await useNotesStore.getState().flushPendingSaves();
      const notesState = useNotesStore.getState();
      const prepared: PreparedPrintPage[] = [];

      for (let i = 0; i < targetPages.length; i += 1) {
        if (cancelledRef.current) {
          cleanupPrintArtifacts();
          return;
        }
        const pageNum = targetPages[i];
        const pageData = await loadPage(manifest, pageNum, cryptoKey);
        const assetUrls: Record<string, string> = {};
        const assetPaths = new Set<string>();
        for (const block of pageData.blocks) {
          if (block.type === 'image') {
            assetPaths.add(block.asset);
          }
        }
        await Promise.all(
          [...assetPaths].map(async (assetPath) => {
            const url = await loadAssetUrl(manifest, assetPath, cryptoKey);
            createdUrlsRef.current.push(url);
            assetUrls[assetPath] = url;
          })
        );

        let strokes: Stroke[] = [];
        if (includeNotes) {
          const cachedStrokes = notesState.strokesByPage[pageNum];
          if (cachedStrokes !== undefined) {
            strokes = cachedStrokes;
          } else if (typeof indexedDB !== 'undefined') {
            strokes = await getPageStrokes(pageNum);
          }
        }

        prepared.push({ pageData, assetUrls, strokes });
        setProgress({ done: i + 1, total: targetPages.length });
      }

      if (cancelledRef.current) {
        cleanupPrintArtifacts();
        return;
      }
      setPrintPages(prepared);
    } catch {
      cleanupPrintArtifacts();
      setRangeError(t.printError);
    }
  };

  return (
    <>
      <div
        className="feature-modal-backdrop"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget && !preparing) onClose();
        }}
      >
        <div className="feature-modal" role="dialog" aria-modal="true" aria-label={t.printTitle}>
          <div className="feature-modal-header">
            <h2 className="feature-modal-title">{t.printTitle}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label={t.closePanel}
              disabled={preparing}
              onClick={onClose}
            >
              ✕
            </button>
          </div>

          <div className="print-form">
            <div className="print-scope-group">
              <label className="print-radio">
                <input
                  type="radio"
                  name="print-scope"
                  checked={scope === 'current'}
                  disabled={preparing}
                  onChange={() => {
                    setScope('current');
                    setRangeError(null);
                  }}
                />
                <span>
                  {t.printScopeCurrent} ({t.pageShort} {currentPage})
                </span>
              </label>

              <label className="print-radio">
                <input
                  type="radio"
                  name="print-scope"
                  checked={scope === 'all'}
                  disabled={preparing}
                  onChange={() => {
                    setScope('all');
                    setRangeError(null);
                  }}
                />
                <span>
                  {t.printScopeAll} ({availablePages.length})
                </span>
              </label>

              <label className="print-radio">
                <input
                  type="radio"
                  name="print-scope"
                  checked={scope === 'range'}
                  disabled={preparing}
                  onChange={() => setScope('range')}
                />
                <span>{t.printScopeRange}</span>
              </label>

              {scope === 'range' && (
                <div className="print-range-box">
                  <input
                    type="text"
                    className="password-input"
                    placeholder={t.printRangePlaceholder}
                    value={rangeInput}
                    disabled={preparing}
                    onChange={(e) => {
                      setRangeInput(e.target.value);
                      if (rangeError) setRangeError(null);
                    }}
                  />
                  <span className="print-hint">{t.printAvailableHint(availableHint)}</span>
                </div>
              )}
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={includeNotes}
                disabled={preparing}
                onChange={(e) => setIncludeNotes(e.target.checked)}
              />
              <span>{t.printIncludeNotes}</span>
            </label>

            <div className="settings-section">
              <span className="settings-label">{t.printLanguage}</span>
              <div className="segmented" role="group" aria-label={t.printLanguage}>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={printLang === 'de'}
                  disabled={preparing}
                  onClick={() => setPrintLang('de')}
                >
                  DE
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={printLang === 'lt'}
                  disabled={preparing}
                  onClick={() => setPrintLang('lt')}
                >
                  LT
                </button>
              </div>
            </div>

            {rangeError && (
              <div className="error-box" role="alert">
                {rangeError}
              </div>
            )}

            {preparing && progress && (
              <div className="print-progress" aria-live="polite">
                <span className="spinner" aria-hidden="true" />
                <span>{t.printPreparing(progress.done, progress.total)}</span>
              </div>
            )}

            <div className="feature-modal-actions">
              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  if (preparing) {
                    cancelledRef.current = true;
                    cleanupPrintArtifacts();
                  } else {
                    onClose();
                  }
                }}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={preparing}
                onClick={() => void handleStartPrint()}
              >
                {t.printStart}
              </button>
            </div>
          </div>
        </div>
      </div>

      {printPages &&
        createPortal(
          <div ref={printRootRef} className="print-root" data-theme="white">
            {printPages.map((item) => (
              <div key={item.pageData.page} className="print-page-sheet">
                {includeNotes && item.strokes.length > 0 && (
                  <NotesSvg
                    strokes={item.strokes}
                    kind="marker"
                    pageAspect={aspect}
                    className="print-notes print-notes--marker"
                  />
                )}
                <BookPageRenderer
                  pageData={item.pageData}
                  assetUrls={item.assetUrls}
                  pageAspect={aspect}
                  lang={printLang}
                  translateLabels={translateLabels}
                  activeSentenceId={null}
                  activeTermKey={null}
                  onSelectTerm={noop}
                  onSelectSentence={noop}
                />
                {includeNotes && item.strokes.length > 0 && (
                  <NotesSvg
                    strokes={item.strokes}
                    kind="pen"
                    pageAspect={aspect}
                    className="print-notes print-notes--pen"
                  />
                )}
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
