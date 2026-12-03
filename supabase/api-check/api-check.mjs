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

const TABLES = ['topics', 'pages', 'notes', 'snippets', 'whiteboards', 'progress'];
const MARKER = 'PRIVATE-';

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
  assert.deepEqual(counts, { topics: 2, pages: 2, notes: 1, snippets: 2, whiteboards: 2, progress: 1 });

  const topic = await api('topics?id=eq.a0000000-0000-0000-0000-00000000000a&select=name', { token: owner });
  assert.equal(topic.json[0].name, 'Shared topic');
  const note = await api('notes?select=anchor', { token: owner });
  assert.equal(note.json[0].anchor.quote, 'Shared body');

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
