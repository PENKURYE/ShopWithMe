# ShopWithMe v1.4: Orders That Can Be Delivered (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement the build tasks one by one. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Design approved by the owner on 2026-12-08, including the six choices at the end of the design. All tasks are built on `v1.4-order-delivery`. Still open: the owner's Expo Go checks (Task 5 Step 3, Task 6 Step 5) and merge approval.

**Goal:** A seller can get an order to the buyer, and both can see what is happening to it, on web and mobile.

**Why now:** Sellers can't see where to send an order today. That blocks every real sale, whichever payment method comes later.

## What changes for people

**Buyers can:**
- give a phone number with their delivery address
- see the status, courier and tracking number of each item
- cancel an item while it is still Pending
- get an in-app alert when items are shipped, delivered, or cancelled by the seller

**Sellers can:**
- see the delivery address and phone number for their orders
- get an in-app alert for a new order or a buyer cancellation
- mark their part of an order as paid, shipped or delivered in one tap
- do all of this on mobile as well as web

## Current problems

| Problem | Where |
|---|---|
| The seller's order list doesn't include the delivery address | `mySales` in `backend/src/controllers/orderController.js` |
| Addresses have no phone number | `Address` in `backend/prisma/schema.prisma` |
| Any status can change to any other, such as Delivered to Pending (scenario ORD-10) | `updateSaleStatus`, `updateOrderStatus` |
| Orders never create a notification | `orderController.js` |
| Mobile Sales is read-only and shows the whole order's status, not the seller's item status | `apps/mobile/src/screens/SalesScreen.js` |
| Mobile seller mode has no Notifications tab | `apps/mobile/src/navigation/SellerTabs.js` |
| Mobile Orders shows only a status, item count, total and date | `apps/mobile/src/screens/OrdersScreen.js` |

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| **A. Courier and tracking on each order item** | Small change that keeps today's per-item statuses. Can't split one item across two parcels. | **Chosen by the owner** |
| B. Separate parcel records | Supports split parcels, but adds steps to every sale. | Can be added later |
| C. One order per seller | Simpler statuses, but changes checkout and order history. | Not chosen |

## Order rules

### Who can change what

| From | Seller can change to | Buyer can change to |
|---|---|---|
| Pending | Paid, Shipped, Cancelled | Cancelled |
| Paid | Shipped, Cancelled | — |
| Shipped | Delivered, Cancelled (for example, a failed delivery) | — |
| Delivered | — (final) | — |
| Cancelled | — (final) | — |

- **Paid is optional.** It is a note by the seller that they received the money, not proof of payment. v1.6 replaces it with real payment handling.
- **Reopening a cancelled item is removed.** The buyer places a new order instead.
- **The whole order's status** is still the least advanced status among its non-cancelled items.

### One seller, several items

- **Mark paid**, **Ship** and **Mark delivered** apply to all of that seller's items in the order that are ready for that step. Other sellers' items never change.
- **Cancel** applies to one item at a time. A seller who can't supply one item cancels it, then ships the rest.

### Cancelling

- Stock goes back once, and only for products that track stock.
- **An item with an open or approved refund request can't be cancelled.** The message tells the user to deal with the refund first. Otherwise the same item could be both cancelled and refunded.
- **Ship skips an item with a refund request** until the seller decides it (added after the review, approved by the owner). If the request is rejected, the item can be shipped. If it is approved for the whole quantity, the item is never shipped; if for part of it, the rest can be.
- **A cancelled item can't be refunded or claimed under warranty**, and it no longer appears in the buyer's warranty list.
- **The buyer's order total leaves out cancelled items.** The original total stays in the database.

### Courier and tracking

- Both are optional text: courier up to 80 characters, tracking number up to 120.
- They are shown as plain text, not as links.
- The seller can correct them while the items are Shipped. This doesn't send another alert.

### Phone number and privacy

