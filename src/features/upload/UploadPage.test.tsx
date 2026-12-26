// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UploadPage } from './UploadPage';

const store = vi.hoisted(() => ({
  subscribe: vi.fn(),
  getTopics: vi.fn(),
  createTopic: vi.fn(),
  createPage: vi.fn(),
  createHtmlPage: vi.fn(),
}));
const auth = vi.hoisted(() => ({ effectiveViewer: { id: 'o1', name: 'Ada', email: 'a@b.c' } }));
vi.mock('../../data/store', () => ({ dataStore: store }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MD = '\uFEFF# My *notes*\r\n\r\nText  \r\n';
const md = () => new File([MD], 'notes.md');
const HTML = '<title>Report</title><script src="https://x.y/a.js"></script><p>Hello</p><p>there</p>';
const topics = [{ id: 't1', name: 'Cribl' }, { id: 't2', name: 'Splunk' }];

const scrolled = vi.fn(function (this: Element) {});
let root: Root;
let host: HTMLDivElement;
let notify: () => void;

const render = (path = '/upload') =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <UploadPage />
        <Link to="/upload">Top bar</Link>
        <Address />
      </MemoryRouter>,
    ),
  );
function Address() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));
const fileInput = () => host.querySelector<HTMLInputElement>('input[type="file"]')!;
const choose = async (...files: File[]) => {
  Object.defineProperty(fileInput(), 'files', { value: files, configurable: true });
  await act(async () => fileInput().dispatchEvent(new Event('change', { bubbles: true })));
  await settle();
};
const dragEvent = (type: string, files: File[]) =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { files, types: ['Files'], dropEffect: 'copy' } });
const area = () => fileInput().parentElement!;
const drop = async (...files: File[]) => {
  await act(async () => void area().dispatchEvent(dragEvent('drop', files)));
  await settle();
};
const button = (name: string) => [...document.querySelectorAll('button')].find((el) => el.textContent === name)!;
const click = (name: string) => act(async () => button(name).click());
const titleInput = () => host.querySelector<HTMLInputElement>('#upload-title')!;
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const h1 = () => host.querySelector('h1')!;
const alerts = () => [...host.querySelectorAll('[role="alert"]')].map((el) => el.textContent);
const pressed = () => [...host.querySelectorAll('[aria-pressed="true"]')].map((el) => el.textContent);
const cover = () => host.querySelector('form svg')!.outerHTML;

beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = scrolled; // jsdom has none
  store.subscribe.mockImplementation((listener: () => void) => {
    notify = listener;
    return () => {};
  });
  store.getTopics.mockResolvedValue(topics);
  const save = async (_viewer: unknown, input: { topicId: string; title: string }) => ({ id: 'p1', ...input });
  store.createPage.mockImplementation(save);
  store.createHtmlPage.mockImplementation(save);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it.each([['choosing', choose], ['dropping', drop]])('%s a file opens the check step with its title, and focuses it', async (_name, add) => {
  await render();
  expect(document.activeElement).toBe(document.body);
  await add(md());
  expect(h1().textContent).toBe('notes.md is ready');
  expect(document.activeElement).toBe(h1());
  expect(titleInput().value).toBe('My notes');
  expect(pressed()).toEqual([]);
});

it('opens the file dialog from the button', async () => {
  await render();
  const opened = vi.spyOn(fileInput(), 'click');
  await click('Choose a file');
  expect(opened).toHaveBeenCalledOnce();
  expect(fileInput().accept).toBe('.md,.markdown,.html,.htm');
});

it.each([['choosing', choose], ['dropping', drop]])('%s two files or a wrong one gives a message and stays', async (_name, add) => {
  await render();
  await add(md(), md());
  expect(alerts()).toEqual(['Add one file at a time.']);
  await add(new File(['x'], 'a.pdf'));
  expect(alerts()).toEqual(['Only Markdown or HTML files can be added.']);
  expect(h1().textContent).toBe('Add a document');
  await add(md());
  expect(alerts()).toEqual([]);
});

it('clears the input, so the same file can be chosen twice', async () => {
  await render();
  const cleared = vi.spyOn(fileInput(), 'value', 'set');
  await choose(new File(['x'], 'a.pdf'));
  expect(cleared).toHaveBeenCalledWith('');
});

it('shows the drag, and keeps the browser from opening a file dropped elsewhere', async () => {
  await render();
  const before = area().className;
  await act(async () => void area().dispatchEvent(dragEvent('dragover', [])));
  expect(area().className).not.toBe(before);
  await act(async () => void area().dispatchEvent(dragEvent('dragleave', [])));
  expect(area().className).toBe(before);
  for (const kind of ['dragover', 'drop']) {
    const outside = dragEvent(kind, [md()]);
    document.body.dispatchEvent(outside);
    expect(outside.defaultPrevented).toBe(true);
  }
  await settle();
  expect(h1().textContent).toBe('Add a document');
  await act(async () => root.render(null));
  const later = dragEvent('drop', [md()]);
  document.body.dispatchEvent(later);
  expect(later.defaultPrevented).toBe(false);
});

