import { Code2 } from 'lucide-react';
import { Suspense, lazy, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import type { MarkdownEditorHandle, MarkdownEditorProps } from './MarkdownEditor';
import styles from './MarkdownField.module.css';

const MarkdownEditor = lazy(() => import('./MarkdownEditor'));

export interface MarkdownFieldHandle {
  /** Replaces the content (one undoable step in the editor); falls back to raw Markdown if the editor can't keep it. */
  setMarkdown(markdown: string): void;
}

interface MarkdownFieldProps extends Pick<MarkdownEditorProps, 'ariaLabel' | 'placeholder' | 'topicId' | 'onSaveAsSnippet' | 'annotations'> {
  value: string;
  onChange: (markdown: string) => void;
  /** Extra buttons for the field's toolbar (e.g. Import .md). */
  actions?: ReactNode;
  ref?: Ref<MarkdownFieldHandle>;
}

const UNSUPPORTED =
  'This content uses Markdown the editor can’t keep exactly (for example reference-style links), so it opens as raw Markdown.';

/** The block editor with a toggle to raw Markdown; both edit the same `value`. */
export function MarkdownField({ value, onChange, actions, ref, ...editorProps }: MarkdownFieldProps) {
  const [raw, setRaw] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const editorRef = useRef<MarkdownEditorHandle>(null);
  // The editor reads `value` once; a change that didn't come from it (draft restore, another note) remounts it.
  const emitted = useRef(value);
  const [generation, setGeneration] = useState(0);
  if (value !== emitted.current) {
    emitted.current = value;
    setGeneration(generation + 1);
  }

  const emit = (markdown: string) => {
    emitted.current = markdown;
    onChange(markdown);
  };

  const showRaw = (message: string | null) => {
    setRaw(true);
    setNotice(message);
  };

  useImperativeHandle(ref, () => ({
    setMarkdown: (markdown) => {
      if (raw || !editorRef.current?.replaceAll(markdown)) {
        onChange(markdown);
        if (!raw) {
          showRaw(UNSUPPORTED);
        }
      }
    },
  }));

  return (
    <div className={styles.field}>
      <div className={styles.toolbar}>
        <button
          type="button"
          className={styles.toggle}
          aria-pressed={raw}
          onClick={() => {
            setRaw(!raw);
            setNotice(null);
          }}
        >
          <Code2 size={13} aria-hidden="true" />
          <span>Markdown</span>
        </button>
        {actions}
      </div>

      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}

      {raw ? (
        <textarea
          className={styles.textarea}
          aria-label={`${editorProps.ariaLabel} (Markdown)`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
        />
      ) : (
        <Suspense fallback={<p className={styles.loading} role="status">Loading editor…</p>}>
          <MarkdownEditor
            key={generation}
            ref={editorRef}
            value={value}
            onChange={emit}
            onUnsupported={() => showRaw(UNSUPPORTED)}
            {...editorProps}
          />
        </Suspense>
      )}
    </div>
  );
}
