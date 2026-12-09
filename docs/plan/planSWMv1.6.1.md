# ShopWithMe v1.6.1: Seller Support, Refunds and Warranty Claims on Mobile (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved by the owner on 2026-12-09 with the recommended decisions D1 to D3. Built on the branch `v1.6.1-seller-care` in Tasks 1 to 5, reviewed, and fixed after review. The owner checked it on a phone on 2026-12-09. Merged into `master`.

**Goal:** A seller can answer customers, decide refund requests, send refund money and decide warranty claims from the mobile app, as they already can on web.

**Why now:** The owner found that sellers can't reply to support on mobile. The Phase 4 summary listed this as left for later. Since v1.6, refunds send real money, and only the seller can start that, so a seller away from a computer now holds up buyers' money.

**Architecture:** No server changes. Mobile gets four seller screens that call the API functions web already uses. The status rules that web keeps inside its pages move to `packages/shared`, so both apps and a backend test use one copy.

**Tech Stack:** Expo 58 / React Native 0.88, React Navigation 7, `@shopwithme/shared` (CommonJS), `node --test`.

**Spec:** This file. The web pages `apps/web/pages/seller/{support,refunds,warranties}.js` are the reference for behaviour and wording.

## What changes for people

Sellers on mobile can:
- see their support inbox with unread counts, filtered by status
- reply to a customer, with photos, and change the ticket's status and priority
- read and add internal notes that the buyer never sees
- approve, reject or ask for a return on a refund request, and send the money for an approved one
- move a warranty claim forward, choose repair, replacement or refund, and add details
- tap a support, refund or warranty notification and land on the right screen

## Current problems

| Problem | Where |
|---|---|
| Seller tabs have no support, refund or warranty screen | `apps/mobile/src/navigation/SellerTabs.js` |
| Profile hides the support links in seller mode | `ProfileScreen.js:317-318` |
| Support, refund and warranty notifications do nothing in seller mode | `notificationTarget` in `apps/mobile/src/services/orderSupport.js:27` |
| The status rules are copied by hand into each web page | `ticketTransitions`, `reviewTransitions` and `claimStatuses` in `apps/web/pages/seller/*.js` |
| Web lets a seller pick any warranty status, and the server then refuses most of them with 409 | `claimStatuses` in `apps/web/pages/seller/warranties.js` vs `allowedClaimTransitions` in `backend/src/controllers/warrantyController.js:17` |

## Screens

All four screens sit in the seller's **Profile** tab, under a new **Customer care** card. The seller keeps 5 tabs.

### Customer care card (Profile, seller mode)
Three rows, like the buyer's Order support card: **Support inbox**, **Refund requests**, **Warranty claims**, each with a one-line hint.

### Support inbox
- One status chip row: All, Open, In Progress, Waiting For Buyer, Resolved, Closed, each with its count from the server's `counts`.
- Each ticket shows the buyer's name, the subject, priority and status, the last message, and an unread badge.
- Pull to refresh. Reloads when the screen gets focus.
- Tapping a ticket opens the seller conversation.

### Seller conversation
- Top: ticket number, subject, buyer name and status. Below it the buyer's email (tap to email) and phone, and one line each for the related order, product, refund and warranty claim, as on web.
- Messages as on the buyer's conversation screen. The seller's own messages sit on the right. Attachments show their name only (the existing mobile limit).
- Reply box with the photo picker, hidden when the ticket is Closed.
- **Status:** chips with the current status plus only the statuses it may move to.
- **Priority:** chips Low, Normal, High, Urgent.
- **Internal notes:** the list, plus a box and **Save note**.

### Refund requests
- Totals row: Total, Pending, Approved, Rejected, Refunded amount.
- One card per request: product, refund and order number, buyer, quantity, date, reason, requested amount, requested resolution, description, rejection reason if any.
- When the request can still be reviewed: action chips with only the allowed next statuses, the approved amount (prefilled), the return tracking number, and a rejection reason box when Rejected is chosen. **Save review** stays disabled until an action is chosen, and when Rejected is chosen, until a reason is entered.
- Approved and paid in the app: **Send $X.XX** asks for confirmation first, then sends.
- Approved but from before v1.6 (no `payBy`): the warning that the money must be returned outside the app.
- **Open conversation** opens the seller conversation for that request's ticket.

### Warranty claims
- One card per claim: product, claim and order number, buyer, problem, and the terms at purchase in a collapsible section.
- Status chips with the current status plus only the allowed next ones. Resolution chips: Repair, Replacement, Refund. Details box. **Update claim** stays disabled when Resolved is chosen without a resolution.
- **Open conversation**, as for refunds.

