import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { QuickSearchModal } from '../features/search/QuickSearchModal';
import styles from './AppShell.module.css';
import { TopBar } from './TopBar';

export function AppShell() {
  const [searchOpen, setSearchOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        // Excalidraw's colour pickers carry role=dialog all the time; only its modal ones count.
        if (!document.querySelector('[aria-modal="true"], [role="dialog"]:not(.excalidraw *)')) {
          setSearchOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className={styles.shell}>
      <a
        href="#main"
        className={styles.skipLink}
        onClick={(event) => {
          event.preventDefault(); // keep "#main" out of the URL and the history
          mainRef.current?.focus();
        }}
      >
        Skip to content
      </a>

      <TopBar onOpenSearch={() => setSearchOpen(true)} />

      <main ref={mainRef} id="main" tabIndex={-1} className={styles.main}>
        <div className={styles.content}>
          <Suspense
            fallback={
              <div className={styles.routeLoading} role="status">
                Loading…
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </div>
      </main>

      <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
