import { Menu, Search, ShieldCheck } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { dataStore } from '../data/store';
import { QuickSearchModal } from '../features/search/QuickSearchModal';
import { NewTopicModal } from './NewTopicModal';
import { Sidebar } from './Sidebar';
import styles from './AppShell.module.css';

export function AppShell() {
  const navigate = useNavigate();
  // Only the page reader runs full width; other screens keep the content cap.
  const fullWidth = useMatch('/topics/:topicId/:pageId') !== null;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    dataStore
      .getSidebarCollapsed()
      .then((collapsed) => active && setSidebarCollapsed(collapsed))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const toggleSidebar = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    dataStore.saveSidebarCollapsed(next).catch(() => {
      showToast('Unable to remember the sidebar setting on this device.', 'error');
    });
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className={styles.shell}>
      <div className={styles.desktopSidebar}>
        <Sidebar
          onOpenSearch={() => setSearchOpen(true)}
          onOpenNewTopic={() => setNewTopicOpen(true)}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebar}
        />
      </div>

      <header className={styles.mobileHeader}>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileMenuOpen}
        >
          <Menu size={20} aria-hidden="true" />
        </button>

        <Link to="/" className={styles.mobileBrand}>
          <ShieldCheck size={17} className={styles.brandIcon} aria-hidden="true" />
          <span>Learning Hub</span>
        </Link>

        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setSearchOpen(true)}
          aria-label="Search workspace"
        >
          <Search size={19} aria-hidden="true" />
        </button>
      </header>

      {mobileMenuOpen ? (
        <div
          className={styles.drawerBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setMobileMenuOpen(false);
            }
          }}
        >
          <div className={styles.drawerPanel}>
            <Sidebar
              onOpenSearch={() => setSearchOpen(true)}
              onOpenNewTopic={() => setNewTopicOpen(true)}
              onNavigate={() => setMobileMenuOpen(false)}
              mobileCloseButton
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className={styles.workspace}>

        <main className={styles.main}>
          <div className={`${styles.content} ${fullWidth ? styles.contentFull : ''}`}>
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
      </div>

      <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <NewTopicModal
        open={newTopicOpen}
        onClose={() => setNewTopicOpen(false)}
        onCreated={(topic) => navigate(`/topics/${topic.id}`)}
      />
    </div>
  );
}
