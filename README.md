# Veg POS

A Point of Sale system for vegetable shops built with Next.js 14, React 18, TypeScript, and Tailwind CSS.

## Features

- **POS Interface**: Touch-friendly billing with item grid, cart, weight pad, and voice input
- **Dashboard**: Sales analytics with charts and bill history
- **Products Management**: Catalog management with CSV import/export
- **Settings**: Shop configuration, GST rates, and preferences
- **Offline Support**: IndexedDB via Dexie for offline billing
- **Authentication**: NextAuth.js with credentials provider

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
│   │   └── sync/          # Sync endpoint for PostgreSQL
│   ├── dashboard/         # Dashboard page
│   ├── products/          # Products management page
│   ├── settings/          # Settings page
│   ├── login/             # Login page
│   ├── layout.tsx         # Root layout with providers
│   └── page.tsx           # Home (redirects to POS)
├── components/
│   ├── pos/               # POS components
│   │   ├── PosApp.tsx     # Main POS interface
│   │   ├── ItemGrid.tsx   # Product grid
│   │   ├── CartPanel.tsx  # Cart drawer
│   │   ├── BillPrint.tsx  # Bill print component
│   │   ├── VoiceBar.tsx   # Voice recognition bar
│   │   ├── WeightPad.tsx  # Weight entry modal
│   │   └── PosLoader.tsx  # Loading state
│   ├── dashboard/         # Dashboard components
│   │   ├── DashboardApp.tsx
│   │   ├── charts.tsx     # SVG charts (DailyBars, ModeDonut, TopBars)
│   │   └── BillDetail.tsx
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
│   ├── pos.ts             # POS operations, types, DB schema
│   ├── catalog.ts         # Product catalog seed data
│   ├── csv.ts             # CSV parsing and import/export
│   ├── report.ts          # Sales reports & analytics
│   ├── sync.ts            # Data synchronization
│   └── voice.ts           # Voice recognition & TTS
├── auth.ts                # NextAuth configuration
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
```

Never enable demo users (`AUTH_ALLOW_DEMO_USERS=true`) outside local dev/tests.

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

- One primary counter device; other devices are for viewing exports, not parallel billing (tokens/sync are push-only).
- Printing uses the browser print dialog (58/80mm thermal or A4 per Settings); no raw ESC/POS.
- UPI QR is static payee+amount; confirm receipt on the shop's UPI app before tapping *Payment received*.
- GST per product defaults to exempt (0%) until you classify HSN/rates on the Products page; bills are *Bill of Supply* while exempt.

## Architecture Details

### Database (IndexedDB via Dexie)

**Tables:**
- `products` - Product catalog with SKU, rate, category, unit, stock, GST
- `bills` - Completed orders with line items, totals, tax split
- `udhar` - Credit accounts (customer debt)
- `udharPayments` - Partial payments against udhar
- `held` - Held/suspended carts (max 2)
- `settings` - App settings (single row, key: 'app')

**Schema Version:** 3 (with migration)

### POS Types (`src/lib/pos.ts`)

- **Units:** `kg` | `bunch` | `pc`
- **Categories:** `leafy` | `staples` | `roots` | `seasonal` | `herbs`
- **Pay Modes:** `cash` | `upi` | `udhar`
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
- Optional: `description`, `stock`, `emoji`, `aliases`, `hsn`, `gstRate`
- Import preview with create/update/error classification
- Duplicate SKU detection, validation rules

### Reports (`src/lib/report.ts`)

- Sales by day, payment mode split
- Top products by revenue (pre round-off)
- Category-wise revenue
- Udhar outstanding tracking

### Sync (`src/lib/sync.ts`)

- Pushes dirty products, unsynced bills, unsynced udhar to `/api/sync`
- Local-first: never blocks billing
- Returns `ok` | `nodb` (no Postgres configured) | `error`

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
- Live queries for products, bills, held orders, settings
- Cart persisted to localStorage
- VoiceBar integration
- Edit mode for inline rate editing
- Quick-add row for frequent items
- Hold/resume (max 2 held orders)
- Checkout with cash/upi/udhar, auto-print option

### DashboardApp.tsx
- Date range presets: today, 7d, 30d, custom
- KPI cards: sales, avg bill, udhar due, tax collected
- Charts: DailyBars (SVG bar), ModeDonut (SVG donut), TopBars (horizontal bars)
- Activity feed with bill/udhar/payment events
- Udhar management with partial payments
- CSV export for bills and udhar

### ProductsApp.tsx
- Search, category filter, status filter (active/inactive/low)
- Pagination (50/100/all)
- Inline edit modal with full field support
- CSV import with preview (max 5000 rows)
- CSV export with template download
- Stock tracking (decremented at checkout)

### SettingsApp.tsx
- Shop: name, UPI ID, GSTIN, state
- Billing: rounding (exact/₹1/₹0.50), auto-print
- Voice: language (hi-IN/mr-IN/en-IN), speak toggle
- Data: reseed catalog, export links

## Testing

### Unit Tests (Vitest)
- Location: `tests/unit/`
- Tests: `pos.test.ts`, `csv-report.test.ts`
- Mocks Dexie with `vi.mock('dexie')`

### E2E Tests (Playwright)
- Location: `tests/e2e/`
- Tests: `pos.spec.ts`, `admin.spec.ts`
- Helpers in `tests/e2e/helpers.ts`

## License

MIT