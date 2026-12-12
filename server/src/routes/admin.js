import { Router } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, Checkin, Device, Staff, NotAttending, Employee } from '../models/index.js';
import { normalizeEmployees, saveEmployees } from '../lib/employees.js';
import { HttpError } from '../lib/errors.js';
import { toCheckin, toPublicUser } from '../lib/serialize.js';
import { escapeRegex, normalizePhone } from '../lib/validate.js';
import { firstCheckinMap, firstCheckinFor } from '../lib/checkins.js';
import { requireStaff, requireRole, forgetStaff } from '../middleware/auth.js';
import { toStaff } from './staff.js';
import bulkRoutes from './bulk.js';
import whatsappRoutes from './whatsapp.js';
import { cancelApiReady, cancelNoticeText, sendCancelNotice, toWhatsappNumber } from '../lib/whatsapp.js';
import { config } from '../config.js';

const router = Router();
router.use(requireStaff, requireRole('admin'));
router.use(bulkRoutes);
router.use(whatsappRoutes);

/** Admin-only user shape: public fields plus WhatsApp and cancellation details. */
const toAdminUser = (u, first) => ({
  ...toPublicUser(u, first),
  whatsappSentAt: u.whatsapp?.sentAt?.toISOString() ?? null,
  whatsappSentBy: u.whatsapp?.sentBy || null,
  whatsappSentCount: u.whatsapp?.count || (u.whatsapp?.sentAt ? 1 : 0),
  cancelReason: u.cancellation?.reason ?? null,
  cancelledAt: u.cancellation?.at?.toISOString() ?? null,
  cancelledBy: u.cancellation?.by ?? null,
  approvalNote: u.approval?.note ?? null,
  approvedAt: u.approval?.at?.toISOString() ?? null,
  approvedBy: u.approval?.by ?? null,
});

const HOUR = 60 * 60 * 1000;

router.get('/stats', async (_req, res) => {
  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const windowStart = Math.floor(now / HOUR) * HOUR - 11 * HOUR;

  const [totalUsers, checkedIn, duplicates, registrationsToday, devices, recentRaw, windowRows, awaitingApproval, notAttending, employees] = await Promise.all([
    User.countDocuments(),
    Checkin.countDocuments({ duplicate: false }),
    Checkin.countDocuments({ duplicate: true }),
    User.countDocuments({ createdAt: { $gte: startOfToday } }),
    Device.find().sort({ lastSyncAt: -1 }).lean(),
    Checkin.find().sort({ scannedAt: -1 }).limit(10).lean(),
    Checkin.find({ duplicate: false, scannedAt: { $gte: new Date(windowStart) } }, { scannedAt: 1 }).lean(),
    User.countDocuments({ 'approval.status': 'pending' }),
    NotAttending.countDocuments(),
    Employee.estimatedDocumentCount(),
  ]);

  const recentUsers = await User.find({ _id: { $in: recentRaw.map((c) => c.userId) } }, { fullName: 1, code: 1 }).lean();
  const userById = new Map(recentUsers.map((u) => [String(u._id), u]));

  const buckets = Array.from({ length: 12 }, (_, i) => ({ hour: new Date(windowStart + i * HOUR).toISOString(), count: 0 }));
  for (const r of windowRows) {
    const idx = Math.floor((r.scannedAt.getTime() - windowStart) / HOUR);
    if (idx >= 0 && idx < 12) buckets[idx].count++;
  }

  res.json({
    totalUsers,
    checkedIn,
    pending: Math.max(0, totalUsers - checkedIn),
    duplicates,
    registrationsToday,
    awaitingApproval,
    notAttending,
    employees,
    devices: devices.map((d) => ({
      deviceId: d._id,
      deviceName: d.deviceName,
      count: d.count,
      lastSyncAt: d.lastSyncAt ? d.lastSyncAt.toISOString() : null,
    })),
    recent: recentRaw.map((c) => {
      const u = userById.get(String(c.userId));
      return { ...toCheckin(c), user: u ? { fullName: u.fullName, code: u.code } : null };
    }),
    hourly: buckets,
  });
});

