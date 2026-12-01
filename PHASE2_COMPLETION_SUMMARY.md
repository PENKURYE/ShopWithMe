# Phase 2 Completion Summary: Web App Wiring

Tested 2026-11-30 against the real backend (`localhost:4000`) and PostgreSQL (`127.0.0.1:5433`), with the web app running on `localhost:3000` (Next.js 16.3.5 dev, Turbopack).

## How it was tested
- **Automated suites**: backend `npm test` (18/18 pass), mobile `npm test` (2/2 pass).
- **Page render check**: every web route was requested from the dev server. All 25 pages return 200 with no compile errors, and an unknown route returns 404.
- **End-to-end flow**: a script replayed the exact API calls the web pages make, in order, through the shared client (`@shopwithme/shared`). 43 steps, all passing.
- **Real browser**: headless Microsoft Edge, driven over the DevTools protocol. Each page ran its client JavaScript against the live API. The run captured network calls, console errors and exceptions, and the visible page text, both logged out and logged in as a buyer and as a seller.

## Plan checklist

### ✅ Web app boots against the real backend
- `npm run web:dev` is ready in about 1.4 s and reads `NEXT_PUBLIC_API_URL=http://localhost:4000/api` from `apps/web/.env.local`.
- Calls from `:3000` to `:4000` pass CORS (preflights return 204; real requests return 200).

### ✅ Full loop: register → become seller → list product → second account buys → seller sees the sale
| Step | Result |
|---|---|
| Register seller, become seller (`storeName`), load store and dashboard | ok |
| Create a PUBLISHED product, list it, open the edit page, update it | ok |
| Product appears in the public marketplace and on the public detail page (logged out) | ok, also checked in the browser |
| Register and log in a second (buyer) account, `/auth/me` | ok |
| Add to cart (qty 2), change qty to 1 | ok |
| Checkout with an inline address → `order.id` returned → cart emptied | ok |
| Buyer `/orders` shows the order, status, and shipping address | ok, also checked in the browser |
| Seller `/seller/sales` and `/seller/orders` show the sale; seller marks it SHIPPED | ok, also checked in the browser |
| Buyer opens a support ticket about the order, sends a message, seller can read it | ok |

### ✅ Address step at checkout
- `cart.js` supports both an inline address form (`{ shippingAddress }`) and choosing a saved address (`{ addressId }`).
- An empty address is rejected with 400. A saved address appears in `GET /orders/addresses` after the first checkout.

### ✅ Route protection
- Logged out: `/profile`, `/cart`, `/orders`, `/seller/dashboard`, and `/seller/add-product` redirect to `/auth/login`.
- Logged out: `/refunds`, `/support`, `/warranties`, and `/notifications` stay on the page and show a "Sign in to …" prompt with a Log in button (intended behavior).
- A buyer who opens `/seller/dashboard` is redirected to `/profile` (the "Become a Seller" form). The API also returns 403 for a buyer on seller endpoints.

### ✅ Guards behave correctly
- Anonymous add-to-cart → 401.
- Adding more than the available stock → 409 "Not enough stock available".
- A buyer changing order status → 403.
- Deleting a product that has orders → 409 "This product has order history and cannot be deleted. Unpublish it instead."
- An unpublished product disappears from the public catalog (404).
- A duplicate SKU → 409 "That SKU is already used by one of your products".

### ✅ No console errors (after the fix below)
Every buyer and seller page was loaded in the browser with real data. After the fix, no JavaScript exceptions and no app console errors remain.

## Bugs found and fixed
1. **Console error on `/seller/orders` and `/seller/sales`.** `components/SellerOrdersTable.js` had literal spaces between `<tr>` and `<td>` in the loading skeleton row, which React reports as invalid DOM nesting. The whitespace is removed and the error no longer appears.
2. **API leaked internal error details.** The central error handler in `backend/src/app.js` sent `err.message` to the client for every error. When the database was down, users received the full Prisma error, including server file paths and query text. Now 5xx errors and unhandled Prisma errors return `"Internal server error"`, and the full error is still logged on the server. Messages for 4xx validation errors are unchanged. Verified by stopping the database and calling `/api/products`.

## Observations
- **Database moved to PostgreSQL 19.** Testing began on a standalone PostgreSQL 17 cluster (`D:\Program File\PostgreSQL\ShopWithMeData`, port 5433). That cluster had to be started by hand after every reboot. The data was then moved, with matching row counts on all 24 tables, to database `shopwithme` on the PostgreSQL 19 Windows service (`localhost:5434`, user `postgres`), which starts with Windows. The old cluster is stopped but its data is still on disk. The end-to-end flow and backend tests were rerun on 5434 and pass.
- **PostgreSQL 19 compatibility fix.** PG 19 reports a blocked delete (`ON DELETE RESTRICT`) as SQLSTATE `23001` instead of `23503`. Prisma 5.22 doesn't map that code to `P2003`, so deleting a product that has orders returned a 500 instead of the friendly 409. `deleteProduct` in `backend/src/controllers/productController.js` now checks for both. No other code depends on this error.
- **Dev-only warning.** `[HMR] Invalid message: {"type":"isrManifest"...}` appears in the browser console on page loads. It comes from Next.js dev tooling, not app code, and it is a warning, not an error. It is probably due to the repo pinning React 18.3.1 under Next 16. It does not affect production builds.
- **Test data remains in the dev database.** Users with `@e2e.test` emails, two "E2E Store …" stores, their products, orders, and one support ticket were left in place. The product "E2E Widget 1796050919749 v2" is still **PUBLISHED** and visible on the marketplace. "E2E Lamp 1796022916266" was not created by this test run but also appears there.

## Not tested
- **Clicking through forms in the browser.** Pages were loaded and verified with real data in Edge, but the form submissions themselves (register, add product, checkout) were sent through the same API client the forms use, not by clicking the forms.
- **Product image upload** on add/edit product (`POST /sellers/images`).
- **Write actions for after-sales features**: submitting a refund, approving or processing one, warranty claims, marking notifications read, support attachments, and adding or removing support staff. Only the list views were checked.
- **Stale lists after edits**, for example whether `/seller/products` refreshes after saving a product. Saving redirects to `/seller/products?saved=…`, which reloads the list, but this was not watched in the browser.
- **Layout on mobile screen sizes.**

## Ready for Phase 3 (mobile)
- The mobile app bundles cleanly for Android and iOS (`expo export`).
- `apps/mobile` has no `.env`, and the API URL has no localhost fallback by design, so the app will not start until you create one:
  ```bash
  cp apps/mobile/.env.example apps/mobile/.env
  # Android emulator: EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api
  # Physical device:  EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:4000/api
  ```
- Mobile uses the same shared API client, so the backend side of the loop above already covers its calls. The on-device walk in Phase 3 still needs to be done.
