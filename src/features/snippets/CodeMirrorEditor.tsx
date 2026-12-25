import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import { python } from '@codemirror/lang-python';
import { sql } from '@codemirror/lang-sql';
import { yaml } from '@codemirror/lang-yaml';
import {
  HighlightStyle,
  StreamLanguage,
  bracketMatching,
  defaultHighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { Compartment, EditorState } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
} from '@codemirror/view';
import { useEffect, useRef } from 'react';
import { normalizeSnippetLanguage } from '../../utils/snippetLanguages';
import styles from './CodeMirrorEditor.module.css';

interface CodeMirrorEditorProps {
  value: string;
  language: string;
  onChange: (nextValue: string) => void;
  ariaLabel?: string;
}

function getLanguageExtension(rawLanguage: string): Extension {
  const normalized = normalizeSnippetLanguage(rawLanguage);
  switch (normalized) {
    case 'json':
      return json();
    case 'yaml':
      return yaml();
    case 'python':
      return python();
    case 'sql':
      return sql();
    case 'bash':
      return StreamLanguage.define(shell);
    case 'ini':
      return StreamLanguage.define(properties);
    case 'powershell':
      return StreamLanguage.define(powerShell);
    case 'spl':
    case 'plaintext':
    default:
      return [];
  }
}

// One Dark's comment grey falls under 4.5:1 on the active line.
const HUB_HIGHLIGHT = HighlightStyle.define(
  oneDarkHighlightStyle.specs.map((spec) => (spec.color === '#7d8799' ? { ...spec, color: 'var(--color-code-muted)' } : spec)),
);

const HUB_EDITOR_THEME = EditorView.theme(
  {
    '&': {
      backgroundColor: 'var(--color-code-bg)',
      color: 'var(--color-code-text)',
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--text-code)',
      fontVariantLigatures: 'none',
      lineHeight: '1.6',
      minHeight: '280px',
    },
    '&.cm-focused': {
      outline: '2px solid var(--color-code-text)',
      outlineOffset: '-2px',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-mono)',
      minHeight: '280px',
      maxHeight: '520px',
      overflow: 'auto',
    },
    '.cm-content': {
      padding: '12px 0',
      caretColor: 'var(--color-code-text)',
    },
    '.cm-line': {
      padding: '0 14px',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--color-code-header)',
      color: 'var(--color-code-muted)',
      borderRight: 'none',
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--text-code)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'var(--color-code-button-bg)',
      color: 'var(--color-code-text)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.03)',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--color-code-text)',
      borderLeftWidth: '2px',
    },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'var(--color-code-selection)',
    },
    '.cm-placeholder': {
      color: 'var(--color-code-muted)',
      fontStyle: 'italic',
    },
  },
  { dark: true },
);

export default function CodeMirrorEditor({
  value,
  language,
  onChange,
  ariaLabel = 'Snippet code editor',
}: CodeMirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);

  onChangeRef.current = onChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }

    const langCompartment = langCompartmentRef.current;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        syntaxHighlighting(HUB_HIGHLIGHT),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        HUB_EDITOR_THEME,
        EditorView.scrollMargins.of(() => ({ top: 76 })), // clears the pinned top bar (68px, --topbar-height)
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
        cmPlaceholder('Paste or write your command, config, or query…'),
        langCompartment.of(getLanguageExtension(language)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: host,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount once per component instance; value and language sync via dedicated effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure language compartment dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(getLanguageExtension(language)),
    });
  }, [language]);

  // Sync external value changes (e.g., switching between snippets)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={hostRef} className={styles.host} />;
}