// One row per registration: the main registrant, with their guests nested in `members`.
// Searching a guest's name or code finds their registration.
router.get('/users', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = ['checked', 'pending', 'approval', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'all';
  // WhatsApp: "unsent" = approved passes still to send, "sent" = sent at least once.
  const wa = ['sent', 'unsent'].includes(req.query.wa) ? req.query.wa : '';
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));

  const MAIN = { primaryId: null };
  // A registration counts as "checked in" once anyone in the family has entered.
  const checkedUsers = await User.find({ _id: { $in: await Checkin.distinct('userId', { duplicate: false }) } }, { primaryId: 1 }).lean();
  const familyChecked = [...new Set(checkedUsers.map((u) => String(u.primaryId || u._id)))].map((id) => new mongoose.Types.ObjectId(id));

  // Approved = an active pass that needs no more review (approval null means approved: bulk uploads, older registrations).
  const APPROVED = { status: 'active', 'approval.status': { $nin: ['pending', 'rejected'] } };
  const filter = { ...MAIN };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const or = [{ fullName: rx }, { email: rx }, { code: rx }, { employeeCode: rx }, { organization: rx }];
    // Codes also match without the dash or prefix: "wq67r8", "TFXWQ67R8".
    const alnum = search.replace(/[^a-z0-9]/gi, '');
    if (alnum.length >= 3) or.push({ code: new RegExp(alnum.split('').join('-?'), 'i') });
    const digits = normalizePhone(search);
    if (digits.length >= 3) or.push({ phone: new RegExp(digits) });
    const guestOr = [{ fullName: rx }, { code: rx }, ...(alnum.length >= 3 ? [{ code: new RegExp(alnum.split('').join('-?'), 'i') }] : [])];
    or.push({ _id: { $in: await User.distinct('primaryId', { primaryId: { $ne: null }, $or: guestOr }) } });
    filter.$or = or;
  }
  if (status === 'approval') filter['approval.status'] = 'pending';
  else if (status === 'approved') Object.assign(filter, APPROVED);
  else if (status === 'rejected') filter['approval.status'] = 'rejected';
  else if (status === 'checked') filter._id = { $in: familyChecked };
  else if (status === 'pending') filter._id = { $nin: familyChecked };
  // The WhatsApp filter narrows whichever status tab is selected.
  const SENT = { 'whatsapp.sentAt': { $ne: null } };
  const UNSENT = { ...APPROVED, 'whatsapp.sentAt': null };
  if (wa === 'sent') filter.$and = [SENT];
  else if (wa === 'unsent') filter.$and = [UNSENT];

  const [total, mains, all, awaiting, checked, approved, rejected, waSent, waUnsent] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(MAIN),
    User.countDocuments({ ...MAIN, 'approval.status': 'pending' }),
    User.countDocuments({ ...MAIN, _id: { $in: familyChecked } }),
    User.countDocuments({ ...MAIN, ...APPROVED }),
    User.countDocuments({ ...MAIN, 'approval.status': 'rejected' }),
    User.countDocuments({ ...MAIN, ...SENT }),
    User.countDocuments({ ...MAIN, ...UNSENT }),
  ]);
  const guests = await User.find({ primaryId: { $in: mains.map((u) => u._id) } }).sort({ memberKey: 1 }).lean();
  const firsts = await firstCheckinMap([...mains, ...guests].map((u) => u._id));
  const byPrimary = new Map();
  for (const g of guests) {
    const k = String(g.primaryId);
    if (!byPrimary.has(k)) byPrimary.set(k, []);
    byPrimary.get(k).push(toAdminUser(g, firsts.get(String(g._id))));
  }

  res.json({
    items: mains.map((u) => ({ ...toAdminUser(u, firsts.get(String(u._id))), members: byPrimary.get(String(u._id)) || [] })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    counts: { all, approval: awaiting, approved, rejected, checked, pending: all - checked, waSent, waUnsent },
  });
});

