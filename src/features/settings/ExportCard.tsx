import { Download } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { exportFileName, imageParts, toExportJson, toMarkdownEntries } from '../../data/exportData';
import type { MediaFile } from '../../data/media';
import { dataStore } from '../../data/store';
import { saveFile } from '../../utils/saveFile';
import { zipBlob } from '../../utils/zip';
import { formatBytes } from './MediaStorageCard';
import styles from './SettingsPage.module.css';

/** Downloads: the JSON backup, the Markdown files, and the images (zips of at most 250 MB each). */
export function ExportCard() {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [images, setImages] = useState<MediaFile[] | null>(null);
  const isLocal = dataStore.backend === 'local';

  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    try {
      await task();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The export failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportJson = () =>
    run('Preparing JSON…', async () => {
      const data = await dataStore.exportData(effectiveViewer);
      saveFile(new Blob([toExportJson(data)], { type: 'application/json' }), exportFileName('backup', 'json'));
    });

  const exportMarkdown = () =>
    run('Preparing Markdown…', async () => {
      const data = await dataStore.exportData(effectiveViewer);
      saveFile(zipBlob(toMarkdownEntries(data)), exportFileName('markdown', 'zip'));
    });

  const askImages = () =>
    run('Counting images…', async () => {
      const files = await dataStore.listMedia(effectiveViewer);
      if (files.length === 0) {
        showToast('There are no images to export.', 'info');
        return;
      }
      setImages(files);
    });

  const exportImages = (files: MediaFile[]) =>
    run('Downloading images…', async () => {
      setImages(null);
      const parts = imageParts(files);
      let done = 0;
      for (const [index, part] of parts.entries()) {
        const entries = [];
        for (const file of part) {
          setBusy(`Downloading image ${(done += 1)} of ${files.length}…`);
          const blob = await dataStore.downloadMedia(effectiveViewer, file.name);
          entries.push({ path: `images/${file.name}`, data: new Uint8Array(await blob.arrayBuffer()) });
        }
        const what = parts.length === 1 ? 'images' : `images-${index + 1}-of-${parts.length}`;
        saveFile(zipBlob(entries), exportFileName(what, 'zip'));
      }
      showToast(`Exported ${files.length} image${files.length === 1 ? '' : 's'}.`, 'success');
    });

  const total = images?.reduce((sum, file) => sum + file.size, 0) ?? 0;
  const partCount = images ? imageParts(images).length : 0;

  return (
    <section className={styles.card} aria-labelledby="export-heading">
      <div className={styles.cardHeader}>
        <h2 id="export-heading" className={styles.cardTitle}>
          Export
        </h2>
        <p className={styles.cardDescription}>
          JSON is a full backup that Import reads back (share links are left out; importing issues new ones). Markdown is a
          readable copy: one file per page, note and snippet, and boards as Excalidraw files. Images come separately; extract
          them into the Markdown folder so the image links work.
        </p>
      </div>
      <div className={styles.actionRow}>
        <Button disabled={!!busy} onClick={() => void exportJson()}>
          <Download size={15} aria-hidden="true" />
          <span>Export JSON</span>
        </Button>
        <Button disabled={!!busy} onClick={() => void exportMarkdown()}>
          <Download size={15} aria-hidden="true" />
          <span>Export Markdown (.zip)</span>
        </Button>
        <Button disabled={!!busy} onClick={() => void askImages()}>
          <Download size={15} aria-hidden="true" />
          <span>Export images (.zip)</span>
        </Button>
      </div>
      {busy ? (
        <p className={styles.note} role="status">
          {busy}
        </p>
      ) : null}

      <Modal open={images !== null} title="Export images?" onClose={() => setImages(null)} maxWidth="sm">
        <div className={styles.modalBody}>
          <p className={styles.modalText}>
            {images?.length} image{images?.length === 1 ? '' : 's'}, {formatBytes(total)}
            {partCount > 1 ? `, in ${partCount} zip files of at most 250 MB` : ''}.
            {isLocal ? '' : ' Downloading counts toward the free tier’s 5 GB of monthly data transfer.'}
          </p>
          <div className={styles.modalActions}>
            <Button variant="ghost" onClick={() => setImages(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => images && void exportImages(images)}>
              Download
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
