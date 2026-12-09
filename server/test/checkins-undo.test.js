import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK } from 'jose';

Object.assign(process.env, { MONGODB_URI: '', JWT_SECRET: 'isolated-test-secret-that-is-long-enough', NODE_ENV: 'test', REGISTRATION_OPEN: 'true', SEED_DEMO: '0' });
const { privateKey } = await generateKeyPair('ES256', { extractable: true });
process.env.QR_PRIVATE_JWK = JSON.stringify(await exportJWK(privateKey));
const { connectDB, disconnectDB } = await import('../src/db.js');
const { initModels, User, Checkin, Device } = await import('../src/models/index.js');
const { loadKeys } = await import('../src/keys.js');
const { signStaffToken } = await import('../src/middleware/auth.js');
const { createApp } = await import('../src/app.js');

test('undo one check-in and clear all check-ins', async () => {
  let server;
  try {
    await connectDB();
    await initModels();
    await loadKeys();
    server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const admin = await signStaffToken({ _id: '000000000000000000000001', username: 'admin', role: 'admin' });
    const gate = await signStaffToken({ _id: '000000000000000000000002', username: 'gate', role: 'verifier' });
    const req = async (method, path, body, t = admin) => {
      const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: body && JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };
    const [a, b] = await User.insertMany([{ fullName: 'Asha', phone: '9000000001', code: 'TFX-AAAAA2' }, { fullName: 'Bala', phone: '9000000002', code: 'TFX-BBBBB2' }]);
    const scan = (id, userId) => ({ id, userId: String(userId), scannedAt: Date.now() });
    const sync = await req('POST', '/sync/checkins', { deviceId: 'gate-1', checkins: [scan('c1', a._id), scan('c2', a._id), scan('c3', b._id)] }, gate);
    assert.equal(sync.status, 200);
    assert.deepEqual([await Checkin.countDocuments(), (await Device.findById('gate-1').lean()).count], [3, 3]); // Asha's second scan is a repeat

    assert.equal((await req('DELETE', `/admin/users/${a._id}/checkins`, undefined, gate)).status, 403);
    const undo = await req('DELETE', `/admin/users/${a._id}/checkins`);
    assert.deepEqual([undo.status, undo.body.removed], [200, 2]);
    assert.equal((await req('GET', `/admin/users/${a._id}`)).body.checkin, null);
    assert.deepEqual((await req('GET', '/sync/snapshot', undefined, gate)).body.checkins.map((c) => c.userId), [String(b._id)]);
    assert.equal((await Device.findById('gate-1').lean()).count, 1);
    // Asha can be scanned in again, as a first entry.
    await req('POST', '/sync/checkins', { deviceId: 'gate-1', checkins: [scan('c4', a._id)] }, gate);
    assert.equal((await Checkin.findById('c4').lean()).duplicate, false);

    assert.equal((await req('POST', '/admin/checkins/clear', { confirm: 'yes' })).status, 400);
    assert.equal(await Checkin.countDocuments(), 2);
    const cleared = await req('POST', '/admin/checkins/clear', { confirm: 'CLEAR' });
    assert.deepEqual([cleared.body.removed, await Checkin.countDocuments(), (await Device.findById('gate-1').lean()).count], [2, 0, 0]);
    assert.equal(await User.countDocuments(), 2); // registrations untouched
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
});
