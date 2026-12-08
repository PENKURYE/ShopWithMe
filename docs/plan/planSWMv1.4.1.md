# ShopWithMe v1.4.1: Account Basics (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement the build tasks one by one. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Design approved by the owner on 2026-12-08, including the six choices at the end of the design. Merge into `master` approved by the owner on 2026-12-09.

**Goal:** People can recover, protect and correct their own account, on web and mobile.

**Why now:** Someone who forgets their password loses their account today, and anyone can guess passwords without limit. The security review of 2026-12-08 rated the guessing as high risk before launch.

**Version:** This is the account half of what the roadmap called v1.5. Category browsing and better search stay in v1.5.

## What changes for people

Everyone can:
- reset a forgotten password with a 6-digit code sent by email
- change their password in Profile
- change their name and phone number in Profile
- know that changing or resetting the password logs out every other device

## Current problems

| Problem | Where |
|---|---|
| No way to reset or change a password | `backend/src/controllers/authController.js` |
| A one-character password is accepted | `register` in the same file |
| Wrong passwords can be tried without limit (scenario SEC-05) | `POST /api/auth/login` |
| A stolen login works for up to 7 days, and nothing can stop it | `backend/src/middleware/auth.js` checks only the login token itself |
| Name and phone can't be changed after sign-up | No API route or screen |
| The app can't send email | No email code or settings exist |
| A login that stops working shows an error on most screens instead of the login page | `AuthContext` checks the login only when the app starts |

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| **A. 6-digit code by email** | The same steps on web and mobile, and works before the site is hosted. People type a code, and codes need strict limits. | **Chosen by the owner** |
| B. Reset link by email | Nothing to type, but needs a public web address, and mobile users would finish on the website. | Can be added later |
| C. Code by SMS | Suits people who rarely check email, but every message costs money, and phone numbers aren't checked or unique. | Not chosen |

## Rules

### Passwords

- A new password needs at least 8 characters. Symbols, numbers and capitals are not required.
- A very long password is refused. The limit is 72 bytes, because the password library ignores anything after that. That is 72 English letters or 24 Khmer characters.
- The rules apply to sign-up, change and reset. **Existing shorter passwords still work** for logging in.

### Forgotten password

1. The person enters their email.
2. The app always says: "If this email has an account, we sent a code." It never shows whether the account exists.
3. They enter the code and a new password.
4. The password changes, every other device is logged out, and they are logged in on this one.

| Code rule | Value |
|---|---|
| Works for | 15 minutes |
| Wrong tries | 5, then the code stops working |
| Uses | Once |
| New code | Replaces the old one |
| How often | One per minute, and 10 per day for each account |

A wrong, used or expired code and an unknown email all give the same message: "That code is wrong or has expired."

### Changing the password

- Profile asks for the current password and the new one.
- This device stays logged in. Every other device is logged out the next time it contacts the server.
- The person gets an email saying the password was changed, after a change or a reset. If they didn't do it, they can use "Forgot password" to take the account back.

### Too many tries

| What | Limit | Then |
|---|---|---|
| Wrong passwords for one account from one connection | 10 in 15 minutes | Wait up to 15 minutes |
| Wrong passwords from one connection, any account | 100 in 15 minutes | Wait up to 15 minutes |
| Wrong current password in Profile | 10 in 15 minutes | Wait up to 15 minutes |
| "Forgot password" and code entry from one connection | 30 each in 15 minutes | Wait up to 15 minutes |
| New accounts from one connection | 20 per hour | Wait up to an hour |

- A correct login doesn't count towards a limit.
- The limits per account also include the connection. Otherwise a stranger could lock someone out by typing wrong passwords on purpose.
- The limits per connection are loose, because many phones on one mobile network or shop Wi-Fi can share a connection.
- The message says to wait and try again later.

### Profile

