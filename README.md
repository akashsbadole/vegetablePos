# Veg POS

A Point of Sale system for vegetable shops built with Next.js 14, React 18, TypeScript, and Tailwind CSS.

## Features

- **POS Interface**: Touch-friendly billing with item grid, barcode/SKU scanner input, product variants, cart, weight pad, electronic scale input, and tap/hold-to-talk voice ordering
- **Checkout**: Cash, UPI (static QR with optional signed webhook auto-confirmation), udhar credit, split payments, item/bill discounts, GST tax split, cash drawer pulse and network ESC/POS or browser printing
- **Queue Display**: Customer-facing `/queue` screen with large "Ready for pickup" tokens and preparing list (auto-refresh from the counter)
- **Held Carts**: Suspend and resume up to 20 carts (persisted locally)
- **Returns & Shifts**: Itemized returns/refunds (optional restock), shift/day-close cash reconciliation, audit log, wastage and stock-count adjustments
- **Dashboard**: Sales analytics with charts, discounts/voids excluded, bill detail with order status (preparing/ready/delivered), returns, udhar reminders via WhatsApp/SMS, CSV exports
- **Products Management**: Catalog management with custom categories, CSV template/import/export (barcode column), stock tracking with wastage/stock-count history
- **Multi-counter Tokens**: Configurable counter identity in Settings; shared token watermark via `/api/sync` when Postgres is enabled
- **Offline Support**: IndexedDB via Dexie (local-first source of truth)
- **Authentication**: NextAuth.js with credentials provider; staff/owner roles; public signed UPI webhook and staff-accessible queue

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS with custom design tokens
- **Database**: Dexie (IndexedDB) + PostgreSQL (optional sync)
- **Auth**: NextAuth.js v5 (credentials provider)
- **Testing**: Vitest (unit) + Playwright (E2E)
- **Charts**: Custom SVG charts (no external charting library)
- **Voice**: Web Speech API for voice item entry
- **QR Codes**: `qrcode` for bill printing

## Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Build

```bash
npm run build
npm run start
```

### Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e
```

### Type Checking

```bash
npm run typecheck
```

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── api/               # API routes
│   │   ├── auth/[...nextauth]/  # NextAuth endpoints
│   │   ├── health/        # Liveness + syncDb flag
│   │   ├── print/         # Raw ESC/POS over TCP (network thermal printer)
│   │   ├── reports/daily/ # Server-side daily report text for Postgres bills
│   │   ├── sync/          # Sync endpoint for PostgreSQL + shared token watermark
│   │   ├── upi/           # UPI payment intents (Postgres) + signed webhook
│   │   └── upi/webhook/   # Public HMAC-authenticated paid/failed notifications
│   ├── dashboard/         # Dashboard page
│   ├── queue/             # Customer-facing token queue display
│   ├── customers/         # Customer directory (bills + udhar)
│   ├── products/          # Products management page
│   ├── settings/          # Settings page
│   ├── login/             # Login page
│   ├── layout.tsx         # Root layout with providers
│   └── page.tsx           # Home (redirects to POS)
├── components/
│   ├── pos/               # POS components
│   │   ├── PosApp.tsx     # Main POS interface
│   │   ├── ItemGrid.tsx   # Product grid
│   │   ├── VariantSelector.tsx # Pack/variant picker
│   │   ├── CartPanel.tsx  # Cart drawer + checkout/payments/UPI/invoice
│   │   ├── BillPrint.tsx  # Printable bill (58/80mm/A4) with tax & split rows
│   │   ├── VoiceBar.tsx   # Voice recognition bar (tap or hold-to-talk)
│   │   ├── WeightPad.tsx  # Weight entry modal + scale input
│   │   └── PosLoader.tsx  # Loading state
│   ├── dashboard/         # Dashboard components
│   │   ├── DashboardApp.tsx
│   │   ├── BillDetail.tsx # Bill view, status, returns/refund, void, share report
│   │   ├── ShiftCard.tsx  # Shift/day-close cash reconciliation
│   │   ├── AuditCard.tsx  # Audit log viewer/export
│   │   └── charts.tsx     # SVG charts (DailyBars, ModeDonut, TopBars)
│   ├── queue/             # QueueApp.tsx (customer token display)
│   ├── customers/         # CustomersApp.tsx (directory + udhar settlement)
│   ├── products/          # Products components
│   │   └── ProductsApp.tsx
│   ├── settings/          # Settings components
│   │   └── SettingsApp.tsx
│   ├── auth/              # Auth components
│   │   └── LoginForm.tsx
│   ├── ui/                # Primitive UI components
│   │   └── primitives.tsx (Button, Card, Input, Field, Badge)
│   └── shell/             # Layout shell
│       └── AppShell.tsx
├── lib/                   # Core business logic
│   ├── pos.ts             # POS operations, types, DB schema, returns/shifts/stock/audit/reminders
│   ├── catalog.ts         # Product catalog seed data
│   ├── csv.ts             # CSV parsing and import/export
│   ├── report.ts          # Sales reports & analytics
│   ├── sync.ts            # Data synchronization
│   ├── escpos.ts          # Pure ESC/POS receipt builder
│   ├── print.ts           # Network print client with browser fallback
│   ├── scale.ts           # Serial scale frame parser + Web Serial helpers
│   ├── upi.ts             # UPI URI + payment intent API client
│   ├── products-i18n.ts   # Products page strings (en/hi/mr)
│   ├── store.ts           # Zustand counter store
│   └── voice.ts           # Voice recognition & TTS
├── auth.ts                # NextAuth configuration + staff API allowlist
├── middleware.ts          # Route protection
├── types/
│   └── next-auth.d.ts     # NextAuth type extensions
└── app/globals.css        # Global styles & CSS variables
```

