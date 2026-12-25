// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HomePage } from './HomePage';

const store = vi.hoisted(() => ({
  subscribe: () => () => {},
  getTopicProgressSummaries: vi.fn(),
  getNotes: vi.fn(),
  getSnippets: vi.fn(),
}));
const auth = vi.hoisted(() => ({ effectiveViewer: { id: 'o1', name: 'Ada', role: 'owner' }, loading: false }));
vi.mock('../../data/store', () => ({ dataStore: store }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../auth/permissions', () => ({ isOwner: () => true }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const summary = {
  topic: { id: 't1', name: 'Cribl', color: '#14B8A6', icon: 'network', visibility: 'private' },
  totalPages: 0, completedPages: 0, currentPage: null, currentPageNumber: 0,
};
const note = { id: 'n1', title: 'Sizing note', topicId: null, updatedAt: '2026-12-01T00:00:00.000Z' };

let root: Root;
let host: HTMLDivElement;
const render = () => act(async () => root.render(<MemoryRouter><HomePage /></MemoryRouter>));
const buttons = (name: string) => [...host.querySelectorAll('button')].filter((b) => b.textContent === name);
const panel = (id: string) => host.querySelector<HTMLElement>(`[aria-labelledby="${id}"]`)!;

beforeEach(() => {
  store.getTopicProgressSummaries.mockResolvedValue([summary]);
  store.getNotes.mockResolvedValue([note]);
  store.getSnippets.mockResolvedValue([]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('keeps the topics when notes and snippets fail; each panel retries on its own', async () => {
  store.getNotes.mockRejectedValue(new Error('Notes are down'));
  store.getSnippets.mockRejectedValue(new Error('Snippets are down'));
  await render();
  expect(panel('topics-heading').textContent).toContain('Cribl');
  expect(buttons('New topic')).toHaveLength(1);
  expect(panel('recent-notes-heading').textContent).toContain('Notes are down');
  expect(panel('recent-snippets-heading').textContent).toContain('Snippets are down');

  store.getNotes.mockResolvedValue([note]);
  await act(async () => panel('recent-notes-heading').querySelector('button')!.click());
  expect(panel('recent-notes-heading').textContent).toContain('Sizing note');
  expect(panel('recent-snippets-heading').textContent).toContain('Snippets are down');
});

it('shows the full error when the topics fail, and Retry loads everything', async () => {
  store.getTopicProgressSummaries.mockRejectedValue(new Error('Topics are down'));
  store.getNotes.mockRejectedValue(new Error('Notes are down'));
  await render();
  expect(host.textContent).toContain('Unable to load Home');
  expect(host.textContent).toContain('Topics are down');
  store.getTopicProgressSummaries.mockResolvedValue([summary]);
  store.getNotes.mockResolvedValue([note]);
  await act(async () => buttons('Retry')[0].click());
  expect(host.textContent).toContain('Cribl');
  expect(host.textContent).toContain('Sizing note');
});

it('offers "New topic" once when there are no topics', async () => {
  store.getTopicProgressSummaries.mockResolvedValue([]);
  await render();
  expect(host.textContent).toContain('No topics available');
  expect(buttons('New topic')).toHaveLength(1);
});
