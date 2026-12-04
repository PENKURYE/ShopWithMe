# ShopWithMe v1.3.2: Mobile Restyle to Match Web (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make all 10 existing mobile screens and the navigation look like the web app, without changing what any screen does.

**Architecture:**
- One theme module with the web's design values.
- Six shared components (`Screen`, `GlassCard`, `Button`, `TextField`, `Icon`, `StatusPill`) in `apps/mobile/src/components/`.
- Navigator options restyled, with tab icons drawn from the web's SVG paths.
- Each screen's JSX and `StyleSheet` rewritten to use the shared components. Its state, effects, handlers, API calls and Alerts stay byte-for-byte the same.

**Tech Stack:** Expo SDK 58, React Native 0.88.1, React 19.3, React Navigation 7, `expo-linear-gradient`, `react-native-svg`.

**Spec:** `docs/superpowers/specs/2026-12-03-mobile-restyle-design.md`. Read it first: the colour, radius and type values live there, in "Design → Theme".

## Global Constraints

- `apps/mobile` only. No backend, web, `packages/shared` or API changes.
- Exactly two new dependencies, installed from `apps/mobile` with `npx.cmd expo install expo-linear-gradient react-native-svg`. Nothing else.
- Restyle only: keep every state variable, effect, handler, API call, `Alert.alert` text and confirm dialog. Keep all user-facing copy unless this plan gives new copy.
- Navigator options may change (header style, `headerShown`, `tabBarIcon`, colours). Screens, navigators and their nesting may not.
- Light theme only. System font. No `expo-blur`.
- Every colour comes from `src/theme.js`. No hex or rgba literals in screen files.
- Expo must be started from `D:\Project\ShopWithMe` with an uppercase `D:`, plus `$env:REACT_NATIVE_PACKAGER_HOSTNAME='<wifi ip>'`.
- Work on branch `mobile-restyle`, created from `master`.

## Testing Note

There's no UI test harness, and the spec forbids new dependencies beyond the two above. Unit tests cover only the pure helper, `statusTone`, in `apps/mobile/test/theme.test.js`, which runs under the existing `node --test`.

Every screen task is verified by running it in Expo Go on iOS, with the exact checks listed. `npm test` in `apps/mobile` must stay green after every task. Android is styled (with `elevation`) but not checked on a device; record it as unverified.

## Review Focus

1. **Long text on a small phone (320pt wide).** A long product title, store name or address must truncate or wrap inside its card, not overflow. Check in Tasks 3, 4 and 6.
2. **Keyboard over fields.** On Login, Register, the Cart new-address form, Profile store setup and address forms, and Add Product, the focused field stays visible. Keep the existing `KeyboardAvoidingView`/`ScrollView` wrappers, or add them where a form loses them. Check in Tasks 3, 5, 6 and 7.
3. **A product with no image, or a broken image URL.** Show the gradient image area with the image-icon placeholder, never a blank or zero-height box. Check in Task 4.
4. **Status values with no web colour (`REFUNDED`, unknown, lowercase).** Show a neutral pill and never crash. Pinned by a unit test in Task 1.
5. **Double tap while submitting.** A `Button` with `disabled` or `loading` ignores presses, so checkout, log in and create product can't fire twice. Check in Tasks 2, 3 and 5.

---

### Task 1: Dependencies, theme and `statusTone`

**Files:**
- Modify: `apps/mobile/package.json`, `package-lock.json` (via `expo install`)
- Create: `apps/mobile/src/theme.js`
- Test: `apps/mobile/test/theme.test.js`