## Key Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Build for production |
| `npm run start` | Start production server |
| `npm run typecheck` | Run TypeScript compiler check |
| `npm run test` | Run unit tests (Vitest) |
| `npm run test:e2e` | Run E2E tests (Playwright) |

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

```env
AUTH_SECRET=long-random-secret (npx auth secret)
AUTH_URL=http://localhost:3000        # canonical URL when behind a proxy / public HTTPS
OWNER_EMAIL=owner@yourshop.com
OWNER_PASSWORD=strong-password
STAFF_EMAIL=staff@yourshop.com        # optional
STAFF_PASSWORD=strong-password
DATABASE_URL=postgresql://... (optional, backup sync only)
PGSSL=false                            # true for managed Postgres needing TLS
TRUST_PROXY=false                      # true only behind your own reverse proxy
UPI_AUTO_CONFIRM_SECRET=long-random-secret  # optional UPI webhook HMAC secret (needs DATABASE_URL)
```

Never enable demo users (`AUTH_ALLOW_DEMO_USERS=true`) outside local dev/tests.

### Hardware, payments & multi-counter setup

Everything below is optional; each feature degrades to a local/manual fallback when not configured.

**Thermal ESC/POS printer & cash drawer** — Settings → *Hardware & receipt printing* → Printer mode *Network (ESC/POS)*, enter printer host (IP/hostname) and port (default 9100). `POST /api/print` opens a raw TCP connection from the **server process** to the printer and sends the ESC/POS receipt built by `src/lib/escpos.ts`; the printer must be reachable from the server host (same LAN or VPN). Enable *Open cash drawer on cash bills* to send the drawer pulse after cash receipts (or split cash payments). If the TCP send fails or times out (8s), the counter shows a notice and falls back to browser printing. Browser mode (default) always works via the system print dialog at 58mm/80mm/A4.

**Electronic weighing scale** — Settings → *Hardware & receipt printing* → Scale baud (default 9600). In the Weight Pad, connect a USB/serial scale (Web Serial; Chromium-based desktop browsers, HTTPS or localhost). The parser accepts common ASCII weight frames (e.g. `ST,GS,+  1.250kg` / `1.250 kg`) and fills the weight box; manual weight entry and the on-screen keypad remain available on all browsers/devices.

**UPI auto-confirmation** — The bill QR is a standard UPI URI (`pa=settings.upiId`, `am=total`, `tr=<ref>`, `tn=...`). Without extra setup, confirm receipt manually with *Payment received*. For automatic confirmation, set `DATABASE_URL` and `UPI_AUTO_CONFIRM_SECRET`:
- `POST /api/upi` with `{ "amount": <paise>, "ref": "<upi tr>" }` creates (or reuses a pending) row in `pos_payment_intents` and returns `{ id, status, ref }`; `GET /api/upi?id=<id>` polls status. Both return `503` when unconfigured, and the counter silently falls back to manual mode.
- A payment-notification forwarder (for example a UPI SMS/notification listener) calls the public `POST /api/upi/webhook` with JSON `{ "ref": "<tr>", "amount": <paise>, "status": "paid" | "failed" }` (or `"id"` instead of `"ref"`). Authenticate with `x-upi-signature: <hex HMAC-SHA256(rawBody, UPI_AUTO_CONFIRM_SECRET)>` or `x-upi-token: <UPI_AUTO_CONFIRM_SECRET>`. For `paid`, `amount` must be an integer ≥ the intent amount. Events are idempotent; incorrect amount or missing intent returns 400/404.

