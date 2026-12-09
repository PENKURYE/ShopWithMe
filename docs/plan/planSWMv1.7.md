# ShopWithMe v1.7: Order History and a Tracking Link for Buyers (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved by the owner on 2026-12-09 with the recommended decisions D1 to D3. Built on 2026-12-10 on the branch `v1.7-order-history` in Tasks 1 to 6, reviewed, and fixed after review. The owner approved the merge on 2026-12-10. Merged into `master`.

**Goal:** A buyer can see when each part of their order was placed, paid, shipped, delivered or cancelled, and who did it, and can open the courier's tracking page from the order.

**Why now:** This is the last open item of roadmap Phase 3, and the only launch work that needs nothing from outside (PayWay keys, a host or a policy decision). Today buyers see only the current status, courier and tracking number.

**Architecture:** The history is already recorded. Every item status change writes an `AuditEvent` (`backend/src/utils/orderStatus.js:125`), and payment, expiry and unpaid cancellation write one for the order (`backend/src/payments/payments.js:56,165`). `GET /orders/mine` reads those events with one extra query and returns a short `history` per order. The tracking link is a new optional field that the seller fills in next to the courier and tracking number. A shared helper turns both into display rows for web and mobile.

**Tech Stack:** Express + Prisma (PostgreSQL), Next.js web, Expo 58 / React Native 0.88, `@shopwithme/shared` (CommonJS), `node --test`.

**Spec:** This file.

## What changes for people