**Interfaces:**
- Produces, from `src/theme.js` in CommonJS (`module.exports`) so `node --test` can `require` it:
  - `colors`: `ink`, `heading`, `muted`, `label`, `iconMuted`, `blue`, `category`, `quietText`, `error`, `errorFill`, `errorBorder`, `glassFill`, `glassBorder`, `inputFill`, `inputBorder`, `white`.
  - `gradients`: `background` (3 stops), `primary` (`['#5686ff', '#3262f4']`), `imageArea` (`['rgba(226,232,255,0.74)', 'rgba(255,245,239,0.74)']`).
  - `radii`: `{ pill: 999, button: 13, input: 14, card: 19, panel: 24 }`.
  - `shadow`: a style object with iOS shadow props and Android `elevation`.
  - `type`: `pageTitle`, `cardTitle`, `body`, `small`, `label`, `category`, `price`. Each is a style object.
  - `statusTone(status: string) → { color: string, backgroundColor: string }`.

- [ ] **Step 1: Branch and install**

Run, from `D:\Project\ShopWithMe`: `git switch -c mobile-restyle`. Then from `apps/mobile`: `npx.cmd expo install expo-linear-gradient react-native-svg`.
Expected: both packages are in `apps/mobile/package.json` at SDK 58 versions.

- [ ] **Step 2: Write the failing test** in `apps/mobile/test/theme.test.js`

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { statusTone } = require('../src/theme');

test('statusTone matches web order-status colours', () => {
  assert.deepEqual(statusTone('PENDING'), { color: '#986a1e', backgroundColor: 'rgba(222,164,71,0.14)' });
  assert.deepEqual(statusTone('PAID'), { color: '#3c62bd', backgroundColor: 'rgba(73,117,231,0.12)' });
  assert.deepEqual(statusTone('SHIPPED'), statusTone('PAID'));
  assert.deepEqual(statusTone('DELIVERED'), { color: '#287c5b', backgroundColor: 'rgba(52,151,110,0.13)' });
  assert.deepEqual(statusTone('CANCELLED'), { color: '#96384a', backgroundColor: 'rgba(176,75,91,0.1)' });
});

test('statusTone is case-insensitive and neutral for unknown values', () => {
  const neutral = { color: '#68728f', backgroundColor: 'rgba(104,114,143,0.12)' };
  assert.deepEqual(statusTone('delivered'), statusTone('DELIVERED'));
  assert.deepEqual(statusTone('REFUNDED'), neutral);
  assert.deepEqual(statusTone(undefined), neutral);
  assert.deepEqual(statusTone(''), neutral);
});
```

- [ ] **Step 3: Run it to confirm it fails**

Run: `npm test` in `apps/mobile`.
Expected: FAIL with `Cannot find module '../src/theme'`.

- [ ] **Step 4: Implement `src/theme.js`**

Use the values from the spec's "Design → Theme" section. Make `statusTone` upper-case its input, and return the neutral tone for anything outside PENDING, PAID, SHIPPED, DELIVERED and CANCELLED.

- [ ] **Step 5: Run the tests**

Run: `npm test` in `apps/mobile`.
Expected: all pass, the old service tests included.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/package.json package-lock.json apps/mobile/src/theme.js apps/mobile/test/theme.test.js
git commit -m "feat(mobile): theme tokens and status tones from web design"
```

### Task 2: Shared components and navigation chrome

**Files:**
- Create in `apps/mobile/src/components/`: `Screen.js`, `GlassCard.js`, `Button.js`, `TextField.js`, `Icon.js`, `StatusPill.js`
- Modify in `apps/mobile/src/navigation/`: `RootNavigator.js`, `BuyerTabs.js`, `SellerTabs.js`, `MarketplaceStack.js`

