# Veg POS — audit completion: dashboard, redesign, CSV import, missing features

## Confirmed decisions (owner, this turn)

| Decision | Choice |
|---|---|
| Navigation | Real Next routes + shared shell: `/` POS, `/dashboard`, `/products`, `/settings`. Desktop sidebar, mobile top tab bar (must not collide with the mobile cart sheet). |
| Stock | **Tracked**: `stockQty` in milli-units of the product's unit (g for kg, ×1000 for pc/bunch), decremented at checkout in the same Dexie transaction. Oversell allowed (stock may go negative, shown as low/zero). |
| CSV import | Preview-first, **upsert by SKU**, invalid rows skipped with per-row reasons, file-level errors block import. Required columns: `name, sku, category, unit, price`. Optional: `description, stock, emoji, aliases, hsn, gstRate`. |
| Dashboard | Date-range presets (Today/7d/30d/custom, max 366 days): KPI cards, sales-by-day bar chart, payment-mode donut, top products, recent activity (bills + udhar events → bill detail/print/share). |
| Scope of gap fixes | Include partial udhar payments, Settings page, product CRUD+deactivate, bill history, seed-once guard, held visibility. **Void/edit bill deferred** (bills stay immutable). Dashboard-only: no expenses/profit/COGS. |
| Redesign | Calm/professional tokens (Inter via `next/font`, slate neutrals + emerald primary, calm white tiles on POS). POS keeps ≥52px targets and the 1-tap add→weight→pay flow; admin pages use normal 40–44px density. Light mode only. |
| Charts | Hand-rolled SVG components (no chart dependency — offline bundle budget), each with `aria-label` + visually-hidden data summary. |

Build on the previously delivered state (Playwright/Vitest green: 14 unit tests, E2E matrix desktop/tablet/mobile/mobile-landscape). Do not regress billing/GST-ready/print/share behaviour from that pass; preserve accessible names the E2E suite relies on where practical, and update tests where names/moves intentionally change (e.g. Settings leaving the drawer → `/settings`, Summary button → `/dashboard`).

## Audit findings (current state, evidenced)

**Present & working:** POS counter (`src/app/page.tsx` → `PosLoader` → `PosApp.tsx`), weight pad, voice hi/mr/en, cash/UPI QR/udhar checkout, hold/resume (max 2), 168-SKU seed catalog with packs (`src/lib/catalog.ts`), today-only Summary drawer with bill detail/print/share + CSV *export* of bills/udhar, offline SW, optional Postgres push-sync (`src/app/api/sync/route.ts`), GST-ready fields (default exempt).

