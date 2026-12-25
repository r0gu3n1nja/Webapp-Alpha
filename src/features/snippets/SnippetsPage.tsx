import { ArrowLeft, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { NotesSnippetsTabs } from '../../components/NotesSnippetsTabs';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { useSnippetsWorkspace } from '../../hooks/useSnippetsData';
import { formatShortDate } from '../../utils/dates';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import { SNIPPET_LANGUAGES, normalizeSnippetLanguage } from '../../utils/snippetLanguages';
import { SnippetEditorPane } from './SnippetEditorPane';
import styles from './SnippetsPage.module.css';

export function SnippetsPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const ownerMode = isOwner(effectiveViewer);

  const { data, loading, error, reload } = useSnippetsWorkspace(effectiveViewer);
  const [searchQuery, setSearchQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [creating, setCreating] = useState(false);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const snippet of data?.snippets ?? []) {
      for (const tag of snippet.tags) {
        tagSet.add(tag);
      }
    }
    return Array.from(tagSet).sort();
  }, [data?.snippets]);

  const filteredSnippets = useMemo(() => {
    const all = data?.snippets ?? [];
    const q = searchQuery.trim().toLowerCase();
    const tagNeedle = q.startsWith('#') ? q.slice(1) : q;

    return all.filter((snippet) => {
      if (languageFilter !== 'all' && normalizeSnippetLanguage(snippet.language) !== languageFilter) {
        return false;
      }
      if (tagFilter !== 'all' && !snippet.tags.includes(tagFilter)) {
        return false;
      }
      if (!q) {
        return true;
      }
      if (q.startsWith('#')) {
        return snippet.tags.some((tag) => tag.includes(tagNeedle));
      }
      return (
        snippet.title.toLowerCase().includes(q) ||
        snippet.description.toLowerCase().includes(q) ||
        snippet.code.toLowerCase().includes(q) ||
        snippet.tags.some((tag) => tag.includes(q))
      );
    });
  }, [data?.snippets, languageFilter, searchQuery, tagFilter]);

  const selectedSnippet = useMemo(() => {
    if (!data) {
      return null;
    }
    if (id) {
      return data.snippets.find((item) => item.id === id) ?? null;
    }
    return filteredSnippets[0] ?? data.snippets[0] ?? null;
  }, [data, filteredSnippets, id]);

  const isUnavailableId = Boolean(id && data && !data.snippets.some((item) => item.id === id));

  const handleCreateSnippet = async () => {
    try {
      setCreating(true);
      const created = await dataStore.createSnippet(effectiveViewer, {
        title: 'Untitled snippet',
        language: languageFilter !== 'all' ? languageFilter : 'bash',
        code: '',
        description: '',
        visibility: 'private',
      });
      navigate(`/snippets/${created.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create snippet.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleted = (deletedId: string) => {
    const remaining = (data?.snippets ?? []).filter((item) => item.id !== deletedId);
    if (remaining.length > 0) {
      navigate(`/snippets/${remaining[0].id}`, { replace: true });
    } else {
      navigate('/snippets', { replace: true });
    }
  };

  if (loading && !data) {
    return (
      <div className={styles.statusShell} role="status">
        Loading snippets…
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        tone="error"
        title="Could not load snippets"
        description={error ?? 'An unexpected error occurred while reading your snippets.'}
        action={
          <Button variant="primary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className={`${styles.layout} ${id ? styles.hasSelection : ''}`}>
      <aside className={styles.rail} aria-label="Snippets list">
        <NotesSnippetsTabs active="snippets" />

        <div className={styles.railControls}>
          <div className={styles.searchWrap}>
            <Search size={14} className={styles.searchIcon} aria-hidden="true" />
            <label htmlFor="snippets-filter" className="sr-only">
              Search snippets by title, code, or tag
            </label>
            <input
              id="snippets-filter"
              type="search"
              className={styles.searchInput}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search title, code, #tag…"
            />
          </div>

          <div className={styles.filterGrid}>
            <label htmlFor="snippets-lang-filter" className="sr-only">
              Filter by language
            </label>
            <select
              id="snippets-lang-filter"
              className={styles.filterSelect}
              value={languageFilter}
              onChange={(event) => setLanguageFilter(event.target.value)}
            >
              <option value="all">All languages</option>
              {SNIPPET_LANGUAGES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label htmlFor="snippets-tag-filter" className="sr-only">
              Filter by tag
            </label>
            <select
              id="snippets-tag-filter"
              className={styles.filterSelect}
              value={tagFilter}
              onChange={(event) => setTagFilter(event.target.value)}
            >
              <option value="all">All tags</option>
              {availableTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>
          </div>

          {ownerMode ? (
            <Button
              variant="primary"
              size="sm"
              className={styles.newButton}
              disabled={creating}
              onClick={() => void handleCreateSnippet()}
            >
              <Plus size={15} aria-hidden="true" />
              <span>{creating ? 'Creating…' : 'New snippet'}</span>
            </Button>
          ) : null}
        </div>

        <div className={styles.listHeader}>
          <span className={styles.listCount}>
            {filteredSnippets.length} {filteredSnippets.length === 1 ? 'snippet' : 'snippets'}
          </span>
        </div>

        {filteredSnippets.length === 0 ? (
          <div className={styles.railEmpty}>
            <p className={styles.railEmptyTitle}>
              {data.snippets.length === 0 ? 'No snippets yet' : 'No matching snippets'}
            </p>
            <p className={styles.railEmptyText}>
              {data.snippets.length === 0
                ? ownerMode
                  ? 'Save reusable configs, CLI commands, and queries here.'
                  : 'No shared snippets are visible right now.'
                : 'Try adjusting your language, tag, or text filters.'}
            </p>
          </div>
        ) : (
          <ul className={styles.list}>
            {filteredSnippets.map((snippet) => {
              const isSelected = selectedSnippet?.id === snippet.id && !isUnavailableId;
              const accessibleTopic = snippet.topicId
                ? data.topicsById.get(snippet.topicId)
                : undefined;
              return (
                <li key={snippet.id}>
                  <Link
                    to={`/snippets/${snippet.id}`}
                    className={`${styles.listItem} ${isSelected ? styles.listItemActive : ''}`}
                    aria-current={isSelected ? 'page' : undefined}
                  >
                    <div className={styles.itemTop}>
                      <span className={styles.itemTitle}>{snippet.title}</span>
                      <span className={styles.langLabel}>{snippet.language}</span>
                    </div>

                    <div className={styles.itemMeta}>
                      <VisibilityBadge visibility={snippet.visibility} compact />
                      <span aria-hidden="true">·</span>
                      <span>{formatShortDate(snippet.updatedAt)}</span>
                      {snippet.topicId ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={styles.itemTopic}>
                            {accessibleTopic?.name ?? UNAVAILABLE_ITEM_LABEL}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {snippet.tags.length > 0 ? (
                      <div className={styles.itemTags}>
                        {snippet.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className={styles.itemTag}>
                            #{tag}
                          </span>
                        ))}
                        {snippet.tags.length > 3 ? (
                          <span className={styles.itemTag}>+{snippet.tags.length - 3}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section className={styles.main} aria-label="Snippet workspace">
        {id ? (
          <div className={styles.mobileBackRow}>
            <Link to="/snippets" className={styles.mobileBackLink}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>All snippets</span>
            </Link>
          </div>
        ) : null}

        {isUnavailableId ? (
          <EmptyState
            title="Not available"
            description="This snippet does not exist or is not shared with your current role."
            action={
              <Button variant="secondary" onClick={() => navigate('/snippets')}>
                Back to snippets
              </Button>
            }
          />
        ) : selectedSnippet ? (
          <SnippetEditorPane
            snippet={selectedSnippet}
            topics={data.topics}
            topicsById={data.topicsById}
            editable={ownerMode}
            onDeleted={handleDeleted}
          />
        ) : (
          <EmptyState
            title={ownerMode ? 'Save your first snippet' : 'No shared snippets yet'}
            description={
              ownerMode
                ? 'Store Bash commands, YAML pipelines, INI stanzas, and SPL queries in one searchable place.'
                : 'Snippets shared with friends will appear here once available.'
            }
            action={
              ownerMode ? (
                <Button variant="primary" onClick={() => void handleCreateSnippet()}>
                  <Plus size={15} aria-hidden="true" />
                  <span>New snippet</span>
                </Button>
              ) : undefined
            }
          />
        )}
      </section>
    </div>
  );
}
