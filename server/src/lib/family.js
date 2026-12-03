// Every guest of a registration has their own User (own code + QR) linked to the main registrant by primaryId.
import { User } from '../models/index.js';
import { Checkin } from '../models/Checkin.js';
import { generateCode } from './code.js';
import { toPublicUser } from './serialize.js';
import { firstCheckinMap } from './checkins.js';
import { signPass } from '../keys.js';

// Details from the employee form travel to the guest's own pass (photo shows at the gate).
const memberDetails = (m) => ({
  ...(m.photo ? { photo: m.photo } : {}),
  ...(m.age != null ? { age: m.age } : {}),
  ...(m.gender ? { gender: m.gender } : {}),
  ...(m.food ? { foodPreference: m.food } : {}),
});

/** Creates any missing guest passes. Safe to repeat or run concurrently: (primaryId, memberKey) is unique. */
export async function ensureFamily(primary) {
  const members = [
    ...(primary.adults || []).map((m, i) => ({ memberKey: `a${i}`, fullName: m.name, relation: m.relationship, ...memberDetails(m) })),
    ...(primary.kids || []).map((m, i) => ({ memberKey: `k${i}`, fullName: m.name, relation: 'child', ...memberDetails(m) })),
  ];
  for (const { memberKey, ...data } of members) {
    const key = { primaryId: primary._id, memberKey };
    for (let attempt = 0; ; attempt++) {
      if (await User.exists(key)) break;
      try {
        await User.create({ ...key, ...data, primaryName: primary.fullName, code: generateCode(), status: primary.status, approval: primary.approval ?? null, source: primary.source, batchId: primary.batchId });
        break;
      } catch (err) {
        if (err?.code !== 11000 || attempt >= 4) throw err; // code collision, or created concurrently: check again
      }
    }
  }
  await User.updateOne({ _id: primary._id }, { $set: { familyReady: true } });
}

/** A QR pass is only issued once the registration is approved (null approval = approved). */
export const issuePass = (u) => (!u.approval || u.approval.status === 'approved' ? signPass(u) : null);

/** [{ user, qrToken }] for everyone linked to this main registrant. */
export async function familyPasses(primaryId) {
  const [users, primary] = await Promise.all([
    User.find({ primaryId }).sort({ memberKey: 1 }).lean(),
    User.findById(primaryId, { employeeCode: 1 }).lean(),
  ]);
  const firsts = await firstCheckinMap(users.map((u) => u._id));
  const employeeCode = primary?.employeeCode || null; // guests' passes show the associate's Employee ID
  return Promise.all(users.map(async (u) => ({ user: { ...toPublicUser(u, firsts.get(String(u._id))), employeeCode: u.employeeCode || employeeCode }, qrToken: await issuePass(u) })));
}

/** The Employee ID printed on a pass: the person's own, or for a guest, their main registrant's. */
export async function passEmployeeCode(u) {
  if (u.employeeCode || !u.primaryId) return u.employeeCode || null;
  return (await User.findById(u.primaryId, { employeeCode: 1 }).lean())?.employeeCode || null;
}

/** One-time upgrade of registrations made before guests had their own passes. */
export async function backfillFamilies() {
  const todo = await User.find({ familyReady: { $ne: true }, $or: [{ 'adults.0': { $exists: true } }, { 'kids.0': { $exists: true } }] }, { photo: 0 }).lean();
  for (const u of todo) {
    // The old pass admitted the whole family at once: never issue fresh passes to a family that already entered.
    if (await Checkin.exists({ userId: u._id })) continue;
    await ensureFamily(u);
  }
}
