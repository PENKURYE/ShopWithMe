# ShopWithMe v1.3.3: Startup Skeleton for Web and Mobile (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the app checks whether the user is logged in, show the "ShopWithMe" shell with pulsing placeholder shapes, instead of a blank screen on mobile and jumping nav links on web.

**Architecture:**
- **Mobile:** a `Skeleton` block and a `StartupSkeleton` screen built from the existing `Screen`/theme, rendered by `RootNavigator` while `loading`.
- **Web:** a `StartupSkeleton` component plus `.skeleton` CSS, rendered by `Layout` in place of the page while `loading`. The nav shows only the brand during that time.
- No auth, routing or data changes.

**Tech Stack:** Expo SDK 58 / React Native 0.88.1 (`Animated`, `AccessibilityInfo`), Next.js 16 pages router, plain CSS.

**Spec:** `docs/superpowers/specs/2026-12-03-startup-skeleton-design.md`

## Global Constraints

- **No new dependencies** in any package. No `app.json`, no `expo-splash-screen`.
- **No artificial delay:** the skeleton shows only while `loading` from `useAuth()` is true.
- **Look:**
  - Placeholder colour `rgba(104,114,143,0.12)`.
  - Radii: card 19, pill 999, text bar 6.
  - Pulse: opacity 1 → 0.5 → 1, about 1s per half, looping.
- **Reduced motion turns the pulse off:**
  - web: `@media (prefers-reduced-motion: reduce)`;
  - mobile: `AccessibilityInfo.isReduceMotionEnabled()` plus its `reduceMotionChanged` event.
- **Accessibility:**
  - The container is busy and labelled "Loading ShopWithMe…": web `aria-busy="true"` plus a visually hidden label; mobile `accessibilityLabel` with `accessibilityState={{ busy: true }}`.
  - The individual placeholder shapes are hidden from screen readers.
- **Colours:**
  - Mobile colours come from `apps/mobile/src/theme.js`: add `skeleton: 'rgba(104,114,143,0.12)'`.
  - No hex or rgba literals in screen or component files, except `globals.css` on web.
- **Starting point:**
  - Work on branch `startup-skeleton`, created from `master`.
  - Before branching, the owner decides what to do with the uncommitted v1.3.2 follow-ups (upload paths, quantity controls, Profile address layout). Don't mix them into this branch's commits.
- **Expo:** start it from `D:\Project\ShopWithMe` (uppercase `D:`), with `REACT_NATIVE_PACKAGER_HOSTNAME` set to the Wi-Fi IP.

## Testing Note

There's no UI test harness, and the spec forbids new dependencies. Verification is:
- **Mobile:** a full iOS bundle compile, using `lazy=false` against the running Metro.
- **Web:** an HTTP check of the server-rendered HTML.
- **On device:** the checks listed in each task, done by the owner in Expo Go and the browser.

`npm test` in `apps/mobile` and `backend` must stay green.

## Review Focus

1. **A web user with an expired token.** The skeleton shows, the `/me` call fails with 401, the token is cleared, and the logged-out page appears. The skeleton must never get stuck. Check in Task 2.
2. **Web server render.** The HTML for `/` contains the skeleton and none of the Log in / Sign up / Cart links, so there's no flash of logged-out links. Check in Task 2 with `curl`.
3. **Reduce Motion switched on while the skeleton is visible (mobile).** The pulse stops, and the loop doesn't keep running in the background. Check in Task 1.
4. **Unmount mid-animation.** When the login check finishes, the skeleton unmounts and the `Animated.loop` is stopped in the effect cleanup, with no "update on unmounted component" warnings. Check in Task 1.
5. **Small phone (320pt) and narrow browser (360px).** The 2-column grid and the tab bar placeholders fit without horizontal overflow. Check in Tasks 1 and 2.

---

### Task 1: Mobile startup skeleton

**Files:**
- Modify: `apps/mobile/src/theme.js`: add `colors.skeleton`.
- Create: `apps/mobile/src/components/Skeleton.js`
- Create: `apps/mobile/src/components/StartupSkeleton.js`
- Modify: `apps/mobile/src/navigation/RootNavigator.js`: replace `if (loading) return null;` with `if (loading) return <StartupSkeleton />;`.

**Interfaces:**
- **Produces** (default exports):
  - `usePulse() → Animated.Value | 1` in `Skeleton.js` (named export).
    - Starts an `Animated.loop` of two `Animated.timing` steps (1 → 0.5 → 1, 1000ms each, `useNativeDriver: true`).
    - Stops it in the effect cleanup.
    - Returns the plain number `1` while reduced motion is on, reading `AccessibilityInfo.isReduceMotionEnabled()` and subscribing to `reduceMotionChanged`.
  - `Skeleton({ width, height, radius = 6, style, opacity })`: an `Animated.View`.
    - `backgroundColor: colors.skeleton`, `borderRadius: radius`.
    - `importantForAccessibility="no-hide-descendants"` and `accessibilityElementsHidden`.
    - `opacity` is passed in by the parent, so one loop drives every block.
  - `StartupSkeleton()`: no props.
- **Consumes:** `Screen` (`safeTop`, `padded={false}`), `GlassCard`, `Icon`, and `theme`'s `colors`, `radii`, `type`.

