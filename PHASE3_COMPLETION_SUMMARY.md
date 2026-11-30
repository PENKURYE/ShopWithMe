# Phase 3 Completion Summary: Buyer Addresses and Store Setup (plan v1.3)

Built on branch `v1.3-addresses-and-store-setup` from `planSWMv1.3.md`, one commit per phase. Verified on 2026-11-30 against PostgreSQL 19 (`localhost:5434`).

## Test counts

| Suite | Baseline (Phase 0) | After Phase 8 |
|---|---|---|
| `backend` `npm test` | 18 pass, 0 fail | **37 pass, 0 fail** |
| `apps/mobile` `npm test` | 2 pass, 0 fail | **2 pass, 0 fail** |

All 18 original backend tests still pass. One of them had its assertion updated (see "Deviations", item 4).

## How it was verified
- **Unit tests:** 19 new backend tests.
  - 7 cover the two validators.
  - 12 cover the address book and become-seller. These use an in-memory fake database and check real outcomes, such as which address ends up as the default.
  - I broke the code on purpose three times (checkout accepting archived addresses, edits made in place, trusting `userId` from the body). A test failed each time.
- **Live API checks:** run against a backend on port 4100 connected to the separate `shopwithme_test` database. All 20 address-book checks passed, as did every become-seller case.
- **Real browser (headless Edge):** run against the dev web app and API.
  - **Phase 5:** add two addresses (a blank city shows the error under the City field), change the default, remove one, then check out. Checkout preselected the default and didn't offer the removed address.
  - **Phase 6:** fill the full store form with a bad phone (the error appeared under the phone field), fix it, open the shop, and land in Seller Center.
  - No console errors in either flow.
- **Mobile:** `expo export` builds cleanly for Android and iOS. It was **not** run on a device or emulator, because none is available.

## Plan checklist

### ✅ Phase 0: Baseline
Created the branch. The earlier uncommitted work was committed as the baseline. Test counts were recorded. `backend/.env` is ignored by git and was neither tracked nor staged.

### ✅ Phase 1: Shared validators
- **`utils/addressValidation.js`:** `validateShippingAddress` was moved here unchanged. It now also returns the failing `field`, which checkout ignores.
- **`utils/storeValidation.js`:** `validateStoreProfile(input, { requireAll })` trims every value and turns blank optional fields into `null`. It applies the same maximum lengths as before, checks the email format, and returns `{ data }` or `{ error, field }`.
- **Phone check:** all phone validation lives in one function, `isValidPhone`, marked with a `shortcut:` comment so it can be swapped for a real phone library later.
- **`updateStore`** uses the validator in partial mode.

### ✅ Phase 2: Store setup on "Become a Seller"
- `POST /api/sellers/become` accepts the full set of store fields. It returns 400 with the failing `field`, and the contact email defaults to the account email.
- A second call returns 409. Two simultaneous calls now also get 409; before, the database's unique error turned into a 400.
- The profile is created and `isSeller` is set in one transaction.
- `isSeller`, `userId` and `id` in the request body are ignored.

### ✅ Phase 3: Buyer addresses
- **Migration `20261130161806_buyer_address_management`:** adds `Address.archivedAt` and `Address.createdAt` (only `ADD COLUMN` statements). It was applied to `shopwithme` and `shopwithme_test`.
- **New `/api/addresses` routes:**
  - `GET` lists active addresses only.
  - `POST` creates an address, enforces the 20-address limit, and makes the address the default if the buyer has no default.
  - `PUT /:id` updates an address.
  - `PATCH /:id/default` sets the default inside a transaction.
  - `DELETE /:id` archives the address and promotes the newest remaining one to default.
- **Scoping:** another buyer's address returns 404, never 403.
- **Checkout:** an archived `addressId` returns the same 404 message as a missing one. The order snapshot is unchanged.

### ✅ Phase 4: Shared API client
- Added `listAddresses`, `createAddress`, `updateAddress`, `setDefaultAddress` and `archiveAddress`.
- `becomeSeller(data)` already sends whatever object it is given, so it needed no change.

