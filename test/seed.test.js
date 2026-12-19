import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { seedDemo } from '../server/seed.js';

test('demo seed is idempotent and produces the owned/shared mix reviewers expect', async () => {
  const db = openDb(':memory:');
  assert.equal(seedDemo(db), true);
  assert.equal(seedDemo(db), false); // second boot / non-empty DB: no duplicates
  assert.equal(db.prepare('SELECT COUNT(*) n FROM documents').get().n, 4);

  const server = createApp(db).listen(0);
  const base = `http://localhost:${server.address().port}`;
  const as = async (email) => {
    const { token } = await (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })).json();
    return async (url) => (await fetch(base + url, { headers: { Authorization: `Bearer ${token}` } })).json();
  };
  const alice = await (await as('alice@ajaia.test'))('/api/documents');
  assert.deepEqual(alice.owned.map((d) => d.title).sort(), ['Q1 Launch Plan', 'meeting-notes', 'project-spec']);
  assert.deepEqual(alice.shared.map((d) => `${d.title}:${d.role}`), ['Roadmap ideas (from Bob):editor']);

  const bob = await as('bob@ajaia.test');
  const bobList = await bob('/api/documents');
  assert.deepEqual(bobList.shared.map((d) => `${d.title}:${d.role}`).sort(), ['Q1 Launch Plan:editor', 'project-spec:viewer']);
  const planId = alice.owned.find((d) => d.title === 'Q1 Launch Plan').id;
  assert.equal((await bob(`/api/documents/${planId}/versions`)).length, 2); // seeded history visible

  const carol = await (await as('carol@ajaia.test'))('/api/documents');
  assert.deepEqual(carol.shared.map((d) => `${d.title}:${d.role}`), ['Roadmap ideas (from Bob):viewer']);
  server.close();
});
