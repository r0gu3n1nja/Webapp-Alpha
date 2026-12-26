// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { InternalLinkResolver } from './useInternalLinkResolver';
import { useInternalLinkResolver } from './useInternalLinkResolver';
import type { NotesWorkspaceData } from './useNotesData';
import { useNotesWorkspace } from './useNotesData';

// No getPagesByTopic: these hooks need titles only, and a call that loads contents would throw.
const store = vi.hoisted(() => ({
  subscribe: () => () => {},
  getTopics: async () => [{ id: 't1', name: 'One' }, { id: 't2', name: 'Two' }],
  // Newest first, like the real one.
  getLibrary: async () => [
    { id: 'c', topicId: 't1', title: 'C', order: 2 },
    { id: 'x', topicId: 't2', title: 'X', order: 0 },
    { id: 'a', topicId: 't1', title: 'A', order: 0 },
    { id: 'b', topicId: 't1', title: 'B', order: 1 },
  ],
  getNotes: async () => [],
  getSnippets: async () => [],
  getWhiteboards: async () => [],
}));
vi.mock('../data/store', () => ({ dataStore: store }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('reads page titles without contents, in the order of the topic', async () => {
  let notes: NotesWorkspaceData | null = null;
  let resolve: InternalLinkResolver = () => null;
  function Probe() {
    notes = useNotesWorkspace(null).data;
    resolve = useInternalLinkResolver(null);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe />));
  expect([...notes!.pagesByTopicId].map(([id, pages]) => [id, pages.map((page) => page.title)])).toEqual([
    ['t1', ['A', 'B', 'C']],
    ['t2', ['X']],
  ]);
  expect(notes!.pagesById.get('b')?.title).toBe('B');
  expect(resolve('/topics/t1/c')).toMatchObject({ accessible: true, label: 'C' });
  expect(resolve('/topics/t2/c')).toMatchObject({ accessible: false });
  await act(async () => root.unmount());
});