### ✅ Phase 5: Web buyer addresses
- **Profile page:** an Addresses section with a Default badge; Add, Edit, Set default and Remove (with a confirmation); and an inline form that shows server errors next to the field they belong to.
- **Cart page:** preselects the default address (or the first one) and keeps "Enter a new address".

### ✅ Phase 6: Web store setup form
- Three sections: Store details, Contact (email pre-filled) and Store address.
- The browser checks required fields, lengths and email format. Server errors appear under the matching input.
- The "Open Seller Center" success state is kept.

### ⚠️ Phase 7: Mobile (built, not device-tested)
- **Profile screen:** address list and form, plus the full store setup form. The screen scrolls and moves out of the keyboard's way.
- **Cart:** preselects the default and drops a selection that was archived on another screen.
- Both platform builds compile. The device check in the definition of done ("on iOS and Android") is **not verified**.

### ✅ Phase 8: Tests
Every scenario in the plan has a test. Backend: 37 pass, 0 fail.

### ✅ Phase 9: Docs
- **`README.md`:** store setup fields, the address book feature, address and phone notes, and the migration note.
- **`backend/API_TEST.md`:** doesn't exist, so it was skipped. Curl examples are below instead.

## New address endpoints (curl)
```bash
TOKEN=...   # from POST /api/auth/login
curl -H "Authorization: Bearer $TOKEN" http://localhost:4000/api/addresses
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"label":"Home","line1":"1 Main St","city":"Phnom Penh","country":"Cambodia","zip":"12000"}' \
  http://localhost:4000/api/addresses
curl -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"label":"Work","line1":"2 Office Rd","city":"Phnom Penh","country":"Cambodia","zip":"12000"}' \
  http://localhost:4000/api/addresses/<id>
curl -X PATCH -H "Authorization: Bearer $TOKEN" http://localhost:4000/api/addresses/<id>/default
curl -X DELETE -H "Authorization: Bearer $TOKEN" http://localhost:4000/api/addresses/<id>   # archives, 204
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"storeName":"Corner Shop","contactPhone":"+855 12 345 678","addressLine1":"1 Market St","city":"Phnom Penh","country":"Cambodia"}' \
  http://localhost:4000/api/sellers/become
```

## Deviations and plan/code conflicts (the code won)

