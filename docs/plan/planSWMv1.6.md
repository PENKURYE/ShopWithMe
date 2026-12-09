# ShopWithMe v1.6: Payments, Refunds and Seller Payouts (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement the build tasks one by one. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Design approved by the owner on 2026-12-09: approach A (ABA PayWay), sellers adding their own KHQR to receive payouts, and the seven choices at the end of the design. The owner wants the build to start in a new session, at Task 1, on the branch `v1.6-payments`. Built in Tasks 1 to 10. Open: the Expo Go check and the PayWay sandbox.

**Goal:** Buyers really pay, by card or KHQR. Refunds really send money back, and the owner knows what each seller is owed.

**Why now:** Checkout creates an order and takes stock without charging anyone. This is the largest gap before launch.

## What changes for people

Buyers can:
- pay by card or KHQR, on web and mobile
- see whether an order is paid, and try again if a payment fails
- get their money back when an item is cancelled or a refund is approved

Sellers:
- see an order only after it is paid, so they never ship unpaid goods
- no longer mark orders as Paid themselves
- see what they have earned, what is waiting and what has been paid out
- add their own KHQR, which the owner scans to pay them

The owner gets one page showing what to pay each seller, and any refund that needs attention.

## Current problems

| Problem | Where |
|---|---|
| Checkout takes stock, empties the cart and alerts sellers without payment | `checkout` in `backend/src/controllers/orderController.js` |
| "Paid" is only a button the seller presses | `TRANSITIONS` in `backend/src/utils/orderStatus.js` |
| Sending a refund always fails with 503 | `processRefund` in `backend/src/controllers/refundController.js` |
| Order totals are added as decimal numbers, which can be off by a tiny fraction | `checkout` |
| A price can have more than two decimals, which can't be charged | Product checks in `productController.js` |
| Nothing records what sellers are owed or where to pay them | No data or screen exists |
| There is no owner account with extra rights | `User` has only buyer and seller |

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| **A. ABA PayWay for cards and KHQR** | One company and one system. Needs a merchant agreement with ABA. | **Chosen by the owner** |
| B. Stripe for cards, PayWay for KHQR | Better known abroad, but two systems, and probably a company outside Cambodia. | Can be added later |
| C. Stripe for cards, Bakong directly for KHQR | Avoids PayWay, but developers report that the payment check needs a server in Cambodia. | Not chosen |

**Whose KHQR does the buyer scan?**

| Approach | Trade-off | Result |
|---|---|---|
| **PayWay makes a KHQR for each payment, and the seller's KHQR is used for payouts** | One payment for a cart with several sellers, confirmed automatically, with refunds and commission. The owner holds the money until payout. | **Chosen by the owner** |
| We make a KHQR to the seller's account (Bakong) | The owner never holds KHQR money. But it needs one payment per seller, refunds by hand, and probably a server in Cambodia. | Backup for KHQR if ABA refuses a marketplace |
| The seller uploads a KHQR that buyers scan | Easy to build, but nothing confirms the payment, and screenshots can be faked. | Not chosen |

## Rules

### Paying

1. The buyer chooses **Card** or **KHQR** at checkout and presses **Pay**.
2. The server checks stock, reserves it and creates an unpaid order.
3. PayWay's own page opens. Card details are typed there and **never reach our server**.
4. Our server asks PayWay whether the payment succeeded. Only PayWay's answer makes an order Paid. The buyer returning to our page proves nothing.
5. Sellers are alerted, and the buyer's warranties appear.

| Rule | Value |
|---|---|
| Currency | US dollars |
| Time to pay | 30 minutes |
| Unpaid orders at once | 3 per buyer, so nobody can lock up a shop's stock |
| Payments for one order | One open at a time. A new try closes the old one first. |

- An unpaid order shows **Pay now** and the time left. The buyer can switch between card and KHQR, or cancel the whole order.
- After 30 minutes the order is cancelled and its stock returns. First, the server closes the payment at PayWay and checks it once more. If the money did arrive, the order becomes Paid instead.
- If PayWay can't be reached, the stock stays reserved and the server tries again. We never guess.
- The amount and currency in PayWay's answer must match the order. If they don't, the order is not marked Paid, and it appears on the owner's page.
- If two payments for one order both succeed despite the rule above, or money arrives for a cancelled order, the extra payment is refunded in full.
- Trying again needs at least 3 minutes left, because PayWay accepts nothing shorter.

### Order status

Pending → Paid → Shipped → Delivered stays, with these changes for new orders:

- Only the server sets **Paid**. The seller's "Mark as paid" button goes away.
- A Pending item can't be shipped.
- The buyer can cancel a Paid item until it ships, and the money goes back. Today a buyer can only cancel before Paid, which would now be almost never.
- When a seller cancels a Paid or Shipped item, the buyer is refunded automatically.
- A refund can be requested only for a paid item.

**Orders from before v1.6** were never charged. They keep the old rules, including "Mark as paid", and never cause a refund or payout. Your development database has 9.

### Refunds

- **Cancelled item:** the full price goes back automatically.
- **Refund request for money:** it is sent when the seller approves it, for the approved amount.
- **Request for a replacement or repair:** approving it sends no money.
- A request becomes **Refunded** only after PayWay confirms it.
- KHQR refunds are immediate, according to PayWay. Card refunds depend on your agreement with them.
- PayWay accepts refunds for **30 days** after payment, and only while your PayWay balance covers them. After that, or if PayWay refuses, the refund goes on the owner's page. The owner sends the money another way and records it there.
- PayWay's refund request has no protection against being sent twice. So the server sends one refund at a time per payment. If the answer is lost, it compares the total PayWay has refunded with our record before doing anything else.