**Interfaces:**
- Consumes: Task 1's `theme`.
- Produces (all default exports):
  - `Screen({ children, scroll = false, padded = true, safeTop = false, style, contentContainerStyle, refreshControl })`
    - Background: a `LinearGradient` of `gradients.background`, plus two large translucent circles (blue and pink) for the glows.
    - Puts `children` inside a `ScrollView` when `scroll` is set.
    - Applies the top safe-area inset only when `safeTop` is set.
  - `GlassCard({ children, style, padding = 16 })`: glass fill and border, `radii.card`, `shadow`.
  - `Button({ title, onPress, variant = 'primary' | 'quiet' | 'danger', icon, disabled, loading, style, accessibilityLabel })`
    - `primary`: a `gradients.primary` pill with white 13 / 700 text and min height 43.
    - When `disabled || loading`, set opacity to 0.58 and don't call `onPress`.
    - `loading` shows an `ActivityIndicator` in place of the text.
  - `TextField({ label, icon, error, style, ...textInputProps })`: label 13 / 650, 46 high, radius 14, the icon at left 15. Shows `error` in `colors.error` below the field.
  - `Icon({ name, size = 22, color = colors.ink, strokeWidth = 1.8 })`: SVG, viewBox `0 0 24 24`, `fill="none"`, round caps and joins.
    - Names: `marketplace`, `cart`, `orders`, `profile`, `dashboard`, `product`, `sales`, `switch`, `search`, `mail`, `lock`, `user`, `image`, `bag`, `plus`, `trash`, `logout`.
    - Paths are copied from the `icons` map in `apps/web/components/Layout.js`. Icons that aren't there come from the inline SVGs in `apps/web/pages/index.js`, `apps/web/components/AuthField.js` and `apps/web/pages/profile.js`. If one exists nowhere on web, draw it in the same style.
  - `StatusPill({ status })`: label `status` in upper case, colours from `statusTone`, radius 999, font 10 / 750, letter spacing 0.45.

- [ ] **Step 1: Implement the six components** with the interfaces above.

- [ ] **Step 2: Restyle the navigators**
  - Give `NavigationContainer` a theme that extends `DefaultTheme`, with `colors.background: 'transparent'` and `colors.primary: theme.colors.blue`.
  - In both tab navigators, set `tabBarIcon` to the matching `Icon`, and `tabBarActiveTintColor` / `tabBarInactiveTintColor` to `blue` / `iconMuted`.
  - Make the tab bar docked: white translucent background, top border in `glassBorder`, and `shadow`.
  - Header style: white or transparent background, no bottom shadow line, title in `ink` at 17 / 700.
  - In `MarketplaceStack`, give the `MarketplaceHome` screen `headerShown: false`. Product Detail keeps its header and back button.
  - Leave every screen name and the nesting unchanged.

- [ ] **Step 3: Verify in Expo Go**

