import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { dataStore } from '../../data/store';
import type { SearchResult, SearchResultType } from '../../types/models';
import styles from './QuickSearchModal.module.css';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUP_LABELS: Record<SearchResultType, string> = {
  topic: 'Topics',
  page: 'Pages',
  note: 'Notes',
  snippet: 'Snippets',
  whiteboard: 'Whiteboards',
};

const GROUP_ORDER: ReadonlyArray<SearchResultType> = [
  'topic',
  'page',
  'note',
  'snippet',
  'whiteboard',
];

export function QuickSearchModal({ open, onClose }: QuickSearchModalProps) {
  const { effectiveViewer } = useAuth();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setActiveIndex(0);
      setError(null);
      return;
    }
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setActiveIndex(0);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    dataStore
      .search(effectiveViewer, trimmed)
      .then((found) => {
        if (!cancelled) {
          setResults(found);
          setActiveIndex(0);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Search failed.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, query, effectiveViewer]);

  const grouped = useMemo(() => {
    const groups: Array<{ type: SearchResultType; items: SearchResult[] }> = [];
    for (const type of GROUP_ORDER) {
      const items = results.filter((item) => item.type === type);
      if (items.length > 0) {
        groups.push({ type, items });
      }
    }
    return groups;
  }, [results]);

  const flatList = useMemo(
    () => grouped.flatMap((group) => group.items),
    [grouped],
  );

  const selectResult = (item: SearchResult) => {
    onClose();
    navigate(item.href);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (flatList.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatList.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatList.length) % flatList.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = flatList[activeIndex];
      if (target) {
        selectResult(target);
      }
    }
  };

  let runningIndex = -1;

  return (
    <Modal open={open} title="Search workspace" onClose={onClose}>
      <div className={styles.wrapper}>
        <div className={styles.inputRow}>
          <Search size={16} className={styles.searchIcon} aria-hidden="true" />
          <label htmlFor="quick-search-input" className="sr-only">
            Search topics, pages, notes, snippets, and whiteboards
          </label>
          <input
            ref={inputRef}
            id="quick-search-input"
            type="search"
            className={styles.input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search titles, tags, notes, or snippet code…"
            autoComplete="off"
          />
        </div>

        {error ? (
          <p className={styles.messageError} role="alert">
            {error}
          </p>
        ) : loading ? (
          <p className={styles.message}>Searching…</p>
        ) : !query.trim() ? (
          <p className={styles.message}>
            Type to search across accessible topics, pages, notes, snippets, and whiteboards.
          </p>
        ) : flatList.length === 0 ? (
          <p className={styles.message}>No matching items found.</p>
        ) : (
          <div className={styles.results} role="listbox" aria-label="Search results">
            {grouped.map((group) => (
              <section key={group.type} className={styles.group}>
                <h3 className={styles.groupHeading}>{GROUP_LABELS[group.type]}</h3>
                <ul className={styles.list}>
                  {group.items.map((item) => {
                    runningIndex += 1;
                    const itemIndex = runningIndex;
                    const isActive = itemIndex === activeIndex;
                    return (
                      <li key={`${item.type}-${item.id}`}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`${styles.resultButton} ${isActive ? styles.resultActive : ''}`}
                          onMouseEnter={() => setActiveIndex(itemIndex)}
                          onClick={() => selectResult(item)}
                        >
                          <div className={styles.resultMain}>
                            <span className={styles.resultTitle}>{item.title}</span>
                            {item.subtitle ? (
                              <span className={styles.resultSubtitle}>{item.subtitle}</span>
                            ) : null}
                          </div>
                          {item.visibility ? <VisibilityBadge visibility={item.visibility} /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
