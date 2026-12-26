// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Note, Page, Topic } from '../../types/models';
import { NoteEditorPane } from './NoteEditorPane';

vi.mock('../../data/store', () => ({ dataStore: {} }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ effectiveViewer: null }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }));
vi.mock('../../hooks/useInternalLinkResolver', () => ({ useInternalLinkResolver: () => () => null }));
vi.mock('../editor/MarkdownField', () => ({ MarkdownField: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const at = '2026-12-01T00:00:00.000Z';
const topic: Topic = { id: 't1', ownerId: 'o1', name: 'Cribl', description: '', color: '#000000', order: 0, visibility: 'private', createdAt: at, updatedAt: at };
const page = (id: string, format: Page['format']): Page => ({
  id, ownerId: 'o1', topicId: 't1', title: id, contentMd: '', order: 0, format, visibility: 'private', createdAt: at, updatedAt: at,
});
const pages = [page('md', 'markdown'), page('html-1', 'html'), page('html-2', 'html')];

let root: Root;
let host: HTMLDivElement;

const pick = async (pageId?: string) => {
  const note: Note = { id: 'n1', ownerId: 'o1', title: 'Note', contentMd: '', tags: [], topicId: 't1', pageId, createdAt: at, updatedAt: at };
  await act(async () =>
    root.render(
      <MemoryRouter>
        <NoteEditorPane
          note={note}
          topics={[topic]}
          topicsById={new Map([[topic.id, topic]])}
          pagesByTopicId={new Map([[topic.id, pages]])}
          pagesById={new Map(pages.map((item) => [item.id, item]))}
          editable
          onDeleted={() => {}}
        />
      </MemoryRouter>,
    ),
  );
  const select = host.querySelector<HTMLSelectElement>('#note-page-n1')!;
  return { options: [...select.options].map((option) => option.text), value: select.value };
};

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('leaves HTML documents out of the page picker, but keeps an existing link to one', async () => {
  expect(await pick()).toEqual({ options: ['No page', 'md'], value: '' });
  expect(await pick('html-1')).toEqual({ options: ['No page', 'md', 'html-1'], value: 'html-1' });
});