Buyers, on web and mobile:
- see **Order history** under each order, closed until they open it. The oldest event comes first, for example: *Order placed · Paid · Shipped: Shirt, Hat · Delivered: Shirt, Hat*, each with its date and time
- see who cancelled: *Cancelled by you*, *Cancelled by the seller*, or *Cancelled: not paid in time*
- tap **Track on jtexpress.com.kh** (the link's own site name) next to the courier and tracking number

Sellers, on web and mobile:
- can paste a **Tracking link (optional)** when they ship, and correct it later, the same way as the courier and tracking number

## Rules

**History events.** Built from the order and its audit events. Nothing new is recorded.

| Source | Event | By |
|---|---|---|
| `order.createdAt` | `PLACED` | `you` |
| `AuditEvent` ORDER, action `PAID` | `PAID` | `system` |
| `AuditEvent` ORDER, action `EXPIRED` | `EXPIRED` | `system` |
| `AuditEvent` ORDER, action `CANCELLED_UNPAID` | `CANCELLED` | `you` |
| `AuditEvent` ORDER_ITEM, action `STATUS_CHANGED` | its `toStatus` (`PAID`, `SHIPPED`, `DELIVERED`, `CANCELLED`) | `you` if the actor is the buyer, `system` if there's no actor, else `seller` |

- Events of the same kind, by the same party, less than 5 seconds apart, become one row listing all their items. A seller who ships three items at once makes one row.
- Rows are oldest first. Order-level events have no items.
- Nothing else from the audit table reaches the buyer: no actor ids, no `details`.
- Orders from before item changes were recorded just show fewer rows. Times are never guessed.

**Tracking link.**
- Optional. Must be at most 500 characters, start with `https://`, and have a host name with a dot and no `user@` part (that would let `https://aba.com.kh@evil.example` look like ABA). A blank one is stored as empty.
- The server checks this when shipping and when correcting tracking (`parseShipment`). The apps show a link only if `trackingHost(url)` finds a host, so a bad stored value is never a link.
- Web opens it in a new tab with `rel="noopener noreferrer nofollow"`. Mobile opens it with `expo-web-browser`, already installed in v1.6.
- The shipping alert to the buyer doesn't change.
- A correction that leaves out `trackingUrl` clears it, as it already does for the courier and tracking number. Both seller forms always send all three fields, so this only matters between Task 1 and Task 5.

## Not included

- Recording or showing corrections to the courier, tracking number or link.
- Refund and warranty steps in the history. The item already shows its refund state.
- A list of known couriers with ready-made links (see D1).
- History for sellers. They see each item's current status, as now.

## Decisions for the owner

- **D1: Tracking link.** Recommended: the seller pastes the courier's link, and the buyer sees which site it opens. Alternative: a list of couriers the app knows, which builds the link from the tracking number. It's tidier for buyers, but someone must keep each courier's address up to date, and couriers not on the list get no link.
- **D2: Where the history shows.** Recommended: closed **Order history** section under each order in the existing order list, on web and mobile. Alternative: a separate order page with the history always open. That's more screens to build and doesn't give buyers anything extra.
- **D3: Branch** `v1.7-order-history`, merged into `master` as `Merge v1.7: order history and tracking links for buyers`.

# Build Tasks

## Global Constraints

- One database change: `OrderItem.trackingUrl String?`, in migration `backend/prisma/migrations/20261212090000_tracking_link`. No new packages.
- Every new piece of text goes through `t()`, with a key in both `packages/shared/src/i18n/en.js` and `km.js`. The Khmer text is written in the same plain style as the existing `delivery.*` and `orders.*` keys.
- Mobile uses `useThemedStyles(createStyles)` and the house components, so dark mode and Khmer work. Web uses the existing `order-*` classes and adds new ones in the same stylesheet.
- Dates use the locale's formatting already used on the orders pages.
- Start Expo from `E:\` (upper case), or `@shopwithme/shared` won't resolve.

## Review Focus

1. **A seller types a link that isn't a real web address** (`javascript:alert(1)`, `http://…`, `https://aba.com.kh@evil.example`, 501 characters). Expect a 400 with `field: 'trackingUrl'`, and nothing saved. Owned by Task 1.
2. **One seller ships two items in one go, while another seller in the same order ships later.** Expect two Shipped rows, each with its own items and time. Owned by Task 2.
3. **A buyer's history leaks another order's events** because the audit query isn't limited to that buyer's order and item ids. Expect each order's history to hold only its own events. Owned by Task 2.
4. **An order with no audit events** (old, or unpaid). Expect just *Order placed*, and no error. Owned by Task 2.
5. **Long Khmer labels, dark mode and a long tracking link** on a phone-width card. Expect nothing cut off and the link text short (the host only). Checked by hand in Task 5.

## File Map

| File | Task | Change |
|---|---|---|
| `backend/prisma/schema.prisma`, new migration | 1 | `trackingUrl` on `OrderItem`. |
| `backend/src/utils/orderStatus.js` | 1 | `parseShipment` accepts `trackingUrl`. |
| `backend/test/order-delivery.test.js` | 1, 2 | New tests. |
| `backend/src/utils/orderHistory.js` | 2 | New. `orderHistory(order, events)`. |
| `backend/src/controllers/orderController.js` | 2 | `myOrders` adds `history`. |
| `packages/shared/src/orders.js` | 3 | `trackingHost`, `historyLines`. |
| `apps/mobile/test/orders.test.js` | 3 | New tests. |
| `packages/shared/src/i18n/{en,km}.js` | 3 | New keys. |
| `apps/web/components/{OrderTracking,SellerOrderCards,OrderHistory}.js`, `apps/web/pages/orders.js`, web stylesheet | 4 | Link, seller field, history. |
| `apps/mobile/src/components/{OrderLine,OrderHistory}.js`, `apps/mobile/src/screens/{OrdersScreen,SalesScreen}.js` | 5 | Same on mobile. |
| `PHASE5_COMPLETION_SUMMARY.md`, `swmRoadMap.md`, this plan | 6 | Results. |

## Task 1: Tracking link on the server

**Files:**
- Modify: `backend/prisma/schema.prisma` (`OrderItem`, after `trackingNumber`), `backend/src/utils/orderStatus.js` (`parseShipment`)
- Create: `backend/prisma/migrations/20261212090000_tracking_link/migration.sql`
- Test: `backend/test/order-delivery.test.js`

**Interfaces:**
- Produces: `OrderItem.trackingUrl: string | null`. `parseShipment(body)` now returns `data` with `courier`, `trackingNumber` and `trackingUrl`, or `{ error, field: 'trackingUrl' }`. `changeItemStatus` and `updateTracking` already pass `data` through, so they need no change.

- [x] **Step 1: Write the failing test** next to `shipment text is trimmed and limited`

```js
test('a tracking link must be a plain https address', () => {
  assert.equal(parseShipment({ trackingUrl: ' https://jtexpress.com.kh/track?no=1 ' }).data.trackingUrl, 'https://jtexpress.com.kh/track?no=1');
  assert.equal(parseShipment({ trackingUrl: '  ' }).data.trackingUrl, null);
  for (const bad of ['javascript:alert(1)', 'http://jtexpress.com.kh', 'https://aba.com.kh@evil.example/x', 'https://localhost/x', `https://a.com/${'x'.repeat(490)}`, 42]) {
    assert.equal(parseShipment({ trackingUrl: bad }).field, 'trackingUrl', String(bad));
  }
});

