import { Code2, PenTool, Plus } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { BoardPreview } from '../../components/BoardPreview';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import type { Visibility } from '../../types/models';
import { formatRelativeTime } from '../../utils/dates';
import type { ItemBlockKind } from '../../utils/itemBlock';
import { SNIPPET_LANGUAGES, getSnippetLanguageLabel } from '../../utils/snippetLanguages';
import { readScene } from '../whiteboards/sceneAutosave';
import styles from '../notes/NoteModals.module.css';
import type { NewItemInput } from './createItem';

export interface PickerItem {
  id: string;
  title: string;
  updatedAt: string;
  visibility: Visibility;
  /** Snippets only. */
  language?: string;
}

interface ItemPickerModalProps {
  kind: ItemBlockKind | null;
  items: PickerItem[] | null;
  onClose: () => void;
  onSelect: (item: PickerItem) => void;
  /** Creates the item and inserts it; the picker closes once it resolves. */
  onCreate: (input: NewItemInput) => Promise<void>;
  /** New items join the editor's topic. */
  inTopic: boolean;
}

/** Picks, or creates, the snippet or whiteboard for a /snippet or /whiteboard block. */
export function ItemPickerModal({ kind, items, onClose, onSelect, onCreate, inTopic }: ItemPickerModalProps) {
  const [creating, setCreating] = useState(false);
  const noun = kind === 'snippet' ? 'snippet' : 'whiteboard';

  const close = () => {
    setCreating(false);
    onClose();
  };

  return (
    <Modal open={kind !== null} title={creating ? (kind === 'snippet' ? 'New snippet' : 'New board') : `Insert a ${noun}`} onClose={close} maxWidth="sm">
      {kind && creating ? (
        <NewItemForm
          kind={kind}
          inTopic={inTopic}
          onCancel={() => setCreating(false)}
          onCreate={async (input) => {
            await onCreate(input);
            close();
          }}
        />
      ) : (
        <div className={styles.form}>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            <Plus size={14} aria-hidden="true" />
            <span>{kind === 'snippet' ? 'New snippet' : 'New board'}</span>
          </Button>

          {items === null ? (
            <p className={styles.empty} role="status">Loading…</p>
          ) : items.length > 0 ? (
            <ul className={styles.boardList}>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={styles.boardItem}
                    onClick={() => {
                      onSelect(item);
                      close();
                    }}
                  >
                    {kind === 'whiteboard' ? (
                      <BoardThumb id={item.id} title={item.title} />
                    ) : (
                      <span className={styles.boardIcon} aria-hidden="true">
                        <Code2 size={15} />
                      </span>
                    )}
                    <span className={styles.boardMeta}>
                      <span className={styles.boardTitle}>{item.title}</span>
                      <span className={styles.boardSub}>
                        {item.language !== undefined ? `${getSnippetLanguageLabel(item.language)} · ` : ''}
                        Updated {formatRelativeTime(item.updatedAt)}
                      </span>
                    </span>
                    <VisibilityBadge visibility={item.visibility} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <p className={styles.hint}>
            New {noun}s are private. Share pages show one only if the {noun} itself is set to “Anyone with
            link” and belongs to the shared topic; otherwise they show “Unavailable item” with no title.
          </p>

          <div className={styles.actions}>
            <Button variant="ghost" onClick={close}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** A small picture of a board. Lists don't carry scenes (Supabase skips them), so each row loads its own. */
function BoardThumb({ id, title }: { id: string; title: string }) {
  const { effectiveViewer } = useAuth();
  const { data } = useAsyncResource(() => dataStore.getWhiteboard(effectiveViewer, id), [effectiveViewer?.id, id], false);
  const empty = !data || readScene(data.scene).elements.length === 0;
  return (
    <span className={styles.thumb} aria-hidden="true">
      {empty ? <PenTool size={15} /> : <BoardPreview scene={data.scene} title={title} />}
    </span>
  );
}

function NewItemForm({
  kind,
  inTopic,
  onCancel,
  onCreate,
}: {
  kind: ItemBlockKind;
  inTopic: boolean;
  onCancel: () => void;
  onCreate: (input: NewItemInput) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('bash');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await onCreate(kind === 'snippet' ? { kind, title, language, code } : { kind, title });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      <div className={styles.field}>
        <label htmlFor="editor-new-item-title" className={styles.label}>
          Title
        </label>
        <input
          id="editor-new-item-title"
          type="text"
          className={styles.input}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={kind === 'snippet' ? 'Untitled snippet' : 'Untitled whiteboard'}
          autoFocus
        />
      </div>
      {kind === 'snippet' ? (
        <>
          <div className={styles.field}>
            <label htmlFor="editor-new-item-language" className={styles.label}>
              Language
            </label>
            <select
              id="editor-new-item-language"
              className={styles.input}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              {SNIPPET_LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="editor-new-item-code" className={styles.label}>
              Code
            </label>
            <textarea
              id="editor-new-item-code"
              className={`${styles.input} ${styles.code}`}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              rows={8}
              spellCheck={false}
            />
          </div>
        </>
      ) : null}
      <p className={styles.hint}>
        Creates a private {kind === 'snippet' ? 'snippet' : 'board'}
        {inTopic ? ' in this topic' : ''} and embeds it here
        {kind === 'snippet' ? '.' : ', then opens it for drawing.'}
      </p>
      <div className={styles.actions}>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Back
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {kind === 'snippet' ? 'Create snippet' : 'Create and draw'}
        </Button>
      </div>
    </form>
  );
}

interface PageTitleModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (title: string) => void;
}

/** Title for a /page block's new private page. */
export function PageTitleModal({ open, onClose, onSubmit }: PageTitleModalProps) {
  const [title, setTitle] = useState('');

  const close = () => {
    setTitle('');
    onClose();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(title.trim() || 'Untitled page');
    close();
  };

  return (
    <Modal open={open} title="New page" onClose={close} maxWidth="sm">
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="editor-new-page-title" className={styles.label}>
            Page title
          </label>
          <input
            id="editor-new-page-title"
            type="text"
            className={styles.input}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled page"
            autoFocus
          />
        </div>
        <p className={styles.hint}>Creates a private page in this topic and links to it here.</p>
        <div className={styles.actions}>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Create page
          </Button>
        </div>
      </form>
    </Modal>
  );
}
