# ShopWithMe v1.3.5: Order Support on Mobile (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved by the owner on 2026-12-04. v1.3.4 merged into `master` first.

**Goal:** The mobile buyer app gets the four pages from the web "More" menu: **Refunds, Warranties, Support and Notifications**. Today mobile has none of them. Buyers open them from a new **Order support** list on the Profile screen.

**Architecture:**
- **Navigation:** the Profile tab becomes a small stack (like `MarketplaceStack`): `ProfileHome` → `Refunds`, `Warranties`, `Support`, `SupportTicket`, `Notifications`. The four tabs stay the same.
- **Screens:** one new screen file per page in `apps/mobile/src/screens/`, built from the existing `Screen`, `GlassCard`, `Button`, `TextField`, `StatusPill` and `QuantityStepper` components and the `theme` colours.
- **API:** the shared client (`packages/shared/src/apiClient.js`) already has every call (`myRefunds`, `requestRefund`, `cancelRefund`, `myWarranties`, `submitWarrantyClaim`, `cancelWarrantyClaim`, `mySupportTickets`, `getSupportTicket`, `createSupportTicket`, `sendSupportMessage`, `uploadSupportAttachments`, `myNotifications`, `markNotificationRead`, `markAllNotificationsRead`). **No backend changes.**
- **Shared logic** that has rules (which items can be refunded, how many are left, where a notification leads) goes in one small pure file, `apps/mobile/src/services/orderSupport.js`, with a `node --test` file, like the other mobile tests.

**Tech Stack:** Expo SDK 58 / React Native 0.88.1, React Navigation 7 (native stack + bottom tabs), `expo-image-picker` (already installed).

## Global Constraints

- **No new dependencies.** Because of this:
  - **Attachments are images only** (JPEG/PNG/WebP via `expo-image-picker`, same as `AddProductScreen`). PDF upload needs `expo-document-picker`, so it stays web-only for now.
  - **Attachments show their file name but can't be opened on mobile.** Downloading needs the login token sent with the file request; that's a follow-up.
