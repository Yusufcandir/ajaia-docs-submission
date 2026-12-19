import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

let server, base;
const tok = {};
const call = async (who, method, url, body) => {
  const r = await fetch(base + url, {
    method,
    headers: { Authorization: `Bearer ${tok[who]}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let parsed = text;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* markdown */ }
  return { status: r.status, body: parsed, headers: r.headers };
};

before(async () => {
  server = createApp(openDb(':memory:'), { versionIntervalMs: 0 }).listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const n of ['alice', 'bob', 'carol']) {
    const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${n}@ajaia.test` }) });
    tok[n] = (await r.json()).token;
  }
});
after(() => server.close());

test('version history: snapshots on edit, preview, restore (and restore is undoable)', async () => {
  const doc = (await call('alice', 'POST', '/api/documents', {})).body;
  const id = doc.id;
  await call('alice', 'PATCH', `/api/documents/${id}`, { content: '<p>one</p>' });   // empty doc: no snapshot
  await call('alice', 'PATCH', `/api/documents/${id}`, { content: '<p>two</p>' });   // snapshots "one"
  await call('alice', 'PATCH', `/api/documents/${id}`, { content: '<p>three</p>' }); // snapshots "two"
  await call('alice', 'PATCH', `/api/documents/${id}`, { content: '<p>three</p>' }); // no-op: no snapshot

  const list = (await call('alice', 'GET', `/api/documents/${id}/versions`)).body;
  assert.equal(list.length, 2);
  assert.equal(list[0].author, 'Alice Johnson');

  const oldest = list[list.length - 1];
  const preview = (await call('alice', 'GET', `/api/documents/${id}/versions/${oldest.id}`)).body;
  assert.equal(preview.content, '<p>one</p>');

  const restored = await call('alice', 'POST', `/api/documents/${id}/versions/${oldest.id}/restore`);
  assert.equal(restored.status, 200);
  assert.equal(restored.body.content, '<p>one</p>');
  // the pre-restore state ("three") was saved, so restore can be undone
  const after = (await call('alice', 'GET', `/api/documents/${id}/versions`)).body;
  assert.equal(after.length, 3);
});

test('version history respects sharing roles', async () => {
  const id = (await call('alice', 'POST', '/api/documents', {})).body.id;
  await call('alice', 'PATCH', `/api/documents/${id}`, { content: '<p>a</p>' });
  await call('alice', 'PATCH', `/api/documents/${id}`, { content: '<p>b</p>' });
  const vid = (await call('alice', 'GET', `/api/documents/${id}/versions`)).body[0].id;

  assert.equal((await call('bob', 'GET', `/api/documents/${id}/versions`)).status, 404); // no access
  await call('alice', 'POST', `/api/documents/${id}/shares`, { email: 'bob@ajaia.test', role: 'viewer' });
  assert.equal((await call('bob', 'GET', `/api/documents/${id}/versions`)).status, 200);  // viewer can look
  assert.equal((await call('bob', 'POST', `/api/documents/${id}/versions/${vid}/restore`)).status, 403); // but not restore
  await call('alice', 'POST', `/api/documents/${id}/shares`, { email: 'bob@ajaia.test', role: 'editor' });
  assert.equal((await call('bob', 'POST', `/api/documents/${id}/versions/${vid}/restore`)).status, 200);
  assert.equal((await call('alice', 'GET', `/api/documents/${id}/versions/nope`)).status, 404);
});

test('markdown export converts formatting and is access controlled', async () => {
  const id = (await call('alice', 'POST', '/api/documents', { title: 'Weekly: notes/2026' })).body.id;
  await call('alice', 'PATCH', `/api/documents/${id}`, {
    content: '<h2>Goals</h2><p><strong>Ship</strong> and <em>learn</em> <u>fast</u></p><ul><li><p>one</p></li><li><p>two</p></li></ul><ol><li><p>a</p></li></ol>',
  });
  const r = await call('alice', 'GET', `/api/documents/${id}/export?format=md`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /markdown/);
  assert.match(r.headers.get('content-disposition'), /Weekly%20notes2026\.md/); // unsafe chars removed
  assert.match(r.body, /^# Weekly: notes\/2026/);
  assert.match(r.body, /## Goals/);
  assert.match(r.body, /\*\*Ship\*\* and _learn_ <u>fast<\/u>/);
  assert.match(r.body, /^- one\n- two$/m); // tight list
  assert.match(r.body, /^1\. a$/m);

  assert.equal((await call('carol', 'GET', `/api/documents/${id}/export?format=md`)).status, 404);
  assert.equal((await call('alice', 'GET', `/api/documents/${id}/export?format=docx`)).status, 400);
});
