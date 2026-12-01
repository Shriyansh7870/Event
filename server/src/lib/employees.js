// Employee master list helpers: cleaning imported rows and saving them in bulk.
import { Employee } from '../models/index.js';
import { EMPLOYEE_CODE_RE } from './validate.js';

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
/** Names in the HR export often end in " ." — drop that. */
const cleanName = (v) => clean(v).replace(/(\s*\.)+$/, '').trim();

/** Validates raw rows ({ code, name, designation }); returns the good ones and the reasons others were skipped. */
export function normalizeEmployees(rows) {
  const good = new Map();
  const skipped = [];
  (Array.isArray(rows) ? rows : []).forEach((r, i) => {
    const code = clean(r?.code).replace(/\.0+$/, '');
    const name = cleanName(r?.name);
    const designation = clean(r?.designation).slice(0, 60);
    if (!EMPLOYEE_CODE_RE.test(code)) skipped.push({ row: i + 1, reason: 'Employee code must be 1–15 digits' });
    else if (name.length < 2 || name.length > 80) skipped.push({ row: i + 1, reason: 'Name must be 2–80 characters' });
    else good.set(code, { code, name, designation }); // a later row with the same code wins
  });
  return { rows: [...good.values()], skipped };
}

/** Adds new employees and updates existing ones. With `replace`, employees missing from `rows` are removed. */
export async function saveEmployees(rows, { replace = false } = {}) {
  let added = 0;
  let updated = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const r = await Employee.bulkWrite(chunk.map((e) => ({
      updateOne: { filter: { code: e.code }, update: { $set: { name: e.name, designation: e.designation } }, upsert: true },
    })), { ordered: false });
    added += r.upsertedCount;
    updated += r.modifiedCount;
  }
  const removed = replace ? (await Employee.deleteMany({ code: { $nin: rows.map((e) => e.code) } })).deletedCount : 0;
  return { added, updated, removed, total: await Employee.countDocuments() };
}

export const findEmployee = (code) => Employee.findOne({ code }, { code: 1, name: 1, designation: 1 }).lean();
