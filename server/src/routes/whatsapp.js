// Admin: send an attendee's QR pass on WhatsApp. Mounted inside the admin router (already admin-only).
import { Router } from 'express';
import mongoose from 'mongoose';
import { User } from '../models/index.js';
import { NAME_COLLATION } from '../models/User.js';
import { HttpError } from '../lib/errors.js';
import { guestSummary, sendPassTemplate, toWhatsappNumber, whatsappConfigured } from '../lib/whatsapp.js';
import { config } from '../config.js';
import { signPass, verifyPass } from '../keys.js';
import { normalizePhone } from '../lib/validate.js';
import { toPublicUser } from '../lib/serialize.js';

const router = Router();
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function activeUser(id) {
  const user = mongoose.isValidObjectId(id) ? await User.findById(id).lean() : null;
  if (!user) throw new HttpError(404, 'User not found');
  if (user.status !== 'active') throw new HttpError(409, 'This pass is cancelled');
  if (user.approval && user.approval.status !== 'approved') throw new HttpError(409, 'Approve this registration before sending the pass');
  return user;
}

/** Guests have no phone: their pass goes to the main registrant. */
async function contactPhone(user) {
  if (user.phone) return user.phone;
  const primary = await User.findById(user.primaryId, { phone: 1 }).lean();
  if (!primary?.phone) throw new HttpError(409, 'No mobile number for this pass');
  return primary.phone;
}

/** Everything the send dialog needs. mode "api" = server can send; "manual" = staff send from their own WhatsApp. */
router.get('/users/:id/whatsapp', async (req, res) => {
  const user = await activeUser(req.params.id);
  const phone = await contactPhone(user);
  const familyId = user.primaryId || user._id;
  const family = await User.find({ status: 'active', $or: [{ _id: familyId }, { primaryId: familyId }] }).sort({ memberKey: 1 }).lean();
  // The pass card shows the associate's Employee ID on family members' passes too.
  const familyCode = family.find((u) => String(u._id) === String(familyId))?.employeeCode || null;
  const employeeCode = user.employeeCode || familyCode;
  // Every active pass of the family (main registrant first), so the dialog can send them all in one go.
  const passes = await Promise.all(family.map(async (u) => ({
    user: { ...toPublicUser(u), employeeCode: u.employeeCode || familyCode },
    guests: guestSummary(u),
    qrToken: await signPass(u),
  })));
  res.json({
    passes,
    phone,
    family: family.map((u) => ({ id: String(u._id), fullName: u.fullName })),
    mode: whatsappConfigured() ? 'api' : 'manual',
    to: toWhatsappNumber(phone),
    guests: guestSummary(user),
    eventName: config.eventName,
    appUrl: config.publicAppUrl,
    user: { ...toPublicUser(user), employeeCode },
    qrToken: await signPass(user),
  });
});

/** The new send record: keeps a running count and the previous record (for undo). */
const sendRecord = (user, req, mode, messageId = '') => {
  const { prev: _drop, ...last } = user.whatsapp || {};
  return {
    sentAt: new Date(), sentBy: req.staff?.username || '', messageId, mode,
    count: (user.whatsapp?.count || (user.whatsapp?.sentAt ? 1 : 0)) + 1,
    prev: user.whatsapp ? last : null,
  };
};

const sentResponse = (w) => ({
  whatsappSentAt: w?.sentAt ? new Date(w.sentAt).toISOString() : null,
  whatsappSentBy: w?.sentAt ? w.sentBy || null : null,
  whatsappSentCount: w?.count || (w?.sentAt ? 1 : 0),
});

// Staff sent the pass from their own WhatsApp: record it so the list shows who still needs it. `undo` restores the record before.
router.post('/users/:id/whatsapp/sent', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) && req.body.ids.length ? req.body.ids.map(String) : [req.params.id];
  if (ids.length > 50 || !ids.every((id) => mongoose.isValidObjectId(id))) throw new HttpError(400, 'ids must be pass ids', 'ids');
  const root = await activeUser(req.params.id);
  const familyId = root.primaryId || root._id;
  const users = await User.find({ _id: { $in: ids }, $or: [{ _id: familyId }, { primaryId: familyId }] }).lean();
  if (users.length !== new Set(ids).size) throw new HttpError(404, 'Pass not found in this family');
  const out = {};
  for (const u of users) {
    if (req.body?.undo) {
      if (!u.whatsapp) { out[u._id] = sentResponse(null); continue; }
      const prev = u.whatsapp.prev?.sentAt ? u.whatsapp.prev : null;
      await User.updateOne({ _id: u._id }, { $set: { whatsapp: prev } });
      out[u._id] = sentResponse(prev);
    } else {
      if (u.status !== 'active') continue;
      const whatsapp = sendRecord(u, req, 'manual');
      await User.updateOne({ _id: u._id }, { $set: { whatsapp } });
      out[u._id] = sentResponse(whatsapp);
    }
  }
  res.json({ passes: out });
});

