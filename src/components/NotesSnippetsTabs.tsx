import { Code2, StickyNote } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import styles from './NotesSnippetsTabs.module.css';

interface NotesSnippetsTabsProps {
  active: 'notes' | 'snippets';
}

export function NotesSnippetsTabs({ active }: NotesSnippetsTabsProps) {
  return (
    <nav className={styles.tabs} aria-label="Notes and Snippets switcher">
      <NavLink
        to="/notes"
        className={`${styles.tab} ${active === 'notes' ? styles.active : ''}`}
        aria-current={active === 'notes' ? 'page' : undefined}
      >
        <StickyNote size={15} aria-hidden="true" />
        <span>Notes</span>
      </NavLink>
      <NavLink
        to="/snippets"
        className={`${styles.tab} ${active === 'snippets' ? styles.active : ''}`}
        aria-current={active === 'snippets' ? 'page' : undefined}
      >
        <Code2 size={15} aria-hidden="true" />
        <span>Snippets</span>
      </NavLink>
    </nav>
  );
}
