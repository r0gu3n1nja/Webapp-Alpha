// HTTP-level check that RLS and grants hold through the Supabase Data API.
// LOCAL STACK ONLY: run after `psql -f supabase/api-check/fixture.sql`.
//   SUPABASE_URL=<local API_URL> SUPABASE_ANON_KEY=<local ANON_KEY> node --test supabase/api-check/api-check.mjs
// No dependencies: Node's fetch, node:test and node:assert.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
assert.ok(url && anonKey, 'Set SUPABASE_URL and SUPABASE_ANON_KEY to the local stack values.');
// The fixture's password users exist only locally; refuse any other host.
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), `Refusing to run against ${url}: local stack only.`);

const TABLES = ['topics', 'pages', 'notes', 'snippets', 'whiteboards', 'progress', 'page_html'];
const MARKER = 'PRIVATE-';
const HTML_PAGE = 'b0000000-0000-0000-0000-0000000000a3';

async function signIn(email, password) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  assert.equal(res.status, 200, `sign-in ${email}: ${JSON.stringify(body)}`);
  return body.access_token;
}

async function api(path, { token = anonKey, method = 'GET', body } = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null };
}

const owner = await signIn('owner@test.local', 'local-only-owner-password');
const stranger = await signIn('stranger@test.local', 'local-only-stranger-password');

test('anon cannot read any table', async () => {
  for (const table of [...TABLES, 'app_owner']) {
    const res = await api(`${table}?select=*`);
    assert.ok(res.status === 401 || res.status === 403, `${table}: status ${res.status}`);
    assert.equal(res.json?.code, '42501', `${table}: ${res.text}`);
  }
});

test('anon cannot write', async () => {
  const res = await api('topics', { method: 'POST', body: { name: 'x', color: '#000000' } });
  assert.equal(res.json?.code, '42501', res.text);
  const html = await api('page_html', { method: 'POST', body: { page_id: HTML_PAGE, source: 'x' } });
  assert.equal(html.json?.code, '42501', html.text);
});

test('save_html_page is refused for anon and the stranger', async () => {
  const page = { id: 'b0000000-0000-0000-0000-0000000000f1', topic_id: 'a0000000-0000-0000-0000-00000000000a', title: 'x', content_md: 'x' };
  for (const token of [anonKey, stranger]) {
    const create = await api('rpc/save_html_page', { token, method: 'POST', body: { p_page: page, p_source: 'x', p_replace: false } });
    assert.equal(create.json?.code, '42501', create.text);
  }
  const replace = { p_page: { id: HTML_PAGE, content_md: 'hacked' }, p_source: 'hacked', p_replace: true };
  const anon = await api('rpc/save_html_page', { method: 'POST', body: replace });
  assert.equal(anon.json?.code, '42501', anon.text);
  // The Owner's page is invisible to the stranger, so there is nothing to replace.
  const res = await api('rpc/save_html_page', { token: stranger, method: 'POST', body: replace });
  assert.equal(res.json?.code, 'P0002', res.text);
});

test('anon cannot call is_owner', async () => {
  const res = await api('rpc/is_owner', { method: 'POST', body: {} });
  assert.equal(res.json?.code, '42501', res.text);
});

test('signed-in stranger reads nothing and cannot write', async () => {
  for (const table of TABLES) {
    const res = await api(`${table}?select=*`, { token: stranger });
    assert.equal(res.status, 200, `${table}: ${res.text}`);
    assert.deepEqual(res.json, [], `${table} leaked rows`);
  }
  const app = await api('app_owner?select=*', { token: stranger });
  assert.equal(app.json?.code, '42501', app.text);

  const insert = await api('topics', { token: stranger, method: 'POST', body: { name: 'x', color: '#000000' } });
  assert.equal(insert.json?.code, '42501', insert.text);

  const htmlInsert = await api('page_html', { token: stranger, method: 'POST', body: { page_id: HTML_PAGE, source: 'x' } });
  assert.equal(htmlInsert.json?.code, '42501', htmlInsert.text);

  const patch = await api('topics?id=eq.a0000000-0000-0000-0000-00000000000a', {
    token: stranger, method: 'PATCH', body: { name: 'hacked' },
  });
  assert.deepEqual(patch.json, [], patch.text);

  const del = await api('notes?id=not.is.null', { token: stranger, method: 'DELETE' });
  assert.ok(del.status < 300 && (del.json === null || del.json.length === 0), del.text);

  const isOwner = await api('rpc/is_owner', { token: stranger, method: 'POST', body: {} });
  assert.equal(isOwner.json, false);
});

