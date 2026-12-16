import { DEFAULT_CATEGORIES, slugify, type Category, type CategoryId, type Product, type Unit } from './pos';

export interface ParsedCsv { headers: string[]; rows: { line: number; cells: string[] }[] }

export function parseCsv(text: string): ParsedCsv {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error('Unclosed quote in CSV file');
  row.push(field);
  if (row.some((c) => c !== '')) rows.push(row);
  if (!rows.length) throw new Error('CSV file is empty');
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return { headers, rows: rows.slice(1).map((cells, i) => ({ line: i + 2, cells })) };
}

const REQUIRED = ['name', 'sku', 'category', 'unit', 'price'];
const OPTIONAL = ['description', 'stock', 'emoji', 'aliases', 'hsn', 'gstRate', 'barcode'];
const KNOWN = [...REQUIRED, ...OPTIONAL];
export const MAX_IMPORT_ROWS = 5000;

export interface ProductImportData {
  name: string; sku: string; category: CategoryId; unit: Unit; rate: number;
  description?: string; stockQty?: number | null; emoji?: string; aliases?: string[]; hsn?: string; gstRate?: number; barcode?: string;
}
export interface ImportPlanRow {
  line: number; sku: string; action: 'create' | 'update' | 'error';
  existingId?: string; data?: ProductImportData; errors: string[]; warnings: string[];
}
export interface ImportPlan { plans: ImportPlanRow[]; fileErrors: string[]; warnings: string[] }

const categoryOf = (raw: string, extra: Category[] = []): CategoryId | null => {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  for (const [id, c] of Object.entries(DEFAULT_CATEGORIES)) {
    if (v === id || v === c.label.toLowerCase() || v === slugify(c.label)) return id as CategoryId;
  }
  for (const c of extra) {
    if (v === c.id || v === c.name.toLowerCase() || v === slugify(c.name)) return c.id;
  }
  return null;
};

