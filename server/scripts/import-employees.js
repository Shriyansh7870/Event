// Loads the employee master list into the database.
//   node scripts/import-employees.js <file.json|file.csv> [--replace]
// JSON: [{ "code": "80", "name": "…", "designation": "…" }]
// CSV:  E Code,Full Name,Designation (header row first)
// The list holds personal data: keep the file out of git.
import fs from 'node:fs';
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { initModels } from '../src/models/index.js';
import { normalizeEmployees, saveEmployees } from '../src/lib/employees.js';

const [file, ...flags] = process.argv.slice(2);
if (!file) { console.error('Usage: node scripts/import-employees.js <file.json|file.csv> [--replace]'); process.exit(1); }

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const cells = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
  return lines.slice(1).map((l) => { const [code, name, designation] = cells(l); return { code, name, designation }; });
}

const text = fs.readFileSync(file, 'utf8');
const raw = file.endsWith('.json') ? JSON.parse(text) : parseCsv(text);
const { rows, skipped } = normalizeEmployees(raw);
if (!config.mongoUri) { console.error('MONGODB_URI is empty.'); process.exit(1); }
await mongoose.connect(config.mongoUri);
await initModels();
const result = await saveEmployees(rows, { replace: flags.includes('--replace') });
console.log({ read: raw.length, valid: rows.length, skipped: skipped.length, ...result });
if (skipped.length) console.log('Skipped:', skipped.slice(0, 20));
await mongoose.disconnect();