router.patch('/users/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const { status } = req.body ?? {};
  if (!['active', 'cancelled'].includes(status)) throw new HttpError(400, 'status must be active or cancelled', 'status');
  let cancellation = null; // reactivating clears it
  if (status === 'cancelled') {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().replace(/\s+/g, ' ') : '';
    if (reason.length < 3 || reason.length > 300) throw new HttpError(400, 'Enter a reason of 3–300 characters', 'reason');
    cancellation = { reason, at: new Date(), by: req.staff?.username || '' };
  }
  const current = await User.findById(req.params.id, { primaryId: 1 }).lean();
  if (status === 'active' && current?.primaryId && (await User.exists({ _id: current.primaryId, status: 'cancelled' }))) {
    throw new HttpError(409, 'The main registrant is cancelled. Reactivate them first.');
  }
  const user = await User.findByIdAndUpdate(req.params.id, { $set: { status, cancellation } }, { new: true }).lean();
  if (!user) throw new HttpError(404, 'User not found');
  // Guests follow their main registrant; only guests cancelled that way are reactivated with them.
  if (!user.primaryId) {
    if (cancellation) await User.updateMany({ primaryId: user._id, status: 'active' }, { $set: { status, cancellation: { ...cancellation, viaPrimary: true } } });
    else await User.updateMany({ primaryId: user._id, 'cancellation.viaPrimary': true }, { $set: { status, cancellation: null } });
  }
  // Tell the registrant on WhatsApp, with the reason. Guests have no number: the main registrant is told.
  let notify = null;
  if (cancellation) {
    const phone = user.phone || (await User.findById(user.primaryId, { phone: 1 }).lean())?.phone;
    if (phone) {
      const text = cancelNoticeText(user, cancellation.reason);
      notify = { mode: 'manual', to: toWhatsappNumber(phone), text };
      if (cancelApiReady()) {
        try {
          await sendCancelNotice(user, phone, cancellation.reason);
          notify = { mode: 'api', sent: true, to: notify.to };
        } catch (err) {
          notify = { ...notify, error: err.message || 'WhatsApp send failed' }; // staff can still send it by hand
        }
      }
    }
  }
  res.json({ user: toAdminUser(user, await firstCheckinFor(user._id)), notify });
});

// Full record for the "View" dialog: everything from the registration form, plus check-in and family.
router.get('/users/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const user = await User.findById(req.params.id).lean();
  if (!user) throw new HttpError(404, 'User not found');
  const rootId = user.primaryId || user._id;
  const family = await User.find({ $or: [{ _id: rootId }, { primaryId: rootId }], _id: { $ne: user._id } }).sort({ primaryId: 1, memberKey: 1 }).lean();
  const firsts = await firstCheckinMap([user._id, ...family.map((u) => u._id)]);
  const first = firsts.get(String(user._id));
  res.json({
    user: toAdminUser(user, first),
    checkin: first ? { ...toCheckin(first), scannedAt: first.scannedAt.toISOString() } : null,
    updatedAt: user.updatedAt?.toISOString() ?? null,
    family: family.map((u) => toAdminUser(u, firsts.get(String(u._id)))),
  });
});

// Permanently deletes a registration (e.g. a test entry) with its family passes and check-ins,
// so that Employee ID can register again. Family members are removed with their main registrant only.
router.delete('/users/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const user = await User.findById(req.params.id, { primaryId: 1, fullName: 1 }).lean();
  if (!user) throw new HttpError(404, 'User not found');
  if (user.primaryId) throw new HttpError(409, 'Family passes are deleted with the main registrant');
  const family = await User.find({ primaryId: user._id }, { _id: 1 }).lean();
  const ids = [user._id, ...family.map((f) => f._id)];
  await Checkin.deleteMany({ userId: { $in: ids } });
  const { deletedCount } = await User.deleteMany({ _id: { $in: ids } });
  console.log(`[admin] ${req.staff?.username || 'admin'} deleted registration ${user.fullName} (${deletedCount} passes)`);
  res.json({ deleted: deletedCount });
});

/** Deletes check-ins (first entries and repeat scans) and takes them off the gate devices' counters. */
async function removeCheckins(filter) {
  const list = await Checkin.find(filter, { deviceId: 1 }).lean();
  if (!list.length) return 0;
  const { deletedCount } = await Checkin.deleteMany({ _id: { $in: list.map((c) => c._id) } });
  const perDevice = new Map();
  for (const c of list) perDevice.set(c.deviceId, (perDevice.get(c.deviceId) || 0) + 1);
  await Promise.all([...perDevice].map(([id, n]) => Device.updateOne({ _id: id }, { $inc: { count: -n } })));
  await Device.updateMany({ count: { $lt: 0 } }, { $set: { count: 0 } });
  return deletedCount;
}