### What sellers are owed

For each item: **price paid − refunds − commission.**

- The commission is one percentage for the whole shop. The percentage is saved on each item when it is paid. Changing it later doesn't change old orders. A refund returns the same share of the commission.
- The owner pays PayWay's fees. They are not taken from sellers in this version.
- An item can be paid out **7 days after it is marked Delivered**, if it has no open refund request.
- If a refund happens after the seller was paid, the amount is taken from their next payout.
- The owner scans the seller's KHQR, or makes a bank transfer, then records the payout with the bank's reference. The app moves no money to sellers.

### Seller payout details

- A seller adds **a picture of their KHQR, or bank details**. They can do this while setting up the store or later. Without either, they can still sell, but can't be paid out, and the Earnings page says so.
- The account name is always required. The owner compares it with the name the banking app shows after scanning, before sending money.
- Adding or changing these details needs the seller's password, and the seller gets an alert. Otherwise, someone using a seller's open account could send the payouts to themselves.
- The owner's page shows when the details last changed.
- Only the seller and the owner can see them. **Buyers never see a seller's KHQR,** so nobody pays outside the app by mistake.
- The app doesn't read the QR code or check that it works. The owner's banking app does that when scanning.

Sellers mark their own items as Delivered, so the 7 days give buyers time to report a problem.

## Screens

### Checkout (web and mobile)

```
Delivery address   [ Home, Phnom Penh ▾ ]

How do you want to pay?
 (•) KHQR    any Cambodian banking app
 ( ) Card    Visa, Mastercard, UnionPay, JCB

Total                            $45.00
[ Pay $45.00 ]
```

PayWay asks shops to follow its design guide for this part.

### After paying

```
Checking your payment…        (asks every few seconds)

✓ Payment received            ✗ Payment not completed
  Order #1a2b3c                 Time left: 24 minutes
  [ View order ]                [ Try again ]  [ Cancel order ]
```

On mobile, PayWay's page opens in a browser window inside the app. If someone closes the app while paying, the server still finds the payment, and Orders shows the result.

### Seller: Earnings (web)

Waiting, ready and paid-out totals, the items behind them, past payouts, and the payout details:

```
How should we pay you?
 (•) KHQR            [ Upload picture ]
 ( ) Bank transfer   Bank, account number

Account name   [ SOK DARA            ]
Your password  [ ••••••••            ]
[ Save ]
```

The store setup screen on web gets the same part, marked "You can do this later". Mobile shows no earnings or payout details in this version, so sellers who set up on the phone add them on web.

### Owner: Payments (web)

- **To pay:** each seller with the amount that is ready, their KHQR or bank details, when those last changed, and **Record payout**. The owner scans the KHQR on the screen and types the amount in the banking app.
- **Needs attention:** refunds PayWay refused, and payments whose amount doesn't match.

Other accounts can't open this page or its data. The owner's account gets the right through a command on the server, never through the website.

All new text is in English and Khmer.

## Technical design

### Payment code

One file talks to PayWay, with four actions: create the payment page, check a payment, close a payment and refund. Orders and refunds use only those four, so another company can be added later.

It has two modes, set in `backend/.env`:

| Setting | Use |
|---|---|
| `PAYMENTS="test"` | A pretend payment page with **Pay** and **Fail** buttons. Works without any account, and is refused when `NODE_ENV=production`. |
| `PAYMENTS="payway"` | The real service. PayWay's free sandbox and the live service differ only in address and keys. |

Without the setting, checkout says payments are unavailable and takes no stock.

### Opening PayWay's page

PayWay is opened by a signed form, not by a plain link. The server makes a small page that sends this form, and both apps open that page. Its address holds a random code that works only for that payment and only until it expires. The page needs its own security header, because the current ones (`helmet`) block this kind of form.

### Confirming payments

Three things start the same check, so one missed signal doesn't matter:

1. PayWay's message to our server. Its signature is verified, and the server still asks PayWay itself.
2. The buyer's app while it waits.
3. A timer on the server every minute, for open payments.

Marking an order as Paid, cancelling it and expiring it all lock the order first, as status changes already do. The same confirmation arriving twice changes nothing the second time.

PayWay can't reach a server on a home computer, so number 1 works only after hosting (v1.7). Numbers 2 and 3 work now.

### Database

One additive PostgreSQL migration:

| Table | Added |
|---|---|
| `Payment` (new) | order, PayWay number (up to 20 characters, unique), method, amount in cents, currency, status, expiry, paid time, approval code |
| `Order` | pay-by time and paid time. Both are empty for older orders, which is how the server recognises them. |
| `OrderItem` | commission percentage, delivered time |
| `RefundTransaction` | payment, order item and last try. `refundRequestId` and `initiatedById` become optional, because a cancelled item has no request and the server starts some refunds itself. |
| `Payout` (new) | seller, amount in cents, bank reference, who recorded it, time |
| `PayoutItem` (new) | how much of a payout was for each order item. An item is owed what it earned minus what was already paid out, so a later refund is taken from the next payout by itself. |
| `PayoutDetails` (new) | seller, account name, KHQR picture or bank and account number, last changed. It is separate from `SellerProfile`, which other people can partly see. |
| `User` | `isAdmin`, off by default |

