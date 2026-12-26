import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { getEffectivePageVisibility } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Cover } from '../../components/Cover';
import { EmptyState } from '../../components/EmptyState';
import { NewTopicModal } from '../../components/NewTopicModal';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { useLibraryData } from '../../hooks/useLibraryData';
import type { DocumentSummary, Topic } from '../../types/models';
import { coverFor } from '../../utils/covers';
import { documentExcerpt } from '../../utils/documentExcerpt';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import styles from './LibraryPage.module.css';

export function LibraryPage() {
  const { data, error, reload } = useLibraryData();
  const [searchParams, setSearchParams] = useSearchParams();
  const [newTopicOpen, setNewTopicOpen] = useState(false);

  if (error || !data) {
    return (
      <div className={styles.page}>
        <h1 className="sr-only">Library</h1>
        {error ? (
          <EmptyState
            tone="error"
            title="Unable to load your library"
            description={error}
            action={
              <Button variant="secondary" onClick={() => void reload()}>
                Retry
              </Button>
            }
          />
        ) : (
          <p className={styles.loading} role="status">
            Loading library…
          </p>
        )}
      </div>
    );
  }

  const { topics, documents, current } = data;
  const topicsById = new Map(topics.map((topic) => [topic.id, topic]));
  const selected = topicsById.get(searchParams.get('topic') ?? '');
  const shown = selected ? documents.filter((item) => item.topicId === selected.id) : documents;

  return (
    <div className={styles.page}>
      {current ? <ContinueReading key={current.id} document={current} /> : <h1 className="sr-only">Library</h1>}

      <section className={styles.library} aria-labelledby="library-heading">
        <h2 id="library-heading" className={styles.heading}>
          Library
        </h2>

        <div className={styles.chips} role="group" aria-label="Topics">
          <TopicChip pressed={!selected} onClick={() => setSearchParams({})}>
            All
          </TopicChip>
          {topics.map((topic) => (
            <TopicChip
              key={topic.id}
              pressed={topic === selected}
              onClick={() => setSearchParams({ topic: topic.id })}
            >
              {topic.name}
            </TopicChip>
          ))}
          <Button variant="ghost" onClick={() => setNewTopicOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            <span>New topic</span>
          </Button>
        </div>

        {selected ? (
          <Link to={`/topics/${selected.id}`} className={styles.topicLink}>
            Open {selected.name} topic page
          </Link>
        ) : null}

        {shown.length > 0 ? (
          <ul className={styles.grid}>
            {shown.map((item) => (
              <li key={item.id}>
                <DocumentCard document={item} topic={topicsById.get(item.topicId)} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={selected ? 'No documents in this topic yet' : 'Your library is empty'}
            description="Upload a Markdown or HTML document to start reading."
            action={
              <ButtonLink to={selected ? `/upload?topic=${selected.id}` : '/upload'} variant="primary">
                Upload
              </ButtonLink>
            }
          />
        )}
      </section>

      <NewTopicModal
        open={newTopicOpen}
        onClose={() => setNewTopicOpen(false)}
        onCreated={(topic) => setSearchParams({ topic: topic.id })}
      />
    </div>
  );
}

function ContinueReading({ document }: { document: DocumentSummary }) {
  const { effectiveViewer } = useAuth();
  // The text is an extra: while it loads or when it fails, the rest is there without it.
  const { data: text } = useAsyncResource(
    async () => {
      const page = await dataStore.getPage(effectiveViewer, document.topicId, document.id);
      return page ? documentExcerpt(page) : '';
    },
    [effectiveViewer, document.id, document.topicId, document.updatedAt],
    false,
  );

  return (
    <section className={styles.current} aria-labelledby="continue-label">
      <Cover cover={coverFor(document)} />
      <div className={styles.currentText}>
        <p id="continue-label" className={styles.currentLabel}>
          Continue reading
        </p>
        <h1 className={styles.currentTitle}>{document.title}</h1>
        {text ? <p className={styles.currentExcerpt}>{text}</p> : null}
        <ButtonLink to={`/topics/${document.topicId}/${document.id}`} variant="primary">
          Open<span className="sr-only"> {document.title}</span>
        </ButtonLink>
      </div>
    </section>
  );
}

function TopicChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={styles.chip} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

function DocumentCard({ document, topic }: { document: DocumentSummary; topic: Topic | undefined }) {
  const meta = [topic?.name ?? UNAVAILABLE_ITEM_LABEL, document.format === 'html' ? 'HTML' : 'Markdown'];
  if (getEffectivePageVisibility(document, topic) === 'link') {
    meta.push('shared');
  }
  return (
    <Link to={`/topics/${document.topicId}/${document.id}`} className={styles.card}>
      <Cover cover={coverFor(document)} />
      <h3 className={styles.cardTitle}>{document.title}</h3>
      <p className={styles.cardMeta}>{meta.join(', ')}</p>
    </Link>
  );
}
