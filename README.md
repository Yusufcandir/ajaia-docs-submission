# Ajaia Docs — lightweight collaborative document editor

A small full-stack Google-Docs-inspired editor: create/rename/edit rich-text documents, import files, share with other users, and persist everything.

**Stack:** Node 22 + Express, SQLite (built-in `node:sqlite`, no native build step), React + Vite, Tiptap (ProseMirror) editor.

## Quick start (local)

Requires **Node ≥ 22.13**.

```bash
npm install
npm run build      # builds the React client into client/dist
npm start          # http://localhost:3000  (API + static client on one port)
```

Data is stored in `./data/app.db` (created automatically; override with `DB_PATH`, port with `PORT`).

Development with hot reload (two terminals): `npm run dev:server` and `npm run dev:client` (Vite on :5173, proxies `/api` to :3000).

## Test accounts (seeded automatically)

| User | Email |
|---|---|
| Alice Johnson | `alice@ajaia.test` |
| Bob Martinez | `bob@ajaia.test` |
| Carol Nguyen | `carol@ajaia.test` |

Sign-in is **mocked on purpose**: click an account on the login screen (no password). Tokens are real server-side sessions; every API call is authorized against them.

## Demo data (pre-loaded)

On first boot with an empty database the app seeds realistic demo content, so reviewers don't start from a blank screen (it is recreated automatically after any reset on free hosting; disable with `SEED_DEMO=0`):

| Owner | Document | Shared with |
|---|---|---|
| Alice | **Q1 Launch Plan** (headings, bold/italic/underline, lists; 2 earlier versions in History) | Bob — can edit |
| Alice | meeting-notes (as if imported from `.md`) | nobody (private) |
| Alice | project-spec (as if imported from `.docx`) | Bob — view only |
| Bob | **Roadmap ideas (from Bob)** | Alice — can edit, Carol — view only |

## Demonstrating sharing (2 minutes)

1. Sign in as **Alice** → *New document*, type something, rename it.
2. Open it → **Share** → add `bob@ajaia.test` as *Can view* (or *Can edit*).
3. Click **Switch user** → **Bob**. The doc appears under **Shared with me** with a "Shared by Alice" badge. With *view only* the editor is read-only and the toolbar is hidden; with *can edit* Bob's changes save back to the same document.
4. Switch to **Carol**: she sees nothing, and opening the doc URL directly returns "not found".

## Features

- **Documents:** create, rename (click the title), edit, autosave (debounced; status shown), reopen after refresh, delete (owner only).
- **Formatting:** bold, italic, underline, headings 1–3, bulleted and numbered lists, undo/redo. Stored as sanitized HTML, so formatting round-trips.
- **File import:** `.txt`, `.md`, `.docx` (max 2 MB) → becomes a **new editable document**. Supported types are stated in the UI; other types are rejected with a clear message.
- **Sharing:** owner + per-user role (**editor** / **viewer**), change or revoke access, clear "Owned by you" vs "Shared by X · can edit/view only" labels.
- **Version history (stretch):** automatic snapshot of the pre-edit state at most every 5 minutes while editing, plus one before every restore (so restore is undoable). **History** button → list with author/time, preview, **Restore** (editors/owner only; viewers can preview). Last 50 versions kept per document.
- **Export (stretch):** **Export ▾ → Markdown (.md)** (server-side HTML→Markdown; underline kept as inline `<u>`) and **PDF** (opens the browser print dialog with a print stylesheet showing only the document; choose *Save as PDF*). Available to anyone with access, including view-only users.
- **Role-based sharing (stretch, already part of the core model):** per-user *editor* / *viewer*, changeable and revocable.
- **Validation/errors:** title length/emptiness, content type/size, role values, unknown users, unsupported/corrupt/oversized uploads, HTML sanitization (script/handler stripping), 401/403/404 handling surfaced in the UI.

## Tests

```bash
npm test                              # 11 API tests (node:test): auth, CRUD + formatting round-trip,
                                      # validation/XSS, sharing roles & revocation, import, upload errors,
                                      # version history (snapshot/preview/restore/permissions), Markdown export, demo seed
# optional browser E2E (Playwright + Chrome). Start the server on a fresh DB with SEED_DEMO=0 VERSION_INTERVAL_MS=0 for these three:
python3 test/e2e.py http://localhost:3000
python3 test/e2e-extras.py http://localhost:3000   # history + export + print stylesheet
python3 test/screenshots.py http://localhost:3000  # regenerates screenshots 01-22 (fresh DB)
# screenshots 23-25 (seeded demo data): start a fresh DB WITHOUT SEED_DEMO=0, then:
python3 test/seeded-shots.py http://localhost:3000
```

## Deployment

A `Dockerfile` and `render.yaml` are included (Render free tier, or any Docker host: `docker build -t ajaia-docs . && docker run -p 3000:3000 -v $PWD/data:/app/data ajaia-docs`). The live URL is listed in `SUBMISSION.md`. On free hosts the filesystem is ephemeral, so SQLite data resets on redeploy; seeded users are re-created on every boot, so reviewers can always sign in.

## Known limitations (deliberate scope cuts)

- No real-time co-editing: last write wins if two people edit the same doc simultaneously.
- Mocked authentication (seeded users, no passwords) and sharing only with existing users.
- Import is conversion into a new doc (`.docx` keeps headings, bold/italic, lists; images/tables/styles are dropped). No attachments storage.
- No comments/suggestion mode or live presence indicators. PDF export relies on the browser's print-to-PDF rather than server-side rendering.
- Env vars: `PORT`, `DB_PATH`, `SEED_DEMO` (set `0` to skip demo data), `VERSION_INTERVAL_MS` (snapshot throttle, default 300000; set `0` to demo history instantly).

See `ARCHITECTURE.md` for the reasoning and next steps.
