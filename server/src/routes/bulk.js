// Bulk registration from Excel/CSV + bulk pass (QR token) generation. Mounted inside the admin router.
import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { User, Batch } from '../models/index.js';
import { HttpError } from '../lib/errors.js';
import { generateCode, CODE_ALPHABET } from '../lib/code.js';
import { validateRegistration } from '../lib/validate.js';
import { toPublicUser } from '../lib/serialize.js';
import { firstCheckinMap } from '../lib/checkins.js';
import { signPass } from '../keys.js';
import { config } from '../config.js';

const router = Router();

const MAX_ROWS_PER_CALL = 1000;
const MAX_PASSES = 10_000;

function newBatchId() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `B-${d}-${s}`;
}

const toBatch = (b) => ({
  batchId: b._id,
  fileName: b.fileName,
  createdBy: b.createdBy,
  createdAt: b.createdAt?.toISOString?.() ?? null,
  created: b.created,
  skipped: b.skipped,
  failed: b.failed,
});

router.post('/users/bulk', async (req, res) => {
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || rows.length === 0) throw new HttpError(400, 'rows must be a non-empty array', 'rows');
  if (rows.length > MAX_ROWS_PER_CALL) throw new HttpError(400, `At most ${MAX_ROWS_PER_CALL} rows per request`, 'rows');

  // Batch: create on the first chunk, reuse on later chunks of the same file.
  let batchId = typeof req.body.batchId === 'string' ? req.body.batchId.trim() : '';
  if (batchId) {
    if (!(await Batch.exists({ _id: batchId }))) throw new HttpError(404, 'Unknown batchId', 'batchId');
  } else {
    batchId = newBatchId();
    await Batch.create({
      _id: batchId,
      fileName: typeof req.body.fileName === 'string' ? req.body.fileName.slice(0, 200) : '',
      createdBy: req.staff?.username || '',
    });
  }

  const failed = [];
  const skipped = [];
  const candidates = []; // { row, data }
  const seenEmail = new Map();
  const seenPhone = new Map();

  rows.forEach((r, i) => {
    const row = Number.isFinite(Number(r?.row)) ? Number(r.row) : i + 1;
    let data;
    try {
      // Excel cells may be numbers; photos are not accepted in bulk.
      data = validateRegistration({
        fullName: r?.fullName != null ? String(r.fullName) : '',
        email: r?.email != null ? String(r.email) : '',
        phone: r?.phone,
        organization: r?.organization != null && r.organization !== '' ? String(r.organization) : undefined,
      }, { requireEmail: true });
    } catch (err) {
      if (err instanceof HttpError) return failed.push({ row, field: err.field, error: err.message });
      throw err;
    }
    if (seenEmail.has(data.email)) return skipped.push({ row, field: 'email', error: `Duplicate email in file (row ${seenEmail.get(data.email)})` });
    if (seenPhone.has(data.phone)) return skipped.push({ row, field: 'phone', error: `Duplicate mobile in file (row ${seenPhone.get(data.phone)})` });
    seenEmail.set(data.email, row);
    seenPhone.set(data.phone, row);
    candidates.push({ row, data });
  });

  // Already registered (self-registered, or in an earlier chunk/batch).
  if (candidates.length) {
    const existing = await User.find(
      { $or: [{ email: { $in: candidates.map((c) => c.data.email) } }, { phone: { $in: candidates.map((c) => c.data.phone) } }] },
      { email: 1, phone: 1 }
    ).lean();
    const emails = new Set(existing.map((u) => u.email));
    const phones = new Set(existing.map((u) => u.phone));
    for (let i = candidates.length - 1; i >= 0; i--) {
      const c = candidates[i];
      const field = emails.has(c.data.email) ? 'email' : phones.has(c.data.phone) ? 'phone' : null;
      if (field) {
        skipped.push({ row: c.row, field, error: field === 'email' ? 'Email already registered' : 'Mobile already registered' });
        candidates.splice(i, 1);
      }
    }
  }

  // Insert; retry only rows that lost a pass-code collision. Email/phone races become "skipped".
  const created = [];
  let pending = candidates;
  for (let attempt = 0; attempt < 4 && pending.length; attempt++) {
    // Not `lean`: lean insertMany skips schema defaults and timestamps (status, createdAt).
    const docs = pending.map((c) => ({ ...c.data, photo: null, status: 'active', code: generateCode(), source: 'bulk', batchId }));
    let writeErrors = [];
    try {
      await User.insertMany(docs, { ordered: false });
    } catch (err) {
      if (!err?.writeErrors && err?.code !== 11000) throw err;
      writeErrors = err.writeErrors || [err];
    }
    const failedIdx = new Map(writeErrors.map((we) => [we.index ?? we.err?.index, we]));
    const retry = [];
    pending.forEach((c, i) => {
      const we = failedIdx.get(i);
      if (!we) return;
      const keyPattern = we.err?.keyPattern || we.keyPattern || {};
      const msg = String(we.errmsg || we.err?.errmsg || we.message || '');
      const field = Object.keys(keyPattern)[0] || (msg.includes('email') ? 'email' : msg.includes('phone') ? 'phone' : msg.includes('code') ? 'code' : null);
      if (field === 'code') retry.push(c);
      else if (field === 'email' || field === 'phone') skipped.push({ row: c.row, field, error: `${field === 'email' ? 'Email' : 'Mobile'} already registered` });
      else failed.push({ row: c.row, error: 'Could not save this row' });
    });
    const handled = new Set([...failedIdx.keys()]);
    const okEmails = pending.filter((_, i) => !handled.has(i)).map((c) => c.data.email);
    if (okEmails.length) {
      const inserted = await User.find({ email: { $in: okEmails }, batchId }, { photo: 0 }).lean();
      const byEmail = new Map(inserted.map((u) => [u.email, u]));
      for (const c of pending) {
        const u = byEmail.get(c.data.email);
        if (u) created.push({ row: c.row, u });
      }
    }
    pending = retry;
  }
  for (const c of pending) failed.push({ row: c.row, error: 'Could not allocate a pass code, please retry' });

  const signed = await Promise.all(created.map(async ({ row, u }) => ({ row, user: toPublicUser(u), qrToken: await signPass(u) })));
  signed.sort((a, b) => a.row - b.row);
  skipped.sort((a, b) => a.row - b.row);
  failed.sort((a, b) => a.row - b.row);

  await Batch.updateOne({ _id: batchId }, { $inc: { created: signed.length, skipped: skipped.length, failed: failed.length } });
  res.json({ batchId, created: signed, skipped, failed });
});