- Every new or edited address needs a phone number. It uses the same check as the store phone: 7 to 20 characters, using digits, spaces, `+`, `-` and parentheses.
- **Old addresses keep working.** If the chosen address has no phone, checkout asks for one and saves it to that address. Earlier orders using that address then show the phone too.
- A seller sees the address and phone only for orders that contain their items. The buyer's private address label, such as "Mom's house", is not shared.
- Old orders with no phone show "No phone number given".

## Alerts

| Event | Who is alerted | How many |
|---|---|---|
| Order placed | Each seller in the order | One per seller, not one per item |
| Buyer cancels an item | That item's seller | One |
| Seller ships | Buyer, with courier and tracking if given | One per Ship action |
| Seller marks delivered | Buyer | One per action |
| Seller cancels | Buyer | One per action |

An alert is saved together with the change it describes, so neither can exist without the other. Alert text is in English, like today's alerts.

**Opening an alert:** buyer alerts open Orders, and seller alerts open the seller's orders. The server marks them as `order` (buyer) or `sale` (seller) so the apps can tell them apart. On mobile, seller mode opens only `sale` alerts (to Sales), and buyer mode opens everything except `sale`. Any other alert is just marked as read, because its screen doesn't exist in that mode.

## Screens

### Seller orders (web Seller Center and mobile Sales)

One card per order, showing only this seller's items:

```
Order #3F2A91BC · 8 Dec 2026                 [Pending]

Shirt × 1        $12.00                       Cancel
Hat × 2          $18.00                       Cancel

Deliver to
Sok Dara · 012 345 678
12 Street 240, Phnom Penh, 12207, Cambodia

[ Mark paid ]   [ Ship ]
```

**Ship** opens a small form:

```
Courier (optional)          [                ]
Tracking number (optional)  [                ]
                        [ Back ]  [ Mark shipped ]
```

- Only allowed actions are shown. If items have different statuses, each item shows its own.
- The card's status covers this seller's items only, not the whole order.
- Cancel asks for confirmation and says that stock goes back right away.
- The web **Sales** page keeps its table and totals, but its status column becomes read-only. Changes are made on **Orders**.

### Buyer orders (web and mobile)

```
Ordered 8 Dec 2026                           [Pending]

Shirt × 1        $12.00     Shipped
  J&T Express · 8801234567
Mug × 1          $8.00      Pending           Cancel item

Delivering to: 12 Street 240, Phnom Penh …
Total $20.00
```

- Web keeps its "Request refund" and "Contact seller" links. Mobile keeps those under Profile.
- Mobile gets loading and error messages on Orders and Sales, which have none today.

### Other screens

- **Address forms** (web and mobile, Profile and Cart): a required phone field.
- **Mobile seller mode:** a Notifications tab with an unread badge, as in buyer mode.
- All new app text is in English and Khmer.

## Technical design

### Database

One additive PostgreSQL migration. Every column can be empty, so existing data is unaffected:

- `Address.phone`
- `OrderItem.courier`
- `OrderItem.trackingNumber`

The retained SQLite files are not updated, as in v1.3.

### API

| Route | Change |
|---|---|
| `POST /api/orders/checkout` | Accepts `phone` with `addressId`, used only if that address has none. Returns 400 with `field: "phone"` if there is still no phone. Alerts each seller. |
| `GET /api/orders/sales` | Adds the delivery address and phone, without the label. |
| `PUT /api/orders/:id/status` | **New meaning:** changes all of the caller's own items that are ready for the new status. Accepts `courier` and `trackingNumber` when shipping. Mixed-seller orders are no longer rejected. Doesn't accept Cancelled, which is per item. Returns 409 if none of the caller's items are ready. |
| `PUT /api/orders/sales/:id/status` | Still changes one item, now under the rules above. The apps use it to cancel. |
| `PUT /api/orders/:id/tracking` | **New.** Corrects courier and tracking on the caller's own Shipped items. |
| `PATCH /api/orders/items/:id/cancel` | **New.** Buyer cancels their own Pending item. |
| Address routes | Accept, check and return `phone`. |

