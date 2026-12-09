# Hosting ShopWithMe

This guide is for the shop owner and whoever sets up the host. It covers what runs where, every setting, the first start, backups, restore and the checks to do once the host is ready. It doesn't choose a host: any host that runs Node.js 20 or later and PostgreSQL works.

## What runs where

| Part | What it is | How it starts |
|---|---|---|
| API | The server in `backend/`. Everything goes through it, including every uploaded file | `npm ci`, then `npm --prefix backend start` |
| Website | The Next.js site in `apps/web/` | `npm --prefix apps/web run build`, then `npm --prefix apps/web start`. Set `NEXT_PUBLIC_API_URL` to the API's address ending in `/api` **before** building |
| Database | PostgreSQL. Use the same major version for the tools as for the server (`pg_dump` 17 refuses a version 19 server) | A managed database from the host, or your own |
| File storage | Product pictures, support attachments and sellers' KHQR pictures | Folders on a lasting disk, or one private bucket (see **Files** below) |
| Mobile app | The Expo app in `apps/mobile/` | Built with `EXPO_PUBLIC_API_URL` set to the API's address ending in `/api` |

The API and the website need HTTPS addresses, for example `https://api.shop.example` and `https://shop.example`. The host's HTTPS layer counts as one proxy, so set `TRUST_PROXY=1`.

## API settings

Set these on the host, not in a file in the code. `backend/.env.example` has the same list with a line about each.

| Setting | Live server | What it is |
|---|---|---|
| `NODE_ENV` | **Required:** `production` | Turns on the checks below and the database limits |
| `DATABASE_URL` | **Required** | The PostgreSQL address with user and password |
| `JWT_SECRET` | **Required** | At least 32 random characters. Changing it logs everyone out |
| `JWT_EXPIRES_IN` | Optional | How long a login lasts, `7d` by default |
| `PORT` | Usually set by the host | The port the API listens on |
| `CLIENT_URL` | **Required** | The website's address. Only it may call the API from a browser |
| `TRUST_PROXY` | **Required:** usually `1` | How many proxies are in front of the API. Without it, every visitor counts as one for the limits on tries, and 100 wrong logins by anyone would block logins for everyone |
| `API_PUBLIC_URL` | **Required for PayWay** | The API's own `https://` address. PayWay sends its messages there |
| `STORAGE` | `folders` (default) or `s3` | Where files are kept. With `folders` the API warns at start, as a reminder that the disk must last |
| `UPLOAD_DIR`, `PRIVATE_UPLOAD_DIR` | With `folders` | Two folders on a disk that survives a restart and a new deploy |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | With `s3` | The bucket's service address, region (`auto` for Cloudflare R2), name and keys |
| `SMTP_URL`, `MAIL_FROM` | **Required for email** | The mail server and sender. Without them, password reset codes can't be sent |
| `PAYMENTS` | `payway` | `test` is refused on a live server |
| `PAYWAY_URL`, `PAYWAY_MERCHANT_ID`, `PAYWAY_API_KEY`, `PAYWAY_REFUND_KEY` | **Required for PayWay** | From ABA. Use the live address only after the sandbox test |
| `COMMISSION_PERCENT` | Optional | The shop's share of each sale, `0` by default |

With `NODE_ENV=production`, the API won't start, and says why, when:
- `JWT_SECRET` is missing, shorter than 32 characters, or the sample text;
- `CLIENT_URL` is missing;
- `API_PUBLIC_URL` doesn't start with `https://`;
- `TRUST_PROXY` isn't a whole number;
- `STORAGE` is unknown, or `s3` is missing a setting;
- `PAYMENTS` is `test`, or `payway` is missing a setting.

It warns, but starts, when files are in folders, there's no mail server, or `TRUST_PROXY` is empty.

## Files

**Folders** (`STORAGE=folders`) need a disk that survives a restart and a new deploy. Give `UPLOAD_DIR` and `PRIVATE_UPLOAD_DIR` as full paths, such as `/data/uploads` and `/data/private-uploads`. On many hosts the normal disk is wiped on every deploy, and then pictures and attachments are lost. Use the host's "volume" or "persistent disk", and point both folder settings at it.

