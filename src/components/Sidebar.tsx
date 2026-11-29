import {
  Code2,
  FileText,
  Home,
  PenTool,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { isOwner } from '../auth/permissions';
import { useTheme } from '../context/ThemeContext';
import { useTopics } from '../hooks/useTopics';
import type { Role } from '../types/models';
import styles from './Sidebar.module.css';
import { ThemeSwitcher } from './ThemeSwitcher';

interface SidebarProps {
  onOpenSearch: () => void;
  onOpenNewTopic: () => void;
  onNavigate?: () => void;
  mobileCloseButton?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  onOpenSearch,
  onOpenNewTopic,
  onNavigate,
  mobileCloseButton = false,
  onCloseMobile,
}: SidebarProps) {
  const { currentUser, effectiveViewer, viewingAsRole, setViewingAsRole } = useAuth();
  const { theme } = useTheme();
  const { data: topics, loading: topicsLoading, error: topicsError } = useTopics();

  const viewerIsOwner = isOwner(effectiveViewer);
  const canToggleViewingAs = currentUser?.role === 'owner';
  const sharedLabel = viewerIsOwner ? 'Shared by me' : 'Shared with me';

  const handleRoleToggle = (role: Role) => {
    void setViewingAsRole(role);
  };

  return (
    <aside className={styles.sidebar} aria-label="Primary navigation">
      <div className={styles.brandRow}>
        <Link to="/" className={styles.brand} onClick={onNavigate}>
          <span className={styles.brandBadge} aria-hidden="true">
            {theme === 'terminal' ? <Terminal size={16} /> : <ShieldCheck size={17} />}
          </span>
          <span className={styles.brandName}>Learning Hub</span>
        </Link>
        {mobileCloseButton ? (
          <button
            type="button"
            className={styles.closeMobileButton}
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className={styles.controlsGroup}>
        <ThemeSwitcher />

        <button
          type="button"
          className={styles.searchButton}
          onClick={() => {
            onNavigate?.();
            onOpenSearch();
          }}
        >
          <span className={styles.searchLeft}>
            <Search size={15} aria-hidden="true" />
            <span>{theme === 'terminal' ? '> search --all' : 'Search workspace…'}</span>
          </span>
          <kbd className={styles.shortcut}>Ctrl K</kbd>
        </button>
      </div>

      <nav className={styles.nav} aria-label="Main sections">
        <NavLink
          to="/"
          end
          onClick={onNavigate}
          className={({ isActive }) =>
            `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
          }
        >
          <Home size={16} aria-hidden="true" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/notes"
          onClick={onNavigate}
          className={({ isActive }) =>
            `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
          }
        >
          <FileText size={16} aria-hidden="true" />
          <span>Notes</span>
        </NavLink>
        <NavLink
          to="/snippets"
          onClick={onNavigate}
          className={({ isActive }) =>
            `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
          }
        >
          <Code2 size={16} aria-hidden="true" />
          <span>Snippets</span>
        </NavLink>
        <NavLink
          to="/boards"
          onClick={onNavigate}
          className={({ isActive }) =>
            `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
          }
        >
          <PenTool size={16} aria-hidden="true" />
          <span>Whiteboards</span>
        </NavLink>
        <NavLink
          to="/shared"
          onClick={onNavigate}
          className={({ isActive }) =>
            `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
          }
        >
          <Share2 size={16} aria-hidden="true" />
          <span>{sharedLabel}</span>
        </NavLink>
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
          }
        >
          <Settings size={16} aria-hidden="true" />
          <span>Settings</span>
        </NavLink>
      </nav>

      <div className={styles.topicsSection}>
        <div className={styles.topicsHeader}>
          <span className={styles.sectionTitle}>Topics</span>
          {viewerIsOwner ? (
            <button
              type="button"
              className={styles.newTopicInline}
              onClick={() => {
                onNavigate?.();
                onOpenNewTopic();
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>New topic</span>
            </button>
          ) : null}
        </div>

        {topicsLoading ? (
          <p className={styles.topicsMeta}>Loading topics…</p>
        ) : topicsError ? (
          <p className={styles.topicsError}>{topicsError}</p>
        ) : topics.length === 0 ? (
          <p className={styles.topicsMeta}>No accessible topics yet.</p>
        ) : (
          <ul className={styles.topicList}>
            {topics.map((topic) => (
              <li key={topic.id}>
                <NavLink
                  to={`/topics/${topic.id}`}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `${styles.topicLink} ${isActive ? styles.navLinkActive : ''}`
                  }
                >
                  <span
                    className={styles.topicDot}
                    style={{ backgroundColor: topic.color }}
                    aria-hidden="true"
                  />
                  <span className={styles.topicName}>{topic.name}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.userCard}>
        <div className={styles.userRow}>
          <div className={styles.userAvatar} aria-hidden="true">
            {(currentUser?.name ?? 'U').slice(0, 1).toUpperCase()}
          </div>
          <div className={styles.userMeta}>
            <span className={styles.userName}>{currentUser?.name ?? 'Signed out'}</span>
            <span className={styles.userRole}>
              {currentUser?.role === 'owner'
                ? viewingAsRole === 'friend'
                  ? 'Owner · Viewing as Friend'
                  : 'Owner'
                : 'Friend (read-only)'}
            </span>
          </div>
        </div>

        {canToggleViewingAs ? (
          <div className={styles.roleSwitch} role="group" aria-label="Viewing as role">
            <button
              type="button"
              className={`${styles.roleOption} ${
                viewingAsRole === 'owner' ? styles.roleOptionActive : ''
              }`}
              aria-pressed={viewingAsRole === 'owner'}
              onClick={() => handleRoleToggle('owner')}
            >
              Owner
            </button>
            <button
              type="button"
              className={`${styles.roleOption} ${
                viewingAsRole === 'friend' ? styles.roleOptionActive : ''
              }`}
              aria-pressed={viewingAsRole === 'friend'}
              onClick={() => handleRoleToggle('friend')}
            >
              Friend
            </button>
          </div>
        ) : null}

        <Link to="/signin" className={styles.switchAccountLink} onClick={onNavigate}>
          Switch account
        </Link>
      </div>
    </aside>
  );
}