- All new amounts are whole cents. Order totals are added in cents.
- New and changed prices can have at most two decimals. All 10 products in the development database already do.
- KHQR pictures (JPEG, PNG or WebP, up to 5 MB, content checked) are kept with the private support files, never in the public product images folder.
- The payer's name, phone and account number in PayWay's messages are not saved or logged.

### API

| Route | Use |
|---|---|
| `POST /api/orders/checkout` | Now needs `method` and returns the order with the payment page address |
| `POST /api/orders/:id/pay` | Try again, or change the method |
| `GET /api/orders/:id/payment` | The result for the waiting buyer. Asks PayWay if it is still open. |
| `POST /api/orders/:id/cancel` | Cancel an unpaid order |
| `GET /api/payments/:code` | The page that opens PayWay |
| `POST /api/payments/payway` | PayWay's message |
| `GET /api/sellers/earnings` | Seller earnings |
| `GET` and `PUT /api/sellers/payout-details` | The seller's own payout details. Saving needs their password. |
| `GET /api/sellers/payout-details/khqr`, `GET /api/admin/sellers/:id/khqr` | The KHQR picture, for that seller or the owner only |
| `GET /api/admin/payments`, `POST /api/admin/payouts`, `POST /api/admin/refunds/:id/retry`, `POST /api/admin/refunds/:id/done` | Owner only. Retry is for a refund refused because the PayWay balance was too low. |

Seller sales, the dashboard and customer lists leave out unpaid new orders. Buyers can't open a support ticket, refund request or warranty claim for one.

### New dependency

`expo-web-browser`, Expo's own package, to show PayWay's page inside the mobile app. The owner approved installing it.

## Not included

- Automatic payouts to sellers. PayWay offers them, but each account must be approved by ABA first.
- Buyers paying a seller's own KHQR directly
- Saved cards, Google Pay, Alipay, WeChat Pay and cash on delivery
- Prices in riel or other currencies
- Delivery fees, taxes, invoices and discount codes
- A different commission for each seller or category
- Putting items back in the cart when an order expires
- Card disputes (chargebacks), which the owner handles with ABA
- Other admin tools, which stay in v1.7

## What you need from ABA PayWay

You can start now, because approval may take longer than building:

1. Register for the free **sandbox** at `sandbox.payway.com.kh/register-sandbox`. The merchant ID and key arrive by email. Put them in `backend/.env` yourself, and don't send them in chat.
2. Ask their sales team:
   - Do you accept a marketplace that sells for many sellers, and what documents do you need?
   - Can we accept Visa and Mastercard from foreign banks?
   - What are the fees for cards and KHQR, and is a fee returned after a refund?
   - Can you turn on refunds for us, and how long do card refunds take?
   - When does the money reach our account?

Before launch, also ask a local adviser about holding money for sellers, taxes, and selling to other countries.

## Not certain yet

| Question | When we find out |
|---|---|
| Does the sandbox accept a site running on your computer? PayWay can refuse unknown web addresses. | First step with sandbox keys. If not, we keep using test mode until hosting. |
| Can a buyer retry a declined card on PayWay's page? | Sandbox |
| Does the sandbox allow refunds? They need an extra key from ABA. | Ask ABA |
| What does PayWay return when a KHQR payer pays in riel? | Sandbox |
| Which key signs PayWay's messages? The documents say only "secret key". The code expects the API key. A message we can't verify is refused, and the server still asks PayWay itself. | Ask ABA, or the first message after hosting |
| What does PayWay say when we close a payment that was already paid, declined or expired? | Sandbox |
| After PayWay accepts a refund, how soon does its check show it, for KHQR and for cards? If an answer is lost and the total is still old after 2 minutes, our server would send the refund again. | Sandbox, before real payments |
| Does PayWay's page send the buyer's browser to another web address right after the form? Our payment page would block that. | Sandbox |

PayWay's rules here come from its public documents, read on 2026-12-09. Nothing has been tried against PayWay yet.

## Build order

Each phase leaves the app working:

1. **Server payments in test mode:** database, checkout, confirmation, expiry and order rules.
2. **Web and mobile checkout,** with Pay now, Try again and the result screen.
3. **Refunds:** cancelled items and approved requests.
4. **Seller earnings and the owner's page.**
5. **PayWay sandbox.** Needs your sandbox keys. Phases 1 to 4 don't.
6. **Wrap-up:** README, scenarios, a security check and a full check of both apps.

**Branch:** `v1.6-payments`, from `master`. The owner approves before any merge. Real payments are switched on only after hosting (v1.7) and ABA's approval.

## How we know it works

**Automated tests**
- Totals are exact in cents, and the amount and currency must match.
- A wrong signature, a message for another order, and the same message twice change nothing.
- A seller can't mark a new order as Paid or ship it before payment.
- Earnings are right with commission, part refunds, and a refund after payout.
- Buyers and sellers can't open the owner's page data.
- Payout details can't be saved without the password, and another seller or a buyer can't open the KHQR picture.

**Scenarios against the real test database**
- A payment and the expiry at the same moment: the order is either Paid with stock taken, or cancelled with stock returned.
- Two buyers want the last item: only one gets a payment page.
- The same confirmation 20 times at once alerts the seller once.
- A refund whose answer is lost is sent once.
- PayWay unreachable during payment, expiry and refund.
- Recording the same payout twice at once saves it once.

**By hand, on web and in Expo Go, in test mode**
1. Buy with KHQR and with a card. The seller sees the order only after payment.
2. Let a payment fail, then try again.
3. Leave an order unpaid, and see the stock return.
4. Cancel a paid item, and see the refund.
5. Add a KHQR as a seller, mark an item Delivered, and follow it to the owner's page. Scan the KHQR there with a real banking app, check the name, and stop before paying.
6. Repeat in Khmer and in dark mode.