test('shipping and correcting tracking save the link', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PAID']); // same setup as 'tracking can be corrected only while shipped'
  const { updateSaleStatus, updateTracking } = controller(t, db);
  await call(updateSaleStatus, { ...sellerA, params: { id: 'Shirt' }, body: { status: 'SHIPPED', trackingUrl: 'https://a.com/1' } });
  assert.equal(db.store.orderItem[0].trackingUrl, 'https://a.com/1');
  await call(updateTracking, { ...sellerA, params: { id: 'order-1' }, body: { trackingUrl: 'https://a.com/2' } });
  assert.equal(db.store.orderItem[0].trackingUrl, 'https://a.com/2');
  const res = await call(updateTracking, { ...sellerA, params: { id: 'order-1' }, body: { trackingUrl: 'http://a.com/3' } });
  assert.equal(res.statusCode, 400);
  assert.equal(db.store.orderItem[0].trackingUrl, 'https://a.com/2');
});
```

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the two new tests to fail.
- [x] **Step 3:** Add the column and migration (`ALTER TABLE "OrderItem" ADD COLUMN "trackingUrl" TEXT;`). In `parseShipment`, keep the loop for the two text fields and check `trackingUrl` after it: text, trimmed, blank becomes `null`, at most 500 characters, then `new URL()` must succeed with `protocol === 'https:'`, empty `username` and `password`, and a `hostname` containing a dot. Errors: `Tracking link must be text`, `Tracking link must be 500 characters or fewer`, `Tracking link must be a web address starting with https://`.
- [x] **Step 4:** Run `npm --prefix backend test` and `npx --prefix backend prisma validate`. Expect all to pass.
- [x] **Step 5: Apply the migration,** as in v1.6 Task 4 Step 3. First check that nothing listens on port 4000 and no Node process uses `backend/generated/postgres-client`, because Windows locks that file. If something does, ask the owner to stop it. Run `npx prisma migrate deploy` on `shopwithme` and on `shopwithme_test`, then `npx prisma generate`. The migration only adds one empty column. Without this the tests still pass (they use `fakeDb`), but the real server refuses `trackingUrl`.
- [x] **Step 6: Commit** `feat(api): sellers can add a tracking link`

## Task 2: Order history on the server

**Files:**
- Create: `backend/src/utils/orderHistory.js`
- Modify: `backend/src/controllers/orderController.js` (`myOrders`)
- Test: `backend/test/order-delivery.test.js`

**Interfaces:**
- Consumes: `AuditEvent` rows as written today (see **Rules**).
- Produces: `orderHistory(order, events) → Array<{ at: Date, event: 'PLACED'|'PAID'|'SHIPPED'|'DELIVERED'|'CANCELLED'|'EXPIRED', by: 'you'|'seller'|'system', itemIds: string[] }>`. `order` needs `id`, `buyerId`, `createdAt` and `items[].id`. `events` may hold other orders' events, which it ignores. Each order in `GET /orders/mine` gets `history` from this.

- [x] **Step 1: Write the failing tests**