router.get('/batches', async (_req, res) => {
  const items = await Batch.find().sort({ createdAt: -1 }).limit(200).lean();
  res.json({ items: items.map(toBatch) });
});

router.post('/passes', async (req, res) => {
  const { batchId, ids, all, approved, unsent } = req.body || {};
  let filter;
  if (approved === true) {
    // Ready to distribute: active passes that are approved (null = approved by default: bulk uploads, pre-approval registrations).
    filter = { status: 'active', $or: [{ approval: null }, { 'approval.status': 'approved' }] };
    // unsent: leave out passes already sent on WhatsApp, so a list for the provider never sends a pass twice.
    if (unsent === true) filter['whatsapp.sentAt'] = null;
  } else if (typeof batchId === 'string' && batchId) filter = { batchId };
  else if (Array.isArray(ids) && ids.length) {
    const valid = ids.filter((id) => mongoose.isValidObjectId(id));
    if (!valid.length) throw new HttpError(400, 'No valid ids', 'ids');
    filter = { _id: { $in: valid.map((id) => new mongoose.Types.ObjectId(id)) } };
  } else if (all === true) filter = {};
  else throw new HttpError(400, 'Provide batchId, ids or all: true');

  // Photos are left out to keep the list small (fetched in chunks via /passes/photos); hasPhoto says who has one.
  const [users, firsts] = await Promise.all([
    User.aggregate([
      { $match: filter },
      { $addFields: { hasPhoto: { $gt: [{ $strLenBytes: { $ifNull: ['$photo', ''] } }, 0] } } },
      { $project: { photo: 0 } },
      { $sort: { fullName: 1 } },
      { $limit: MAX_PASSES },
    ]).collation({ locale: 'en' }),
    firstCheckinMap(),
  ]);
  // Family members' passes show the associate's Employee ID, same as the single "Send pass" image.
  const primaryIds = [...new Set(users.filter((u) => u.primaryId && !u.employeeCode).map((u) => String(u.primaryId)))];
  const primaries = primaryIds.length ? await User.find({ _id: { $in: primaryIds } }, { employeeCode: 1 }).lean() : [];
  const empByPrimary = new Map(primaries.map((p) => [String(p._id), p.employeeCode || null]));
  // When the main registrant is not in the list (already sent), guests still need the employee's name, phone and designation.
  const missing = [...new Set(users.filter((u) => u.primaryId).map((u) => String(u.primaryId)))].filter((id) => !users.some((u) => String(u._id) === id));
  const heads = missing.length ? await User.find({ _id: { $in: missing } }, { fullName: 1, employeeCode: 1, phone: 1, designation: 1 }).lean() : [];
  const headById = new Map(heads.map((h) => [String(h._id), { fullName: h.fullName, employeeCode: h.employeeCode || null, phone: h.phone || '', designation: h.designation || null }]));
  const items = await Promise.all(
    users.map(async (u) => {
      const user = toPublicUser(u, firsts.get(String(u._id)) || null);
      user.hasPhoto = !!u.hasPhoto;
      if (!user.employeeCode && u.primaryId) user.employeeCode = empByPrimary.get(String(u.primaryId)) || null;
      const primary = u.primaryId ? headById.get(String(u.primaryId)) : undefined;
      return { user, qrToken: await signPass(u), ...(primary && { primary }) };
    })
  );
  // appUrl: the public site for personal pass links (empty = the address the admin has open).
  res.json({ items, appUrl: config.publicAppUrl });
});

// Photos for bulk pass images, a few at a time so each response stays small (serverless limit ~6 MB).
export const MAX_PHOTO_IDS = 15;
router.post('/passes/photos', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((id) => mongoose.isValidObjectId(id)) : [];
  if (!ids.length) throw new HttpError(400, 'Provide ids', 'ids');
  if (ids.length > MAX_PHOTO_IDS) throw new HttpError(400, `At most ${MAX_PHOTO_IDS} ids per call`, 'ids');
  const users = await User.find({ _id: { $in: ids }, photo: { $nin: [null, ''] } }, { photo: 1 }).lean();
  res.json({ photos: Object.fromEntries(users.map((u) => [String(u._id), u.photo])) });
});

export default router;
