import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { EditorState } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { EditorView } from '@milkdown/kit/prose/view';
import { isNoteAnchor } from '../../data/noteSnippetMutations';
import type { NoteAnchor } from '../../types/models';
import { captureAnchor, docText, findAnchor } from './noteAnchors';

export interface AnchoredNote {
  id: string;
  anchor: NoteAnchor;
}

/** Where to place a popover: viewport coordinates. */
export interface PopoverPoint {
  left: number;
  top: number;
  bottom: number;
}

/** The selection as a note anchor: null = no text selected, 'too-long' = over the 1000-character limit. */
export type SelectionAnchor = NoteAnchor | 'too-long' | null;

/** What the page passes in; highlights are decorations only, the document never changes. */
export interface NoteAnnotations {
  notes: AnchoredNote[];
  /** Ids whose quote is found in the page right now (called whenever that set changes). */
  onMatched(ids: string[]): void;
  /** The text selection changed (null: nothing selected or the editor lost focus). */
  onSelection(selection: { anchor: Exclude<SelectionAnchor, null>; at: PopoverPoint } | null): void;
  /** Add a note for the selection (Mod-Alt-m with text selected). */
  onAdd(anchor: Exclude<SelectionAnchor, null>, at: PopoverPoint): void;
  /** A highlight was clicked or tapped, or Mod-Alt-m was pressed inside one. */
  onOpen(noteId: string, at: PopoverPoint): void;
  /** A mouse pointer rests on a highlight (null: it left). */
  onHover(noteId: string | null, at: PopoverPoint | null): void;
  /** The editor is ready (or gone): lets the page reveal notes and read the selection. */
  register(handle: NoteAnnotationsHandle | null): void;
}

export interface NoteAnnotationsHandle {
  selectionAnchor(): SelectionAnchor;
  /** Selects and scrolls to a note's quote; false if it isn't in the page. */
  reveal(noteId: string): boolean;
  /** Returns focus to the editor, keeping its selection. */
  focus(): void;
}

interface NotesState {
  notes: AnchoredNote[];
  decorations: DecorationSet;
  matched: string[];
}

export const notesKey = new PluginKey<NotesState>('learningHubNotes');

export const NOTE_ATTR = 'data-note-id';

function match(doc: ProseNode, notes: AnchoredNote[], className: string): NotesState {
  const dt = docText(doc);
  const decorations: Decoration[] = [];
  for (const note of notes) {
    const range = findAnchor(dt, note.anchor);
    if (range) {
      decorations.push(Decoration.inline(range.from, range.to, { class: className, [NOTE_ATTR]: note.id }, { noteId: note.id }));
    }
  }
  // In page order, so lists of notes follow the text.
  const matched = [...decorations].sort((a, b) => a.from - b.from).map((deco) => (deco.spec as { noteId: string }).noteId);
  return { notes, decorations: DecorationSet.create(doc, decorations), matched };
}

export function selectionAnchor(state: EditorState): SelectionAnchor {
  const { from, to, empty } = state.selection;
  if (empty) return null;
  const anchor = captureAnchor(docText(state.doc), from, to);
  if (!anchor) return null;
  return isNoteAnchor(anchor) ? anchor : 'too-long';
}

function pointAt(view: EditorView, pos: number): PopoverPoint {
  const coords = view.coordsAtPos(pos);
  return { left: coords.left, top: coords.top, bottom: coords.bottom };
}

function pointOf(element: Element): PopoverPoint {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, bottom: rect.bottom };
}

/** The innermost note highlight at a position (the shortest decoration covering it). */
function noteAt(state: EditorState, pos: number): { id: string; from: number; to: number } | null {
  const found = notesKey.getState(state)?.decorations.find(pos, pos) ?? [];
  const inner = found.sort((a, b) => a.to - a.from - (b.to - b.from))[0];
  return inner ? { id: (inner.spec as { noteId: string }).noteId, from: inner.from, to: inner.to } : null;
}

export function setNotes(view: EditorView, notes: AnchoredNote[]) {
  view.dispatch(view.state.tr.setMeta(notesKey, notes));
}