```js
test('order history lists events oldest first and groups one change to several items', () => {
  const at = (minute, second = 0) => new Date(Date.UTC(2026, 11, 12, 9, minute, second));
  const order = { id: 'order-1', buyerId: 'buyer-1', createdAt: at(0), items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  const item = (entityId, toStatus, actorId, createdAt) => ({ entityType: 'ORDER_ITEM', entityId, action: 'STATUS_CHANGED', toStatus, actorId, createdAt });
  const events = [
    item('c', 'SHIPPED', 'seller-b', at(5)),
    { entityType: 'ORDER', entityId: 'order-1', action: 'PAID', actorId: null, createdAt: at(1) },
    item('a', 'SHIPPED', 'seller-a', at(4)),
    item('b', 'SHIPPED', 'seller-a', at(4, 2)),
    item('a', 'CANCELLED', 'buyer-1', at(6)),
    item('x', 'SHIPPED', 'seller-a', at(4)), // another order's item
  ];
  assert.deepEqual(orderHistory(order, events), [
    { at: at(0), event: 'PLACED', by: 'you', itemIds: [] },
    { at: at(1), event: 'PAID', by: 'system', itemIds: [] },
    { at: at(4), event: 'SHIPPED', by: 'seller', itemIds: ['a', 'b'] },
    { at: at(5), event: 'SHIPPED', by: 'seller', itemIds: ['c'] },
    { at: at(6), event: 'CANCELLED', by: 'you', itemIds: ['a'] },
  ]);
});

test('order history of an order with no events, and of unpaid ones', () => {
  const placed = new Date(Date.UTC(2026, 11, 12, 9));
  const later = new Date(Date.UTC(2026, 11, 12, 9, 30));
  const order = { id: 'order-1', buyerId: 'buyer-1', createdAt: placed, items: [{ id: 'a' }] };
  const orderEvent = (action, actorId) => [{ entityType: 'ORDER', entityId: 'order-1', action, actorId, createdAt: later }];
  assert.deepEqual(orderHistory(order, []), [{ at: placed, event: 'PLACED', by: 'you', itemIds: [] }]);
  assert.deepEqual(orderHistory(order, orderEvent('EXPIRED', null))[1], { at: later, event: 'EXPIRED', by: 'system', itemIds: [] });
  assert.deepEqual(orderHistory(order, orderEvent('CANCELLED_UNPAID', 'buyer-1'))[1], { at: later, event: 'CANCELLED', by: 'you', itemIds: [] });
});

test('my orders include their history and read only their own events', async (t) => {
  const at = new Date(Date.UTC(2026, 11, 12, 9));
  const db = fakeDb({
    order: [{ id: 'order-1', buyerId: 'buyer-1', createdAt: at }, { id: 'order-2', buyerId: 'buyer-2', createdAt: at }],
    product: [product('Shirt', 'seller-a'), product('Mug', 'seller-a')],
    orderItem: [
      { id: 'a', orderId: 'order-1', productId: 'Shirt', sellerId: 'seller-a', quantity: 1, unitPrice: '5.00', status: 'SHIPPED' },
      { id: 'z', orderId: 'order-2', productId: 'Mug', sellerId: 'seller-a', quantity: 1, unitPrice: '5.00', status: 'SHIPPED' },
    ],
    auditEvent: [
      { entityType: 'ORDER', entityId: 'order-1', action: 'PAID', actorId: null, createdAt: at },
      { entityType: 'ORDER_ITEM', entityId: 'a', action: 'STATUS_CHANGED', toStatus: 'SHIPPED', actorId: 'seller-a', createdAt: at },
      { entityType: 'ORDER', entityId: 'order-2', action: 'PAID', actorId: null, createdAt: at },
      { entityType: 'ORDER_ITEM', entityId: 'z', action: 'STATUS_CHANGED', toStatus: 'SHIPPED', actorId: 'seller-a', createdAt: at },
    ],
  });
  const { myOrders } = load(t, 'controllers/orderController.js', db);
  const res = await call(myOrders, buyer);
  assert.equal(res.body.orders.length, 1);
  assert.deepEqual(res.body.orders[0].history.map(({ event, itemIds }) => [event, itemIds]), [['PLACED', []], ['PAID', []], ['SHIPPED', ['a']]]);
  const auditQuery = db.queries.find((query) => query.name === 'auditEvent');
  assert.ok(!JSON.stringify(auditQuery.args.where).includes('order-2') && !JSON.stringify(auditQuery.args.where).includes('"z"'));
});
```

`a` and `b` are 2 seconds apart, so they merge. `c` is a minute later, so it stays its own row. `by` is `seller` for every seller: two sellers shipping within the same 5 seconds would share a row, which is fine.

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the new tests to fail.
- [x] **Step 3:** Write `orderHistory`: map events to rows using the **Rules** table, drop events whose `entityId` is neither the order nor one of its items, sort by time, then merge a row into the previous one when `event` and `by` match and the gap is under 5,000 ms. In `myOrders`, after the existing query, run one `prisma.auditEvent.findMany` with `where: { OR: [{ entityType: 'ORDER', entityId: { in: orderIds } }, { entityType: 'ORDER_ITEM', entityId: { in: itemIds } }] }`, `orderBy: { createdAt: 'asc' }`, `select` only `entityType`, `entityId`, `action`, `toStatus`, `actorId`, `createdAt`. Skip the query when there are no orders.
- [x] **Step 4:** Run `npm --prefix backend test`. Expect all to pass.
- [x] **Step 5: Commit** `feat(api): buyers get each order's history`

## Task 3: Shared helpers and wording

**Files:**
- Modify: `packages/shared/src/orders.js`, `packages/shared/src/i18n/{en,km}.js`
- Test: `apps/mobile/test/orders.test.js`

