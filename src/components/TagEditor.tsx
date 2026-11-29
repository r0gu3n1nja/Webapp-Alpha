import { X } from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { normalizeTags, parseTagsInput } from '../utils/tags';
import styles from './TagEditor.module.css';

interface TagEditorProps {
  id: string;
  tags: string[];
  editable: boolean;
  onChange?: (nextTags: string[]) => void;
}

export function TagEditor({ id, tags, editable, onChange }: TagEditorProps) {
  const [draft, setDraft] = useState('');

  const commitDraft = (raw: string) => {
    if (!onChange) {
      return;
    }
    const parsed = parseTagsInput(raw);
    if (parsed.length === 0) {
      setDraft('');
      return;
    }
    const merged = normalizeTags([...tags, ...parsed]);
    onChange(merged);
    setDraft('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commitDraft(draft);
    } else if (event.key === 'Backspace' && !draft && tags.length > 0 && onChange) {
      onChange(tags.slice(0, -1));
    }
  };

  const handleRemove = (target: string) => {
    if (!onChange) {
      return;
    }
    onChange(tags.filter((tag) => tag !== target));
  };

  if (!editable) {
    if (tags.length === 0) {
      return null;
    }
    return (
      <div className={styles.readOnlyList} aria-label="Tags">
        {tags.map((tag) => (
          <span key={tag} className={styles.readOnlyTag}>
            #{tag}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.editor}>
      <label htmlFor={id} className="sr-only">
        Add tags
      </label>
      <div className={styles.tagRow}>
        {tags.map((tag) => (
          <span key={tag} className={styles.editableTag}>
            <span>#{tag}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => handleRemove(tag)}
              aria-label={`Remove tag ${tag}`}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          className={styles.input}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (draft.trim()) {
              commitDraft(draft);
            }
          }}
          placeholder={tags.length === 0 ? 'Add tag (Enter)…' : 'Add tag…'}
        />
      </div>
    </div>
  );
}
