import { newId } from './db.js';

const iso = (minsAgo) => new Date(Date.now() - minsAgo * 60_000).toISOString();

/**
 * Loads demo documents, shares and version history so reviewers see a populated product on first visit.
 * Only runs when there are no documents (safe to call on every boot; free hosts reset the DB on redeploy).
 * Disable with SEED_DEMO=0.
 */
export function seedDemo(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM documents').get().n > 0) return false;
  const user = (email) => db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
  const alice = user('alice@ajaia.test'), bob = user('bob@ajaia.test'), carol = user('carol@ajaia.test');

  const addDoc = (owner, title, content, createdAgo, updatedAgo) => {
    const id = newId();
    db.prepare('INSERT INTO documents (id, owner_id, title, content, created_at, updated_at) VALUES (?,?,?,?,?,?)')
      .run(id, owner, title, content, iso(createdAgo), iso(updatedAgo));
    return id;
  };
  const share = (doc, who, role) => db.prepare('INSERT INTO shares (document_id, user_id, role) VALUES (?,?,?)').run(doc, who, role);
  const version = (doc, by, title, content, ago) =>
    db.prepare('INSERT INTO versions (id, document_id, title, content, created_at, created_by) VALUES (?,?,?,?,?,?)').run(newId(), doc, title, content, iso(ago), by);

  const plan = `<h1>Q1 Launch Plan</h1><h2>Goals</h2><p><strong>Ship</strong> the beta, <em>learn fast</em> and <u>hit the date</u></p>
<ul><li><p>Finish onboarding</p></li><li><p>Publish docs</p></li></ul><ol><li><p>Kickoff</p></li><li><p>Beta</p></li><li><p>Launch</p></li></ol><p>Owner: Alice. Review on Friday. (edited by Bob)</p>`;
  const planId = addDoc(alice, 'Q1 Launch Plan', plan, 240, 20);
  version(planId, alice, 'Q1 Launch Plan', '<h1>Q1 Launch Plan</h1><p>Rough outline: beta, docs, launch.</p>', 200);
  version(planId, alice, 'Q1 Launch Plan', plan.replace(' (edited by Bob)', ''), 60);
  share(planId, bob, 'editor');

  const notes = `<h1>Meeting notes</h1><ul><li><p>decide <strong>scope</strong></p></li><li><p>assign <em>owners</em></p></li></ul><ol><li><p>draft</p></li><li><p>review</p></li></ol>`;
  addDoc(alice, 'meeting-notes', notes, 180, 180); // as if imported from meeting-notes.md

  const spec = `<h1>Project spec</h1><p>Requirements are <strong>mandatory</strong></p><ul><li><p>Auth</p></li><li><p>Sharing</p></li></ul>`;
  const specId = addDoc(alice, 'project-spec', spec, 150, 150); // as if imported from project-spec.docx
  share(specId, bob, 'viewer');

  const ideas = `<h1>Roadmap ideas</h1><h2>Next up</h2><ul><li><p>Real-time presence</p></li><li><p>Comments</p></li><li><p>Server-side PDF export</p></li></ul><p>Bob owns this one; Alice can edit, Carol can only view.</p>`;
  const ideasId = addDoc(bob, 'Roadmap ideas (from Bob)', ideas, 100, 45);
  share(ideasId, alice, 'editor');
  share(ideasId, carol, 'viewer');
  return true;
}