## Seven choices approved by the owner

1. **Commission:** 0% for now, changed in one setting when you decide. The alternative is to tell me a percentage, such as 5%.
2. **Time to pay:** 30 minutes. Shorter frees stock sooner, and longer helps slow payers.
3. **Buyers can cancel a paid item until it ships,** with an automatic refund. The alternative is that only the seller can cancel after payment.
4. **Approving a refund sends the money at once.** The alternative is a second button, which a seller could forget to press.
5. **Sellers can be paid 7 days after delivery.** Longer, such as 14 days, is safer for buyers and slower for sellers.
6. **You pay PayWay's fees,** not the sellers. With 0% commission, you lose a little on every sale, so decide this together with choice 1.
7. **Add `expo-web-browser`.** The alternative is the phone's normal browser, where the buyer must switch back to the app by hand.

**Still open:** is the owner's business or bank account in Cambodia? Approach A depends on it. Phases 1 to 4 are safe to build either way.

---

# Build Tasks

**Architecture:** One provider file talks to the payment company, with a test version and a PayWay version. One payment file is the only place that marks orders Paid or expired, and one refund file is the only place that sends refunds. Both read PayWay's answer first, then change the database under a lock. A timer repeats anything unfinished. Earnings are calculated from items, refunds and payouts, never stored as a balance.

**Tech stack:** Express + Prisma 5 + PostgreSQL, Next.js 16 pages router, Expo SDK 58, `@shopwithme/shared` (CommonJS), `node --test`.

**Spec:** the design above.

## Global Constraints

