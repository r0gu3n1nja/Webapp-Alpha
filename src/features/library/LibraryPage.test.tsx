// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LibraryPage } from './LibraryPage';

// Only what the library may use: a call to getNotes, getPagesByTopic and the like would throw.
const store = vi.hoisted(() => ({
  subscribe: vi.fn(),
  getTopics: vi.fn(),
  getLibrary: vi.fn(),
  getLastDocumentId: vi.fn(),
  getPage: vi.fn(),
  createTopic: vi.fn(),
}));
const auth = vi.hoisted(() => ({ effectiveViewer: { id: 'o1', name: 'Ada', email: 'a@b.c' } }));
vi.mock('../../data/store', () => ({ dataStore: store }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cribl = { id: 't1', name: 'Cribl', visibility: 'private' };
const splunk = { id: 't2', name: 'Splunk', visibility: 'link' };
const doc = (id: string, topicId: string, extra = {}) => ({
  id, topicId, title: `Doc ${id}`, visibility: 'link', format: 'markdown', order: 0, updatedAt: '2026-12-01T00:00:00.000Z', ...extra,
});
const newest = doc('d3', 't2');
const documents = [newest, doc('d2', 't2', { format: 'html' }), doc('d1', 't1')];

let root: Root;
let host: HTMLDivElement;
let goBack: () => void;
let notify: () => void;

function Address() {
  const navigate = useNavigate();
  goBack = () => void navigate(-1);
  return <output>{useLocation().search}</output>;
}

const render = (path = '/') =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <LibraryPage />
        <Address />
      </MemoryRouter>,
    ),
  );
const button = (name: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent === name);
const click = (name: string) => act(async () => button(name)[0].click());
const cards = () => [...host.querySelectorAll('li a')].map((a) => [a.getAttribute('href'), a.querySelector('h3')?.textContent, a.querySelector('p')?.textContent]);
const titles = () => cards().map(([, title]) => title);
const link = (name: string) => [...host.querySelectorAll('a')].find((a) => a.textContent === name)?.getAttribute('href');
const pressed = () => [...host.querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent);
const h1 = () => [...host.querySelectorAll('h1')].map((h) => h.textContent);
const address = () => host.querySelector('output')?.textContent;

beforeEach(() => {
  vi.resetAllMocks();
  store.subscribe.mockImplementation((listener: () => void) => {
    notify = listener;
    return () => {};
  });
  store.getTopics.mockResolvedValue([cribl, splunk]);
  store.getLibrary.mockResolvedValue(documents);
  store.getLastDocumentId.mockResolvedValue(null);
  store.getPage.mockResolvedValue({ ...newest, contentMd: '# Doc d3\n\nThe **first** words.' });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('lists every document with topic, format and "shared" only when friends can open it', async () => {
  await render();
  expect(cards()).toEqual([
    ['/topics/t2/d3', 'Doc d3', 'Splunk, Markdown, shared'],
    ['/topics/t2/d2', 'Doc d2', 'Splunk, HTML'],
    ['/topics/t1/d1', 'Doc d1', 'Cribl, Markdown'],
  ]);
});

it('filters by the topic in the address; Back returns and Continue reading stays', async () => {
  await render();
  await click('Cribl');
  expect(address()).toBe('?topic=t1');
  expect(titles()).toEqual(['Doc d1']);
  expect(pressed()).toEqual(['Cribl']);
  expect(link('Open Cribl topic page')).toBe('/topics/t1');
  expect(h1()).toEqual(['Doc d3']);
  await act(async () => goBack());
  expect(titles()).toHaveLength(3);
  expect(pressed()).toEqual(['All']);
  await click('Splunk');
  await click('All');
  expect(address()).toBe('');
});

it('shows All for an unknown topic', async () => {
  await render('/?topic=gone');
  expect(titles()).toHaveLength(3);
  expect(pressed()).toEqual(['All']);
});

it('continues with the newest document, reading the text of that one only and once', async () => {
  await render();
  expect(h1()).toEqual(['Doc d3']);
  expect(host.textContent).toContain('The first words.');
  await click('Cribl');
  await act(async () => notify());
  expect(store.getPage.mock.calls).toEqual([[auth.effectiveViewer, 't2', 'd3']]);
});

it('continues with the last opened document while it is still in the library', async () => {
  store.getLastDocumentId.mockResolvedValue('d1');
  await render();
  expect(h1()).toEqual(['Doc d1']);
  expect(link('Open Doc d1')).toBe('/topics/t1/d1');
  expect(store.getPage.mock.calls).toEqual([[auth.effectiveViewer, 't1', 'd1']]);
});

it('falls back to the newest when the last opened document is gone or unknown', async () => {
  store.getLastDocumentId.mockResolvedValue('deleted');
  await render();
  expect(h1()).toEqual(['Doc d3']);
});

it('keeps everything else when the text or the last opened id cannot be read', async () => {
  store.getPage.mockRejectedValue(new Error('Text is down'));
  store.getLastDocumentId.mockRejectedValue(new Error('No storage'));
  await render();
  expect(h1()).toEqual(['Doc d3']);
  expect(titles()).toHaveLength(3);
  expect(host.textContent).not.toContain('is down');
});

it('offers Upload and "New topic" once in an empty library, without Continue reading', async () => {
  store.getTopics.mockResolvedValue([]);
  store.getLibrary.mockResolvedValue([]);
  await render();
  expect(host.textContent).toContain('Your library is empty');
  expect(host.textContent).not.toContain('Continue reading');
  expect(h1()).toEqual(['Library']);
  expect(link('Upload')).toBe('/upload');
  expect(button('New topic')).toHaveLength(1);
  expect(store.getPage).not.toHaveBeenCalled();
});

it('offers Upload into an empty topic, and its topic page', async () => {
  store.getLibrary.mockResolvedValue([newest]);
  await render('/?topic=t1');
  expect(host.textContent).toContain('No documents in this topic yet');
  expect(link('Upload')).toBe('/upload?topic=t1');
  expect(link('Open Cribl topic page')).toBe('/topics/t1');
});

it('shows the error, and Retry loads the library', async () => {
  store.getLibrary.mockRejectedValue(new Error('Library is down'));
  await render();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Library is down');
  expect(h1()).toEqual(['Library']);
  store.getLibrary.mockResolvedValue(documents);
  await click('Retry');
  expect(titles()).toHaveLength(3);
});

it('selects a new topic once it is created', async () => {
  await render();
  await click('New topic');
  const created = { id: 't3', name: 'Kafka', visibility: 'private' };
  store.createTopic.mockResolvedValue(created);
  store.getTopics.mockResolvedValue([cribl, splunk, created]);
  const input = document.querySelector<HTMLInputElement>('#topic-name')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Kafka');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('Create topic');
  await act(async () => notify()); // the store does this on every write
  expect(address()).toBe('?topic=t3');
  expect(pressed()).toEqual(['Kafka']);
});
