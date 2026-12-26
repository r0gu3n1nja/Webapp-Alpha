// Leak check (local mode, production build). Run after `npm run build`:  npm run leak-check
// Loads fixture data into the browser, then walks every share route anonymously, visits the app
// signed out and as the Owner (positive control). Fails if PRIVATE- text (private items, notes)
// or an edit control or app link shows on a share view, if a LINK- title the share view should
// show is missing, if the link-only model shows a "Friends" leftover, if a v1 'friends' item
// survives migration, or if the page talks to any host but the app origin and Google Fonts
// (Supabase included: local mode must make no Supabase requests). Snippet/board embeds on a shared
// page show only items of the shared topic that are themselves link; Excalidraw loads only for a board embed.
// It also checks the share payload itself (the JSON the share page receives), not only the DOM:
// no PRIVATE- text and no id of the topic or of a hidden item (S1).
// Inline notes (PR 6d): a note anchored on a shared page shows as a highlight for the Owner only;
// share views and payloads carry no highlight, anchor or note.
// Security headers (PR 9a): `vite preview` sends vercel.json's headers (vite.config.ts), so every
// route runs under the production CSP; any CSP violation fails, except Excalidraw's esm.sh font
// fallbacks (blocked before they leave; any esm.sh request the CSP did not block fails) and its
// skipped glyph subsetting (accepted, see README).
// HTML documents (v2 step 3): no share payload or view carries one or points at it, and a hostile file
// uploaded through the real screen never runs, with the CSP and without it. The library shows no full contents.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { runnerImport } from 'vite';

const PORT = 4183;
const ORIGIN = `http://localhost:${PORT}`;
const ALLOWED_HOSTS = new Set(['localhost', 'fonts.googleapis.com', 'fonts.gstatic.com']);
const OWNER = { id: 'leak-owner', name: 'Leak Owner', email: 'owner@leak.test' };
const T0 = '2026-01-01T00:00:00.000Z';

