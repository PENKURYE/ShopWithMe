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
- Anyone can tap **"Become a Seller"** in their profile → creates a `SellerProfile`, flips `isSeller` to true, no new account needed.
- The JWT carries `isSeller`, so protected seller routes are gated server-side (`requireSeller` middleware) — this isn't just a UI toggle.
- Seller Center is a protected destination while Marketplace, Cart, and Orders remain available in the main navigation. Sellers can use the navigation shortcut to move between the seller dashboard and marketplace.

## Getting started

### 1. Backend

```bash
cd backend
cp .env.example .env        # then fill in DATABASE_URL and JWT_SECRET
npm install
npx prisma migrate dev --name init
npm run seed                 # sample categories
npm run dev                  # http://localhost:4000
```

Requires a running PostgreSQL instance (local, Docker, or hosted e.g. Supabase/Neon/Railway).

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

### 4. Mobile app

```bash
cd apps/mobile
npm install
npx expo start
```

Scan the QR code with Expo Go (iOS/Android), or press `i` / `a` for a simulator. If testing on a physical device, update `API_URL` in `apps/mobile/src/services/api.js` to your machine's LAN IP (not `localhost`).

## Core features included

- **Auth**: register/login, JWT-based sessions
- **Marketplace**: browse/search products, product detail pages
- **Cart**: add/update/remove items
- **Checkout**: cart → order, with per-item seller snapshot (so sellers see only their own sales)
- **Seller Center**: seller-only dashboard, product catalog, image uploads, categories, inventory, store profile, customers, orders, and sales
- **Buyer/seller navigation**: same account and login, with a protected Seller Center alongside buyer pages

## What's stubbed / left for you to build out

- **Payments**: checkout creates an `Order` but doesn't call a payment processor. Wire in Stripe/PayPal at the `checkout` step in `orderController.js`.
- **Address management**: the schema and checkout endpoint expect an `addressId`; there's no UI yet to add/select addresses.
- **Image storage**: Seller image uploads are saved under `backend/uploads` and product records store their URLs. This is suitable for local development; production deployments should use persistent object storage (for example S3 or Cloudinary) instead of an instance-local folder.
- **Seller data migration**: the `seller_center` Prisma migration adds product SKU/brand/pricing/status/inventory fields, store contact/address fields, and per-seller order-item status.
- **Reviews**: the `Review` model exists but has no API routes yet.
- **Push notifications, order tracking, refunds, seller payouts**: not modeled yet — natural next steps once the core loop is live.
- **Token refresh on role change**: becoming a seller re-issues a token client-side already; consider a shorter-lived token + refresh flow for production.

## Tech choices (and why)

- **React Native + Next.js**, sharing one JS API client — matches your stack preference and keeps buyer/seller logic consistent across platforms.
- **PostgreSQL + Prisma**: a marketplace is inherently relational (users ↔ products ↔ orders ↔ reviews), so a relational DB with a typed schema beats a NoSQL/Firebase model here — and Prisma migrations keep the schema versioned as you grow.
