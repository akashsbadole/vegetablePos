# Vegetable POS — speed, Playwright, GST audit, billing accuracy, print/share

## Confirmed decisions (from owner, 2026-12-15)

| Decision | Choice |
|---|---|
| GST | **Audit first, then decide.** No GST code until registration/product evidence is in. |
| Devices | Tablet + laptop/desktop + mobile, all responsive. Speed is primary (crowded counter). |
| After checkout | **Print + share + token.** Browser print (no vendor SDK), token + voice retained. |
| Playwright | Install `@playwright/test` + browsers, run against **production build** (`next build` + `next start`). |
| Catalog | **150+ items with variants/packs** (not just the 20 seed items). |
| Topology | **Single counter.** Postgres sync stays optional/best-effort backup; local IndexedDB is source of truth. No cross-device token lock. |

No effort estimates. "Not a tax advisor" applies: GST-invoice decisions below need owner/CA sign-off at the Gate (Phase 1) before code is written for them.

## Current state (evidence)

- Stack: Next 14.2 / React 18.3, Tailwind 3.4, Dexie 4 (IndexedDB `veg-pos`, v1) — `package.json`, `src/lib/pos.ts:35-36`. Scripts only: `dev/build/start/typecheck`. No lint script; `next.config.mjs` ignores ESLint during builds.
- Money/qty model is sound in principle: integer paise, integer milli-units (g for kg; 1000 = 1 bunch/pc) — `src/lib/pos.ts:8-10,53-54,65-67`. `lineTotal = round(rate*qty/1000)`, `roundTotal` = none/rupee/half.
- **GST: absent everywhere.** No GSTIN/state/HSN/tax-rate on `Product`, `Line`, `Bill`, `Settings`, or Postgres schema (`src/lib/pos.ts:9-19`, `src/app/api/sync/route.ts:8-22`). Grep for gst/tax/cgst/sgst/igst/HSN finds nothing in app code.
- **Playwright: absent.** No `playwright.config.*`, no `tests/`, no `@playwright/test` dependency (one transitive lockfile mention only).
- No receipt/print/share/bill-detail view. Checkout = DB write + toast + speech (`PosApp.tsx:99-122`). Summary exports CSV only (`SummaryDrawer.tsx:25-38`).
- Catalog: 20 seed items, single flat `Product {rate, unit}` — `pos.ts:38-46,48-57`. No variants/packs, no aliases stored (voice aliases are a hardcoded map in `voice.ts:19-40` keyed by seed ids — will break for new SKUs).
- Offline-first POS loop works: tiles → cart → `WeightPad` (kg chips/keypad, ₹-amount mode) → cash (tendered/change)/UPI QR/udhar → hold/resume (max 2) → `tokens` from 101/day. Voice order hi/mr/en (`voice.ts`).

## Phase 0 — Setup & baseline (do first, unblocks everything)

1. `npm ci` (lockfile present), verify Node ≥18/20 available; record versions. `npm run typecheck` and `npm run build` must pass before any change; fix pre-existing failures first and log them.
2. Confirm `DATABASE_URL` presence: app must work fully without it (`.env.example`); Playwright Phase 7 must pass with no DB (sync returns `503/nodb`, `sync.ts:14`).
3. Snapshot current behaviour as the regression baseline: manually step through add → weight → cash checkout → Summary totals, note totals for a fixed basket. Playwright tests in Phase 7 encode this.

## Phase 1 — GST audit GATE (blocking: no tax schema/invoice code until signed off)

Owner/CA supplies, implementation agent records the outcome in `Settings`/docs before coding:

