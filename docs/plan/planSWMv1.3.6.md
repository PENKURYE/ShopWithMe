# ShopWithMe v1.3.6: Marketplace Views, Dark Mode and Khmer Language (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved by the owner on 2026-12-04. All decisions use the ✅ recommended choice (D1 whole app, D3 first in current sort, D9 add both Expo packages). The owner tests mobile in Expo Go.

**Goal:** On web and mobile:
1. The Marketplace gets **two more view styles**, **Featured** and **List**, next to today's **Grid**.
2. A **Dark mode** setting: **Device · Light · Dark**.
3. A **Language** setting in Profile: **English · ខ្មែរ (Khmer)**.

**Architecture:**
- **Three phases, each shippable on its own:** (1) views, (2) dark mode, (3) language. The owner can approve and ship Phase 1 before deciding on the others.
- **Shared rules** both apps need (filters, Featured split, theme choice, translation lookup and the English/Khmer word lists) live once in `packages/shared`, tested with the existing `node --test` suite in `apps/mobile/test`.
- **One preferences provider per app** holds the theme, language and view choices and saves them on the device.
- **No backend changes.**

**Tech Stack:** Next.js 16 pages router (web), Expo SDK 58 / React Native 0.88.1 (mobile), `@shopwithme/shared` (CommonJS).

## Decisions (approved)

✅ = chosen.

