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

// --- S3-compatible storage, with a stand-in for the service ---

const { createS3Storage } = require('../src/storage/s3');
const { checked } = require('../src/storage');
const { Readable } = require('node:stream');

function fakeBucket() {
  const objects = new Map();
  const sent = [];
  const notFound = () => Object.assign(new Error('The specified key does not exist.'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
  const client = {
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;
      sent.push({ name, input });
      if (client.fail) throw client.fail;
      if (name === 'PutObjectCommand') { objects.set(input.Key, { body: Buffer.from(input.Body), type: input.ContentType }); return {}; }
      if (name === 'GetObjectCommand') {
        const object = objects.get(input.Key);
        if (!object) throw notFound();
        return { Body: Readable.from([object.body]), ContentType: object.type, ContentLength: object.body.length };
      }
      if (name === 'DeleteObjectCommand') { objects.delete(input.Key); return {}; }
      throw new Error(`unexpected ${name}`);
    },
  };
  return { client, objects, sent };
}

async function sendThrough(store, area, key, options = {}) {
  const tiny = require('express')();
  let found = 0;
  tiny.get('/f', (req, res, next) => store.send(res, area, key, {
    headers: options.headers || {},
    notFound: () => { found += 1; res.status(404).json({ error: 'gone' }); },
  }).catch(next));
  tiny.use((error, req, res, next) => res.status(500).json({ error: 'Internal server error' }));
  const listener = tiny.listen(0);
  await new Promise((resolve) => { listener.once('listening', resolve); });
  try {
    const res = await fetch(`http://127.0.0.1:${listener.address().port}/f`);
    return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()), found };
  } finally { listener.close(); }
}

test('s3: files go to public/ and private/ in one bucket', async () => {
  const bucket = fakeBucket();
  const store = checked(createS3Storage({ client: bucket.client, bucket: 'swm' }));
  await store.save('public', 'a.png', Buffer.from('pic'), 'image/png');
  await store.save('private', 'b.pdf', Buffer.from('doc'), 'application/pdf');
  assert.deepEqual(bucket.sent.map(({ name, input }) => [name, input.Bucket, input.Key, input.ContentType]), [
    ['PutObjectCommand', 'swm', 'public/a.png', 'image/png'],
    ['PutObjectCommand', 'swm', 'private/b.pdf', 'application/pdf'],
  ]);
  const res = await sendThrough(store, 'private', 'b.pdf', { headers: { 'X-Content-Type-Options': 'nosniff' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.toString(), 'doc');
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await sendThrough(store, 'public', 'b.pdf')).status, 404, 'a private file is not in public/');
  await assert.rejects(store.save('public', '../x.png', Buffer.from('x')), { status: 400 });
});

test('s3: a missing object is not found, and other errors are not hidden', async () => {
  const bucket = fakeBucket();
  const store = checked(createS3Storage({ client: bucket.client, bucket: 'swm' }));
  const missing = await sendThrough(store, 'public', 'nothing.png');
  assert.equal(missing.status, 404);
  assert.equal(missing.found, 1);
  bucket.client.fail = Object.assign(new Error('connect ECONNREFUSED secret-host'), { name: 'Error' });
  const broken = await sendThrough(store, 'public', 'nothing.png');
  assert.equal(broken.status, 500);
  assert.equal(broken.found, 0);
  await assert.rejects(store.save('public', 'c.png', Buffer.from('x'), 'image/png'), /ECONNREFUSED/);
});

test('s3: remove ignores a missing object', async () => {
  const bucket = fakeBucket();
  const store = checked(createS3Storage({ client: bucket.client, bucket: 'swm' }));
  await store.save('public', 'a.png', Buffer.from('pic'), 'image/png');
  await store.remove('public', 'a.png');
  await store.remove('public', 'a.png');
  assert.equal(bucket.objects.size, 0);
  assert.deepEqual(bucket.sent.filter(({ name }) => name === 'DeleteObjectCommand').map(({ input }) => input.Key), ['public/a.png', 'public/a.png']);
});

