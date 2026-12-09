const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'swm-storage-'));
process.env.UPLOAD_DIR = path.join(folder, 'public');
process.env.PRIVATE_UPLOAD_DIR = path.join(folder, 'private');
process.env.JWT_SECRET = 'test-only-secret';
const prismaPath = require.resolve('../src/config/prisma.js');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {} };
const storage = require('../src/storage');
const app = require('../src/app');

// The app's own routes, plus one that sends any stored file, in front of the app's 404 handler.
const tester = require('express')();
tester.get('/test-send/:area/:key', (req, res) => storage.send(res, req.params.area, req.params.key, {
  headers: { 'X-Test': 'yes' },
  notFound: () => res.status(404).json({ error: 'gone' }),
}));
tester.use(app);

let server;
let origin;
test.before(async () => {
  server = tester.listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); fs.rmSync(folder, { recursive: true, force: true }); });

test('folders: save, send and remove a file', async () => {
  await storage.save('public', 'a.png', Buffer.from('x'), 'image/png');
  await assert.rejects(storage.save('public', 'a.png', Buffer.from('y'), 'image/png'));
  const res = await fetch(`${origin}/test-send/public/a.png`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-test'), 'yes');
  assert.equal(await res.text(), 'x');
  await storage.remove('public', 'a.png');
  await storage.remove('public', 'a.png');
  assert.equal((await fetch(`${origin}/test-send/public/a.png`)).status, 404);
});

test('folders: a missing file or an odd key is not found', async () => {
  await storage.save('public', 'b.png', Buffer.from('x'), 'image/png');
  for (const key of ['missing.png', '..', '...', 'b.png/..', '']) {
    let found = 0;
    const res = { set() {}, sendFile() { throw new Error('should not send'); }, headersSent: false };
    if (key === 'missing.png') {
      res.sendFile = (file, options, callback) => callback(Object.assign(new Error('missing'), { code: 'ENOENT' }));
    }
    await storage.send(res, 'public', key, { notFound: () => { found += 1; } });
    assert.equal(found, 1, key);
  }
  for (const key of ['../a.png', 'sub/a.png', 'sub\\a.png', '']) {
    await assert.rejects(storage.save('private', key, Buffer.from('x')), { status: 400 }, key);
  }
  assert.equal(fs.existsSync(path.join(folder, 'a.png')), false);
});

test('a private file is not served at /uploads', async () => {
  await storage.save('private', 'secret.png', Buffer.from('x'), 'image/png');
  const res = await fetch(`${origin}/uploads/secret.png`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Route not found' });
  assert.equal((await fetch(`${origin}/uploads/..%2Fprivate%2Fsecret.png`)).status, 404);
});

test('/uploads serves public files with the same headers as before', async () => {
  await storage.save('public', 'c.png', Buffer.from('x'), 'image/png');
  const res = await fetch(`${origin}/uploads/c.png`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
  assert.match(res.headers.get('cache-control'), /max-age=86400/);
  assert.equal(res.headers.get('content-type'), 'image/png');
});