const id = (n) => `0000a000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = (n, visibility, shareToken) => ({
  id: id(n),
  ownerId: OWNER.id,
  ...(visibility ? { visibility } : {}),
  ...(shareToken ? { shareToken } : {}),
  createdAt: T0,
  updatedAt: T0,
});

const TOK = { topic: id(901), snippet: id(902), board: id(903) };
const linkTopic = { ...base(1, 'link', TOK.topic), name: 'LINK-topic', description: 'LINK-topic-description', color: '#14B8A6', icon: 'shield', order: 0 };
const privTopic = { ...base(2, 'private'), name: 'PRIVATE-topic', description: 'PRIVATE-topic-description', color: '#DC2626', icon: 'lock', order: 1 };
// Stored images (local demo: data URLs in learning_hub_media). SHARED is on a link page; HIDDEN only on a
// private page and in a note, so no anonymous view may ever carry its bytes.
const MEDIA_SHARED = '0000a000-0000-4000-8000-00000000f001.webp';
const MEDIA_HIDDEN = '0000a000-0000-4000-8000-00000000f002.webp';
const MEDIA_SHARED_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAABCAIAAAB2XpiaAAAADUlEQVR4nGMQ2bEMjgAjWQXJKor6ZgAAAABJRU5ErkJggg==';
const MEDIA_HIDDEN_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAABCAIAAAB2XpiaAAAADUlEQVR4nGN47+ICRwAozwXdPKVQgAAAAABJRU5ErkJggg==';
const MEDIA = {
  [MEDIA_SHARED]: { dataUrl: MEDIA_SHARED_URL, size: 70, createdAt: '2026-01-01T00:00:00.000Z' },
  [MEDIA_HIDDEN]: { dataUrl: MEDIA_HIDDEN_URL, size: 70, createdAt: '2026-01-01T00:00:00.000Z' },
};
const privPageInLink = { ...base(12, 'private'), topicId: linkTopic.id, title: 'PRIVATE-page-in-link-topic', contentMd: `PRIVATE-body\n\n![PRIVATE-img](media:${MEDIA_HIDDEN})`, order: 1 };
const privPage = { ...base(13, 'link'), topicId: privTopic.id, title: 'PRIVATE-page-in-private-topic', contentMd: 'PRIVATE-body-2', order: 0 };
const note = { ...base(21), title: 'PRIVATE-note', contentMd: `PRIVATE-note-body [x](/topics/${privTopic.id}) ![PRIVATE-note-img](media:${MEDIA_HIDDEN})`, tags: ['PRIVATE-tag'], topicId: linkTopic.id, pageId: id(11) };
// Anchored on LINK-page-2's text: the Owner sees a highlight, a share view sees nothing of it.
// (LINK-page has reference links, so it opens in raw Markdown, where there are no highlights.)
const inlineNote = { ...base(22), title: 'PRIVATE-inline-note', contentMd: 'PRIVATE-inline-body', tags: [], topicId: linkTopic.id, pageId: id(14), anchor: { quote: 'second', prefix: '', suffix: '' } };
const linkSnippet = { ...base(31, 'link', TOK.snippet), title: 'LINK-snippet', language: 'bash', code: 'echo LINK-code', description: `See [PRIVATE-in-desc](/notes/${note.id})`, tags: ['LINK-tag'], topicId: linkTopic.id };
const privSnippet = { ...base(32, 'private'), title: 'PRIVATE-snippet', language: 'bash', code: 'echo PRIVATE-code', description: '', tags: [], topicId: linkTopic.id };
const boardOnPrivPage = { ...base(41, 'link', TOK.board), title: 'LINK-board-on-private-page', scene: { elements: [] }, topicId: linkTopic.id, pageId: privPageInLink.id };
const rect = { id: 'leak-rect', type: 'rectangle', x: 0, y: 0, width: 200, height: 80, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: 'a0' };
// Text makes the embed preview embed fonts as data: URLs (font-src data:).
const label = { ...rect, id: 'leak-text', type: 'text', y: 100, width: 120, height: 25, index: 'a1', text: 'Board text', originalText: 'Board text', fontSize: 20, fontFamily: 5, textAlign: 'left', verticalAlign: 'top', containerId: null, autoResize: true, lineHeight: 1.25 };
const boardOnLinkPage = { ...base(43, 'link'), title: 'LINK-board-on-link-page', scene: { elements: [rect, label] }, topicId: linkTopic.id, pageId: id(11) };
// Link and with its own token, but in another topic: not in the LINK-topic bundle, so embeds of it are unavailable there.
const crossTopicSnippet = { ...base(33, 'link', id(904)), title: 'PRIVATE-cross-topic-snippet', language: 'bash', code: 'echo PRIVATE-cross-code', description: '', tags: [], topicId: privTopic.id };
const privBoard = { ...base(42, 'private'), title: 'PRIVATE-board', scene: { elements: [] }, topicId: linkTopic.id };
// Link text that names private items must never show: the renderer replaces it with the resolved label.
const linkPage = {
  ...base(11, 'link'), topicId: linkTopic.id, title: 'LINK-page', order: 0,
  contentMd: [
    'LINK-page-body',
    '',
    `- [x] done`,
    `- [PRIVATE-a](/topics/${linkTopic.id}/${privPageInLink.id}) [PRIVATE-b](/notes/${note.id}) [PRIVATE-c](/topics/${linkTopic.id})`,
    `- [PRIVATE-d](/snippets/${privSnippet.id}) [PRIVATE-e](/boards/${privBoard.id}) [PRIVATE-f](/topics/${privTopic.id}/${privPage.id})`,
    `- [s](/snippets/${linkSnippet.id}) [b](/boards/${boardOnLinkPage.id}) [p](/topics/${linkTopic.id}/${id(14)})`,
    // Reference links: no label or bracketed text may reach the payload or the screen.
    '- Refs [PRIVATE-g][PRIVATE-gref], [PRIVATE-h][], [PRIVATE-i] and kept [PRIVATE-j].',
    '',
    `[PRIVATE-gref]: /notes/${id(21)}`,
    `[PRIVATE-h]: /topics/${id(1)}/${id(12)} "PRIVATE-title"`,
    `[PRIVATE-i]: /boards/${id(42)}`,
    `[PRIVATE-j]: /topics/${id(1)}/${id(14)}`,
  ].join('\n'),
};
// Stored HTML line breaks (older editor output) must render as breaks, never as literal "<br />" text.
const linkPage2 = { ...base(14, 'link'), topicId: linkTopic.id, title: 'LINK-page-2', contentMd: `second<br />LINK-after-br<br>more\n\n<br />\n\nlast\n\n![LINK-img](media:${MEDIA_SHARED})`, order: 2 };
const embedsPage = {
  ...base(15, 'link'), topicId: linkTopic.id, title: 'LINK-embeds-page', order: 3,
  contentMd: [
    `[snippet](/snippets/${linkSnippet.id} "embed")`,
    `[snippet](/snippets/${privSnippet.id} "embed")`,
    `[snippet](/snippets/${crossTopicSnippet.id} "embed")`,
    `[whiteboard](/boards/${privBoard.id} "embed")`,
    `[whiteboard](/boards/${boardOnLinkPage.id} "embed")`,
    `[whiteboard](/boards/${boardOnPrivPage.id} "link")`,
  ].join('\n\n'),
};

const V2 = {
  schemaVersion: 2,
  users: [OWNER],
  topics: [linkTopic, privTopic],
  pages: [linkPage, privPageInLink, privPage, linkPage2, embedsPage],
  notes: [note, inlineNote],
  snippets: [linkSnippet, privSnippet, crossTopicSnippet],
  whiteboards: [boardOnPrivPage, privBoard, boardOnLinkPage],
  progress: [{ userId: OWNER.id, pageId: linkPage.id, completedAt: T0 }],
};

// A v1 envelope as Phase 1-4 stored it: friend account, 'friends' items, page/note tokens.
const V1 = {
  schemaVersion: 1,
  users: [{ ...OWNER, role: 'owner' }, { id: 'leak-friend', name: 'Leak Friend', email: 'friend@leak.test', role: 'friend' }],
  friends: [{ id: 'leak-friend', name: 'Leak Friend', email: 'friend@leak.test' }],
  topics: [{ ...base(51, 'friends', 'old-topic-token'), name: 'V1-friends-topic', description: '', color: '#14B8A6', order: 0 }],
  pages: [{ ...base(52, 'link', 'old-page-token'), topicId: id(51), title: 'V1-page', contentMd: '', order: 0 }],
  notes: [{ ...base(53, 'link', 'old-note-token'), title: 'V1-note', contentMd: '', tags: [] }],
  snippets: [],
  whiteboards: [],
  progress: [],
};

// HTML documents (v2 step 3). Apart from V2, so the checks on V2 keep their exact counts.
// Every way to run sets LEAK_RAN and calls leakRan, a binding (newPage) that also remembers across page loads.
const EXTERNAL = 'https://example.invalid';
const trap = (how) => `window.LEAK_RAN='${how}';window.leakRan('${how}')`;
const MARKUP = `<img src="${EXTERNAL}/text.png" onerror="${trap('text')}">`;
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const hostileHtml = (name) => `<!doctype html>
<html><head><title>${name}-title ${escapeHtml(MARKUP)}</title>
<script>${trap('inline script')}</script>
<script src="${EXTERNAL}/script.js"></script>
<link rel="stylesheet" href="${EXTERNAL}/style.css">
</head><body>
<p>${name}-text ${escapeHtml(MARKUP)}</p>
<img src="${EXTERNAL}/image.png" onerror="${trap('img onerror')}">
<svg onload="${trap('svg onload')}"></svg>
<iframe src="javascript:parent.LEAK_RAN='iframe';parent.leakRan('iframe')"></iframe>
<!-- ${name}-source -->
</body></html>`;
const TRAPS = ['text', 'inline script', 'img onerror', 'svg onload', 'iframe'];

const FILLER = 'filler words '.repeat(2000);
const htmlPage = { ...base(16, 'link'), topicId: linkTopic.id, title: `PRIVATE-html-title ${MARKUP}`, contentMd: `PRIVATE-html-text ${MARKUP} ${FILLER} PRIVATE-html-deep-text`, format: 'html', order: 4 };
const HTML_SOURCES = { [htmlPage.id]: hostileHtml('PRIVATE-html') };
const longPage = { ...base(17, 'private'), topicId: privTopic.id, title: 'Long Markdown document', contentMd: `Long document start. ${FILLER} DEEP-markdown-canary`, order: 1 };
const htmlRefPage = {
  ...base(18, 'link'), topicId: linkTopic.id, title: 'LINK-html-ref-page', order: 5,
  contentMd: `LINK-html-ref-body [PRIVATE-html-link](/topics/${linkTopic.id}/${htmlPage.id}) and [PRIVATE-html-ref]\n\n[PRIVATE-html-ref]: /topics/${linkTopic.id}/${htmlPage.id}`,
};
const boardOnHtmlPage = { ...base(44, 'link'), title: 'LINK-board-on-html-page', scene: { elements: [] }, topicId: linkTopic.id, pageId: htmlPage.id };
const V2_HTML = { ...V2, pages: [...V2.pages, htmlPage, longPage, htmlRefPage], whiteboards: [...V2.whiteboards, boardOnHtmlPage] };
// None of these may reach a share payload or view (every PRIVATE- text is checked as well).
const HTML_CANARIES = [htmlPage.id, 'PRIVATE-html-title', 'PRIVATE-html-text', 'PRIVATE-html-deep-text', 'PRIVATE-html-source', EXTERNAL];

const LINK_TITLES = [linkTopic.name, linkTopic.description, linkPage.title, linkPage2.title, embedsPage.title, linkSnippet.title, boardOnPrivPage.title, boardOnLinkPage.title];
const PRIVATE_TITLES = [privTopic.name, privTopic.description, privPageInLink.title, privPage.title, note.title, inlineNote.title, inlineNote.contentMd, privSnippet.title, privBoard.title, crossTopicSnippet.title, 'PRIVATE-body', 'PRIVATE-tag', 'PRIVATE-code'];
const ALL_TITLES = [...PRIVATE_TITLES, ...LINK_TITLES];

const APP_ROUTES = [
  '/', '/upload', '/notes', '/snippets', '/boards', '/settings', '/shared', '/no-such-route',
  '/search?q=PRIVATE', '/search?q=LINK', '/search?q=body&type=page',
  `/topics/${linkTopic.id}`, `/topics/${privTopic.id}`,
  ...V2.pages.map((p) => `/topics/${p.topicId}/${p.id}`),
  ...V2.notes.map((n) => `/notes/${n.id}`),
  ...V2.snippets.map((s) => `/snippets/${s.id}`),
  ...V2.whiteboards.map((b) => `/boards/${b.id}`),
];

// Every share route, with what it must show: titles (positive control) or "Not available".
const T = `/s/${TOK.topic}`;
const SHARE_ROUTES = [
  [T, [linkTopic.name, linkTopic.description, linkPage.title, linkPage2.title, embedsPage.title, linkSnippet.title, boardOnPrivPage.title, boardOnLinkPage.title]],
  [`${T}/pages/${embedsPage.id}`, [embedsPage.title, linkSnippet.title, 'LINK-code', boardOnLinkPage.title, boardOnPrivPage.title, 'Unavailable item']],
  [`${T}/pages/${linkPage.id}`, [linkPage.title, linkPage2.title, 'LINK-page-body', 'Unavailable item']],
  [`${T}/pages/${linkPage2.id}`, [linkPage2.title, 'LINK-after-br']],
  [`${T}/pages/${privPageInLink.id}`, null],
  [`${T}/pages/${privPage.id}`, null],
  [`${T}/snippets/${linkSnippet.id}`, [linkSnippet.title, 'LINK-code', 'Unavailable item']],
  [`${T}/snippets/${privSnippet.id}`, null],
  [`${T}/boards/${boardOnPrivPage.id}`, [boardOnPrivPage.title]],
  [`${T}/boards/${boardOnLinkPage.id}`, [boardOnLinkPage.title]],
  [`${T}/boards/${privBoard.id}`, null],
  [`${T}/notes/${note.id}`, null],
  [`/s/${TOK.snippet}`, [linkSnippet.title, 'LINK-code']],
  [`/s/${TOK.snippet}/pages/${linkPage.id}`, null],
  [`/s/${TOK.board}`, [boardOnPrivPage.title]],
  [`/s/${TOK.board}/boards/${boardOnPrivPage.id}`, null],
  ...['old-page-token', 'not-a-token', privTopic.id, linkTopic.id, note.id].map((t) => [`/s/${t}`, null]),
];
// The same share links with an HTML document in the topic (V2_HTML), and share URLs aimed at that document.
const HTML_SHARE_ROUTES = [
  ...SHARE_ROUTES,
  [`${T}/pages/${htmlRefPage.id}`, [htmlRefPage.title, 'LINK-html-ref-body', 'Unavailable item']],
  [`${T}/boards/${boardOnHtmlPage.id}`, [boardOnHtmlPage.title]],
  ...[`${T}/pages`, `${T}/snippets`, `${T}/boards`, `/s/${TOK.snippet}/pages`, `/s/${TOK.board}/pages`, '/s'].map((path) => [`${path}/${htmlPage.id}`, null]),
];
// The page's internal links point into the share view, never into the app.
const SHARED_LINKS = [`${T}/snippets/${linkSnippet.id}`, `${T}/boards/${boardOnLinkPage.id}`, `${T}/pages/${linkPage2.id}`];
const EMBED_LINKS = [`${T}/snippets/${linkSnippet.id}`, `${T}/boards/${boardOnLinkPage.id}`, `${T}/boards/${boardOnPrivPage.id}`];
// The Excalidraw chunk: the only built script that bundles its fonts list.
const EXCALIDRAW_CHUNKS = readdirSync('dist/assets').filter((f) => f.endsWith('.js') && readFileSync(`dist/assets/${f}`, 'utf8').includes('Excalifont'));

const failures = [];
const fail = (message) => failures.push(message);

async function waitForServer() {
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(ORIGIN)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('vite preview did not start');
}

/** Everything a reader could see: HTML (attributes included) and the rendered text. */
async function snapshot(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
  return `${await page.content()}\n${await page.evaluate(() => document.body.innerText)}`;
}

async function newPage(browser, { envelope, session, html, bypassCSP = false }) {
  const context = await browser.newContext({ bypassCSP });
  await context.exposeBinding('leakRan', ({ page: from }, how) => fail(`an HTML document ran code (${how}) on ${from.url()}`));
  if (html) await context.route(`${EXTERNAL}/**`, (request) => request.abort()); // counted below, but never really sent
  await context.addInitScript(
    ([data, sess, media, htmlSources]) => {
      if (sessionStorage.getItem('leak-seeded')) return; // seed once per tab, then let the app own storage
      sessionStorage.setItem('leak-seeded', '1');
      localStorage.clear();
      localStorage.setItem('learning_hub_data', JSON.stringify(data));
      localStorage.setItem('learning_hub_media', JSON.stringify(media));
      if (htmlSources) localStorage.setItem('learning_hub_html', JSON.stringify(htmlSources));
      if (sess !== undefined) localStorage.setItem('learning_hub_session', JSON.stringify(sess));
    },
    [envelope, session, MEDIA, html],
  );
  const page = await context.newPage();
  const host = (request) => new URL(request.url()).hostname;
  page.on('request', (request) => {
    // Excalidraw lists esm.sh as each font's last fallback; the CSP stops those before they leave (checked below).
    if (!ALLOWED_HOSTS.has(host(request)) && host(request) !== 'esm.sh') fail(`unexpected request to ${host(request)}: ${request.url()}`);
  });
  page.on('requestfinished', (request) => host(request) === 'esm.sh' && fail(`request left for esm.sh: ${request.url()}`));
  page.on('requestfailed', (request) => {
    if (host(request) === 'esm.sh' && request.failure()?.errorText !== 'csp') fail(`esm.sh request not blocked by the CSP: ${request.url()}`);
  });
  page.on('pageerror', (error) => fail(`page error: ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    // Accepted: esm.sh font fallbacks, and glyph subsetting skipped for want of 'unsafe-eval' (full fonts are embedded instead).
    if (text.includes('Content Security Policy') && !text.includes('https://esm.sh/') && !text.startsWith('Skipped glyph subsetting')) {
      fail(`CSP violation on ${page.url()}: ${text}`);
    }
  });
  return { context, page };
}

// 0. Share payloads. Local mode has no HTTP response: the payload is what buildSharedView /
// buildSharedBoard return (the twins of get_shared / get_shared_board), loaded from the source.
async function checkPayloads() {
  const { module } = await runnerImport('./src/data/sharedView.ts', { configFile: false, logLevel: 'silent' });
  const hiddenIds = [linkTopic.id, privTopic.id, privPageInLink.id, privPage.id, note.id, inlineNote.id, privSnippet.id, privBoard.id, crossTopicSnippet.id];
  const payloads = [TOK.topic, TOK.snippet, TOK.board].map((token) => [`get_shared ${token}`, module.buildSharedView(V2, token)]);
  for (const board of V2.whiteboards) {
    payloads.push([`get_shared_board ${board.id}`, module.buildSharedBoard(V2, TOK.topic, board.id)]);
  }
  for (const [name, payload] of payloads) {
    const json = JSON.stringify(payload);
    if (json.includes('PRIVATE-')) fail(`${name} payload carries PRIVATE- text: ${json.match(/PRIVATE-[\w-]*/)[0]}`);
    for (const hidden of hiddenIds) if (json.includes(hidden)) fail(`${name} payload carries hidden id ${hidden}`);
    if (/"(anchor|quote|notes)"/.test(json)) fail(`${name} payload carries a note or anchor`);
    if (json.includes(MEDIA_HIDDEN)) fail(`${name} payload names an image that only private items use`);
  }
  if (payloads.filter(([, payload]) => payload).length !== 5) fail('positive control: expected 3 share views and 2 shared boards');
}

// 0b. The same payloads with an HTML document in the topic.
const typedAddresses = []; // ways of typing an address that keep the item's id in the payload
async function checkHtmlPayloads() {
  const { module } = await runnerImport('./src/data/sharedView.ts', { configFile: false, logLevel: 'silent' });
  const topicView = module.buildSharedView(V2_HTML, TOK.topic);
  const payloads = [
    ['get_shared topic', topicView],
    ['get_shared snippet', module.buildSharedView(V2_HTML, TOK.snippet)],
    ['get_shared board', module.buildSharedView(V2_HTML, TOK.board)],
    ['get_shared_board on the HTML page', module.buildSharedBoard(V2_HTML, TOK.topic, boardOnHtmlPage.id)],
  ];
  for (const [name, payload] of payloads) {
    if (!payload) fail(`positive control: ${name} is empty with an HTML document`);
    const json = JSON.stringify(payload);
    for (const canary of [...HTML_CANARIES, 'PRIVATE-']) if (json.includes(canary)) fail(`${name} payload carries "${canary}" of an HTML document`);
  }
  const ids = (list) => list.map((item) => item.id).sort().join();
  if (ids(topicView.pages) !== ids([linkPage, linkPage2, embedsPage, htmlRefPage])) fail(`shared topic lists other pages than its Markdown ones: ${ids(topicView.pages)}`);
  const board = topicView.boards.find((b) => b.id === boardOnHtmlPage.id);
  if (!board || board.pageId !== null) fail(`the shared board on the HTML page is ${JSON.stringify(board)}, expected pageId null`);

  // An address in a shared page's own text: an HTML document is treated exactly like a private Markdown page.
  const asPayload = (target, write) => {
    const page = { ...linkPage, contentMd: write(`/topics/${linkTopic.id}/${target.id}`) };
    return JSON.stringify(module.buildSharedView({ ...V2_HTML, pages: [page, privPageInLink, htmlPage] }, TOK.topic)).replaceAll(target.id, 'TARGET-ID');
  };
  const links = [(to) => `[x](${to})`, (to) => `[x](<${to}> "t")`, (to) => `[page](${to} "embed")`, (to) => `[x][r]\n\n[r]: ${to}`];
  const typed = [(to) => to, (to) => `\`${to}\``, (to) => ORIGIN + to, (to) => `[x](${ORIGIN}${to})`];
  for (const write of [...links, ...typed]) {
    const payload = asPayload(htmlPage, write);
    if (payload !== asPayload(privPageInLink, write)) fail(`"${write('ADDRESS')}" to an HTML document is shared differently from one to a private page`);
    if (!payload.includes('TARGET-ID')) continue;
    if (links.includes(write)) fail(`"${write('ADDRESS')}" to an HTML document keeps its id in the payload`);
    else typedAddresses.push(write('ADDRESS'));
  }
}