- **Name:** required, up to 100 characters.
- **Phone:** optional, with the same check as delivery phones (7 to 20 characters: digits, spaces, `+`, `-` and parentheses).
- The profile phone is separate from the phone on each delivery address. Changing one doesn't change the other.
- Orders and support tickets show the person's current name, so a new name also appears on old ones.
- The email address is shown but can't be changed in this version.

## Screens

### Log in (web and mobile)

Adds a **Forgot password?** link below the password field.

### Forgot password (web and mobile)

```
Reset your password
Email   [ you@example.com        ]
                      [ Send code ]
```

Then, on the same screen:

```
If this email has an account, we sent a code.

6-digit code    [ 482913         ]
New password    [                ]   At least 8 characters
                [ Save and log in ]

Send a new code (available in 0:45)  ·  Use another email
```

Phones show the number keyboard for the code, and can suggest it from the email where the phone supports that.

### Profile (web and mobile)

The account card gets **Edit profile** and **Change password**. Each opens a small form:

```
Edit profile                     Change password
Name    [ Sok Dara     ]         Current password  [           ]
Phone   [ 012 345 678  ]         New password      [           ]
Email     sok@example.com        Other devices will be logged out.
       [ Cancel ] [ Save ]                [ Cancel ] [ Save ]
```

### Logged out on another device

Any screen that finds its login has ended goes to the login page and says "Please log in again." This also covers a normal login expiring after 7 days.

All new app text is in English and Khmer.

## Email

- Two emails: **your reset code** and **your password was changed**. Both are short plain text, with English and Khmer in the same message.
- The code email says never to share the code, and to ignore the email if you didn't ask for it.
- **Until an email account is set up,** the backend prints the email in its own window, so everything can be built and tested. This must be switched on with `SMTP_URL=print`, so a live server never prints codes by accident.
- **With no email set up and printing off,** "Forgot password" says it is unavailable, instead of pretending a code was sent. Printing is also refused when the server is marked as live (`NODE_ENV=production`).

**What the owner needs later:** an email account or service to send from. A Gmail account with an app password is enough to test with real people. A proper email service is better for launch. Either one is two settings in `backend/.env`, with no code change.

## Technical design

### Database

One additive PostgreSQL migration. Existing accounts are unaffected:

- `User.tokenVersion`: a number, starting at 0. It goes up by one when the password changes.
- `PasswordReset`: at most one row per account, with the hashed code, expiry time, wrong tries, when the last code was sent, and how many were sent that day. Deleted with the account.

The retained SQLite files are not updated, as in v1.4.

### API

| Route | Change |
|---|---|
| `POST /api/auth/register` | Checks the new password rules. Limited. |
| `POST /api/auth/login` | Limited. |
| `POST /api/auth/forgot-password` | **New.** `{ email }`. Always 200 with the same reply, or 503 if email isn't set up. |
| `POST /api/auth/reset-password` | **New.** `{ email, code, password }`. Returns a new login and the user, like `login`. |
| `PUT /api/auth/password` | **New, logged in.** `{ currentPassword, password }`. Returns a new login for this device. A wrong current password is 400 with `field: "currentPassword"`, not 401, so the app doesn't log the person out. |
| `PUT /api/auth/me` | **New, logged in.** `{ fullName, phone }`. Any other field, such as `email` or `isSeller`, is ignored. |

Errors follow the current pattern: 400 for bad input with the field name, and 401 for a login that no longer works. A limit returns 429.

### Logins

- Each login token carries the account's `tokenVersion`. `requireAuth` compares it with the database on every request, so an old token stops working at once, and so does the login of a deleted account.
- This adds one small database lookup to each logged-in request.
- **Nobody is logged out by the update.** Tokens made before it count as version 0.

### Keeping accounts safe

- **Codes** come from a secure random generator. They are stored as a keyed hash using the server's secret, so a leaked database alone doesn't reveal them.
- **Simultaneous tries:** each try is counted in the database update itself, before the code is compared. Sending many guesses at once can't get past 5. Using the code and changing the password happen in one transaction, so a code can't be used twice.
- **No hints about accounts:** "Forgot password" replies before the email is sent, so the reply takes about the same time either way. `login` does the same password work for an unknown email. Sign-up still says when an email is already used, because people need to know.
- **Email failures** are written to the server log without the code. The person can ask for a new one.
- **History:** each change and reset is saved in the existing `AuditEvent` table.