| # | Question | ✅ Recommended | Alternative |
|---|----------|---------------|-------------|
| D1 | How far do dark mode and language reach? | **Whole app**, buyer pages first, then Seller Center. Half-dark or half-English looks broken. | Marketplace + nav + Profile only |
| D2 | Which languages? | **English + Khmer.** Another language later = one more word-list file. | More now |
| D3 | Which product is the "Featured find"? | **The first product in the current sort/filter.** No backend change. | New "featured" switch sellers set (database change + Seller Center UI) |
| D4 | Where are theme / language / view saved? | **On each device.** | On the user's account (database + API change), follows the user everywhere |
| D5 | Logged-out visitors (Profile needs login) | Use the **device's theme and language**; change after login. | Also a small switcher on the Login page |
| D6 | Prices in Khmer | Keep **`$12.34`** with normal digits. | Khmer digits (០១២) |
| D7 | Extras in the screenshots (headline "Find something good.", category chip row) | **Not copied.** Only the Featured and List layouts. | Copy the new header too |
| D8 | Product text (titles, descriptions, seller names) | **Not translated** (sellers write it). The 3 known category names are translated. | — |
| D9 | Two official Expo packages | **Allow `expo-system-ui`** (Device mode on Android builds) and **`expo-localization`** (reads the phone's language). | No new packages: Android may ignore Device mode outside Expo Go; phone language falls back to English |

**Runtime:** the owner tests in **Expo Go** (as in v1.3.5). Expo Go already includes `expo-system-ui` and `expo-localization`; installing them keeps a later development build working the same way.

## Global Constraints

- **No new dependencies**, except the two Expo packages if D9 is approved (`npx expo install …`).
- **Saved values:**
  - Web `localStorage`: `swm.theme`, `swm.locale`, `swm.view`.
  - Mobile `expo-secure-store` (already installed): `swm_theme`, `swm_locale`, `swm_view`.
  - Theme: `system` | `light` | `dark` (default `system`). Language: `en` | `km` (default: device language if Khmer, else `en`). View: `grid` | `featured` | `list` (default `grid`).
- **Saved values load after the first render** (in an effect), so web never shows a hydration warning.
- **Language names** always show in their own script: `English`, `ខ្មែរ`.
- **Missing translation** shows the English text, never a raw key or `undefined`.
- **Web:** before writing `_document` or loading fonts, read the matching guide in `apps/web/node_modules/next/dist/docs/` (this Next.js version differs from older ones; see `apps/web/AGENTS.md`).
- **Expo:** start it from the uppercase drive path (`D:\`), with `REACT_NATIVE_PACKAGER_HOSTNAME` set to the Wi-Fi IP.
- **Branch:** create `marketplace-views-theme-language` from `master`. Ask the owner before merging.

## Out of Scope (named, not built)

- A "featured" flag sellers can set (see D3).
- Saving preferences on the user account (see D4).
- Translating product titles, descriptions, seller names, emails or server error messages.
- Languages other than English and Khmer.
- The new headline / category chips from the screenshots (see D7).

## Testing Note

There's no UI test harness. Verification is:
- **Logic:** new tests in `apps/mobile/test/` (`marketplace.test.js`, `preferences.test.js`, `i18n.test.js`), run with `npm --prefix apps/mobile test`.
- **Web compile:** `npm --prefix apps/web run build` succeeds.
- **Mobile compile:** a full iOS bundle compile against the running Metro (`lazy=false`), as in v1.3.3.
- **On device / browser:** the checks in each task, done by the owner.

`npm test` in `apps/mobile` and `backend` must stay green.

## Review Focus

1. **Khmer text cut off.** Khmer letters stack above and below the line; tight line height or fixed-height buttons, chips, pills and tab labels can clip them. All Khmer text must show fully. (Task 10.)
2. **White flash on web load** when Dark is saved. Must not flash. (Task 5.)
3. **Device mode follows the OS live** (e.g. phone switches to dark at sunset) without a reload or restart. (Tasks 5 and 7.)
4. **Featured view with 0, 1, 2 or 3 products** and long titles: no empty column or broken layout. (Tasks 1–3.)
5. **Web hydration:** no React hydration warning when the saved theme or language differs from the default. (Tasks 2, 5, 10.)

---

## Phase 1: View styles (Grid · Featured · List)

### Task 1: Shared marketplace rules

**Files:**
- Create: `packages/shared/src/marketplace.js`: everything from `apps/mobile/src/services/productFilters.js` (same names), plus:
  - `VIEW_MODES = ['grid', 'featured', 'list']`
  - `splitFeatured(products)` → `{ hero, side, rest }`: `hero` = first product or `null`, `side` = next 2, `rest` = the remainder.
- Modify: `packages/shared/src/index.js`: export it.
- Delete: `apps/mobile/src/services/productFilters.js`; `MarketplaceScreen.js` imports from `@shopwithme/shared`.
- Move: `apps/mobile/test/productFilters.test.js` → `marketplace.test.js`, plus a `splitFeatured` test for 0, 1 and 4 products.
- Modify: `apps/web/pages/index.js`: use the shared filter, sort and budget rules instead of its own copy.

- [ ] **Step 1: Branch.** `git switch master`, `git switch -c marketplace-views-theme-language`.
- [ ] **Step 2: Test first**, then move the code until `npm --prefix apps/mobile test` passes.
- [ ] **Step 3: Web uses the shared rules.** `npm --prefix apps/web run build` passes; filters, sort and the budget dialog behave as before.
- [ ] **Step 4: Commit:** `refactor: share marketplace filter rules between web and mobile`.

### Task 2: Web Featured and List views

**Files:** Modify `apps/web/pages/index.js`, `apps/web/styles/globals.css`.

- **Switcher:** 3 icon buttons (Grid, Featured, List) at the right of the toolbar, a radio group with labels. Choice saved as `swm.view`.
- **Grid:** today's layout, unchanged.
- **Featured** (screenshot 1): big hero card on the left (~60%) with a "Featured find" pill and a white info bar (title, `seller · category`, price). The next 2 products stack on the right as side cards (image left, text right). The rest follow below as side cards in 2 columns. Under 760px wide: one column. 1 product: hero full width.
- **List** (screenshot 2): one row per product: rounded thumbnail, category / title / seller, price on the right.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Browser check** at desktop and phone width, each view with 0, 1, 3 and 10+ products; a product with no image shows the placeholder.
- [ ] **Step 3: Commit:** `feat(web): marketplace featured and list views`.

### Task 3: Mobile Featured and List views

**Files:** Modify `apps/mobile/src/screens/MarketplaceScreen.js`, `apps/mobile/src/components/Icon.js` (add `featured`, `list` icons).

- **Switcher:** icon-only segmented control after Filter / Sort. Saved as `swm_view`.
- **Grid:** today's 2-column list.
- **Featured:** hero card full width (image 220 high) at the top, then the rest as side cards (110×110 image left, text right). The list needs a new `key` when its column count changes.
- **List:** compact rows (72×72 thumbnail, text, price right).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Device check:** each view with 0, 1, 3, 10+ products; pull-to-refresh still works.
- [ ] **Step 3: Commit:** `feat(mobile): marketplace featured and list views`.

---

## Phase 2: Dark mode (Device · Light · Dark)

### Task 4: Shared theme rule

**Files:** Create `packages/shared/src/preferences.js` (export from index); test `apps/mobile/test/preferences.test.js`.

- `THEME_MODES = ['system', 'light', 'dark']`
- `resolveTheme(mode, deviceIsDark)` → `'light'` or `'dark'`. An unknown mode acts like `system`.

- [ ] **Step 1: Test:** `system`+dark device → dark; `system`+light → light; `light`+dark device → light; `dark`+light device → dark; unknown+dark device → dark.
- [ ] **Step 2: Implement** until the tests pass.
- [ ] **Step 3: Commit:** `feat(shared): theme mode rule`.

### Task 5: Web appearance setting

**Files:** Create `apps/web/lib/PreferencesContext.js`, `apps/web/pages/_document.js`. Modify `apps/web/pages/_app.js`, `apps/web/pages/profile.js`.

- **`_document` script** runs before the page draws: reads `swm.theme`, checks the device setting, sets `data-theme` on `<html>`. This stops the white flash.
- **Provider** (`usePreferences()` → `themeMode`, `setThemeMode`, `theme`, `viewMode`, `setViewMode`): saves the choice, follows the device live while on Device. Takes over the `swm.view` saving from Task 2.
- **Profile:** new **Preferences** card with **Appearance: Device · Light · Dark**.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Browser check:** choose Dark, reload: no white flash. Choose Device, switch the computer's theme: the page follows without reload.
- [ ] **Step 3: Commit:** `feat(web): appearance setting`.

### Task 6: Web dark colours

`globals.css` has about 560 colours written directly into the styles and only 20 shared colour variables, so this is the biggest web task.

**Files:** Modify `apps/web/styles/globals.css`.

- Define about 25 named colours in `:root` (background, card, border, text, muted text, blue, soft blue, danger, success, shadow, input, background glows…), with dark values under `[data-theme='dark']`.
- Replace the written-in colours with the named ones.

- [ ] **Step 1: Buyer pages** (background, nav, Marketplace, product page, cart, orders, profile, login/register, dialogs, dropdowns). Browser check every buyer page in both themes: text readable, no leftover white boxes. **Commit:** `feat(web): dark theme for buyer pages`.
- [ ] **Step 2: Seller Center.** Same check. **Commit:** `feat(web): dark theme for Seller Center`.

### Task 7: Mobile appearance setting

**Files:**
- Create `apps/mobile/app.json` with `"userInterfaceStyle": "automatic"` (without it, iOS always reports light). The app has no config file today, so first run `npx expo config --type public` and copy every value it shows into the new file, so nothing else changes. If D9 is approved: `npx expo install expo-system-ui`.
- Create `apps/mobile/src/context/PreferencesContext.js`: `usePreferences()` → `themeMode`, `setThemeMode`, `theme`, `colors`, `viewMode`, `setViewMode`; plus `useThemedStyles(createStyles)`, which rebuilds a screen's styles when the theme changes. Takes over the `swm_view` saving from Task 3.
- Modify `apps/mobile/src/theme.js`: `palettes = { light, dark }` with the same colour names; keep the old `colors` export (light) until Task 8 finishes.
- Modify `App.js` (provider), `RootNavigator.js` (dark navigation theme), status bar style, `ProfileScreen.js`: **Preferences** section with **Appearance: Device · Light · Dark** chips.

- [ ] **Step 1: Test:** `palettes.dark` has exactly the same colour names as `palettes.light`.
- [ ] **Step 2: Implement** until the tests pass.
- [ ] **Step 3: Commit:** `feat(mobile): appearance setting`.

### Task 8: Mobile screens follow the theme

Today 31 files set their colours once when they load, so they can't switch. Each changes to `const styles = useThemedStyles(createStyles)` with `createStyles = (colors) => StyleSheet.create({...})`.

- [ ] **Step 1: Components** (Button, Chips, GlassCard, Icon, Notice, PhotoPicker, ProductImage, QuantityStepper, RangeSlider, Screen and its background glows, Skeleton, StartupSkeleton, StatusPill, TextField) and the tab bar / headers. **Commit:** `feat(mobile): dark mode for components`.
- [ ] **Step 2: Buyer screens.** **Commit:** `feat(mobile): dark mode for buyer screens`.
- [ ] **Step 3: Seller screens**, then remove the old light-only `colors` export. **Commit:** `feat(mobile): dark mode for seller screens`.
- [ ] **Step 4: Device check:** every screen in Light and Dark; Device mode follows the phone live; status bar icons readable.

---

## Phase 3: Language (English · ខ្មែរ)

### Task 9: Shared translation and word lists

**Files:** Create `packages/shared/src/i18n/index.js`, `en.js`, `km.js`; test `apps/mobile/test/i18n.test.js`.

- `LOCALES = [{ code: 'en', label: 'English' }, { code: 'km', label: 'ខ្មែរ' }]`
- `translate(locale, key, vars)`: looks in the chosen language, then English, then returns the key. Fills `{name}`-style blanks. With `count`, picks the `_one` / `_other` wording when present (e.g. "Show 1 product" / "Show 8 products").
- `pickLocale(saved, deviceLanguages)`: the saved language if valid, else Khmer if the device language starts with `km`, else English.
- `categoryLabelKey(name)`: translation key for Electronics, Fashion, Home & Living; `null` for any other category, which then shows its name as written.
- Keys are dotted: `marketplace.title`, `filters.price.under25`, `profile.appearance`, …

- [ ] **Step 1: Test:** Khmer key returns Khmer; a key with no Khmer returns English; a missing key returns the key; 1 vs 8 products wording; `pickLocale(null, ['km-KH'])` → `km`; `pickLocale('xx', ['fr-FR'])` → `en`; every Khmer key also exists in English.
- [ ] **Step 2: Implement** until the tests pass.
- [ ] **Step 3: Commit:** `feat(shared): English and Khmer translations`.

### Task 10: Both apps use the translations

**Files:** web `PreferencesContext.js` (+ `locale`, `setLocale`, `t`), `_document.js` (also sets `<html lang>`), every page and component with text. Mobile `PreferencesContext.js` (same), every screen and component with text, tab and header titles. Phone language: `expo-localization` if D9 is approved, otherwise the built-in `Intl` setting, falling back to English.

- **Profile → Preferences → Language: English · ខ្មែរ** on both apps.
- **Khmer styling (web):** under `:lang(km)`, font stack `"Noto Sans Khmer", "Khmer UI", "Khmer Sangam MN", sans-serif` (Noto loaded as the Next 16 font guide says), line height 1.6, and no uppercase / letter spacing on category labels.
- **Khmer styling (mobile):** taller `lineHeight` in the text styles; the phone's own fonts already include Khmer.

- [ ] **Step 1: Web buyer pages.** **Commit:** `feat(web): Khmer for buyer pages`.
- [ ] **Step 2: Web Seller Center.** **Commit:** `feat(web): Khmer for Seller Center`.
- [ ] **Step 3: Mobile buyer screens.** **Commit:** `feat(mobile): Khmer for buyer screens`.
- [ ] **Step 4: Mobile seller screens.** **Commit:** `feat(mobile): Khmer for seller screens`.
- [ ] **Step 5: Check in Khmer** on both apps: no cut-off letters, no English left, no raw keys. A phone set to Khmer opens in Khmer.
- [ ] **Step 6: Khmer review.** Send `km.js` to a native Khmer speaker and apply their fixes.
- [ ] **Step 7: Run the tests.** `npm --prefix apps/mobile test`, `npm --prefix backend test`, web build, bundle compile: all pass.
- [ ] **Step 8: Ask the owner** before merging `marketplace-views-theme-language` into `master`.

---

## Size

| Phase | Tasks | Size |
|-------|-------|------|
| 1 Views | 1–3 | Small to medium |
| 2 Dark mode | 4–8 | **Large**: changes almost every style in both apps |
| 3 Language | 9–10 | **Large**: every piece of UI text in both apps, plus Khmer review |