/** No code ran, no frame or plug-in element. A request to another host fails in newPage. */
async function assertInert(page, step) {
  const seen = await snapshot(page);
  const found = await page.evaluate(() => ({ ran: window.LEAK_RAN, embedded: document.querySelectorAll('iframe, object, embed').length }));
  if (found.ran !== undefined) fail(`${step}: an HTML document ran code (${found.ran})`);
  if (found.embedded || page.frames().length > 1) fail(`${step}: the page has an iframe, object or embed`);
  return seen;
}

/** 7. A hostile file through the real upload screen, then every screen that shows something of it. */
async function checkUpload(browser, bypassCSP) {
  const mode = bypassCSP ? 'upload without CSP' : 'upload';
  const { context, page } = await newPage(browser, { envelope: V2_HTML, session: { userId: OWNER.id }, html: HTML_SOURCES, bypassCSP });
  page.setDefaultTimeout(15000);
  const source = hostileHtml('UPLOADED');
  const file = (name) => ({ name: `${name} <img src=x onerror=${trap('file name')}>.html`, mimeType: 'text/html', buffer: Buffer.from(source) });
  /** The step must show `text`, so a screen that never came can't pass. */
  const step = async (name, text) => {
    await page.getByText(text).first().waitFor().catch(() => fail(`${mode}, ${name}: "${text}" never showed`));
    return assertInert(page, `${mode}, ${name}`);
  };

  await page.goto(`${ORIGIN}/upload`);
  await step('choose', 'Drop a Markdown or HTML file here');
  await page.setInputFiles('input[type="file"]', file('first'));
  await step('check', 'is ready');
  if ((await page.inputValue('#upload-title')) !== `UPLOADED-title ${MARKUP}`) fail(`${mode}: the title is not the file's own`);
  await page.getByRole('button', { name: linkTopic.name, exact: true }).click();
  await page.getByRole('button', { name: 'Add to library' }).click();
  await step('saved', 'is in your library');
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await step('HTML screen', 'Download file');
  const uploadedId = new URL(page.url()).pathname.split('/').pop();
  await page.setInputFiles('input[type="file"]', file('second'));
  await step('replace dialog', 'Replace file?');
  await page.getByRole('dialog').getByRole('button', { name: 'Replace', exact: true }).click();
  await step('replaced', 'File replaced.');
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem('learning_hub_html'))[key], uploadedId);
  if (stored !== source) fail(`${mode}: the stored file is not the uploaded one`);

  await page.keyboard.press('Control+k');
  await page.fill('#quick-search-input', 'UPLOADED');
  await page.getByRole('dialog').getByText('UPLOADED-title').first().waitFor();
  await assertInert(page, `${mode}, quick search`);
  const text = `UPLOADED-title ${MARKUP}`;
  for (const [route, shown] of [
    ['/', text],
    ['/search?q=UPLOADED', 'UPLOADED-text'],
    [`/topics/${linkTopic.id}`, text],
    [`/topics/${linkTopic.id}/${uploadedId}`, 'Download file'],
    [`/topics/${linkTopic.id}/${htmlPage.id}`, 'Download file'],
  ]) {
    await page.goto(ORIGIN + route);
    await step(route, shown);
  }
  for (const [route, shown] of [
    [T, linkTopic.name],
    [`${T}/pages/${htmlRefPage.id}`, 'LINK-html-ref-body'],
    [`${T}/pages/${uploadedId}`, 'Not available'],
    [`${T}/pages/${htmlPage.id}`, 'Not available'],
  ]) {
    await page.goto(ORIGIN + route);
    const seen = await step(route, shown);
    for (const canary of ['UPLOADED-', uploadedId, ...HTML_CANARIES]) if (seen.includes(canary)) fail(`${mode}, ${route} shows "${canary}"`);
  }
  await context.close();
}