it('saves Markdown exactly as it is, private, into the topic from the address', async () => {
  await render('/upload?topic=t2');
  await choose(md());
  expect(pressed()).toEqual(['Splunk']);
  await type(titleInput(), 'Better title');
  await click('Add to library');
  expect(store.createPage.mock.calls).toEqual([
    [auth.effectiveViewer, { topicId: 't2', title: 'Better title', contentMd: MD, visibility: 'private', cover: expect.stringMatching(/^[a-z]+-[1-6]$/) }],
  ]);
  expect(store.createHtmlPage).not.toHaveBeenCalled();
  expect(h1().textContent).toBe('Better title is in your library');
  expect(document.activeElement).toBe(h1());
  expect(host.textContent).toContain('Only you can open it.');
  expect([...host.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]).slice(0, 2)).toEqual([
    ['Open', '/topics/t2/p1'],
    ['Back to library', '/'],
  ]);
  await click('Add another');
  expect(h1().textContent).toBe('Add a document');
  expect(host.querySelector('output')?.textContent).toBe('/upload?topic=t2');
});

it('saves HTML with its file and search text, after a warning', async () => {
  await render();
  await choose(new File([HTML], 'report.html'));
  expect(host.textContent).toContain("This file loads scripts from elsewhere. Those parts won't show.");
  await click('Cribl');
  await click('Add to library');
  expect(store.createHtmlPage.mock.calls).toEqual([
    [auth.effectiveViewer, { topicId: 't1', title: 'Report', source: HTML, searchText: 'Hello there', cover: expect.any(String) }],
  ]);
  expect(store.createPage).not.toHaveBeenCalled();
  expect(document.querySelector('iframe, script')).toBeNull();
});

it('asks for a topic, and moves the focus there', async () => {
  await render('/upload?topic=gone');
  await choose(md());
  expect(pressed()).toEqual([]);
  await click('Add to library');
  expect(alerts()).toEqual(['Choose a topic.']);
  expect(document.activeElement?.textContent).toBe('Cribl');
  expect(store.createPage).not.toHaveBeenCalled();
  await click('Splunk');
  expect(alerts()).toEqual([]);
  expect(pressed()).toEqual(['Splunk']);
});

it('asks for a title', async () => {
  await render('/upload?topic=t1');
  await choose(md());
  await type(titleInput(), '  ');
  await click('Add to library');
  expect(alerts()).toEqual(['Enter a title.']);
  expect(document.activeElement).toBe(titleInput());
  expect(store.createPage).not.toHaveBeenCalled();
  await type(titleInput(), '   ');
  expect(alerts()).toEqual(['Enter a title.']);
  await type(titleInput(), 'N');
  expect(alerts()).toEqual([]);
  expect(titleInput().getAttribute('aria-invalid')).toBe('false');
});

it('chooses a new topic once it is created', async () => {
  await render('/upload?topic=t1');
  await choose(md());
  await click('New topic');
  const created = { id: 't3', name: 'Kafka' };
  store.createTopic.mockResolvedValue(created);
  store.getTopics.mockResolvedValue([...topics, created]);
  await type(document.querySelector<HTMLInputElement>('#topic-name')!, 'Kafka');
  await click('Create topic');
  await act(async () => notify()); // the store does this on every write
  expect(pressed()).toEqual(['Kafka']);
  expect(store.createPage).not.toHaveBeenCalled();
});

it('keeps everything when saving fails, and saves on the next try', async () => {
  await render();
  await choose(md());
  await type(titleInput(), 'Mine');
  await click('Cribl');
  const first = cover();
  await click('Try another cover');
  const chosen = cover();
  expect(chosen).not.toBe(first);
  store.createPage.mockRejectedValueOnce(new Error('No connection'));
  await click('Add to library');
  expect(alerts()).toEqual(['No connection']);
  expect([h1().textContent, titleInput().value, pressed(), cover()]).toEqual(['notes.md is ready', 'Mine', ['Cribl'], chosen]);
  expect(document.activeElement).toBe(button('Add to library'));
  await click('Add to library');
  expect(h1().textContent).toBe('Mine is in your library');
  expect(store.createPage.mock.calls[1]).toEqual(store.createPage.mock.calls[0]);
});

it('brings the message and the button into view after every failed save, the same message included', async () => {
  await render('/upload?topic=t1');
  await choose(md());
  store.createPage.mockRejectedValue(new Error('Full'));
  for (let i = 0; i < 2; i += 1) {
    scrolled.mockClear();
    await click('Add to library');
    expect(scrolled.mock.contexts).toEqual([host.querySelector('[role="alert"]'), button('Add to library')]);
    expect(document.activeElement).toBe(button('Add to library'));
  }
});

it('saves once on a double click, with the buttons disabled meanwhile', async () => {
  let finish = () => {};
  store.createPage.mockImplementation((_viewer, input) => new Promise((done) => (finish = () => done({ id: 'p1', ...input }))));
  await render('/upload?topic=t1');
  await choose(md());
  await act(async () => {
    const save = button('Add to library');
    save.click();
    save.click();
  });
  expect(store.createPage).toHaveBeenCalledOnce();
  expect([...host.querySelectorAll('form button')].every((el) => el.matches(':disabled'))).toBe(true);
  await act(async () => finish());
  expect(h1().textContent).toBe('My notes is in your library');
});

it('goes back to the picker, and starts again from the top bar', async () => {
  await render('/upload?topic=t1');
  await choose(md());
  await click('Choose another file');
  expect(h1().textContent).toBe('Add a document');
  expect(document.activeElement).toBe(h1());
  await choose(md());
  await act(async () => [...host.querySelectorAll('a')].find((a) => a.textContent === 'Top bar')!.click());
  expect(h1().textContent).toBe('Add a document');
});