Errors follow the current pattern: 400 for bad input, 404 for an order or item that isn't yours, and 409 for a change that isn't allowed or that someone else made first.

### Keeping data correct

- **One shared function** makes every status change: check the rule, update the item, return stock, update the order status, write the audit record and send the alert, all in one transaction.
- **Simultaneous changes:** the transaction locks the order first, and the item changes only if it still has the expected status. If a buyer cancels while the seller ships, one succeeds and the other gets a 409. Stock can't be returned twice.
- **Cancel and refund at the same time:** cancelling requires that nothing is reserved for a refund, and reserving a refund requires that the item isn't cancelled. Both are checked in the database update itself.
- **History:** each change is saved in the existing `AuditEvent` table. There is no history screen in v1.4.

### Shared app code

`packages/shared` gets the rules both apps need: grouping sales by order, which actions to show, and the total without cancelled items. The server keeps its own copy of the status rules and always has the final say. A test checks that the two copies match.

No new dependencies are needed.

## Not included

- Email and push alerts
- Live courier tracking and tracking links
- Shipping fees
- Split parcels
- Online payment, refunds and payouts (v1.6)
- Product editing on mobile (v1.7)
- Translated alert text

## Build order

Each phase leaves the app working:

1. **Server rules:** migration, status rules, buyer cancel, tracking, alerts and tests.
2. **Web:** phone field, seller order cards, buyer tracking and cancel, alert links.
3. **Mobile:** the same, plus the seller Notifications tab.
4. **Wrap-up:** update the README and test scenarios, then a full check of both apps.

Phone becomes required in the server and both apps together, so **v1.4 is merged as one release**, not phase by phase.

**Branch:** `v1.4-order-delivery`, from `master`. The owner approves before any merge.

## How we know it works

**Automated tests**
- Every allowed status change works, and every other one is rejected.
- A seller can't see or change another seller's items. A buyer can't cancel another buyer's item.
- Cancelling returns stock exactly once.
- Cancelling is blocked by an open refund, and refunds and warranty claims are blocked on cancelled items.
- Checkout alerts each seller once and asks for a missing phone number.
- All existing backend and mobile tests pass. The test that expects mixed-seller orders to be rejected changes to the new rule.

**Scenarios against the real test database**
- ORD-05 and ORD-10 to ORD-12 are updated and pass.
- New: buyer cancels while the seller ships, and cancel and refund at the same moment.

**By hand, on web and in Expo Go**
1. A buyer orders from two sellers.
2. Each seller gets an alert and sees the address, the phone and only their own items.
3. Seller A ships with a tracking number, and the buyer sees it and gets an alert.
4. The buyer cancels Seller B's Pending item. Its stock returns and the total goes down.
5. Repeat the main screens in Khmer and in dark mode.

## Six choices approved by the owner

1. An item with an open or approved refund request can't be cancelled.
2. Cancelled items lose their warranty and leave the buyer's total.
3. Sellers can correct a tracking number after shipping.
4. The web Sales page becomes view-only, and changes are made on Orders.
5. Mobile seller mode gets a Notifications tab.
6. A phone added at checkout is saved to the old address, so sellers on earlier orders using that address see it too. This is an exception to the v1.3 rule that an address used by an order never changes. It only fills in a missing phone; the address itself stays the same. The alternative is to save a new address, so only the new order has the phone.

---

# Build Tasks

**Architecture:** One server function makes every order status change inside a locked transaction. Both apps use the same small set of helpers in `packages/shared` to group sales and decide which buttons to show.

**Tech stack:** Express + Prisma 5 + PostgreSQL, Next.js 16 pages router, Expo SDK 58, `@shopwithme/shared` (CommonJS), `node --test`.

## Global Constraints

