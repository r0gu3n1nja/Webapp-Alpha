// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { TopicOverviewPage } from './TopicOverviewPage';

const store = vi.hoisted(() => ({ subscribe: () => () => {}, getTopic: vi.fn(), getPagesByTopic: vi.fn(), getProgress: vi.fn() }));
const auth = vi.hoisted(() => ({ effectiveViewer: { id: 'o1', name: 'Ada', email: 'a@b.c' }, loading: false }));
vi.mock('../../data/store', () => ({ dataStore: store }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('leaves HTML documents out of the progress and marks them HTML', async () => {
  const base = { ownerId: 'o1', topicId: 't1', visibility: 'private', updatedAt: '2026-12-01T00:00:00.000Z' };
  store.getTopic.mockResolvedValue({ ...base, id: 't1', name: 'Cribl', description: '', color: '#14B8A6' });
  store.getPagesByTopic.mockResolvedValue([
    { ...base, id: 'p1', title: 'Written', format: 'markdown' },
    { ...base, id: 'p2', title: 'Uploaded', format: 'html' },
  ]);
  store.getProgress.mockResolvedValue([{ userId: 'o1', pageId: 'p1' }]);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/topics/t1']}>
        <Routes>
          <Route path="/topics/:topicId" element={<TopicOverviewPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  const [written, uploaded] = host.querySelectorAll('li');
  expect(host.textContent).toContain('1 of 1 page completed');
  expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('100');
  expect(written.querySelector('[aria-label="Completed"]')).not.toBeNull();
  expect(written.textContent).not.toContain('HTML');
  expect(uploaded.querySelector('[aria-label*="ompleted"]')).toBeNull();
  expect(uploaded.textContent).toContain('HTML');
  expect(host.querySelector('a[href="/upload?topic=t1"]')?.textContent).toBe('Upload');
  await act(async () => root.unmount());
  host.remove();
});
