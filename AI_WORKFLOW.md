# AI workflow note

## Tools used
Claude (Anthropic) as an agentic coding assistant in a sandboxed Linux workspace: it scaffolded the project, wrote code and tests, ran them, and drove a headless Chrome (Playwright) to exercise the UI.

## Where AI materially sped things up
- Scaffolding the Express/SQLite API, the React/Tiptap client, and the Dockerfile/Render config in one pass.
- Writing the sharing-permission test matrix (viewer/editor/owner/revoked/non-participant) and the Playwright E2E that exercises formatting, reload persistence, import, sharing and view-only mode.
- Generating first drafts of the README and architecture note from the actual code.

## What I changed or rejected (and why)
- **Stack choice:** kept scope to one process + SQLite (`node:sqlite`) instead of a separate API/DB service, to make the deployment trivially reproducible.
- **Tiptap v3 API:** the first draft used the v2 `setContent(content, false)` signature; in v3 the second argument is an options object. Fixed to `{ emitUpdate: false }`.
- **Spurious save on open (found by E2E, not by reading code):** opening a document still fired a PATCH, silently bumping `updated_at`. I added a "last known HTML" guard so only real changes are saved; verified by counting PATCH requests on load (now zero).
- **`node --test test/`** (directory arg) does not work on the installed Node; switched to a glob.
- **Markdown export looked wrong, but wasn't a data bug:** my first E2E assertion failed. I dumped the SQLite row and polled save status against server content to separate "content not saved" (ruled out; autosave indicator verified accurate) from "conversion is ugly". The real issue was turndown emitting loose `-   a` lists because Tiptap wraps list text in `<p>`; I added two turndown rules and tightened the test to assert exact `- a` / `1. a` output.
- **Test artifact vs product bug:** a failing heading assertion came from Ctrl+A-then-type replacing the whole document (not a bug); I changed the test rather than the app.
- **Scope judgement on stretch goals:** the brief asks for one small enhancement. I added version history and export because they reuse the existing authorization and need no new infrastructure, and skipped comments/live presence (would need websockets). Role-based sharing was already in the core model.
- **Seed data:** reviewers on a free-tier host would otherwise land on an empty app (and data resets on redeploy), so I added an idempotent boot-time demo seed with a test, rather than relying on reviewers to create content.
- **404 vs 403:** non-participants get 404 deliberately so document ids can't be enumerated; viewers get 403 on writes.

## How I verified correctness, UX and reliability
- 11 automated API tests (`npm test`) covering auth, CRUD + formatting round-trip, validation/XSS stripping, every sharing role transition, import conversion, rejection of bad/oversized uploads, version snapshot/restore with role checks, Markdown export and the idempotent demo seed.
- Browser E2E (`test/e2e.py`) as three users: create → rename → format (H1, bold, italic, underline, bullets, numbers) → reload and assert formatting persisted → import `.md` → rejected `.pdf` → share → Bob sees it labeled and read-only (contenteditable=false, toolbar absent) → Carol sees nothing. `test/e2e-extras.py` covers history (preview + restore persisting after reload), the Markdown download contents, and the print stylesheet (produces a valid PDF). `test/screenshots.py` regenerates the 22 numbered screenshots in `screenshots/`, which I reviewed visually.
- Manual `.docx` import check using a generated Word file (heading, bold, bullet preserved).
- Limits stated honestly in README (last-write-wins, mocked auth).
