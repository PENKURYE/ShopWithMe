# ShopWithMe — Build Plan v1.0 (for Claude Code)

**Goal**: Take the existing scaffold (backend + shared package + web + mobile) from a wired-together skeleton to a working, testable app: register → become a seller → list a product → buy it as another user → seller sees the sale.

**Stack**: Node/Express + PostgreSQL (Prisma) · Next.js (web) · React Native/Expo (mobile) · shared JS API client.

Work through phases **in order**. Each phase has a Definition of Done (DoD) — don't move on until it's met. Commit after each phase.

---

## Phase 0 — Environment & Install

- [ ] Unzip/place the project at repo root; `git init` and initial commit of the scaffold as-is.
- [ ] Provision a PostgreSQL instance (local Docker, or Neon/Supabase/Railway free tier).
- [ ] `backend/.env` from `.env.example` — fill `DATABASE_URL`, generate a real `JWT_SECRET`.
- [ ] `apps/web/.env.local` from `.env.local.example`.
- [ ] From repo root: `npm install` (wires up the `@shopwithme/shared` workspace for both apps).
- [ ] `cd backend && npx prisma migrate dev --name init && npm run seed`.

**DoD**: `npm run dev` in `backend/` starts cleanly on port 4000, `GET /health` returns `{status: "ok"}`, and `npx prisma studio` shows seeded categories.

---

## Phase 1 — Backend correctness pass

The backend was scaffolded but never run. Expect small bugs. Go endpoint by endpoint with real HTTP calls (curl/Postman/Thunder Client), not just reading code.

- [ ] Auth: register → login → `GET /api/auth/me` with the returned token.
- [ ] Seller: `POST /api/sellers/become` → confirm `isSeller` flips and a fresh token comes back.
- [ ] Products: create (as seller), list (public, no auth), get by id, update, delete. Confirm a non-owner seller gets 403 on update/delete.
- [ ] Cart: add, list, update quantity, remove.
- [ ] Checkout: **you'll hit a wall here — there's no address yet.** Add a minimal `POST /api/addresses` + `GET /api/addresses` (route + controller, following the existing pattern) before checkout can be tested end-to-end. Then: add to cart → create address → checkout → confirm order + order items created, cart cleared.
- [ ] Seller sales: `GET /api/orders/sales` shows the item from the order above.
- [ ] Fix any bugs found (e.g. Decimal serialization from Prisma → JSON, validation gaps, error message clarity).

**DoD**: A documented sequence of curl commands (save as `backend/API_TEST.md` or a Postman/Thunder collection) that exercises the full buyer+seller loop end to end against a running server, with no manual DB edits required.

---

## Phase 2 — Web app wiring

- [ ] `npm run dev` in `apps/web`, confirm it boots against the real backend.
- [ ] Walk the flow manually: register → browse marketplace (empty state) → profile → become a seller → add product → see it in marketplace as a second (or logged-out) user → add to cart → checkout.
- [ ] Build the missing address step referenced in `cart.js` (simple form: create address inline, then call `api.checkout({ addressId })`). This was intentionally left as a TODO in the scaffold.
- [ ] Fix any prop/state bugs surfaced by real usage (e.g. stale product lists after creating a product, missing loading/error states).
- [ ] Add basic route protection: redirect to `/auth/login` from `/profile`, `/cart`, `/orders`, `/seller/*` when logged out (currently these pages assume a logged-in user).

**DoD**: The full loop (register → become seller → list product → second account buys it → seller sees the sale) works in the browser with no console errors.

---

## Phase 3 — Mobile app wiring

- [ ] `npx expo start` in `apps/mobile`; run on iOS simulator, Android emulator, or Expo Go.
- [ ] Update `API_URL` in `src/services/api.js` to your LAN IP if testing on a physical device.
- [ ] Same manual walk as Phase 2, on device: register → become seller → add product → switch to buyer mode → buy from another account → check Sales tab.
- [ ] Build the missing checkout screen (address entry, since `CartScreen.js` currently stubs it with an Alert).
- [ ] Fix any RN-specific bugs (SafeArea insets, keyboard avoiding on forms, image aspect ratios).

**DoD**: Same buyer+seller loop works on at least one real or simulated device per platform (iOS + Android), including checkout.

---

## Phase 4 — Fill the intentionally-stubbed gaps

Pick based on priority; each is independent:

- [ ] **Addresses**: proper CRUD + "select at checkout" UI (should already exist minimally from Phases 1–3; polish here — default address, edit/delete).
- [ ] **Image uploads**: integrate S3, Cloudinary, or Supabase Storage. Add an upload endpoint or direct-to-bucket signed URL flow; wire "Add Product" forms (web + mobile) to upload before calling `createProduct`.
- [ ] **Payments**: integrate Stripe (or similar) at checkout. Backend: create a PaymentIntent before finalizing the order; only mark `status: PAID` on webhook confirmation.
- [ ] **Reviews**: add `POST /api/products/:id/reviews` and `GET` (already partially modeled in Prisma schema) + review UI on product detail pages.
- [ ] **Order status updates**: seller-side UI to move an order through `PENDING → PAID → SHIPPED → DELIVERED`.

**DoD**: Each item ships with a working end-to-end path (not just a backend route with no UI, or vice versa).

---

## Phase 5 — Hardening & deploy

- [ ] Input validation on every write endpoint (`express-validator` is already a dependency — use it).
- [ ] Rate limiting on auth endpoints.
- [ ] Backend: deploy to Railway/Render/Fly.io with managed Postgres.
- [ ] Web: deploy to Vercel, pointing `NEXT_PUBLIC_API_URL` at the deployed backend.
- [ ] Mobile: EAS Build for iOS/Android; confirm production `API_URL`.
- [ ] Smoke-test the full loop against production URLs.

**DoD**: A stranger can register, become a seller, list a product, and a second stranger can buy it — all on deployed infrastructure.

---

## File map (for reference while working)

```
backend/src/{controllers,routes,middleware}/   — one file per resource, same pattern throughout
backend/prisma/schema.prisma                    — source of truth for the data model
packages/shared/src/apiClient.js                — add new endpoints here once, both apps get them
apps/web/pages/                                 — one file per route (Next.js file-based routing)
apps/web/lib/AuthContext.js                     — buyer/seller `mode` lives here (web)
apps/mobile/src/context/AuthContext.js          — same, for mobile
apps/mobile/src/navigation/RootNavigator.js     — swaps Buyer/Seller tab sets based on `mode`
```

**Convention to keep**: `isSeller` (server-enforced, in the JWT) gates *permission*. `mode` (client-only state) gates *which UI is shown*. Don't conflate them — a route should never trust `mode`, only `isSeller`/`requireSeller`.
