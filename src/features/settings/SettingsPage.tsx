import { Check, RotateCcw, Upload } from 'lucide-react';
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { parseBackup } from '../../data/ownerImport';
import type { ImportCounts, ImportTable } from '../../data/ownerImport';
import { dataStore } from '../../data/store';
import { THEME_OPTIONS } from '../../types/models';
import type { DataEnvelope, ThemeMode } from '../../types/models';
import { ExportCard } from './ExportCard';
import { MediaStorageCard } from './MediaStorageCard';
import styles from './SettingsPage.module.css';

const TABLES: ImportTable[] = ['topics', 'pages', 'notes', 'snippets', 'whiteboards', 'progress'];

export function SettingsPage() {
  const { effectiveViewer, refreshUsers } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [backup, setBackup] = useState<DataEnvelope | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportCounts | null>(null);

  const viewerIsOwner = isOwner(effectiveViewer);
  const isLocal = dataStore.backend === 'local';

  const handleBackupFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setBackup(null);
    setImportError(null);
    setImportResult(null);
    if (!file) {
      return;
    }
    try {
      setBackup(parseBackup(await file.text()));
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not read the file.');
    }
  };

  const handleImport = async () => {
    if (!backup) {
      return;
    }
    try {
      setImporting(true);
      setImportError(null);
      setImportResult(await dataStore.importBackup(effectiveViewer, backup));
      showToast('Import finished.', 'success');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleThemeSelect = (nextTheme: ThemeMode, label: string) => {
    setTheme(nextTheme);
    showToast(`Theme set to ${label}.`, 'info');
  };

  const handleConfirmReset = async () => {
    try {
      setResetting(true);
      await dataStore.resetDemoData(effectiveViewer);
      await refreshUsers();
      setConfirmResetOpen(false);
      showToast('Demo data restored.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reset demo data.', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.heading}>Settings</h1>
        <p className={styles.subheading}>
          {isLocal ? 'Switch themes and manage local demo data.' : 'Switch themes and import your local data.'}
        </p>
      </header>

      <section className={styles.card} aria-labelledby="theme-heading">
        <div className={styles.cardHeader}>
          <h2 id="theme-heading" className={styles.cardTitle}>
            Appearance
          </h2>
          <p className={styles.cardDescription}>
            Choose between dark cybersecurity themes and the crisp daylight blueprint view. Saved locally in your browser preferences.
          </p>
        </div>

        <div className={styles.themeGrid} role="radiogroup" aria-label="Workspace theme">
          {THEME_OPTIONS.map((option) => {
            const active = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`${styles.themeCard} ${active ? styles.themeCardActive : ''}`}
                onClick={() => handleThemeSelect(option.id, option.name)}
              >
                <div className={styles.themeCardTop}>
                  <div className={styles.swatchBar} aria-hidden="true">
                    {option.swatches.map((hex) => (
                      <span
                        key={hex}
                        className={styles.swatchDot}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <span className={styles.polarityLabel}>
                    {active ? (
                      <span className={styles.activeCheck}>
                        <Check size={13} aria-hidden="true" />
                        <span>Active</span>
                      </span>
                    ) : (
                      option.polarity
                    )}
                  </span>
                </div>

                <span className={styles.themeName}>{option.name}</span>
                <span className={styles.themeDescription}>{option.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="data-heading">
        <div className={styles.cardHeader}>
          <h2 id="data-heading" className={styles.cardTitle}>
            Data management
          </h2>
          <p className={styles.cardDescription}>
            {isLocal
              ? 'Demo data lives in this browser and is only seeded when local storage is empty.'
              : 'One-time import of the data you kept in the browser. Save the value of learning_hub_data as a .json file and choose it here. Items already imported are skipped, so re-running is safe; the file is never changed.'}
          </p>
        </div>

        {!isLocal ? (
          <div className={styles.importBox}>
            <label htmlFor="import-backup-file" className={styles.label}>
              Backup file
            </label>
            <input
              id="import-backup-file"
              type="file"
              accept=".json,application/json"
              disabled={importing}
              onChange={(event) => void handleBackupFile(event)}
            />
            {backup ? (
              <div className={styles.actionRow}>
                <span className={styles.note}>
                  {TABLES.map((table) => `${backup[table].length} ${table}`).join(', ')}
                </span>
                <Button variant="primary" disabled={importing} onClick={() => void handleImport()}>
                  <Upload size={15} aria-hidden="true" />
                  <span>{importing ? 'Importing…' : 'Import'}</span>
                </Button>
              </div>
            ) : null}
            {importError ? (
              <p className={styles.error} role="alert">
                {importError}
              </p>
            ) : null}
            {importResult ? (
              <p className={styles.note} role="status">
                Imported{' '}
                {TABLES.map(
                  (table) =>
                    `${table}: ${importResult[table].added} of ${importResult[table].sent}` +
                    (importResult[table].added < importResult[table].sent
                      ? ` (${importResult[table].sent - importResult[table].added} already there)`
                      : ''),
                ).join('; ')}
                .
              </p>
            ) : null}
          </div>
        ) : viewerIsOwner ? (
          <div className={styles.actionRow}>
            <Button variant="danger" onClick={() => setConfirmResetOpen(true)}>
              <RotateCcw size={15} aria-hidden="true" />
              <span>Reset demo data</span>
            </Button>
          </div>
        ) : (
          <p className={styles.note}>
            Switch to Owner view to reset workspace data.
          </p>
        )}
      </section>

      {viewerIsOwner ? <MediaStorageCard /> : null}
      {viewerIsOwner ? <ExportCard /> : null}

      <Modal
        open={confirmResetOpen}
        title="Reset demo data?"
        onClose={() => {
          if (!resetting) {
            setConfirmResetOpen(false);
          }
        }}
        maxWidth="sm"
      >
        <div className={styles.modalBody}>
          <p className={styles.modalText}>
            This replaces all topics, pages, notes, snippets, whiteboards, and progress in local storage with the original sample dataset.
          </p>
          <div className={styles.modalActions}>
            <Button
              variant="ghost"
              onClick={() => setConfirmResetOpen(false)}
              disabled={resetting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleConfirmReset()}
              disabled={resetting}
            >
              {resetting ? 'Resetting…' : 'Reset demo data'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
