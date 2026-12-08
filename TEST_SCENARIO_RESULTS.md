# ShopWithMe: Test Scenario Results

First run on 2026-11-30 against `ShopWithMe_test_scenarios.md`. API scenarios were rerun for v1.4 (2026-12-08), v1.4.1 (2026-12-09), v1.4.5 (2026-12-09) and v1.6 (2026-12-09), newest first below. Everything after those four sections is the original run.

## v1.6 rerun (2026-12-09, API scenarios only)

| Result | Count |
|---|---|
| PASS | 127 |
| FAIL | 2 (SUP-02, SEC-04: unchanged, see v1.4 below) |
| DECISION | 4 (unchanged) |
| N/A | 2 (IMG-06, SEC-02) |

These ran with the pretend payment company, and again after the fixes from the final review, with the same counts. Nothing was tried against ABA PayWay. Each race ran 10 times, and 10 of 10 were right. That doesn't prove that a race can't go wrong.

**New scenarios**
- **PAY-01:** the seller sees an order only after it is paid.
- **PAY-02, PAY-03:** a payment at the same moment as the time limit, or as Cancel order. Either the order is paid and the stock taken, or it is cancelled with the stock returned and no money kept. Both results occurred over several runs.
- **PAY-04:** two buyers and one last item: one gets a payment page, the other 409.
- **PAY-05:** 20 confirmations at once, from two processes: one seller alert.
- **PAY-06:** both tries for one order are paid: the first is refunded.
- **PAY-07:** when the company can't be reached as time runs out, the stock stays reserved. The next round solves it.
- **PAY-08:** five checkouts at once make one order. The fourth unpaid order gets 409.
- **REF-14:** a paid item cancelled twice at once: one refund.
- **REF-15a, REF-15b:** the answer to a refund is lost, before or after the money was sent: it is sent once.
- **REF-16:** two refunds for one payment at once: both arrive.
- **OUT-01:** one payout recorded 5 times at once: saved once.
- **OUT-02:** a refund request at the same moment as a payout: the next payout is right.
- **OUT-03:** nobody else can open the owner's routes or a seller's KHQR picture.
- **ORD-17, ORD-18:** orders from before v1.6 keep the old rules. A seller can't act on an unpaid new order.

The plan calls the three new refund scenarios REF-12 to REF-14. Those numbers were partly taken, so they are REF-14 to REF-16.

**Changed:** REF-09 and REF-11 could not send money before. They now check that approval and processing send it once.

**Security check by hand:** another buyer gets 404 for an order's payment. The payment page allows only its own script and form. Payment codes don't appear in the server log, or in lists of orders, sales, earnings or refunds. The server refuses to start with `PAYMENTS="test"` in production, and the test routes return 404 there.

## v1.4.5 rerun (2026-12-09, API scenarios only)

| Result | Count |
|---|---|
| PASS | 109 |
| FAIL | 2 (SUP-02, SEC-04: unchanged, see v1.4 below) |
| DECISION | 4 (unchanged) |
| N/A | 3 (unchanged) |

**New scenarios**
- **PROD-13:** capitals, word order, Khmer text, brand, store and category are all found, and `%` finds only a product with `%` in it.
- **PROD-14:** a name match comes before a newer description match.
- **PROD-15:** prices 9, 25 and 100 sort as numbers, and 25 is in one range only.
- **PROD-16:** the pages of a 45-product search show each product once, with the 22 name matches first.
- **PROD-17:** 24 category counts equal the list's total for the same search and price.
- **PROD-18:** 28 odd addresses all return 200.

**Speed with 10,000 products on sale** (20 requests each, on the development computer, including the API)

| Request | Median | Slowest |
|---|---|---|
| First page, no search | 19 ms | 70 ms |
| Common word | 36 ms | 39 ms |
| Two words | 73 ms | 77 ms |
| Rare word | 73 ms | 119 ms |
| No match | 64 ms | 72 ms |
| Khmer word | 108 ms | 117 ms |
| Price sort | 13 ms | 14 ms |
| Common word, price sort | 46 ms | 49 ms |
| Last page | 71 ms | 88 ms |
| Common word, last page | 32 ms | 40 ms |
| Counts | 6 ms | 11 ms |
| Counts, common word | 24 ms | 32 ms |
| Worst case: 8 one-letter words | 599 ms | 1,329 ms |

Every planned search is under the 300 ms limit, so no text index was added. The worst case is above it, but a `pg_trgm` index wouldn't help there, because it needs at least three letters. The added products were removed afterwards.