1. **`GET /api/addresses` didn't exist.** The plan says to "keep the existing path", but the existing list was `GET /api/orders/addresses`. Both paths now use the same handler (`orderController.myAddresses`) and return the same `{ addresses }` shape, and both hide archived addresses. The list handler stays in `orderController` rather than `addressController` so that it exists in only one place.
2. **Editing an address can create a new one.** Orders point at the `Address` row and keep no copy of it, so editing in place would change past orders, which breaks "past orders keep their address". When an order uses the address, `PUT` archives the old row and creates a new one with the edits. The new row keeps the default flag and gets a new `id`. Otherwise the address is updated in place.
3. **`Address.createdAt` was added to the migration.** "Promote the most recently created address" needs a creation time, and the table had none. Existing rows all got the migration time, so ties are broken by `id`.
4. **One existing test was edited.** In `backend/test/current-findings.test.js`, "saved address listing is scoped to the authenticated buyer", the line `assert.deepEqual(query.where, { userId: 'buyer-1' })` became `{ userId: 'buyer-1', archivedAt: null }`. The test still checks the same thing, that the list is scoped to the buyer, and now also expects archived addresses to be filtered out.
5. **Existing buyers had no default address.** Checkout never set one. A new address becomes the default whenever the buyer has none, which covers both "first address" and these older buyers. The checkout screens preselect the default, or the first address if there is none.
6. **The old become-seller payload is rejected.** The client still sends `{ storeName }`-only calls without errors, but the server now requires the store address (Phase 2) and returns 400 naming `addressLine1`. Web become-seller was broken between the Phase 2 and Phase 6 commits, and mobile between Phase 2 and Phase 7.
7. **`updateStore` is stricter.** It now rejects a bad contact email or phone. The Store Profile page sends the whole profile when saving, so a seller who already has a non-conforming phone or email must fix it before any other save will succeed. Error messages use readable field names ("Contact phone must be…") instead of raw keys, and maximum lengths are checked after trimming.
8. **Phone format is checked only on the server.** This keeps phone validation in one function, as the Decisions section requires. The web and mobile forms check required fields, lengths and email format, and show the server's phone error under the phone field.
9. **Mobile has no separate become-seller screen.** The form lives on the Profile screen, as before, which now scrolls and moves out of the keyboard's way.
10. **Checkout can still exceed the address limit.** Inline addresses typed at checkout are saved without the 20-address limit, because checkout was left unchanged.
11. **The address limit and "one default" checks are not atomic.** Two simultaneous requests from the same buyer could exceed 20 addresses or create two defaults. This is marked with a `shortcut:` comment and is acceptable while only a person clicking creates addresses.
12. **Things deliberately left alone:**
    - **SQLite migration track (`backend/prisma/sqlite`):** outside the file map.
    - **`backend/API_TEST.md`:** doesn't exist.
    - **The scenario runner `backend/scenarios/run-scenarios.js`:** outside the file map. Its `seller()` helper sends only `storeName` and now gets a 400, so it needs the store address fields added before the next run.
    - **No CSS changes:** `apps/web/styles` is outside the file map. Existing classes were reused, plus one inline style that removes list bullets.

## Files changed on this branch (`git diff --stat master..HEAD`)

**v1.3 work (Phases 1–9), 19 files:**
- **Backend:**
  - `backend/src/utils/addressValidation.js` (new)
  - `backend/src/utils/storeValidation.js` (new)
  - `backend/src/controllers/addressController.js` (new)
  - `backend/src/routes/addressRoutes.js` (new)
  - `backend/src/controllers/sellerController.js`
  - `backend/src/controllers/orderController.js`
  - `backend/src/app.js`
  - `backend/prisma/schema.prisma`
  - `backend/prisma/migrations/20261130161806_buyer_address_management/migration.sql` (new)
- **Backend tests:**
  - `backend/test/validation.test.js` (new)
  - `backend/test/addresses-and-store.test.js` (new)
  - `backend/test/current-findings.test.js` (one assertion edited)
- **Shared client:** `packages/shared/src/apiClient.js`
- **Web:**
  - `apps/web/pages/profile.js`
  - `apps/web/pages/cart.js`
- **Mobile:**
  - `apps/mobile/src/screens/ProfileScreen.js`
  - `apps/mobile/src/screens/CartScreen.js`
- **Docs:**
  - `README.md`
  - `PHASE3_COMPLETION_SUMMARY.md` (new)

**Phase 0 baseline commit, 5 files.** This was earlier, uncommitted work. The plan allowed committing it in Phase 0, so it is on this branch too:
- `backend/src/controllers/productController.js`: handles the PostgreSQL 19 restrict error on product delete. Outside the file map.
- `backend/scenarios/run-scenarios.js` (new): the API scenario runner. Outside the file map.
- `TEST_SCENARIO_RESULTS.md` (new)
- `PHASE2_COMPLETION_SUMMARY.md`
- `planSWMv1.3.md` (new)

## Test data created
- **Dev database (`shopwithme`):**
  - From each Phase 5 run: a seller `ui-p5-seller-*@scenario.test` with a store "UI P5 Store …" and a product "UI P5 Item …", plus a buyer `ui-p5-buyer-*@scenario.test` with addresses and an order.
  - From each Phase 6 run: a buyer `ui-p6-buyer-*@scenario.test` who opened a store "UI P6 Shop …".
- **Test database (`shopwithme_test`):** `p2-*`, `p3-*` and `p4-*@scenario.test` accounts.