- No new dependencies.
- Statuses stay `PENDING`, `PAID`, `SHIPPED`, `DELIVERED`, `CANCELLED`.
- Courier: optional, up to 80 characters. Tracking number: optional, up to 120. Trim both; blank becomes `null`.
- Phone: reuse `isValidPhone` from `backend/src/utils/storeValidation.js`.
- Every new app text key goes in both `en.js` and `km.js`. Server messages and alerts stay in English.
- Web: follow `apps/web/AGENTS.md`. New colours must also work in dark mode (see `apps/web/scripts/dark-palette.js`).
- Expo: start from the uppercase path `E:\`.
- Work on `v1.4-order-delivery`. Don't merge or push without the owner's approval.
- Leave `swmRoadMap.md` out of these commits.

## Review Focus

1. **Buyer cancels while the seller ships:** exactly one succeeds, and stock matches the result. (Tasks 2 and 7)
2. **Buttons tapped twice:** the second request gets a 409, with no second alert or stock return. (Tasks 2 and 7)
3. **Old address with no phone:** checkout asks for one instead of failing with no way forward. (Tasks 1, 4 and 5)
4. **Seller's items at different statuses:** Ship skips cancelled and delivered items. (Tasks 2 and 3)
5. **Seller A's card in a mixed order:** shows Seller A's status, not the whole order's. (Task 3)

## File Map

| File | Purpose |
|---|---|
| `backend/prisma/schema.prisma` + one migration | Three new optional columns |
| `backend/src/utils/orderStatus.js` (new) | Status rules and the one function that changes status |
| `backend/src/controllers/orderController.js`, `routes/orderRoutes.js` | Checkout, sales, status, tracking and cancel routes |
| `backend/src/utils/addressValidation.js`, `controllers/addressController.js` | Phone |
| `backend/src/controllers/refundController.js`, `warrantyController.js` | Block cancelled items |
| `backend/test/order-delivery.test.js` (new) | Server tests for v1.4 |
| `packages/shared/src/orders.js` (new) | Helpers for both apps |
| `apps/web/components/SellerOrderCards.js` (new) | Web seller order cards |
| `apps/mobile/src/screens/SalesScreen.js`, `OrdersScreen.js` | Mobile seller and buyer orders |

---

## Phase 1: Server

### Task 1: Phone numbers and delivery details

**Files:** Modify the schema, `addressValidation.js`, `addressController.js`, `orderController.js` (`checkout`, `myAddresses`, `mySales`), `backend/test/{validation,addresses-and-store,current-findings}.test.js`. Create the migration and `backend/test/order-delivery.test.js`.

**Produces:**
- Columns `Address.phone String?`, `OrderItem.courier String?`, `OrderItem.trackingNumber String?`
- `validateShippingAddress(input)` requires `phone` and returns it in `address`
- `POST /orders/checkout` accepts `{ addressId, phone? }` or `{ shippingAddress }`
- Each item from `GET /orders/sales` has `order.address: { line1, line2, city, state, country, zip, phone }`

- [x] **Step 1: Write the failing tests.** Copy the `loadWithMocks` / `response` pattern from `current-findings.test.js`.
  - `address validation requires a valid phone`: missing and `'abc'` return `field === 'phone'`; `' 012 345 678 '` returns `'012 345 678'`.
  - `checkout asks for a phone when the saved address has none`: 400, `body.field === 'phone'`, and no transaction runs.
  - `checkout fills in only a missing phone`: with no saved phone, the address gets the new one. With a saved phone, the sent one is ignored.
  - `checkout alerts each seller once`: three items from two sellers create exactly two notifications, both with `type 'NEW_ORDER'`, `resourceType 'sale'` and `resourceId` set to the order id.
  - `sales include the delivery address without its label`: check the Prisma `select` has `phone: true` and no `label`.
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Add the columns.** Stop the backend dev server first, because Windows locks the Prisma client. From `backend/`, run `npx prisma migrate dev --name order_delivery`. The SQL must contain only three `ADD COLUMN` changes. If Prisma offers to reset the database, stop and ask the owner.
- [x] **Step 4: Implement.**
  - Add `phone` to both address field lists (`addressFields` and `myAddresses`).
  - Save a checkout phone inside the checkout transaction, using `updateMany` with `phone: null` in its `where`.
  - Create alerts with `notify` in the same transaction. Title: `New order`. Body: the seller's item titles and quantities, such as `Shirt × 1, Hat × 2`.
- [x] **Step 5:** Add a phone to the existing address test data. `npm --prefix backend test` passes.
- [x] **Step 6: Commit:** `feat(api): delivery phone, seller delivery details and new order alerts`

### Task 2: Order rules, tracking and cancelling

**Files:** Create `backend/src/utils/orderStatus.js`. Modify `orderController.js`, `orderRoutes.js`, `refundController.js` (`requestRefund`), `warrantyController.js` (`listMyWarranties`, `submitClaim`), `packages/shared/src/apiClient.js`, `backend/test/{order-delivery,current-findings}.test.js`.

**Produces, in `orderStatus.js`:**
- `TRANSITIONS`:

```js
{
  seller: { PENDING: ['PAID', 'SHIPPED', 'CANCELLED'], PAID: ['SHIPPED', 'CANCELLED'], SHIPPED: ['DELIVERED', 'CANCELLED'], DELIVERED: [], CANCELLED: [] },
  buyer: { PENDING: ['CANCELLED'], PAID: [], SHIPPED: [], DELIVERED: [], CANCELLED: [] },
}
```

- `parseShipment(body)` → `{ data: { courier, trackingNumber } }` or `{ error, field }`
- `deriveOrderStatus(statuses)`, moved from `orderController.js`, which still exports it
- `changeItemStatus(tx, { orderId, where, actor, actorId, status, shipment })` → `{ items, order }`, where `actor` is `'seller'` or `'buyer'` and `where` limits the items

**Produces, in the API client:**
- `updateOrderStatus(id, status, shipment)` → `PUT /orders/:id/status` with `{ status, ...shipment }`
- `updateSaleStatus(id, status)`, unchanged
- `updateTracking(orderId, shipment)` → `PUT /orders/:id/tracking`
- `cancelOrderItem(itemId)` → `PATCH /orders/items/:id/cancel`

**How `changeItemStatus` works, in this order:**
1. Lock the order: `SELECT id FROM "Order" WHERE id = … FOR NO KEY UPDATE`, using `tx.$queryRaw` with a parameter.
2. Read the items matching `orderId` and `where`, with their product and the order's `buyerId`. No items: 404.
3. Keep the items allowed to move to `status` for this actor. None left: 409.
4. Update each one with `updateMany`, where `status` is still the status just read. For `CANCELLED`, also require `refundReservedQuantity: 0`. If nothing was updated, throw a 409, which undoes everything. For a refund, the message is `This item has a refund request. Resolve the refund first.`
5. On cancel, return stock for products that track it.
6. Write one `audit` record per item (`entityType 'ORDER_ITEM'`, `action 'STATUS_CHANGED'`).
7. Update the order's status.
8. Send one alert per action:

| Change | To | type | resourceType | Title |
|---|---|---|---|---|
| Seller: Shipped | Buyer | `ORDER_SHIPPED` | `order` | `Your order has shipped` |
| Seller: Delivered | Buyer | `ORDER_DELIVERED` | `order` | `Your order was delivered` |
| Seller: Cancelled | Buyer | `ORDER_ITEM_CANCELLED` | `order` | `The seller cancelled an item` |
| Buyer: Cancelled | Seller | `SALE_ITEM_CANCELLED` | `sale` | `A buyer cancelled an item` |

The body lists the item titles. A shipped alert adds `Courier: …` and `Tracking: …` when given. `resourceId` is the order id. Paid sends no alert.

- [x] **Step 1: Write the failing tests** in `order-delivery.test.js`.
  - `only the approved status changes are allowed`: loop through all 5 × 5 pairs for both actors and compare with `TRANSITIONS`. Rejected pairs return 409 and write nothing.
  - `shipping changes only the caller's ready items`: Seller A has Pending, Paid and Cancelled items, and Seller B has one Pending. Only A's first two become Shipped, with the same courier and tracking number. The buyer gets one alert.
  - `cancelling returns stock once`: the second cancel returns 409 and stock goes up only once. A product that doesn't track stock is unchanged.
  - `a lost race changes nothing`: when `updateMany` returns `{ count: 0 }`, the result is 409 with no stock, audit or alert writes.
  - `an item with a refund request cannot be cancelled`, by seller or buyer: 409.
  - `a buyer can cancel only their own pending item`: another buyer gets 404, and a Paid item returns 409.
  - `tracking can be corrected only while shipped`: no alert is sent. With no Shipped items, 409.
  - `shipment text is trimmed and limited`: 81-character courier and 121-character tracking number return 400 with the field name.
  - `cancelled items cannot be refunded or claimed under warranty`: the refund `updateMany` has `status: { not: 'CANCELLED' }`, the claim returns 409, and the warranty list leaves them out.
  - `the order route does not accept CANCELLED or PENDING`: 400.
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Implement.** The routes only check input, find the order and call `changeItemStatus`. Put `where: { sellerId }` or `where: { id, order: { buyerId } }` in the query itself, so someone else's items are never loaded.
- [x] **Step 4: Update two old tests** in `current-findings.test.js`. The mixed-seller order test now expects only the caller's items to change instead of a 403. The per-item test's mock gets `$queryRaw`, `updateMany`, `auditEvent` and `notification`.
- [x] **Step 5:** `npm --prefix backend test` passes.
- [x] **Step 6: Commit:** `feat(api): order status rules, tracking and buyer cancellation`

