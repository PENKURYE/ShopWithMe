# Startup Skeleton (Web + Mobile): Design

**Date:** 2026-12-03 · **Size:** small change

## Intent

No splash screen. The app should open straight into its normal layout, showing "ShopWithMe" and grey pulsing placeholders, while it checks whether the user is logged in. Then the real screen replaces the placeholders. Web and mobile should look and behave alike.

Today, mobile shows a blank white screen during that check (`RootNavigator` returns `null`). Web shows the nav with logged-out links that then jump, and an empty content area.

## Goals

- **Mobile:** replace the blank screen with a startup skeleton.
- **Web:** show the same startup skeleton during the first login check.
- **Same look on both:** the "ShopWithMe" brand, a placeholder search pill, a 2-column grid of placeholder product cards, and a slow pulse.
- **Reusable:** skeleton building blocks that per-screen skeletons (option B) can use later.

## Non-goals and anti-goals

- No native splash screen, no `app.json`/`expo-splash-screen`, and no new packages on either side.
- No per-screen skeletons for Marketplace, Cart and so on. That's option B, later.
- **No artificial delay.** The skeleton shows only for as long as the login check actually takes, never a minimum time.
- No change to auth logic, routing or which screen opens afterwards.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| **1 (picked)** | Plain shapes with a pulse: React Native's built-in `Animated` on mobile, a CSS keyframe on web | Small, no dependencies, easy to reuse; a pulse rather than a moving shimmer |
| 2 | A moving gradient shimmer (`expo-linear-gradient` plus a CSS gradient) | Slightly more polished, but more code and harder to keep matching |
| 3 | A skeleton library | New dependency with no web equivalent, so the two looks diverge. Ruled out |

## Design

**Shared look.**
- Placeholder blocks use a pale blue-grey (`rgba(104,114,143,0.12)`) on the existing gradient background.
- Corners match the real component: card 19, pill 999, text bar 6.
- The pulse fades opacity between 1 and 0.5 over about 1 second, in and out, repeating.

**Mobile.**
- **Building blocks:** a `Skeleton` block component (width, height, radius) that shares one looping `Animated` value. Use the native driver.
- **Startup screen:** a `StartupSkeleton` built from the existing `Screen` with `safeTop`. It shows:
  - the bag icon and "ShopWithMe" in real text, not a placeholder;
  - a placeholder bar for the subtitle;
  - a search pill;
  - 4 placeholder product cards in 2 columns, each with an image area plus 3 text bars;
  - a placeholder tab bar of 4 icon and label pairs, drawn by hand because the navigator isn't mounted yet.
- **Where:** `RootNavigator`'s `if (loading) return null` becomes `return <StartupSkeleton />`.

**Web.**
- **Where:** `Layout` reads `loading` from `useAuth()`.
- **While loading, the nav:** shows the "ShopWithMe" brand only. None of the Marketplace / Cart / Orders / Log in / Profile links render, so nothing jumps.
- **While loading, the page:** the page component is replaced by a `StartupSkeleton` with the same parts as mobile: header bar, search pill, and a product grid of 6 placeholder cards using the real `.product-card` sizes.
- **CSS:** `.skeleton` blocks and `@keyframes skeleton-pulse` go in `globals.css`.
- **Server render:** `loading` starts as `true`, so the server-rendered HTML already contains the skeleton. The first paint is the skeleton, not a blank page.
- **Reduced motion:** the pulse turns off with `prefers-reduced-motion` on web. On mobile it turns off when `AccessibilityInfo.isReduceMotionEnabled()` is true.
- **Accessibility:**
  - The skeleton container is `aria-busy="true"` with a hidden "Loading ShopWithMe…" label on web, and `accessibilityLabel` on mobile.
  - The placeholder shapes themselves are hidden from screen readers.

**My calls:**
- The same Marketplace-shaped skeleton shows on every web route during startup, even on a deep link like `/orders`. The mismatch lasts only as long as the login check.
- Guests with no saved login on web get the skeleton only until the first client render, which is about one frame. That's intended.

## Verification

- **Mobile:** relaunch the app in Expo Go. Between Expo's loader and Login or Marketplace, you see the skeleton, never blank white. Turning on Reduce Motion stops the pulse.
- **Web:**
  - **Server render:** `curl /` returns HTML containing the skeleton markup and no Log in / Sign up links.
  - **Logged in, slow network:** in a browser with a token and the network throttled, the skeleton shows and then the page appears, with no nav links jumping.
  - **Reduced motion:** with `prefers-reduced-motion` on, the skeleton doesn't pulse.
- **Tests:** mobile `npm test` and backend tests stay green. There's no UI test harness, as before.

## Left to the builder

- Exact spacing and number of text bars per card.
- Whether the pulse loop lives in a small hook or a context provider on mobile.
