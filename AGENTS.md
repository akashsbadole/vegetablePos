# Agent Instructions for Veg POS

This file provides guidance for AI agents working on the Veg POS codebase.

## Project Overview

Veg POS is a Point of Sale system for vegetable shops built with Next.js 14, React 18, TypeScript, and Tailwind CSS. It features a touch-friendly POS interface, dashboard analytics, product management, and offline support.

## Development Commands

```bash
# Development
npm run dev          # Start dev server at localhost:3000

# Build & Typecheck
npm run build        # Production build
npm run typecheck    # TypeScript check (tsc --noEmit)

# Testing
npm run test         # Unit tests (Vitest)
npm run test:e2e     # E2E tests (Playwright)
```

## Code Style & Conventions

### TypeScript
- Strict mode enabled (`tsconfig.json`)
- Use `type` over `interface` for simple object types
- Prefer `const` assertions for literal types
- Avoid `any` - use `unknown` or proper generics
- Money stored as integer paise (1₹ = 100 paise)
- Quantity stored as integer milli-units (1000 = 1 kg/bunch/pc)

### React/Next.js
- Use Server Components by default
- Mark client components with `'use client'` at top
- Use Next.js App Router conventions
- Prefer `next/link` for navigation
- Use `dexie-react-hooks` `useLiveQuery` for reactive DB queries

### Styling
- Tailwind CSS utility classes
- Use CSS variables for theming (defined in `tailwind.config.ts`)
- Components in `src/components/ui/primitives.tsx` for base elements
- Min 44px touch targets (`min-h-[44px]`)
- `short:` variant for landscape phones (max-height: 520px)

### File Organization
- Colocate related files
- Use barrel exports (`index.ts`) for component libraries
- Feature-based structure under `src/components/`
- Path alias: `@/` maps to `src/`

## Key Libraries

| Library | Purpose | Version |
|---------|---------|---------|
| `dexie` | IndexedDB wrapper for offline storage | ^4.0.8 |
| `dexie-react-hooks` | React hooks for Dexie | ^1.1.7 |
| `zustand` | Counter state store (`src/lib/store.ts`: cart lines, selection, search/category, drawer, toast, recents, customer/paid) | ^5.1.0 |
| `next-auth` | Authentication (credentials provider) | ^5.0.0-beta.32 |
| `lucide-react` | Icons | ^0.468.0 |
| `qrcode` | QR code generation for bills | ^1.5.4 |
| `vitest` | Unit testing | ^2.1.9 |
| `@playwright/test` | E2E testing | ^1.66.0 |
| `pg` | PostgreSQL (optional sync) | ^8.13.0 |

## Core Modules

### `src/lib/pos.ts` (194 lines)
Main POS operations: cart management, billing, weight integration, bill printing.

**Key Types:**
- `Product` - id, sku, name, emoji, category, unit, rate, sort, updatedAt, dirty, description, stockQty, active, variantLabel, packQty, hsn, gstRate, aliases
- `Line` - Cart line with pid, name, emoji, unit, rate, qty, variantLabel, hsn, gstRate, category
- `Bill` - Completed order with token, day, mode, lines, subtotal, roundOff, total, tendered, customerName/Phone, taxTotal, cgst, sgst, igst, shopName, gstin
- `Udhar` - Credit account with name, phone, amount, paidAmount, settled
- `Settings` - shopName, upiId, rounding, voiceLang, speak, gstin, shopState, autoPrint, catalogSeeded

**Key Functions:**
- `lineTotal(l)` - rate * qty / 1000 (returns paise)
- `sumLines(lines)` - sum of line totals
- `roundTotal(paise, rounding)` - nearest ₹1, ₹0.50, or exact
- `billTax(lines, interState)` - inclusive tax split (CGST/SGST/IGST)
- `billText(bill, settings)` - formatted bill string for printing
- `money(paise)` - format as ₹ with INR locale
- `qtyText(line)` - format qty with unit (kg/g/bunch/pc)
- `amountToQty(amountPaise, ratePaise)` - reverse calc qty from amount
- `uid()` - crypto.randomUUID fallback
- `today()` - YYYY-MM-DD in en-CA locale
- `seedProducts()` - seeds catalog if empty
- `reseedMissing()` - adds missing sample products
- `downloadCsv()` - client-side CSV download

**DB Schema (Dexie):**
```typescript
db.version(3).stores({
  products: 'id,category,dirty,&sku',
  bills: 'id,day,synced',
  udhar: 'id,settled,synced',
  udharPayments: 'id,udharId,createdAt',
  held: 'id,createdAt',
  settings: 'key'
})
```

### `src/lib/catalog.ts` (118 lines)
Product catalog seed data with 89 base products across 5 categories.

**Structure:**
- `BASE` array: [name, emoji, category, unit, rate₹, aliases[]]
- Auto-generates pack variants (250g, 500g, 1kg) for common items
- `CATALOG` exported as `CatalogEntry[]` with rate in paise

### `src/lib/csv.ts` (133 lines)
CSV parsing and generation for product import/export.

**Key Types:**
- `ParsedCsv` - headers + rows with line numbers
- `ProductImportData` - validated import row
- `ImportPlanRow` - line, sku, action (create/update/error), existingId, data, errors, warnings
- `ImportPlan` - plans[], fileErrors[], warnings[]

**Key Functions:**
- `parseCsv(text)` - handles quoted fields, BOM
- `planProductImport(parsed, existing)` - validates, classifies rows
- `importCreateProduct(data, existing, sort, now)` - creates Product row
- `PRODUCT_TEMPLATE_CSV` - downloadable template