1. **Registration status**: unregistered (below threshold), normal scheme, or composition? GSTIN? State (place-of-supply determines CGST+SGST vs IGST)? Approx turnover band?
2. **Per-product classification for all 150+ SKUs** (Phase 2 inventory): fresh/unprocessed vs packaged/branded/frozen/cut/processed. Fresh vegetables are generally nil-rated/exempt (Notification 2/2017-Central Tax (Rate), Schedule I — verify HSN per item, e.g. Ch. 07/08 fresh produce vs taxable processed/packaged lines in Ch. 20/21 etc.). Every SKU gets: HSN, GST category (`exempt` | rate %), and price basis (rate shown is ₹ inclusive/exclusive of tax — currently treated as final price).
3. **Decision tree to implement** (exactly one branch):
   - **A. Unregistered, exempt-only** → no GST charged, no GSTIN on bill, no tax columns displayed. Keep model unchanged; optionally store `gstCategory=exempt` per SKU for future-proofing.
   - **B. Registered, exempt-only** → *Bill of Supply* (CGST Act s.31(3)(c)): GSTIN + shop details on bill, HSN-wise exempt summary, ₹0 CGST/SGST lines, cannot collect tax.
   - **C. Registered, mixed taxable+exempt** → *Tax Invoice* (s.31): per-line HSN + GST %, CGST/SGST split for intra-state / IGST inter-state, tax breakup on bill/CSV/sync, price-inclusive back-calculation (`taxable = price × 100/(100+rate)` if inclusive).
   - **D. Composition** → its own invoice/rate restrictions; only if audit says so.
4. Deliverable of the gate: a filled classification table (SKU → HSN → category/rate) + written branch choice. Tax breakup math, invoice fields, and Postgres columns in Phases 3/6/8 are conditional on this branch. Tests for GST are written *after* the gate (Phase 7.12).

## Phase 2 — Catalog for 150+ items with variants/packs

1. **Owner supplies the real price list before schema work**: for each sellable SKU — name (en + hi/mr aliases for voice/search), emoji/category, selling unit, variant/pack definition (e.g. loose-per-kg vs 250g/500g/1kg pack, bunch size), ₹ rate, sort/favourite order, HSN+GST category (from Phase 1).
2. **Model choice (recommended: flat SKU rows)** — a variant is its own `Product` row (`packQty`/`variantLabel` added, e.g. `onion-500g-pack`), so existing `Line{pid,rate,qty}`, cart, voice-alias and sync code keep working with no nested-variant refactor. Add Dexie **v2** migration preserving v1 bills (old `Line`s are snapshots — never rewrite them). Reject nested `variants[]` unless inventory proves a need (it would touch every cart/bill/sync surface).
3. Replace/extend `SEED` with an importable catalog file (JSON/CSV in repo) loaded once via `seedProducts()`-style guard; keep emoji+category tiles but add: search over name+aliases (already substring on name only — extend to aliases), "frequent/recent" row, and category-first navigation. At 150+, scanning a flat tile grid is the main speed risk — search + recents + favourites must be the primary path.
4. Voice aliases (`voice.ts:19-40`) become data-driven from catalog aliases instead of a hardcoded map keyed to seed ids.

## Phase 3 — Billing accuracy (fix + prove, independent of GST branch)

Known defects to fix, each with a failing-then-passing test:

