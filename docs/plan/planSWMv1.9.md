# ShopWithMe v1.9: Ready for Hosting (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved by the owner on 2026-12-10 with the recommended decisions D1 to D4. Built on 2026-12-10 on the branch `v1.9-hosting-prep` in Tasks 1 to 6, reviewed, and fixed after review. The owner approved the merge on 2026-12-10. Merged into `master`.

**Goal:** Once the owner chooses a host, the server can go online by changing settings, with no code changes. Uploaded files survive a move to another machine, login limits survive a restart, the server refuses unsafe settings, and there are written backup and restore steps that have been tried once for real.

**Why now:** This is roadmap Phase 4. Real payments can only be switched on after hosting, and the owner hasn't chosen a host yet. This version does the parts that are the same for any host.

**Architecture:** A new `storage` module saves, sends and removes files, either in folders or in an S3-compatible bucket. The three places that save files today (product pictures, support attachments, KHQR pictures) and the `/uploads` route go through it. Stored addresses stay `/uploads/<file>`, so the database and both apps don't change. Limits on tries are counted in PostgreSQL in production. A start-up check refuses unsafe settings, `/health` also checks the database, and `docs/HOSTING.md` describes setup, backups and restore.

**Tech Stack:** Express + Prisma (PostgreSQL), `express-rate-limit` 8, `@aws-sdk/client-s3` (new, if D1 is approved), `node --test`.

**Spec:** This file.

## What changes for people

Nobody sees a difference in the apps. The owner gets:
- a choice of where uploaded files live: folders on the server's lasting disk, or a storage service such as Cloudflare R2, DigitalOcean Spaces, Backblaze B2 or Amazon S3
- a one-time script that copies the files already uploaded into the storage service
- login, sign-up and code limits that keep their counts when the server restarts
- a server that won't start with a missing or sample `JWT_SECRET`, a missing `CLIENT_URL`, or an `http://` public address
- `/health`, which answers 503 when the database can't be reached, so the host can notice and restart
- `docs/HOSTING.md`: every setting, how to start each part, how to back up and restore the database and the private files

## Rules

