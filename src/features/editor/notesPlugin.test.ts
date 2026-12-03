// @vitest-environment jsdom
import { editorViewCtx } from '@milkdown/kit/core';
import type { Editor } from '@milkdown/kit/core';
import { undo } from '@milkdown/kit/prose/history';
import { TextSelection } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { getMarkdown } from '@milkdown/kit/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEditor } from './milkdownSetup';
import { captureAnchor, docText } from './noteAnchors';
import { NOTE_ATTR, setNotes } from './notesPlugin';
import type { AnchoredNote, NoteAnnotations, NoteAnnotationsHandle } from './notesPlugin';

const PAGE = 'Alpha paragraph with the quoted words inside.\n\nSecond paragraph says the quoted words again.\n';

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function setup(markdown: string, notes: (v: EditorView) => AnchoredNote[]) {
  const root = document.createElement('div');
  document.body.append(root);
  let handle: NoteAnnotationsHandle | null = null;
  const annotations: NoteAnnotations = {
    notes: [],
    onMatched: vi.fn(),
    onSelection: vi.fn(),
    onAdd: vi.fn(),
    onOpen: vi.fn(),
    onHover: vi.fn(),
    register: (h) => {
      handle = h;
    },
  };
  const editor: Editor = await createEditor({
    root,
    value: markdown,
    ariaLabel: 'test',
    placeholder: '',
    portals: { show: () => {}, hide: () => {} },
    onChange: () => {},
    onSlash: () => {},
    onSlashKey: () => false,
    annotations: () => annotations,
  });
  const view = editor.action((ctx) => ctx.get(editorViewCtx));
  // jsdom has no layout; popover points are not under test here.
  view.coordsAtPos = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
  annotations.notes = notes(view);
  setNotes(view, annotations.notes);
  cleanup = async () => {
    await editor.destroy();
    root.remove();
  };
  return { editor, view, annotations, handle: () => handle };
}

/** A note on the nth occurrence of `quote`, captured the way a selection would be. */
function noteOn(view: EditorView, id: string, quote: string, nth = 0): AnchoredNote {
  const dt = docText(view.state.doc);
  let at = -1;
  for (let k = 0; k <= nth; k++) at = dt.text.indexOf(quote, at + 1);
  return { id, anchor: captureAnchor(dt, dt.positions[at], dt.positions[at + quote.length - 1] + 1)! };
}

const marks = (view: EditorView) =>
  [...view.dom.querySelectorAll(`[${NOTE_ATTR}]`)].map((el) => [el.getAttribute(NOTE_ATTR), el.textContent]);

const lastMatched = (annotations: NoteAnnotations) => (annotations.onMatched as ReturnType<typeof vi.fn>).mock.lastCall?.[0];

function select(view: EditorView, text: string) {
  const dt = docText(view.state.doc);
  const at = dt.text.indexOf(text);
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, dt.positions[at], dt.positions[at + text.length - 1] + 1)));
}

