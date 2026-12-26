import { Code2, FileText, LogOut, PenTool, Search, Settings, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ButtonLink } from './ButtonLink';
import { ThemeToggle } from './ThemeToggle';
import styles from './TopBar.module.css';

const MENU_ITEMS = [
  { to: '/notes', label: 'Notes', icon: FileText },
  { to: '/snippets', label: 'Snippets', icon: Code2 },
  { to: '/boards', label: 'Boards', icon: PenTool },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function TopBar({ onOpenSearch }: { onOpenSearch: () => void }) {
  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand}>
          Learning Hub
        </Link>

        <button
          type="button"
          className={styles.search}
          aria-label="Search workspace"
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K Meta+K"
          onClick={onOpenSearch}
        >
          <Search size={18} aria-hidden="true" />
          <span>Search</span>
          <kbd className={styles.shortcut}>Ctrl K</kbd>
        </button>

        <div className={styles.actions}>
          <ButtonLink to="/upload" variant="primary" aria-label="Upload">
            <Upload size={18} aria-hidden="true" />
            <span className={styles.uploadLabel}>Upload</span>
          </ButtonLink>
          <ThemeToggle />
          <OwnerMenu />
        </div>
      </div>
    </header>
  );
}

/** Disclosure pattern (button + list of links), like PageSwitcher. */
function OwnerMenu() {
  const { currentUser, signOut } = useAuth();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [open]);

  const closeToButton = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={styles.menuRoot}
      // Safari doesn't focus pressed buttons and links: without this the blur would close the menu before the click lands.
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation(); // nothing behind the menu may react to this Escape
          closeToButton();
        } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && open) {
          closeToButton(); // the search gives focus back to the button; the item is gone by then
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.menuButton}
        aria-label="Open menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          buttonRef.current?.focus();
          setOpen(!open);
        }}
      >
        <span aria-hidden="true">{(currentUser?.name ?? 'U').slice(0, 1).toUpperCase()}</span>
      </button>

      {open ? (
        <div id={panelId} className={styles.menu}>
          <nav className={styles.nav} aria-label="Main sections">
            {MENU_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={styles.item} onClick={closeToButton}>
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            className={styles.item}
            onClick={() => {
              closeToButton();
              void signOut();
            }}
          >
            <LogOut size={18} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
