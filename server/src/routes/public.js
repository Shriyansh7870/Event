import { Router } from 'express';
import { User, NotAttending } from '../models/index.js';
import { HttpError } from '../lib/errors.js';
import { generateCode } from '../lib/code.js';
import { validateRegistration, validateEmployeeRegistration, normalizeEmail, normalizePhone } from '../lib/validate.js';
import { toPublicUser } from '../lib/serialize.js';
import { ensureFamily, familyPasses, issuePass, passEmployeeCode } from '../lib/family.js';
import { firstCheckinFor } from '../lib/checkins.js';
import { verifyPass, getKid, getPublicJwk } from '../keys.js';
import { EMPLOYEE_CODE_RE } from '../lib/validate.js';
import { registerLimiter, lookupLimiter, statusLimiter } from '../middleware/rateLimit.js';
import { config } from '../config.js';
import { findEmployee } from '../lib/employees.js';

const router = Router();

const DUP_MESSAGES = {
  email: 'This email is already registered',
  phone: 'This WhatsApp number is already registered',
  employeeCode: 'This employee code is already registered',
};

// Options for the registration form's dropdowns.
router.get('/form-options', (_req, res) => {
  res.json({ routes: config.transportRoutes, designations: config.designations, coordinators: config.coordinators, maxFamily: 5, registrationOpen: config.registrationOpen });
});

router.get('/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

router.get('/public-key', (_req, res) => {
  res.json({ kid: getKid(), jwk: getPublicJwk(), eventName: config.eventName });
});

router.post('/register', registerLimiter, async (req, res) => {
  if (!config.registrationOpen) throw new HttpError(403, 'Registration is closed. New registrations are no longer accepted.');
  // The associate form sends an employee code; the older/simple form (and the mobile app) does not.
  const employeeForm = req.body?.employeeCode != null;
  let body = req.body;
  if (employeeForm) {
    // Only employees on the company master list may register; their name and designation come from that list.
    const code = String(body.employeeCode ?? '').trim();
    if (!EMPLOYEE_CODE_RE.test(code)) throw new HttpError(400, 'Employee ID must be numbers only (1–15 digits)', 'employeeCode');
    const employee = await findEmployee(code);
    if (!employee) throw new HttpError(403, 'This Employee ID is not in the company records. Contact the IR department.', 'employeeCode');
    body = { ...body, employeeCode: employee.code, fullName: employee.name, designation: employee.designation || 'Associate' };
  }
  const parsed = employeeForm ? validateEmployeeRegistration(body, { routes: config.transportRoutes }) : validateRegistration(body);
  const { attending, ...data } = parsed;

  if (employeeForm && !attending) {
    // Not attending: keep their answer on record (no pass, no QR).
    if (await User.exists({ employeeCode: data.employeeCode })) {
      throw new HttpError(409, 'You are already registered for the event. Contact the organisers to cancel.', 'employeeCode');
    }
    await NotAttending.findOneAndUpdate({ employeeCode: data.employeeCode }, { $set: data }, { upsert: true });
    return res.status(201).json({ notAttending: true, fullName: data.fullName });
  }

  // Friendly pre-check (the unique index below still handles races).
  const clash = await User.findOne({ $or: [...(data.email ? [{ email: data.email }] : []), { phone: data.phone }, ...(data.employeeCode ? [{ employeeCode: data.employeeCode }] : [])] }, { email: 1, phone: 1, employeeCode: 1 }).lean();
  if (clash) {
    const field = data.employeeCode && clash.employeeCode === data.employeeCode ? 'employeeCode' : data.email && clash.email === data.email ? 'email' : 'phone';
    throw new HttpError(409, DUP_MESSAGES[field], field);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const user = await User.create({ ...data, code: generateCode(), approval: { status: 'pending' } });
      await ensureFamily(user); // an interrupted run is completed at the next server start
      if (data.employeeCode) await NotAttending.deleteOne({ employeeCode: data.employeeCode }); // changed their mind
      const qrToken = await issuePass(user); // null until an admin approves
      return res.status(201).json({ user: toPublicUser(user.toObject()), qrToken, members: await familyPasses(user._id) });
    } catch (err) {
      if (err?.code !== 11000) throw err;
      const field = Object.keys(err.keyPattern || err.keyValue || {})[0];
      if (field === 'code') continue; // code collision — retry with a new code
      if (field === 'email' || field === 'phone' || field === 'employeeCode') throw new HttpError(409, DUP_MESSAGES[field], field);
      throw err;
    }
  }
  throw new HttpError(503, 'Could not allocate a pass code, please retry');
});

