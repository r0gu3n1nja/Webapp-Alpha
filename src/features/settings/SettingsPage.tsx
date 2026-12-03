import { Check, LogOut, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { THEME_OPTIONS } from '../../types/models';
import type { ThemeMode } from '../../types/models';
import { ExportCard } from './ExportCard';
import { ImportCard } from './ImportCard';
import { MediaStorageCard } from './MediaStorageCard';
import styles from './SettingsPage.module.css';

export function SettingsPage() {
  const { currentUser, effectiveViewer, refreshUsers, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const viewerIsOwner = isOwner(effectiveViewer);
  const isLocal = dataStore.backend === 'local';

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
          Appearance, your account, storage, and export or import of your workspace.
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

      <section className={styles.card} aria-labelledby="account-heading">
        <div className={styles.cardHeader}>
          <h2 id="account-heading" className={styles.cardTitle}>
            Account
          </h2>
          <p className={styles.cardDescription}>
            {currentUser ? `Signed in as ${currentUser.name}${currentUser.email ? ` (${currentUser.email})` : ''}.` : 'Signed out.'}
          </p>
        </div>
        {currentUser ? (
          <div className={styles.actionRow}>
            <Button onClick={() => void signOut()}>
              <LogOut size={15} aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>
        ) : null}
      </section>

      {viewerIsOwner ? <MediaStorageCard /> : null}
      {viewerIsOwner ? <ExportCard /> : null}
      {viewerIsOwner ? <ImportCard /> : null}

      {isLocal ? (
        <section className={styles.card} aria-labelledby="data-heading">
          <div className={styles.cardHeader}>
            <h2 id="data-heading" className={styles.cardTitle}>
              Demo data
            </h2>
            <p className={styles.cardDescription}>
              Demo data lives in this browser and is only seeded when local storage is empty.
            </p>
          </div>
          {viewerIsOwner ? (
            <div className={styles.actionRow}>
              <Button variant="danger" onClick={() => setConfirmResetOpen(true)}>
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset demo data</span>
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}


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