### Limits

Limits are counted in the server's memory, so they reset when it restarts, and they work for one server. That is enough until v1.7 hosting. The code limits above are in the database and survive a restart.

When the app is hosted behind a proxy, the server must be told to trust it (`trust proxy`). Otherwise every visitor looks like one connection. This goes on the v1.7 list.

### Apps

The shared API client gets the new calls, and one place that notices an ended login (a 401 on a request that sent a token) and tells the app to log out. The password rule lives in `packages/shared` for the forms. The server keeps its own copy and has the final say, and a test checks that they match.

### New dependencies (backend only)

- `nodemailer`: sends email through any provider.
- `express-rate-limit`: counts tries.

## Not included

- Changing the email address
- Confirming the email at sign-up. Someone who signed up with a mistyped email can't reset their password. This is the next thing to add, and can use the same codes.
- Profile photos
- Two-step login, and Google or Facebook login
- A list of logged-in devices
- Deleting an account
- Email for orders and other alerts
- Category browsing and search (v1.5)

## Build order

Each phase leaves the app working:

1. **Server:** migration, password rules, limits, login versions, email, the new routes and tests.
2. **Web:** forgot password, Profile forms, ended logins.
3. **Mobile:** the same.
4. **Wrap-up:** README, `.env.example` and test scenarios, then a full check of both apps.

**Branch:** `v1.4.1-account-basics`, from `master`. The owner approves before any merge.

## How we know it works

**Automated tests**
- The right code works once. Wrong, used, expired and replaced codes all fail with the same message.
- The sixth try fails even with the right code.
- "Forgot password" gives the same reply for a known and an unknown email.
- After a change or reset, old logins get 401 and the new one works. A token made before this version still works until the password changes.
- A short password is refused for new passwords, and an existing short one can still log in.
- Wrong logins are stopped at the limit. Another account, or the same account from another connection, still works.
- Editing a profile can't change the email, seller status or another person's account.
- Codes are printed only when that is switched on, and never on a live server.
- All existing tests pass. Test logins change where `requireAuth` now reads the database.

**Scenarios against the real test database**
- SEC-05 (login limit) passes for the first time.
- New: 20 guesses sent at once count as no more than 5 tries, and the same correct code sent twice works once.

**By hand, on web and in Expo Go**
1. Log in on web and on the phone with the same account.
2. Reset the password on the phone using the code from the backend window.
3. The web app goes to the login page at the next action, and the new password works there.
4. Change the name and phone on web, and see them on the phone.
5. Repeat the new screens in Khmer and in dark mode.

## Six choices approved by the owner

1. **Passwords:** at least 8 characters, with no forced symbols. Existing shorter passwords keep working.
2. **Login limit:** 10 wrong tries, then a wait of up to 15 minutes.
3. **Codes:** 15 minutes, 5 wrong tries, 10 codes a day.
4. **Other devices** are always logged out when the password changes. There is no option to keep them.
5. **Emails** have English and Khmer in the same message. The alternative is to follow each person's app language, which the server doesn't know today.
6. **After a reset,** the person is logged in straight away instead of typing the new password again.

---

# Build Tasks

**Architecture:** `requireAuth` compares each login token's version with the database, so one number on `User` ends old logins. Reset codes live in one database row per account, and every send and guess is a conditional update. Both apps use the same API client, which reports an ended login in one place.

**Tech stack:** Express + Prisma 5 + PostgreSQL, Next.js 16 pages router, Expo SDK 58, `@shopwithme/shared` (CommonJS), `node --test`.

**Spec:** the design above.

## Global Constraints