// Undo a gate check-in (e.g. a test scan): the pass shows "Not arrived" again and can be scanned in.
// Gate phones drop it at their next sync.
router.delete('/users/:id/checkins', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const user = await User.findById(req.params.id, { fullName: 1 }).lean();
  if (!user) throw new HttpError(404, 'User not found');
  const removed = await removeCheckins({ userId: user._id });
  console.log(`[admin] ${req.staff?.username || 'admin'} undid the check-in of ${user.fullName} (${removed} scans)`);
  res.json({ removed });
});

// Clears every check-in, for test scans before the event. The caller must send confirm: "CLEAR".
router.post('/checkins/clear', async (req, res) => {
  if (req.body?.confirm !== 'CLEAR') throw new HttpError(400, 'Type CLEAR to confirm', 'confirm');
  const removed = await removeCheckins({});
  console.log(`[admin] ${req.staff?.username || 'admin'} cleared all check-ins (${removed} scans)`);
  res.json({ removed });
});

// Approve or reject a self-registration. A main registrant's decision applies to their guests too.
router.post('/users/:id/approval', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const decision = req.body?.decision;
  if (!['approved', 'rejected'].includes(decision)) throw new HttpError(400, 'decision must be approved or rejected', 'decision');
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().replace(/\s+/g, ' ') : '';
  if (decision === 'rejected' && note.length < 3) throw new HttpError(400, 'Enter a reason of 3–300 characters', 'note');
  if (note.length > 300) throw new HttpError(400, 'Keep the note under 300 characters', 'note');

  const current = await User.findById(req.params.id, { primaryId: 1, status: 1 }).lean();
  if (!current) throw new HttpError(404, 'User not found');
  if (current.status === 'cancelled') throw new HttpError(409, 'This pass is cancelled');
  if (decision === 'approved' && current.primaryId) {
    const primary = await User.findById(current.primaryId, { approval: 1 }).lean();
    if (primary?.approval && primary.approval.status !== 'approved') throw new HttpError(409, 'Approve the main registrant first');
  }
  const approval = { status: decision, note, at: new Date(), by: req.staff?.username || '' };
  const user = await User.findByIdAndUpdate(req.params.id, { $set: { approval } }, { new: true }).lean();
  if (!user.primaryId) await User.updateMany({ primaryId: user._id }, { $set: { approval } });
  res.json({ user: toAdminUser(user, await firstCheckinFor(user._id)) });
});