**Counters & shared tokens** — Settings → *Counter & tokens* lets you set Counter ID, Counter name (shown on bills and the queue screen) and Counter group. When Postgres sync is configured, `/api/sync` returns the group's daily token watermark (`sharedToken` / `sharedTokenDay`), and the next order uses `max(localNextToken, sharedToken + 1)`. Without Postgres, each device keeps its own local sequence; do not run two independently billed counters expecting shared tokens without sync.

**Queue display** — Open `/queue` on a customer-facing screen/tablet (staff login allowed). It shows today's bills in a large "Ready for pickup" token grid, a "Preparing" list and delivered count, refreshing from IndexedDB as counter status changes (`preparing` → `ready` → `delivered`). It reads the same browser profile's local data unless counters share a device; each browser has its own IndexedDB.

**Daily report sharing** — Dashboard end-of-day report uses `mailto:`/WhatsApp links with the locally computed summary (email/WhatsApp recipients set in Settings → *End-of-day report*). `GET /api/reports/daily` is an authenticated server-side variant that reads synced `pos_bills` from Postgres and returns report text plus `mailtoUrl` / `whatsappUrl`; it returns 503 without `DATABASE_URL`.

## Self-Hosted Production Runbook (single shop)

Veg POS is local-first: the counter browser's IndexedDB is the live database and billing never blocks on the network. Postgres (when `DATABASE_URL` is set) is a push-only backup. Run **one primary counter device** per shop — a second device does not live-sync (see Limitations).

### Deploy

```bash
npm ci
npm run build
npm run start -- -p 3000 -H 0.0.0.0   # LAN: bind all interfaces, open shop devices to this host
```

- LAN-only is supported (login by LAN IP/hostname). For access beyond the LAN, put a reverse proxy with HTTPS in front, set `AUTH_URL=https://your-domain`, `TRUST_PROXY=true`, and use strong `OWNER_PASSWORD`/`AUTH_SECRET` (≥32 chars).
- Health check: `GET /api/health` → `{ ok, syncDb }` (no data exposed).
- Update procedure: deploy new build, bump the cache name in `public/sw.js` (`veg-pos-vN`), restart. Old tabs pick up the new build on reload.

### Backups (do both)

1. **In-app full backup** (primary): Counter → Settings → Data → *Export full backup (JSON)* — settings, products, bills, udhar, payments. Take one after day-close and keep copies off-device. Restore via Settings → *Import backup…* (replaces all business data on that device).
2. **Postgres backup** (if sync enabled): schedule `pg_dump` of `DATABASE_URL` nightly and test a restore into a scratch database before trusting it.

Drill before go-live: export backup → wipe the browser's site data → import → confirm Dashboard totals match.

### Limitations (v1)

- Each browser/device keeps its own local IndexedDB; Postgres sync is a push-only backup, not live multi-device replication. Multiple billing counters get unique tokens via the shared watermark but do not see each other's live bills/products/customers or the same `/queue` data unless they share one browser profile/device.
- Network ESC/POS printing is raw TCP from the Node server host to the printer; it does not do discovery, cloud printing, or print from the browser directly to the printer's IP. Browser print (58/80mm thermal or A4) remains the fallback.
- UPI auto-confirmation needs a separate notification forwarder that signs webhook calls with `UPI_AUTO_CONFIRM_SECRET`; this app does not poll a bank/PSP API itself. Without it, confirm receipt manually on the shop's UPI app. UPI QR is payee-static (no dynamic PSP order IDs).
- Electronic scale input requires Web Serial (Chromium desktop, HTTPS or localhost) and a serial/USB scale emitting plain ASCII weight frames at the configured baud; manual entry remains available.
- Customer queue screen is read-only and reflects bills in that browser; no SMS/WhatsApp "order ready" push notifications.
- Voice ordering requires browser speech recognition support and an online connection for most browsers; tap or hold-to-talk modes are available in Settings.
- GST per product defaults to exempt (0%) until you classify HSN/rates on the Products page; bills are *Bill of Supply* while exempt.
- Returns/refunds are recorded locally (cash/UPI/udhar) and excluded from net sales; they do not call a payment gateway for UPI refunds.