## Rules

Copied from the server. The server stays the judge, and these lists only stop mobile from offering a choice the server would refuse.

| Thing | Next statuses allowed | Source |
|---|---|---|
| Support ticket | OPEN → IN_PROGRESS, WAITING_FOR_BUYER, RESOLVED, CLOSED · IN_PROGRESS → OPEN, WAITING_FOR_BUYER, RESOLVED, CLOSED · WAITING_FOR_BUYER → OPEN, IN_PROGRESS, RESOLVED, CLOSED · RESOLVED → OPEN, CLOSED · CLOSED → none | `supportController.js:11` |
| Refund request | SUBMITTED → UNDER_REVIEW, APPROVED, REJECTED, AWAITING_RETURN · UNDER_REVIEW → APPROVED, REJECTED, AWAITING_RETURN · AWAITING_RETURN → RETURN_RECEIVED, REJECTED · RETURN_RECEIVED → APPROVED, REJECTED · anything else → none | `refundController.js:17` |
| Warranty claim | SUBMITTED → UNDER_REVIEW, APPROVED, REJECTED, AWAITING_PRODUCT_RETURN · UNDER_REVIEW → APPROVED, REJECTED, AWAITING_PRODUCT_RETURN · APPROVED → AWAITING_PRODUCT_RETURN, REPAIR_IN_PROGRESS, REPLACEMENT_PROCESSING, RESOLVED · AWAITING_PRODUCT_RETURN → REPAIR_IN_PROGRESS, REPLACEMENT_PROCESSING, REJECTED · REPAIR_IN_PROGRESS → RESOLVED · REPLACEMENT_PROCESSING → RESOLVED · anything else → none | `warrantyController.js:17` |

- Send money is offered only when a refund is `APPROVED` and its order has `payBy` (paid in the app).
- A rejection needs a reason of 1 to 2,000 characters. A claim moved to Resolved needs a resolution.
- Text limits match the server: reply and note 5,000, rejection reason 2,000, claim details 3,000, return tracking 120.

## Not included

