# Submission contents

| Item | Location |
|---|---|
| Source code | `server/`, `client/src/`, `test/`, `package.json`, `Dockerfile`, `render.yaml` |
| Setup & run instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| AI workflow note | `AI_WORKFLOW.md` |
| Walkthrough video URL | `walkthrough-video-url.txt` |
| Screenshots of the flows | `screenshots/` (login/list, formatted editor, import error, share dialog, shared list, view-only) |
| Live product URL | **TODO: add after deploying** (`render.yaml` / `Dockerfile` included) |

## Test accounts
`alice@ajaia.test`, `bob@ajaia.test`, `carol@ajaia.test` — click an account on the login screen, no password.

## Status
- **Working end to end:** create / rename / edit / autosave / reopen; bold, italic, underline, H1–H3, bulleted & numbered lists; `.txt`/`.md`/`.docx` import into a new document; owner + editor/viewer sharing with owned-vs-shared distinction and revocation; SQLite persistence; validation and error handling; 7 API tests + browser E2E.
- **Incomplete / not built:** real-time co-editing (last write wins), real authentication, attachments, export, comments, version history.
- **Next 2–4 hours:** version history + Markdown/PDF export, optimistic-concurrency guard, Yjs presence, real auth. Details in `ARCHITECTURE.md`.
