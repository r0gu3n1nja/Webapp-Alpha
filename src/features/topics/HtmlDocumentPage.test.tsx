// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PageReaderPage } from './PageReaderPage';

const store = vi.hoisted(() => ({
  subscribe: () => () => {},
  getTopic: vi.fn(),
  getPage: vi.fn(),
  getPagesByTopic: vi.fn(),
  getProgress: vi.fn(),
  getNotesByPage: vi.fn(),
  getNotesDrawerOpen: vi.fn(),
  saveLastDocumentId: vi.fn(),
  getHtmlSource: vi.fn(),
  replaceHtmlFile: vi.fn(),
  deletePage: vi.fn(),
  getTopics: vi.fn(),
  getNotes: vi.fn(),
  getSnippets: vi.fn(),
  getWhiteboards: vi.fn(),
}));
const auth = vi.hoisted(() => ({ effectiveViewer: { id: 'o1', name: 'Ada', email: 'a@b.c' }, loading: false }));
const showToast = vi.hoisted(() => vi.fn());
const saveFile = vi.hoisted(() => vi.fn());
vi.mock('../../data/store', () => ({ dataStore: store }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../utils/saveFile', () => ({ saveFile }));
vi.mock('./PageInlineEditor', () => ({ PageInlineEditor: () => <p>EDITOR</p> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

const topic = { id: 't1', ownerId: 'o1', name: 'Cribl', visibility: 'link', shareToken: 'x' };
const page = {
  id: 'p1', topicId: 't1', ownerId: 'o1', title: 'Weekly Report', contentMd: 'SEARCH-TEXT', format: 'html', visibility: 'private', order: 0, updatedAt: '2026-12-01T00:00:00.000Z',
};
const SOURCE = '\uFEFF<title>Old</title>\r\n<script>window.x = 1</script>';

let root: Root;
let main: HTMLElement;

const button = (name: string, from: ParentNode = document) => [...from.querySelectorAll('button')].find((el) => el.textContent === name)!;
const click = (name: string, from?: ParentNode) => act(async () => button(name, from).click());
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((el) => el.textContent);
const choose = async (file: File) => {
  const input = main.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  await act(async () => void (await new Promise((done) => setTimeout(done, 20))));
};

beforeEach(async () => {
  vi.resetAllMocks();
  store.getTopic.mockResolvedValue(topic);
  store.getPage.mockResolvedValue(page);
  store.getPagesByTopic.mockResolvedValue([page]);
  for (const list of [store.getProgress, store.getNotesByPage, store.getTopics, store.getNotes, store.getSnippets, store.getWhiteboards]) {
    list.mockResolvedValue([]);
  }
  store.saveLastDocumentId.mockResolvedValue(undefined);
  main = document.createElement('main');
  main.id = 'main';
  main.tabIndex = -1;
  document.body.append(main);
  root = createRoot(main);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/topics/t1/p1?edit=1']}>
        <Routes>
          <Route path="/" element={<p>LIBRARY</p>} />
          <Route path="/topics/:topicId/:pageId" element={<PageReaderPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  main.remove();
});

it('shows the title and its own actions only: no search text, editor, notes, completion or sharing', () => {
  expect(main.querySelector('h1')?.textContent).toBe('Weekly Report');
  expect(main.innerHTML).not.toContain('SEARCH-TEXT');
  expect(main.textContent).not.toContain('EDITOR');
  expect([...main.querySelectorAll('button')].map((el) => el.textContent)).toEqual(['Criblpages', 'Download file', 'Replace file', 'Delete']);
  expect(main.querySelector('select, iframe')).toBeNull();
  expect(store.saveLastDocumentId).toHaveBeenCalledWith('p1');
});

it('downloads the exact file under a type no browser opens as a page', async () => {
  store.getHtmlSource.mockResolvedValue(SOURCE);
  await click('Download file');
  expect(store.getHtmlSource).toHaveBeenCalledWith(auth.effectiveViewer, 't1', 'p1');
  const [blob, name] = saveFile.mock.calls[0] as [Blob, string];
  expect([blob.type, name]).toEqual(['application/octet-stream', 'weekly-report.html']);
  expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer())).toBe(SOURCE);
});

it('says so when the file is missing', async () => {
  store.getHtmlSource.mockResolvedValue(null);
  await click('Download file');
  expect(alerts()).toEqual(["This document's file could not be found."]);
  expect(saveFile).not.toHaveBeenCalled();
});

it('replaces the file after a confirmation; a failure stays in the dialog', async () => {
  await choose(new File(['x'], 'a.md'));
  expect(alerts()).toEqual(['Only an HTML file can replace this one.']);
  expect(dialog()).toBeNull();

  const source = '<title>New</title><img src="a.png"><p>new</p><p>words</p>';
  await choose(new File([source], 'new.html'));
  expect(alerts()).toEqual([]);
  expect(dialog().textContent).toContain('new.html');
  expect(dialog().textContent).toContain("This file loads images from elsewhere. Those parts won't show.");
  await click('Cancel');
  expect(store.replaceHtmlFile).not.toHaveBeenCalled();

  await choose(new File([source], 'new.html'));
  store.replaceHtmlFile.mockRejectedValueOnce(new Error('No connection'));
  await click('Replace');
  expect(dialog().querySelector('[role="alert"]')?.textContent).toBe('No connection');
  expect(showToast).not.toHaveBeenCalled();
  await click('Replace');
  expect(store.replaceHtmlFile).toHaveBeenLastCalledWith(auth.effectiveViewer, 't1', 'p1', { searchText: 'new words', source });
  expect(dialog()).toBeNull();
  expect(showToast).toHaveBeenCalledWith('File replaced.', 'success');
});

it('deletes after a confirmation, then goes to the library', async () => {
  await click('Delete');
  expect(store.deletePage).not.toHaveBeenCalled();
  store.deletePage.mockRejectedValueOnce(new Error('No connection'));
  await click('Delete document');
  expect(dialog().querySelector('[role="alert"]')?.textContent).toBe('No connection');
  await click('Delete document');
  expect(store.deletePage).toHaveBeenLastCalledWith(auth.effectiveViewer, 't1', 'p1');
  expect(main.textContent).toBe('LIBRARY');
  expect(document.activeElement).toBe(main);
});
