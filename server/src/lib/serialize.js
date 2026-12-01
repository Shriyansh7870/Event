const ms = (d) => (d ? new Date(d).getTime() : null);
const iso = (d) => (d ? new Date(d).toISOString() : null);

/** Public check-in shape (scannedAt as epoch ms, per CONTRACT.md). */
export function toCheckin(c) {
  if (!c) return null;
  return {
    id: c._id,
    userId: String(c.userId),
    deviceId: c.deviceId,
    deviceName: c.deviceName || '',
    verifiedBy: c.verifiedBy || '',
    scannedAt: ms(c.scannedAt),
    syncedAt: ms(c.syncedAt),
    duplicate: !!c.duplicate,
  };
}

/** Public user shape. `first` = the user's first (non-duplicate) check-in, if any. */
export function toPublicUser(u, first = null) {
  return {
    id: String(u._id),
    code: u.code,
    fullName: u.fullName,
    phone: u.phone || '',
    primaryId: u.primaryId ? String(u.primaryId) : null, // set on guests: the main registrant
    primaryName: u.primaryName || null,
    relation: u.relation || null,
    email: u.email || '',
    // Member photos live on each guest's own pass; leave them out here to keep lists small.
    adults: (u.adults || []).map(({ photo, ...m }) => ({ ...m, hasPhoto: !!photo })),
    kids: (u.kids || []).map(({ photo, ...m }) => ({ ...m, hasPhoto: !!photo })),
    employeeCode: u.employeeCode || null,
    designation: u.designation || null,
    consentAt: iso(u.consentAt),
    foodPreference: u.foodPreference || null,
    gender: u.gender || null,
    age: u.age ?? null,
    transport: u.transport || null,
    notes: u.notes || null,
    organization: u.organization || '',
    photo: u.photo ?? null,
    status: u.status,
    approval: u.approval?.status ?? 'approved', // pending | approved | rejected
    source: u.source || 'self',
    batchId: u.batchId ?? null,
    createdAt: iso(u.createdAt),
    checkedIn: !!first,
    checkedInAt: first ? iso(first.scannedAt) : null,
  };
}