// Passes sent by an outside WhatsApp provider: staff upload the provider's sheet and mark those passes as sent.
// Rows match by pass link or pass code (that one pass), else by Employee ID or mobile (the whole family).
// Last resort, the name: only when exactly one main registrant has it (and the mobile's known first digits agree).
// commit=false only previews. Passes already marked sent are left alone, so importing the same sheet twice changes nothing.
const MAX_IMPORT_ROWS = 20000;
const READY = { status: 'active', $or: [{ approval: null }, { 'approval.status': 'approved' }] };
router.post('/whatsapp/import', async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows?.length) throw new HttpError(400, 'rows must be a non-empty array', 'rows');
  if (rows.length > MAX_IMPORT_ROWS) throw new HttpError(400, `At most ${MAX_IMPORT_ROWS} rows per import`, 'rows');
  const str = (v) => (v == null ? '' : String(v).trim());
  const parsed = await Promise.all(rows.map(async (r, i) => {
    const row = Number.isFinite(Number(r?.row)) ? Number(r.row) : i + 1;
    let id = null;
    const token = str(r?.token).replace(/^.*#/, '');
    if (token) { try { const sub = (await verifyPass(token)).sub; if (mongoose.isValidObjectId(sub)) id = sub; } catch { /* not a valid pass link */ } }
    const phone = normalizePhone(str(r?.phone)).slice(-10);
    const phonePrefix = normalizePhone(str(r?.phonePrefix)).slice(0, 10);
    const name = str(r?.name).replace(/\s+/g, ' ').slice(0, 80);
    return { row, id, code: str(r?.code).toUpperCase(), employeeCode: str(r?.employeeCode).toUpperCase(), phone: phone.length === 10 ? phone : '', phonePrefix, name, failed: !!r?.failed };
  }));
  const use = parsed.filter((p) => !p.failed);
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const [byId, byCode, mains] = await Promise.all([
    User.find({ _id: { $in: uniq(use.map((p) => p.id)) } }, { _id: 1 }).lean(),
    User.find({ code: { $in: uniq(use.map((p) => p.code)) } }, { code: 1 }).lean(),
    User.find({ primaryId: null, $or: [{ employeeCode: { $in: uniq(use.map((p) => p.employeeCode)) } }, { phone: { $in: uniq(use.map((p) => p.phone)) } }] }, { employeeCode: 1, phone: 1 }).lean(),
  ]);
  const ids = new Set(byId.map((u) => String(u._id)));
  const codeId = new Map(byCode.map((u) => [u.code, String(u._id)]));
  const empId = new Map(mains.filter((u) => u.employeeCode).map((u) => [String(u.employeeCode).toUpperCase(), String(u._id)]));
  const phoneId = new Map(mains.filter((u) => u.phone).map((u) => [String(u.phone).slice(-10), String(u._id)]));
  // Name fallback, for rows nothing else matched (e.g. a mobile saved as 9.18959E+11, which keeps only its first digits).
  const nameKey = (n) => n.toLowerCase();
  const unmatched = use.filter((p) => !((p.id && ids.has(p.id)) || codeId.has(p.code) || empId.has(p.employeeCode) || phoneId.has(p.phone)) && p.name);
  const named = unmatched.length
    ? await User.find({ primaryId: null, fullName: { $in: uniq(unmatched.map((p) => p.name)) } }, { fullName: 1, phone: 1 }).collation(NAME_COLLATION).lean()
    : [];
  const byName = new Map();
  for (const u of named) byName.set(nameKey(u.fullName), [...(byName.get(nameKey(u.fullName)) || []), u]);
  const nameMatch = (p) => {
    const found = (byName.get(nameKey(p.name)) || []).filter((u) => !p.phonePrefix || String(u.phone || '').slice(-10).startsWith(p.phonePrefix));
    return found.length === 1 ? String(found[0]._id) : null;
  };
  let matchedByName = 0;
  const passIds = new Set();
  const familyIds = new Set();
  const notFound = [];
  for (const p of use) {
    const one = (p.id && ids.has(p.id) && p.id) || codeId.get(p.code);
    let family = one ? null : empId.get(p.employeeCode) || phoneId.get(p.phone);
    if (!one && !family && p.name && (family = nameMatch(p))) matchedByName++;
    if (one) passIds.add(one);
    else if (family) familyIds.add(family);
    else notFound.push({ row: p.row, name: p.name || p.code || p.employeeCode || p.phone || '' });
  }
  const familyOids = [...familyIds].map((id) => new mongoose.Types.ObjectId(id));
  const targets = await User.find(
    { $or: [{ _id: { $in: [...passIds].map((id) => new mongoose.Types.ObjectId(id)) } }, { _id: { $in: familyOids } }, { primaryId: { $in: familyOids } }] },
    { status: 1, approval: 1, whatsapp: 1 }
  ).lean();
  const ready = (u) => u.status === 'active' && (!u.approval || u.approval.status === 'approved');
  const eligible = targets.filter(ready);
  const toMark = eligible.filter((u) => !u.whatsapp?.sentAt);
  const summary = {
    rows: parsed.length,
    failedInSheet: parsed.length - use.length,
    matchedByName,
    notFound,
    passes: targets.length,
    notEligible: targets.length - eligible.length,
    alreadySent: eligible.length - toMark.length,
    toMark: toMark.length,
    marked: 0,
  };
  if (req.body?.commit === true && toMark.length) {
    const sentBy = `${req.staff?.username || 'admin'} (provider import)`;
    const r = await User.bulkWrite(toMark.map((u) => ({
      updateOne: { filter: { _id: u._id, 'whatsapp.sentAt': null, ...READY }, update: { $set: { whatsapp: { ...sendRecord(u, req, 'provider'), sentBy } } } },
    })));
    summary.marked = r.modifiedCount;
  }
  res.json(summary);
});

router.post('/users/:id/whatsapp', async (req, res) => {
  if (!whatsappConfigured()) throw new HttpError(503, 'WhatsApp API is not configured on the server');
  const user = await activeUser(req.params.id);
  const png = Buffer.from(typeof req.body?.image === 'string' ? req.body.image : '', 'base64');
  if (!png.subarray(0, 8).equals(PNG_MAGIC)) throw new HttpError(400, 'image must be a base64 PNG', 'image');

  const messageId = await sendPassTemplate(user, await contactPhone(user), png);
  const whatsapp = sendRecord(user, req, 'api', messageId);
  await User.updateOne({ _id: user._id }, { $set: { whatsapp } });
  res.json(sentResponse(whatsapp));
});

export default router;