## v1.4.1 rerun (2026-12-09, API scenarios only)

| Result | Count |
|---|---|
| PASS | 103 |
| FAIL | 2 (SUP-02, SEC-04: unchanged, see v1.4 below) |
| DECISION | 4 (unchanged) |
| N/A | 3 (unchanged) |

**Now passing**
- **SEC-05:** ten wrong passwords return 401 and the eleventh returns 429.

**New scenarios**
- **AUTH-08:** a reset with the right code ends the old login, and the new password works.
- **AUTH-09:** 20 wrong codes sent at once count as 5 tries, and the right code then fails.
- **AUTH-10:** the right code sent twice at once works once.
- **AUTH-11:** changing the password ends the other login and keeps this one.
- **AUTH-12:** a profile edit can't change the email or seller status.
- **AUTH-13:** a reset and a password change at the same moment: one wins and the other gets 400 or 409. This first exposed a database deadlock that returned 500; it is fixed in `authController.js`.

The server log had no `passwordHash`, and no code outside the printed emails.

## v1.4 rerun (2026-12-08, API scenarios only)

| Result | Count |
|---|---|
| PASS | 96 |
| FAIL | 3 |
| DECISION | 4 (unchanged: PROD-01, CART-08, CHK-07, CHK-12) |
| N/A | 3 (IMG-06, REF-11, SEC-02) |

**Now passing**
- **ORD-10:** a Delivered item can't go back to Pending (409).
- **ORD-11, ORD-12:** a buyer can cancel a Pending item and its stock returns. A Shipped item can't be cancelled by the buyer (409).
- **CHK-11:** addresses can be created directly, with a phone number.

**Changed rule**
- **ORD-05:** an order-level update on a mixed-seller order now changes only the caller's own items. It used to return 403.

**New race scenarios, 10 rounds each**
- **ORD-13:** the buyer cancels while the seller ships. One wins, the other gets 409, and stock matches. The buyer won 9 rounds and the seller 1.
- **ORD-14:** the same cancel sent twice returns stock once.
- **ORD-15:** a cancel and a refund request together never both succeed. This first exposed a database deadlock that returned 500; it is fixed in `orderStatus.js`.

**New rule**
- **ORD-16:** Ship skips an item with an undecided refund request. After the seller rejects the request, the item can be shipped.

**Still failing, not caused by v1.4**
- **SUP-02:** returns 400 instead of 404. Access is still blocked.
- **SEC-04:** flags `dangerouslySetInnerHTML` in `apps/web/pages/_document.js`. That is the fixed theme script from v1.3.6 and contains no user input.
- **SEC-05:** login has no attempt limit (planned for v1.5).

The script's seller setup was also updated, because store addresses have been required since v1.3.

## How it was run
- **API scenarios (sections 1 to 10 and 13):** `backend/scenarios/run-scenarios.js` calls the real API on a second backend (port 4100). That backend is connected to a separate `shopwithme_test` database on PostgreSQL 19, so no test data reaches the dev database. The runner refuses to start unless it is connected to `shopwithme_test`. A few scenarios write directly to the test database to set up conditions: an expired warranty, backdated products, and stock checks.
- **Unit suite:** `npm test` in `backend/` passes 18/18. It covers the rows marked "Covered". Most of those rows were also re-checked through the real API above.
- **Web (section 11):** checked in headless Microsoft Edge during the Phase 2 testing, logged out, as a buyer, and as a seller.
- **Mobile (section 12):** checked with the unit tests and the navigation files. No device or emulator was available.

To rerun: start (or restart) a backend on the test database, then run the scenarios.
```bash
# from backend/  (DATABASE_URL = the .env URL with the database name changed to shopwithme_test)
DATABASE_URL="postgresql://postgres:<pw>@localhost:5434/shopwithme_test?schema=public" PORT=4100 SIGNUP_LIMIT=1000 SMTP_URL=print node src/server.js
node scenarios/run-scenarios.js                 # all sections
node scenarios/run-scenarios.js --only=CART,CHK # selected sections
```

## Summary

| Result | Count | Meaning |
|---|---|---|
| PASS | 89 + 8 web/mobile/gap | Behaves as the scenario expects |
| FAIL | 3 | Behaves differently from the scenario (see below) |
| DECISION | 4 | No defined policy yet; current behavior recorded |
| N/A | 6 | Route or feature does not exist yet |
| Not tested | 6 | Needs a device, throttling, or a second web instance |