test('STORAGE=s3 needs its settings, and an unknown STORAGE is refused', () => {
  const { createStorage } = require('../src/storage');
  assert.throws(() => createStorage({ STORAGE: 's3', S3_BUCKET: 'swm' }), /S3_ENDPOINT/);
  assert.throws(() => createStorage({ STORAGE: 'cloud' }), /STORAGE/);
  const store = createStorage({ STORAGE: 's3', S3_BUCKET: 'swm', S3_ENDPOINT: 'https://example.r2.cloudflarestorage.com', S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: 'key' });
  assert.equal(typeof store.save, 'function');
});

test('copy-files copies each folder to its area once, and skips what is there', async () => {
  const { copyFolder } = require('../scripts/copy-files-to-storage');
  const from = fs.mkdtempSync(path.join(os.tmpdir(), 'swm-copy-'));
  fs.writeFileSync(path.join(from, 'a.png'), 'pic');
  fs.writeFileSync(path.join(from, 'b.pdf'), 'doc');
  const objects = new Map();
  const client = {
    async send(command) {
      const { Key, Body, ContentType } = command.input;
      if (command.constructor.name === 'HeadObjectCommand') {
        if (!objects.has(Key)) throw Object.assign(new Error('NotFound'), { $metadata: { httpStatusCode: 404 } });
        return {};
      }
      objects.set(Key, { body: String(Body), type: ContentType });
      return {};
    },
  };
  const first = { copied: 0, skipped: 0 };
  await copyFolder(client, 'swm', 'private', from, first);
  const again = { copied: 0, skipped: 0 };
  await copyFolder(client, 'swm', 'private', from, again);
  assert.deepEqual([first, again], [{ copied: 2, skipped: 0 }, { copied: 0, skipped: 2 }]);
  assert.deepEqual(objects.get('private/a.png'), { body: 'pic', type: 'image/png' });
  assert.equal(objects.get('private/b.pdf').type, 'application/pdf');
  fs.rmSync(from, { recursive: true, force: true });
});

// --- Fixes after the final review ---

test('a storage service that drops the connection gives 500 "Internal server error" through the app', async (t) => {
  const { signToken } = require('../src/utils/auth');
  const db = require('../src/config/prisma');
  db.user = { findUnique: async () => ({ tokenVersion: 0, isSeller: true, sellerProfile: { userId: 'seller-1' } }) };
  t.mock.method(console, 'error', () => {});
  const dropped = { async send() { throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }); } };
  const failing = checked(createS3Storage({ client: dropped, bucket: 'swm' }));
  t.mock.method(storage, 'save', failing.save);
  const form = new FormData();
  form.append('images', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'a.png');
  const token = signToken({ id: 'seller-1', email: 'seller@example.com', isSeller: true });
  const res = await fetch(`${origin}/api/sellers/images`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'Internal server error' });
});

test('s3: a wrong bucket is an error, not a missing file', async () => {
  const wrongBucket = { async send() { throw Object.assign(new Error('The specified bucket does not exist'), { name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } }); } };
  const store = checked(createS3Storage({ client: wrongBucket, bucket: 'nope' }));
  const res = await sendThrough(store, 'public', 'a.png');
  assert.equal(res.status, 500);
  assert.equal(res.found, 0);
});

test('folders: a file that cannot be read is an error, not a missing file', async () => {
  let found = 0;
  const res = {
    set() {}, headersSent: false,
    sendFile: (file, options, callback) => callback(Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES', status: 500 })),
  };
  await assert.rejects(storage.send(res, 'public', 'locked.png', { notFound: () => { found += 1; } }), /EACCES/);
  assert.equal(found, 0);
  const aborted = { ...res, sendFile: (file, options, callback) => callback(Object.assign(new Error('Request aborted'), { code: 'ECONNABORTED' })) };
  await storage.send(aborted, 'public', 'a.png', { notFound: () => { found += 1; } });
  assert.equal(found, 0, 'a visitor who leaves is neither missing nor an error');
});