- New dependencies, in `backend` only: `nodemailer` and `express-rate-limit`. Install with `npm install <name> --workspace=backend`. Check that `package-lock.json` changes only for them.
- New password: at least 8 characters (counted as code points), at most 72 UTF-8 bytes. Login never checks these rules.
- Code: 6 digits, 15 minutes, 5 tries, one use. One send per 60 seconds and 10 per 24 hours for each account.
- Never log or return a code, a code hash, `passwordHash` or `tokenVersion`. The only exception is the printed email when `SMTP_URL=print`.
- Phone: reuse `isValidPhone` from `backend/src/utils/storeValidation.js`.
- Every new app text key goes in both `en.js` and `km.js`. Server messages stay in English. Emails have both languages.
- Web: follow `apps/web/AGENTS.md`. New colours must also work in dark mode.
- Expo: start from the uppercase path `E:\`.
- Work on `v1.4.1-account-basics`. Don't merge or push without the owner's approval.
- Leave `swmRoadMap.md` out of these commits.

## Review Focus

1. **Many guesses sent at once:** no more than 5 are checked against one code. (Tasks 2 and 7)
2. **Password changed while the same app has other requests running:** their late 401s, sent with the old token, must not log this device out. (Task 4)
3. **A support or notification check on a logged-out device:** goes to the login page once, not in a loop. (Tasks 5 and 6)
4. **Email typed with capitals or spaces:** login, forgot and reset all find the same account, and share one login limit. (Tasks 2 and 3)
5. **Email service down:** the reply is unchanged, the server keeps running, and the log has the error without the code. (Task 2)

## File Map

| File | Purpose |
|---|---|
| `backend/prisma/schema.prisma` + one migration | `User.tokenVersion` and `PasswordReset` |
| `backend/src/utils/accountRules.js` (new) | Password and profile checks, without Prisma |
| `backend/src/utils/passwordReset.js` (new) | Issue and use codes |
| `backend/src/utils/mailer.js` (new) | Send or print an email |
| `backend/src/middleware/limits.js` (new) | Limits on tries |
| `backend/src/controllers/authController.js`, `routes/authRoutes.js`, `middleware/auth.js`, `utils/auth.js` | New routes and login versions |
| `backend/test/account.test.js` (new) | Server tests for v1.4.1 |
| `packages/shared/src/account.js` (new), `apiClient.js` | Password check for forms, new calls, ended logins |
| `apps/web/pages/auth/forgot-password.js` (new), `components/AccountForms.js` (new) | Web screens |
| `apps/mobile/src/screens/ForgotPasswordScreen.js` (new), `components/AccountForms.js` (new) | Mobile screens |

---

## Phase 1: Server

### Task 1: Password rules, changing the password and profile, and ending old logins

**Files:** Modify the schema, `utils/auth.js`, `middleware/auth.js`, `authController.js`, `authRoutes.js`, `backend/test/{security,current-findings}.test.js`. Create the migration, `accountRules.js` and `backend/test/account.test.js`.

**Produces:**
- The whole migration, so later tasks need none:

```prisma
// User
tokenVersion  Int            @default(0)
passwordReset PasswordReset?

