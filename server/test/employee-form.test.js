import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK } from 'jose';

Object.assign(process.env, { MONGODB_URI: '', JWT_SECRET: 'isolated-test-secret-that-is-long-enough', NODE_ENV: 'test', SEED_DEMO: '0', TRANSPORT_ROUTES: 'North,South' });
const { privateKey } = await generateKeyPair('ES256', { extractable: true });
process.env.QR_PRIVATE_JWK = JSON.stringify(await exportJWK(privateKey));
const { connectDB, disconnectDB } = await import('../src/db.js');
const { initModels } = await import('../src/models/index.js');
const { loadKeys } = await import('../src/keys.js');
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
    assert.ok(opts.designations.includes('Engineer'));
    // Employee ID format, designation and consent are enforced.
    const form = { employeeCode: '200200', designation: 'Engineer', consent: true, fullName: 'Asha', phone: '9000000200', attending: 'no' };
    assert.equal((await req('/register', { ...form, employeeCode: 'AB123' })).body.field, 'employeeCode');
    assert.equal((await req('/register', { ...form, designation: 'Pilot' })).body.field, 'designation');
    assert.equal((await req('/register', { ...form, consent: false })).body.field, 'consent');

    // "No" is stored separately, without a pass.
    const no = await req('/register', { employeeCode: '100100', fullName: 'Ravi K', phone: '9000000100', attending: 'no', designation: 'Engineer', consent: true });
    assert.deepEqual([no.status, no.body.notAttending], [201, true]);
    const list = (await req('/admin/not-attending?search=100100', null, true)).body;
    assert.deepEqual([list.total, list.items[0].fullName], [1, 'Ravi K']);
    assert.equal((await req('/admin/stats', null, true)).body.notAttending, 1);

    const full = {
      employeeCode: '100100', designation: 'Engineer', consent: true, fullName: 'Ravi K', phone: '9000000100', attending: 'yes', foodPreference: 'veg', photo: PHOTO, withFamily: 'yes',
      family: [
        { relation: 'spouse', name: 'Meera K', age: 34, food: 'veg', photo: PHOTO },
        { relation: 'child', name: 'Anu K', age: 6, gender: 'female', food: 'nonveg', photo: PHOTO },
      ],
      transportRequired: 'yes', route: 'North', landmark: 'Near metro', notes: 'Peanut allergy',
    };
    // Validation: child gender, unknown route, photo required.
    assert.equal((await req('/register', { ...full, family: [{ ...full.family[1], gender: '' }] })).status, 400);
    assert.equal((await req('/register', { ...full, route: 'Nowhere' })).body.field, 'route');
    assert.equal((await req('/register', { ...full, photo: '' })).body.field, 'photo');

    // Changing to "Yes" registers them and removes the "No" entry.
    assert.deepEqual((await req('/employee-code/100100')).body, { valid: true, available: true });
    const yes = await req('/register', full);
    assert.deepEqual((await req('/employee-code/100100')).body, { valid: true, available: false });
    assert.equal(yes.status, 201);
    assert.equal(yes.body.user.employeeCode, '100100');
    assert.equal(yes.body.members.length, 2);
    assert.equal((await req('/admin/not-attending', null, true)).body.total, 0);
    assert.equal((await req('/register', { ...full, phone: '9000000101' })).body.field, 'employeeCode');
    assert.equal((await req('/register', { employeeCode: '100100', fullName: 'Ravi K', phone: '9000000100', attending: 'no', designation: 'Engineer', consent: true })).status, 409);
    // Cancelling prepares a WhatsApp notice with the reason (sent by staff when no cancel template is configured).
    const cancel = await fetch(`${base}/admin/users/${yes.body.user.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ status: 'cancelled', reason: 'Duplicate entry' }) }).then((r) => r.json());
    assert.equal(cancel.notify.mode, 'manual');
    assert.equal(cancel.notify.to, '919000000100');
    assert.match(cancel.notify.text, /Reason: Duplicate entry/);

    const found = (await req('/admin/users?search=100100', null, true)).body.items;
    assert.ok(found.some((u) => u.employeeCode === '100100'));
    const detail = (await req(`/admin/users/${yes.body.user.id}`, null, true)).body;
    assert.deepEqual(detail.user.transport, { required: true, route: 'North', landmark: 'Near metro' });
    const kid = detail.family.find((m) => m.relation === 'child');
    assert.deepEqual([kid.age, kid.gender, kid.foodPreference, !!kid.photo], [6, 'female', 'nonveg', true]);
    assert.equal(detail.user.kids[0].photo, undefined); // member photos are not repeated in lists
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
});