test('owner reads everything (positive control) and the stranger changed nothing', async () => {
  const counts = {};
  for (const table of TABLES) {
    const res = await api(`${table}?select=*`, { token: owner });
    assert.equal(res.status, 200, `${table}: ${res.text}`);
    counts[table] = res.json.length;
  }
  assert.deepEqual(counts, { topics: 2, pages: 3, notes: 1, snippets: 2, whiteboards: 2, progress: 1, page_html: 1 });

  const topic = await api('topics?id=eq.a0000000-0000-0000-0000-00000000000a&select=name', { token: owner });
  assert.equal(topic.json[0].name, 'Shared topic');
  const note = await api('notes?select=anchor', { token: owner });
  assert.equal(note.json[0].anchor.quote, 'Shared body');
  const html = await api('page_html?select=page_id,source', { token: owner });
  assert.deepEqual(html.json, [{ page_id: HTML_PAGE, source: '<p>PRIVATE-html-source</p>' }]);

  const isOwner = await api('rpc/is_owner', { token: owner, method: 'POST', body: {} });
  assert.equal(isOwner.json, true);
});

test('anon share link returns the shared topic without private items', async () => {
  const tokenRow = await api('topics?id=eq.a0000000-0000-0000-0000-00000000000a&select=share_token', { token: owner });
  const shareToken = tokenRow.json[0].share_token;
  assert.ok(shareToken);

  const res = await api('rpc/get_shared', { method: 'POST', body: { p_token: shareToken } });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.kind, 'topic');
  assert.deepEqual(res.json.pages.map((p) => p.title), ['Shared page']);
  assert.deepEqual(res.json.snippets.map((s) => s.title), ['Shared snippet']);
  assert.deepEqual(res.json.boards.map((b) => [b.title, b.pageId]), [['Shared board', null]]);
  // The raw response body, not only parsed fields: no link text, link title or id of a hidden item (S1).
  assert.ok(!res.text.includes(MARKER), `private marker leaked: ${res.text}`);
  assert.equal(
    res.json.pages[0].contentMd,
    'Shared body [Unavailable item](/topics/unavailable/unavailable) [Unavailable item](/notes/unavailable) ' +
      '[Unavailable item](/topics/unavailable) [link](/topics/shared/b0000000-0000-0000-0000-0000000000a1)',
  );
  assert.equal(res.json.snippets[0].description, 'See [Unavailable item](/notes/unavailable)');
  for (const hiddenId of [
    'a0000000-0000-0000-0000-00000000000a', // the topic's own id
    'a0000000-0000-0000-0000-00000000000b',
    'b0000000-0000-0000-0000-0000000000a2',
    HTML_PAGE,
    'c0000000-0000-0000-0000-0000000000a1',
  ]) {
    assert.ok(!res.text.includes(hiddenId), `hidden id ${hiddenId} in the response body`);
  }
  assert.ok(!res.text.includes('11111111-1111-1111-1111-111111111111'), 'owner id leaked');
  assert.ok(!res.text.includes(shareToken), 'share token echoed');

  const junk = await api('rpc/get_shared', { method: 'POST', body: { p_token: 'not-a-token' } });
  assert.equal(junk.status, 200, junk.text);
  assert.equal(junk.json, null);
});

// ---------- Storage (PR 7): bucket `media` ----------

async function storage(path, { token = anonKey, method = 'GET', body, type, headers = {} } = {}) {
  const res = await fetch(`${url}/storage/v1/${path}`, {
    method,
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, ...(type && { 'Content-Type': type }), ...headers },
    body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body,
  });
  const text = await res.text();
  return { status: res.status, text, json: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : null };
}

