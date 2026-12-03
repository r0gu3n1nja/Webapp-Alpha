import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { findUnusedMedia, MEDIA_QUOTA_BYTES } from '../../data/media';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import styles from './SettingsPage.module.css';

/** Local demo cap, in bytes of image data (≈ 3 MB of stored data-URL text). */
const LOCAL_QUOTA_BYTES = 2_250_000;
/** Supabase free tier: 500 MB database. */
const DATABASE_QUOTA_BYTES = 500 * 1024 ** 2;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** Storage: database and image usage against the free tier, and deleting images nothing refers to any more. */
export function MediaStorageCard() {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isLocal = dataStore.backend === 'local';
  const quota = isLocal ? LOCAL_QUOTA_BYTES : MEDIA_QUOTA_BYTES;

  const { data, error, loading } = useAsyncResource(async () => {
    const [databaseSize, files, topics, notes, snippets] = await Promise.all([
      dataStore.getDatabaseSize(effectiveViewer),
      dataStore.listMedia(effectiveViewer),
      dataStore.getTopics(effectiveViewer),
      dataStore.getNotes(effectiveViewer),
      dataStore.getSnippets(effectiveViewer),
    ]);
    const pages = (await Promise.all(topics.map((topic) => dataStore.getPagesByTopic(effectiveViewer, topic.id)))).flat();
    return { databaseSize, files, unused: findUnusedMedia(files, { pages, notes, snippets }) };
  }, [effectiveViewer]);

  const used = data?.files.reduce((sum, file) => sum + file.size, 0) ?? 0;
  const unusedBytes = data?.unused.reduce((sum, file) => sum + file.size, 0) ?? 0;

  const handleDelete = async () => {
    if (!data) return;
    setDeleting(true);
    try {
      await dataStore.deleteMedia(effectiveViewer, data.unused.map((file) => file.name));
      showToast(`Deleted ${data.unused.length} unused image${data.unused.length === 1 ? '' : 's'}.`, 'success');
      setConfirmOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete the images.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className={styles.card} aria-labelledby="storage-heading">
      <div className={styles.cardHeader}>
        <h2 id="storage-heading" className={styles.cardTitle}>
          Storage
        </h2>
        <p className={styles.cardDescription}>
          {isLocal
            ? 'The local demo keeps images in this browser: about 3 MB of browser storage, which holds about 2 MB of images.'
            : 'Free tier: 500 MB of database and 1 GB of images. Images are stored privately; shared pages show them through links that expire after an hour.'}
        </p>
      </div>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : loading && !data ? (
        <p className={styles.note}>Loading…</p>
      ) : data ? (
        <div className={styles.importBox}>
          {data.databaseSize !== null ? (
            <>
              <label htmlFor="database-meter" className={styles.label}>
                Database: {formatBytes(data.databaseSize)} of {formatBytes(DATABASE_QUOTA_BYTES)}
              </label>
              <meter
                id="database-meter"
                className={styles.meter}
                min={0}
                max={DATABASE_QUOTA_BYTES}
                low={DATABASE_QUOTA_BYTES * 0.7}
                high={DATABASE_QUOTA_BYTES * 0.9}
                optimum={0}
                value={data.databaseSize}
              />
            </>
          ) : null}
          <label htmlFor="storage-meter" className={styles.label}>
            Images: {data.files.length} file{data.files.length === 1 ? '' : 's'}, {formatBytes(used)} of {formatBytes(quota)}
          </label>
          <meter id="storage-meter" className={styles.meter} min={0} max={quota} low={quota * 0.7} high={quota * 0.9} optimum={0} value={used} />
          <div className={styles.actionRow}>
            <span className={styles.note}>
              {data.unused.length === 0
                ? 'No unused images.'
                : `${data.unused.length} unused image${data.unused.length === 1 ? '' : 's'} (${formatBytes(unusedBytes)}): not used by any page, note or snippet, and over a day old.`}
            </span>
            {data.unused.length > 0 ? (
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                <Trash2 size={15} aria-hidden="true" />
                <span>Delete unused</span>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <Modal open={confirmOpen} title="Delete unused images?" onClose={() => !deleting && setConfirmOpen(false)} maxWidth="sm">
        <div className={styles.modalBody}>
          <p className={styles.modalText}>
            {data?.unused.length} image{data?.unused.length === 1 ? '' : 's'} ({formatBytes(unusedBytes)}) will be deleted for good. An image you
            removed from a page and then brought back with undo would show as unavailable.
          </p>
          <div className={styles.modalActions}>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
