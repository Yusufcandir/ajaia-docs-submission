# Submission contents

| Item | Location |
|---|---|
| Source code | `server/`, `client/src/`, `test/`, `package.json`, `Dockerfile`, `render.yaml` |
| Setup & run instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| AI workflow note | `AI_WORKFLOW.md` |
| Walkthrough video URL | `walkthrough-video-url.txt` |
| Screenshots of every flow (25, indexed) | `screenshots/` (see `screenshots/README.md`) |
| Live product URL | **https://ajaia-docs-iqc7.onrender.com/** (`render.yaml` / `Dockerfile` included) |

Note: the live site is on a free tier — the first request after idle can take ~1 minute, and data resets on redeploy (demo users are recreated on every boot).

## Demo data
The site is pre-loaded with sample documents and shares (see README → *Demo data*): sign in as Alice to see owned documents plus one shared by Bob; Bob sees documents shared with him as editor and as view-only; Carol sees a view-only share.

## Test accounts
`alice@ajaia.test`, `bob@ajaia.test`, `carol@ajaia.test` — click an account on the login screen, no password.

## Status
- **Working end to end:** create / rename / edit / autosave / reopen; bold, italic, underline, H1–H3, bulleted & numbered lists; `.txt`/`.md`/`.docx` import into a new document; owner + editor/viewer sharing with owned-vs-shared distinction, role change and revocation; SQLite persistence; validation and error handling; 11 API tests + browser E2E.
- **Stretch features included:** version history (preview + restore), export to Markdown and PDF (print), role-based sharing (editor/viewer).
- **Incomplete / not built:** real-time co-editing (last write wins), real authentication, attachments, comments/suggestions, live presence.
- **Next 2–4 hours:** server-rendered PDF, version diff, optimistic-concurrency guard, Yjs presence, real auth. Details in `ARCHITECTURE.md`.