### Task 3: Shared order helpers and wording

**Files:** Create `packages/shared/src/orders.js`, `apps/mobile/test/orders.test.js`. Modify `packages/shared/src/index.js`, `i18n/en.js`, `i18n/km.js`.

**Produces:**
- `ORDER_TRANSITIONS`, the same value as the server's `TRANSITIONS`
- `groupSales(items)` → `[{ orderId, createdAt, buyer, address, status, items }]`, keeping the API's newest-first order. `status` covers only these items.
- `sellerActions(items)` → the available ones of `['PAID', 'SHIPPED', 'DELIVERED']`, in that order. Items with `shippingHeld` (set by `mySales`) don't count for `SHIPPED`.
- `canCancel(item, actor)` → boolean. False when `refundReservedQuantity > 0`.
- `activeTotal(items)` → number, leaving out cancelled items
- `formatAddress(address)` → one line: line1, line2, city, state, zip, country

- [x] **Step 1: Write the failing tests.**
  - `the apps and the server use the same status rules`: `deepEqual` with `backend/src/utils/orderStatus.js`. That file must not load Prisma, so this test needs no database.
  - `groupSales uses only the seller's own item statuses`: parent order Pending and the seller's item Shipped gives `SHIPPED`.
  - `sellerActions`: Pending gives `['PAID', 'SHIPPED']`; Shipped + Cancelled gives `['DELIVERED']`; Pending + Shipped gives all three; Delivered gives `[]`.
  - `canCancel`: a buyer can cancel Pending but not Paid; a seller can cancel Shipped; nobody can with a refund reserved.
  - `activeTotal`: 12.00 × 1, 9.00 × 2 and a cancelled 8.00 gives 30. All cancelled gives 0.
  - `every v1.4 key has a Khmer translation`: the new keys below exist in `km.js`.