model PasswordReset {
  userId       String    @id
  user         User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  codeHash     String?
  expiresAt    DateTime?
  attempts     Int       @default(0)
  lastSentAt   DateTime?
  dayStartedAt DateTime  @default(now())
  sentToday    Int       @default(0)
}
```

- `validatePassword(input)` → `{ password }` or `{ error, field: 'password' }`. Passwords are never trimmed.
- `validateProfile(body)` → `{ data: { fullName, phone } }` or `{ error, field }`. Both are trimmed; a blank phone becomes `null`.
- `signToken(user)` also puts `tokenVersion` in the token
- `setPassword(tx, user, passwordHash)` in `authController.js` → the updated user. `user` is the row just read.
- `PUT /api/auth/password` → `{ token, user }`, and `PUT /api/auth/me` → `{ user }`, with `sellerProfile` included like `GET /me`

- [x] **Step 1: Write the failing tests** in `account.test.js`. Run the real app over HTTP with a stand-in database, as `security.test.js` does.
  - `new passwords need 8 characters and at most 72 bytes`: 7 characters fail; 8 pass; 72 letters pass and 73 fail; 24 Khmer characters pass and 25 fail; a number fails. `register` returns 400 with `field: 'password'`.
  - `an existing short password can still log in`: 200.
  - `changing the password ends other logins`: the old token gets 401 from `GET /api/auth/me`, and the returned one gets 200.
  - `a token without a version works until the password changes`: sign one by hand with no `tokenVersion`.
  - `a deleted account's login stops working`: 401.
  - `a wrong current password changes nothing`: 400 with `field: 'currentPassword'`.
  - `two password changes at once`: the second finds the password already changed, gets 409 and changes nothing.
  - `editing a profile changes only name and phone`: sending `email`, `isSeller`, `tokenVersion` and `id` has no effect. A 101-character name, a blank name and phone `'abc'` each return 400 with the field.
  - `no reply contains passwordHash or tokenVersion`: register, login, me, and both `PUT` routes.
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Apply the migration.** Ask the owner to stop the backend dev server first, because Windows locks the Prisma client. Create the SQL with `npx prisma migrate diff`, as in v1.4, in `migrations/20261209090000_account_basics`. It must contain only one `ADD COLUMN`, one `CREATE TABLE` and its foreign key. Apply it with `npx prisma migrate deploy` to `shopwithme`, then run `npx prisma generate`. Never reset the database.
- [x] **Step 4: Implement.**
  - `requireAuth` reads `{ tokenVersion: true }` for the user and returns 401 `Invalid or expired token` if the user is missing or `(payload.tokenVersion ?? 0)` is different. A database error must go to `next`, not become a 401, or a short outage would log everyone out.
  - `setPassword` gets an already hashed password, so the slow hashing happens outside the transaction. It uses `updateMany` with the user's `id` and the `passwordHash` just read, adding 1 to `tokenVersion`. If nothing was updated, throw a 409. It also clears any reset code and writes an `audit` record (`entityType 'USER'`, `action 'PASSWORD_CHANGED'`).
  - `login` compares against a fixed dummy hash when the email is unknown.
- [x] **Step 5:** Give the old tests' stand-in users a `tokenVersion`. `npm --prefix backend test` passes.
- [x] **Step 6: Commit:** `feat(api): password rules, profile editing and ending old logins`

### Task 2: Email and reset codes

**Files:** Create `mailer.js` and `passwordReset.js`. Modify `authController.js`, `authRoutes.js`, `backend/.env.example`, `backend/package.json`, `package-lock.json`, `account.test.js`.

**Produces:**
- `mailer.js`: `emailAvailable()` → boolean, and `sendEmail({ to, subject, text })` → promise. They read `SMTP_URL` and `MAIL_FROM` when called.

| `SMTP_URL` | Result |
|---|---|
| A mail server address | Sends with `nodemailer` |
| `print` | Prints the email in the backend window. Unavailable when `NODE_ENV` is `production`. |
| Empty | Unavailable |

- `passwordReset.js`: `hashCode(userId, code)`, `issueCode(db, userId)` → the code, or `null` if it is too soon or over the daily limit, and `checkCode(db, userId, code)` → the matching `codeHash`, or `null`
- `POST /api/auth/forgot-password` → 200 `{ message: 'If this email has an account, we sent a code.' }`, or 503 when `emailAvailable()` is false
- `POST /api/auth/reset-password` → `{ token, user }`, or 400 `{ error: 'That code is wrong or has expired.', field: 'code' }`

**How codes work:**
1. `issueCode` makes sure the row exists, resets `sentToday` if `dayStartedAt` is more than 24 hours old, then does one `updateMany`. Its `where` requires the last send to be at least 60 seconds ago and `sentToday` below 10. It saves the new hash and expiry, sets `attempts` to 0 and counts the send. If nothing was updated, no email is sent.
2. The code comes from `crypto.randomInt(0, 1_000_000)`, padded to 6 digits. The hash is HMAC-SHA256 of `userId:code` with `JWT_SECRET`.
3. `checkCode` first adds 1 to `attempts` with `updateMany`, requiring a code, a future expiry and `attempts` below 5. This runs **outside** the password transaction, so a failed try stays counted. Only then does it compare the hashes, with `crypto.timingSafeEqual`.
4. Reset then runs one transaction: clear the code with `updateMany`, requiring the same `codeHash`, and call `setPassword`. If the code was already cleared, return the normal code error.

