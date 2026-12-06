import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK } from 'jose';

Object.assign(process.env, { MONGODB_URI: '', JWT_SECRET: 'isolated-test-secret-that-is-long-enough', NODE_ENV: 'test', REGISTRATION_OPEN: 'true', SEED_DEMO: '0', TRANSPORT_ROUTES: 'North,South' });
const { privateKey } = await generateKeyPair('ES256', { extractable: true });
process.env.QR_PRIVATE_JWK = JSON.stringify(await exportJWK(privateKey));
const { connectDB, disconnectDB } = await import('../src/db.js');
const { initModels } = await import('../src/models/index.js');
const { loadKeys, signPass } = await import('../src/keys.js');
const { User } = await import('../src/models/index.js');
const { signStaffToken } = await import('../src/middleware/auth.js');
const { createApp } = await import('../src/app.js');

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

test('associate form: not attending list, family details and transport', async () => {
  let server;
  try {
    await connectDB();
    await initModels();
    await loadKeys();
    server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const token = await signStaffToken({ _id: '000000000000000000000001', username: 'admin', role: 'admin' });
    const req = async (path, body, auth) => {
      const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };

    const opts = (await req('/form-options')).body;
    assert.deepEqual(opts.routes, ['North', 'South']);

    // Employee master list (admin import). Names ending in " ." are cleaned.
    const imp = await req('/admin/employees/import', { rows: [
      { code: '100100', name: 'Ravi K .', designation: 'Engineer' },
      { code: '200200', name: 'Asha', designation: 'Manager' },
      { code: 'X1', name: 'Bad code', designation: 'Manager' },
    ] }, true);
    assert.deepEqual([imp.status, imp.body.added, imp.body.skipped, imp.body.total], [200, 2, 1, 2]);

    // Only IDs on the master list can register; name and designation come from the list.
    const form = { employeeCode: '200200', designation: 'Engineer', consent: true, fullName: 'Someone else', phone: '9000000200', attending: 'no' };
    assert.equal((await req('/register', { ...form, employeeCode: 'AB123' })).body.field, 'employeeCode');
    const stranger = await req('/register', { ...form, employeeCode: '999999' });
    assert.deepEqual([stranger.status, stranger.body.field], [403, 'employeeCode']);
    assert.deepEqual((await req('/employee-code/999999')).body, { valid: true, found: false, available: false });
    assert.equal((await req('/register', { ...form, consent: false })).body.field, 'consent');

    // "No" is stored separately, without a pass.
    const no = await req('/register', { employeeCode: '100100', fullName: 'Typed name', phone: '9000000100', attending: 'no', designation: 'Pilot', consent: true });
    assert.deepEqual([no.status, no.body.notAttending, no.body.fullName], [201, true, 'Ravi K']);
    const list = (await req('/admin/not-attending?search=100100', null, true)).body;
    assert.deepEqual([list.total, list.items[0].fullName], [1, 'Ravi K']);
    assert.equal((await req('/admin/stats', null, true)).body.notAttending, 1);

    const full = {
      employeeCode: '100100', designation: 'Engineer', consent: true, fullName: 'Ravi K', phone: '9000000100', attending: 'yes', foodPreference: 'veg', photo: PHOTO, withFamily: 'yes',
      family: [
        { relation: 'spouse', name: 'Meera K', age: 34, food: 'veg', photo: PHOTO },
        { relation: 'child', name: 'Anu K', age: 6, gender: 'female', food: 'nonveg', photo: PHOTO },
      ],
      transportRequired: 'yes', route: 'North', notes: 'Peanut allergy',
    };
    // Validation: child gender, unknown route, photo required.
    assert.equal((await req('/register', { ...full, family: [{ ...full.family[1], gender: '' }] })).status, 400);
    assert.equal((await req('/register', { ...full, route: 'Nowhere' })).body.field, 'route');
    assert.equal((await req('/register', { ...full, photo: '' })).body.field, 'photo');

    // Changing to "Yes" registers them and removes the "No" entry.
    const check = { valid: true, found: true, name: 'Ravi K', designation: 'Engineer' };
    assert.deepEqual((await req('/employee-code/100100')).body, { ...check, available: true });
    const yes = await req('/register', full);
    assert.deepEqual((await req('/employee-code/100100')).body, { ...check, available: false });
    assert.equal(yes.status, 201);
    assert.equal(yes.body.user.employeeCode, '100100');
    assert.equal(yes.body.members.length, 2);
    // Family members' passes carry the associate's Employee ID, also when opened from their shared link.
    assert.deepEqual(yes.body.members.map((m) => m.user.employeeCode), ['100100', '100100']);
    const guest = await User.findById(yes.body.members[0].user.id).lean();
    const opened = await fetch(`${base}/pass/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ qrToken: await signPass(guest) }) }).then((r) => r.json());
    assert.equal(opened.user.employeeCode, '100100');
    assert.equal((await req('/admin/not-attending', null, true)).body.total, 0);
    assert.equal((await req('/register', { ...full, phone: '9000000101' })).body.field, 'employeeCode');
    assert.equal((await req('/register', { employeeCode: '100100', fullName: 'Ravi K', phone: '9000000100', attending: 'no', designation: 'Engineer', consent: true })).status, 409);
    // Cancelling prepares a WhatsApp notice with the reason (sent by staff when no cancel template is configured).
    const cancel = await fetch(`${base}/admin/users/${yes.body.user.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ status: 'cancelled', reason: 'Duplicate entry' }) }).then((r) => r.json());
    assert.equal(cancel.notify.mode, 'manual');
    assert.equal(cancel.notify.to, '919000000100');
    assert.match(cancel.notify.text, /Reason: Duplicate entry/);

    // Employees tab: registration status per employee.
    const emps = (await req('/admin/employees', null, true)).body;
    assert.deepEqual(emps.counts, { all: 2, registered: 1, declined: 0, pending: 1 });
    assert.deepEqual(emps.items.map((e) => [e.code, e.status]), [['100100', 'registered'], ['200200', 'pending']]);
    assert.equal((await req('/admin/employees?status=pending&search=asha', null, true)).body.total, 1);

    const found = (await req('/admin/users?search=100100', null, true)).body.items;
    assert.ok(found.some((u) => u.employeeCode === '100100'));
    const detail = (await req(`/admin/users/${yes.body.user.id}`, null, true)).body;
    assert.deepEqual(detail.user.transport, { required: true, route: 'North' });
    const kid = detail.family.find((m) => m.relation === 'child');
    assert.deepEqual([kid.age, kid.gender, kid.foodPreference, !!kid.photo], [6, 'female', 'nonveg', true]);
    assert.equal(detail.user.kids[0].photo, undefined); // member photos are not repeated in lists

    // Deleting a registration removes its family passes and frees the Employee ID; the employee list is untouched.
    const del = (id) => fetch(`${base}/admin/users/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).then(async (r) => ({ status: r.status, body: await r.json() }));
    assert.equal((await del(detail.family[0].id)).status, 409); // family members go with the main registrant
    assert.deepEqual(await del(yes.body.user.id), { status: 200, body: { deleted: 3 } });
    assert.equal((await req(`/admin/users/${detail.family[0].id}`, null, true)).status, 404);
    assert.deepEqual((await req('/employee-code/100100')).body, { ...check, available: true });
    assert.equal((await req('/admin/employees', null, true)).body.counts.all, 2);
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
});