export function isAddNoteKey(event: KeyboardEvent) {
  return (event.ctrlKey || event.metaKey) && event.altKey && event.code === 'KeyM';
}

/**
 * Highlights for anchored notes, re-matched on every document change: editing inside a quote
 * removes its highlight (the note becomes unanchored); undo brings it back.
 */
export function notesPlugin(getAnnotations: () => NoteAnnotations | undefined, className: string) {
  let lastMatched: string | null = null; // the first report always goes out, even with no matches
  let lastSelection = '';
  const reportSelection = (view: EditorView) => {
    const annotations = getAnnotations();
    if (!annotations) return;
    const anchor = view.hasFocus() ? selectionAnchor(view.state) : null;
    const key = anchor ? `${view.state.selection.from}:${view.state.selection.to}` : '';
    if (key === lastSelection) return;
    lastSelection = key;
    annotations.onSelection(anchor ? { anchor, at: pointAt(view, view.state.selection.to) } : null);
  };

  return new Plugin<NotesState>({
    key: notesKey,
    state: {
      init: (_config, state) => match(state.doc, getAnnotations()?.notes ?? [], className),
      apply: (tr, value, _old, state) => {
        const notes = tr.getMeta(notesKey) as AnchoredNote[] | undefined;
        if (notes) return match(state.doc, notes, className);
        return tr.docChanged ? match(state.doc, value.notes, className) : value;
      },
    },
    view: (view) => {
      const report = () => {
        const annotations = getAnnotations();
        const matched = notesKey.getState(view.state)?.matched ?? [];
        const key = matched.join();
        if (annotations && key !== lastMatched) {
          lastMatched = key;
          annotations.onMatched(matched);
        }
      };
      report();
      getAnnotations()?.register({
        selectionAnchor: () => selectionAnchor(view.state),
        reveal: (noteId) => {
          const deco = notesKey.getState(view.state)?.decorations.find(undefined, undefined, (spec) => spec.noteId === noteId)[0];
          if (!deco) return false;
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, deco.from, deco.to)).scrollIntoView());
          view.focus();
          return true;
        },
        focus: () => view.focus(),
      });
      return {
        update: () => {
          report();
          reportSelection(view);
        },
        destroy: () => getAnnotations()?.register(null),
      };
    },
    props: {
      decorations: (state) => notesKey.getState(state)?.decorations,
      handleKeyDown: (view, event) => {
        const annotations = getAnnotations();
        if (!annotations || !isAddNoteKey(event)) return false;
        const anchor = selectionAnchor(view.state);
        if (anchor) {
          annotations.onAdd(anchor, pointAt(view, view.state.selection.to));
          return true;
        }
        const note = noteAt(view.state, view.state.selection.from);
        if (note) {
          annotations.onOpen(note.id, pointAt(view, note.to));
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        // A DOM click, not ProseMirror's handleClick: that one doesn't run for a touch tap.
        click: (_view, event) => {
          const annotations = getAnnotations();
          const mark = event.target instanceof Element ? event.target.closest(`[${NOTE_ATTR}]`) : null;
          if (annotations && mark && !window.getSelection()?.toString()) {
            annotations.onOpen(mark.getAttribute(NOTE_ATTR)!, pointOf(mark));
          }
          return false; // the caret still moves: the page stays editable
        },
        focus: (view) => {
          reportSelection(view);
          return false;
        },
        blur: (view) => {
          // Let a click on the "Add note" button land before it disappears.
          window.setTimeout(() => reportSelection(view), 150);
          return false;
        },
        pointerover: (_view, event) => {
          const mark = event.pointerType === 'mouse' && event.target instanceof Element ? event.target.closest(`[${NOTE_ATTR}]`) : null;
          getAnnotations()?.onHover(mark ? mark.getAttribute(NOTE_ATTR) : null, mark ? pointOf(mark) : null);
          return false;
        },
        pointerleave: () => {
          getAnnotations()?.onHover(null, null);
          return false;
        },
      },
    },
  });
}