- The only new dependency is `expo-web-browser`. The server uses Node's own `fetch` and `crypto`.
- Amounts are whole cents (`Int`, at most 2,147,483,647) and USD. Never add prices as decimals.
- Time to pay: 30 minutes. Unpaid orders per buyer: 3. Payout wait: 7 days after Delivered. Commission: `COMMISSION_PERCENT`, default 0.
- An order is **old** when `payBy` is empty. Old orders keep today's rules and never cause a refund transaction or payout.
- Never call the payment company inside a database transaction. Ask first, then lock and write.
- Lock the order with `FOR NO KEY UPDATE`, as in `orderStatus.js`. Lock order: user, order, payment.
- No answer from the payment company means "unknown". Unknown never releases stock, marks an order Paid, or sends a refund again.
- Never log or save payer names, phones or account numbers. Never send keys, `code`, `commissionBps` or payout details to anyone else.
- `PAYMENTS="test"` and its control route must be impossible with `NODE_ENV=production`.
- Every new text key goes in both `en.js` and `km.js`. Server messages stay in English. New colours must also work in dark mode.
- Web: follow `apps/web/AGENTS.md`. Expo: start from the uppercase path `E:\`.
- Never reset a database. Scenarios run only on `shopwithme_test`.
- Work on `v1.6-payments`. Don't merge or push without the owner's approval. Leave `swmRoadMap.md` out of these commits.

## Review Focus

1. **Money arrives at a bad moment:** during expiry, during Cancel order, after a second try, or after a restart. The buyer gets the goods or the money back, never neither. (Tasks 2 and 10)
2. **A refund whose answer is lost:** it is never sent twice, and never forgotten. (Tasks 6 and 10)
3. **Someone pays less, or fakes a confirmation:** the order stays unpaid. (Tasks 2 and 9)
4. **Old orders:** sellers can still finish them, and they never move money. (Tasks 3, 6 and 8)
5. **A refund after the seller was paid out,** including when the seller then owes more than they earn: no payout, and the debt stays. (Task 8)

## File Map

| File | Purpose |
|---|---|
| `backend/prisma/schema.prisma` + one migration | Payment, payout and refund data |
| `backend/src/utils/money.js` (new) | Cents, totals and commission |
| `backend/src/payments/provider.js`, `testProvider.js`, `payway.js` (new) | Choosing the payment company, the pretend one, the real one |
| `backend/src/payments/payments.js` (new) | Start, confirm, expire and cancel |
| `backend/src/payments/refunds.js` (new) | Create and send refunds |
| `backend/src/payments/timer.js` (new) | Repeats unfinished work every minute |
| `backend/src/payments/earnings.js` (new) | What each seller is owed |
| `backend/src/controllers/paymentController.js`, `adminController.js`, `payoutController.js` and their routes (new) | Payment page and messages, owner's page, seller earnings and payout details |
| `backend/src/utils/orderStatus.js`, `packages/shared/src/orders.js` | Order rules, new and old |
| `packages/shared/src/payments.js` (new) | Waiting for a payment, time left |
| `apps/web/pages/payment.js`, `seller/earnings.js`, `admin/payments.js` (new), `cart.js`, `orders.js` | Web screens |
| `apps/mobile/src/screens/PaymentScreen.js` (new), `CartScreen.js`, `OrdersScreen.js` | Mobile screens |
| `backend/test/payments.test.js`, `refunds.test.js`, `payouts.test.js`, `payway.test.js` (new), `apps/mobile/test/payments.test.js` (new) | Tests |

---

## Phase 1: Server payments in test mode

### Task 1: Data, cents and the pretend payment company

**Files:** Create the migration, `money.js`, `provider.js`, `testProvider.js`, `payments.test.js`. Modify `schema.prisma`, `config/prisma.js`, `productController.js`, `refundController.js`, `.env.example`.

**Produces:**
- `toMinor(value)` → whole cents, or `null` if it isn't a price with at most two decimals. `parseAmountMinor` moves here from `refundController.js` unchanged, for old orders.
- `commissionMinor(amountMinor, bps)` → cents, rounded half up. `bps` is hundredths of a percent, so 5% is 500.
- `getProvider()` → the provider, or `null` when `PAYMENTS` isn't set. An unknown value, or `test` in production, stops the server at start.
- A provider has:
  - `form(payment, { returnUrl, cancelUrl, minutes })` → `{ action, fields }`
  - `check(payment)` → `{ status, amountMinor, refundedMinor, approvalCode }`. `status` is `PAID`, `OPEN`, `DECLINED`, `CLOSED` or `NOT_FOUND`. `amountMinor` is the original USD amount.
  - `close(payment)` → nothing
  - `refund(payment, amountMinor)` → `{ result }`: `DONE`, `BUSY` (try later) or `REFUSED` with a `reason`
  - Each throws when there is no clear answer.

**Data:**

| Model | Fields |
|---|---|
| `Payment` | `id, orderId, code @unique, tranId @unique, provider, method, client, amountMinor, currency, status, openedAt?, checkedAt?, paidAt?, approvalCode?, createdAt`. `status`: `OPEN, PAID, CLOSED, MISMATCH`. `method`: `CARD, KHQR`. `client`: `web, mobile`. |
| `Order` | `payBy?, paidAt?` |
| `OrderItem` | `commissionBps @default(0), deliveredAt?` |
| `RefundTransaction` | adds `paymentId?, orderItemId?, sentAt?`. `refundRequestId` and `initiatedById` become optional. `status`: `PENDING, SENDING, CONFIRMED, FAILED, MANUAL`. |
| `Payout` | `id, sellerId, amountMinor, reference, createdById, createdAt` |
| `PayoutItem` | `payoutId, orderItemId, amountMinor`, unique together. The amount can be negative. |
| `PayoutDetails` | `sellerId @id, method, accountName, bankName?, accountNumber?, khqrKey?, khqrType?, updatedAt`. `method`: `KHQR, BANK`. |
| `User` | `isAdmin @default(false)` |

- [x] **Step 1: Write the failing tests.**
  - `cents are exact`: `"0.1"` + `"0.2"` is 30, `"19.99"` × 3 is 5997, and `"1.005"`, `"1e3"`, `"-1"` and `""` give `null`.
  - `commission rounds half up`: 5% of 1010 cents is 51, and 0% is 0.
  - `test payments are refused in production`, and an unknown `PAYMENTS` value too.
  - `the pretend company` pays, declines, closes and refunds, refuses a refund above the paid amount, and can be told to be unreachable or to lose one refund answer after doing the refund.
  - `a price needs at most two decimals` when creating a product or changing its price. A stock-only change still works.
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Apply the migration** `20261211090000_payments`. First check that nothing listens on port 4000 and no Node process uses `backend/generated/postgres-client`, because Windows locks that file. If something does, ask the owner to stop it. It only adds tables and columns and drops two NOT NULL rules. Use `npx prisma migrate deploy` on `shopwithme` and on `shopwithme_test` (Tasks 3 and 4 need it), then `npx prisma generate`, and compare the row counts of both databases before and after.
- [x] **Step 4: Implement.** Also leave `commissionBps` out of normal replies in `config/prisma.js`, the way `priceAmount` is.
- [x] **Step 5:** All backend tests pass. **Commit:** `feat(api): payment data, exact cents and a pretend payment company`

### Task 2: Pay, confirm, expire and cancel

**Files:** Create `payments.js`, `refunds.js` (only `createRefund`), `timer.js`, `paymentController.js`, `paymentRoutes.js`. Modify `orderController.js`, `orderRoutes.js`, `app.js`, `server.js`, `limits.js`, `payments.test.js`, and the older checkout tests, which now need a method.

**Produces:**
- `startPayment(order, { method, client })` → `{ payUrl }`. Closes and confirms the open payment first.
- `settle(paymentId)` → asks the provider, then changes the order. Every confirmation uses it.
- `closeUnpaid(orderId)` → `{ paid }`. Used by expiry and Cancel order.
- `runPaymentWork()` → one round of the timer. Rounds never overlap.
- `createRefund(tx, { key, payment, orderItemId, refundRequestId, amountMinor, initiatedById })` in `refunds.js`. It only adds a `PENDING` refund row. Sending comes in Task 6. `key` is `cancel:<itemId>`, `request:<requestId>` or `extra:<paymentId>`, so the database refuses a second one.
- `POST /api/orders/checkout` with `method` and `client` → 201 `{ order, payUrl }`
- `POST /api/orders/:id/pay` → `{ payUrl }`, `GET /api/orders/:id/payment` → `{ status, payBy, paidAt }`, `POST /api/orders/:id/cancel` → `{ status }`
- `status` is `WAITING`, `DECLINED`, `PAID`, `CANCELLED` or `PROBLEM`
- `GET /api/payments/:code` and, in test mode only, `POST /api/payments/test/:code` with `pay` or `fail`, and `POST /api/payments/test/control` for the scenarios

**How a payment is settled:**

| Provider says | Order is unpaid | Order is already Paid or cancelled |
|---|---|---|
| `PAID`, right amount | Payment `PAID`. Order and items Paid, commission saved, sellers alerted once. | Payment `PAID`, and a full refund is created with key `extra:<paymentId>` |
| `PAID`, wrong amount | Payment `MISMATCH`. The order waits for the owner and doesn't expire. | Payment `MISMATCH` |
| `OPEN` | Nothing | Nothing |
| `DECLINED`, `CLOSED`, `NOT_FOUND` | Payment `CLOSED` only after we closed it, or it was declined | The same |
| No answer | Nothing. The timer tries again. | Nothing |

- [x] **Step 1: Write the failing tests.**
  - Checkout without `PAYMENTS` returns 503 and changes nothing. A wrong method returns 400.
  - Checkout takes stock, empties the cart and saves `payBy` 30 minutes ahead, but alerts no seller. The total is the exact sum in cents, and a total above the limit is refused.
  - A fourth unpaid order returns 409. Two checkouts at once from one cart make one order.
  - Each row of the table above, and `settle` twice in a row alerts the seller once.
  - An extra payment leaves exactly one `PENDING` refund with the key `extra:<paymentId>`, also when settled twice, and nothing is sent yet.
  - Another buyer gets 404 from pay, payment and cancel.
  - Trying again closes the old payment first. If the old one was paid, the reply says Paid and no new payment starts. Under 3 minutes left returns 409.
  - Expiry: closes, then checks, then returns stock once. An unreachable provider changes nothing. If it was paid, the order is Paid.
  - Cancelling an unpaid order never alerts a seller.
  - The payment page works only for an `OPEN` payment before `payBy`, escapes every value, and its security header allows only its own script and the provider's address.
- [x] **Step 2:** Run the tests. The new ones fail.
- [x] **Step 3: Checkout.** Lock the buyer's `User` row, and read the cart inside the transaction. Warranty records are still created here, so they keep the seller's terms from that moment.
- [x] **Step 4: Settle and close.** `GET /payment` asks the provider at most once every 3 seconds per payment. `code` is 32 random bytes, and `tranId` is 20 random hex characters.
- [x] **Step 5: Timer,** every minute from `server.js`, not from `app.js`. It settles open payments, closes orders past `payBy`, and checks each closed payment that was opened once more an hour after `payBy`, in case its form was sent late. One failure doesn't stop the rest.
- [x] **Step 6:** Tests pass. **Commit:** `feat(api): orders are paid before sellers see them`

### Task 3: Order rules and who sees an unpaid order

**Files:** Modify `orderStatus.js`, `packages/shared/src/orders.js`, `orderController.js`, `sellerController.js`, `supportController.js`, `warrantyController.js`, `refundController.js`, `run-scenarios.js`, the order tests, `SellerOrderCards.js`, `SalesScreen.js`.

**Produces:**
- `transitionsFor(order)` in the server and shared copies, which `orders.test.js` still compares. Old orders get today's table. New orders:

| Status | Seller | Buyer |
|---|---|---|
| PENDING | nothing | nothing (they cancel the whole order) |
| PAID | SHIPPED, CANCELLED | CANCELLED |
| SHIPPED | DELIVERED, CANCELLED | nothing |

- `canCancel(item, actor, order)`, and `sellerActions(items)` reading `item.order`
- `visibleToSeller`: the condition "old, or paid" for an order

- [x] **Step 1: Write the failing tests.** A seller can't mark a new order Paid or ship it unpaid, by either route. An old order works as today. Sales, dashboard figures and recent orders leave out unpaid and expired orders. Support tickets, refund requests and warranty claims for an unpaid order are refused, and its warranties aren't listed. Delivered saves `deliveredAt`.
- [x] **Step 2:** Run the tests. The new ones fail.
- [x] **Step 3: Implement.** In this task, cancelling a paid item is still refused with "Refunds are not ready yet", so no money can be lost before Task 6.
- [x] **Step 4: Scenario script.** `buy()` pays through the test page. Scenarios about "Mark as paid" use an old order made directly in the test database.
- [x] **Step 5:** All three test suites pass. **Commit:** `feat: order rules for paid orders`

## Phase 2: Checkout screens

### Task 4: Web checkout and payment result

**Files:** Create `packages/shared/src/payments.js`, `apps/mobile/test/payments.test.js`, `apps/web/pages/payment.js`. Modify `apiClient.js`, `i18n`, `cart.js`, `orders.js`, `globals.css`.

**Produces:**
- `awaitingPayment(order)`, `minutesLeft(order, now)`
- `watchPayment(api, orderId, onChange)` → `stop()`. Asks every 3 seconds, ends on `PAID`, `CANCELLED` or `PROBLEM`, and continues after a network error.
- API calls `payOrder`, `paymentStatus`, `cancelOrder`

- [x] **Step 1: Write the failing tests** for the three functions: it stops after a final status and after `stop()`, never asks twice at once, and ignores an answer that arrives after `stop()`.
- [x] **Step 2: Checkout** has the KHQR and Card choice, KHQR first, and "Pay $45.00". It then goes to `payUrl`.
- [x] **Step 3: `/payment?order=…`** shows checking, received, declined, expired or a problem, with Try again, change method and Cancel order. The status is announced to screen readers.
- [x] **Step 4: Orders** shows "Waiting for payment", the time left, Pay now and Cancel order.
- [x] **Step 5: Add `PAYMENTS="test"`** to the owner's `backend/.env`, changing nothing else there.
- [x] **Step 6: Check in a browser** on the test database: pay, decline, try again, change method, Back from the payment page, refresh, expiry while waiting, and opening another buyer's order. Repeat in Khmer, dark mode and at phone width.
- [x] **Step 7:** Tests and build pass. **Commit:** `feat(web): pay by KHQR or card`

### Task 5: Mobile checkout and payment result

**Files:** Create `PaymentScreen.js`. Modify `CartScreen.js`, `OrdersScreen.js`, `BuyerTabs.js`, `services/checkout.js`, `package.json`, `app.json`.

- [x] **Step 1:** `npx expo install expo-web-browser` from `E:\Projects\ShopWithMe\apps\mobile`. Nothing else may change version.
- [x] **Step 2: Checkout** opens `payUrl` with `openBrowserAsync`, and PaymentScreen watches the payment, also after the browser closes and when the app returns to the front. On iPhone the browser closes by itself after payment. On Android the page says "You can return to the app".
- [x] **Step 3: Orders** works as on web.
- [x] **Step 4:** Tests pass and both bundles compile. **Commit:** `feat(mobile): pay by KHQR or card`
- [ ] **Step 5: The owner checks in Expo Go.**

## Phase 3: Refunds

### Task 6: Cancelled items and approved requests send money back

**Files:** Create `refunds.test.js`. Modify `refunds.js`, `orderStatus.js`, `refundController.js`, `payments.js`, `timer.js`, the web refund pages, `orders.js`, `OrderLine.js`, `RefundsScreen.js`, `i18n`.

**Produces:**
- Uses `createRefund` from Task 2 for cancelled items and approved requests.
- `sendRefund(id)`:
  1. Ask the provider for the refunded total. It must equal our `CONFIRMED` total for this payment. If not, and nothing is being sent, the refund becomes `FAILED`.
  2. Lock the payment. Stop if another refund for it is `SENDING`. Change `PENDING` to `SENDING` with `sentAt`.
  3. Send. `DONE` → `CONFIRMED`, `BUSY` → `PENDING`, `REFUSED` → `FAILED` with the reason, no answer → stays `SENDING`.
- `resolveSending(id)`, by the timer once `sentAt` is 2 minutes old: the provider's total includes it → `CONFIRMED`. The total is unchanged → `PENDING`. Anything else → `FAILED`.

- [x] **Step 1: Write the failing tests.**
  - Cancelling a paid or shipped item creates one refund for the full line, in the same transaction as the status and stock.
  - Approving a money request creates one refund for the approved amount, and the request shows Refund processing, then Refunded only after `CONFIRMED`. Replacement and repair create none.
  - The seller's existing "process" button sends one for an approved replacement or repair, at most once.
  - An old order never creates a refund transaction, and the seller is told it wasn't paid in the app.
  - Every result above, a lost answer with and without the refund done, two refunds for one payment, and a crash between steps 2 and 3.
  - A refund more than 30 days after payment goes straight to `FAILED` without being sent.
  - The buyer is told when the money is sent back, once.
- [x] **Step 2:** Run the tests. They fail.
- [x] **Step 3: Implement,** and remove the temporary refusal from Task 3. The refund is sent after the transaction, and the reply doesn't wait for it.
- [x] **Step 4: Screens:** the buyer sees "Refund on its way" or "Refunded" on the item. Replace the seller page's "payments are not connected" warning.
- [x] **Step 5:** Tests pass, and a browser check of cancel and approve. **Commit:** `feat: refunds send the money back`

## Phase 4: Seller earnings and the owner's page

### Task 7: Seller payout details

**Files:** Create `payoutController.js`, `payouts.test.js`, `apps/web/components/PayoutDetailsForm.js`, `apps/web/pages/seller/earnings.js`. Modify `sellerRoutes.js`, `upload.js`, `limits.js`, `SellerShell.js`, the web store setup, `apiClient.js`, `i18n`.

**Produces:** `GET` and `PUT /api/sellers/payout-details`, and `GET /api/sellers/payout-details/khqr`. PUT is a form with `method, accountName, bankName, accountNumber, currentPassword` and the file `khqr`.

- [x] **Step 1: Write the failing tests.** A wrong password returns 400 with `field: "currentPassword"` and is limited like changing a password. KHQR needs a picture the first time only. A file that isn't really JPEG, PNG or WebP is refused. The bank method needs both bank fields. Another seller, a buyer and `/uploads` never give the picture. A new picture replaces the old file only after the change is saved. The seller gets an alert, and an email when email is set up.
- [x] **Step 2:** Run the tests. They fail.
- [x] **Step 3: Implement.** Pictures go to `backend/private-uploads` under a random name.
- [x] **Step 4: Screens:** the form on the Earnings page, and after store setup with "You can do this later".
- [x] **Step 5:** Tests pass, and a browser check. **Commit:** `feat: sellers add a KHQR or bank account for payouts`

### Task 8: Earnings and the owner's Payments page

**Files:** Create `earnings.js`, `adminController.js`, `adminRoutes.js`, `backend/scripts/make-admin.js`, `apps/web/pages/admin/payments.js`. Modify `auth.js` (`requireAdmin`), `app.js`, `package.json`, `payouts.test.js`, `earnings.js` (web), `Layout.js`, `apiClient.js`, `i18n`.

**Produces:**
- `sellerEarnings(db, sellerId, now)` → `{ waitingMinor, readyMinor, paidOutMinor, items }`
  - Item earned = `(line − refunds) − commission on that rest`. Every refund transaction counts from the moment it is created, including `FAILED` and `MANUAL`, because the buyer is owed it.
  - Item owed = earned − its `PayoutItem` amounts.
  - Ready = delivered at least 7 days ago with no undecided refund request, or already paid out before.
- `POST /api/admin/payouts` with `{ sellerId, items, paidOutMinor, reference }`, as the page showed them, locks the seller and returns 409 if another payout was recorded since. Changed after the review: the owner sends the money first, so a changed amount must not stop the record.
- `POST /api/admin/payments/:id/done` marks a wrong amount as solved and cancels the order. Added after the review.
- `GET /api/admin/payments` → `{ toPay, attention }`, and the KHQR, retry and done routes from the design
- `npm run make-admin -- someone@example.com` in `backend`

- [x] **Step 1: Write the failing tests.** Earnings with 0% and 5% commission, a part refund, a cancelled item, a refund after payout, a negative total, an old order (nothing) and 6 days 23 hours after delivery. The same payout twice saves once. Buyers, sellers and logged-out visitors get 401 or 403 from every admin route, and `isAdmin` can't be set through sign-up, profile or store routes. Retry works only for `FAILED`. Done needs a reference, works only for `FAILED`, and marks the request Refunded. Admin actions are in the audit log.
- [x] **Step 2:** Run the tests. They fail.
- [x] **Step 3: Implement.** `requireAdmin` reads the database on each request.
- [x] **Step 4: Screens.** The owner's page shows the KHQR large enough to scan, the account name, when it changed (highlighted if under 7 days ago), the amount and Record payout. Payments with a wrong amount are listed for the owner to solve with ABA.
- [x] **Step 5:** Tests pass, and a browser check in both languages, dark mode and phone width. **Commit:** `feat: seller earnings and the owner's payments page`

