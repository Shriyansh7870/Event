import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK } from 'jose';

Object.assign(process.env, { MONGODB_URI: '', JWT_SECRET: 'isolated-test-secret-that-is-long-enough', NODE_ENV: 'test', REGISTRATION_OPEN: 'true', SEED_DEMO: '0', ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'AdminPass1' });
const { privateKey } = await generateKeyPair('ES256', { extractable: true });
process.env.QR_PRIVATE_JWK = JSON.stringify(await exportJWK(privateKey));
const { connectDB, disconnectDB } = await import('../src/db.js');
const { initModels, Staff } = await import('../src/models/index.js');
const { loadKeys } = await import('../src/keys.js');
const { seedAdmin } = await import('../src/seed.js');
const { createApp } = await import('../src/app.js');

test('staff log in with mobile number; deleted logins stop working', async () => {
  let server;
  try {
    await connectDB();
    await initModels();
    await loadKeys();
    await seedAdmin();
    await Staff.create({ username: 'gate1', name: 'Gate 1', role: 'verifier', passwordHash: (await Staff.findOne({ username: 'admin' }).lean()).passwordHash });
    server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const req = async (method, path, body, token) => {
      const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };

    // The main admin still signs in with its username.
    const admin = (await req('POST', '/staff/login', { username: 'admin', password: 'AdminPass1' })).body.token;
    assert.ok(admin);

    // New staff: name + mobile + password; they sign in with the mobile number in any format.
    assert.equal((await req('POST', '/admin/staff', { name: 'Ravi', phone: '12345', password: 'secret12' }, admin)).status, 400);
    assert.equal((await req('POST', '/admin/staff', { name: '', phone: '9876543210', password: 'secret12' }, admin)).status, 400);
    const created = await req('POST', '/admin/staff', { name: 'Ravi Kumar', phone: '98765 43210', password: 'secret12' }, admin);
    assert.equal(created.status, 201);
    assert.deepEqual([created.body.staff.phone, created.body.staff.name], ['9876543210', 'Ravi Kumar']);
    assert.equal((await req('POST', '/admin/staff', { name: 'Again', phone: '9876543210', password: 'secret12' }, admin)).status, 409);
    for (const phone of ['9876543210', '+91 98765 43210', '919876543210']) {
      assert.equal((await req('POST', '/staff/login', { phone, password: 'secret12' })).status, 200, phone);
    }
    assert.equal((await req('POST', '/staff/login', { phone: '9876543210', password: 'wrong' })).status, 401);
    const ravi = await req('POST', '/staff/login', { phone: '9876543210', password: 'secret12' });
    assert.deepEqual(ravi.body.staff, { username: '9876543210', phone: '9876543210', name: 'Ravi Kumar', role: 'verifier' });

    // Deleting a login: it disappears from the list, can't sign in, and a token already issued stops working.
    const gate1 = (await req('POST', '/staff/login', { username: 'gate1', password: 'AdminPass1' })).body.token;
    assert.equal((await req('GET', '/sync/snapshot', undefined, gate1)).status, 200);
    const list = (await req('GET', '/admin/staff', undefined, admin)).body.items;
    const gate1Id = list.find((s) => s.username === 'gate1').id;
    assert.equal((await req('DELETE', `/admin/staff/${gate1Id}`, undefined, ravi.body.token)).status, 403); // verifiers can't
    assert.equal((await req('DELETE', `/admin/staff/${gate1Id}`, undefined, admin)).status, 200);
    assert.equal((await req('GET', '/sync/snapshot', undefined, gate1)).status, 401);
    assert.equal((await req('POST', '/staff/login', { username: 'gate1', password: 'AdminPass1' })).status, 401);
    assert.deepEqual((await req('GET', '/admin/staff', undefined, admin)).body.items.map((s) => s.username).sort(), ['9876543210', 'admin']);

    // Admins can't delete themselves, or the last admin.
    const adminId = list.find((s) => s.username === 'admin').id;
    assert.equal((await req('DELETE', `/admin/staff/${adminId}`, undefined, admin)).status, 409);
    const boss = (await req('POST', '/admin/staff', { name: 'Second Admin', phone: '9000000009', password: 'secret12', role: 'admin' }, admin)).body.staff;
    const bossToken = (await req('POST', '/staff/login', { phone: '9000000009', password: 'secret12' })).body.token;
    assert.equal((await req('DELETE', `/admin/staff/${adminId}`, undefined, bossToken)).status, 200);
    assert.equal((await req('DELETE', `/admin/staff/${boss.id}`, undefined, bossToken)).status, 409);
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
});
