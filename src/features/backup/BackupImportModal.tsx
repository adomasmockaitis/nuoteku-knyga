import { useEffect, useState } from 'react';
import { UI_STRINGS } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useOverlayLock } from '../common/useOverlayLock';
import type { BackupValidationResult } from './backupFormat';
import { applyBackupImport } from './backupService';

export interface BackupImportModalProps {
  open: boolean;
  validationResult: BackupValidationResult | null;
  onClose: () => void;
  onImported: () => void;
}

export function BackupImportModal({
  open,
  validationResult,
  onClose,
  onImported,
}: BackupImportModalProps) {
  const lang = useAppStore((s) => s.lang);
  const [applying, setApplying] = useState(false);

  useOverlayLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !applying) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, applying, onClose]);

  if (!open || !validationResult) return null;

  const t = UI_STRINGS[lang];

  const handleApply = async (mode: 'merge' | 'replace') => {
    if (!validationResult.ok || applying) return;
    setApplying(true);
    try {
      await applyBackupImport(validationResult.data, mode);
      onImported();
    } finally {
      setApplying(false);
    }
  };

  const formattedDate = validationResult.ok
    ? new Date(validationResult.summary.exportedAt).toLocaleString(lang === 'lt' ? 'lt-LT' : 'de-DE')
    : '';

  return (
    <div
      className="feature-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !applying) onClose();
      }}
    >
      <div
        className="feature-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t.backupPreviewTitle}
      >
        <div className="feature-modal-header">
          <h2 className="feature-modal-title">{t.backupPreviewTitle}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t.closePanel}
            disabled={applying}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {!validationResult.ok ? (
          <>
            <div className="error-box" role="alert">
              {t.backupErrors[validationResult.errorCode]}
            </div>
            <div className="feature-modal-actions">
              <button type="button" className="ghost-btn" onClick={onClose}>
                {t.closePanel}
              </button>
            </div>
          </>
        ) : (
          <>
            <dl className="backup-summary-grid">
              <dt>{t.backupExportedAt}</dt>
              <dd>{formattedDate}</dd>
              <dt>{t.backupPagesWithNotes}</dt>
              <dd>{validationResult.summary.pagesWithNotes}</dd>
              <dt>{t.backupTotalStrokes}</dt>
              <dd>{validationResult.summary.totalStrokes}</dd>
              <dt>{t.backupBookmarksCount}</dt>
              <dd>{validationResult.summary.bookmarksCount}</dd>
            </dl>

            <div className="feature-modal-actions">
              <button
                type="button"
                className="ghost-btn"
                disabled={applying}
                onClick={onClose}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="ghost-btn"
                disabled={applying}
                onClick={() => void handleApply('replace')}
              >
                {t.backupReplace}
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={applying}
                onClick={() => void handleApply('merge')}
              >
                {t.backupMerge}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