export function planProductImport(parsed: ParsedCsv, existing: Product[], categories: Category[] = []): ImportPlan {
  const fileErrors: string[] = [], warnings: string[] = [];
  const missing = REQUIRED.filter((h) => !parsed.headers.includes(h));
  if (missing.length) fileErrors.push(`Missing required column(s): ${missing.join(', ')}`);
  const unknown = parsed.headers.filter((h) => !KNOWN.includes(h));
  if (unknown.length) warnings.push(`Unknown column(s) ignored: ${unknown.join(', ')}`);
  if (parsed.rows.length > MAX_IMPORT_ROWS) fileErrors.push(`Too many rows (${parsed.rows.length}); limit is ${MAX_IMPORT_ROWS}`);
  if (fileErrors.length) return { plans: [], fileErrors, warnings };

  const idx = (h: string): number => parsed.headers.indexOf(h);
  const bySku = new Map(existing.map((p) => [p.sku, p]));
  const byBarcode = new Map(existing.filter((p) => (p.barcode ?? '').trim()).map((p) => [(p.barcode ?? '').trim().toLowerCase(), p]));
  const seen = new Set<string>();
  const seenBarcodes = new Set<string>();
  const plans: ImportPlanRow[] = parsed.rows.map(({ line, cells }) => {
    const get = (h: string): string => (idx(h) >= 0 ? (cells[idx(h)] ?? '').trim() : '');
    const errors: string[] = [], rowWarnings: string[] = [];
    const name = get('name'), skuRaw = get('sku'), sku = skuRaw.toUpperCase();
    if (!name) errors.push('name is required');
    if (name.length > 80) errors.push('name longer than 80 chars');
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/.test(skuRaw)) errors.push('sku must be 2–32 letters/digits/-/_');
    else if (seen.has(sku)) errors.push(`duplicate sku in file: ${sku}`);
    seen.add(sku);
    const category = categoryOf(get('category'), categories);
    if (!category) {
      const allowed = [...Object.values(DEFAULT_CATEGORIES).map((c) => c.label), ...categories.map((c) => c.name)];
      errors.push(`category "${get('category')}" is not one of: ${allowed.join(', ')}`);
    }
    const unitRaw = get('unit').toLowerCase();
    const unit: Unit | null = unitRaw === 'kg' || unitRaw === 'bunch' || unitRaw === 'pc' ? unitRaw : null;
    if (!unit) errors.push('unit must be kg, bunch or pc');
    const price = Number(get('price'));
    if (!get('price') || !Number.isFinite(price) || price <= 0) errors.push('price must be a number > 0');
    let stockQty: number | null | undefined;
    const stockRaw = get('stock');
    if (stockRaw !== '') {
      const s = Number(stockRaw);
      if (!Number.isFinite(s) || s < 0) errors.push('stock must be a number ≥ 0 (in the row unit)');
      else stockQty = Math.round(s * 1000);
    }
    let gstRate: number | undefined;
    if (get('gstRate') !== '') {
      const g = Number(get('gstRate'));
      if (!Number.isFinite(g) || g < 0 || g > 28) errors.push('gstRate must be 0–28');
      else gstRate = g;
    }
    if (get('description').length > 200) errors.push('description longer than 200 chars');
    let barcode: string | undefined;
    const barcodeRaw = get('barcode');
    if (barcodeRaw !== '') {
      if (barcodeRaw.length > 64) errors.push('barcode longer than 64 chars');
      else if (!/^[A-Za-z0-9._-]+$/.test(barcodeRaw)) errors.push('barcode may only contain letters, digits, ., _ or -');
      else {
        const key = barcodeRaw.toLowerCase();
        const owner = byBarcode.get(key);
        if (seenBarcodes.has(key)) errors.push(`duplicate barcode in file: ${barcodeRaw}`);
        else if (owner && owner.sku !== sku) errors.push(`barcode ${barcodeRaw} already used by ${owner.name} (${owner.sku})`);
        else seenBarcodes.add(key);
        barcode = barcodeRaw;
      }
    }
    const existingRow = bySku.get(sku);
    if (existingRow && existingRow.name.toLowerCase() === name.toLowerCase() && rowWarnings.length === 0) { /* same product, fine */ }
    if (!existingRow && existing.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      rowWarnings.push(`A product named "${name}" already exists with a different SKU — this creates a second product`);
    }
    if (errors.length) return { line, sku: sku || get('sku'), action: 'error' as const, errors, warnings: rowWarnings };
    const data: ProductImportData = {
      name, sku, category: category!, unit: unit!, rate: Math.round(price * 100),
      ...(get('description') ? { description: get('description') } : {}),
      ...(stockQty !== undefined ? { stockQty } : {}),
      ...(get('emoji') ? { emoji: [...get('emoji')][0] } : {}),
      ...(get('aliases') ? { aliases: get('aliases').split(';').map((a) => a.trim()).filter(Boolean) } : {}),
      ...(get('hsn') ? { hsn: get('hsn') } : {}),
      ...(gstRate !== undefined ? { gstRate } : {}),
      ...(barcode !== undefined ? { barcode } : {}),
    };
    return { line, sku, action: existingRow ? 'update' as const : 'create' as const, existingId: existingRow?.id, data, errors, warnings: rowWarnings };
  });
  return { plans, fileErrors, warnings };
}

/** Build the Product row for a create-plan (id unique vs existing ids). */
export function importCreateProduct(data: ProductImportData, existing: Product[], sort: number, now: number): Product {
  const taken = new Set(existing.map((p) => p.id));
  let id = slugify(data.sku);
  if (!id || taken.has(id)) id = `${slugify(data.sku) || 'item'}-${existing.length + 1}`;
  let n = 2;
  while (taken.has(id)) id = `${slugify(data.sku)}-${n++}`;
  return {
    id, sku: data.sku, name: data.name, emoji: data.emoji ?? '🥬', category: data.category, unit: data.unit,
    rate: data.rate, sort, updatedAt: now, dirty: 1, active: 1, stockQty: data.stockQty ?? null,
    description: data.description, aliases: data.aliases ?? [], hsn: data.hsn, gstRate: data.gstRate ?? 0,
    barcode: data.barcode,
  };
}

export const PRODUCT_TEMPLATE_CSV = [
  'name,sku,category,unit,price,description,stock,emoji,aliases,hsn,gstRate,barcode',
  'Example Onion,EXAMPLE-ONION,Daily Staples,kg,30,Fresh sample row - delete me,50,🧅,pyaz;kanda,0701,0,8901234567890',
  'Example Spinach Bunch,EXAMPLE-SPINACH,Leafy Greens,bunch,20,Sample row - delete me,,🍃,palak,,0,',
].join('\n') + '\n';