- [x] **Step 1: Write the failing tests.**
  - `a known and an unknown email get the same reply`: same status and body. Only the known one is emailed. `' SOK@Example.com '` finds the account.
  - `the reply does not wait for the email`: a send that never finishes still gets 200.
  - `a failed email is logged without the code` and the next request still works.
  - `the right code works once`: the password changes, the old login gets 401, the new one works, and a second use gets 400.
  - `wrong, expired, replaced and unknown-account codes give the same error`.
  - `the sixth try fails even with the right code`.
  - `codes can be sent once a minute and 10 times a day`, and again after 24 hours.
  - `a weak new password doesn't use up a try`: 400 with `field: 'password'`, and `attempts` is unchanged.
  - `codes are printed only when SMTP_URL is print and the server is not live`: with it empty, or `print` in production, forgot returns 503 and prints nothing.
  - `both password emails are sent`: a change and a reset each send "Your ShopWithMe password was changed".
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Implement.**
  - Pass `to` to `nodemailer` as `{ name: '', address: email }`. A plain string with a comma in it would send to two people.
  - Emails are plain text, English first and then Khmer. Code subject: `Your ShopWithMe code`, without the code itself, so it doesn't show on a locked phone.
  - A password change still works when email isn't available. It just sends nothing.
- [x] **Step 4:** Add `SMTP_URL="print"` and `MAIL_FROM="ShopWithMe <no-reply@example.com>"` to `.env.example` with a one-line explanation, and the same two lines to the local `backend/.env`.
- [x] **Step 5:** `npm --prefix backend test` passes.
- [x] **Step 6: Commit:** `feat(api): reset a forgotten password with an emailed code`

### Task 3: Limits on tries

**Files:** Create `limits.js`. Modify `authRoutes.js`, `backend/package.json`, `package-lock.json`, `account.test.js`.

**Produces,** using `express-rate-limit`. Every limit returns 429 `{ error: 'Too many tries. Please wait and try again later.' }`:

| Route | Counted by | Limit | Successful requests count |
|---|---|---|---|
| `POST /login` | connection + normalized email | 10 in 15 minutes | No |
| `POST /login` | connection | 100 in 15 minutes | No |
| `PUT /password` | user id | 10 in 15 minutes | No |
| `POST /forgot-password` | connection | 30 in 15 minutes | Yes |
| `POST /reset-password` | connection | 30 in 15 minutes | Yes |
| `POST /register` | connection | `SIGNUP_LIMIT`, default 20, in 1 hour | Yes |

- [x] **Step 1: Write the failing tests.**
  - `the eleventh wrong password is stopped`: ten 401s, then 429, even with the right password.
  - `capitals and spaces in the email don't get around the limit`.
  - `another account on the same connection still works`.
  - `another connection can still log in to the same account`: call from `127.0.0.2`.
  - `correct logins don't count`: 15 in a row return 200.
  - `20 wrong passwords at once`: no more than 10 are compared.
  - `the other routes stop at their limits`.
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Implement.** Use the package's `ipKeyGenerator` for the connection part, so an IPv6 user can't get a new count by changing address. Don't set `trust proxy`. Leave a one-line comment that limits are in memory, for one server, and need `trust proxy` behind a proxy (v1.7).
- [x] **Step 4:** `npm --prefix backend test` passes.
- [x] **Step 5: Commit:** `feat(api): limit login, sign-up and code tries`

## Phase 2: Shared code and web

### Task 4: Shared API calls, ended logins and wording

