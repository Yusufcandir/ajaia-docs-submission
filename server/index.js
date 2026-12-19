import fs from 'node:fs';
import path from 'node:path';
import { openDb } from './db.js';
import { createApp } from './app.js';

const file = process.env.DB_PATH || './data/app.db';
fs.mkdirSync(path.dirname(file), { recursive: true });
const interval = process.env.VERSION_INTERVAL_MS;
const app = createApp(openDb(file), interval ? { versionIntervalMs: Number(interval) } : {});
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Ajaia Docs listening on http://localhost:${port}`));