## Architecture Details

### Database (IndexedDB via Dexie)

**Tables:**
- `products` - Product catalog with SKU, rate, category, unit, stock, GST, barcode, variants
- `categories` - Custom + default categories
- `bills` - Completed orders with line items, totals, tax split, discount, split payments, customer, counter, status, void info
- `udhar` - Credit accounts (customer debt) with reminder timestamps
- `udharPayments` - Partial payments against udhar (cash/upi, actor, note)
- `returns` - Itemized returns/refunds (method, restock flag, reason)
- `held` - Held/suspended carts (max 20)
- `shifts` - Shift/day-close cash reconciliation records
- `stockAdjustments` - Wastage and physical stock-count adjustments
- `audit` - Staff audit trail (voids, returns, payments, stock adjustments, shift close, reminders)
- `paymentIntents` - Local record of UPI auto-confirm intents/status
- `settings` - App settings (single row, key: 'app') including counter, printer, scale, voice mode

**Schema Version:** 4 (with migrations for new stores and settings fields; full backup/restore covers all tables)

### POS Types (`src/lib/pos.ts`)

- **Units:** `kg` | `bunch` | `pc`
- **Categories:** `leafy` | `staples` | `roots` | `seasonal` | `herbs`
- **Pay Modes:** `cash` | `upi` | `udhar` (checkout also supports `split` with validated payment parts)
- **Order Status:** `preparing` | `ready` | `delivered` (drives `/queue`)
- **Discounts:** rupee or percent, applied before round-off; bill tax is recomputed on the discounted taxable value
- **Rounding:** `none` | `rupee` | `half`
- **Money:** Integer paise (1₹ = 100 paise)
- **Quantity:** Integer milli-units (1000 = 1 kg/bunch/pc)

### GST Handling

- Fresh vegetables typically GST-exempt (0%)
- Per-product `gstRate` and `hsn` fields for taxable items
- Intra-state: CGST + SGST (split 50/50, rounded so CGST+SGST = total tax)
- Inter-state: IGST
- With GSTIN: bills print as "Bill of Supply" for exempt items

### Voice Recognition (`src/lib/voice.ts`)

- Supports Hindi, Marathi, English
- Natural language parsing: "2 kilo onion, 500 gram tomato"
- Number words: one/ek/एक, half/aadha/आधा, derh/डेढ़, etc.
- Marathi aliases: कांदा, बटाटा, टोमॅटो, etc.
- TTS feedback for added items, totals, tokens

### Catalog (`src/lib/catalog.ts`)

- 89 base products across 5 categories
- Pack variants auto-generated (250g, 500g, 1kg) for common items
- Rate in paise, GST rate defaults to 0
- Voice aliases for common Hindi/Marathi names

### CSV Import/Export (`src/lib/csv.ts`)

- Required columns: `name`, `sku`, `category`, `unit`, `price`
- Optional: `description`, `stock`, `emoji`, `aliases`, `hsn`, `gstRate`, `barcode`
- Categories accept default labels/ids or custom categories created on the Products page
- Barcode: 1–64 chars of letters/digits/`.`, `_`, `-`; must be unique (checked against existing products and within the file)
- Import preview with create/update/error classification; all-or-nothing per-row errors
- Duplicate SKU detection, validation rules; export includes barcode column
- Wastage / physical stock count adjustments recorded from the Products row action with history and CSV export

### Reports (`src/lib/report.ts`)