**Files:** Create `packages/shared/src/account.js`, `apps/mobile/test/account.test.js`. Modify `apiClient.js`, `index.js`, `i18n/en.js`, `i18n/km.js`.

**Produces:**
- `passwordProblem(password)` → `null`, `'auth.passwordShort'` or `'auth.passwordLong'`
- API calls: `forgotPassword(email)`, `resetPassword({ email, code, password })`, `changePassword({ currentPassword, password })`, `updateProfile({ fullName, phone })`
- `api.onSessionEnded(handler)` → a function that removes the handler. It is called when a reply is 401 **and** the request's token is still the saved one. The original error is still thrown.

- [x] **Step 1: Write the failing tests.**
  - `the apps and the server accept the same passwords`: compare with `validatePassword` for 7, 8, 72 and 73 letters, 24 and 25 Khmer characters, and 8 emoji.
  - `a 401 for the saved login ends the session`.
  - `a late 401 for an older login is ignored`: the saved token changes while the request is running.
  - `a wrong password at login doesn't end a session`: no token was sent.
  - `every v1.4.1 key has a Khmer translation`.
- [x] **Step 2:** Run `npm --prefix apps/mobile test`. The new tests fail.
- [x] **Step 3: Implement,** and add these keys in English and Khmer:

| Key | English |
|---|---|
| `auth.forgot` | Forgot password? |
| `auth.resetTitle` | Reset your password |
| `auth.resetSubtitle` | Enter your email and we'll send you a 6-digit code. |
| `auth.sendCode` | Send code |
| `auth.codeSent` | If this email has an account, we sent a code. |
| `auth.code` | 6-digit code |
| `auth.newPassword` | New password |
| `auth.passwordRule` | At least 8 characters |
| `auth.passwordShort` | Use at least 8 characters. |
| `auth.passwordLong` | This password is too long. |
| `auth.saveAndLogin` | Save and log in |
| `auth.resend` | Send a new code |
| `auth.resendIn` | Send a new code in {seconds}s |
| `auth.otherEmail` | Use another email |
| `auth.resetFailed` | Could not reset your password. |
| `auth.sessionEnded` | Please log in again. |
| `profile.edit` | Edit profile |
| `profile.phone` | Phone (optional) |
| `profile.saved` | Profile saved. |
| `profile.saveError` | Could not save your profile. |
| `profile.changePassword` | Change password |
| `profile.currentPassword` | Current password |
| `profile.otherDevices` | Other devices will be logged out. |
| `profile.passwordSaved` | Password changed. Other devices were logged out. |
| `profile.passwordError` | Could not change your password. |
| `common.save` | Save |

- [x] **Step 4:** `npm --prefix apps/mobile test` passes.
- [x] **Step 5: Commit:** `feat(shared): account calls, ended logins and wording`

### Task 5: Web

**Files:** Create `apps/web/pages/auth/forgot-password.js`, `apps/web/components/AccountForms.js`. Modify `lib/AuthContext.js`, `lib/safeNextPath.js`, `lib/useRequireAuth.js`, `pages/auth/{login,register}.js`, `pages/profile.js`, `styles/globals.css`.

**Produces:**
- `useAuth()` also gives `resetPassword(payload)`, `changePassword(payload)` and `updateProfile(payload)`, which save the new token and user, and `sessionEnded`
- `<AccountForms />`: the Edit profile and Change password buttons and forms