1. **₹-amount → qty drift** (`WeightPad.tsx:22`): `qty = round(amountPaise*1000/rate)` loses a paisa (₹10 of ₹30/kg onion → 333g → ₹9.99). Decide policy (nearest-g quantity, display actual `lineTotal`) and test it; never display the typed amount as the line total.
2. **Keypad backspace stuck qty** (`WeightPad.tsx:25-33`): deleting to empty leaves the last qty applied (`q=0` guard). Empty buffer must not silently keep stale qty — define behaviour (keep last valid but visually clear, or revert to chip qty) and test.
3. **Double-checkout duplication** (`PosApp.tsx:99`): no busy guard on `checkout()` (unlike `runSync`'s `busy` ref). Confirm button must disable while the Dexie transaction runs; double-tap = one bill. Also guard `hold()` similarly.
4. **Round-off consistency**: `roundTotal` is applied in cart/checkout/speech/UPI QR, but Summary "top sellers" revenue uses unrounded `lineTotal` (`SummaryDrawer.tsx:17-22`) so it won't reconcile with TOTAL SALES. Either reconcile (allocate round-off, or label top-sellers as pre-round-off) — pick one, document, test cart == toast == stored bill == Summary == CSV for rounding modes none/rupee/half.
5. **Cash tendered/change** (`CartPanel.tsx:42-49`): free-text `parseFloat` path and "confirm defaults tendered = total" need explicit behaviour; confirm must stay blocked when tendered < total; change = tendered − **rounded** total. UPI QR amount must equal that same rounded total to 2dp (`CartPanel.tsx:25`).
6. **Rate editing writes** (`ItemGrid.tsx:21-22`): `onChange` fires a Dexie write per keystroke (e.g. typing "30" writes "3"). Commit on blur/Enter (or debounce), clamp ≥0, convert ₹→paise once (`Math.round(v*100)`, already in `PosApp.tsx:83`).
7. **Qty/voice edge table**: kg grams vs kg toggle (`WeightPad.tsx:23`), bunch/pc fractions (½ bunch = 500 milli), voice heuristic `v>=50 ⇒ grams` (`voice.ts:72`) ambiguity cases ("2 onion", "500 tomato", "50 rupees onion"), `qtyText` formatting at 333g / 1.5 kg / 2.5 bunch (`pos.ts:71-72`), zero-rate divide-by-zero in amount mode.
8. **Per-line rounding policy** (`pos.ts:65`): keep round-per-line (Σ of rounded lines = subtotal) and pin it with table-driven examples in tests; document that total-of-rounded ≠ round-of-exact can differ by a few paise.
9. **Server trust** (`route.ts:55-59` inserts client totals verbatim): if Postgres sync is used, recompute subtotal/total from `lines` server-side and reject/log mismatches. Single-counter scope: this is integrity, not concurrency.
10. Add **pure unit tests** for `pos.ts` money/qty functions and `voice.ts:parseVoice` (table-driven, the cases above). Minimal runner choice: Vitest devDep *or* extend Playwright with an `api`-style spec importing the pure modules — implementation agent picks one and states why; do not add both.

Out of scope unless owner adds it at the gate: discounts, bill void/edit after checkout, returns. Bills are immutable snapshots.

## Phase 4 — Crowd speed (measure first, then fix the hot path)

Performance budgets to assert in Playwright (local, excl. sync/print): tile-tap → line visible <100ms; checkout-confirm → cart cleared + toast <300ms; search over full catalog <50ms per keystroke.

1. **Mobile cart friction (biggest known cost)**: tapping a tile sets `selected`, but `WeightPad` only renders inside the *open* cart drawer (`CartPanel.tsx:119`) — on mobile that's tile → open sheet → tap line → pad. Plan: after adding a kg item, surface quick chips (100g/250g/500g/1kg) inline (tile popover or auto-open pad) without opening the full sheet; one-tap path tile→qty→CASH→confirm.
2. **Re-render hot spots** (verify with React profiler/Playwright trace before optimising): whole `ItemGrid` re-renders on every cart change via `cartText` (`PosApp.tsx:70,194`) — memoize tiles; day's bills loaded even when Summary closed (`PosApp.tsx:35`) — lazy-load on drawer open; `localStorage` cart write per keystroke (`PosApp.tsx:48`) — debounce/coalesce during keypad entry.
3. **Responsive matrix**: mobile portrait bottom-sheet (flatten nested scrolls `CartPanel.tsx:104,121` — pad + total + pay must not fight in two scroll regions), tablet portrait 768–1024 (side cart `md:w-[35%]` vs grid width — check tile min 124px doesn't crush), desktop ≥1280 (side cart + wider grid, keyboard: `/` focuses search, Esc closes pad/drawer), landscape-short <520px height (existing `short:` variant).
4. Keep voice as a secondary fast path (push-to-talk already); fix its feedback so a mis-hear never silently corrupts the cart (existing heard/note bar in `VoiceBar.tsx:77-81` is the model).
5. `Hold` limit of 2 (`PosApp.tsx:87`) silently disables — show reason toast when tapped at limit; consider making limit a setting only if owner asks.

## Phase 5 — UI polish & accessibility (no redesign)

Keep the big-target, high-contrast counter aesthetic (52–64px targets, 124px+ tiles, `globals.css` touch rules). Fix specifically:

1. Tiles are `<button>`s with emoji+text — add `aria-label` ("Onion, ₹30 per kg, in cart 500 g"), visible focus rings on all interactive elements (currently mostly absent), `aria-live` for toast/listening/feedback regions.
2. Category selected state relies on `ring` + others at `opacity-70` (`PosApp.tsx:188-190`) — add non-colour cue (`aria-pressed` + check); verify badge/container contrast per category (`pos.ts:23-29`) against WCAG AA for large text, especially 11px category labels — bump small text to ≥12px.
3. `SummaryDrawer` is a custom overlay: add `role="dialog"`, `aria-modal`, Esc to close, focus trap + return-focus; same treatment for the mobile cart sheet.
4. Number inputs (rates, tendered): `inputMode` is set — also hide spinners consistently, commit-on-blur (Phase 3.6), and keep min-targets ≥48px. Respect `prefers-reduced-motion` for `animate-pulse`/`active:scale-95`.
5. Empty states exist (no-match, no-sales, no-udhar) — keep; add a first-run hint state for the empty cart on desktop too.

## Phase 6 — Receipt: print + share + token (browser print)

1. **Bill detail view** from the saved `Bill` snapshot (lines, rates, subtotal, round-off, total, mode, tendered/change, token, day/time, shop name): reachable from Summary bill list and right after checkout, without mutating the bill. Any GST fields render **only** per Phase 1 branch (Bill of Supply vs Tax Invoice vs plain exempt bill).
2. **Browser print styles**: `@media print` — counter UI hidden, bill only; 80mm thermal target (monospace, ~48mm content width, dashed separators, big total) with clean A4 fallback. Auto-print toggle in Settings, **default OFF** (printing must never slow the queue by surprise); if ON, print fires only after the Dexie transaction commits and a print failure never invalidates the saved bill.
3. **Share**: Web Share API where available + WhatsApp (`wa.me`) text bill + copy-to-clipboard fallback. UPI QR on the bill view reuses the existing QR generation with the exact final total.
4. Voice token/total announcement after checkout stays, unchanged.

## Phase 7 — Playwright (production build, all devices)

Setup:

1. `npm i -D @playwright/test`, `npx playwright install chromium` (+webkit/mobile Safari emulation if budget allows — Chromium device emulation is the minimum).
2. `playwright.config.ts`: `webServer` = `npm run build && npm run start` on a fixed test port, `reuseExistingServer: false` in CI-style runs (service worker in `PosApp.tsx:58-65` and `public/sw.js` only activates in production — dev-server tests would fake offline behaviour). Projects: `desktop` 1366×768, `tablet` 1024×768 (touch), `mobile` 390×844, `mobile-landscape` 844×390 (exercises `short:` variant). `trace: 'on-first-retry'`, screenshot/video on failure. Workers=1 (IndexedDB/localStorage isolation is per-context; serial avoids port/SW cache cross-talk).
3. Test isolation helper: fresh context per test (clears IndexedDB `veg-pos` + `localStorage vpos.cart`), seed rates via UI (Edit Rates mode) or a test-only catalog import — never via live mic.

Suites (E2E unless noted):

1. Smoke: app loads, 150+ catalog renders or seeds, search finds item, no console errors.
2. Add flows: tap tile (kg/bunch/pc), cart badge/qty text, re-tap increments by 1 unit.
3. `WeightPad`: chips 100g–5kg, keypad grams↔kg toggle, amount mode (Phase 3.1 cases), backspace (3.2), bunch/pc fractions.
4. Cart ops: qty change reflects line total, remove, clear, persisted across reload, hold→resume→checkout, hold-limit feedback.
5. Checkout: cash exact/change/short-blocked, UPI panel shows QR when UPI ID set (set via Summary Settings) and amount matches total, udhar requires name → appears in ledger → mark paid.
6. Rounding: none/rupee/half — cart total == spoken/toast == stored bill == Summary totals == CSV row (parse the downloaded CSV in-test).
7. Summary: by-mode splits, top-sellers reconciliation (Phase 3.4), day rollover not required (manual note only).
8. Offline: `context.setOffline(true)` after prod load → checkout still saves, offline badge shows; reload served by SW; back online → sync badge clears (with no DB: `nodb` "local only" state). Intercept `/api/sync` to force 503/500 variants.
9. Voice: do **not** test live `SpeechRecognition` in CI — cover `parseVoice` in the Phase 3.10 unit tests (hi/mr/en amounts, remove/clear/hold/total intents, ambiguous quantities).
10. A11y/responsive: keyboard-only path (Tab to tile, Enter adds, `/` search, Esc closes), focus-visible present, no horizontal overflow at each project viewport, screenshots attached on failure for visual check (no brittle pixel snapshots by default).
11. Print: `page.emulateMedia({media:'print'})` on bill view → bill-only print layout present, counter UI hidden; assert auto-print OFF default emits no print call.
12. GST (post-gate only): per Phase 1 branch — exempt branch asserts no tax lines/GSTIN absent-or-present as specified; taxable branch asserts per-line HSN/rate and CGST+SGST (or IGST) sums reconcile to the paise against totals, on screen, CSV, and sync payload.

## Phase 8 — Sync & schema (runs after Phases 1–3 settle)

1. Dexie v2 migration: catalog/variant fields (+ GST fields only if branch B/C), preserving v1 data; `Settings` gains: shop GSTIN/state (branch-dependent), auto-print toggle, printer width (80mm default).
2. Postgres: additive nullable columns only if the GST branch or sync validation (3.9) requires them; old rows remain valid. Sync stays push-only, never blocks checkout (current `runSync()` after save is the pattern to keep).
3. Single-counter token generation stays local (`Math.max(100,…)+1` inside the checkout transaction, `PosApp.tsx:105-107`) — now guarded against double-submit (3.3).

## Verification & acceptance checklist

- [ ] `npm run typecheck` clean; `npm run build` clean; no new console errors in Playwright runs.
- [ ] GST gate signed off in writing; invoice branch matches it on screen/print/CSV (or explicitly no-GST branch A with rationale logged).
- [ ] Billing table-driven tests pass incl. amount-mode drift, backspace, double-tap checkout, all rounding modes, tendered<total block.
- [ ] Playwright green on all 4 projects against production build, incl. offline suite; traces/screenshots on any failure reviewed.
- [ ] Speed budgets (Phase 4) met or deviations measured and recorded; manual pass on one real phone + tablet in portrait & landscape.
- [ ] Print proof on an actual 80mm thermal printer (or OS "print to PDF" of the 80mm layout if no printer available — call this out explicitly, don't claim hardware verification).
- [ ] Catalog loaded: 150+ SKUs with variants, aliases working in search + voice spot-checks (hi/mr/en basic phrases).
- [ ] Regression: seeded 20-item flow from Phase 0 baseline still totals identically.

## Remaining open inputs (needed from owner, not blockers to starting)

1. GST audit answers (Phase 1) + CA sign-off if branch B/C/D; classification for packaged/processed SKUs.
2. The 150+ SKU price list with variants, aliases, sort order (Phase 2.1).
3. Default rounding mode for the shop (currently `none`) and whether auto-print should ever default on at this venue.
4. Any discount/void/return requirement — assumed **none** (Phase 3 scope note); confirm.
