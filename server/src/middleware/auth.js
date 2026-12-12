import { SignJWT, jwtVerify } from 'jose';
import { getStaffSecret } from '../keys.js';
import { HttpError } from '../lib/errors.js';
import { Staff } from '../models/index.js';

// Deleted (disabled) staff: their tokens stop working. Checked per request, cached briefly to spare the database.
const DISABLED_TTL_MS = 30_000;
const disabledCache = new Map(); // staff id -> { disabled, at }
async function isDisabled(id) {
  const hit = disabledCache.get(id);
  if (hit && Date.now() - hit.at < DISABLED_TTL_MS) return hit.disabled;
  const disabled = !!(await Staff.exists({ _id: id, disabled: true }));
  disabledCache.set(id, { disabled, at: Date.now() });
  return disabled;
}
export const forgetStaff = (id) => disabledCache.delete(String(id));

export function signStaffToken(staff) {
  return new SignJWT({ username: staff.username, name: staff.name || '', role: staff.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(staff._id))
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getStaffSecret());
}

export async function requireStaff(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) throw new HttpError(401, 'Missing staff token');
  try {
    const { payload } = await jwtVerify(token, getStaffSecret(), { algorithms: ['HS256'] });
    req.staff = { id: payload.sub, username: payload.username, name: payload.name, role: payload.role };
  } catch {
    throw new HttpError(401, 'Invalid or expired staff token');
  }
  if (await isDisabled(req.staff.id)) throw new HttpError(401, 'This login was removed. Ask an admin for a new one.');
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.staff || !roles.includes(req.staff.role)) throw new HttpError(403, 'Insufficient permissions');
  next();
};
