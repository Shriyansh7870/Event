// Admin: send an attendee's QR pass on WhatsApp. Mounted inside the admin router (already admin-only).
import { Router } from 'express';
import mongoose from 'mongoose';
import { User } from '../models/index.js';
import { HttpError } from '../lib/errors.js';
import { guestSummary, sendPassTemplate, toWhatsappNumber, whatsappConfigured } from '../lib/whatsapp.js';
import { config } from '../config.js';
import { signPass } from '../keys.js';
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