**Interfaces:**
- Consumes: `order.history` from Task 2, `item.trackingUrl` from Task 1.
- Produces, from `@shopwithme/shared`:
  - `trackingHost(url) → string | null`: the host of an `https://` address without `user@`, with a leading `www.` removed, else `null`. No `URL` object (React Native's is incomplete); match `^https:\/\/([^/?#@\s]+)(?=[/?#]|$)` case-insensitively. The lookahead matters: without it, `https://aba.com.kh@evil.example` returns `aba.com.kh`.
  - `historyLines(order) → Array<{ at: string, key: string, titles: string[] }>`: one per `order.history` row. `key` is `history.${event}`, except `CANCELLED`, which is `history.CANCELLED.${by}`. `titles` are the rows' items' product titles, in the row's order, leaving out items with no product title. `[]` when `order.history` is missing.

New keys (English; Khmer in `km.js`):

| Key | English |
|---|---|
| `history.title` | Order history |
| `history.PLACED` | Order placed |
| `history.PAID` | Paid |
| `history.SHIPPED` | Shipped |
| `history.DELIVERED` | Delivered |
| `history.CANCELLED.you` | Cancelled by you |
| `history.CANCELLED.seller` | Cancelled by the seller |
| `history.CANCELLED.system` | Cancelled |
| `history.EXPIRED` | Cancelled: not paid in time |
| `delivery.trackingLink` | Tracking link (optional) |
| `delivery.trackOn` | Track on {host} |

- [x] **Step 1: Write the failing tests**

```js
test('trackingHost only trusts plain https links', () => {
  assert.equal(trackingHost('https://www.jtexpress.com.kh/track?no=1'), 'jtexpress.com.kh');
  assert.equal(trackingHost('HTTPS://VET.com.kh'), 'VET.com.kh');
  for (const bad of [null, '', 'http://a.com', 'javascript:alert(1)', 'https://aba.com.kh@evil.example']) assert.equal(trackingHost(bad), null);
});

test('historyLines names the items and who cancelled', () => {
  const order = {
    items: [{ id: 'a', product: { title: 'Shirt' } }, { id: 'b', product: { title: 'Hat' } }],
    history: [
      { at: '2026-12-12T09:00:00.000Z', event: 'PLACED', by: 'you', itemIds: [] },
      { at: '2026-12-12T09:04:00.000Z', event: 'SHIPPED', by: 'seller', itemIds: ['a', 'b'] },
      { at: '2026-12-12T09:06:00.000Z', event: 'CANCELLED', by: 'seller', itemIds: ['a'] },
    ],
  };
  assert.deepEqual(historyLines(order).map(({ key, titles }) => [key, titles]), [
    ['history.PLACED', []], ['history.SHIPPED', ['Shirt', 'Hat']], ['history.CANCELLED.seller', ['Shirt']],
  ]);
  assert.deepEqual(historyLines({ items: [] }), []);
});
```

The existing i18n test already fails if a key is missing from one language.

- [x] **Step 2:** Run `npm --prefix apps/mobile test`. Expect the new tests to fail.
- [x] **Step 3:** Implement both helpers and add the keys.
- [x] **Step 4:** Run `npm --prefix apps/mobile test`. Expect all to pass.
- [x] **Step 5: Commit** `feat(shared): order history lines and tracking link host`

## Task 4: Web

**Files:**
- Create: `apps/web/components/OrderHistory.js`
- Modify: `apps/web/components/OrderTracking.js`, `apps/web/components/SellerOrderCards.js`, `apps/web/pages/orders.js`, the stylesheet that holds `.order-tracking`

**Interfaces:**
- Consumes: `trackingHost`, `historyLines` and the keys from Task 3.
- Produces: `<OrderHistory order={order} />`, a `<details className="order-history">` with `<summary>{t('history.title')}</summary>` and an ordered list of rows: the label, then `: Shirt, Hat` when there are titles, then the date and time in a `<time dateTime>`.

- [x] **Step 1:** `OrderTracking` adds, after the existing text, `<a href={item.trackingUrl} target="_blank" rel="noopener noreferrer nofollow">{t('delivery.trackOn', { host })}</a>` when `trackingHost(item.trackingUrl)` returns a host.
- [x] **Step 2:** `SellerOrderCards` adds a third field, `trackingLink`, with `type="url"`, `maxLength="500"`, prefilled from the shipped item like the other two, and sent as `trackingUrl`. Show the server's `error` under the form when `field === 'trackingUrl'`, as the form already does for the other fields.
- [x] **Step 3:** `orders.js` renders `<OrderHistory order={order} />` at the bottom of each order card.
- [x] **Step 4:** Run `npm --prefix apps/web test` and `npm --prefix apps/web run build`. Expect both to pass.
- [x] **Step 5: Check in a browser** on the test database, in English and Khmer, light and dark, and at phone width: a seller ships two items with a link, a second seller ships later, the buyer cancels one item, and the buyer's history shows four rows plus *Order placed* and *Paid*. A link typed as `http://…` is refused with the message under the field. The buyer's link opens in a new tab.
- [x] **Step 6: Commit** `feat(web): order history and tracking links`

## Task 5: Mobile

**Files:**
- Create: `apps/mobile/src/components/OrderHistory.js`
- Modify: `apps/mobile/src/components/OrderLine.js`, `apps/mobile/src/screens/OrdersScreen.js`, `apps/mobile/src/screens/SalesScreen.js`

**Interfaces:**
- Consumes: as Task 4.
- Produces: `<OrderHistory order={order} />`: a `Pressable` header with `t('history.title')`, `accessibilityRole="button"` and `accessibilityState={{ expanded }}`, closed by default, opening the same rows as web.

- [x] **Step 1:** `OrderLine` shows a text link `t('delivery.trackOn', { host })` under the tracking text when there's a host, opening `item.trackingUrl` with `WebBrowser.openBrowserAsync`. Use `accessibilityRole="link"`.
- [x] **Step 2:** `SalesScreen` adds the third `TextField` (`label={t('delivery.trackingLink')}`, `maxLength={500}`, `keyboardType="url"`, `autoCapitalize="none"`, `autoCorrect={false}`), prefilled and sent as on web.
- [x] **Step 3:** `OrdersScreen` renders `<OrderHistory order={order} />` at the bottom of each order card.
- [x] **Step 4:** Run `npm --prefix apps/mobile test`. Expect all to pass. Check that fresh iOS and Android bundles compile in Metro.
- [ ] **Step 5: Check by hand in Expo Go,** in Light, Dark and Khmer: the same story as Task 4 Step 5, plus Review Focus 5 (a 300-character link on a phone-width card), and the keyboard not covering the link field on Sales.
- [x] **Step 6: Commit** `feat(mobile): order history and tracking links`

## Task 6: Results

- [x] **Step 1:** Run all suites: `npm --prefix backend test`, `npm --prefix apps/mobile test`, `npm --prefix apps/web test` and `npm --prefix apps/web run build`. Record the counts.
- [x] **Step 2:** Tick this plan's checkboxes, set **Status** to built, add a short "v1.7" section to `PHASE5_COMPLETION_SUMMARY.md` with the test counts, and tick the Phase 3 history item in `swmRoadMap.md`.
- [x] **Step 3: Commit** `docs: v1.7 order history and tracking links, with check results`. Ask the owner before merging into `master` as `Merge v1.7: order history and tracking links for buyers`.

## Build notes

- **Migration:** `20261212090000_tracking_link` was applied to `shopwithme` and `shopwithme_test`, and the client regenerated.
- **Tests:** backend 212, mobile 74, web 10, all passing. The web build and fresh iOS and Android bundles from Metro succeed. Metro serves the app at `/apps/mobile/index.bundle`, because it runs from the monorepo root.
- **Browser check:** on `shopwithme_test`, with the API on port 4100 (`CLIENT_URL=http://localhost:3100`, `PAYMENTS=test`) and the website on port 3100. Two sellers, one buyer: the history showed Placed, Paid, Shipped (two items in one row), Cancelled by you, and Delivered, in English and Khmer, light and dark, at 1280 and 390 pixels. The link opens in a new tab with `noopener noreferrer nofollow`. Correcting tracking keeps the saved link and refuses `http://`.
- **Changed from the plan:** the link check is now one rule used by both the server (`TRACKING_LINK` in `orderStatus.js`) and the apps (`trackingHost`). It allows only an ASCII host with a dot, an optional port, and no spaces or backslashes. A mobile test checks that the two copies agree.
- **Review fixes:** links with lookalike letters (`https://аba.com.kh` with a Cyrillic а) or lookalike slashes were accepted and shown as ABA; they are now refused. Some malformed links were saved but never shown; the server now refuses them. When the shop owner closes an unpaid order, the history says *Cancelled*, not *Cancelled by the seller*.
- **Left as they are:** IP addresses and ports are shown as typed. On web, a link with no courier or tracking number keeps its small left margin. The link error is in English only, like the courier and tracking number errors.