router.post('/pass/lookup', lookupLimiter, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const phone = normalizePhone(req.body?.phone);
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().replace(/\s+/g, ' ') : '';
  if (!email && (fullName.length < 2 || fullName.length > 80)) throw new HttpError(400, 'Full name is required', 'fullName');
  if (!phone) throw new HttpError(400, 'Phone is required', 'phone');

  const phones = phone.length === 10 ? [phone, `91${phone}`, `0${phone}`] : [phone]; // older registrations may have a prefix
  const user = await User.findOne({ phone: { $in: phones }, ...(email ? { email } : { fullName: { $regex: `^${fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }) }).lean();
  if (!user) throw new HttpError(404, 'No pass found for those details');
  const [first, qrToken] = await Promise.all([firstCheckinFor(user._id), issuePass(user)]);
  res.json({ user: toPublicUser(user, first), qrToken, members: await familyPasses(user._id) });
});

// Verifies the ID against the employee master list. Returns the name and designation on record
// (shown on the form for the employee to confirm) and whether it is already registered.
router.get('/employee-code/:code', statusLimiter, async (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!EMPLOYEE_CODE_RE.test(code)) return res.json({ valid: false, found: false, available: false });
  const employee = await findEmployee(code);
  if (!employee) return res.json({ valid: true, found: false, available: false });
  res.json({
    valid: true, found: true,
    available: !(await User.exists({ employeeCode: code })),
    name: employee.name, designation: employee.designation || '',
  });
});

// The saved pass page polls this until the registration is approved, then gets its QR passes.
// The registrant's id plus their phone number is the credential.
router.post('/pass/status', statusLimiter, async (req, res) => {
  const id = typeof req.body?.id === 'string' ? req.body.id : '';
  const phone = normalizePhone(req.body?.phone);
  const user = /^[a-f0-9]{24}$/i.test(id) && phone ? await User.findOne({ _id: id, phone }).lean() : null;
  if (!user) throw new HttpError(404, 'No pass found for those details');
  const [first, qrToken] = await Promise.all([firstCheckinFor(user._id), issuePass(user)]);
  res.json({ user: toPublicUser(user, first), qrToken, members: await familyPasses(user._id) });
});

const PASS_CODE_RE = /^TFX-[2-9A-HJ-NP-Z]{6}$/;

// Opens a pass from a shared link: <site>/p#<qrToken> or the short <site>/p#<pass code>.
// The token or code is the credential, so contact and family details are left out.
router.post('/pass/open', lookupLimiter, async (req, res) => {
  const given = typeof req.body?.qrToken === 'string' ? req.body.qrToken.trim() : '';
  let user = null;
  let qrToken = null;
  const passCode = given.toUpperCase();
  if (PASS_CODE_RE.test(passCode)) {
    // Short link: a QR pass is issued only for an approved registration, as on "Find my pass".
    user = await User.findOne({ code: passCode }).lean();
    qrToken = user ? await issuePass(user) : null;
    if (!qrToken) user = null;
  } else {
    const payload = await verifyPass(given).catch(() => null);
    user = payload ? await User.findById(payload.sub).lean() : null;
    qrToken = given;
  }
  if (!user) throw new HttpError(404, 'This pass link is not valid');
  const { id, code, fullName, organization, status, approval, checkedIn, checkedInAt, primaryName, relation, photo } = toPublicUser(user, await firstCheckinFor(user._id));
  // Employee ID and photo are printed on the pass, so the link holder already sees them.
  const employeeCode = await passEmployeeCode(user);
  res.json({ user: { id, code, fullName, organization, status, approval, checkedIn, checkedInAt, primaryName, relation, employeeCode, photo }, qrToken });
});

export default router;