function pressAddNote(view: EditorView) {
  const event = new KeyboardEvent('keydown', { key: 'µ', code: 'KeyM', ctrlKey: true, altKey: true, bubbles: true, cancelable: true });
  view.dom.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('note highlights', () => {
  it('highlights the matching occurrence and never changes the Markdown', async () => {
    const { editor, view, annotations } = await setup(PAGE, (v) => [noteOn(v, 'n2', 'the quoted words', 1)]);
    expect(marks(view)).toEqual([['n2', 'the quoted words']]);
    expect(view.dom.querySelector(`[${NOTE_ATTR}]`)?.closest('p')?.textContent).toMatch(/^Second/);
    expect(lastMatched(annotations)).toEqual(['n2']);
    expect(editor.action(getMarkdown())).toBe(PAGE);
  });

  it('editing inside a quote unanchors the note; undo re-anchors it', async () => {
    const { view, annotations } = await setup(PAGE, (v) => [noteOn(v, 'n1', 'quoted words'), noteOn(v, 'n2', 'Second paragraph')]);
    expect(lastMatched(annotations)).toEqual(['n1', 'n2']);

    const dt = docText(view.state.doc);
    const inside = dt.positions[dt.text.indexOf('Second') + 3];
    view.dispatch(view.state.tr.insertText('X', inside));
    expect(lastMatched(annotations)).toEqual(['n1']);
    expect(marks(view).map(([id]) => id)).toEqual(['n1']);

    undo(view.state, view.dispatch);
    expect(lastMatched(annotations)).toEqual(['n1', 'n2']);
  });

  it('editing around a quote keeps it anchored and moves the highlight', async () => {
    const { view, annotations } = await setup(PAGE, (v) => [noteOn(v, 'n1', 'paragraph says')]);
    view.dispatch(view.state.tr.insertText('New words at the start. ', 1));
    expect(lastMatched(annotations)).toEqual(['n1']);
    expect(marks(view)).toEqual([['n1', 'paragraph says']]);
  });

  it('new or re-attached notes are picked up without touching the document', async () => {
    const { editor, view, annotations } = await setup(PAGE, () => [{ id: 'gone', anchor: { quote: 'not on the page', prefix: '', suffix: '' } }]);
    expect(lastMatched(annotations)).toEqual([]);
    setNotes(view, [noteOn(view, 'gone', 'Alpha')]);
    expect(lastMatched(annotations)).toEqual(['gone']);
    expect(editor.action(getMarkdown())).toBe(PAGE);
  });
});

describe('note actions', () => {
  it('Mod-Alt-m with a selection asks to add a note for it', async () => {
    const { view, annotations } = await setup(PAGE, () => []);
    select(view, 'Alpha paragraph');
    expect(pressAddNote(view)).toBe(true);
    expect((annotations.onAdd as ReturnType<typeof vi.fn>).mock.lastCall?.[0]).toEqual({ quote: 'Alpha paragraph', prefix: '', suffix: ' with the quoted words inside.\nS' });
  });

  it('Mod-Alt-m with the caret in a highlight opens that note; elsewhere it does nothing', async () => {
    const { view, annotations } = await setup(PAGE, (v) => [noteOn(v, 'n1', 'quoted words')]);
    const dt = docText(view.state.doc);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, dt.positions[dt.text.indexOf('quoted') + 2])));
    expect(pressAddNote(view)).toBe(true);
    expect((annotations.onOpen as ReturnType<typeof vi.fn>).mock.lastCall?.[0]).toBe('n1');

    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    expect(pressAddNote(view)).toBe(false);
    expect(annotations.onOpen).toHaveBeenCalledTimes(1);
  });

  it('a click or tap on a highlight opens the note', async () => {
    const { view, annotations } = await setup(PAGE, (v) => [noteOn(v, 'n1', 'quoted words')]);
    const mark = view.dom.querySelector(`[${NOTE_ATTR}]`)!;
    mark.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect((annotations.onOpen as ReturnType<typeof vi.fn>).mock.lastCall?.[0]).toBe('n1');
  });

  it('the handle reads the selection (with the length limit) and reveals a note', async () => {
    const { view, handle } = await setup(`${'word '.repeat(300)}\n`, (v) => [noteOn(v, 'n1', 'word word')]);
    expect(handle()!.selectionAnchor()).toBeNull();
    select(view, 'word word word');
    expect(handle()!.selectionAnchor()).toMatchObject({ quote: 'word word word' });
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, view.state.doc.content.size - 1)));
    expect(handle()!.selectionAnchor()).toBe('too-long');

    expect(handle()!.reveal('n1')).toBe(true);
    const { from, to } = view.state.selection;
    expect(view.state.doc.textBetween(from, to)).toBe('word word');
    expect(handle()!.reveal('missing')).toBe(false);
  });

  it('unregisters when the editor goes (raw Markdown mode)', async () => {
    const result = await setup(PAGE, () => []);
    expect(result.handle()).not.toBeNull();
    await cleanup?.();
    cleanup = null;
    expect(result.handle()).toBeNull();
  });
});

describe('attach to selection', () => {
  it('reports matched notes in page order', async () => {
    const { annotations } = await setup(PAGE, (v) => [noteOn(v, 'later', 'Second'), noteOn(v, 'earlier', 'Alpha')]);
    expect(lastMatched(annotations)).toEqual(['earlier', 'later']);
  });

  it('an unanchored note re-anchors to the selected text (the drawer button and the add popover use this path)', async () => {
    const { editor, view, annotations, handle } = await setup(PAGE, () => [
      { id: 'lost', anchor: { quote: 'text that was edited away', prefix: '', suffix: '' } },
    ]);
    expect(lastMatched(annotations)).toEqual([]);

    select(view, 'paragraph says');
    const anchor = handle()!.selectionAnchor();
    expect(anchor).toMatchObject({ quote: 'paragraph says' });
    // The page saves the new anchor on the note; the editor then receives the updated notes.
    setNotes(view, [{ id: 'lost', anchor: anchor as Exclude<typeof anchor, 'too-long' | null> }]);
    expect(lastMatched(annotations)).toEqual(['lost']);
    expect(marks(view)).toEqual([['lost', 'paragraph says']]);
    expect(editor.action(getMarkdown())).toBe(PAGE);
  });

  it('nothing to attach without a selection, or with one over the length limit', async () => {
    const { view, handle } = await setup(`${'long '.repeat(300)}\n`, () => []);
    expect(handle()!.selectionAnchor()).toBeNull();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, view.state.doc.content.size - 1)));
    expect(handle()!.selectionAnchor()).toBe('too-long');
  });
});
