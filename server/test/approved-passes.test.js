import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK } from 'jose';

// Isolated in-memory database, never .env credentials.
process.env.MONGODB_URI = '';
process.env.JWT_SECRET = 'isolated-test-secret-that-is-long-enough';
process.env.NODE_ENV = 'test';
process.env.SEED_DEMO = '0';
const { privateKey } = await generateKeyPair('ES256', { extractable: true });
process.env.QR_PRIVATE_JWK = JSON.stringify(await exportJWK(privateKey));
const { connectDB, disconnectDB } = await import('../src/db.js');
const { initModels, User } = await import('../src/models/index.js');
const { loadKeys } = await import('../src/keys.js');
const { signStaffToken } = await import('../src/middleware/auth.js');
const { createApp } = await import('../src/app.js');

test('bulk pass download can be limited to approved, active passes', async () => {
  let server;
  try {
    await connectDB();
    await initModels();
    await loadKeys();
    server = createApp().listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const token = await signStaffToken({ _id: '000000000000000000000001', username: 'admin', role: 'admin' });
    async function post(path, body) {
      const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    }

    const reg = (fullName, phone, kids = []) => post('/register', { fullName, phone, kids });
    const approved = await reg('Approved Family', '9876543220', [{ name: 'Kid A' }]);
    const pending = await reg('Pending Person', '9876543221');
    const rejected = await reg('Rejected Person', '9876543222');
    const cancelled = await reg('Cancelled Person', '9876543223');
    for (const r of [approved, pending, rejected, cancelled]) assert.equal(r.status, 201);

    assert.equal((await post(`/admin/users/${approved.body.user.id}/approval`, { decision: 'approved' })).status, 200);
    assert.equal((await post(`/admin/users/${rejected.body.user.id}/approval`, { decision: 'rejected', note: 'Not eligible' })).status, 200);
    assert.equal((await post(`/admin/users/${cancelled.body.user.id}/approval`, { decision: 'approved' })).status, 200);
    await User.updateOne({ _id: cancelled.body.user.id }, { $set: { status: 'cancelled' } });
    // Legacy / bulk-uploaded pass with no approval record counts as approved.
    await User.updateOne({ _id: pending.body.user.id }, { $set: { approval: null } });

    const res = await post('/admin/passes', { approved: true });
    assert.equal(res.status, 200);
    const names = res.body.items.map((i) => i.user.fullName).sort();
    assert.deepEqual(names, ['Approved Family', 'Kid A', 'Pending Person']);
    assert.ok(res.body.items.every((i) => typeof i.qrToken === 'string' && i.qrToken.length > 20));

    const all = await post('/admin/passes', { all: true });
    assert.equal(all.body.items.length, 5);
  } finally {
    server?.close();
    await disconnectDB();
  }
});
