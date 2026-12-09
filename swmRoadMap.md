# ShopWithMe Roadmap

**Status date:** 2026-12-10, after v1.9  
**Purpose:** Compare what is already in the codebase with the recommended work to prepare ShopWithMe for a real multi-seller launch. This is a product and delivery roadmap, not a claim that every existing flow has passed production acceptance testing.

## Executive summary

ShopWithMe has a substantial marketplace foundation: buyers can browse, search, pay for and follow orders, users can become sellers, and the web and mobile apps share many core rules. v1.6 added KHQR and card payments, refunds and seller payouts. v1.6.1 let sellers handle support, refunds and warranty claims from the mobile app.

Real payments are not switched on yet. The code for ABA PayWay is written, but only the pretend payment company has been tested. The largest launch gaps are now **testing PayWay in its sandbox** and **hosting the app** with lasting file storage and backups.

## What we have today

| Area | Current capability | Status / caveat |
|---|---|---|
| Marketplace | Browse, search, filter and sort the whole catalog; product details; Grid, Featured, and List views | Implemented on web and mobile |
| Localization and appearance | English and Khmer preferences; Device, Light, and Dark theme options | Implemented on web and mobile; confirm visual acceptance on target devices |
| Accounts and seller onboarding | Register/login with limits on tries; password reset by email code; password change and profile editing; one account can buy and sell; protected Seller Center | Implemented. The email address is not confirmed at sign-up and can't be changed |
| Seller catalog | Product management, categories, inventory, product images, store profile, sales/orders | Implemented; uploads use local storage today |
| Cart and checkout | Cart, address book, inventory checks, KHQR or card payment, and order history. Unpaid orders are cancelled after 30 minutes | Implemented with the pretend payment company. ABA PayWay has not been tried, and the mobile payment flow still needs a check on a phone |
| Order delivery | Delivery address for sellers, checked status changes, courier and tracking number, cancellation, and in-app alerts | Implemented on web and mobile |
| Customer care | Warranty claims, refund requests/review, seller conversations, support tickets, attachments, and in-app notifications | Implemented on web and mobile, for buyers and sellers. The seller screens on mobile were checked on a phone (v1.6.1). Mobile shows attachment names but can't open them |
| Refund execution | Cancelling a paid item, or approving a request for money, sends the money back. Refused refunds go to the shop owner | Implemented with the pretend payment company |
| Seller payouts | Sellers add a KHQR or bank account and see their earnings. The shop owner sends the money by hand and records it | Implemented on web. Automatic payouts are not planned for the first release |
| Reviews | Buyers who received a product rate it 1 to 5 stars and may write a review; product pages show the average and the reviews; the shop owner can hide a review | Implemented on web and mobile (v1.8). Not shown on marketplace cards yet; no Report button |

Each version's plan is in `docs/plan`.

## Recommended next work

Priorities assume the goal is to launch a marketplace that accepts real customer orders. Revisit them if the product is intended to remain a demo or internal pilot.

### Phase 0 — Confirm launch rules

**Why first:** Payment, payout, refund, and shipping design depends on operating countries and business policy.

- [ ] Choose the first launch country/countries. Decided so far: sales are international, with KHQR for Cambodia, and prices are in US dollars.
- [x] Choose a payment provider: ABA PayWay, for cards and KHQR.
- [x] Decide how sellers are paid: by hand, 7 days after delivery.
- [ ] Write the return, refund and dispute policies for buyers and sellers. The app already has cancellation rules.
- [x] Choose the first shipping workflow: the seller enters the courier and tracking number.
- [ ] Decide the shop's commission. It is 0% now, so the owner pays ABA's fee on every sale.
- [ ] Ask a local adviser about holding money for sellers, and about tax.

**Review gate:** Agree on the open decisions above before real payments are switched on.

### Phase 1 — Close order-state and authentication gaps

**Priority:** Launch hardening  
**Size:** Small to medium

- [x] Define permitted order-item transitions, including cancellation and reopening rules.
- [x] Reject invalid transitions on the server and add regression tests.
- [x] Add rate limiting to registration/login endpoints, with documented configuration and test coverage.
- [ ] Decide whether sellers may buy their own products. The app allows it now.
- [x] Run the related backend scenarios and record updated results.

**Acceptance:** Sellers cannot rewrite fulfilment history through arbitrary status changes, and repeated failed login attempts are throttled without blocking normal login.

### Phase 2 — Implement payments, refunds, and seller settlement

**Priority:** Critical for real commerce  
**Size:** Large; depends on Phase 0 decisions

- [x] Persist provider payment identifiers and payment state on the order.
- [x] Create provider checkout/payment sessions; do not treat a client redirect as proof of payment.
- [x] Verify provider webhook signatures and process payment events idempotently.
- [x] Define inventory behavior for payment failure, expiry, and retry so stock is not incorrectly consumed or released.
- [x] Connect approved refund requests to provider refund execution; only mark a refund complete after provider confirmation.
- [x] Implement the agreed seller payout process and reconciliation records.
- [ ] Test PayWay in its sandbox: payments, wrong amounts, refunds and lost answers. Needs the owner's sandbox keys. See Task 9, Steps 3 and 4 in `docs/plan/planSWMv1.6.md`.
- [ ] Before real payments, check how soon PayWay shows a refund. If it takes more than 2 minutes, a buyer could be refunded twice.
- [ ] Check the mobile payment flow in Expo Go.

