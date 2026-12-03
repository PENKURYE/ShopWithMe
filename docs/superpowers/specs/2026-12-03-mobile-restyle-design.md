# Mobile Restyle to Match Web (Design)

**Date:** 2026-12-03
**Plan file (to be written after approval):** `planSWMv1.3.2.md`
**Scope:** `apps/mobile` only.

## Intent

The mobile app (Expo, 10 screens) looks like an unstyled prototype: plain grey borders, black buttons, default navigation chrome, and placeholder ▼ triangles for tab icons. The web app has a finished look. The owner wants every existing mobile screen to look like the web app, so ShopWithMe feels like one product on both platforms.

## Goals

- Restyle all 10 existing screens: Login, Register, Marketplace, Product Detail, Cart, Orders, Profile, Seller Dashboard, Add Product, Sales.
- Restyle the navigation: both bottom tab bars (buyer and seller), the stack headers, and the logged-out stack.
- Replace the ▼ placeholder tab icons with the web's line icons.
- Put the look in one place: a theme file plus a small set of shared components that every screen uses.

## Non-goals

- No new screens or features. Warranties, Refunds, Support, Notifications and the rest of Seller Center stay web-only.
- No behaviour, API, navigation-structure or data changes. Every screen keeps its current logic, state, API calls, Alerts and confirm dialogs.
- No dark mode. The web is light-only.
- No custom font. Use the platform system font with the web's sizes and weights. *(My call: the web's Inter would need `expo-font` plus a font package, and the system fonts are close enough.)*
- No real blur. Frosted cards are semi-transparent white with a soft shadow. *(My call: `expo-blur` looks patchy on Android and would be a third package.)*

## Anti-goals (a failure even if it "works")

- Any change in what a screen does: checkout, address add/edit/remove, Become a Seller, the logout confirm, image upload or product creation.
- Breaking Expo Go on SDK 58, e.g. by adding a package Expo Go doesn't include.
- Text that's unreadable or clipped on a small phone (iPhone SE width, 320pt) or on Android.
- Each screen restyled separately with copy-pasted colours. The theme file and shared components exist so this doesn't happen.

## Constraints

- Expo SDK 58, React Native 0.88.1, React 19.3, React Navigation 7. Tested in Expo Go on iOS.
- Exactly two new packages, installed with `npx expo install expo-linear-gradient react-native-svg` from `apps/mobile` so the versions match SDK 58. Nothing else.
- Run Expo from `D:\Project\ShopWithMe` with an uppercase drive letter. With `d:\`, Metro can't resolve `@shopwithme/shared`.
- The existing service tests (`npm test` in `apps/mobile`) must stay green. There is no UI test harness, so verify each screen by running it in Expo Go.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | A theme file plus about 5 shared components, then every screen restyled with them. Adds `expo-linear-gradient` and `react-native-svg`. | More setup first, but the screens come out consistent and future screens are cheap to add. |
| B | Restyle each screen in place, with no shared parts and no new packages. | Small diffs, but the colours get duplicated 10 times and drift apart, and there's still nothing to draw the tab icons with. |
| C | A UI kit (NativeWind or Tamagui). | Heavy setup and a styling approach that neither app uses. Ruled out. |

The owner picked **A** and approved both packages.

## Design

### Theme: `apps/mobile/src/theme.js`

Values are taken from `apps/web/styles/globals.css`.

- **Colours:**
  - `ink #111b3d` (headings `#111a3d`), `muted #68728f`, label text `#263251`, icon grey `#8791ad`.
  - `blue #3e6eff`, primary gradient `#5686ff → #3262f4` at 135°, category label `#526dc1`.
  - Error text `#a34355`. The error box is `rgba(176,75,91,0.08)` fill with a `rgba(176,75,91,0.18)` border.
- **Background:** the web body is a near-white `#fffdfa → #f8f8ff → #fffdfa` with soft blue and pink glows. On mobile it's a `LinearGradient` over those three stops, plus one or two large translucent blue/pink circles to stand in for the radial glows.
- **Glass surfaces:**
  - Card fill `rgba(255,255,255,0.66)`, border `rgba(255,255,255,0.86)`, radius 19.
  - Panel radius 22–24.
  - Shadow colour `rgb(61,75,125)` at about 0.08–0.14 opacity, offset y 8, radius about 20. On Android use `elevation` around 3.
- **Inputs:** height 46, radius 14, fill `rgba(255,255,255,0.62)`, border `rgba(100,117,163,0.19)`, an 18px icon at the left in `#8791ad`, font 14. Labels are 13 / weight 650 / `#263251`.
- **Radii:** pill 999, button 13, input 14, card 19, panel 24.
- **Type scale:**
  - Page title 27–30 / 700 with slight negative letter spacing.
  - Card title 15–16 / 700, body 14, small 12–13.
  - Category label 11 / 700 / uppercase / letter spacing 0.55.
- **Order status pills:** radius 999, font 10 / 750, letter spacing 0.45.
  - pending: `#986a1e` on `rgba(222,164,71,0.14)`
  - paid / shipped: `#3c62bd` on `rgba(73,117,231,0.12)`
  - delivered: `#287c5b` on `rgba(52,151,110,0.13)`
  - cancelled: `#96384a` on `rgba(176,75,91,0.1)`

### Shared components: `apps/mobile/src/components/`

