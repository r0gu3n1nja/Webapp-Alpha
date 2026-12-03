import { ArrowRight, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../../components/Modal';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import type { SearchResult, SearchResultType } from '../../types/models';
import styles from './QuickSearchModal.module.css';
import { SearchExcerpt } from './SearchExcerpt';
import { SEARCH_MIN_CHARS, useSearch } from './useSearch';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export const GROUP_LABELS: Record<SearchResultType, string> = {
  topic: 'Topics',
  page: 'Pages',
  note: 'Notes',
  snippet: 'Snippets',
  whiteboard: 'Whiteboards',
};

export const GROUP_ORDER: ReadonlyArray<SearchResultType> = [
  'topic',
  'page',
  'note',
  'snippet',
  'whiteboard',
];

export function QuickSearchModal({ open, onClose }: QuickSearchModalProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const { results, loading, error, active } = useSearch(query, open);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => setActiveIndex(0), [results]);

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

  const go = (href: string) => {
    onClose();
    navigate(href);
  };
  const allResultsHref = `/search?q=${encodeURIComponent(query.trim())}`;
  // The last option opens the results page.
  const optionCount = flatList.length + 1;

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!active || loading || error) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % optionCount);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + optionCount) % optionCount);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(flatList[activeIndex]?.href ?? allResultsHref);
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
        ) : !active ? (
          <p className={styles.message}>
            Type at least {SEARCH_MIN_CHARS} characters to search topics, pages, notes, snippets and whiteboards.
          </p>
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
                          onClick={() => go(item.href)}
                        >
                          <div className={styles.resultMain}>
                            <span className={styles.resultTitle}>{item.title}</span>
                            {item.subtitle || item.partial ? (
                              <span className={styles.resultSubtitle}>
                                {[item.subtitle, item.partial ? 'partial match' : null].filter(Boolean).join(' · ')}
                              </span>
                            ) : null}
                            {item.excerpt ? <SearchExcerpt text={item.excerpt} className={styles.resultExcerpt} /> : null}
                          </div>
                          {item.visibility ? <VisibilityBadge visibility={item.visibility} /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {flatList.length === 0 ? <p className={styles.message}>No matching items found.</p> : null}
            <button
              type="button"
              role="option"
              aria-selected={activeIndex === flatList.length}
              className={`${styles.resultButton} ${styles.allResults} ${activeIndex === flatList.length ? styles.resultActive : ''}`}
              onMouseEnter={() => setActiveIndex(flatList.length)}
              onClick={() => go(allResultsHref)}
            >
              <span>All results for “{query.trim()}”</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