## Phase 5: PayWay

### Task 9: The real payment company

**Files:** Create `payway.js`, `payway.test.js`. Modify `provider.js`, `paymentController.js`, `paymentRoutes.js`, `.env.example`.

**Produces:** the provider from Task 1 for PayWay, and `POST /api/payments/payway`. Settings: `PAYWAY_URL, PAYWAY_MERCHANT_ID, PAYWAY_API_KEY, PAYWAY_REFUND_KEY` (the RSA public key), and `API_PUBLIC_URL` for PayWay's messages.

| Action | PayWay (from its documents, 2026-12-09) |
|---|---|
| form | `/api/payment-gateway/v1/payments/purchase`, `payment_option` `cards` or `abapay_khqr`, `view_type=hosted_view`, `currency=USD`, `lifetime` in minutes |
| check | `check-transaction-2`, up to 7 days old. Older: `transaction-detail`, at most 10 a minute. `APPROVED` and `REFUNDED` both mean `PAID`. |
| close | `close-transaction`. "Not found" is fine. |
| refund | `/api/merchant-portal/merchant-access/online-transaction/refund`, RSA in blocks of 117 bytes. `PTL168` → `BUSY`. Listed refusals → `REFUSED`. Anything else → no answer. |

- [x] **Step 1: Write the failing tests** against a small local server: the signature order of the purchase form, every status, an amount with a discount (not the right amount), a riel payment, timeouts after 15 seconds, replies that aren't JSON, and unknown codes. For the message route: a right signature, a wrong one, a missing one, changed data, an unknown number, and that it only starts `settle` and saves nothing from the message.
- [x] **Step 2:** Run the tests. They fail. Implement, and they pass. **Commit:** `feat(api): ABA PayWay`
- [ ] **Step 3: Try the sandbox.** Needs the owner's sandbox keys, typed into `backend/.env` by the owner. Answer each question in "Not certain yet", pay by KHQR and card, close, expire and refund. Write the answers in this document.
- [ ] **Step 4:** Fix what differs from the documents, each with a test. Without keys, leave Steps 3 and 4 open, and say so in the README and the final message.