- Warranty terms per product (web's Warranty policies section). These belong with editing products (step 4 of the review).
- Assigning tickets to staff, and adding or removing support staff.
- Support staff who aren't sellers. They still see the buyer tabs on mobile.
- Opening attachments. Mobile still shows only their names.
- Earnings, payout details and product editing (steps 3 and 4 of the review).

## Decisions for the owner

- **D1: Where the screens live.** Recommended: in Profile under **Customer care**, keeping 5 tabs, with notifications opening them directly. Alternative: a 6th **Inbox** tab, which is quicker to reach but crowds the tab bar.
- **D2: Shared rules.** Recommended: move the three status tables to `packages/shared` and use them on web too. This also fixes web offering warranty statuses the server refuses.
- **D3: Branch** `v1.6.1-seller-care`, merged into `master` as `Merge v1.6.1: sellers handle support, refunds and warranty claims on mobile`.

# Build Tasks

## Global Constraints

- No backend behaviour, database or new package changes. The only backend change is exporting three existing tables for a test.
- Every new piece of text goes through `t()`, with a key in both `packages/shared/src/i18n/en.js` and `km.js`. Reuse existing `sellerSupport.*`, `sellerRefunds.*`, `sellerWarranties.*`, `support.*` and `seller.nav.*` keys wherever they fit.
- Every screen uses `useThemedStyles(createStyles)` and the house components (`Screen`, `GlassCard`, `Button`, `Chips`, `TextField`, `StatusPill`, `Notice`, `PhotoPicker`), so dark mode and Khmer work.
- Error messages show the server's `error` text if there is one, else the matching web key (for example `sellerRefunds.updateError`).
- Confirmations use `Alert.alert` with Cancel first, as Profile's logout does.
- Start Expo from `D:\`, not `d:\`, or `@shopwithme/shared` won't resolve.

## Review Focus

1. **A refund is sent twice** when the seller taps Send twice, or taps again after a slow network. Expect the button to be disabled while the request runs and the list to reload afterwards. Owned by Task 3.
2. **A seller opens a notification for a ticket they've lost access to** (for example removed staff). Expect the server's error and a way back, not an endless spinner. Owned by Task 2.
3. **The status chips offer a choice the server refuses** if the shared tables drift from the server. Expect the backend test to fail first. Owned by Task 1.
4. **A seller in buyer mode taps a seller notification.** Expect buyer mode to keep today's behaviour, with no crash from a screen missing in that mode. Owned by Task 2.
5. **Long Khmer text and dark mode** on cards with several chip rows. Expect nothing cut off and every label readable. Checked by hand in Task 5.

## File Map

| File | Task | Change |
|---|---|---|
| `packages/shared/src/sellerCare.js` | 1 | New. Status tables and small rules. |
| `packages/shared/src/index.js` | 1 | Export it. |
| `apps/mobile/test/sellerCare.test.js` | 1 | New. |
| `backend/test/seller-care-rules.test.js` | 1 | New. Checks the shared tables equal the server's. |
| `backend/src/controllers/{supportController,refundController,warrantyController}.js` | 1 | Export the transition tables only. |
| `apps/web/pages/seller/{support,refunds,warranties}.js` | 1 | Use the shared tables. |
| `apps/mobile/src/components/SupportMessages.js` | 2 | New. The message list, taken out of `SupportTicketScreen.js`. |
| `apps/mobile/src/screens/SupportTicketScreen.js` | 2 | Use `SupportMessages`. |
| `apps/mobile/src/screens/SellerSupportScreen.js` | 2 | New. |
| `apps/mobile/src/screens/SellerSupportTicketScreen.js` | 2 | New. |
| `apps/mobile/src/navigation/ProfileStack.js` | 2, 3, 4 | Add the seller screens. |
| `apps/mobile/src/navigation/SellerTabs.js` | 2 | Profile tab uses `ProfileStack`. |
| `apps/mobile/src/screens/ProfileScreen.js` | 2 | Customer care card in seller mode. |
| `apps/mobile/src/services/orderSupport.js` | 2 | Seller-mode notification targets. |
| `apps/mobile/test/orderSupport.test.js` | 2 | Update the seller-mode test. |
| `apps/mobile/src/screens/SellerRefundsScreen.js` | 3 | New. |
| `apps/mobile/src/screens/SellerWarrantiesScreen.js` | 4 | New. |
| `packages/shared/src/i18n/{en,km}.js` | 2, 3, 4 | New keys. |
| `PHASE5_COMPLETION_SUMMARY.md`, this plan | 5 | Results. |

## Task 1: Shared seller-care rules

**Files:**
- Create: `packages/shared/src/sellerCare.js`, `apps/mobile/test/sellerCare.test.js`, `backend/test/seller-care-rules.test.js`
- Modify: `packages/shared/src/index.js`, the three backend controllers (exports only), `apps/web/pages/seller/{support,refunds,warranties}.js`

**Interfaces:**
- Produces, from `@shopwithme/shared`:
  - `TICKET_STATUSES`: `['OPEN', 'IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED']`
  - `TICKET_PRIORITIES`: `['LOW', 'NORMAL', 'HIGH', 'URGENT']`
  - `CLAIM_RESOLUTIONS`: `['REPAIR', 'REPLACEMENT', 'REFUND']`
  - `TICKET_TRANSITIONS`, `REFUND_TRANSITIONS`, `CLAIM_TRANSITIONS`: the three tables in **Rules**, as `{ [status]: string[] }`
  - `nextStatuses(table, status) → string[]`: the allowed next statuses, `[]` for an unknown status
  - `canSendRefund(refund) → boolean`: `refund.status === 'APPROVED' && Boolean(refund.orderItem?.order?.payBy)`
  - `refundDraft(refund) → { status: '', approvedAmount: string, rejectionReason: string, returnTrackingNumber: string }`: `approvedAmount` is `approvedAmountMinor`, or else `requestedAmountMinor`, as dollars with 2 decimals
  - `canSaveRefund(draft) → boolean`: a status is chosen, and if it's `REJECTED` the trimmed reason is 1 to 2,000 characters
  - `canSaveClaim(draft) → boolean`: false only when `draft.status === 'RESOLVED'` and there's no `draft.resolution`
- Backend controllers add to `module.exports`: `ticketTransitions` (support), `allowedTransitions` (refund), `allowedClaimTransitions` (warranty).

- [x] **Step 1: Write the failing mobile test** `apps/mobile/test/sellerCare.test.js`

```js
test('nextStatuses follows each table and knows no unknown status', () => {
  assert.deepEqual(nextStatuses(TICKET_TRANSITIONS, 'RESOLVED'), ['OPEN', 'CLOSED']);
  assert.deepEqual(nextStatuses(TICKET_TRANSITIONS, 'CLOSED'), []);
  assert.deepEqual(nextStatuses(REFUND_TRANSITIONS, 'APPROVED'), []);
  assert.deepEqual(nextStatuses(CLAIM_TRANSITIONS, 'REPAIR_IN_PROGRESS'), ['RESOLVED']);
  assert.deepEqual(nextStatuses(CLAIM_TRANSITIONS, 'nope'), []);
});

test('canSendRefund only for an approved refund paid in the app', () => {
  const refund = (status, payBy) => ({ status, orderItem: { order: { payBy } } });
  assert.equal(canSendRefund(refund('APPROVED', '2026-12-09T10:00:00Z')), true);
  assert.equal(canSendRefund(refund('APPROVED', null)), false, 'order from before v1.6');
  assert.equal(canSendRefund(refund('REFUND_PROCESSING', '2026-12-09T10:00:00Z')), false);
});

test('refundDraft prefills the approved amount, else the requested one', () => {
  assert.equal(refundDraft({ requestedAmountMinor: 1250, approvedAmountMinor: null }).approvedAmount, '12.50');
  assert.equal(refundDraft({ requestedAmountMinor: 1250, approvedAmountMinor: 900 }).approvedAmount, '9.00');
  assert.equal(refundDraft({ requestedAmountMinor: 1250 }).status, '');
});

test('canSaveRefund needs an action, and a reason to reject', () => {
  assert.equal(canSaveRefund({ status: '' }), false);
  assert.equal(canSaveRefund({ status: 'APPROVED' }), true);
  assert.equal(canSaveRefund({ status: 'REJECTED', rejectionReason: '   ' }), false);
  assert.equal(canSaveRefund({ status: 'REJECTED', rejectionReason: 'x'.repeat(2001) }), false);
  assert.equal(canSaveRefund({ status: 'REJECTED', rejectionReason: 'Used item' }), true);
});

test('canSaveClaim needs a resolution to resolve', () => {
  assert.equal(canSaveClaim({ status: 'RESOLVED', resolution: '' }), false);
  assert.equal(canSaveClaim({ status: 'RESOLVED', resolution: 'REPAIR' }), true);
  assert.equal(canSaveClaim({ status: 'UNDER_REVIEW', resolution: '' }), true);
});
```

- [x] **Step 2: Write the failing backend test** `backend/test/seller-care-rules.test.js`. Load each controller with `load(t, 'controllers/<name>.js', {})` from `helpers.js`, then compare:

```js
assert.deepEqual(shared.TICKET_TRANSITIONS, support.ticketTransitions);
assert.deepEqual(shared.REFUND_TRANSITIONS, refund.allowedTransitions);
assert.deepEqual(shared.CLAIM_TRANSITIONS, warranty.allowedClaimTransitions);
```

- [x] **Step 3:** Run `npm --prefix apps/mobile test` and `npm --prefix backend test`. Both new files fail.
- [x] **Step 4:** Create `sellerCare.js` with the interfaces above, export it from `index.js`, and add the three tables to the controllers' `module.exports`.
- [x] **Step 5:** Web pages use the shared names in place of their own `ticketStatuses`, `priorities`, `ticketTransitions`, `reviewTransitions`, `claimResolutions` and `claimStatuses`. On `warranties.js` the status options become `[claim.status, ...nextStatuses(CLAIM_TRANSITIONS, claim.status)]`, and the Update button is disabled when `!canSaveClaim(draft)`. Nothing else on web changes.
- [x] **Step 6:** Run both test suites and `npm --prefix apps/web run build`. All pass.
- [x] **Step 7: Commit** `feat(shared): one copy of the seller support, refund and claim rules`

## Task 2: Support inbox and conversation for sellers

**Files:**
- Create: `apps/mobile/src/components/SupportMessages.js`, `apps/mobile/src/screens/SellerSupportScreen.js`, `apps/mobile/src/screens/SellerSupportTicketScreen.js`
- Modify: `SupportTicketScreen.js`, `ProfileStack.js`, `SellerTabs.js`, `ProfileScreen.js`, `services/orderSupport.js`, `test/orderSupport.test.js`, `i18n/{en,km}.js`

**Interfaces:**
- Consumes: Task 1's `TICKET_STATUSES`, `TICKET_PRIORITIES`, `TICKET_TRANSITIONS` and `nextStatuses`. API: `sellerSupportTickets()` → `{ tickets, counts, scope }`, `getSupportTicket(id)` → `{ ticket, permissions }` (`ticket.notes` is present for sellers), `sendSupportMessage(id, { body })`, `updateSupportTicket(id, { status } | { priority })`, `addSupportNote(id, { body })`, and `uploadPhotos(ticketId, photos, fallback)` from `PhotoPicker.js`.
- Produces:
  - `<SupportMessages ticket userId />`: renders `ticket.messages` and `ticket.attachments` exactly as `SupportTicketScreen` does today
  - `ProfileStack` route names `SellerSupport`, `SellerSupportTicket` (param `ticketId`), and in Tasks 3–4 `SellerRefunds`, `SellerWarranties`
  - `notificationTarget(notification, 'seller')`: `sale` → `{ screen: 'Sales' }`; `supportTicket` → `inProfile('SellerSupportTicket', { ticketId })`; `refundRequest` → `inProfile('SellerRefunds')`; `warrantyClaim` → `inProfile('SellerWarranties')`; anything else → `null`
  - New keys: `profile.customerCare`, `profile.sellerSupportHint`, `profile.sellerRefundsHint`, `profile.sellerWarrantiesHint`. Screen titles reuse `seller.nav.support`, `seller.nav.refunds` and `seller.nav.warranties`.

- [x] **Step 1: Write the failing test.** In `orderSupport.test.js`, replace the loop that expects `null` in seller mode with:

```js
test('notificationTarget opens the seller screens in seller mode', () => {
  const inProfile = (screen, params) => ({ screen: 'Profile', params: { screen, ...(params && { params }), initial: false } });
  assert.deepEqual(notificationTarget({ resourceType: 'supportTicket', resourceId: 't1' }, 'seller'), inProfile('SellerSupportTicket', { ticketId: 't1' }));
  assert.deepEqual(notificationTarget({ resourceType: 'refundRequest', resourceId: 'r1' }, 'seller'), inProfile('SellerRefunds'));
  assert.deepEqual(notificationTarget({ resourceType: 'warrantyClaim', resourceId: 'w1' }, 'seller'), inProfile('SellerWarranties'));
  assert.equal(notificationTarget({ resourceType: 'order' }, 'seller'), null);
});
```

  Keep the buyer-mode tests unchanged, so Review Focus 4 stays pinned.
- [x] **Step 2:** Run `npm --prefix apps/mobile test`. The new test fails.
- [x] **Step 3:** Update `notificationTarget`, and its comment, which says support screens live only in the buyer stack.
- [x] **Step 4:** Move the message list out of `SupportTicketScreen` into `SupportMessages`. The buyer screen must look the same afterwards.
- [x] **Step 5: Navigation.** The `SellerTabs` Profile tab uses `ProfileStack` with `headerShown: false`, as `BuyerTabs` does. Add `SellerSupport` and `SellerSupportTicket` to `ProfileStack`. `ProfileScreen` shows a **Customer care** card in seller mode, built like `OrderSupport`, with rows only for routes that exist (Support now, Refunds and Warranties after Tasks 3 and 4). Update the comment at line 317.
- [x] **Step 6: `SellerSupportScreen`** as in **Screens → Support inbox**. Load with `sellerSupportTickets()` on focus. Filtering is done on the phone, as web does.
- [x] **Step 7: `SellerSupportTicketScreen`** as in **Screens → Seller conversation**. After each reply, status, priority or note change, reload the ticket. The status chips are `[ticket.status, ...nextStatuses(TICKET_TRANSITIONS, ticket.status)]`. If loading fails (403 or 404), show the server's error with a Back button and no spinner (Review Focus 2). After a reply is sent, upload photos with `uploadPhotos`. A failed upload keeps the message and shows `sellerSupport.replyUploadFailed`.
- [x] **Step 8:** Add the new keys to `en.js` and `km.js`. Run `npm --prefix apps/mobile test`. Everything passes, including `i18n.test.js`.
- [x] **Step 9: Check by hand** in Expo Go, using a buyer account on web to send messages: the inbox lists the ticket with an unread count, the seller replies with a photo, sets Waiting For Buyer and a note, and the buyer sees the reply but not the note. A support notification opens the conversation.
- [x] **Step 10: Commit** `feat(mobile): sellers answer support from the app`

## Task 3: Refund requests for sellers

**Files:**
- Create: `apps/mobile/src/screens/SellerRefundsScreen.js`
- Modify: `ProfileStack.js`, `ProfileScreen.js` (Customer care row), `i18n/{en,km}.js` if a key is missing

**Interfaces:**
- Consumes: Task 1's `REFUND_TRANSITIONS`, `nextStatuses`, `refundDraft`, `canSaveRefund` and `canSendRefund`, plus `signedMoney` from `payments.js` for amounts. API: `sellerRefunds()` → `{ refunds, totals }`, `updateSellerRefund(id, draft)`, `processSellerRefund(id)`. Task 2's `SellerSupportTicket` route.
- Produces: route `SellerRefunds`.

- [x] **Step 1:** Build the screen as in **Screens → Refund requests**. Load on focus, with pull to refresh, and keep one draft per refund made by `refundDraft`.
- [x] **Step 2: Send money.** `Alert.alert` with `sellerRefunds.sendConfirm` (amount from `approvedAmountMinor`). While it runs, every button on that card is disabled. Afterwards the list reloads (Review Focus 1). A failure shows the server error, else `sellerRefunds.paymentError`.
- [x] **Step 3:** Add the route and the Customer care row. Run `npm --prefix apps/mobile test`. Everything passes.
- [x] **Step 4: Check by hand:** with `PAYMENTS="test"`, a buyer pays and asks for a refund. The seller marks it Under Review, rejects a second request (Save stays disabled until a reason is typed), approves the first with a lower amount, then sends it. A double tap sends once: there's one refund row in the database and the buyer gets one notification. A refund notification opens this screen.
- [x] **Step 5: Commit** `feat(mobile): sellers review and pay refunds from the app`

## Task 4: Warranty claims for sellers

**Files:**
- Create: `apps/mobile/src/screens/SellerWarrantiesScreen.js`
- Modify: `ProfileStack.js`, `ProfileScreen.js` (Customer care row), `i18n/{en,km}.js` if a key is missing

**Interfaces:**
- Consumes: Task 1's `CLAIM_TRANSITIONS`, `CLAIM_RESOLUTIONS`, `nextStatuses` and `canSaveClaim`. API: `sellerWarrantyClaims()` → `{ claims }` and `updateWarrantyClaim(id, { status, resolution, resolutionDetails })`. Task 2's `SellerSupportTicket` route.
- Produces: route `SellerWarranties`.

- [x] **Step 1:** Build the screen as in **Screens → Warranty claims**. It loads only claims, not policies. The status chips are `[claim.status, ...nextStatuses(CLAIM_TRANSITIONS, claim.status)]`.
- [x] **Step 2:** Add the route and the Customer care row. Run `npm --prefix apps/mobile test`. Everything passes.
- [x] **Step 3: Check by hand:** a buyer opens a claim. The seller moves it from Under Review to Approved to Repair In Progress to Resolved. Resolve is blocked until Repair is chosen. A warranty notification opens this screen.
- [x] **Step 4: Commit** `feat(mobile): sellers handle warranty claims from the app`

## Task 5: Wrap-up

- [x] **Step 1:** Run all suites: `npm --prefix backend test`, `npm --prefix apps/mobile test`, `npm --prefix apps/web test` and `npm --prefix apps/web run build`. Record the counts.
- [x] **Step 2: Check by hand on a phone,** in Light, Dark and Khmer: all four screens, long Khmer labels on the chip rows, and the keyboard not covering the reply, note and rejection boxes (Review Focus 5). Also check that a seller who switches to buyer mode still gets today's buyer screens.
- [x] **Step 3:** Tick this plan's checkboxes, set **Status** to built, and add a short "v1.6.1" section to `PHASE5_COMPLETION_SUMMARY.md`: sellers now handle support, refunds and warranty claims on mobile, plus the test counts from Step 1.
- [x] **Step 4: Commit** `docs: v1.6.1 seller care on mobile, with check results`, then merge into `master` as `Merge v1.6.1: sellers handle support, refunds and warranty claims on mobile`.

## Build notes

- **Warranty claims:** **Update claim** also needs a new status. The server refuses a "change" to the same status, so a seller can't save only new details.
- **Refunds:** the list reloads only after a successful save, as on web, so a failed save keeps what the seller typed. The server also refuses a second send for the same request (key `request:<id>`).
- **New wording:** `sellerSupport.closedNote`, because the buyer's closed-ticket text tells the reader to contact the seller.
- **Checked without a phone:** fresh iOS and Android bundles from Metro compiled (HTTP 200), every `t()` key used exists, and the fields the screens read match the server's replies.

- **Review fixes:** warranty claims no longer send an empty resolution, which the server refused (this was also broken on web). Approving a refund that sends money now asks first. A seller's own purchase ticket opens in the buyer conversation.