- Sales by day, payment mode split (split payments attributed to each part's mode)
- Top products by revenue (pre round-off)
- Category-wise revenue
- Discounts total, tax collected, voided-bill exclusion
- Udhar outstanding tracking; returns summary and CSV export
- Text report builder used by Dashboard share links and `/api/reports/daily`

### Sync (`src/lib/sync.ts`)

- Pushes dirty products, unsynced bills, udhar, udhar payments, returns, shifts, stock adjustments, audit entries, payment intents to `/api/sync`
- Server validates/sanitizes rows and upserts all tables; returns `{ sharedToken, sharedTokenDay }` for the counter group
- Local-first: never blocks billing; client marks rows synced only on successful response
- Returns `ok` | `nodb` (no Postgres configured) | `error` | `auth`

### Esc/POS & Printing (`src/lib/escpos.ts`, `src/lib/print.ts`)
- Pure receipt builder (`buildEscPos`, `buildReceiptLines`) usable in Node; supports 58/80mm widths, GST/tax rows, discounts, split payments, UPI QR, drawer pulse
- `printBillNetwork` POSTs to `/api/print`; server sends raw bytes over TCP (`node:net`) with timeout and falls back to browser print on failure

### Scale & UPI (`src/lib/scale.ts`, `src/lib/upi.ts`)
- Serial frame parser accepts common ASCII weight frames and converts to milli-units
- Web Serial connector requests a port, reads frames, auto-disconnects cleanly
- UPI URI builder includes `pa`, `am`, `tr` reference, and note; intent client calls `/api/upi` with graceful manual fallback on 503/network errors

## UI Design System

### Colors (Tailwind config)
- **Brand:** Emerald scale (`brand-600` = #059669)
- **Ink:** #0f172a
- **Payment modes:** cash (green), upi (indigo), udhar (red)
- **Surfaces:** Material 3 inspired tokens
- **Semantic:** primary, secondary, tertiary, error, surface variants

### Typography
- **Display:** "Red Hat Text"
- **Body:** "Instrument Sans"
- **Mono:** "Red Hat Mono"

### Touch Targets
- Minimum 44px height (`min-h-[44px]`)
- `touch-action: manipulation`
- `-webkit-tap-highlight-color: transparent`

### Responsive
- `short:` variant for landscape phones (max-height: 520px)
- Mobile-first with tablet/desktop breakpoints

## Key Components

### PosApp.tsx (Main POS)
- Live queries for products, bills, held orders, settings, recent items
- Cart persisted to localStorage; inline rate editing; quick-add row
- VoiceBar integration with tap or hold-to-talk mode (offline-friendly fallback)
- Barcode wedge scanner listener and SKU/barcode search lookup
- Variant selector for 250g/500g/1kg packs and product variants
- Hold/resume up to 20 carts (named/phone optional)
- Checkout with cash/UPI/udhar/split payments, discounts, GST split, UPI auto-confirm intent polling, auto-print (browser or network ESC/POS), cash drawer pulse
- WeightPad with manual keypad and optional serial scale input
- Keyboard shortcuts (`/` search, `Escape` clear/close)

### DashboardApp.tsx
- Date range presets: today, 7d, 30d, custom
- KPI cards: sales, avg bill, udhar due, tax collected (+ discounts in sub-label)
- Charts: DailyBars (SVG bar), ModeDonut (SVG donut), TopBars (horizontal bars)
- Activity feed with bill/udhar/payment events; bill detail panel (status buttons, return/refund, void for owner, print/share)
- Udhar management with partial payments, mode/actor audit, WhatsApp/SMS reminder links
- End-of-day report share via email/WhatsApp
- Returns list and CSV, ShiftCard, AuditCard, Bills/Udhar/Returns CSVs

### ProductsApp.tsx
- Search (name/SKU/barcode/description/aliases), category filter (default + custom), status filter (active/inactive/low)
- Pagination (40/50/100/all), en/hi/mr UI language
- Edit modal with full fields including barcode and custom category creation
- CSV import with preview (max 5000 rows), template download, export with barcode
- Stock tracking (decremented at checkout) with low-stock badges
- Wastage / stock count adjustment modal with preview + history + CSV export

### SettingsApp.tsx
- Shop: name, UPI ID, GSTIN, state
- Billing: rounding (exact/₹1/₹0.50), auto-print, payment/report prefs
- Voice: language (hi-IN/mr-IN/en-IN), speak toggle, tap vs hold-to-talk mode
- Counter & tokens: counter ID, name, group, current shared token display
- Hardware & receipt printing: printer mode (browser/network), host/port, scale baud, open cash drawer on cash bills
- Data: reseed catalog, full backup export/import

## Testing

### Unit Tests (Vitest)
- Location: `tests/unit/`
- Tests: `pos.test.ts`, `csv-report.test.ts`, `backup-void.test.ts`, `store.test.ts`, `voice.test.ts`, `ratelimit.test.ts`, plus feature suites for discounts/payments/returns/shifts/stock/reminders/escpos/scale/upi
- Mocks Dexie with `vi.mock('dexie')` or fake-indexeddb where needed

### E2E Tests (Playwright)
- Location: `tests/e2e/`
- Tests: `pos.spec.ts`, `admin.spec.ts`
- Helpers in `tests/e2e/helpers.ts`

## License

MIT