- **Same behaviour as web** for every rule the server also checks: refundable items, available quantity, max amount, which refund/claim can be cancelled, closed tickets can't be replied to.
- **Refunds keep the v1.3.4 one-button start:** with no refund history, the screen shows only a **Request a refund** button.
- **Buyer mode only.** Seller mode (Seller Center tabs) is unchanged; seller refund/warranty/support pages stay web-only.
- **Colours** come from `apps/mobile/src/theme.js`; no hex or rgba literals in screen files.
- **Confirmations** (cancel refund, cancel claim) use `Alert.alert`, as Profile does for removing an address.
- **Accessibility:** every tappable row is a `Pressable` with `accessibilityRole="button"` and a label; errors use `accessibilityRole="alert"`.
- **Starting point:** v1.3.4 (`refund-one-button`) is not merged yet. Merge it into `master` first (with the owner's OK), then create branch `mobile-order-support` from `master`. Ask the owner before merging this branch too.
- **Expo:** start it from the uppercase drive path, with `REACT_NATIVE_PACKAGER_HOSTNAME` set to the Wi-Fi IP (see the Windows dev-server notes).

## Out of Scope (named, not built)

- PDF attachments and opening attachments on mobile (see above).
- "Request refund" / "Contact seller" buttons on the mobile Orders tab (entry point is Profile, as chosen).
- Linking a new support ticket to a specific order or product (mobile compose picks the seller, subject and message only).
- An unread badge on the Profile tab.
- Push notifications.

## Testing Note

There's no UI test harness. Verification is:
- **Logic:** `apps/mobile/test/orderSupport.test.js` (new) with `npm --prefix apps/mobile test`.
- **Compile:** a full iOS bundle compile against the running Metro (`lazy=false`), as in v1.3.3.
- **On device:** the checks in each task, done by the owner in Expo Go with a buyer account.

`npm test` in `apps/mobile` and `backend` must stay green.

## Review Focus

1. **Refund quantity rules match web.** Available = item quantity minus quantities in active refunds (`SUBMITTED` … `REFUNDED`). Cancelled items/orders are excluded. Covered by the new test.
2. **Image upload `FormData` on React Native.** Each file is `{ uri, name, type }`. A failed upload after a successful refund/claim/message must say so, not lose the request (same message as web).
3. **Notification taps lead to the right screen** (`supportTicket` → that ticket, `refundRequest` → Refunds, `warrantyClaim` → Warranties) and mark it read.
4. **Back navigation.** Each support screen has a header back button to Profile; switching tabs and back keeps the stack.
5. **Small phone (320pt).** Forms and chip rows wrap without horizontal overflow.

---

### Task 1: Profile stack and "Order support" list

**Files:**
- Create: `apps/mobile/src/navigation/ProfileStack.js` (same shape as `MarketplaceStack.js`).
- Modify: `apps/mobile/src/navigation/BuyerTabs.js`: the Profile tab uses `ProfileStack` with `headerShown: false`.
- Modify: `apps/mobile/src/screens/ProfileScreen.js`: add an **Order support** `GlassCard` after the account card, with four rows (Refunds, Warranties, Support, Notifications), each a `Pressable` that navigates to its screen.
- Modify: `apps/mobile/src/components/Icon.js` only if a row needs an icon; otherwise rows are text with a `›` chevron.

- [ ] **Step 1: Branch.** After v1.3.4 is merged: `git switch master`, `git switch -c mobile-order-support`.
- [ ] **Step 2: `ProfileStack`** with screens `ProfileHome` (title "Profile"), `Refunds`, `Warranties`, `Support`, `SupportTicket`, `Notifications`, using `headerOptions`. Register the four list screens as placeholders first so navigation can be tested.
- [ ] **Step 3: Order support list** on Profile.
- [ ] **Step 4: Compile check** (bundle `200`), then commit: `feat(mobile): Order support list on Profile`.

### Task 2: Shared rules and their test

**Files:**
- Create: `apps/mobile/src/services/orderSupport.js` exporting:
  - `formatStatus(status)`: `'UNDER_REVIEW'` → `'Under Review'` (same as web).
  - `refundableItems(orders, refunds)`: items not cancelled, in orders not cancelled, with `available > 0`; each returned as `{ ...item, order, available }`.
  - `notificationTarget(notification)`: `{ screen, params }` for `supportTicket` / `refundRequest` / `warrantyClaim`, otherwise `null`.
- Create: `apps/mobile/test/orderSupport.test.js`: covers an active refund reducing `available`, a cancelled refund not reducing it, a cancelled order excluded, an item fully refunded excluded, and each notification type.

- [ ] **Step 1: Write the test** (fails).
- [ ] **Step 2: Implement** until `npm --prefix apps/mobile test` passes.
- [ ] **Step 3: Commit:** `feat(mobile): order support rules with tests`.

### Task 3: Refunds screen

**Files:** Create `apps/mobile/src/screens/RefundsScreen.js`.

- **Load:** `myOrders` + `myRefunds` on focus (`useFocusEffect`), with loading and error states.
- **No refund history:** one card "No refund requests" with a single **Request a refund** button (or "No order items available" if `refundableItems` is empty). Forms hidden until tapped.
- **Refund history:** a card per refund: product title, order #, quantity, `StatusPill`, requested amount, reason, date, approved amount / rejection reason if any, **Open conversation** (→ `SupportTicket`), and **Cancel request** for `SUBMITTED` / `UNDER_REVIEW` (with `Alert` confirm).
- **Request form:** pick one item from a list of refundable items (tap a row to open its form, so only one form is open at a time). Fields:
  - Quantity: `QuantityStepper`, 1 … `available`.
  - Reason and Requested resolution: rows of tappable chips (same values as web).
  - Requested amount (USD): numeric `TextField`, default unit price, max unit price × quantity.
  - Description: multiline `TextField`, required, max 5000.
  - Add photos: `expo-image-picker`, multiple images.
  - **Submit refund request** → `requestRefund`, then upload photos to `refund.supportTicketId`. Show the same success / partial-failure messages as web.

- [ ] **Step 1: Implement the screen.**
- [ ] **Step 2: Device check:**
  - A buyer with no refunds sees only the button; tapping shows the item list.
  - Submit a refund with 1 photo: it appears in history; the photo appears in its conversation on web.
  - Cancel it: status becomes Cancelled and the item is refundable again.
- [ ] **Step 3: Commit:** `feat(mobile): Refunds screen`.

### Task 4: Warranties screen

**Files:** Create `apps/mobile/src/screens/WarrantiesScreen.js`.

- **Load:** `myWarranties` on focus. Empty state "No warranties yet".
- **Card per warranty:** product image (`ProductImage`) and title, type, order #, Active/Expired badge, purchased / starts / expires / duration, a **View terms** toggle showing coverage and exclusions.
- **Claim history:** status, date, **Open conversation**, **Cancel** for `SUBMITTED` (with `Alert` confirm).
- **New claim:** if not expired and no active claim, **Submit a warranty claim** opens a form: problem description (required, max 5000) and Add photos. Submit → `submitWarrantyClaim`, then upload photos to the claim's `supportTicketId`.

- [ ] **Step 1: Implement the screen.**
- [ ] **Step 2: Device check:** submit a claim with a photo, see it in claim history, cancel it.
- [ ] **Step 3: Commit:** `feat(mobile): Warranties screen`.

### Task 5: Support screens (inbox, conversation, new ticket)

**Files:**
- Create `apps/mobile/src/screens/SupportScreen.js`: ticket inbox and new-ticket form.
- Create `apps/mobile/src/screens/SupportTicketScreen.js`: one conversation (`route.params.ticketId`).

- **Inbox:** `mySupportTickets` on focus. Each row: seller/store name, subject, status, last activity date, unread count. Tap → `SupportTicket`. A **New ticket** button opens the compose form.
- **New ticket:** seller chips (sellers from the buyer's orders, as web builds them), Subject (max 160), Message (max 5000). Submit → `createSupportTicket`, then open the new ticket.
- **Conversation:** `getSupportTicket` on focus. Header shows ticket # and status. Messages as bubbles (own messages on the right), each with sender, time and attachment file names. Order / product / refund / warranty context lines like the web side panel.
- **Reply:** not shown for `CLOSED` (show the web's closed note). For `RESOLVED`, show the "sending will reopen" note. Message box, Add photos, **Send** → `sendSupportMessage`, then upload photos, then reload the ticket.

- [ ] **Step 1: Implement both screens.**
- [ ] **Step 2: Device check:**
  - Create a ticket to a seller; it appears in the inbox and on web.
  - Reply from web as the seller; the reply shows on mobile after reopening the conversation.
  - Send a message with a photo; the seller sees it on web.
- [ ] **Step 3: Commit:** `feat(mobile): Support inbox and conversations`.

### Task 6: Notifications screen

**Files:** Create `apps/mobile/src/screens/NotificationsScreen.js`.

- **Load:** `myNotifications` on focus; header line "N unread notifications".
- **List:** title, body, time; unread ones have a blue dot. Tap → `markNotificationRead` (if unread), then navigate with `notificationTarget`.
- **Mark all read** button when there are unread ones → `markAllNotificationsRead`, then reload.
- **Empty state:** "You're all caught up".

- [ ] **Step 1: Implement the screen.**
- [ ] **Step 2: Device check:** after a seller updates a refund on web, the notification shows; tapping it opens Refunds and clears the dot.
- [ ] **Step 3: Run the tests.** `npm --prefix apps/mobile test` and `npm --prefix backend test`: all pass. Bundle compile: `200`.
- [ ] **Step 4: Commit:** `feat(mobile): Notifications screen`.
- [ ] **Step 5: Ask the owner** before merging `mobile-order-support` into `master`.