Start Expo per the Global Constraints.
Expected:
- Both tab bars show line icons, not ▼.
- The active tab is blue.
- Switching to seller mode shows the seller icons.
- The gradient background shows behind the still-unstyled screens.
- `npm test` passes.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/components apps/mobile/src/navigation
git commit -m "feat(mobile): shared glass components and web-style navigation"
```

### Task 3: Login and Register

**Files:** Modify `apps/mobile/src/screens/LoginScreen.js`, `apps/mobile/src/screens/RegisterScreen.js`

**Interfaces:** Consumes `Screen`, `GlassCard`, `TextField`, `Button`, `Icon`.

- [ ] **Step 1: Restyle both screens**
  - Layout: `Screen scroll` with the content centred, and one `GlassCard` (radius `panel`, padding 24).
  - Inside the card, from top: the `bag` icon (39, `blue`), the title at `type.pageTitle` centred, and a muted subtitle.
    - Login: "Log in" / "Welcome back to ShopWithMe".
    - Register: "Create account" / "Buy and sell with one account".
  - Fields: `TextField` with icons `mail`, `lock` and `user`.
  - Submit: a primary `Button` with `loading={submitting}`.
  - The switch-screen link stays as text in `blue`.
  - Wrap in `KeyboardAvoidingView` (`behavior="padding"` on iOS).

- [ ] **Step 2: Verify in Expo Go (logged out)**
  - A wrong password shows the same Alert as before.
  - A correct login lands on Marketplace.
  - Register works the same as before.
  - With the keyboard open, the password field and button stay visible.
  - Double-tapping "Log in" sends one request; the button shows loading.

- [ ] **Step 3: Commit**

```bash
git commit -am "feat(mobile): web-style auth screens"
```

### Task 4: Marketplace and Product Detail

**Files:** Modify `apps/mobile/src/screens/MarketplaceScreen.js`, `apps/mobile/src/screens/ProductDetailScreen.js`

**Interfaces:** Consumes `Screen`, `GlassCard`, `Button`, `Icon`, `theme`.

- [ ] **Step 1: Restyle Marketplace**
  - Use `Screen safeTop`.
  - Page header: `bag` icon, "Marketplace" title, and the subtitle "Discover amazing products at great prices".
  - Search: a glass pill with the `search` icon, sending the same `onSubmitEditing` as today.
  - List: `FlatList` with `numColumns={2}` and gap 12.
  - Card: a `GlassCard` with `padding={0}` and `overflow: 'hidden'`.
    - Image area 150 high with the `gradients.imageArea` background. If there's no image, or the `Image` fires `onError`, show the `image` placeholder icon (42, `rgba(61,95,190,0.55)`).
    - Copy below: the category label only if `item.category?.name`; the title with `numberOfLines={2}`; the store with `numberOfLines={1}`; the price at `type.price`.
  - Keep the refresh, empty, loading and error text. Show the error in the error-box style.

- [ ] **Step 2: Restyle Product Detail**
  - Image area 260 high, same placeholder rule as Marketplace.
  - Then a `GlassCard` with: category label, title, "Sold by …", price, description, the reviews note in muted, and a primary "Add to Cart" `Button` with the same handler.

- [ ] **Step 3: Verify in Expo Go**
  - Two columns render on the phone.
  - The UAT hoodie, which has no image, shows the placeholder.
  - The Ferrari image fills its area.
  - Search for "throw" filters the list.
  - Pull to refresh works.
  - Tapping a card opens Product Detail with a back button.
  - Add to Cart behaves as before.
  - Long titles truncate inside the card.

- [ ] **Step 4: Commit**

```bash
git commit -am "feat(mobile): web-style marketplace grid and product detail"
```

### Task 5: Cart

**Files:** Modify `apps/mobile/src/screens/CartScreen.js`

**Interfaces:** Consumes `Screen`, `GlassCard`, `Button`, `TextField`, `Icon`.

- [ ] **Step 1: Restyle Cart**
  - Each line item is a `GlassCard` with title, quantity and price. "Remove" is a quiet `Button` with the `trash` icon.
  - "Delivery address" goes in a `GlassCard`. The saved-address choices are selectable cards: the selected one gets a `blue` border. The "Enter a new address" form uses `TextField`, and keeps every `maxLength` and the "saved to your account" note.
  - A summary `GlassCard` holds "Total: $…" and a primary checkout `Button`. Use the existing in-flight state as `loading`, or `disabled` if that's the existing prop.
  - Keep `KeyboardAvoidingView` / `ScrollView`.

- [ ] **Step 2: Verify in Expo Go**
  - Add two products, then remove one.
  - Choose a saved address; also enter a new address.
  - Check out: the order appears in Orders, and the address is saved.
  - Double-tapping checkout creates one order.
  - The empty cart shows "Your cart is empty."

- [ ] **Step 3: Commit**

```bash
git commit -am "feat(mobile): web-style cart and checkout"
```

### Task 6: Orders, Seller Dashboard and Sales

**Files:** Modify `apps/mobile/src/screens/OrdersScreen.js`, `apps/mobile/src/screens/SellerDashboardScreen.js`, `apps/mobile/src/screens/SalesScreen.js`

**Interfaces:** Consumes `Screen`, `GlassCard`, `StatusPill`.

- [ ] **Step 1: Restyle Orders.** Each order is a `GlassCard` with a `StatusPill` at top, "N item(s) · $total" at `type.cardTitle`, and the date in `muted`.
- [ ] **Step 2: Restyle Seller Dashboard.** A header panel (`GlassCard`, radius `panel`) holds the store name at `type.pageTitle` and "N product(s) listed" in `muted`. The products are `GlassCard` rows: title, then "$price · Stock: n". Nothing new is fetched or calculated.
- [ ] **Step 3: Restyle Sales.** Each sale is a `GlassCard`: the product title, "Buyer: …" in `muted`, and a `StatusPill` for `item.order.status`.
- [ ] **Step 4: Verify in Expo Go**
  - Orders show coloured pills: the order from Task 5 shows PENDING or PAID.
  - In seller mode, Dashboard shows the store and products, and Sales lists sales with pills.
  - A long store name wraps within the panel.
  - The empty states keep their text.
- [ ] **Step 5: Commit**

```bash
git commit -am "feat(mobile): web-style orders, seller dashboard and sales"
```

### Task 7: Profile

**Files:** Modify `apps/mobile/src/screens/ProfileScreen.js`

**Interfaces:** Consumes `Screen`, `GlassCard`, `Button`, `TextField`, `Icon`.

- [ ] **Step 1: Restyle Profile**
  - **Name card:** a `GlassCard` with the initial avatar (a circle with a pale `blue` fill and the initial in `blue`), the name, and the email in `muted`.
  - **Name-card actions**, keeping the existing conditions:
    - "Become a Seller": primary `Button`.
    - "Seller Center" / "Switch to Buyer": quiet `Button` with the `switch` icon.
  - **Store setup form:** `TextField`s plus a primary submit and a quiet Cancel.
  - **Addresses:**
    - A heading row: "Addresses", and a quiet "Add address" `Button` with the `plus` icon.
    - Each address is a `GlassCard`, with the default badge as a `blue` pill.
    - Edit / Set default / Remove are quiet buttons; Remove keeps its confirm Alert.
    - The address form uses `TextField`.
    - Errors show in the error-box style.
  - **Log out:** a `danger` `Button` with the `logout` icon, keeping the same confirm Alert.
- [ ] **Step 2: Verify in Expo Go**
  - Add, edit, set default and remove an address; the remove confirm still shows.
  - Log out, then Cancel: you stay logged in.
  - A buyer account: Become a Seller opens the form, Cancel closes it, and submitting creates a seller.
  - A seller account: "Seller Center" switches to the seller tabs, and "Switch to Buyer" switches back.
  - A long address wraps inside its card.
- [ ] **Step 3: Commit**

```bash
git commit -am "feat(mobile): web-style profile"
```

### Task 8: Add Product

**Files:** Modify `apps/mobile/src/screens/AddProductScreen.js`

**Interfaces:** Consumes `Screen`, `GlassCard`, `Button`, `TextField`, `Icon`.

- [ ] **Step 1: Restyle Add Product**
  - Layout: `Screen scroll` with a `GlassCard` (radius `panel`) titled "List a new product".
  - Fields: `TextField` for each field, keeping all props.
  - Images: a dashed-border glass area (border `inputBorder`, `borderStyle: 'dashed'`) with the `image` icon and the same picker handler. Thumbnails get radius 12 and a small remove button.
  - Submit: a primary `Button` with `loading`.
- [ ] **Step 2: Verify in Expo Go**
  - Create a product with one image; it appears on Marketplace and Dashboard.
  - Removing a picked image works.
  - Validation errors appear as before.
  - With the keyboard open, the description field stays visible.
- [ ] **Step 3: Commit**

```bash
git commit -am "feat(mobile): web-style add product"
```

### Task 9: Whole-app pass

**Files:** No new files. Only fixes found in this pass.

- [ ] **Step 1: Check for stray colours.** Run `grep -nE "#[0-9a-fA-F]{3,6}|rgba?\(" apps/mobile/src/screens/*.js`. Expected: no matches; every colour comes from `theme`.
- [ ] **Step 2: Run the tests.** Run `npm test` in `apps/mobile`. Expected: all pass.
- [ ] **Step 3: Walk every screen in Expo Go**, as buyer and as seller, against the matching web page side by side. Fix spacing or clipping only. Note in the commit message that Android wasn't checked on a device.
- [ ] **Step 4: Commit**

```bash
git commit -am "chore(mobile): restyle polish pass"
```