**A bucket** (`STORAGE=s3`) works on any host. Use one **private** bucket at an S3-compatible service, such as Cloudflare R2, DigitalOcean Spaces, Backblaze B2 or Amazon S3. Don't make it public: the API sends every file, and checks who may see private ones. Files go to `public/<name>` and `private/<name>` in the bucket. Give the API a key that can read, write, delete and list in this bucket only. Without list permission, Amazon S3 answers a missing file with "access denied" instead of "not found". The API would then report an error for every old picture address, and `npm run copy-files` would stop at the first file.

Moving from folders to a bucket:
1. Create the bucket and key, and put the S3 settings on the host or in `backend/.env`.
2. From `backend/`, run `npm run copy-files`. It copies both folders and skips files already in the bucket, so it's safe to run again.
3. Set `STORAGE=s3` and restart the API.

Picture addresses in the database (`/uploads/<name>`) don't change.

## First start

From `backend/`, with the settings in place:
1. `npx prisma migrate deploy` brings the database up to date. Run it again after every update of the code.
2. Start the API and open `https://<api>/health`. It should answer `{"status":"ok"}`.
3. Create your own account on the website, then run `npm run make-admin -- you@example.com` to get the Payments page.

## Backups

Back up two things:

1. **The database,** daily, keeping 30 days. A managed database's automatic backups count, as long as you have restored one once (see **Restore**). Otherwise, run this from a machine with the PostgreSQL tools of the same major version:

   ```
   pg_dump -Fc -d "<DATABASE_URL without ?schema=public>" -f shopwithme-YYYY-MM-DD.dump
   ```

   Keep the files somewhere other than the database's host.

2. **The files.** These are product pictures, support attachments and KHQR pictures. They aren't in the database.
   - With folders: copy both folders daily, for example with the host's volume snapshots.
   - With a bucket: turn on the service's versioning, or copy the bucket daily to a second bucket.

   Keep the private files as private as the originals. They include sellers' payment QR codes and buyers' documents.

The database backup contains people's names, emails, addresses, phone numbers and password hashes. Store it encrypted, and only where the owner can reach it.

## Restore

1. Create an empty database: `CREATE DATABASE shopwithme_restore;`
2. Restore into it: `pg_restore --no-owner -d "<address of shopwithme_restore>" shopwithme-YYYY-MM-DD.dump`
3. Check it: compare the number of rows in each table with the live database, or with what you expect. For example, the order count should match the latest orders on the owner's page.
4. Point `DATABASE_URL` at the restored database, or rename the databases, and restart the API.
5. Restore the files to the same folders or bucket, then open a few product pictures and one support attachment.

**Tried on 2026-12-10** with `shopwithme_test` on PostgreSQL 19:
- the backup was 1.4 MB, and backing up and restoring took 3 seconds;
- all 30 tables came back with the same number of rows, 21,080 in total;
- the restored database was then removed.

Try a restore again after the first month online, and whenever the host or database changes.

## Watching the shop

- **Uptime:** an uptime service checks `https://<api>/health` every minute and emails the owner when it fails. It answers 503 when the database can't be reached.
- **Refunds:** the owner's Payments page shows refunds that failed. Look at it daily until alerts exist.
- **Logs:** the host keeps the API's output. Errors appear there, without passwords or payment codes.

## Checks once the host is ready

1. `/health` answers `{"status":"ok"}`.
2. A seller uploads a product picture, and it shows on the website and in the app.
3. A buyer adds a photo to a support ticket, and the seller downloads it. A third account gets "not found".
4. A seller adds a KHQR picture, and sees it on the Earnings page.
5. Restart the API, and check that the pictures and attachments are still there.
6. Make 10 wrong logins for one email, restart the API, and check that the 11th is refused with "Too many tries".
7. Make a wrong login from two different networks, such as Wi-Fi and phone data, and check that each is counted separately. This confirms `TRUST_PROXY`.
8. With a bucket: `npm run copy-files` reports the files copied, and running it again reports them skipped.
9. With PayWay: a sandbox payment reaches `API_PUBLIC_URL`, as in Task 9 of `docs/plan/planSWMv1.6.md`.