## Failures

| ID | What happens | Severity | Suggested fix |
|---|---|---|---|
| **ORD-10** | A seller can move an item from DELIVERED back to PENDING (200). `updateSaleStatus` in `orderController.js` only checks that the status is a known value, so any status can change to any other. | Medium: sellers can rewrite fulfilment history, and the order's overall status follows. | Add an allowed-transitions map like the one the refund code uses. Decide whether reopening a CANCELLED item, which is supported today and restocks, should still be allowed. |
| **SEC-05** | 50 wrong-password logins in a row all return 401. There is no throttling. | Expected, since this is planned for Phase 5. | Add a rate limiter on `/api/auth/*`. |
| **SUP-02** | A ticket on another buyer's order is rejected with **400** ("Order is not available for this seller and buyer") instead of 404. | Low: access is still blocked. Only the status code differs. | Optional: return 404 to match the other "not yours" responses. |

## Decisions needed

| ID | Current behavior |
|---|---|
| **PROD-01** | Products created through the API default to **PUBLISHED**. The scenario expects DRAFT. The web form defaults to DRAFT, so this only affects API clients. |
| **CART-08** | A seller **can** add their own product to the cart and buy it. |
| **CHK-07** | The order charges the price **at checkout**. If the seller changes the price after the buyer adds the item to the cart, the buyer pays the new price without any warning. |
| **CHK-12** | Missing address fields are rejected, but the country is not validated (`"!!"` is accepted). |

Also noted, not a failure: **PROD-08** accepts a price of 1,000,000,000,000,000 (201). There is no upper limit on price.

## Results by section

### 1. Authentication: 7/7 pass
AUTH-01 to AUTH-07 pass. Emails are normalized. A duplicate email returns 409. A wrong password returns 401 with no token. A missing, edited, or wrongly signed token returns 401. `/auth/me` returns the user without any password field.

### 2. Seller onboarding: 6/6 pass
SELL-01 to SELL-06 pass. Becoming a seller returns a fresh token with `isSeller: true` and creates the profile. A second attempt returns 409 without a duplicate profile. A stale seller token is rejected with 403. A seller can still buy from another seller. Buyer/seller mode is client-side only, and the server checks the database on every seller request.

### 3. Products and catalog: 11 pass, 1 decision
PROD-02 to PROD-12 pass: owner-only update and delete (403 for other sellers), drafts hidden, price and required-field validation, newest first, category counts include drafts, and pagination (10 items on page 2, total 25). PROD-01 is a **decision** (see above).

### 4. Product image uploads: 6 pass, 1 N/A
IMG-01 to IMG-05 and IMG-07 pass. A real PNG is accepted and served with `image/png`. Fake and PDF files are rejected. A file over 5 MB returns 413. 11 files return 400. **IMG-06 is N/A**: uploads go to `/sellers/images` and are not tied to a product. Ownership is enforced when the image URL is saved on a product (PROD-04).

