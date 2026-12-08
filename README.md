up# ShopWithMe

A marketplace app where **every account can buy and sell** — no separate seller signup, no separate app. Become a seller from your profile and manage your store from Seller Center with the same account you shop with.

## Structure

```
ShopWithMe/
├── backend/              Node.js + Express + PostgreSQL (Prisma ORM)
├── packages/shared/       Platform-agnostic API client used by both apps
├── apps/mobile/           React Native (Expo) — iOS + Android
└── apps/web/              Next.js — web
```

## How the buyer/seller model works

- One `User` record. A boolean `isSeller` flag + a `SellerProfile` unlock seller features.
- Anyone can tap **"Become a Seller"** in their profile (it's no longer in the top nav) → the store setup form opens (Cancel closes it) → fills in store setup (store name and description; contact email, pre-filled with the account email, and phone; store address with address line 1, city and country required) → creates a `SellerProfile`, flips `isSeller` to true, no new account needed. The store address is the seller's business address and is never used as a delivery address.
- **Log out** is in Profile (web and mobile) and asks for confirmation.
- The JWT carries `isSeller` for client navigation, while protected seller routes re-check the current account and seller profile in the database on every request.
- Seller Center is a protected destination while Marketplace, Cart, and Orders remain available in the main navigation. Sellers can use the navigation shortcut to move between the seller dashboard and marketplace.

## Getting started

### 1. Backend

```bash
cd backend
cp .env.example .env        # set DATABASE_URL and JWT_SECRET
npm install
npx prisma migrate dev
npm run seed                 # sample categories
npm run dev                  # http://localhost:4000
```

Requires a running PostgreSQL instance and an existing `shopwithme` database. For a local PostgreSQL server, set `DATABASE_URL` in `backend/.env` to `postgresql://postgres:<password>@localhost:5432/shopwithme?schema=public` (URL-encode special characters in the password), create the database, then run the migrations.

The previous local SQLite schema and migration history are retained under `backend/prisma/sqlite`. To copy its data into a freshly migrated, empty PostgreSQL database, run `npm run prisma:generate:sqlite` and then `npm run migrate:sqlite-to-postgres` from `backend`. The copy is transactional, verifies table counts, refuses to write into a non-empty PostgreSQL database, and leaves the SQLite database unchanged. The migrations add the category Other, which counts as data: delete that row before the copy, and run `npm run seed` afterwards.

The additive `customer_care_modules` migration is included in both the PostgreSQL and SQLite migration tracks. Apply the migration for the database you actually run before using warranty, refund, or support endpoints; the normal PostgreSQL setup command above applies pending migrations.

The additive `buyer_address_management` migration (`Address.archivedAt`, `Address.createdAt`) exists only in the PostgreSQL track; the retained SQLite track was not updated. The same is true of `order_delivery` (`Address.phone`, `OrderItem.courier`, `OrderItem.trackingNumber`) `account_basics` (`User.tokenVersion`, `PasswordReset`) and `browse_search` (`Product.priceAmount`, a number PostgreSQL calculates from `price`, and the category Other).

**Email for password resets** is set in `backend/.env`:

- `SMTP_URL="print"` (in `.env.example`) sends nothing. The email, with its code, appears in the window where the backend runs. This is for development only and is refused when `NODE_ENV=production`.
- To send real email, set `SMTP_URL` to your mail server. For Gmail, turn on 2-Step Verification, create an app password, and use `smtps://yourname%40gmail.com:<app password without spaces>@smtp.gmail.com`. Set `MAIL_FROM` to the same address.
- Without `SMTP_URL`, "Forgot password?" says it is unavailable. Everything else works.

`SIGNUP_LIMIT` (optional, default 20) is how many sign-up requests one connection can make per hour. The scenario runner needs it higher.

### 2. Shared package

Nothing to run — `apps/web` and `apps/mobile` both depend on `@shopwithme/shared` via the npm workspace, so `npm install` at the repo root wires it up.

```bash
npm install   # from the repo root, installs all workspaces
```

### 3. Web app

```bash
cd apps/web
cp .env.local.example .env.local
npm run dev                  # http://localhost:3000
```

Run the web tests with `npm test` from `apps/web`.

### 4. Mobile app

```bash
cd apps/mobile
npm install
cp .env.example .env
npx expo start
```

Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` before starting Expo. The example uses `http://10.0.2.2:4000/api` for the Android emulator. For the iOS simulator, use `http://localhost:4000/api`; for a physical device, use your development computer's reachable host/IP and ensure the backend is listening on the network. Do not commit the local `.env` file. Restart Expo after changing the URL.

## Core features included

- **Auth**: register/login, JWT-based sessions. People can reset a forgotten password with a 6-digit code sent by email, change their password, and edit their name and phone in Profile (web and mobile). Changing or resetting the password logs out every other device. New passwords need at least 8 characters; older, shorter ones still log in
- **Marketplace**: browse every product 20 at a time, filter by category and price, sort, and search, on web and mobile. Search looks in the name, brand, description, category (English or Khmer) and store name, ignores capitals, and shows name matches first. On web, the page address holds the search, filters and sort, so links can be shared
- **Cart**: add/update/remove items
- **Checkout**: cart → order, with per-item seller snapshot (so sellers see only their own sales); the buyer's default address is preselected
- **Address book**: buyers add, edit, set a default, and remove delivery addresses from their profile (web and mobile). Removing archives the address: it disappears from lists and checkout, and past orders keep it. Editing an address that an order already uses saves the change as a new address, so past orders are unchanged. Every address needs a phone number; an address saved before v1.4 without one gets it at checkout, saved to the same address, so earlier orders using it show the phone too. Up to 20 active addresses per buyer; the first one becomes the default
- **Order delivery**: sellers see the delivery address and phone for their own orders, and mark their items paid, shipped (with optional courier and tracking number) or delivered, on web and mobile. Buyers see each item's status and tracking, and can cancel an item while it is pending
- **Order alerts**: in-app notifications for new orders, shipping, delivery and cancellations
- **After-sales**: purchase-time warranty coverage snapshots, buyer warranty claims, refund requests/review, and linked seller conversations
- **Customer service**: buyer/seller support tickets, messages, private attachments, internal notes, staff assignment, and in-app notifications
- **Seller Center**: seller dashboard, product catalog, image uploads, categories, inventory, store profile, customers, orders, warranties, refunds, and support tickets
- **Buyer/seller navigation**: same account and login, with a protected Seller Center alongside buyer pages

## What's stubbed / left for you to build out

- **Payments**: checkout creates an `Order` but doesn't call a payment processor. Refund requests can be reviewed and approved, but execution remains unavailable until checkout stores provider payment references and a payment adapter/webhook confirms refunds. A refund is never marked `REFUNDED` merely because a seller approved it.
- **Address details**: country is free text (no list until launch markets are known). Address and store phones use a loose placeholder check (digits, spaces, `+`, `-`, parentheses; 7–20 characters) in `backend/src/utils/storeValidation.js`, to be replaced by a real phone library for international sales. Store logos remain URLs; there is no logo upload. Addresses entered inline at checkout are still saved to the buyer's address book without the 20-address limit.
- **File storage**: product images are saved under `backend/uploads` (up to 10 images, 5 MB each, JPEG/PNG/WebP/GIF content checked); support evidence is kept separately under the ignored, authenticated `backend/private-uploads` directory. Product image upload is available on web and mobile. These local directories are suitable for development only; production should use persistent private object storage.
- **Seller data migration**: the `seller_center` Prisma migration adds product SKU/brand/pricing/status/inventory fields, store contact/address fields, and per-seller order-item status.
- **Reviews**: not available in the web/mobile UI or API. The legacy `Review` model remains in the schema, but product detail pages explicitly identify reviews as unavailable and the product API does not expose review data.
- **Mobile support**: buyers have refund, warranty, support and notification screens in the mobile app. Sellers can update orders and read notifications there, but handle refunds, warranties, support and product editing on the web.
- **Support staff scope**: store owners can access all of their store's tickets; active staff can access only tickets assigned to them. Only the owner can assign tickets or manage staff access. The store owner is a valid assignee.
- **Order status**: items move Pending → Paid (optional) → Shipped → Delivered; the rules are in `backend/src/utils/orderStatus.js`. Sellers can cancel until delivery, buyers only while pending, and Delivered and Cancelled are final. Cancelling returns stock, and is refused while the item has an open or approved refund request. Shipping skips an item while its refund request is undecided, or when an approved refund covers its whole quantity. "Paid" is the seller's own note, not proof of payment. Seller changes update only that seller's items; the parent order shows the least advanced non-cancelled item status, or `CANCELLED` when every item is cancelled.
- **Support status**: buyer or seller replies reopen `RESOLVED` tickets. `CLOSED` is terminal; start a new ticket instead of reopening it.
- **Email handling**: registration stores trimmed lowercase email addresses, and login trims and lowercases email input before lookup.
- **Refund reservations**: a request reserves its requested quantity and amount. Partial approval releases only the unapproved amount and keeps the requested quantity reserved; rejection or eligible cancellation releases both. Approval does not execute a payment, and reservations remain consumed after provider-confirmed refunds to prevent duplicate refunds.
- **Seller category counts**: counts include all listings (draft, published, and unpublished), as stated in the category view.
- **Marketplace sorting**: the default is newest, or best match with a search; there is no popularity metric or “Popular” sort.
- **Product categories**: a product needs a category to be published; drafts don't. Products published before v1.4.5 without one stay on sale, and their stock can still be changed. To add a category, add it to `backend/prisma/seed.js` and run `npm run seed`. Give it a Khmer name in `packages/shared/src/i18n` (`CATEGORY_KEYS`, `en.js`, `km.js`) and in `KHMER_CATEGORIES` in `backend/src/utils/catalogQuery.js`.
- **Search limits**: no spelling correction, synonyms or suggestions. It uses the first 100 characters and 8 words. Every search reads all products on sale; speeds with 10,000 products are in `TEST_SCENARIO_RESULTS.md`.

Run the focused regression tests with `npm test` from `backend`, `apps/web` and `apps/mobile`. They cover server authorization and state rules, address book and store setup rules, plus mobile API configuration and checkout confirmation.
- **Push and email notifications, live courier tracking, seller payouts**: not implemented. Order and support notifications are in-app only; the only emails are for password resets and changes.
- **Account gaps**: the email address can't be changed, and it isn't confirmed at sign-up, so someone who mistyped it can't reset their password.
- **Limits on tries**: login, sign-up and code limits (`backend/src/middleware/limits.js`) are counted in memory, for one server, and reset when it restarts. Behind a proxy, Express must also be told to trust it (`trust proxy`), or every visitor counts as one connection.
- **Token refresh on role change**: becoming a seller re-issues a token client-side already. Logins last 7 days (`JWT_EXPIRES_IN`) and end early when the password changes, because every request checks the account's `tokenVersion`.

## Tech choices (and why)

- **React Native + Next.js**, sharing one JS API client — matches your stack preference and keeps buyer/seller logic consistent across platforms.
- **PostgreSQL + Prisma**: a marketplace is inherently relational (users ↔ products ↔ orders ↔ reviews), so a relational DB with a typed schema beats a NoSQL/Firebase model here — and Prisma migrations keep the schema versioned as you grow.