- [x] **Step 2:** Run `npm --prefix apps/mobile test`. The new tests fail.
- [x] **Step 3: Implement,** and add these keys in English and Khmer:

| Key | English |
|---|---|
| `address.phone` | Phone number |
| `cart.phoneNeeded` | Add a phone number so the courier can reach you. |
| `delivery.deliverTo` | Deliver to |
| `delivery.noPhone` | No phone number given |
| `delivery.markPaid` | Mark paid |
| `delivery.ship` | Ship |
| `delivery.markShipped` | Mark shipped |
| `delivery.markDelivered` | Mark delivered |
| `delivery.courier` | Courier (optional) |
| `delivery.tracking` | Tracking number (optional) |
| `delivery.editTracking` | Edit tracking |
| `delivery.saveTracking` | Save tracking |
| `delivery.back` | Back |
| `delivery.cancelItem` | Cancel item |
| `delivery.cancelSellerConfirm` | Cancel {title}? Its stock goes back right away. This can't be undone. |
| `delivery.cancelBuyerConfirm` | Cancel {title}? This can't be undone. |
| `delivery.keepItem` | Keep item |
| `delivery.updateError` | Could not update this order. |

  Change `notifications.caughtUpHint` and `notifications.caughtUpHintShort` to mention order updates too.
