import {
  Code2,
  FileText,
  Home,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { isOwner } from '../auth/permissions';
import { useTheme } from '../context/ThemeContext';
import { useTopics } from '../hooks/useTopics';
import styles from './Sidebar.module.css';
import { ThemeSwitcher } from './ThemeSwitcher';
import { TopicIcon } from './TopicIcon';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/notes', label: 'Notes', icon: FileText },
  { to: '/snippets', label: 'Snippets', icon: Code2 },
  { to: '/boards', label: 'Whiteboards', icon: PenTool },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  onOpenSearch: () => void;
  onOpenNewTopic: () => void;
  onNavigate?: () => void;
  mobileCloseButton?: boolean;
  onCloseMobile?: () => void;
  /** Desktop only: show as an icon rail. */
  collapsed?: boolean;
  /** Desktop only: shows the collapse/expand button. */
  onToggleCollapsed?: () => void;
}

export function Sidebar({
  onOpenSearch,
  onOpenNewTopic,
  onNavigate,
  mobileCloseButton = false,
  onCloseMobile,
  collapsed = false,
  onToggleCollapsed,
}: SidebarProps) {
  const { currentUser, effectiveViewer, signOut } = useAuth();
  const { theme } = useTheme();
  const { data: topics, loading: topicsLoading, error: topicsError } = useTopics();

  const viewerIsOwner = isOwner(effectiveViewer);
  // In the rail the visible text is hidden, so the name moves to aria-label (and a native tooltip).
  const railName = (name: string) => (collapsed ? { 'aria-label': name, title: name } : {});

  return (
    <aside
      className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}
      aria-label="Primary navigation"
    >
      <div className={styles.brandRow}>
        <Link to="/" className={styles.brand} onClick={onNavigate} {...railName('Learning Hub home')}>
          <span className={styles.brandBadge} aria-hidden="true">
            {theme === 'terminal' ? <Terminal size={16} /> : <ShieldCheck size={17} />}
          </span>
          <span className={`${styles.brandName} ${styles.label}`}>Learning Hub</span>
        </Link>
        {onToggleCollapsed ? (
          <button
            type="button"
            className={styles.closeMobileButton}
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={18} aria-hidden="true" />
            )}
          </button>
        ) : null}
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
        {collapsed ? null : <ThemeSwitcher />}

        <button
          type="button"
          {...railName('Search workspace (Ctrl K)')}
          className={styles.searchButton}
          onClick={() => {
            onNavigate?.();
            onOpenSearch();
          }}
        >
          <span className={styles.searchLeft}>
            <Search size={15} aria-hidden="true" />
            <span className={styles.label}>
              {theme === 'terminal' ? '> search --all' : 'Search workspace…'}
            </span>
          </span>
          <kbd className={`${styles.shortcut} ${styles.label}`}>Ctrl K</kbd>
        </button>
      </div>

      <nav className={styles.nav} aria-label="Main sections">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            {...railName(label)}
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
            }
          >
            <Icon size={16} aria-hidden="true" />
            <span className={styles.label}>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className={styles.topicsSection}>
        <div className={styles.topicsHeader}>
          <span className={`${styles.sectionTitle} ${styles.label}`}>Topics</span>
          {viewerIsOwner ? (
            <button
              type="button"
              className={styles.newTopicInline}
              {...railName('New topic')}
              onClick={() => {
                onNavigate?.();
                onOpenNewTopic();
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span className={styles.label}>New topic</span>
            </button>
          ) : null}
        </div>

        {collapsed && (topicsLoading || topicsError) ? null : topicsLoading ? (
          <p className={styles.topicsMeta}>Loading topics…</p>
        ) : topicsError ? (
          <p className={styles.topicsError}>{topicsError}</p>
        ) : topics.length === 0 ? (
          collapsed ? null : (
          <p className={styles.topicsMeta}>No accessible topics yet.</p>
          )
        ) : (
          <ul className={styles.topicList}>
            {topics.map((topic) => (
              <li key={topic.id}>
                <NavLink
                  to={`/topics/${topic.id}`}
                  onClick={onNavigate}
                  {...railName(topic.name)}
                  className={({ isActive }) =>
                    `${styles.topicLink} ${isActive ? styles.navLinkActive : ''}`
                  }
                >
                  {collapsed ? (
                    <span className={styles.topicRailIcon} style={{ color: topic.color }} aria-hidden="true">
                      <TopicIcon icon={topic.icon} topicName={topic.name} size={16} />
                    </span>
                  ) : (
                    <span
                      className={styles.topicDot}
                      style={{ backgroundColor: topic.color }}
                      aria-hidden="true"
                    />
                  )}
                  <span className={`${styles.topicName} ${styles.label}`}>{topic.name}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.userCard}>
        <div className={styles.userRow}>
          <div
            className={styles.userAvatar}
            aria-hidden="true"
            title={collapsed ? currentUser?.name : undefined}
          >
            {(currentUser?.name ?? 'U').slice(0, 1).toUpperCase()}
          </div>
          <div className={`${styles.userMeta} ${styles.label}`}>
            <span className={styles.userName}>{currentUser?.name ?? 'Signed out'}</span>
            <span className={styles.userRole}>Owner</span>
          </div>
        </div>

        <button
          type="button"
          className={styles.switchAccountLink}
          {...railName('Sign out')}
          onClick={() => {
            onNavigate?.();
            void signOut();
          }}
        >
          {collapsed ? <LogOut size={16} aria-hidden="true" /> : 'Sign out'}
        </button>
      </div>
    </aside>
  );
}
