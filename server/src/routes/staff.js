import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Staff } from '../models/index.js';
import { HttpError } from '../lib/errors.js';
import { signStaffToken } from '../middleware/auth.js';
import { loginLimiter } from '../middleware/rateLimit.js';

const router = Router();

export const toStaff = (s) => ({ id: String(s._id), username: s.username, phone: s.phone || null, name: s.name || '', role: s.role, createdAt: s.createdAt ?? null });

/** Login id: a mobile number (any format, last 10 digits) or, for older accounts such as the main admin, a username. */
export function loginKey(raw) {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (/^[+\d\s()-]+$/.test(v)) return v.replace(/\D/g, '').slice(-10);
  return v.toLowerCase();
}

router.post('/login', loginLimiter, async (req, res) => {
  const username = loginKey(req.body?.phone ?? req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username) throw new HttpError(400, 'Mobile number is required', 'phone');
  if (!password) throw new HttpError(400, 'Password is required', 'password');

  const staff = await Staff.findOne({ username, disabled: { $ne: true } }).lean();
  const ok = staff && (await bcrypt.compare(password, staff.passwordHash));
  if (!ok) throw new HttpError(401, 'Invalid mobile number or password');

  const token = await signStaffToken(staff);
  res.json({ token, staff: { username: staff.username, phone: staff.phone || null, name: staff.name || '', role: staff.role } });
});

export default router;
