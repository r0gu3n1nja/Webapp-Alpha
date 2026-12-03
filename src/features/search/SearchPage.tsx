import { Search } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import type { SearchResult, SearchResultType } from '../../types/models';
import { GROUP_LABELS, GROUP_ORDER } from './QuickSearchModal';
import { SearchExcerpt } from './SearchExcerpt';
import styles from './SearchPage.module.css';
import { SEARCH_MIN_CHARS, useSearch } from './useSearch';

function ResultList({ items }: { items: SearchResult[] }) {
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={`${item.type}-${item.id}`}>
          <Link to={item.href} className={styles.item}>
            <div className={styles.itemMain}>
              <span className={styles.itemMeta}>
                {GROUP_LABELS[item.type].replace(/s$/, '')}
                {item.subtitle ? ` · ${item.subtitle}` : ''}
              </span>
              <span className={styles.itemTitle}>{item.title || 'Untitled'}</span>
              {item.excerpt ? <SearchExcerpt text={item.excerpt} className={styles.excerpt} /> : null}
            </div>
            {item.visibility ? <VisibilityBadge visibility={item.visibility} /> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** `/search?q=&type=`: every result for the Owner, filterable by kind. */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const typeParam = params.get('type');
  const type = GROUP_ORDER.includes(typeParam as SearchResultType) ? (typeParam as SearchResultType) : null;
  const { results, loading, error, active } = useSearch(query);

  const update = (next: { q?: string; type?: SearchResultType | null }) => {
    const q = next.q ?? query;
    const t = next.type === undefined ? type : next.type;
    setParams({ ...(q ? { q } : {}), ...(t ? { type: t } : {}) }, { replace: true });
  };

  const shown = type ? results.filter((r) => r.type === type) : results;
  const full = shown.filter((r) => !r.partial);
  const partial = shown.filter((r) => r.partial);
  const count = (t: SearchResultType | null) => (t ? results.filter((r) => r.type === t).length : results.length);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Search</h1>
        <div className={styles.inputRow}>
          <Search size={16} className={styles.searchIcon} aria-hidden="true" />
          <label htmlFor="search-page-input" className="sr-only">
            Search topics, pages, notes, snippets and whiteboards
          </label>
          <input
            id="search-page-input"
            type="search"
            className={styles.input}
            value={query}
            onChange={(event) => update({ q: event.target.value })}
            placeholder="Search titles, content, tags, code and board text…"
            autoComplete="off"
            autoFocus
          />
        </div>
        <div className={styles.filters} role="group" aria-label="Filter by type">
          {[null, ...GROUP_ORDER].map((t) => (
            <Button
              key={t ?? 'all'}
              size="sm"
              variant={type === t ? 'primary' : 'ghost'}
              aria-pressed={type === t}
              onClick={() => update({ type: t })}
            >
              {t ? GROUP_LABELS[t] : 'All'}
              {active && !loading ? ` (${count(t)})` : ''}
            </Button>
          ))}
        </div>
      </header>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : !active ? (
        <p className={styles.message}>Type at least {SEARCH_MIN_CHARS} characters to search.</p>
      ) : loading ? (
        <p className={styles.message} role="status">
          Searching…
        </p>
      ) : shown.length === 0 ? (
        <p className={styles.message} role="status">
          No matching items found.
        </p>
      ) : (
        <div className={styles.results}>
          {full.length > 0 ? <ResultList items={full} /> : null}
          {partial.length > 0 ? (
            <section aria-labelledby="partial-heading" className={styles.partial}>
              <h2 id="partial-heading" className={styles.partialHeading}>
                Partial matches
              </h2>
              <ResultList items={partial} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