- [x] **Step 4:** `npm --prefix apps/mobile test` passes.
- [x] **Step 5: Commit:** `feat(shared): order helpers and delivery wording`

---

## Phase 2: Web

### Task 4: Web buyer and seller screens

**Files:** Create `apps/web/components/SellerOrderCards.js`. Modify `pages/{profile,cart,orders,notifications}.js`, `pages/seller/orders.js`, `components/SellerOrdersTable.js`, `styles/globals.css` (all under `apps/web`).

**Uses:** the Task 2 API client methods and the Task 3 helpers.

- [x] **Step 1: Address forms.** Add a required phone field (`type="tel"`, `autoComplete="tel"`, max 20) to Profile and to the new address form in Cart. In Cart, choosing a saved address with no phone shows `cart.phoneNeeded` and a required phone field, sent as `{ addressId, phone }`. Clear that field when the buyer picks another address.
- [x] **Step 2: Seller order cards,** following the sketch in the design. The Ship form opens inside the card, not in a pop-up. Edit tracking uses the same form, filled in, while items are Shipped. Cancel uses `window.confirm`, like Profile. Disable a card's buttons while it is saving, and after every success or 409 reload the list with `api.mySales()`.
- [x] **Step 3: Sales page.** `pages/seller/orders.js` uses the new cards. `SellerOrdersTable` is then used only by Sales, so remove its status menu, its `changeStatus` function and the `salesMode` option, and show the status as text.
- [x] **Step 4: Buyer orders.** Show each item's status, courier and tracking number, a Cancel item button when `canCancel(item, 'buyer')`, and `activeTotal` as the total. Reload after cancelling.
- [x] **Step 5: Alert links.** In `notifications.js`, `order` opens `/orders` and `sale` opens `/seller/orders`.
- [x] **Step 6: Check.** `npm --prefix apps/web run build` passes. In the browser, run the design's "By hand" steps 1 to 5 at desktop and phone width, plus:
  - an old address with no phone at checkout
  - the same order open in two tabs: cancel in one, then ship in the other, which shows the error and reloads
  - no console errors
- [x] **Step 7: Commit:** `feat(web): order delivery, tracking and cancellation`

---

## Phase 3: Mobile

### Task 5: Mobile buyer screens

**Files:** Modify `ProfileScreen.js`, `CartScreen.js`, `OrdersScreen.js` in `apps/mobile/src/screens`.

- [x] **Step 1: Address forms.** Same behaviour as Task 4 Step 1, with `keyboardType="phone-pad"`.
- [x] **Step 2: Orders.** Same item details, cancel rule and total as web, using `GlassCard`, `StatusPill`, `Button` and `Notice`. Cancel asks with `Alert.alert`. Tracking text is `selectable`. Add loading and error messages, and show the empty message only after a successful load.
- [ ] **Step 3: Check in Expo Go:** order with a new address, order with an old address that has no phone, cancel an item, and view an order with tracking.
- [x] **Step 4: Commit:** `feat(mobile): buyer delivery phone, tracking and cancellation`

