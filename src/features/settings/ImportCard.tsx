import { Upload } from 'lucide-react';
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { useToast } from '../../context/ToastContext';
import { MEDIA_UPLOAD_LIMIT_BYTES } from '../../data/media';
import { parseBackup } from '../../data/ownerImport';
import type { ImportCounts, ImportTable } from '../../data/ownerImport';
import { dataStore } from '../../data/store';
import type { DataEnvelope } from '../../types/models';
import { formatBytes } from './MediaStorageCard';
import styles from './SettingsPage.module.css';

const TABLES: ImportTable[] = ['topics', 'pages', 'notes', 'snippets', 'whiteboards', 'progress'];

interface ImagePlan {
  fresh: File[];
  existing: number;
}

/** Import a JSON backup or export, and images from an extracted images export. Both only add. */
export function ImportCard() {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const isLocal = dataStore.backend === 'local';

  const [backup, setBackup] = useState<DataEnvelope | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportCounts | null>(null);

  const [images, setImages] = useState<ImagePlan | null>(null);
  const [imageStatus, setImageStatus] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageFailures, setImageFailures] = useState<string[]>([]);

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

  const handleImageFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    setImages(null);
    setImageError(null);
    setImageStatus(null);
    setImageFailures([]);
    if (files.length === 0) {
      return;
    }
    try {
      const stored = await dataStore.listMedia(effectiveViewer);
      const names = new Set(stored.map((file) => file.name));
      const fresh = files.filter((file) => !names.has(file.name));
      const used = stored.reduce((sum, file) => sum + file.size, 0);
      const adding = fresh.reduce((sum, file) => sum + file.size, 0);
      // The free-tier check, once for the whole batch (the local store enforces its own cap per file).
      if (!isLocal && used + adding > MEDIA_UPLOAD_LIMIT_BYTES) {
        setImageError(
          `These images need ${formatBytes(adding)}, but only ${formatBytes(Math.max(MEDIA_UPLOAD_LIMIT_BYTES - used, 0))} is left on the 1 GB free tier.`,
        );
        return;
      }
      setImages({ fresh, existing: files.length - fresh.length });
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Could not read the stored images.');
    }
  };

  const handleImportImages = async () => {
    if (!images) {
      return;
    }
    const failures: string[] = [];
    let added = 0;
    for (const [index, file] of images.fresh.entries()) {
      setImageStatus(`Uploading ${index + 1} of ${images.fresh.length}…`);
      try {
        if (await dataStore.importMedia(effectiveViewer, file.name, file)) added += 1;
      } catch (err) {
        failures.push(err instanceof Error ? err.message : `${file.name}: upload failed.`);
      }
    }
    const skipped = images.existing + images.fresh.length - added - failures.length;
    setImages(null);
    setImageFailures(failures);
    setImageStatus(
      `Imported ${added} image${added === 1 ? '' : 's'}` +
        (skipped ? `; ${skipped} already there` : '') +
        (failures.length ? `; ${failures.length} not imported` : '') +
        '.',
    );
    if (added) showToast(`Imported ${added} image${added === 1 ? '' : 's'}.`, 'success');
  };

  const uploading = imageStatus?.startsWith('Uploading') ?? false;

  return (
    <section className={styles.card} aria-labelledby="import-heading">
      <div className={styles.cardHeader}>
        <h2 id="import-heading" className={styles.cardTitle}>
          Import
        </h2>
        <p className={styles.cardDescription}>
          Adds a JSON backup or export to this workspace. Items already here (same id) are skipped and nothing is
          overwritten, so re-running is safe. Shared items get new share links. To restore images, extract an images export
          and choose all its files.
        </p>
      </div>

      <div className={styles.importBox}>
        <label htmlFor="import-backup-file" className={styles.label}>
          JSON backup or export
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

      <div className={styles.importBox}>
        <label htmlFor="import-image-files" className={styles.label}>
          Images (files from an images export)
        </label>
        <input
          id="import-image-files"
          type="file"
          multiple
          accept=".webp,.jpg,image/webp,image/jpeg"
          disabled={uploading}
          onChange={(event) => void handleImageFiles(event)}
        />
        {images ? (
          <div className={styles.actionRow}>
            <span className={styles.note}>
              {images.fresh.length} new{images.existing ? `, ${images.existing} already there (skipped)` : ''}
            </span>
            <Button variant="primary" disabled={uploading || images.fresh.length === 0} onClick={() => void handleImportImages()}>
              <Upload size={15} aria-hidden="true" />
              <span>Import images</span>
            </Button>
          </div>
        ) : null}
        {imageError ? (
          <p className={styles.error} role="alert">
            {imageError}
          </p>
        ) : null}
        {imageStatus ? (
          <p className={styles.note} role="status">
            {imageStatus}
          </p>
        ) : null}
        {imageFailures.length > 0 ? (
          <ul className={styles.error}>
            {imageFailures.slice(0, 10).map((failure) => (
              <li key={failure}>{failure}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