- [x] **Step 1: Ended logins.** `AuthProvider` handles `api.onSessionEnded`: clear the token and user, set `sessionEnded`, and go to `loginHref(router.asPath)`, unless already on an `/auth/` page. Move `loginHref` to `safeNextPath.js`, because `useRequireAuth.js` already imports `AuthContext.js`. The login page shows `auth.sessionEnded`. Logging in or out clears it.
- [x] **Step 2: Forgot password.** Both steps are on one page, as in the design. The code field uses `inputMode="numeric"`, `autoComplete="one-time-code"` and `maxLength="6"`. The password field uses `autoComplete="new-password"`. The resend button waits 60 seconds. `?next=` is kept from login and goes through `safeNextPath`.
- [x] **Step 3: Sign-up and Profile.** Sign-up shows `auth.passwordRule` and checks `passwordProblem` before sending. Profile shows `<AccountForms />` in the account card. Errors appear at the field the server names.
- [x] **Step 4: Check in a browser** against a test backend on `shopwithme_test`, using a production build on port 3100: the whole reset, a wrong code, resend, both Profile forms, and two browser sessions where one changes the password and the other goes to login once. Repeat the new screens in Khmer, in dark mode and at phone width.
- [x] **Step 5:** `npm --prefix apps/web test` and `npm --prefix apps/web run build` pass.
- [x] **Step 6: Commit:** `feat(web): reset and change password, edit profile`

## Phase 3: Mobile

### Task 6: Mobile

**Files:** Create `apps/mobile/src/screens/ForgotPasswordScreen.js`, `apps/mobile/src/components/AccountForms.js`. Modify `context/AuthContext.js`, `navigation/RootNavigator.js`, `screens/{Login,Register,Profile}Screen.js`.

**Produces:** the same `useAuth()` additions as web, and a `ForgotPassword` screen in the logged-out stack.

- [x] **Step 1: Ended logins.** `AuthProvider` handles `api.onSessionEnded`: clear the token, set the user to null and the mode to `buyer`, and set `sessionEnded`. `RootNavigator` then shows Login, which shows `auth.sessionEnded` in a `Notice`.
- [x] **Step 2: Forgot password.** The same steps as web. The code field uses `keyboardType="number-pad"`, `textContentType="oneTimeCode"` and `autoComplete="one-time-code"`. Pass the email already typed on Login to this screen.
- [x] **Step 3: Sign-up and Profile.** As on web, in both buyer and seller mode.
- [x] **Step 4:** `npm --prefix apps/mobile test` passes, and the iOS and Android bundles compile (`npx expo export`).
- [x] **Step 5: Commit:** `feat(mobile): reset and change password, edit profile`
- [ ] **Step 6: The owner checks in Expo Go:** the five steps under "By hand" in the design, and that the keyboard doesn't cover the code or password fields.

## Phase 4: Wrap-up

### Task 7: Real-database scenarios and documentation

**Files:** Modify `backend/scenarios/run-scenarios.js`, `TEST_SCENARIO_RESULTS.md`, `README.md`.

- [x] **Step 1: Scenarios.** Start the test backend with `SIGNUP_LIMIT=1000` and `SMTP_URL=print`, and note this in the runner's header. To know a code, the runner saves its own `hashCode` result in the test database after calling forgot.
  - SEC-05: expect ten 401s, then 429. Remove "expected to fail".
  - AUTH-08: reset with the right code. The old login gets 401 and the new password works.
  - AUTH-09: 20 wrong guesses at once leave `attempts` at 5, and the right code then fails.
  - AUTH-10: the right code sent twice at once: one 200 and one 400.
  - AUTH-11: changing the password ends the other login and keeps this one.
  - AUTH-12: `PUT /auth/me` ignores `email` and `isSeller`.
- [x] **Step 2: Run them** on `shopwithme_test`, after applying the migration there with `npx prisma migrate deploy`. Never use the dev database. Record the real results, including any failures.
- [x] **Step 3: Update the README:** the new account features, `SMTP_URL`, `MAIL_FROM` and `SIGNUP_LIMIT`, how to find a printed code, how to use Gmail with an app password, the new migration, and the limits' one-server and `trust proxy` notes. Correct the line about shorter-lived tokens.
- [x] **Step 4: Final check.** All three test suites and the web build pass. Search the test backend's log for `passwordHash` and for any code outside a printed email.
- [x] **Step 5: Commit:** `docs: v1.4.1 account basics and scenario results`
- [x] **Step 6: One separate reviewer** checks the whole branch. Fix what matters, each with a failing test first.
- [x] **Step 7: Ask the owner** to try it and approve the merge into `master`.