| Component | Does |
|---|---|
| `Screen` | Gradient background, safe-area padding, and an optional scroll container. Every screen's root. |
| `GlassCard` | The frosted surface: fill, border, radius, shadow. Takes a `padding` / `style` override. |
| `Button` | Variants: `primary` (blue gradient pill, white 13 / 700 text, min height 43), `quiet` (white 0.7 fill, `#45516f` text, faint border), `danger` (error colours). Supports `disabled` (opacity 0.58) and `loading`. |
| `TextField` | Label, left icon, input and error line, with the theme's input style. Passes every `TextInput` prop through. |
| `Icon` | Draws web line icons with `react-native-svg`: viewBox 24, stroke 1.8, round caps and joins, `color` and `size` props. Paths are copied from the `icons` map in `apps/web/components/Layout.js`, plus any page icons the screens need, such as search, image placeholder, mail and lock. |
| `StatusPill` | An order status with the colours above. |

These six are the target. The builder may merge or split them (for example, a `PageHeader` with the icon, title and subtitle pattern from web Marketplace) if that keeps screens simpler.

### Navigation

- **Tab bars** (`BuyerTabs`, `SellerTabs`):
  - Every tab gets an `Icon`: marketplace, cart, orders, profile; and dashboard, add product, sales, profile.
  - Active tint `#3e6eff`, inactive `#8791ad`.
  - The bar is a white translucent surface with a faint top border and shadow, standing in for the web's floating glass nav.
- **Stack headers** (`MarketplaceStack`, logged-out stack, tab headers): transparent or white-glass background, title in `ink` 17 / 700, no heavy bottom border. Screens draw on the gradient.
- **Navigation theme:** `NavigationContainer` gets a theme whose `background` is transparent or near-white, so the gradient shows through.

### Per screen (look only; logic untouched)

Modelled on the matching web page.

- **Login / Register:** the web auth card. A centred `GlassCard` with the bag mark, a 27 / 700 title and a muted subtitle; `TextField`s with mail, lock and user icons; a primary `Button`; and a link line for switching between the two screens.
- **Marketplace:**
  - Page header: bag icon, a "Marketplace" title, and the "Discover amazing products at great prices" subtitle.
  - A glass search pill with a search icon.
  - Products in a **2-column grid** of web-style product cards:
    - An image area with the pale blue/peach gradient and an image-icon placeholder.
    - Copy below: uppercase category label (only when the product data includes a category; no API change to add one), title, store name in muted, and the price at 16 / 700.
  - Pull-to-refresh, empty and error states keep their current text.
- **Product Detail:** a large image area as above, then a glass panel with the category label, title, store, price, description and a primary "Add to cart" button.
- **Cart:**
  - Each line item is a glass card.
  - The existing address selection and checkout controls are restyled, not restructured.
  - The total sits in a summary card with a primary checkout button.
- **Orders:** each order is a glass card with a `StatusPill`, item count and total, and the date in muted.
- **Profile:**
  - A name card: initial avatar circle, name and email, and "Become a Seller" as a primary pill.
  - An Addresses section: heading plus a quiet "Add address" button, each address as a glass card, and the default badge as a pill.
  - Store setup and the address form use `TextField`.
  - Log out is a quiet or danger button.
  - Errors show in the web error-box style, not bare red text.
- **Seller Dashboard / Add Product / Sales:** web Seller Center panels. Glass panels with headings; stat values in large ink text; the Add Product form with `TextField`s and the image picker in a dashed glass drop area; sales rows as glass cards with `StatusPill`.

### Verification

There's no UI test harness. Each restyled screen is checked in Expo Go on the owner's iPhone, by:

1. Opening the screen.
2. Running its main action (log in, search, open a product, add to cart, check out, add/edit/remove an address, become a seller, add a product).
3. Confirming the behaviour is unchanged and nothing is clipped.

`npm test` in `apps/mobile` must still pass.

## Decisions from the builder check

1. **Headers.** Restyling navigator *options* (header style, `headerShown`, tab icons and colours) is allowed. Changing which screens and navigators exist, or how they nest, is not.
   - Marketplace hides its native "ShopWithMe" header and draws the in-screen page header, so the title doesn't appear twice. `Screen` then handles the top safe-area inset.
   - Product Detail keeps its native header and back button, restyled.
   - All other screens keep the native header, restyled (glass/transparent background, ink title).
   *(My call.)*
2. **Seller Dashboard stats.** Show only what mobile shows today: store name and product count, plus the product list, restyled as panels and cards. No new endpoint and no new calculations; that follows from the non-goals.
3. **Profile.** Restyle only. Keep every existing control and handler: "Seller Center" / "Switch to Buyer" (`setMode`), "Become a Seller" and the store setup form, the addresses flows, and Log out with its confirm. The v1.3.3 name-card layout stays and gets the theme applied.
4. **Tab bar.** Docked, not floating: a white translucent surface, faint top border, soft shadow. Screens need no extra bottom padding. *(My call: simpler, and nothing hides behind the bar.)*
5. **Android.** The owner tests on an iPhone. Android is styled with `elevation` but isn't checked on a device. The plan records this as unverified.
6. **Plan file name.** `planSWMv1.3.2.md`, as the owner chose.
7. **Icons not in the web nav map.** Search, mail, lock, image placeholder and the bag mark come from the inline SVGs in the web pages and components (`pages/index.js`, `components/AuthField.js`, the product image placeholder) with the same viewBox and stroke.

## Left to the builder

- Exact component props and file names inside `src/components/`.
- How to fake the radial glows (circles, a second gradient, or none if it looks better).
- Shadow and elevation tuning per platform.
- The order screens are restyled in, and how tasks are grouped in the plan.
- Small spacing values the web doesn't define for a phone width.
