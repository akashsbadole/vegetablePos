import { create } from 'zustand';
import type { CategoryId, DiscountKind, Line, Product } from './pos';

export type CategoryFilter = 'all' | CategoryId;

export function lineFromProduct(p: Product, qty: number): Line {
  return {
    pid: p.id, name: p.name, emoji: p.emoji, unit: p.unit, rate: p.rate, qty,
    variantLabel: p.variantLabel, hsn: p.hsn, gstRate: p.gstRate ?? 0, category: p.category,
  };
}

function readStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}

interface PosState {
  lines: Line[];
  selected: string | null;
  query: string;
  category: CategoryFilter;
  editMode: boolean;
  drawerOpen: boolean;
  toast: string;
  recents: string[];
  customerName: string;
  customerPhone: string;
  paidRupees: string;
  discountKind: DiscountKind;
  discountRaw: string;
  setLines: (lines: Line[]) => void;
  addProduct: (p: Product, qty?: number, opts?: { openDrawerForKg?: boolean; variantLabel?: string; rateOverride?: number }) => void;
  setQty: (pid: string, qty: number) => void;
  removeLine: (pid: string) => void;
  clearCart: () => void;
  selectLine: (pid: string | null) => void;
  setQuery: (q: string) => void;
  setCategory: (c: CategoryFilter) => void;
  setEditMode: (v: boolean) => void;
  setDrawerOpen: (v: boolean) => void;
  setToast: (t: string) => void;
  setCustomerName: (v: string) => void;
  setCustomerPhone: (v: string) => void;
  setPaidRupees: (v: string) => void;
  setDiscountKind: (v: DiscountKind) => void;
  setDiscountRaw: (v: string) => void;
}

export const usePosStore = create<PosState>()((set) => ({
  lines: readStored<Line[]>('vpos.cart', []),
  selected: null,
  query: '',
  category: 'all',
  editMode: false,
  drawerOpen: false,
  toast: '',
  recents: readStored<string[]>('vpos.recent', []),
  customerName: '',
  customerPhone: '',
  paidRupees: '',
  discountKind: readStored<DiscountKind>('vpos.discountKind', 'rupee'),
  discountRaw: readStored<string>('vpos.discountRaw', ''),

  setLines: (lines) => set({ lines }),
  addProduct: (p: Product, qty = 1000, opts?: { openDrawerForKg?: boolean; variantLabel?: string; rateOverride?: number }) => {
    const openDrawerForKg = opts?.openDrawerForKg ?? true;
    const variantLabel = opts?.variantLabel ?? undefined;
    const rate = opts?.rateOverride ?? p.rate;
    const displayName = variantLabel ? `${p.name} · ${variantLabel}` : p.name;
    set((s) => {
      const existingIdx = s.lines.findIndex((l) => l.pid === p.id && l.variantLabel === variantLabel);
      if (existingIdx >= 0) {
        return { lines: s.lines.map((line, i) => i === existingIdx ? { ...line, qty: line.qty + qty } : line), selected: p.id, recents: [p.id, ...s.recents.filter((id) => id !== p.id)].slice(0, 8) };
      }
      return {
        lines: [...s.lines, { pid: p.id, name: displayName, emoji: p.emoji, unit: p.unit, rate, qty, variantLabel, hsn: p.hsn, gstRate: p.gstRate ?? 0, category: p.category }],
        selected: p.id,
        recents: [p.id, ...s.recents.filter((id) => id !== p.id)].slice(0, 8),
        ...(openDrawerForKg && p.unit === 'kg' && typeof window !== 'undefined' && window.innerWidth < 768 ? { drawerOpen: true } : {}),
      };
    });
  },
  setQty: (pid, qty) => set((s) => ({ lines: s.lines.map((l) => (l.pid === pid ? { ...l, qty } : l)) })),
  removeLine: (pid) => set((s) => ({
    lines: s.lines.filter((l) => l.pid !== pid),
    ...(s.selected === pid ? { selected: null } : {}),
  })),
  clearCart: () => set({ lines: [], selected: null, customerName: '', customerPhone: '', paidRupees: '', discountKind: 'rupee', discountRaw: '' }),
  selectLine: (selected) => set({ selected }),
  setQuery: (query) => set({ query }),
  setCategory: (category) => set({ category }),
  setEditMode: (editMode) => set({ editMode }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setToast: (toast) => set({ toast }),
  setCustomerName: (customerName) => set({ customerName }),
  setCustomerPhone: (customerPhone) => set({ customerPhone }),
  setPaidRupees: (paidRupees) => set({ paidRupees }),
  setDiscountKind: (discountKind) => set({ discountKind }),
  setDiscountRaw: (discountRaw) => set({ discountRaw }),
}));

// Persist cart + recents to the same localStorage keys the counter used before Zustand.
if (typeof window !== 'undefined') {
  usePosStore.subscribe((state, prev) => {
    try {
      if (state.lines !== prev.lines) window.localStorage.setItem('vpos.cart', JSON.stringify(state.lines));
      if (state.recents !== prev.recents) window.localStorage.setItem('vpos.recent', JSON.stringify(state.recents));
      if (state.discountKind !== prev.discountKind) window.localStorage.setItem('vpos.discountKind', JSON.stringify(state.discountKind));
      if (state.discountRaw !== prev.discountRaw) window.localStorage.setItem('vpos.discountRaw', JSON.stringify(state.discountRaw));
    } catch { /* storage full/blocked: counter keeps working in-memory */ }
  });
}