### Task 6: Mobile seller screens and alerts

**Files:** Modify `screens/SalesScreen.js`, `screens/NotificationsScreen.js`, `navigation/SellerTabs.js`, `navigation/BuyerTabs.js`, `services/orderSupport.js` (all under `apps/mobile/src`) and `apps/mobile/test/orderSupport.test.js`. Create `apps/mobile/src/navigation/useUnreadCount.js`.

**Produces:**
- `notificationTarget(notification, mode = 'buyer')`
- `useUnreadCount()` → `{ unreadCount, refreshUnread }`, moved out of `BuyerTabs` so both tab bars use it

- [x] **Step 1: Write the failing test** `notificationTarget opens only screens that exist in the current mode`:
  - `order` in buyer mode: `{ screen: 'Orders' }`
  - `sale` in seller mode: `{ screen: 'Sales' }`
  - `sale` in buyer mode: `null`
  - `order`, `refundRequest`, `warrantyClaim` and `supportTicket` in seller mode: `null`
- [x] **Step 2:** Implement it, pass `mode` from `useAuth()` in `NotificationsScreen`, and run `npm --prefix apps/mobile test` until it passes.
- [x] **Step 3: Sales.** Same cards, actions and reload rule as web, with the Ship form inside the card. The keyboard must not cover the form. Add loading and error messages.
- [x] **Step 4: Notifications tab** in seller mode, before Profile, with the same icon and badge as buyer mode.
- [ ] **Step 5: Check in Expo Go,** in English and Khmer, light and dark: get a new order alert, open it, ship with tracking, correct the tracking, mark delivered, and cancel an item. All five tab labels must fit in Khmer.
- [x] **Step 6: Commit:** `feat(mobile): seller order updates and notifications`

---

## Phase 4: Wrap-up

### Task 7: Real-database scenarios and documentation

**Files:** Modify `backend/scenarios/run-scenarios.js`, `TEST_SCENARIO_RESULTS.md`, `README.md`.

- [x] **Step 1: Update scenarios.**
  - Add a phone to the shared `addr`.
  - ORD-05: an order-level update on a mixed order changes only the caller's items.
  - ORD-08: use a fresh order, because a Delivered item can no longer be cancelled.
  - ORD-10: ship, then deliver, then try Pending. Expect 409 and the item still Delivered.
  - ORD-11: the buyer cancels a Pending item and stock returns.
  - ORD-12: the buyer can't cancel a Shipped item: 409.
  - Check the other sections for status changes that skip a step, and fix them the same way.
- [x] **Step 2: Add race scenarios,** 10 rounds each with `Promise.all`, like REF-13:
  - ORD-13, buyer cancels while the seller ships: exactly one 200, and stock matches the winner.
  - ORD-14, the same cancel sent twice: one 200, one 409, and stock returns once.
  - ORD-15, cancel and refund request together: never both a Cancelled item and an active refund.
- [x] **Step 3: Run them** on the separate `shopwithme_test` database, after applying the migration there with `npx prisma migrate deploy`. Follow the steps at the top of `TEST_SCENARIO_RESULTS.md`. Never use the dev database. Record the real results, including any failures.
- [x] **Step 4: Update the README:** delivery phone, order rules, tracking, cancellation, order alerts and the new migration. Describe the missing-phone exception to the address rule. Remove the outdated lines about no mobile support screens, no address phone, no order tracking and mixed-seller rejection.
- [x] **Step 5: Final check.** `npm --prefix backend test`, `npm --prefix apps/mobile test` and `npm --prefix apps/web run build` all pass.
- [x] **Step 6: Commit:** `docs: v1.4 order delivery and scenario results`
- [ ] **Step 7: Ask the owner** to try it and approve the merge into `master`.