// Associates who answered "No" to attending.
router.get('/not-attending', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
  const filter = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const digits = normalizePhone(search);
    filter.$or = [{ fullName: rx }, { employeeCode: rx }, { designation: rx }, ...(digits.length >= 3 ? [{ phone: new RegExp(digits) }] : [])];
  }
  const [total, rows] = await Promise.all([
    NotAttending.countDocuments(filter),
    NotAttending.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({
    items: rows.map((r) => ({ id: String(r._id), employeeCode: r.employeeCode, designation: r.designation || null, fullName: r.fullName, phone: r.phone, createdAt: r.createdAt?.toISOString(), updatedAt: r.updatedAt?.toISOString() })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// ---------- Employee master list ----------
// Everyone on this list may register; the tab shows who has registered, declined or not responded yet.
const EMPLOYEE_STATUSES = ['registered', 'declined', 'pending'];

router.get('/employees', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = EMPLOYEE_STATUSES.includes(req.query.status) ? req.query.status : '';
  const designation = typeof req.query.designation === 'string' ? req.query.designation.trim() : '';
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

  const [regCodes, naCodes, designations] = await Promise.all([
    User.distinct('employeeCode', { employeeCode: { $type: 'string' } }),
    NotAttending.distinct('employeeCode'),
    Employee.distinct('designation'),
  ]);
  const byStatus = {
    registered: { code: { $in: regCodes } },
    declined: { code: { $in: naCodes } },
    pending: { code: { $nin: [...regCodes, ...naCodes] } },
  };
  const base = {};
  if (designation) base.designation = designation;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    base.$or = [{ name: rx }, { code: /^\d+$/.test(search) ? new RegExp(`^${search}`) : rx }];
  }
  const filter = status ? { ...base, ...byStatus[status] } : base;

  const [total, rows, all, registered, declined] = await Promise.all([
    Employee.countDocuments(filter),
    Employee.find(filter).collation({ locale: 'en', numericOrdering: true }).sort({ code: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Employee.countDocuments(base),
    Employee.countDocuments({ ...base, ...byStatus.registered }),
    Employee.countDocuments({ ...base, ...byStatus.declined }),
  ]);

  // Registration details for the rows on this page.
  const codes = rows.map((r) => r.code);
  const users = await User.find({ employeeCode: { $in: codes } }, { employeeCode: 1, code: 1, phone: 1, approval: 1, status: 1, createdAt: 1 }).lean();
  const regByCode = new Map(users.map((u) => [u.employeeCode, u]));
  const naSet = new Set(naCodes);

  res.json({
    items: rows.map((r) => {
      const u = regByCode.get(r.code);
      return {
        code: r.code, name: r.name, designation: r.designation || '',
        status: u ? 'registered' : naSet.has(r.code) ? 'declined' : 'pending',
        registration: u ? { id: String(u._id), passCode: u.code, phone: u.phone, approval: u.approval?.status || 'approved', cancelled: u.status === 'cancelled', at: u.createdAt?.toISOString() } : null,
      };
    }),
    total, page, pages: Math.max(1, Math.ceil(total / limit)),
    counts: { all, registered, declined, pending: all - registered - declined },
    designations: designations.filter(Boolean).sort(),
  });
});

// Upload of the HR master list: { rows: [{ code, name, designation }], replace?: boolean }.
router.post('/employees/import', async (req, res) => {
  const { rows, skipped } = normalizeEmployees(req.body?.rows);
  if (!rows.length) throw new HttpError(400, 'No valid employees found in the file');
  const result = await saveEmployees(rows, { replace: req.body?.replace === true });
  res.json({ ...result, skipped: skipped.length, skippedRows: skipped.slice(0, 20) });
});

router.post('/employees', async (req, res) => {
  const { rows, skipped } = normalizeEmployees([req.body]);
  if (!rows.length) throw new HttpError(400, skipped[0]?.reason || 'Invalid employee');
  if (await Employee.exists({ code: rows[0].code })) throw new HttpError(409, 'An employee with this code already exists', 'code');
  await Employee.create(rows[0]);
  res.status(201).json({ employee: rows[0] });
});

router.delete('/employees/:code', async (req, res) => {
  const r = await Employee.deleteOne({ code: String(req.params.code) });
  if (!r.deletedCount) throw new HttpError(404, 'Employee not found');
  res.json({ ok: true });
});

router.get('/duplicates', async (_req, res) => {
  const dups = await Checkin.find({ duplicate: true }).sort({ scannedAt: -1 }).limit(1000).lean();
  const userIds = [...new Set(dups.map((c) => String(c.userId)))];
  const [users, firsts] = await Promise.all([
    User.find({ _id: { $in: userIds } }).lean(),
    firstCheckinMap(userIds),
  ]);
  const userById = new Map(users.map((u) => [String(u._id), u]));
  res.json({
    items: dups.map((c) => {
      const uid = String(c.userId);
      const u = userById.get(uid);
      const first = firsts.get(uid);
      return { checkin: toCheckin(c), user: u ? toPublicUser(u, first) : null, firstCheckin: toCheckin(first) };
    }),
  });
});

const csvCell = (v) => {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The public site for personal pass links: PUBLIC_APP_URL, else the site the admin has open (same as the Send dialog). */
function siteUrl(req) {
  if (config.publicAppUrl) return config.publicAppUrl;
  try { return new URL(req.get('referer')).origin; } catch { /* no referer */ }
  return `${req.protocol}://${req.get('x-forwarded-host') || req.get('host')}`;
}

router.get('/export.csv', async (req, res) => {
  const [users, firsts] = await Promise.all([
    User.find({}, { photo: 0, 'adults.photo': 0, 'kids.photo': 0 }).sort({ createdAt: 1 }).lean(),
    firstCheckinMap(),
  ]);
  const header = ['code', 'employeeCode', 'designation', 'fullName', 'relation', 'mainRegistrant', 'gender', 'age', 'foodPreference', 'email', 'phone', 'organization', 'transport', 'route', 'landmark', 'notes', 'status', 'approval', 'registeredAt', 'checkedIn', 'checkedInAt', 'device', 'verifiedBy', 'cancelReason', 'cancelledAt', 'cancelledBy', 'approvalNote', 'reviewedAt', 'reviewedBy', 'whatsappSentAt', 'whatsappSentBy', 'whatsappSentCount', 'passLink'];
  const lines = [header.join(',')];
  const site = siteUrl(req);
  // The same short personal link as on WhatsApp (<site>/p#<pass code>); only approved, active passes get one.
  const usable = (u) => u.status === 'active' && (!u.approval || u.approval.status === 'approved');
  for (const u of users) {
    const f = firsts.get(String(u._id));
    lines.push(
      [
        u.code, u.employeeCode, u.designation, u.fullName, u.relation, u.primaryName, u.gender, u.age, u.foodPreference, u.email, u.phone, u.organization, u.transport ? (u.transport.required ? 'yes' : 'no') : '', u.transport?.route, u.transport?.landmark, u.notes, u.status, u.approval?.status ?? 'approved',
        u.createdAt?.toISOString(),
        f ? 'yes' : 'no',
        f ? f.scannedAt.toISOString() : '',
        f ? f.deviceName || f.deviceId : '',
        f ? f.verifiedBy : '',
        u.cancellation?.reason, u.cancellation?.at?.toISOString(), u.cancellation?.by,
        u.approval?.note, u.approval?.at?.toISOString(), u.approval?.by,
        u.whatsapp?.sentAt?.toISOString(), u.whatsapp?.sentBy, u.whatsapp?.sentAt ? (u.whatsapp.count || 1) : '',
        usable(u) ? `${site}/p#${u.code}` : '',
      ].map(csvCell).join(',')
    );
  }
  const date = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="teck-fluence-x-attendees-${date}.csv"`);
  res.send('﻿' + lines.join('\r\n') + '\r\n');
});

router.get('/staff', async (_req, res) => {
  const items = await Staff.find({ disabled: { $ne: true } }, { passwordHash: 0 }).sort({ createdAt: 1 }).lean();
  res.json({ items: items.map(toStaff) });
});

// New staff sign in with their mobile number, which is also their username.
router.post('/staff', async (req, res) => {
  const phone = typeof req.body?.phone === 'string' || typeof req.body?.phone === 'number' ? String(req.body.phone).replace(/\D/g, '').slice(-10) : '';
  const password = req.body?.password === undefined ? 'Test123' : (typeof req.body.password === 'string' ? req.body.password : '');
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
  const role = req.body?.role ?? 'verifier';
  if (name.length < 2) throw new HttpError(400, 'Enter the name', 'name');
  if (!/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, 'Enter a valid 10-digit mobile number', 'phone');
  if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters', 'password');
  if (!['admin', 'verifier'].includes(role)) throw new HttpError(400, 'role must be admin or verifier', 'role');
  if (await Staff.exists({ username: phone, disabled: { $ne: true } })) throw new HttpError(409, 'This mobile number already has a login', 'phone');

  try {
    const staff = await Staff.create({ username: phone, phone, name, role, passwordHash: await bcrypt.hash(password, 10) });
    res.status(201).json({ staff: toStaff(staff) });
  } catch (err) {
    if (err?.code === 11000) throw new HttpError(409, 'This mobile number already has a login', 'phone');
    throw err;
  }
});

// Removes a login (e.g. the old gate1, gate2). It stops working at once, also on phones already signed in.
router.delete('/staff/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Staff not found');
  const staff = await Staff.findOne({ _id: req.params.id, disabled: { $ne: true } }).lean();
  if (!staff) throw new HttpError(404, 'Staff not found');
  if (String(staff._id) === String(req.staff?.id)) throw new HttpError(409, 'You cannot delete your own login');
  if (staff.role === 'admin' && (await Staff.countDocuments({ role: 'admin', disabled: { $ne: true } })) <= 1) {
    throw new HttpError(409, 'Keep at least one admin login');
  }
  await Staff.updateOne({ _id: staff._id }, { $set: { disabled: true, username: `deleted-${staff._id}` } });
  forgetStaff(staff._id);
  console.log(`[admin] ${req.staff?.username || 'admin'} deleted the login of ${staff.name || staff.username} (${staff.username})`);
  res.json({ deleted: true });
});

export default router;