**Acceptance:** A buyer is charged only through the provider; paid state is based on verified provider confirmation; retries cannot create duplicate charges/refunds; seller balances reconcile with orders, fees, and refunds.

### Phase 3 — Complete fulfilment visibility

**Priority:** Core buyer/seller operations  
**Size:** Medium

- [x] Add shipment carrier and tracking reference to the seller fulfilment workflow.
- [x] Show buyers a history of status changes and a tracking link. Built in v1.7 (`docs/plan/planSWMv1.7.md`); the phone check in Expo Go is still open.
- [x] Add buyer cancellation only at policy-approved points in the order lifecycle.
- [x] Notify the buyer in the app about shipping, delivery, cancellation by the seller, and refunds. Payment is confirmed on the payment page.
- [x] Test mixed-seller orders so each seller can update only their own items.

**Acceptance:** Buyers can tell whether an order is paid, being fulfilled, shipped, delivered, or cancelled, and sellers cannot alter another seller's items.

### Phase 4 — Production readiness

**Priority:** Required before public launch  
**Size:** Medium

- [ ] Host the backend and website with HTTPS, and then let PayWay send its messages there. v1.9 made this a matter of settings: the server refuses unsafe ones, trusts the host's proxy with `TRUST_PROXY`, and keeps limits on tries in the database. See `docs/HOSTING.md`.
- [x] Replace local product and private upload directories with durable, access-controlled object storage. The private one also holds sellers' KHQR pictures. v1.9: folders on a lasting disk or one private S3-compatible bucket, chosen by settings. Checked with a stand-in only until a bucket exists.
- [x] Define backup/restore and retention policies for order, payment, refund, and support data. v1.9: `docs/HOSTING.md`, daily backups kept 30 days, with one restore tried for real.
- [ ] Add monitoring and alerts for failed payments, refunds and storage. Failed refunds appear only on the Owner payments page now. v1.9 added `/health`, which also checks the database, for an uptime service.
- [ ] Decide whether order emails are required at launch. The only emails now are about passwords and payout details. Push notifications can follow.
- [ ] Complete web form and mobile device acceptance checks for checkout and after-sales workflows.
- [ ] Re-run backend, mobile, and web validation and update the test-result documentation.

**Acceptance:** Deploys do not risk losing uploaded files; failures in payment/refund processing are visible and recoverable; critical buyer and seller flows pass on supported clients.

### Phase 5 — Add verified-purchase reviews

**Priority:** Trust and marketplace growth  
**Size:** Medium

- [x] Allow reviews only for eligible completed purchases: a delivered item, and never the product's own seller.
- [x] Enforce one review per buyer per product (decided in v1.8, instead of one per order item) and validate rating/content.
- [x] Add review listing and submission UI to product details on web and mobile. The phone check in Expo Go is still open.
- [ ] Add moderation/reporting policy and tests for ownership and eligibility. The shop owner can hide reviews; a Report button and a written policy are still to do.

**Acceptance:** Product ratings and reviews are tied to genuine eligible purchases and cannot be submitted or edited by unrelated users.

## Suggested delivery order

Phase 1 to 3 are built, except for the open boxes above.

1. Check the mobile payment flow on a phone.
2. Check v1.7 (order history and tracking links) and v1.8 (reviews) on a phone.
3. Test PayWay in its sandbox.
4. Make the open Phase 0 decisions.
5. Choose a host and follow `docs/HOSTING.md` (v1.9 prepared the code), then switch on real payments.
6. Later: ratings on marketplace cards, with the UI consistency work, and a Report button for reviews.

## Existing project references

- [README.md](./README.md) — setup, current feature summary, and known gaps.
- [TEST_SCENARIO_RESULTS.md](./TEST_SCENARIO_RESULTS.md) — recorded scenario results, including the order-transition and login-throttling findings.
- [PHASE6_COMPLETION_SUMMARY.md](./PHASE6_COMPLETION_SUMMARY.md) — payments, seller care on mobile, order history and reviews (v1.6 to v1.8).
- [HOSTING.md](./docs/HOSTING.md) — settings, first start, backups and restore for the live server.
- [PHASE3_COMPLETION_SUMMARY.md](./PHASE3_COMPLETION_SUMMARY.md) — buyer addresses and seller setup; includes historical mobile verification limitations.
- [planSWMv1.3.6.md](./docs/plan/planSWMv1.3.6.md) — marketplace views, theme, and language implementation plan.
- [planSWMv1.6.md](./docs/plan/planSWMv1.6.md) — payments, refunds and payouts, with the open PayWay questions.
- [planSWMv1.6.1.md](./docs/plan/planSWMv1.6.1.md) — seller support, refunds and warranty claims on mobile.
- [orderController.js](./backend/src/controllers/orderController.js) — checkout and order status behavior.
- [authRoutes.js](./backend/src/routes/authRoutes.js) — current authentication route setup.
- [schema.prisma](./backend/prisma/schema.prisma) — current order, refund, review, and notification data model.
