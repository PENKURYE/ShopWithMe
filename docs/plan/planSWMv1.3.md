# ShopWithMe — Build Plan v1.3 (for Claude Code)

**Goal**: Two changes on top of the working buyer+seller loop from v1.0:

1. **Buyer addresses** — buyers add, edit, set a default, and archive delivery addresses from their profile. Checkout uses them.
2. **Store setup** — "Become a Seller" collects full store details (name, description, contact, store address) before the shop is created.

**Stack**: Node/Express + PostgreSQL (Prisma) · Next.js (web) · React Native/Expo (mobile) · shared JS API client.

Work through phases **in order**. Each phase has a Definition of Done (DoD). Don't move on until it's met. Commit after each phase.

---

## Decisions (settled — do not ask)

- **Country**: free text for now. Store the trimmed value the user types. No dropdown until launch markets are known.
- **Archive vs delete**: deleting an address *archives* it (`archivedAt` column). Archived addresses are hidden from lists and rejected at checkout. Past orders keep their address. Never hard-delete an address.
- **Phone**: a loose placeholder pattern — digits, spaces, `+`, `-`, parentheses; 7 to 20 characters. All phone validation lives in one function so it can be replaced with a real library (e.g. `libphonenumber-js`) when the app sells internationally. Do not add the library in this release.
- **Address limit**: 20 active (non-archived) addresses per buyer. The 21st returns 400.
- **Contact email**: defaults to the account email when left blank.
- **Store address vs shipping address**: kept separate. Never copy one into the other.
- **Logo**: stays a URL string. No logo upload in this release.
- **Address has no phone field** in this release.

---

## Phase 0 — Baseline

- [ ] `git status` is clean, or the changes are committed. Create a branch `v1.3-addresses-and-store-setup`.
- [ ] `cd backend && npm test` and `cd apps/mobile && npm test`. Record the pass count. Every existing test must still pass at the end.
- [ ] Confirm `backend/.env` is in `.gitignore` and is not staged.

**DoD**: Baseline test counts recorded. Working on a branch.

---

## Phase 1 — Shared validators (backend)

- [ ] Create `backend/src/utils/addressValidation.js`. Move `validateShippingAddress` out of `orderController.js` and export it. Update the import in `orderController.js`. Behavior must not change.
- [ ] Create `backend/src/utils/storeValidation.js` with `validateStoreProfile(input, { requireAll })`:
  - When `requireAll` is true: `storeName`, `addressLine1`, `city`, and `country` are required.
  - Enforce max lengths already defined in `sellerController.updateStore` (storeName 120, description 3000, logoUrl 2048, bannerUrl 2048, contactEmail 254, contactPhone 50, addressLine1/2 200, city/state/country 100, postalCode 30).
  - `contactEmail`: basic email format check when present.
  - `contactPhone`: loose placeholder pattern from the decisions above.
  - Trim every string. Convert blank optional fields to `null`.
  - Return `{ data }` or `{ error, field }`.
- [ ] `updateStore` uses this validator with `requireAll: false`. Behavior for existing callers must not change.

**DoD**: Both validators have unit tests for: required fields, trimming, max length, bad email, bad phone, blank→null.

---

## Phase 2 — Store setup on "Become a Seller" (backend)

- [ ] `becomeSeller` accepts: `storeName`, `description`, `logoUrl`, `contactEmail`, `contactPhone`, `addressLine1`, `addressLine2`, `city`, `state`, `country`, `postalCode`.
- [ ] Validate with `validateStoreProfile(..., { requireAll: true })`. Return 400 with the failing field name.
- [ ] `contactEmail` defaults to the account email when blank.
- [ ] Keep 409 when a profile already exists.
- [ ] Profile creation and `isSeller = true` stay in one transaction.
- [ ] Ignore `isSeller`, `userId`, and `id` in the request body.

**DoD**: `POST /api/sellers/become` with a full body creates the profile. Missing `addressLine1` returns 400 naming the field. A second call returns 409 and leaves the first profile unchanged.

---

## Phase 3 — Buyer addresses (backend)

- [ ] Prisma migration: add `archivedAt DateTime?` to `Address`. Run `npx prisma migrate dev --name buyer_address_management`.
- [ ] Create `backend/src/controllers/addressController.js` and `backend/src/routes/addressRoutes.js`. Mount in `app.js`.
- [ ] Endpoints:
  - `GET /api/addresses` — active addresses only (keep the existing path and response shape).
  - `POST /api/addresses` — create. First address becomes default. Enforce the 20-active limit.
  - `PUT /api/addresses/:id` — update. Another buyer's address returns 404, never 403.
  - `PATCH /api/addresses/:id/default` — set default in a transaction. Exactly one default per buyer.
  - `DELETE /api/addresses/:id` — archive (`archivedAt = now()`). If it was the default, promote the most recently created remaining active address.
