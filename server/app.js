import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newId, newToken, now } from './db.js';
import { clean, fileToHtml, SUPPORTED, htmlToMarkdown } from './content.js';

const MAX_UPLOAD = 2 * 1024 * 1024;
const MAX_TITLE = 200;
const MAX_CONTENT = 1_000_000;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const VERSION_INTERVAL_MS = 5 * 60 * 1000; // snapshot at most once per interval while editing
const MAX_VERSIONS = 50;

export function createApp(db, { versionIntervalMs = VERSION_INTERVAL_MS } = {}) {
  const app = express();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD } });
  app.use(express.json({ limit: '2mb' }));

  // ---- auth (mocked: pick a seeded user, get a bearer token) ----
  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userByToken: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'),
    userById: db.prepare('SELECT id, name, email FROM users WHERE id = ?'),
    allUsers: db.prepare('SELECT id, name, email FROM users ORDER BY name'),
    insSession: db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)'),
    doc: db.prepare('SELECT d.*, o.name AS owner_name, o.email AS owner_email FROM documents d JOIN users o ON o.id = d.owner_id WHERE d.id = ?'),
    share: db.prepare('SELECT role FROM shares WHERE document_id = ? AND user_id = ?'),
    owned: db.prepare('SELECT id, title, updated_at FROM documents WHERE owner_id = ? ORDER BY updated_at DESC'),
    shared: db.prepare(`SELECT d.id, d.title, d.updated_at, s.role, o.name AS owner_name
      FROM shares s JOIN documents d ON d.id = s.document_id JOIN users o ON o.id = d.owner_id
      WHERE s.user_id = ? ORDER BY d.updated_at DESC`),
    insDoc: db.prepare('INSERT INTO documents (id, owner_id, title, content, created_at, updated_at) VALUES (?,?,?,?,?,?)'),
    updDoc: db.prepare('UPDATE documents SET title = ?, content = ?, updated_at = ? WHERE id = ?'),
    delDoc: db.prepare('DELETE FROM documents WHERE id = ?'),
    shares: db.prepare('SELECT u.id AS user_id, u.name, u.email, s.role FROM shares s JOIN users u ON u.id = s.user_id WHERE s.document_id = ? ORDER BY u.name'),
    upsertShare: db.prepare(`INSERT INTO shares (document_id, user_id, role) VALUES (?,?,?)
      ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role`),
    insVersion: db.prepare('INSERT INTO versions (id, document_id, title, content, created_at, created_by) VALUES (?,?,?,?,?,?)'),
    lastVersion: db.prepare('SELECT created_at FROM versions WHERE document_id = ? ORDER BY created_at DESC LIMIT 1'),
    versions: db.prepare(`SELECT v.id, v.title, v.created_at, u.name AS author FROM versions v JOIN users u ON u.id = v.created_by
      WHERE v.document_id = ? ORDER BY v.created_at DESC LIMIT ${MAX_VERSIONS}`),
    version: db.prepare('SELECT * FROM versions WHERE id = ? AND document_id = ?'),
    pruneVersions: db.prepare(`DELETE FROM versions WHERE document_id = ? AND id NOT IN
      (SELECT id FROM versions WHERE document_id = ? ORDER BY created_at DESC LIMIT ${MAX_VERSIONS})`),
    delShare: db.prepare('DELETE FROM shares WHERE document_id = ? AND user_id = ?'),
  };

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  app.post('/api/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const user = q.userByEmail.get(email);
    if (!user) throw httpError(401, 'Unknown user. Use one of the seeded accounts.');
    const token = newToken();
    q.insSession.run(token, user.id);
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  });
  app.get('/api/seed-users', (_req, res) => res.json(q.allUsers.all()));

  const auth = (req, _res, next) => {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const user = token && q.userByToken.get(token);
    if (!user) return next(httpError(401, 'Not signed in'));
    req.user = { id: user.id, name: user.name, email: user.email };
    next();
  };
  app.use('/api', auth);

  app.get('/api/me', (req, res) => res.json(req.user));
  app.get('/api/users', (req, res) => res.json(q.allUsers.all().filter((u) => u.id !== req.user.id)));

  // ---- access helper: returns doc + the caller's role ('owner' | 'editor' | 'viewer') ----
  function load(req, { need = 'viewer' } = {}) {
    const doc = q.doc.get(req.params.id);
    // 404 (not 403) for non-participants so doc ids can't be probed.
    if (!doc) throw httpError(404, 'Document not found');
    let role = null;
    if (doc.owner_id === req.user.id) role = 'owner';
    else role = q.share.get(doc.id, req.user.id)?.role ?? null;
    if (!role) throw httpError(404, 'Document not found');
    const rank = { viewer: 1, editor: 2, owner: 3 };
    if (rank[role] < rank[need]) throw httpError(403, need === 'owner' ? 'Only the owner can do this' : 'You have view-only access');
    return { doc, role };
  }
  const present = (doc, role) => ({
    id: doc.id, title: doc.title, content: doc.content, updated_at: doc.updated_at,
    role, owner: { id: doc.owner_id, name: doc.owner_name, email: doc.owner_email },
  });

  function validateTitle(t) {
    const title = String(t ?? '').trim();
    if (!title) throw httpError(400, 'Title cannot be empty');
    if (title.length > MAX_TITLE) throw httpError(400, `Title must be at most ${MAX_TITLE} characters`);
    return title;
  }
  function validateContent(c) {
    if (typeof c !== 'string') throw httpError(400, 'Content must be an HTML string');
    if (c.length > MAX_CONTENT) throw httpError(413, 'Document is too large');
    return clean(c);
  }

  // Store the *current* state of a document as a version (before it is overwritten).
  function snapshot(doc, userId) {
    if (!doc.content) return; // nothing worth keeping for an empty doc
    q.insVersion.run(newId(), doc.id, doc.title, doc.content, now(), userId);
    q.pruneVersions.run(doc.id, doc.id);
  }

  // ---- documents ----
  app.get('/api/documents', (req, res) => {
    res.json({ owned: q.owned.all(req.user.id), shared: q.shared.all(req.user.id) });
  });

  app.post('/api/documents', (req, res) => {
    const title = req.body?.title == null ? 'Untitled document' : validateTitle(req.body.title);
    const id = newId(), t = now();
    q.insDoc.run(id, req.user.id, title, '', t, t);
    const { doc, role } = load({ ...req, params: { id } });
    res.status(201).json(present(doc, role));
  });

  app.get('/api/documents/:id', (req, res) => {
    const { doc, role } = load(req);
    res.json(present(doc, role));
  });

  app.patch('/api/documents/:id', (req, res) => {
    const { doc } = load(req, { need: 'editor' });
    const title = req.body?.title === undefined ? doc.title : validateTitle(req.body.title);
    const content = req.body?.content === undefined ? doc.content : validateContent(req.body.content);
    // Throttled auto-snapshot: keep the pre-edit state if the last snapshot is old enough.
    if (content !== doc.content) {
      const last = q.lastVersion.get(doc.id);
      if (!last || Date.now() - Date.parse(last.created_at) >= versionIntervalMs) snapshot(doc, req.user.id);
    }
    const t = now();
    q.updDoc.run(title, content, t, doc.id);
    res.json({ id: doc.id, title, updated_at: t });
  });

  app.delete('/api/documents/:id', (req, res) => {
    const { doc } = load(req, { need: 'owner' });
    q.delDoc.run(doc.id);
    res.status(204).end();
  });

  // ---- version history ----
  app.get('/api/documents/:id/versions', (req, res) => {
    const { doc } = load(req);
    res.json(q.versions.all(doc.id));
  });
  app.get('/api/documents/:id/versions/:vid', (req, res) => {
    const { doc } = load(req);
    const v = q.version.get(req.params.vid, doc.id);
    if (!v) throw httpError(404, 'Version not found');
    res.json({ id: v.id, title: v.title, content: v.content, created_at: v.created_at });
  });
  app.post('/api/documents/:id/versions/:vid/restore', (req, res) => {
    const { doc } = load(req, { need: 'editor' });
    const v = q.version.get(req.params.vid, doc.id);
    if (!v) throw httpError(404, 'Version not found');
    snapshot(doc, req.user.id); // restoring is itself undoable
    q.updDoc.run(v.title, v.content, now(), doc.id);
    const fresh = load(req);
    res.json(present(fresh.doc, fresh.role));
  });

  // ---- export (any role with access) ----
  app.get('/api/documents/:id/export', (req, res) => {
    const { doc } = load(req);
    const safe = doc.title.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'document';
    const format = req.query.format ?? 'md';
    if (format === 'md') {
      res.set({ 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safe)}.md` });
      return res.send(`# ${doc.title}\n\n${htmlToMarkdown(doc.content)}\n`);
    }
    throw httpError(400, 'Unsupported export format. Use format=md (PDF is produced client-side via print).');
  });

  // ---- sharing (owner only) ----
  app.get('/api/documents/:id/shares', (req, res) => {
    const { doc } = load(req, { need: 'owner' });
    res.json(q.shares.all(doc.id));
  });
  app.post('/api/documents/:id/shares', (req, res) => {
    const { doc } = load(req, { need: 'owner' });
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const role = req.body?.role ?? 'editor';
    if (!['viewer', 'editor'].includes(role)) throw httpError(400, 'Role must be viewer or editor');
    const target = q.userByEmail.get(email);
    if (!target) throw httpError(404, `No user with email ${email}`);
    if (target.id === doc.owner_id) throw httpError(400, 'You already own this document');
    q.upsertShare.run(doc.id, target.id, role);
    res.status(201).json(q.shares.all(doc.id));
  });
  app.delete('/api/documents/:id/shares/:userId', (req, res) => {
    const { doc } = load(req, { need: 'owner' });
    q.delShare.run(doc.id, req.params.userId);
    res.json(q.shares.all(doc.id));
  });

  // ---- file import: .txt/.md/.docx -> new editable document ----
  app.post('/api/import', upload.single('file'), wrap(async (req, res) => {
    if (!req.file) throw httpError(400, `No file uploaded. Supported types: ${SUPPORTED.join(', ')}`);
    // multer decodes filenames as latin1; recover UTF-8 names.
    const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const content = await fileToHtml(name, req.file.buffer);
    const title = validateTitle(name.replace(/\.[^.]+$/, '').slice(0, MAX_TITLE) || 'Imported document');
    const id = newId(), t = now();
    q.insDoc.run(id, req.user.id, title, content, t, t);
    const { doc, role } = load({ ...req, params: { id } });
    res.status(201).json(present(doc, role));
  }));

  // ---- static client (production) ----
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // ---- errors ----
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? `File too large (max ${MAX_UPLOAD / 1024 / 1024} MB)` : err.message;
      return res.status(400).json({ error: msg });
    }
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
  });

  return app;
}