**Validation Rules:**
- SKU: 2-32 chars, alphanumeric/_-/, first char alphanumeric
- Name: required, ≤80 chars
- Category: must match CATEGORIES keys
- Unit: kg, bunch, or pc
- Price: number > 0
- Stock: number ≥ 0 (milli-units stored)
- GST rate: 0-28
- Description: ≤200 chars

### `src/lib/report.ts` (63 lines)
Sales reports: daily, monthly, category-wise analytics.

**Key Types:**
- `DaySales`, `ModeSplit`, `ProductSale`, `CategorySale`
- `ReportSummary` - sales, billCount, avgBill, taxCollected, itemCount, modes, days, top, categories

**Key Functions:**
- `inRange(bills, from, to)` - filter bills by date
- `salesByDay()`, `byMode()`, `topProducts()`, `byCategory()`
- `summarise()` - full report object
- `totalOutstanding(udhar)` - sum of unpaid udhar

### `src/lib/sync.ts` (24 lines)
Data synchronization with backend (optional PostgreSQL).

**Key Function:**
- `syncNow()` - pushes dirty products, unsynced bills, unsynced udhar to `/api/sync`
- Returns `'ok' | 'nodb' | 'error'`
- Marks local rows synced only on successful response

### `src/lib/voice.ts` (156 lines)
Web Speech API integration for voice item entry.

**Key Types:**
- `Intent` - add/remove/total/clear/hold with pid/qty
- `VoiceLang` - 'hi-IN' | 'mr-IN' | 'en-IN'

**Key Functions:**
- `norm(s)` - normalize speech text (Devanagari digits, punctuation)
- `parseVoice(alts[], products[])` - tries all recognizer alternatives
- `parseOne()` - single text parsing with token segmentation
- `say` - spoken feedback strings per language
- `speak(text, lang)` - TTS with voice selection

**Aliases:** Hindi, Marathi, English for 40+ vegetables
**Numbers:** one/ek/एक through ten/das/दस, fractions (half/आधा, quarter/पाव, etc.)

## Testing Guidelines

### Unit Tests (Vitest)
- Location: `tests/unit/`
- Files: `pos.test.ts`, `csv-report.test.ts`
- Mock Dexie with `vi.mock('dexie')`
- Run: `npm run test`

### E2E Tests (Playwright)
- Location: `tests/e2e/`
- Files: `pos.spec.ts`, `admin.spec.ts`
- Helpers: `tests/e2e/helpers.ts`
- Run: `npm run test:e2e`

## Common Tasks

### Adding a New POS Feature
1. Add types to `src/lib/pos.ts` or create new type file
2. Implement logic in `src/lib/pos.ts` or new lib file
3. Create UI components in `src/components/pos/`
4. Update `PosApp.tsx` to integrate
5. Add unit tests in `tests/unit/`

### Adding a Dashboard Chart
1. Add chart component in `src/components/dashboard/charts.tsx`
2. Add data fetching in `src/lib/report.ts`
3. Import and use in `DashboardApp.tsx`

### Modifying Product Catalog
1. Update `BASE` array in `src/lib/catalog.ts`
2. Modify UI in `src/components/products/ProductsApp.tsx`
3. Update CSV import/export in `src/lib/csv.ts`

### Adding Voice Aliases
1. Add to `ALIASES` in `src/lib/voice.ts`
2. Add Marathi labels to `MR_LABELS` in `src/lib/pos.ts` if needed

### Adding GST Rates to Products
1. Add `gstRate` and `hsn` to product in catalog or via Products page
2. Bills will auto-calculate tax split via `billTax()`

## Git Workflow

- Make small, focused commits
- Run `npm run typecheck` before committing
- Run `npm run test` before pushing

## Performance Notes

- Use `next/dynamic` for heavy client components
- Leverage React Server Components for data fetching
- IndexedDB operations are async - handle loading states
- Images: use `next/image` or optimize manually
- Live queries (`useLiveQuery`) auto-subscribe to DB changes

## Accessibility

- Semantic HTML
- ARIA labels on interactive elements
- Focus management in modals/drawers
- Color contrast (Tailwind defaults + custom tokens)
- Keyboard navigation support (`/` for search, `Escape` for drawer)
- `prefers-reduced-motion` respected

## Security

- All API routes require authentication (see `middleware.ts`)
- Validate input with Zod schemas where needed
- Sanitize data before database operations
- Never expose secrets in client code
- Local-first: Postgres sync is backup only, never blocks billing

## Key Files Reference

| File | Purpose |
|------|---------|
| `src/lib/pos.ts` | Core types, DB, billing logic |
| `src/lib/store.ts` | Zustand counter store (usePosStore); cart/recents persist to localStorage `vpos.cart`/`vpos.recent` |
| `src/lib/catalog.ts` | Product seed data |
| `src/lib/csv.ts` | CSV import/export |
| `src/lib/report.ts` | Analytics |
| `src/lib/sync.ts` | Backend sync (push-only PG backup; `/api/health` for liveness) |
| `src/lib/ratelimit.ts` | In-process login throttle (single self-hosted process) |
| `src/lib/voice.ts` | Voice recognition/TTS |
| `src/components/pos/PosApp.tsx` | Main POS interface |
| `src/components/dashboard/DashboardApp.tsx` | Dashboard |
| `src/components/products/ProductsApp.tsx` | Products management |
| `src/components/settings/SettingsApp.tsx` | Settings |
| `src/components/ui/primitives.tsx` | Button, Card, Input, Field, Badge |
| `src/components/dashboard/charts.tsx` | SVG charts |
| `tailwind.config.ts` | Design tokens, colors, fonts |
| `src/app/globals.css` | Global styles |
| `src/auth.ts` | NextAuth config |
| `src/middleware.ts` | Route protection |