- [ ] `checkout`: an archived `addressId` returns 404 with the same message as a missing address.
- [ ] `checkout` order snapshot is unchanged.

**DoD**: Every endpoint scoped to the buyer. Archiving hides the address and blocks it at checkout. Existing orders still show their address.

---

## Phase 4 — Shared API client

- [ ] `packages/shared/src/apiClient.js`: add `listAddresses`, `createAddress`, `updateAddress`, `setDefaultAddress`, `archiveAddress`.
- [ ] `becomeSeller` sends the full store payload. The old single-field call shape still works.

**DoD**: Both web and mobile can call every new method.

---

## Phase 5 — Web: buyer addresses

- [ ] `apps/web/pages/profile.js`: add an "Addresses" section under the account card.
  - List with a Default badge.
  - Add, Edit, Set default, Remove buttons.
  - Inline form for add and edit; field-level server errors.
  - Confirm before removing.
- [ ] `apps/web/pages/cart.js`: checkout preselects the default address. Keep the inline "new address" option.

**DoD**: A buyer can add two addresses, change the default, archive one, and check out using the default. The archived address no longer appears.

---

## Phase 6 — Web: store setup form

- [ ] `apps/web/pages/profile.js` become-seller form becomes three sections:
  - **Store details**: store name (required, 120), description (optional, 3000).
  - **Contact**: contact email (pre-filled with account email), contact phone (optional).
  - **Store address**: address line 1 (required), line 2, city (required), state, country (required, free text), postal code.
- [ ] Client-side validation uses the same rules. Server errors appear next to the matching input.
- [ ] Keep the existing "Open Seller Center" success state.

**DoD**: A new buyer can open a shop with the full form. A bad phone shows the error under the phone field.

---

## Phase 7 — Mobile

- [ ] Profile screen: same address list and form (keep it simple; no separate address-book screen).
- [ ] Become-seller screen: same store form, scrollable, keyboard-avoiding.
- [ ] Checkout screen: preselect default address.

**DoD**: On iOS and Android, a buyer can add an address and open a shop.

---

## Phase 8 — Tests

- [ ] Backend tests (add to `backend/test/`):
  - Buyer A cannot update or delete buyer B's address (404).
  - Setting a new default clears the old one.
  - Archiving hides the address from `GET` and makes checkout return 404.
  - Archiving the default promotes another address.
  - An order placed before archiving still shows its address.
  - 21st active address returns 400.
  - Become-seller: missing `addressLine1`, `city`, or `country` → 400 naming the field.
  - Become-seller: bad contact email → 400.
  - Become-seller: fields trimmed, blanks stored as `null`.
  - Become-seller: second call → 409, first profile unchanged.
  - Become-seller: body with `isSeller: false` or another `userId` is ignored.
- [ ] `npm test` in `backend` and `apps/mobile`: all existing and new tests pass.

**DoD**: Test counts higher than baseline, zero failures.

---

## Phase 9 — Documentation and wrap-up

- [ ] Update `README.md`: move "address-book UI" out of the stubbed list; note store setup fields.
- [ ] Update `backend/API_TEST.md` (if present) with curl examples for the new address endpoints.
- [ ] Write `PHASE3_COMPLETION_SUMMARY.md` in the same style as the Phase 1 and 2 summaries.
- [ ] List every file changed and every decision that differs from this plan.

**DoD**: Docs match the code. Summary committed.

---

## File map

```
backend/src/utils/addressValidation.js          — shipping/buyer address validation (shared)
backend/src/utils/storeValidation.js            — store profile validation (shared)
backend/src/controllers/addressController.js    — buyer address CRUD + archive
backend/src/routes/addressRoutes.js             — mounted in app.js
backend/src/controllers/sellerController.js     — becomeSeller, updateStore
backend/prisma/schema.prisma                    — Address.archivedAt
packages/shared/src/apiClient.js                — every new endpoint, added once
apps/web/pages/profile.js                       — addresses + store setup form
apps/web/pages/cart.js                         — default address at checkout
apps/mobile/src/…                               — profile, become-seller, checkout screens
```

**Convention to keep**: `isSeller` (server-enforced, in the JWT) gates *permission*. `mode` (client-only state) gates *which UI is shown*. Don't conflate them.