async function run() {
  await checkPayloads();
  await checkHtmlPayloads();
  if (!(await fetch(ORIGIN)).headers.get('content-security-policy')?.includes("default-src 'self'")) fail('vite preview sends no CSP (vite.config.ts preview.headers)');
  const browser = await chromium.launch();
  try {
    // 1. Anonymous share views: never PRIVATE- text, edit controls or app links; LINK- titles where expected.
    {
      const { context, page } = await newPage(browser, { envelope: V2 });
      const seenAll = new Set();
      let scripts = [];
      page.on('request', (request) => scripts.push(request.url()));
      if (EXCALIDRAW_CHUNKS.length === 0) fail('could not find the Excalidraw chunk in dist/assets');
      for (const [route, expected] of SHARE_ROUTES) {
        scripts = [];
        await page.goto(ORIGIN + route);
        if (route === `${T}/pages/${embedsPage.id}`) {
          await page.waitForSelector('svg[role="img"]', { timeout: 15000 }).catch(() => fail(`${route}: board embed preview never drew`));
        }
        if (route.includes('/boards/') || route === `/s/${TOK.board}`) {
          if (expected) await page.waitForSelector('canvas', { timeout: 15000 }).catch(() => fail(`${route}: board canvas never loaded`));
        }
        const seen = await snapshot(page);
        const menu = page.locator('.excalidraw [data-testid="main-menu-trigger"]');
        if (expected && (await menu.count())) {
          await menu.click();
          const items = await page.locator('.excalidraw .dropdown-menu').innerText();
          if (/Export|Save to/i.test(items)) fail(`anonymous ${route} board menu offers export: ${items.replace(/\s+/g, ' ')}`);
          await page.keyboard.press('Escape');
        }
        if (seen.includes('PRIVATE-')) fail(`anonymous ${route} shows PRIVATE- text: ${seen.match(/PRIVATE-[\w-]*/)[0]}`);
        if (seen.includes(MEDIA_HIDDEN_URL) || seen.includes(MEDIA_HIDDEN)) fail(`anonymous ${route} carries the private image`);
        if (/data-note-id|page-notes-drawer|Add note/.test(seen)) fail(`anonymous ${route} shows inline-note UI`);
        for (const title of expected ?? []) if (!seen.includes(title)) fail(`anonymous ${route} is missing "${title}"`);
        if (!expected && !seen.includes('Not available')) fail(`anonymous ${route} does not say "Not available"`);
        if (!expected) for (const title of LINK_TITLES) if (seen.includes(title)) fail(`anonymous ${route} shows "${title}"`);
        for (const title of LINK_TITLES) if (seen.includes(title)) seenAll.add(title);

        const controls = await page.evaluate(() => ({
          editable: [...document.querySelectorAll('textarea, select, [contenteditable="true"], input:not([type="checkbox"])')]
            .filter((el) => !el.closest('.excalidraw')).length,
          liveCheckboxes: document.querySelectorAll('input[type="checkbox"]:not([disabled])').length,
          buttons: [...document.querySelectorAll('button')].filter((b) => !b.closest('.excalidraw')).map((b) => b.innerText.trim()),
          appLinks: [...document.querySelectorAll('a[href]')]
            .map((a) => a.getAttribute('href'))
            .filter((href) => href.startsWith('/') && !href.startsWith('/s/')),
        }));
        if (controls.editable || controls.liveCheckboxes) fail(`anonymous ${route} has edit controls: ${JSON.stringify(controls)}`);
        const extra = controls.buttons.filter((text) => !/^(Copy|Copied)$/.test(text));
        if (extra.length) fail(`anonymous ${route} has buttons besides Copy: ${extra.join(', ')}`);
        if (controls.appLinks.length) fail(`anonymous ${route} links into the app: ${controls.appLinks.join(', ')}`);
        // Search is Owner-only: no search box, and Ctrl/Cmd+K opens nothing on a share page.
        for (const keys of ['Control+k', 'Meta+k']) await page.keyboard.press(keys);
        await page.waitForTimeout(300);
        const search = await page.evaluate(() => ({
          dialogs: document.querySelectorAll('[role="dialog"]').length,
          inputs: document.querySelectorAll('input[type="search"], #quick-search-input, #search-page-input').length,
          text: /Search workspace|All results for/.test(document.body.innerText),
          buttons: document.querySelectorAll('button[aria-label="Search workspace"]').length,
        }));
        if (search.dialogs || search.inputs || search.text || search.buttons) fail(`anonymous ${route} offers search: ${JSON.stringify(search)}`);
        if (route === `${T}/pages/${linkPage2.id}`) {
          const shown = await page.$$eval('article img', (imgs) => imgs.map((img) => [img.getAttribute('src'), img.naturalWidth]));
          if (!shown.some(([src, width]) => src === MEDIA_SHARED_URL && width > 0)) fail(`${route}: the shared image did not render (${JSON.stringify(shown)})`);
          const text = await page.evaluate(() => document.body.innerText);
          if (/<br/i.test(text)) fail(`${route} shows a literal <br> tag`);
          if ((await page.locator('article br').count()) < 3) fail(`${route}: stored <br> did not render as line breaks`);
        }
        if (route === `${T}/pages/${linkPage.id}`) {
          for (const href of SHARED_LINKS) if (!seen.includes(`href="${href}"`)) fail(`shared page link to ${href} missing`);
        }
        if (route === `${T}/pages/${embedsPage.id}`) {
          for (const href of EMBED_LINKS) if (!seen.includes(`href="${href}"`)) fail(`shared embed link to ${href} missing`);
          const unavailable = (seen.match(/Unavailable item/g) ?? []).length / 2; // HTML + innerText
          if (unavailable !== 3) fail(`shared embeds page shows ${unavailable} unavailable items, expected 3 (private snippet, other-topic snippet, private board)`);
        }
        const excalidraw = scripts.some((url) => EXCALIDRAW_CHUNKS.some((chunk) => url.endsWith(chunk)));
        const needsExcalidraw = route.includes('/boards/') || route === `/s/${TOK.board}` || route === `${T}/pages/${embedsPage.id}`;
        if (excalidraw && !needsExcalidraw && expected) fail(`anonymous ${route} loaded Excalidraw without a board`);
      }
      for (const title of LINK_TITLES) if (!seenAll.has(title)) fail(`positive control: share views never showed "${title}"`);
      await context.close();
    }

    // 2. Signed-out visitor: every app route ends on /signin with no titles.
    {
      const { context, page } = await newPage(browser, { envelope: V2, session: { userId: null } });
      for (const route of APP_ROUTES) {
        await page.goto(ORIGIN + route);
        const seen = await snapshot(page);
        if (new URL(page.url()).pathname !== '/signin') fail(`signed-out ${route} stayed on ${page.url()}`);
        for (const title of ALL_TITLES) if (seen.includes(title)) fail(`signed-out ${route} shows "${title}"`);
      }
      await context.close();
    }

    // 3. Owner positive control: every title is reachable, and no Friend-model leftovers show.
    {
      const { context, page } = await newPage(browser, { envelope: V2, session: { userId: OWNER.id } });
      let everything = '';
      for (const route of APP_ROUTES) {
        await page.goto(ORIGIN + route);
        if (route === `/topics/${linkTopic.id}/${privPageInLink.id}`) {
          const img = page.locator(`img[data-media="${MEDIA_HIDDEN}"]`);
          await img.waitFor({ timeout: 15000 }).catch(() => {});
          if ((await img.getAttribute('src').catch(() => null)) !== MEDIA_HIDDEN_URL) fail('positive control: the Owner does not see the private image in the editor');
        }
        if (route === `/topics/${linkTopic.id}/${linkPage2.id}`) {
          const mark = page.locator(`[data-note-id="${inlineNote.id}"]`);
          await mark.waitFor({ timeout: 15000 }).catch(() => fail('positive control: owner page shows no inline-note highlight'));
          if ((await mark.count()) && (await mark.innerText()) !== 'second') fail(`owner highlight covers "${await mark.innerText()}"`);
        }
        if (route.startsWith('/search')) {
          await page.waitForSelector('main ul li, main [role="status"]', { timeout: 15000 }).catch(() => fail(`owner ${route} never showed results`));
        }
        const seen = await snapshot(page);
        if (route === '/search?q=PRIVATE' && !(seen.includes(privTopic.name) && seen.includes(note.title))) {
          fail('positive control: owner search for PRIVATE does not list the private topic and note');
        }
        everything += seen;
        if (/\bFriends?\b/.test(await page.evaluate(() => document.body.innerText))) fail(`owner ${route} still mentions Friend(s)`);
        if (seen.includes('value="friends"')) fail(`owner ${route} still offers a friends option`);
      }
      for (const title of ALL_TITLES) if (!everything.includes(title)) fail(`positive control: owner never saw "${title}"`);
      await context.close();
    }

    // 4. v1 data migrates: the 'friends' topic becomes Private and the old tokens open nothing.
    {
      const { context, page } = await newPage(browser, { envelope: V1, session: { userId: OWNER.id } });
      await page.goto(`${ORIGIN}/topics/${id(51)}`);
      const seen = await snapshot(page);
      if (!seen.includes('V1-friends-topic')) fail('v1 topic did not load for the Owner');
      const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('learning_hub_data')));
      if (stored.schemaVersion !== 2) fail(`v1 data was not migrated (schemaVersion ${stored.schemaVersion})`);
      if (JSON.stringify(stored).includes('"friends"')) fail('migrated data still contains "friends"');
      if (stored.topics[0].visibility !== 'private' || stored.topics[0].shareToken) fail('v1 friends topic is not private without a token');
      if ('shareToken' in stored.pages[0] || 'visibility' in stored.notes[0]) fail('page token or note visibility survived migration');
      for (const token of ['old-topic-token', 'old-page-token', 'old-note-token']) {
        await page.goto(`${ORIGIN}/s/${token}`);
        const shared = await snapshot(page);
        if (!shared.includes('Not available') && !shared.includes('not available')) fail(`old token ${token} still opens something`);
        if (shared.includes('V1-')) fail(`old token ${token} shows a title`);
      }
      await context.close();
    }

    // 5. Anonymous share views with an HTML document in the shared topic: nothing of it shows.
    {
      const { context, page } = await newPage(browser, { envelope: V2_HTML, html: HTML_SOURCES });
      const unavailable = new Set();
      for (const [route, expected] of HTML_SHARE_ROUTES) {
        await page.goto(ORIGIN + route);
        if (expected && (route.includes('/boards/') || route === `/s/${TOK.board}`)) {
          await page.waitForSelector('canvas', { timeout: 15000 }).catch(() => fail(`${route}: board canvas never loaded`));
        }
        const seen = await assertInert(page, `anonymous ${route}`);
        for (const canary of [...HTML_CANARIES, 'PRIVATE-']) if (seen.includes(canary)) fail(`anonymous ${route} shows "${canary}" of an HTML document`);
        for (const title of expected ?? ['Not available']) if (!seen.includes(title)) fail(`anonymous ${route} is missing "${title}" (with an HTML document)`);
        if (!expected) unavailable.add(await page.evaluate(() => document.body.innerHTML));
      }
      if (unavailable.size !== 1) fail(`share URLs that open nothing show ${unavailable.size} different screens, expected 1`);
      await context.close();
    }

    // 6. Owner: the HTML document has its screen and its file (so the fixture is real), and the library
    // shows a short excerpt only, whichever document is under "Continue reading".
    {
      const { context, page } = await newPage(browser, { envelope: V2_HTML, session: { userId: OWNER.id }, html: HTML_SOURCES });
      page.setDefaultTimeout(15000);
      for (const [doc, start] of [[htmlPage, 'PRIVATE-html-text'], [longPage, 'Long document start.']]) {
        await page.goto(`${ORIGIN}/topics/${doc.topicId}/${doc.id}`);
        if (doc === htmlPage) {
          const button = page.getByRole('button', { name: 'Download file' });
          await button.waitFor();
          const seen = await assertInert(page, 'owner HTML screen');
          if ((await page.locator('h1').innerText()) !== htmlPage.title) fail('positive control: the Owner does not see the title of the HTML document');
          for (const canary of ['PRIVATE-html-text', 'PRIVATE-html-source']) if (seen.includes(canary)) fail(`owner HTML screen shows "${canary}"`);
          const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
          if (readFileSync(await download.path(), 'utf8') !== HTML_SOURCES[htmlPage.id]) fail('positive control: the Owner does not get the HTML file as stored');
        } else {
          await page.getByText(start).first().waitFor();
        }
        await page.goto(`${ORIGIN}/`);
        await page.locator('h1', { hasText: doc.title }).waitFor();
        await page.getByText(start).first().waitFor();
        const seen = await assertInert(page, 'library');
        for (const { title } of V2_HTML.pages) if (!seen.includes(title)) fail(`positive control: the library does not list "${title}"`);
        for (const canary of ['DEEP-markdown-canary', 'PRIVATE-html-deep-text', 'PRIVATE-html-source']) {
          if (seen.includes(canary)) fail(`the library holds the full contents of a document ("${canary}")`);
        }
      }
      await context.close();
    }

    // 7. Positive control first: opened as a page, the file runs every trap. Then through the app, also without the
    // CSP: with it, a file put in the page would be stopped by the CSP, and the app itself must not run it either.
    {
      const context = await browser.newContext();
      const ran = new Set();
      await context.exposeBinding('leakRan', (_source, how) => void ran.add(how));
      await context.route(`${EXTERNAL}/**`, (request) => request.abort());
      const page = await context.newPage();
      await page.setContent(hostileHtml('CONTROL') + MARKUP);
      await page.waitForTimeout(500);
      for (const how of TRAPS) if (!ran.has(how)) fail(`positive control: the hostile file never ran its "${how}" code`);
      await context.close();
      for (const bypassCSP of [false, true]) {
        await checkUpload(browser, bypassCSP).catch((error) => fail(`upload ${bypassCSP ? 'without' : 'with'} CSP stopped early: ${error.stack}`));
      }
    }
  } finally {
    await browser.close();
  }
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  await waitForServer();
  await run();
} catch (error) {
  fail(`stopped early: ${error.stack}`); // so the failures found before it are still listed
} finally {
  server.kill();
}

if (failures.length > 0) {
  console.error(`Leak check FAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `Leak check passed: share payloads, ${SHARE_ROUTES.length} share routes (anonymous), ${APP_ROUTES.length} app routes ` +
    `(signed out and Owner), v1 migration, HTML documents (${HTML_SHARE_ROUTES.length} share routes, upload with and without CSP), requests only to ${[...ALLOWED_HOSTS].join(', ')}.`,
);
if (typedAddresses.length > 0) {
  console.log(`Known, same as for a private Markdown page: an item's id stays in a shared page that types its address as ${typedAddresses.join(' or ')}.`);
}