test('media: private bucket; owner-only writes; anon reads only what something shared references', async () => {
  const SHARED = '0000a000-0000-4000-8000-0000000000f1.webp';
  const HIDDEN = '0000a000-0000-4000-8000-0000000000f2.webp';
  const bytes = (n) => new Uint8Array(n);
  const upload = (name, { token = owner, type = 'image/webp', body = bytes(100), upsert = false } = {}) =>
    storage(`object/media/${name}`, { token, method: 'POST', body, type, headers: upsert ? { 'x-upsert': 'true' } : {} });
  const sign = (paths, token = anonKey) => storage('object/sign/media', { token, method: 'POST', type: 'application/json', body: { paths, expiresIn: 60 } });
  const signed = async (paths, token) => {
    const res = await sign(paths, token);
    assert.equal(res.status, 200, res.text);
    return res.json.filter((item) => item.signedURL && !item.error).map((item) => item.path);
  };

  // Uploads: the Owner only, a <uuid>.webp|jpg name at the root, WebP/JPEG, at most 2 MB, no overwrite.
  for (const name of [SHARED, HIDDEN]) assert.equal((await upload(name)).status, 200, `owner upload ${name}`);
  assert.notEqual((await upload('0000a000-0000-4000-8000-0000000000f3.webp', { token: anonKey })).status, 200, 'anon upload');
  assert.notEqual((await upload('0000a000-0000-4000-8000-0000000000f4.webp', { token: stranger })).status, 200, 'stranger upload');
  assert.notEqual((await upload('0000a000-0000-4000-8000-0000000000f5.webp', { type: 'image/png' })).status, 200, 'png refused');
  assert.notEqual((await upload('0000a000-0000-4000-8000-0000000000f6.webp', { type: 'image/svg+xml' })).status, 200, 'svg refused');
  assert.notEqual((await upload('0000a000-0000-4000-8000-0000000000f7.webp', { body: bytes(2 * 1024 * 1024 + 1) })).status, 200, 'over 2 MB refused');
  assert.notEqual((await upload('photo.webp')).status, 200, 'non-uuid name refused');
  assert.notEqual((await upload(`11111111-1111-1111-1111-111111111111/${SHARED}`)).status, 200, 'folders refused');
  assert.notEqual((await upload(SHARED, { upsert: true })).status, 200, 'overwrite refused');

  // Nothing is shared yet: anon and the stranger get nothing; the bucket has no public URLs.
  assert.deepEqual(await signed([SHARED, HIDDEN]), [], 'anon signed an unshared file');
  assert.deepEqual(await signed([SHARED, HIDDEN], stranger), [], 'stranger signed the owner\'s files');
  assert.notEqual((await storage(`object/public/media/${SHARED}`)).status, 200, 'public URL works');
  assert.notEqual((await storage(`object/authenticated/media/${SHARED}`)).status, 200, 'anon downloaded an unshared file');
  assert.deepEqual((await signed([SHARED, HIDDEN], owner)).sort(), [SHARED, HIDDEN].sort(), 'owner signs both (positive control)');

  // Reference SHARED from a link page in the link topic, HIDDEN only from a note and a private page.
  const page = await api('pages', { token: owner, method: 'POST', body: {
    topic_id: 'a0000000-0000-0000-0000-00000000000a', title: 'Media page', content_md: `![a](media:${SHARED})`, visibility: 'link' } });
  assert.equal(page.status, 201, page.text);
  const privPage = await api('pages', { token: owner, method: 'POST', body: {
    topic_id: 'a0000000-0000-0000-0000-00000000000a', title: 'PRIVATE-media-page', content_md: `![b](media:${HIDDEN})` } });
  const note = await api('notes', { token: owner, method: 'POST', body: { title: 'PRIVATE-media-note', content_md: `![c](media:${HIDDEN})` } });
  assert.equal(privPage.status, 201, privPage.text);
  assert.equal(note.status, 201, note.text);

  assert.deepEqual(await signed([SHARED, HIDDEN]), [SHARED], 'anon: only the shared image');
  const one = (await sign([SHARED])).json[0];
  assert.equal((await fetch(`${url}/storage/v1${one.signedURL}`)).status, 200, 'signed URL downloads');
  const listing = await storage('object/list/media', { method: 'POST', type: 'application/json', body: { prefix: '' } });
  assert.deepEqual((listing.json ?? []).map((o) => o.name), [SHARED], `anon listing: ${listing.text}`);

  // The stranger cannot delete; unsharing the page ends anonymous access.
  await storage('object/media', { token: stranger, method: 'DELETE', type: 'application/json', body: { prefixes: [SHARED, HIDDEN] } });
  assert.deepEqual((await signed([SHARED, HIDDEN], owner)).sort(), [SHARED, HIDDEN].sort(), 'stranger deleted a file');
  await api(`pages?id=eq.${page.json[0].id}`, { token: owner, method: 'PATCH', body: { visibility: 'private' } });
  assert.deepEqual(await signed([SHARED, HIDDEN]), [], 'anon still signs after the page went private');

  // The Owner deletes through the API: the files are gone.
  const removed = await storage('object/media', { token: owner, method: 'DELETE', type: 'application/json', body: { prefixes: [SHARED, HIDDEN] } });
  assert.equal(removed.status, 200, removed.text);
  assert.deepEqual(await signed([SHARED, HIDDEN], owner), [], 'files survived delete');
  for (const [table, res] of [['pages', page], ['pages', privPage], ['notes', note]]) {
    await api(`${table}?id=eq.${res.json[0].id}`, { token: owner, method: 'DELETE' });
  }
});

test('search_workspace and database_size answer the Owner only', async () => {
  for (const [fn, body] of [['search_workspace', { q: 'shared' }], ['database_size', {}]]) {
    const anon = await api(`rpc/${fn}`, { method: 'POST', body });
    assert.equal(anon.json?.code, '42501', `anon ${fn}: ${anon.text}`);
  }
  for (const q of ['shared', 'PRIVATE', 'type']) {
    const res = await api('rpc/search_workspace', { token: stranger, method: 'POST', body: { q } });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, [], `stranger search "${q}" returned rows`);
  }
  const size = await api('rpc/database_size', { token: stranger, method: 'POST', body: {} });
  assert.equal(size.json, null, `stranger database_size: ${size.text}`);

  const found = await api('rpc/search_workspace', { token: owner, method: 'POST', body: { q: 'shared' } });
  assert.equal(found.status, 200, found.text);
  assert.ok(
    found.json.some((row) => row.kind === 'topic' && row.id === 'a0000000-0000-0000-0000-00000000000a' && row.partial === false),
    `owner search misses the shared topic: ${found.text}`,
  );
  const ownerSize = await api('rpc/database_size', { token: owner, method: 'POST', body: {} });
  assert.ok(Number(ownerSize.json) > 0, `owner database_size: ${ownerSize.text}`);
});