### 5. Cart: 7 pass, 1 decision
CART-01 to CART-07 pass: add, update, remove, unpublished product rejected (404), quantity 0, -1 and 1.5 rejected (400), over-stock rejected (409), and carts are isolated (buyer B cannot delete buyer A's item). CART-08 is a **decision**.

### 6. Addresses and checkout: 9 pass, 2 decisions, 1 N/A
- **Pass:** CHK-01 to CHK-06 and CHK-08 to CHK-10.
- **CHK-09 (race):** 15 rounds of two buyers checking out the last unit at the same time. Each round had exactly one winner, stock reached 0 and never went below, and the loser got 409. Checkout reduces stock with a conditional update inside a transaction. Passing does not prove there is no race.
- **CHK-11 is N/A:** there is no `POST /api/addresses`. Addresses are only created at checkout and listed at `GET /api/orders/addresses`. This is a Phase 4 item.
- **CHK-07 and CHK-12** are **decisions**.

### 7. Orders and seller sales: 9 pass, 1 fail, 2 N/A
- **Pass:** ORD-01 to ORD-09, including the derived parent status: DELIVERED + SHIPPED gives SHIPPED, CANCELLED + DELIVERED gives DELIVERED, and all CANCELLED gives CANCELLED.
- **ORD-10 fails** (see above).
- **ORD-11 and ORD-12 are N/A:** there is no buyer cancel feature, and a buyer calling the seller route gets 403.

### 8. Refunds: 12 pass, 1 N/A
- **Pass:** REF-01 to REF-10, REF-12 and REF-13. The reservation is set on request (2 × 600 reserves 1200.00). Over-quantity and over-amount requests are rejected, and a second request that overlaps the first returns 409. Partial approval releases the rest (1200 to 800). Rejection and buyer cancellation release everything. AWAITING_RETURN keeps the reservation. Processing returns 503 with no transaction, a seller cannot set REFUNDED manually, and a buyer cannot approve.
- **REF-13 (race):** 10 rounds of two approvals at the same time. The reservation was released exactly once every round.
- **REF-11 is N/A:** it needs a payment provider.

### 9. Warranty: 5/5 pass
WAR-01 to WAR-05 pass. The entitlement keeps the policy from the time of purchase (12 months) after the seller changes it to 1 day. A claim inside the window returns 201. An expired warranty returns 409. Another buyer gets 404. An item with no policy gets no entitlement.

### 10. Customer support: 11 pass, 1 fail
- **Pass:** SUP-01 and SUP-03 to SUP-12.
- **Notifications:** opening a ticket and replying to a resolved one both notify the seller.
- **Internal notes:** hidden from the buyer, and a buyer adding a note gets 403.
- **Attachments:** the buyer and seller get 200 and a stranger gets 404. Without a token the API returns 401, and the file cannot be fetched by guessing its URL under `/uploads/` or `/private-uploads/`.
- **CLOSED tickets:** they can't be reopened or messaged (409).
- **SUP-02 fails** on the status code only (see above).

### 11. Web app: 3 pass, 3 not tested
| ID | Result |
|---|---|
| WEB-01 | **Pass.** The full loop works in the browser, with no app console errors after the `SellerOrdersTable` fix (see `PHASE2_COMPLETION_SUMMARY.md`). |
| WEB-02 | **Pass.** Logged out, `/cart`, `/orders`, `/profile` and `/seller/*` redirect to `/auth/login`. |
| WEB-05 | **Pass.** The buyer's menu shows "Become a Seller" and no Seller Center. |
| WEB-03 | Not tested (stale marketplace list after creating a product). |
| WEB-04 | Not tested (slow network and broken API states). |
| WEB-06 | Not tested in the browser. The server side is covered by SELL-06. |

### 12. Mobile app: 3 pass, 3 not tested
| ID | Result |
|---|---|
| MOB-01 | **Pass.** Covered by the mobile config unit test. Note that `apps/mobile/.env` does not exist yet, so copy `.env.example` first. |
| MOB-02 | **Pass.** Covered by the mobile checkout unit test. |
| MOB-06 | **Pass.** The mobile navigation has only Marketplace, Product detail, Cart, Orders, Profile, Dashboard, Sales, Login and Register. There are no warranty, refund or support screens. |
| MOB-03 to MOB-05 | Not tested. They need a device or emulator (Phase 3). |

### 13. Security: 6 pass, 1 fail, 1 N/A
- **SEC-01, pass:** there is no order-by-id route. Another buyer can't see the order in their list, open a ticket on it (400), or request a refund on its item (404).
- **SEC-03, pass:** `isSeller`/`role` on register, `sellerId` on product create, and `status`/`total` on checkout are all ignored.
- **SEC-04, pass:** script and SQL-like strings are stored verbatim and search is safe. Neither UI uses `dangerouslySetInnerHTML`, and React escapes text.
- **SEC-06, pass:** six bad-request probes, including malformed JSON, returned no stack traces, file paths, Prisma messages or secrets. This relies on the error-handler fix in `backend/src/app.js`.
- **SEC-07, pass:** an upload named `../../evil.png` is saved under a random name inside `uploads/`.
- **SEC-08, pass:** no `.env` file is tracked by git, and `.gitignore` covers `.env*`.
- **SEC-05 fails** as the scenario file expected. **SEC-02 is N/A** because it duplicates PROD-04 and PROD-05.

### 14. Known gaps: still gaps, as expected
- **GAP-01:** orders are created as PENDING with no payment step.
- **GAP-02:** there is no reviews API, and the product page says "Product reviews are not available yet".
- **GAP-03:** notifications are in-app only.
- **GAP-04:** there is no order tracking or payouts.

## Not covered by this run
- Clicking through the web forms, and WEB-03/04/06.
- On-device mobile testing (MOB-03 to MOB-05).
- Load and performance testing.
- Real payment and refund execution (no provider configured).
