# Architecture note

## What I prioritized
The brief rewards depth over breadth, so I built one vertical slice end-to-end with correct access logic, and cut everything that didn't strengthen it.

1. **Editing experience** — Tiptap (ProseMirror) rather than `contenteditable` by hand: reliable lists, undo/redo, keyboard shortcuts and selection behavior for free, so my time went into product flow (autosave with visible status, read-only mode, error recovery).
2. **Access logic on the server** — all authorization is in one function (`load(req, {need})` in `server/app.js`) with ranked roles `viewer < editor < owner`. UI hiding is cosmetic; the API enforces it. Non-participants get **404 instead of 403** so document ids can't be probed.
3. **Import as a product feature** — upload converts `.txt/.md/.docx` into a *new editable document* through the same sanitizer as normal saves.
4. **Shippability** — one process serves API + static client; SQLite via Node's built-in `node:sqlite` means no native compile and a trivial Docker image.

## Design
```
React (Vite) ──fetch /api──▶ Express ──▶ node:sqlite (users, sessions, documents, shares)
  Tiptap editor                │
  hash routing                 └─ content.js: marked / mammoth → sanitize-html allowlist
```
- **Storage format:** sanitized HTML string per document. Simple, preserves all required formatting, trivially renderable. Trade-off: not a collaborative CRDT/JSON model.
- **Sharing:** `shares(document_id, user_id, role)`; owner is `documents.owner_id`. Upsert changes role; delete revokes. Owner-only management.
- **Auth:** mocked login on seeded accounts, but real bearer-token sessions in the DB so every route is authenticated and user-scoped.
- **Autosave:** 700 ms debounce, status indicator, failed saves keep the pending patch for retry; no-op updates (identical HTML) are ignored so merely opening a document never writes.
- **Safety:** HTML allowlist sanitization on every write and import (no scripts/attributes/images), upload size cap (2 MB), JSON body cap, parameterized SQL.

## Stretch features (kept small, built on the core model)
- **Version history:** `versions(document_id, title, content, created_by, created_at)`. The server snapshots the *pre-edit* state inside the existing PATCH path, throttled (default 5 min) and skipped for no-op saves; restore snapshots the current state first so it is undoable. Reuses the same `load(req,{need})` authorization (viewer can read history, editor can restore). Capped at 50 per document.
- **Export:** Markdown is generated server-side (turndown + two rules so Tiptap's `<li><p>` renders as tight `- a` / `1. a` lists); PDF uses a print stylesheet + the browser's "Save as PDF" — zero dependencies and no headless-Chrome service to host for free.
- Chosen over comments/presence because they extend the existing data model and permissions without new infrastructure (no websockets).

## Deliberately deprioritized
Real-time collaboration/conflict resolution (last write wins), real auth/invites, attachments storage, comments/suggestions, presence indicators, fine-grained text size/fonts (headings cover "size variation").

## With another 2–4 hours
1. Server-rendered PDF export; named/pinned versions and a diff view in history.
2. Optimistic concurrency (`updated_at` precondition → "document changed, reload/merge" prompt) as a cheap guard before real-time.
3. Yjs + websocket presence for live collaboration indicators.
4. Real auth (magic link) and link-based sharing; Postgres for multi-instance deploys.
5. Frontend component tests; code-split the editor bundle.
