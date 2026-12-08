import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK } from 'jose';

Object.assign(process.env, { MONGODB_URI: '', JWT_SECRET: 'isolated-test-secret-that-is-long-enough', NODE_ENV: 'test', REGISTRATION_OPEN: 'true', SEED_DEMO: '0', WHATSAPP_TOKEN: '' });
const { privateKey } = await generateKeyPair('ES256', { extractable: true });
process.env.QR_PRIVATE_JWK = JSON.stringify(await exportJWK(privateKey));
const { connectDB, disconnectDB } = await import('../src/db.js');
const { initModels, User } = await import('../src/models/index.js');
const { loadKeys, signPass } = await import('../src/keys.js');
const { signStaffToken } = await import('../src/middleware/auth.js');
const { createApp } = await import('../src/app.js');

test('provider sent-list import and the not-sent export', async () => {
  let server;
  try {
    await connectDB();
    await initModels();
    await loadKeys();
    server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const token = await signStaffToken({ _id: '000000000000000000000001', username: 'admin', role: 'admin' });
    const req = async (path, body, t = token) => {
      const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };
    // Two families (main + kid), a single, a cancelled pass and a pending one.
    const [a, b, c, x, p] = await User.insertMany([
      { fullName: 'Asha', phone: '9000000001', employeeCode: '101', designation: 'Engineer', code: 'TFX-AAAAA2' },
      { fullName: 'Bala', phone: '9000000002', employeeCode: '102', code: 'TFX-BBBBB2' },
      { fullName: 'Chitra', phone: '9000000003', employeeCode: '103', code: 'TFX-CCCCC2' },
      { fullName: 'Xavier', phone: '9000000004', code: 'TFX-XXXXX2', status: 'cancelled' },
      { fullName: 'Pending', phone: '9000000005', code: 'TFX-PPPPP2', approval: { status: 'pending' } },
    ]);
    const [aKid, bKid] = await User.insertMany([
      { fullName: 'Asha Kid', primaryId: a._id, primaryName: 'Asha', relation: 'son', memberKey: 'k0', code: 'TFX-AAAAA3' },
      { fullName: 'Bala Kid', primaryId: b._id, primaryName: 'Bala', relation: 'daughter', memberKey: 'k0', code: 'TFX-BBBBB3' },
    ]);
    const link = `https://event.example/p#${await signPass(aKid)}`;
    const rows = [
      { row: 2, code: 'tfx-aaaaa2' }, // Asha only, by code (case-insensitive)
      { row: 3, token: link }, // Asha's kid by pass link
      { row: 4, phone: '+91 90000 00002' }, // Bala's whole family by mobile
      { row: 5, code: 'TFX-XXXXX2' }, // cancelled: skipped
      { row: 6, code: 'TFX-PPPPP2' }, // pending: skipped
      { row: 7, employeeCode: '103', failed: true }, // failed in the provider's sheet
      { row: 8, code: 'TFX-ZZZZZ2' }, // unknown
    ];
    assert.equal((await req('/admin/whatsapp/import', { rows }, null)).status, 401);
    const preview = await req('/admin/whatsapp/import', { rows });
    assert.equal(preview.status, 200);
    assert.deepEqual(
      { toMark: preview.body.toMark, notEligible: preview.body.notEligible, failedInSheet: preview.body.failedInSheet, notFound: preview.body.notFound, marked: preview.body.marked },
      { toMark: 4, notEligible: 2, failedInSheet: 1, notFound: [{ row: 8, name: 'TFX-ZZZZZ2' }], marked: 0 },
    );
    assert.equal(await User.countDocuments({ 'whatsapp.sentAt': { $ne: null } }), 0); // preview changes nothing

    // Export of passes still to send: everyone approved and active before the import.
    const before = await req('/admin/passes', { approved: true, unsent: true });
    assert.deepEqual(before.body.items.map((i) => i.user.fullName).sort(), ['Asha', 'Asha Kid', 'Bala', 'Bala Kid', 'Chitra']);

    const done = await req('/admin/whatsapp/import', { rows, commit: true });
    assert.equal(done.body.marked, 4);
    const sent = await User.find({ 'whatsapp.sentAt': { $ne: null } }).lean();
    assert.deepEqual(sent.map((u) => String(u._id)).sort(), [a, aKid, b, bKid].map((u) => String(u._id)).sort());
    assert.equal(sent[0].whatsapp.mode, 'provider');
    assert.equal(sent[0].whatsapp.sentBy, 'admin (provider import)');
    assert.equal((await User.findById(x._id).lean()).whatsapp, null);
    assert.equal((await User.findById(c._id).lean()).whatsapp, null); // failed in the sheet
    assert.equal((await User.findById(p._id).lean()).whatsapp, null);

    // Importing the same sheet again marks nothing twice.
    const again = await req('/admin/whatsapp/import', { rows, commit: true });
    assert.deepEqual([again.body.marked, again.body.alreadySent], [0, 4]);
    assert.equal((await User.findById(a._id).lean()).whatsapp.count, 1);

    // Provider delivery report: mobile with 91, a name, a status. A mobile cut to 9.18959E+11 matches by name + first digits.
    await User.insertMany([
      { fullName: 'Saurav Gaur', phone: '8959123456', employeeCode: '201', code: 'TFX-SSSSS2' },
      { fullName: 'Ravi', phone: '7000000001', employeeCode: '202', code: 'TFX-RRRRR2' },
      { fullName: 'Ravi', phone: '7000000002', employeeCode: '203', code: 'TFX-RRRRR3' },
    ]);
    const report = await req('/admin/whatsapp/import', { rows: [
      { row: 2, phone: '', phonePrefix: '8959', name: 'saurav gaur' }, // unique name, digits agree
      { row: 3, phone: '', phonePrefix: '70', name: 'Ravi' }, // two Ravis share the first digits: not guessed
      { row: 4, phone: '', phonePrefix: '9999', name: 'Saurav Gaur' }, // digits disagree
    ] });
    assert.deepEqual([report.body.matchedByName, report.body.toMark, report.body.notFound], [1, 1, [{ row: 3, name: 'Ravi' }, { row: 4, name: 'Saurav Gaur' }]]);

    // The export now leaves the sent passes out; a guest whose main registrant was sent still carries the employee's details.
    await User.updateOne({ _id: aKid._id }, { $set: { whatsapp: null } });
    const after = await req('/admin/passes', { approved: true, unsent: true });
    assert.deepEqual(after.body.items.map((i) => i.user.fullName).sort(), ['Asha Kid', 'Chitra', 'Ravi', 'Ravi', 'Saurav Gaur']);
    assert.deepEqual(after.body.items.find((i) => i.user.fullName === 'Asha Kid').primary, { fullName: 'Asha', employeeCode: '101', phone: '9000000001', designation: 'Engineer' });
    assert.equal((await req('/admin/passes', { approved: true })).body.items.length, 8); // the full list is unchanged
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await disconnectDB();
  }
});
