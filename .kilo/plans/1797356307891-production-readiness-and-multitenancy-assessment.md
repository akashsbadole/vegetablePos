# Veg POS — Self-Hosted Single-Shop Production Plan

**Decision (owner, 2026-12-16): self-host one shop.** No multi-tenancy, no SaaS. This plan hardens the current local-first app for trustworthy single-shop production use. Supersedes the assessment in this file's prior version (findings summarized in §1).

## 1. Baseline (already works — do not rebuild)

Offline-first billing in Dexie (products/bills/udhar/payments/held/settings), Zustand counter store, cash/UPI-QR/udhar checkout with rounding + GST split math, voice entry (hi/mr/en), hold/resume, 80mm browser print + bill share, products CRUD + CSV import/export, dashboard reports + udhar payments, settings, owner/staff auth, push-only Postgres backup sync. Verified: typecheck clean, 24 unit tests, POS+admin E2E green on desktop/tablet/mobile/mobile-landscape. Key defects driving this plan: staff/expired sessions can never sync (`src/auth.ts:68-72` redirects `/api/sync`), no backup/restore of IndexedDB, env-plaintext auth, no CI/lint, ad-hoc PG schema, SW cache name duplicated in two places.

## 2. Decisions & defaults (change only via Task 0 gate)

- **Topology**: one shop server (Next.js, `npm run start`), counter browser(s) on shop LAN. **v1 assumes one primary counter device** because sync is push-only; owner phone/other devices are read-only exports, not live second counters.
- **Postgres**: optional but **recommended configured** (`DATABASE_URL`) purely as backup; billing must never block on it (existing invariant).
- **Printing**: browser `window.print()` only for v1 (80mm default); no ESC/POS.
- **Auth**: keep env-based owner/staff for v1 (hardened, §3.2), no user-management UI.
- **Multi-tenancy, pull-sync/multi-device live counters, UPI payment verification, customer master, discounts/split-payments: out of scope** (listed in §7 as gated follow-ups).

## 3. Phase 1 — P0 production hardening (ordered tasks)

### Task 0 — Confirm two gates before coding (stop-and-ask if either differs)
1. Single primary counter device acceptable for v1? (If no → insert gated pull-sync phase §7 before go-live.)
2. LAN-only, or internet-facing? (LAN default. If internet-facing, HTTPS reverse proxy + `AUTH_URL` become mandatory checklist items in Task 5.)

### Task 1 — Fix sync authentication (`src/auth.ts`, `src/app/api/sync/route.ts`, `src/lib/sync.ts`)
- `authorized()`: for `/api/*` (except `/api/auth/*`) never redirect — return JSON `401` (no session) / `403` (staff on non-sync API). Allow staff `POST /api/sync`; keep staff page restrictions unchanged.
- Route: call `auth()` itself, require session, validate payloads (product `rate ≥ 0`, quantities ≥ 0, strings bounded), reject bodies > 5MB with 413, keep existing bill reconciliation; `PGSSL=true` must verify certs unless explicit `PGSSL_INSECURE=true`.
- Client: `syncNow` treats 401 as `'error'` without marking rows synced (already the non-OK path — verify), badge copy distinguishes "session expired, sign in again".
- Acceptance: staff session completes a real sync against a test PG; expired session shows sync-error and rows remain unsynced; owner flow unchanged. Add E2E or API test for staff sync + 401 JSON shape.

### Task 2 — Backup & restore (the IndexedDB is the database — protect it)
- Settings → Data: **Export full backup (JSON)** — settings, products, bills, udhar, udharPayments (exclude held carts and zustand cart) with `app: 'veg-pos-backup', version: 1, exportedAt`.
- **Import backup**: file picker, validate shape/version, confirm dialog showing counts + date, then restore in one Dexie transaction (replace all five tables), toast + reload-safe. Wrong/corrupt file = error, no partial writes.
- README runbook: PG `pg_dump` schedule for the sync DB, and the restore drill.
- Acceptance (manual drill + E2E where feasible): export → wipe site data → import → dashboard totals and udhar outstanding identical.

### Task 3 — Auth & config hardening (`src/auth.ts`, `.env.example`, README env section)
- Startup checks in production: refuse demo users when `NODE_ENV=production` unless explicit `AUTH_ALLOW_DEMO_USERS=true` **and** warn loudly; warn/fail on missing/short `AUTH_SECRET` (<32 chars) and on passwords equal to known defaults.
- Login rate limiting: simple in-process limiter (self-host = single process assumption, documented) keyed by email+IP, e.g. 10 failures/15min → 429-style delay/block via sign-in error path; unit-test the limiter logic.
- Host trust: remove hardcoded `trustHost: true`; trust `AUTH_URL` when set; forwarded-host derivation in `authorized()` only when `TRUST_PROXY=true`. Document LAN vs proxied setups.
- Fix README env section (currently documents wrong `NEXTAUTH_SECRET/NEXTAUTH_URL` names) to match `.env.example` (`AUTH_SECRET`, `AUTH_URL`, `OWNER_*`, `STAFF_*`, `DATABASE_URL`, `PGSSL`).
- Acceptance: demo credentials rejected in production by default; wrong-password attempts throttle; LAN login via IP still works with documented env.

### Task 4 — Audit stamps (cheap, survives later multi-device work)
- Add optional `cashier?: string` to `Bill` (`src/lib/pos.ts`); stamp from `useSession()` user email/name at checkout (`PosApp.tsx` checkout); no Dexie migration needed for optional field; sync column `cashier text` via existing `ALTER … IF NOT EXISTS` pattern + include in INSERT.
- Show cashier in Dashboard bill detail. Acceptance: new bills carry cashier; old bills render without it.