## Phase 6: Wrap-up

### Task 10: Scenarios, security check and documentation

**Files:** Modify `run-scenarios.js`, `TEST_SCENARIO_RESULTS.md`, `README.md`.

- [x] **Step 1: Scenarios** on `shopwithme_test`. The races run 10 rounds each.
  - PAY-01: pay, and the seller sees the order only then.
  - PAY-02: payment and expiry together. Either Paid with stock taken, or cancelled with stock returned and the money refunded.
  - PAY-03: payment and Cancel order together, with the same two outcomes.
  - PAY-04: two buyers, one last item: one payment page.
  - PAY-05: 20 confirmations at once: one seller alert.
  - PAY-06: both payments of a second try succeed: one is refunded.
  - PAY-07: the company is unreachable during expiry: stock stays reserved, then is solved.
  - PAY-08: five checkouts at once from one cart make one order, and a fourth unpaid order is refused.
  - REF-12: cancelled twice at once: one refund.
  - REF-13: a lost refund answer, both ways: the money is sent once.
  - REF-14: two refunds for one payment at once: both arrive, one after the other.
  - OUT-01: the same payout recorded 5 times at once is saved once.
  - OUT-02: a refund and a payout at the same moment: the next payout is right.
  - OUT-03: admin routes and KHQR pictures refuse everyone else.
- [x] **Step 2: Run all scenarios** and record the real results, including any failures.
- [x] **Step 3: Security check** of the new routes: access, the payment page's header, secrets in logs and replies, and test mode in production.
- [x] **Step 4: Update the README:** payment settings, test mode, the owner account, how payouts and failed refunds work, the new migration, and what must be done before real payments.
- [x] **Step 5: Final check.** All three test suites, the web build and both mobile bundles pass.
- [x] **Step 6: Commit:** `docs: v1.6 payments, with scenario results`
- [x] **Step 7: One separate reviewer** checks the whole branch with the Review Focus above. Fix what matters, each with a failing test first where one is possible.
- [ ] **Step 8: Ask the owner** to try it and approve the merge into `master`.