- [ ] **Step 1: Branch.** From `D:\Project\ShopWithMe`: `git switch -c startup-skeleton`.
- [ ] **Step 2: Implement `Skeleton.js`** (`usePulse` and `Skeleton`) per the interfaces above.
- [ ] **Step 3: Implement `StartupSkeleton.js`.**
  - The root is a `Screen safeTop padded={false}`, wrapped in a `View` with `accessible`, `accessibilityLabel="Loading ShopWithMe…"` and `accessibilityState={{ busy: true }}`.
  - **Header** (centred, like Marketplace): the `bag` Icon (30, `colors.blue`), real "ShopWithMe" text at `type.pageTitle`, then a `Skeleton` subtitle bar (width 220, height 12).
  - **Search:** a `Skeleton` pill (full width, height 48, radius `radii.pill`), with a 16 horizontal margin.
  - **Grid:** 4 `GlassCard`s with `padding={0}`, in 2 rows of 2. Use the same cell maths as `MarketplaceScreen`: list padding 10, each cell width `'50%'` with `paddingHorizontal: 6`. Each card has:
    - a `Skeleton` image area, height 150, radius 0 at the top;
    - 3 bars: widths `'40%'`/`'85%'`/`'30%'`, heights 10/14/16.
  - **Tab bar placeholder:** a `View` pinned to the bottom, with the `colors.tabBar` background and a `glassBorder` top border. It holds 4 evenly spaced columns, each a 24×24 `Skeleton` (radius 6) above a 40×8 `Skeleton`, plus padding for the bottom safe-area inset.
  - Every `Skeleton` gets the single `opacity` from `usePulse()`.
- [ ] **Step 4: Wire `RootNavigator`** with the one-line change above, plus the import.
- [ ] **Step 5: Compile and test.**
  - Run: `curl -s -o /dev/null -w "%{http_code}" "http://<wifi-ip>:8081/apps/mobile/index.bundle?platform=ios&dev=true&hot=false&lazy=false&transform.engine=hermes&transform.routerRoot=app"`. Expected: `200`.
  - Run: `npm --prefix apps/mobile test`. Expected: all pass.
- [ ] **Step 6: Owner device check in Expo Go.**
  - Relaunch the app: the skeleton shows between Expo's loader and Login / Marketplace, never blank white.
  - The pulse is smooth.
  - With iOS Reduce Motion on, the blocks are static.
  - There's no horizontal overflow on the phone.
- [ ] **Step 7: Commit**

```bash
git add apps/mobile/src/theme.js apps/mobile/src/components/Skeleton.js apps/mobile/src/components/StartupSkeleton.js apps/mobile/src/navigation/RootNavigator.js
git commit -m "feat(mobile): startup skeleton instead of a blank screen while auth loads"
```

### Task 2: Web startup skeleton

**Files:**
- Create: `apps/web/components/StartupSkeleton.js`
- Modify: `apps/web/components/Layout.js`:
  - `:114`: read `loading` from `useAuth()` too.
  - `:168-250`: render the `<nav className="top-nav">` only when `!loading`.
  - `:252`: render `<main className="site-main">{loading ? <StartupSkeleton /> : children}</main>`.
- Modify: `apps/web/styles/globals.css`: append the skeleton styles.

**Interfaces:**
- **Produces:** `StartupSkeleton()` (default export, no props).
- **Consumes:** the existing `.marketplace-panel`, `.product-grid` and `.product-card` classes, so the grid has the real sizes.

- [ ] **Step 1: Implement `StartupSkeleton.js`.**
  - Root: `<section className="startup-skeleton" aria-busy="true" aria-live="polite">` with `<span className="visually-hidden">Loading ShopWithMe…</span>`. Add a `.visually-hidden` rule if `globals.css` has none.
  - Hero: a title bar (`.skeleton.skeleton-title`), a subtitle bar, and a search pill (`.skeleton.skeleton-pill`), all centred.
  - Grid: a `.marketplace-panel` containing a `.product-grid` with 6 `<article className="product-card">`. Each card has a `.skeleton.skeleton-image` (height 174, matching `.product-image`) and 3 `.skeleton.skeleton-line` bars, 40% / 85% / 30% wide.
  - Every `.skeleton` element has `aria-hidden="true"`.
- [ ] **Step 2: Append the CSS to `globals.css`.**
  - `.skeleton`: `background: rgba(104,114,143,0.12)`, `border-radius: 6px`, `animation: skeleton-pulse 2s ease-in-out infinite`.
  - `@keyframes skeleton-pulse { 0%, 100% { opacity: 1 } 50% { opacity: .5 } }`.
  - Size classes: `.skeleton-title` (220×30), `.skeleton-pill` (width `min(560px, 100%)`, height 48, radius 999), `.skeleton-image` (100% × 174, radius 0), `.skeleton-line` (height 12, margin 8px 16px).
  - `@media (prefers-reduced-motion: reduce) { .skeleton { animation: none } }`.
- [ ] **Step 3: Gate `Layout`** with the three changes listed under Files.
- [ ] **Step 4: Check the server-rendered HTML.**
  - Run: `curl -s http://localhost:3000/ | grep -c 'startup-skeleton'`. Expected: `1` or more.
  - Run: `curl -s http://localhost:3000/ | grep -cE '>Log in<|>Sign up<'`. Expected: `0`.
- [ ] **Step 5: Check in the browser.**
  - **Logged in, slow network:** with DevTools throttled to "Slow 4G", the skeleton shows, then the page appears with no nav-link jump.
  - **Expired token:** set an invalid `token` in `localStorage` and reload. The skeleton shows, then the logged-out Marketplace appears and the token is gone.
  - **Reduced motion:** with "prefers-reduced-motion: reduce" emulated, the skeleton doesn't pulse.
  - **Narrow window:** at 360px width there's no horizontal scroll.
- [ ] **Step 6: Run the tests.** Run `npm --prefix apps/mobile test` and `npm --prefix backend test`. Expected: all pass.
- [ ] **Step 7: Commit**

```bash
git add apps/web/components/StartupSkeleton.js apps/web/components/Layout.js apps/web/styles/globals.css
git commit -m "feat(web): startup skeleton and brand-only nav while auth loads"
```