### Task 5 — Ops basics & repo hygiene
- CI: `.github/workflows/ci.yml` — `npm ci`, typecheck, unit, build, Playwright (install chromium; run `pos.spec.ts` + `admin.spec.ts` at least desktop; full matrix if time allows).
- Lint gate: add ESLint (Next core-web-vitals) + `lint` script; remove `eslint.ignoreDuringBuilds` from `next.config.mjs`; fix surfaced errors.
- `GET /api/health`: public, returns only `{ ok: true, syncDb: 'configured'|'none' }` (no data); exempt in middleware from redirect (still no-store). Add JSON 401 handling consistency with Task 1.
- PWA: single source for SW cache name — delete the `caches.open('veg-pos-v1')` pre-cache block in `PosApp.tsx:86-90` (SW fetch handler already runtime-caches GETs); bump SW cache to `veg-pos-v2`; add release checklist note (bump cache name each deploy). Add PNG icons 192/512 + 180 apple-touch from `public/icon.svg`, update `public/manifest.json`.
- Delete untracked root junk (`diag.mjs`, `probe.mjs`, `probe2.mjs`, `probe3.mjs`) — confirm with owner, they are not tracked.
- Acceptance: CI green on push; health endpoint responds; updated PWA installs with proper icons and never serves stale chunks across a deploy (verify by loading old page, deploying, reloading).

### Task 6 — Docs that match reality
- README: deployment runbook for self-host (build/start commands, env table, LAN vs `AUTH_URL`/proxy/HTTPS, PG backup + restore drill from Task 2, "single counter device" limitation, update procedure incl. SW cache bump). AGENTS.md: add `src/lib/store.ts` already noted; add `/api/health` + backup endpoints to API notes.

## 4. Phase 2 — POS completeness (after Phase 1, in order)

### Task 7 — Void bill (biggest missing correction path)
- `Bill.voided?: 0|1`, `voidReason?: string`, `voidedAt?: number`. Dashboard bill detail (owner only): Void → reason prompt → Dexie txn: flag bill, restore tracked stock, if udhar bill → settle/annotate its udhar record as voided (decision: mark udhar `settled` with note — implement as excluded-from-outstanding flag, do not delete history). Reports (`report.ts`) exclude voided from sales/tax/top/category. Print shows `VOID` watermark line. Sync: additive PG columns, voided bills still sync.
- Acceptance: voided bill disappears from KPIs/exports, stock restored, udhar due corrected, E2E covers cash void + udhar void.

### Task 8 — GST wiring (small)
- Replace free-text ambiguity: keep `shopState` for display, add `interState: boolean` setting (default false) passed to `billTax(lines, settings.interState)` at checkout; server recompute uses the same rule from stored bill flag `interState` instead of trusting `b.igst` presence. Completing per-SKU HSN/rate audit is owner data entry via existing Products UI — no code.
- Acceptance: inter-state ON produces IGST-only split locally and after sync; unit tests for both modes.

### Task 9 — Printer paper size
- Settings select: 80mm / 58mm / A4 → persisted in settings, used by `BillPrint` `@page` (A4 = normal margins); snapshot `paper` on bill? No — use current setting at print time (reprints follow current setup; document).

### Task 10 — Stock guardrails
- Checkout warns/blocks only when tracked stock would go **negative by more than an explicit override** — simpler v1: confirm dialog "Stock will go negative for X — continue?" (owner-fat-finger protection without changing offline semantics). Add reorder threshold field? Defer; low-stock stays ≤0. Out of scope: purchases/wastage ledger.

## 5. Validation (every phase)

- `npm run typecheck`, `npm run test` (extend unit tests per task: limiter, backup validation, void report exclusion, tax modes), `npm run build`.
- `npx playwright test` full (pos + admin, all 4 projects) — current suite must stay green; add E2E for Task 1 (staff sync/401), Task 2 (export/import round-trip), Task 7 (void).
- Manual drills before declaring production: (a) backup export→wipe→import totals match; (b) PG dump→restore to scratch DB; (c) staff login sync completes; (d) expired-session sync shows error badge, data intact; (e) deploy update with old tab open → reload serves new build; (f) print on the shop's actual 80mm printer.

## 6. Risks & rollback

- **Dexie schema**: prefer optional-field additions (no version bump) as in Task 4/7; any future `db.version(4)` must include upgrade test with a v3 fixture.
- **PG schema**: additive `ALTER … IF NOT EXISTS` only; rollback = old code ignores new nullable columns.
- **Auth changes can lock the shop out**: ship Task 3 behind documented env, keep demo-user escape hatch for LAN recovery, test login on all four E2E projects before deploy.
- **SW caching**: Task 5 cache-bump discipline is the rollback lever for stale-client incidents.

## 7. Explicitly out of scope (gated follow-ups, not this plan)

Multi-tenancy of any model; hosted SaaS (billing, provisioning, tenant admin); live multi-device counters (requires pull-sync v2 + server tokens — design only when Task 0 gate demands it); ESC/POS raw printing; weighing-scale drivers; UPI verification webhooks; customer master/CRM; discounts & split payments; purchase/inventory ledger; dark mode; full UI i18n.

## 8. Go-live checklist (self-host)

`AUTH_SECRET` strong + `OWNER_*` set, demo users off, `DATABASE_URL` set (or consciously local-only with Task 2 backups), backup export taken weekly (calendar reminder), PG dump cron if sync on, HTTPS/`AUTH_URL` if exposed beyond LAN, printer test print done, first real day run in parallel with paper khata, restore drill passed once.