| Rule | Value |
|---|---|
| Stored picture address | Unchanged: `/uploads/<file>`. The API keeps serving `/uploads/:file`, with `Cross-Origin-Resource-Policy: cross-origin` and a 1-day cache |
| File areas | `public` (product pictures) and `private` (support attachments, KHQR pictures). Private files are only sent after the existing access checks, with the headers they have today |
| `STORAGE` | `folders` (default) or `s3` |
| Folders | `UPLOAD_DIR` and `PRIVATE_UPLOAD_DIR`; default `backend/uploads` and `backend/private-uploads` as now |
| S3 | One private bucket, `S3_BUCKET`, with the keys `public/<file>` and `private/<file>`. Settings `S3_ENDPOINT`, `S3_REGION` (default `auto`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. The bucket is never public; the API sends every file |
| Saving | Names stay random UUIDs as now. In folders a save never replaces a file. In S3 it doesn't check, since not every service supports that check and a UUID can't repeat |
| Missing file | `send` answers 404 with the same error text each route has now. `remove` ignores a missing file |
| Limits store | PostgreSQL when `NODE_ENV=production` or `RATE_LIMITS=database`; memory otherwise, so the tests and a developer's computer don't need it |
| Limits keys | Each limiter has its own prefix (`login`, `login-all`, `password`, `pay`, `forgot`, `reset`, `register`). The stored key is the SHA-256 of prefix and key, so no email address is kept |
| Old limit rows | Removed by the payment timer once their window has ended |
| `TRUST_PROXY` | Number of proxies in front of the server, passed to `app.set('trust proxy', n)`. Empty means none, as now |
| Refused at start in production | `JWT_SECRET` missing, shorter than 32 characters or `replace-with-a-long-random-string`; `CLIENT_URL` missing; `API_PUBLIC_URL` set but not `https://`; `STORAGE=s3` with any S3 setting missing |
| Warned at start in production | `STORAGE=folders` ("files must be on a lasting disk"); `SMTP_URL` empty; `TRUST_PROXY` empty |
| `/health` | `{ status: 'ok' }` after `SELECT 1`; 503 `{ status: 'database unavailable' }` when it fails |

## Not included

- Choosing or setting up the host, the domain, HTTPS certificates, or the bucket itself. The guide says what to do once the owner has chosen.
- Redis, a CDN, signed links straight to the bucket, and resizing pictures.
- Alerts for failed payments, refunds or storage. The owner's Payments page still shows failed refunds; the guide suggests an uptime check on `/health`.
- Removing pictures of deleted products, which isn't done today either.
- Closing the server gently on restart.
- Changes to the web or mobile apps. Their API address is already a setting (`NEXT_PUBLIC_API_URL`, `EXPO_PUBLIC_API_URL`).

## Decisions for the owner

- **D1: Where files can live.** Recommended: both folders and S3-compatible storage, which adds one package, `@aws-sdk/client-s3`. Then any host works, including ones whose disk is wiped on every deploy. Alternative: folders only, with no new package. That needs a host with a lasting disk, and S3 can be added once a host is chosen.
- **D2: How pictures reach people when files are in a bucket.** Recommended: the API sends them from one private bucket, as it does from folders now. Nothing in the bucket is public, and the apps don't change. Alternative: a public bucket for pictures, with the API redirecting to it. That's less work for the server, but it means two buckets and public settings to get right.
- **D3: Where limits are counted.** Recommended: PostgreSQL, which is already there. Alternative: Redis, which is faster but is one more service to rent and back up.
- **D4: Branch** `v1.9-hosting-prep`, merged into `master` as `Merge v1.9: ready for hosting`.

# Build Tasks

## Global Constraints

- One migration, `backend/prisma/migrations/20261214090000_rate_limits`, which only adds a table. One new package, `@aws-sdk/client-s3` in `backend`, only if D1 is approved as recommended.
- With no new settings, everything behaves exactly as today: same folders, same addresses, same headers, same limits.
- Every existing backend, mobile and web test keeps passing unchanged, apart from tests that create their own files in the upload folders.
- No change to `apps/web` or `apps/mobile`.
- New settings go into `backend/.env.example` with a one-line explanation in the existing style.
- Secrets never appear in logs or error messages: not the S3 keys, not `DATABASE_URL`, not `JWT_SECRET`.

## Review Focus

1. **A stranger reaches a private file** through `/uploads/…`, a `../` key, or `public/` and `private/` names in S3. Expect 404, and private keys never served by the public route. Owned by Task 1 and Task 2.
2. **Two limits share a count:** `payLimit` and `currentPasswordLimit` are both keyed by user id, and the two login limits overlap. Expect separate counts. Owned by Task 3.
3. **Twenty wrong logins at the same moment** with the database store. Expect a count of 20, not fewer, and the 11th refused. Owned by Task 3, on the real test database.
4. **The bucket or database is unreachable** while saving or sending. Expect a 500 with "Internal server error", no half-saved record, and no secret in the log. Owned by Task 2 and Task 4.
5. **A restore that has never been tried.** Expect the drill in Task 5 to restore the test database into a new one with the same number of rows in every table. Owned by Task 5.

## File Map

| File | Task | Change |
|---|---|---|
| `backend/src/storage/index.js`, `backend/src/storage/folders.js` | 1 | New. |
| `backend/src/middleware/upload.js`, `backend/src/app.js`, `backend/src/controllers/{seller,support,payout}Controller.js` | 1 | Use `storage`. |
| `backend/test/storage.test.js` | 1, 2 | New. |
| `backend/src/storage/s3.js`, `backend/scripts/copy-files-to-storage.js`, `backend/package.json` | 2 | New, and the package. |
| `backend/prisma/schema.prisma`, new migration, `backend/src/middleware/limits.js`, `backend/src/utils/limitStore.js`, `backend/src/payments/timer.js` | 3 | Limits in PostgreSQL. |
| `backend/test/limit-store.db.test.js` | 3 | New; runs only with `TEST_DATABASE_URL`. |
| `backend/src/utils/settings.js`, `backend/src/server.js`, `backend/src/app.js`, `backend/.env.example` | 4 | Settings check, `trust proxy`, `/health`. |
| `backend/test/settings.test.js` | 4 | New. |
| `docs/HOSTING.md` | 5 | New. |
| `PHASE6_COMPLETION_SUMMARY.md`, `swmRoadMap.md`, this plan | 6 | Results. |

## Task 1: One storage module, with folders

**Files:**
- Create: `backend/src/storage/index.js`, `backend/src/storage/folders.js`, `backend/test/storage.test.js`
- Modify: `backend/src/middleware/upload.js`, `backend/src/app.js`, `backend/src/controllers/sellerController.js`, `supportController.js`, `payoutController.js`

**Interfaces:**
- Produces `storage` (from `backend/src/storage`), chosen once by `STORAGE`:
  - `save(area, key, buffer, contentType) → Promise<void>`; with folders it rejects if the key exists.
  - `send(res, area, key, { headers, notFound }) → Promise<void>`; sets `headers`, streams the file, and on a missing file calls `notFound()` if no headers were sent.
  - `remove(area, key) → Promise<void>`; a missing file is fine.
  - `area` is `'public'` or `'private'`. A key that isn't a plain file name (contains `/`, `\` or `..`, or is empty) rejects with status 400 for `save` and calls `notFound()` for `send`.
- `upload.js` no longer exports `uploadDirectory` or `privateUploadDirectory`.

- [x] **Step 1: Write the failing tests** in `backend/test/storage.test.js`, with `UPLOAD_DIR` and `PRIVATE_UPLOAD_DIR` set to fresh folders in `os.tmpdir()` before requiring `storage`:

```js
test('folders: save, send and remove a file', async () => {
  await storage.save('public', 'a.png', Buffer.from('x'), 'image/png');
  await assert.rejects(storage.save('public', 'a.png', Buffer.from('y'), 'image/png'));
  // send to a supertest app route: 200, body 'x', the given headers present
  await storage.remove('public', 'a.png');
  await storage.remove('public', 'a.png'); // missing is fine
});

test('folders: a missing file or an odd key is not found', async () => {
  for (const key of ['missing.png', '../a.png', 'sub/a.png', '..', '']) {
    // send(...) calls notFound once and sends nothing else
  }
  await assert.rejects(storage.save('private', '../x.png', Buffer.from('x')), { status: 400 });
});

test('a private file is not served at /uploads', async () => {
  await storage.save('private', 'secret.png', Buffer.from('x'), 'image/png');
  const res = await request(app).get('/uploads/secret.png');
  assert.equal(res.status, 404);
});

test('/uploads serves public files with the same headers as before', async () => {
  // 200, Cross-Origin-Resource-Policy: cross-origin, Cache-Control includes max-age=86400
});
```

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the new tests to fail.
- [x] **Step 3:** Write `folders.js` (`fs.promises.writeFile` with `flag: 'wx'`, `res.sendFile` for `send`, `unlink` ignoring `ENOENT`) and `index.js` (picks the backend, checks keys). Replace `express.static` in `app.js` with a `GET /uploads/:file` route that calls `storage.send(res, 'public', …)` with the current headers. Switch the three controllers to `storage`, keeping their error texts, their clean-up on failure and their headers.
- [x] **Step 4:** Run `npm --prefix backend test`. Expect all to pass.
- [x] **Step 5: Check by hand** on `shopwithme_test`: upload a product picture, open it at `/uploads/<file>`, add a support attachment and download it, add a KHQR picture and open it from Earnings.
- [x] **Step 6: Commit** `refactor(api): one storage module for uploaded files`

## Task 2: S3-compatible storage (only if D1 is approved as recommended)

**Files:**
- Create: `backend/src/storage/s3.js`, `backend/scripts/copy-files-to-storage.js`
- Modify: `backend/package.json`, `backend/src/storage/index.js`, `backend/test/storage.test.js`, `backend/.env.example`

**Interfaces:**
- Consumes: the `storage` calls from Task 1.
- `s3.js` exports `createS3Storage({ client, bucket })` with the same three calls, so tests pass a fake `client` with a `send(command)` method.
- `npm --prefix backend run copy-files` copies every file in the two folders to the bucket, skipping keys that already exist, and prints how many were copied and skipped.

- [x] **Step 1: Write the failing tests** with a fake client that keeps objects in a `Map`:

```js
test('s3: files go to public/ and private/ in one bucket', async () => {
  // save('public', 'a.png', ...) sends PutObjectCommand { Bucket, Key: 'public/a.png', ContentType: 'image/png' }
  // save('private', 'b.pdf', ...) uses Key 'private/b.pdf'
});

test('s3: a missing object is not found, and other errors are not hidden', async () => {
  // GetObject rejecting with name 'NoSuchKey' -> notFound called
  // GetObject rejecting with another error -> send rejects, so the error handler answers 500
});

test('s3: remove ignores a missing object', async () => { /* DeleteObject succeeds either way */ });
```

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the new tests to fail.
- [x] **Step 3:** `npm --prefix backend install @aws-sdk/client-s3`. Write `s3.js` with `PutObjectCommand`, `GetObjectCommand` (pipe `Body` to `res` after setting `Content-Type` from the object and the given headers) and `DeleteObjectCommand`. `index.js` builds the client from the settings with `forcePathStyle: true`. Write the copy script and add the `copy-files` script. Add the S3 settings to `.env.example`.
- [x] **Step 4:** Run `npm --prefix backend test`. Expect all to pass.
- [x] **Step 5:** There's no bucket to test against yet. Note in the build notes that S3 is checked only with the fake client, and list a check for the owner in `docs/HOSTING.md`: upload, view, download and copy once a bucket exists.
- [x] **Step 6: Commit** `feat(api): S3-compatible storage for uploaded files`

## Task 3: Limits counted in PostgreSQL

**Files:**
- Create: the migration, `backend/src/utils/limitStore.js`, `backend/test/limit-store.db.test.js`
- Modify: `backend/prisma/schema.prisma`, `backend/src/middleware/limits.js`, `backend/src/payments/timer.js`, `backend/.env.example`

**Interfaces:**
- `model RateLimit { key String @id; hits Int; resetAt DateTime; @@index([resetAt]) }`.
- `createLimitStore(prisma, prefix) → Store` with `init({ windowMs })`, `get`, `increment`, `decrement`, `resetKey`, as `express-rate-limit` 8 expects: `increment` and `get` return `{ totalHits, resetTime }`.
- `removeOldLimits(prisma) → Promise<number>`, called by the payment timer.

- [x] **Step 1: Write the failing tests** in `backend/test/limit-store.db.test.js`. It is skipped unless `TEST_DATABASE_URL` is set, and it refuses to run if that address doesn't name a database ending in `_test`:

```js
test('20 increments at once count 20', async () => {
  const store = createLimitStore(prisma, 'login'); store.init({ windowMs: 60000 });
  const results = await Promise.all(Array.from({ length: 20 }, () => store.increment('k')));
  assert.deepEqual(results.map((r) => r.totalHits).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
});

test('a new store sees the earlier count, and other prefixes do not', async () => {
  // new createLimitStore(prisma, 'login').get('k') -> totalHits 20; createLimitStore(prisma, 'pay').get('k') -> undefined
});

test('decrement, resetKey, and a new window after the old one ends', async () => {
  // decrement -> 19; never below 0; resetKey -> get undefined; with windowMs 50, wait 60 ms -> increment gives 1
});

test('keys are stored hashed', async () => {
  // increment('ip person@example.com'); no row key contains 'person'
});
```

- [x] **Step 2:** Run `TEST_DATABASE_URL=<shopwithme_test> node --test backend/test/limit-store.db.test.js`. Expect it to fail.
- [x] **Step 3:** Add the model and migration. Write the store: `increment` is one `INSERT … ON CONFLICT ("key") DO UPDATE` that starts a new window when `"resetAt" <= now()`, `RETURNING hits, "resetAt"`. `decrement` uses `GREATEST(hits - 1, 0)`. In `limits.js`, give each limiter its prefix and use the store when `NODE_ENV=production` or `RATE_LIMITS=database`. Call `removeOldLimits` from `runPaymentWork`.
- [x] **Step 4:** Run the database test again, then `npm --prefix backend test`. Expect all to pass. The usual suite still uses the memory store.
- [x] **Step 5: Apply the migration** as before: check nothing listens on port 4000 or uses `backend/generated/postgres-client`, then `npx prisma migrate deploy` on `shopwithme` and `shopwithme_test`, then `npx prisma generate`.
- [x] **Step 6: Check by hand:** start the API on `shopwithme_test` with `RATE_LIMITS=database`. Make 10 wrong logins for one email, restart the API, and check that the 11th is refused.
- [x] **Step 7: Commit** `feat(api): limits on tries survive a restart`

## Task 4: Settings check, proxy and health

**Files:**
- Create: `backend/src/utils/settings.js`, `backend/test/settings.test.js`
- Modify: `backend/src/server.js`, `backend/src/app.js`, `backend/.env.example`

**Interfaces:**
- `checkSettings(env) → { errors: string[], warnings: string[] }`, by the **Rules** table. It is only strict when `env.NODE_ENV === 'production'`. Messages name the setting, never its value.
- `server.js` prints the warnings, and if there are errors prints them and exits with code 1, before `getProvider()`.
- `app.js` sets `trust proxy` from `TRUST_PROXY`, and `/health` runs `prisma.$queryRaw\`SELECT 1\``.

- [x] **Step 1: Write the failing tests:**

```js
test('production refuses unsafe settings', () => {
  const good = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), CLIENT_URL: 'https://shop.example', STORAGE: 'folders', SMTP_URL: 'smtps://u:p@mail', TRUST_PROXY: '1' };
  assert.deepEqual(checkSettings(good).errors, []);
  for (const change of [{ JWT_SECRET: '' }, { JWT_SECRET: 'short' }, { JWT_SECRET: 'replace-with-a-long-random-string' },
    { CLIENT_URL: '' }, { API_PUBLIC_URL: 'http://api.example' }, { STORAGE: 's3' }]) {
    assert.equal(checkSettings({ ...good, ...change }).errors.length, 1, JSON.stringify(change));
  }
  assert.ok(!JSON.stringify(checkSettings({ ...good, JWT_SECRET: 'short' })).includes('short'));
});

test('warnings for folders, no email and no proxy setting', () => {
  // { ...good, SMTP_URL: '', TRUST_PROXY: '' } -> 3 warnings, 0 errors
});

test('development is never refused', () => { assert.deepEqual(checkSettings({}).errors, []); });

test('/health reports the database', async () => {
  // with a prisma stub: $queryRaw resolves -> 200 { status: 'ok' }; rejects -> 503 { status: 'database unavailable' }
});

test('TRUST_PROXY makes req.ip the visitor, not the proxy', async () => {
  // TRUST_PROXY=1, a request with X-Forwarded-For: 203.0.113.9 -> a test route sees req.ip '203.0.113.9'
});
```

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the new tests to fail.
- [x] **Step 3:** Write `settings.js`, call it from `server.js`, add `trust proxy` and the database check to `app.js`, and add `TRUST_PROXY`, `STORAGE`, the folder settings and `RATE_LIMITS` to `.env.example`.
- [x] **Step 4:** Run `npm --prefix backend test`. Expect all to pass.
- [x] **Step 5: Check by hand:** `NODE_ENV=production JWT_SECRET=short node backend/src/server.js` stops with the message and exit code 1. With the database stopped or `DATABASE_URL` pointing at a wrong port, `/health` answers 503.
- [x] **Step 6: Commit** `feat(api): refuse unsafe settings, trust the host's proxy, check the database in /health`

## Task 5: Hosting guide, with a real restore

**Files:**
- Create: `docs/HOSTING.md`

- [x] **Step 1: Write `docs/HOSTING.md`,** for the owner and whoever sets up the host:
  1. What runs where: the API (`npm --prefix backend start`), the website (`npm --prefix apps/web run build` and `start`, with `NEXT_PUBLIC_API_URL`), PostgreSQL, the file storage, and the mobile app built with `EXPO_PUBLIC_API_URL`.
  2. Every API setting, from `.env.example`, marked required or optional for production.
  3. First start: `npx prisma migrate deploy`, `npm run make-admin`, and `npm run copy-files` when moving to S3.
  4. Backups: the database daily with `pg_dump -Fc`, kept 30 days, plus the private files (folders or bucket). The product pictures are in the same place. A managed database's own backups count if a restore has been tried.
  5. Restore, step by step, and how to check it.
  6. Watching: an uptime check on `/health` every minute, and the owner's Payments page for failed refunds.
  7. Checks once a host and bucket exist: upload, view and download files; 11th wrong login refused after a restart; `/health`; PayWay's messages reach `API_PUBLIC_URL`.
- [x] **Step 2: Restore drill:** with the PostgreSQL tools of the server's version (`D:\Program File\PostgreSQL\19\bin`), `pg_dump -Fc` `shopwithme_test` to a file in the scratch folder, create `shopwithme_restore`, `pg_restore` into it, compare the row count of every table, and drop `shopwithme_restore`. Record the result and how long it took in the guide.
- [x] **Step 3: Commit** `docs: hosting guide with backup and restore steps`

## Task 6: Results

- [x] **Step 1:** Run `npm --prefix backend test`, the database test from Task 3, `npm --prefix apps/mobile test`, `npm --prefix apps/web test` and `npm --prefix apps/web run build`. Record the counts.
- [x] **Step 2:** Tick this plan's checkboxes, set **Status** to built, add a v1.9 section to `PHASE6_COMPLETION_SUMMARY.md`, and update `swmRoadMap.md` Phase 4 and the delivery order.
- [x] **Step 3: Commit** `docs: v1.9 ready for hosting, with check results`. Ask the owner before merging into `master` as `Merge v1.9: ready for hosting`.

## Build notes

- **Migrations:** `20261214090000_rate_limits` and `20261214091000_rate_limit_time_zone`, generated with `prisma migrate diff` against `shopwithme_test`, applied to `shopwithme` and `shopwithme_test`, and the client regenerated.
- **Package:** `@aws-sdk/client-s3`, installed with `npm install --workspace=backend`, so only the root `package-lock.json` changed. `npm audit` reports 3 moderate problems in `minimatch`, which comes with `nodemon` and Expo, not with the new package.
- **Tests:** backend 241 (and the database test, 5, against `shopwithme_test`), mobile 77, web 10, all passing. The web build succeeds.
- **Hand checks** on `shopwithme_test` (API on port 4100):
  - with temporary upload folders: a product picture, a KHQR picture and a support attachment saved, shown and downloaded with the same headers as before. A stranger got 404 for the attachment, and private files got 404 at `/uploads`.
  - with `RATE_LIMITS=database`: 10 wrong logins, a restart, and the 11th was refused. 20 wrong logins at the same moment: exactly 10 checked and 10 refused.
  - `NODE_ENV=production` with a short `JWT_SECRET` and no `CLIENT_URL` stopped with both messages and exit code 1. With the database unreachable, `/health` answered 503, and no secret was in the log.
- **Restore drill:** `shopwithme_test`, 30 tables and 21,080 rows, a 1.4 MB backup, 3 seconds to back up and restore, the same count in every table. Recorded in `docs/HOSTING.md`.
- **S3** is checked only with a stand-in for the service. There's no bucket yet; the checks for one are in `docs/HOSTING.md`.
- **Changed from the plan:**
  - `storage.send` also takes `sendOptions`, to keep the 1-day cache on pictures and `no-store` on KHQR pictures exactly as before.
  - The storage settings went into `.env.example` in Task 2, with the code.
  - Old limit counts are removed by the payment timer's minute tick, apart from the payment round, so neither job can stop the other.
  - `TRUST_PROXY` must be a whole number; anything else is refused on a live server.
  - `SMTP_URL="print"` also gets the "no email" warning on a live server.
  - The restore drill used the PostgreSQL 19 tools: the local server is version 19, and `pg_dump` 17 refuses it.
- **Review fixes:**
  - A storage service that drops the connection now gives 500 "Internal server error", not 400 with the raw message.
  - Limit end times are stored with their time zone (a second migration). They were 7 hours off on this database.
  - An upload folder the server can't read is now an error in the log, not "not found".
  - A wrong bucket name is an error, not "file missing". The guide says the bucket key needs list permission.
- **Left as they are:**
  - With S3, a visitor who stops loading a picture is logged as an error.
  - A missing private file in folders is answered with the file's type headers, as before v1.9.
  - Old limit counts are cleaned up every minute even when limits are counted in memory.
  - The settings check loads the S3 package even when files are in folders.
  - `TRUST_PROXY=0` is refused on a live server; empty means the same.
