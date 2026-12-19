import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

let server, base;
const tok = {};

const call = async (who, method, url, body, raw) => {
  const headers = { ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}) };
  if (body && !raw) headers['Content-Type'] = 'application/json';
  const r = await fetch(base + url, { method, headers, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
};
const upload = (who, name, content) => {
  const fd = new FormData();
  fd.append('file', new Blob([content]), name);
  return call(who, 'POST', '/api/import', null, fd);
};

before(async () => {
  server = createApp(openDb(':memory:')).listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const n of ['alice', 'bob', 'carol']) {
    tok[n] = (await call(null, 'POST', '/api/login', { email: `${n}@ajaia.test` })).body.token;
  }
});
after(() => server.close());

test('requires authentication', async () => {
  assert.equal((await call(null, 'GET', '/api/documents')).status, 401);
  assert.equal((await call(null, 'POST', '/api/login', { email: 'nobody@x.com' })).status, 401);
});

test('create, rename, edit, reopen preserves formatting', async () => {
  const doc = (await call('alice', 'POST', '/api/documents', {})).body;
  assert.equal(doc.title, 'Untitled document');
  const html = '<h1>Plan</h1><p><strong>bold</strong> <em>it</em> <u>un</u></p><ul><li><p>a</p></li></ul>';
  const patch = await call('alice', 'PATCH', `/api/documents/${doc.id}`, { title: 'Roadmap', content: html });
  assert.equal(patch.status, 200);
  const re = (await call('alice', 'GET', `/api/documents/${doc.id}`)).body;
  assert.equal(re.title, 'Roadmap');
  assert.match(re.content, /<h1>Plan<\/h1>/);
  assert.match(re.content, /<strong>bold<\/strong>/);
  assert.match(re.content, /<u>un<\/u>/);
  assert.match(re.content, /<ul><li>/);
});

test('validation: empty title, bad content, XSS stripped', async () => {
  const doc = (await call('alice', 'POST', '/api/documents', {})).body;
  assert.equal((await call('alice', 'PATCH', `/api/documents/${doc.id}`, { title: '   ' })).status, 400);
  assert.equal((await call('alice', 'PATCH', `/api/documents/${doc.id}`, { content: 5 })).status, 400);
  await call('alice', 'PATCH', `/api/documents/${doc.id}`, { content: '<p>hi<script>alert(1)</script><img src=x onerror=alert(1)></p>' });
  const re = (await call('alice', 'GET', `/api/documents/${doc.id}`)).body;
  assert.doesNotMatch(re.content, /script|onerror|img/);
});

test('sharing: owner vs shared lists, role enforcement, privacy', async () => {
  const doc = (await call('alice', 'POST', '/api/documents', { title: 'Shared plan' })).body;

  // not shared yet: Bob cannot see it (404, not 403)
  assert.equal((await call('bob', 'GET', `/api/documents/${doc.id}`)).status, 404);
  // only owner can manage shares
  assert.equal((await call('bob', 'POST', `/api/documents/${doc.id}/shares`, { email: 'carol@ajaia.test' })).status, 404);

  // share as viewer
  const s = await call('alice', 'POST', `/api/documents/${doc.id}/shares`, { email: 'bob@ajaia.test', role: 'viewer' });
  assert.equal(s.status, 201);
  const list = (await call('bob', 'GET', '/api/documents')).body;
  assert.ok(list.shared.some((d) => d.id === doc.id && d.role === 'viewer' && d.owner_name === 'Alice Johnson'));
  assert.ok(!list.owned.some((d) => d.id === doc.id));
  assert.equal((await call('bob', 'GET', `/api/documents/${doc.id}`)).body.role, 'viewer');

  // viewer can't edit, share or delete
  assert.equal((await call('bob', 'PATCH', `/api/documents/${doc.id}`, { title: 'x' })).status, 403);
  assert.equal((await call('bob', 'POST', `/api/documents/${doc.id}/shares`, { email: 'carol@ajaia.test' })).status, 403);
  assert.equal((await call('bob', 'DELETE', `/api/documents/${doc.id}`)).status, 403);

  // upgrade to editor -> can edit, still can't delete
  await call('alice', 'POST', `/api/documents/${doc.id}/shares`, { email: 'bob@ajaia.test', role: 'editor' });
  assert.equal((await call('bob', 'PATCH', `/api/documents/${doc.id}`, { title: 'Bob edit' })).status, 200);
  assert.equal((await call('bob', 'DELETE', `/api/documents/${doc.id}`)).status, 403);

  // revoke -> access gone
  await call('alice', 'DELETE', `/api/documents/${doc.id}/shares/${s.body[0].user_id}`);
  assert.equal((await call('bob', 'GET', `/api/documents/${doc.id}`)).status, 404);

  // bad inputs
  assert.equal((await call('alice', 'POST', `/api/documents/${doc.id}/shares`, { email: 'ghost@x.com' })).status, 404);
  assert.equal((await call('alice', 'POST', `/api/documents/${doc.id}/shares`, { email: 'alice@ajaia.test' })).status, 400);
  assert.equal((await call('alice', 'POST', `/api/documents/${doc.id}/shares`, { email: 'bob@ajaia.test', role: 'admin' })).status, 400);
});

test('owner can delete; deleted doc is gone for sharees', async () => {
  const doc = (await call('alice', 'POST', '/api/documents', {})).body;
  await call('alice', 'POST', `/api/documents/${doc.id}/shares`, { email: 'carol@ajaia.test' });
  assert.equal((await call('alice', 'DELETE', `/api/documents/${doc.id}`)).status, 204);
  assert.equal((await call('carol', 'GET', `/api/documents/${doc.id}`)).status, 404);
});

test('import .md and .txt become formatted editable docs', async () => {
  const md = await upload('alice', 'Notes.md', '# Title\n\nSome **bold** and *italic*.\n\n- one\n- two\n');
  assert.equal(md.status, 201);
  assert.equal(md.body.title, 'Notes');
  assert.match(md.body.content, /<h1>Title<\/h1>/);
  assert.match(md.body.content, /<strong>bold<\/strong>/);
  assert.match(md.body.content, /<li>one<\/li>/);

  const txt = await upload('alice', 'plain.txt', 'First para\nsame para\n\nSecond <b>para</b>');
  assert.equal(txt.status, 201);
  assert.match(txt.body.content, /<p>First para<br \/?>same para<\/p>/);
  assert.match(txt.body.content, /&lt;b&gt;/);
});

test('import rejects unsupported, missing, empty-name and oversized files', async () => {
  assert.equal((await upload('alice', 'x.exe', 'MZ')).status, 400);
  assert.equal((await upload('alice', 'bad.docx', 'not a zip')).status, 400);
  assert.equal((await call('alice', 'POST', '/api/import', null, new FormData())).status, 400);
  const big = await upload('alice', 'big.txt', 'a'.repeat(3 * 1024 * 1024));
  assert.equal(big.status, 400);
  assert.match(big.body.error, /too large/i);
});