**Missing / broken:**
1. **Single route only.** No dashboard page, no products screen, no settings page. Settings is buried at the bottom of the Summary drawer (`SummaryDrawer.tsx:120-141`) with uncontrolled `defaultValue`+onBlur inputs that never reflect later changes.
2. **No product management.** Only inline rate editing (`ItemGrid.tsx:34-48`). No add/edit/deactivate, no search by SKU, no emoji/unit/category editing. `Product` (`src/lib/pos.ts:10`) has **no `sku`, `description`, or stock** fields.
3. **No CSV import** of products (parser doesn't exist; `downloadCsv` at `pos.ts:115` is export-only).
4. **No stock tracking anywhere** — checkout never decrements; no low-stock signal.
5. **No history beyond today.** Bills query is `where('day').equals(day)` (`PosApp.tsx:42`); yesterday is unreachable. No charts (gray "chart" icon exists, no chart code).
6. **Udhar all-or-nothing**: `markPaid` flips settled 0→1 (`SummaryDrawer.tsx:55`); no partial payment, no payment history, no amount-paid tracking (`Udhar` schema `pos.ts:19`).
7. **Seed resurrection bug**: `seedProducts()` re-adds any catalog name missing from the DB on every launch (`pos.ts:44-56`) — any future delete/deactivate is undone next load.
8. **Identity fragility**: product `id` is a name slug; imported products need stable SKU identity, and two names can slug-collide. Bills reference `pid`, so ids must never be reused/changed for existing rows.
9. **Line/category gap**: `Line` snapshots have no `category` (`pos.ts:11`), so category sales reporting needs a product join (or a forward snapshot).
10. **Design debt**: `tailwind.config.ts` theme is empty, font is Tailwind default, header/buttons/tiles are ad-hoc classes with 4px black borders and saturated category fills; no shared Button/Card/Input primitives; emoji-only product identity.
11. **Held visibility**: on mobile with the cart sheet closed, held orders are invisible (they render inside the sheet, `CartPanel.tsx:95-103`).

Explicitly out of scope this pass: void/edit/refund of bills, expenses/profit/COGS, auth/multi-user, purchase/stock-inward ledger (stock is set manually or by import), hard-deleting products (deactivate only), server-required operation (Postgres sync stays optional).

## Phase 1 — Baseline & route shell (no behaviour change)

1. Re-run `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` — must be green before touching anything (known good from previous pass; record any drift).
2. Add routes `src/app/dashboard/page.tsx`, `src/app/products/page.tsx`, `src/app/settings/page.tsx`, each a client loader following the existing `PosLoader` pattern (`ssr:false` dynamic) so Dexie code never runs on the server. `/` stays the POS counter.
3. `src/components/shell/AppShell.tsx` (client): wraps non-POS pages (and renders nav above POS header content without duplicating PosApp's counter header): desktop left sidebar (logo/shop name, links POS/Dashboard/Products/Settings, sync status), mobile horizontal tab bar under the header; active-route styling via `usePathname`. POS page keeps its own header row but gains the same nav links (sidebar hidden on `/` mobile tab bar visible). Cart sheet z-index/close behaviour unchanged.
4. Design tokens in `tailwind.config.ts`: `fontFamily.sans` = Inter (`next/font/google` in `layout.tsx`, self-hosted at build — offline-safe), colors `brand` (emerald scale alias), `ink` slate-900; radius/shadow defaults. Add small primitives in `src/components/ui/` (`Button`, `Card`, `Field`/`Input`, `Badge`) used by admin pages first.
5. Replace the header "Summary" button target with a Dashboard link (`aria-label="Summary"` preserved for tests); SummaryDrawer keeps working during migration until Phase 6 removes settings from it.

## Phase 2 — Schema v3, identity, seed-once (one migration, do first among data work)

Dexie `version(3)` in `src/lib/pos.ts` — single migration covering everything below (avoid v4):

1. `Product`: add `sku: string` (unique index `&sku`), `description?: string`, `stockQty: number | null` (null = untracked; legacy rows null), `active: 0|1` (default 1). Backfill in upgrade/first-load: `sku = slug(name).toUpperCase()` (e.g. `ONION`, `ONION-500G` — gives imported price lists natural keys), `active=1`, `stockQty=null`. Existing `id`s never change.
2. `Line`: add `category?: CategoryId` snapshot, set at add-time (both tap and voice paths in `PosApp.tsx`). Old bills simply lack it (reports fall back to product lookup, else `other`).
3. Udhar partial payments: `Udhar.paidAmount: number` (default 0, backfill 0) + new `udharPayments` table `{id, udharId, amount, createdAt, note?}` indexed by `udharId,createdAt`. Outstanding = `amount - paidAmount`. Keep `settled` in sync: settled=1 iff paidAmount ≥ amount (set `settledAt` when it flips).
4. Seed-once guard: persist `catalogSeeded: true` in settings (or a meta row). `seedProducts()` runs only when the flag is absent; when products already exist without the flag, set the flag and seed nothing. Fresh installs seed the 168 catalog (now with `sku`), then set the flag. Deactivated/imported products are never resurrected. Add a Settings "Reseed sample catalog (fill missing SKUs only)" action for recovery.
5. Postgres (`src/app/api/sync/route.ts`): additive columns only — `pos_products.sku` (unique index, backfill from id slug upper), `description`, `stock_qty bigint`, `active boolean default true`; roll `paidAmount` into `pos_udhar` (`paid_amount` + payments synced how? — keep payments table sync minimal: add `pos_udhar_payments` table + push new payments; if simpler, sync only the updated `paidAmount`/`settled` fields on `pos_udhar` and note payment-level sync as follow-up — decide in code review, document choice). Local-first remains source of truth.
6. Inactive products: filtered out of POS grid, recents, search, and voice candidate list (`PosApp.tsx` passes active products to `parseVoice`). Their cart lines already added stay editable; bill snapshots unaffected.

## Phase 3 — CSV engine (pure, unit-tested) + template

New `src/lib/csv.ts` (hand-rolled, no dependency):

1. `parseCsv(text)`: RFC-4180-style state machine — quoted fields, embedded commas/newlines, `""` escapes, CRLF/LF, leading BOM strip (Excel). Returns `{headers, rows: {line, cells}[]}` or throws file-level errors.
2. `validateProductRows(rows, existingSkus)`: header normalisation (trim/lowercase) + alias acceptance is *not* offered (template is canonical) — required: `name, sku, category, unit, price`; optional: `description, stock, emoji, aliases, hsn, gstRate`. Unknown columns → warning list. Row rules: name 1–80 chars; sku `^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$`, unique within file; category accepts id (`leafy`) or label (`Leafy Greens`, case-insensitive) mapped via `CATEGORIES`, else error; unit ∈ `kg|bunch|pc`; price finite number >0, ≤ 2 decimals → paise int (`Math.round(v*100)`); stock blank → null (untracked), else number ≥0 converted to milli-units of that row's unit; `gstRate` 0–28 optional; `aliases` `;`-separated; `emoji` optional (fallback 🥬). Caps: 5,000 data rows, 1MB file.
3. Output a plan per row: `{action: 'create'|'update'|'error', sku, product?, errors[], warnings[]}` against current SKUs — **pure function**, unit-tested independently of Dexie. Update semantics: fields present in the row overwrite (blank optional cell = keep existing for updates, default for creates — document in UI copy). New products get `id` from a uniqueness-safe generator (slug of sku, suffix on collision), `sort = maxSort + rowIndex`, `active=1`, `dirty=1`.
4. Template: `downloadProductTemplate()` generating header + 3 clearly-example rows (`SAMPLE-001`…), plus a committed `public/products-import-template.csv` identical content for discoverability. Template rows are valid-but-obvious samples; UI warns to delete them before a real import.
5. Keep `downloadCsv` for exports; products export (all fields) reuses it in Phase 4.

## Phase 4 — Products page (`/products`)

Table-first manager (dense, professional): search (name/SKU/aliases/description), category filter, status filter (Active/Inactive/Low-stock/All), sortable-ish columns Name (emoji+variant), SKU, Category, Unit, Price ₹, Stock (qtyText or "—"), GST%, Actions. Pagination 50/page with count summary. Row actions: Edit (modal/inline form: name, sku [locked after create], category, unit, price, description, stock qty+unit display, emoji, aliases, hsn, gstRate, active toggle), Deactivate/Activate (confirm; deactivate hides from POS immediately, frees nothing, bills unaffected). "Add product" opens the same form. Header actions: **Import CSV** (Phase 3 flow: file picker → parse errors banner → preview table grouped Create/Update/Skip-with-reasons → Confirm import in one Dexie transaction → result toast with counts), **Download template**, **Export products CSV**. Inline rate-only edit mode on POS (`ItemGrid` editMode) is retained but now writes `dirty:1` as today.

## Phase 5 — Stock decrement + low-stock

1. In `PosApp.checkout` transaction (already `rw` over bills+udhar): add `db.products` to the transaction; for each line, if product `stockQty != null`, `stockQty -= line.qty` (milli-units), allow negative, set `dirty:1, updatedAt`. Lines whose product was deleted/deactivated mid-cart: skip decrement (snapshot still bills). Held carts do **not** reserve stock (document in UI copy on Products page).
2. POS tile: small "Low" badge when `stockQty != null && stockQty <= 0`; no blocking. Products page + Dashboard: low-stock count/list (stockQty ≤ 0, untracked excluded).
3. Whitecap: voice/tap adds do not check stock (speed first) — decrement is the only coupling.

## Phase 6 — Dashboard (`/dashboard`) + retire drawer settings

New `src/lib/report.ts` (pure aggregates, unit-tested): `salesInRange(bills, from, to)`, `byDay`, `byMode`, `topProducts(n)` (pre-round-off revenue, as today + label), `byCategory` (line.category ?? product lookup ?? other), `avgBill`, `itemCount`, tax collected Σ`taxTotal`. New `Udhar` outstanding computed with `paidAmount`.

Page (range state: Today | 7D | 30D | Custom inputs, default Today; query `db.bills.where('day').between(from,to)` capped 366 days via `useLiveQuery`):
- KPI cards: Total sales, Bills, Avg bill, Cash/UPI/Udhar split, Udhar due (current outstanding, not range-bound — label as such), Tax collected (hide card if always 0? show ₹0 — keep, it's truthful), Low-stock count → link `/products?filter=low`.
- Charts (hand-rolled SVG in `src/components/dashboard/charts.tsx`): daily sales bars, payment-mode donut (SVG stroke-dasharray), top-10 products horizontal bars. Each: `role="img"` + `aria-label` summary + `<details>` data table.
- Recent activity: merged feed (bills by `createdAt`, udhar created/settled/partial-payment events) latest 20 in range; bill tap expands shared `BillDetail` (extract from SummaryDrawer: billText + Print/Share buttons, props `onPrint`).
- CSV exports for the selected range (bills; udhar ledger) — reuse `downloadCsv`, filenames include range.
- SummaryDrawer: remove the Settings section (moved to Phase 7), keep today-quick-view content or delete drawer entirely in favour of redirecting "Summary" to `/dashboard` — **delete the drawer** once dashboard covers today+bills+udhar+top sellers; POS header Summary becomes a Link. Update E2E accordingly (dashboard covers the old assertions).

## Phase 7 — Settings page (`/settings`) + udhar partial payments UI

1. `/settings`: controlled forms with explicit **Save** buttons + saved-toast (fix uncontrolled-input drift): Shop (name, UPI ID, GSTIN, state), Billing (rounding, auto-print toggle), Voice (language, speak toggle), Data (Export bills CSV/range → link to dashboard, Import products → link, Reseed sample catalog button with confirm). Settings write path identical (`db.settings.put`).
2. Udhar partial payments (wherever udhar is listed — dashboard recent activity + a Udhar section/card with outstanding list): per-record "Record payment" (amount input defaulting to outstanding, validation 0 < amt ≤ outstanding, optional note) → Dexie transaction inserts `udharPayments` row + updates `paidAmount/settled`; "Mark fully paid" shortcut = record-payment(outstanding). Show paid/outstanding progress; settled records move to history with payment list. POS udhar checkout unchanged (creates record with paidAmount 0).

## Phase 8 — POS visual refresh (behaviour-identical)

1. Reskin `PosApp` header (use shell nav; keep ≥52px targets, search, category pills with `aria-pressed`), `ItemGrid` tiles → white cards, slate-200 border, category as small coloured dot + label (drop saturated `tile`/`badge` fills in `CATEGORIES` — keep label map), price typography from tokens. `CartPanel`/`WeightPad`/`VoiceBar`: token colours, softer borders, keep every flow, aria-label, and test-dangling text (`TOTAL`, chip labels, `CONFIRM CASH`…). Held orders: add a held-count chip on the mobile cart bar (closed sheet) opening the sheet (`CartPanel.tsx:85-88`).
2. Dashboard/Products/Settings built purely on tokens/primitives from day one (Phase 1) — POS reskin is last so functional work isn't destabilised.
3. Verify no E2E regressions beyond intentional locator updates; First Load JS stays sane (no chart lib; admin pages code-split by route).

## Phase 9 — Tests & verification

1. **Vitest units**: `csv.ts` parser (quotes/BOM/CRLF/embedded newline/bad-quote), validators (every row rule, duplicate SKU in file, file caps), upsert planner (create/update/error, blank-optional semantics); `report.ts` aggregates (range inclusivity, mode/category splits, tax sum ∈, avg-bill rounding); stock decrement math helper if extracted; udhar outstanding/settled flip logic.
2. **Playwright** (existing 4 projects): update Summary-drawer tests to dashboard/settings routes (rounding setting, udhar flow now record-payment, bill detail reprint); add specs: navigation shell active states + mobile tab bar; products search/filter + deactivate hides tile on POS; **CSV import**: upload fixture file (create + update + 2 error rows) → preview counts → confirm → POS shows new product with new price, re-import is idempotent; template download fires; stock: set stock 400g via import/edit → buy 500g → products page shows −100g/low + tile badge; dashboard: checkout 2 bills (cash+udhar) → KPI totals, chart present with accessible label, recent activity lists both, range preset filters; settings save persists across reload; partial udhar payment reduces outstanding, second payment settles.
3. A11y/responsive pass per project viewport: no horizontal overflow on `/dashboard|products|settings`, focus-visible, dialog labelling for import preview/edit modals, Escape closes modals.
4. Gates: `npm run typecheck`, `npm test`, `npm run build`, full `npm run test:e2e` green; manual: import the shipped template via Excel-saved copy (BOM path), print a bill from dashboard activity.

## Risks & non-goals

- Schema v3 is the point of no return for local data — migration must be additive/nullable; test with a v2-seeded browser profile (existing E2E fresh contexts plus one manual upgrade check).
- SKU backfill collisions: two products whose names slug-identically upper-case-collide (none in seed catalog — unit test asserts catalog SKUs unique).
- Sync server changes are additive-only; a no-DB deployment (default) must be unaffected.
- Out of scope (explicit): void/edit bills, expenses/profit/COGS, purchase entries, auth/users, dark mode, hard delete, payment-level Postgres sync if deferred in Phase 2.5 (document decision).
