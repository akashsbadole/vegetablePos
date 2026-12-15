import { beforeEach, describe, expect, it } from 'vitest';
import { usePosStore } from '@/lib/store';
import type { Product } from '@/lib/pos';

const onion: Product = {
  id: 'onion', sku: 'ONION', name: 'Onion', emoji: '🧅', category: 'staples', unit: 'kg',
  rate: 3000, sort: 0, updatedAt: 0, dirty: 0, active: 1, gstRate: 0,
};
const coriander: Product = {
  id: 'coriander', sku: 'CORIANDER', name: 'Coriander', emoji: '🌿', category: 'herbs', unit: 'bunch',
  rate: 1000, sort: 1, updatedAt: 0, dirty: 0, active: 1, gstRate: 0,
};

beforeEach(() => {
  usePosStore.setState({ lines: [], selected: null, recents: [], customerName: '', paidRupees: '', query: '', category: 'all', editMode: false, drawerOpen: false, toast: '' });
});

describe('pos store', () => {
  it('adds a line, then merges quantity on re-add and remembers recent first', () => {
    const s = usePosStore.getState();
    s.addProduct(onion, 500);
    s.addProduct(coriander, 1000, { openDrawerForKg: false });
    s.addProduct(onion, 250, { openDrawerForKg: false });
    const st = usePosStore.getState();
    expect(st.lines).toHaveLength(2);
    expect(st.lines.find((l) => l.pid === 'onion')?.qty).toBe(750);
    expect(st.selected).toBe('onion');
    expect(st.recents[0]).toBe('onion');
  });

  it('setQty updates, removeLine drops line and clears selection', () => {
    const s = usePosStore.getState();
    s.addProduct(onion, 500, { openDrawerForKg: false });
    s.setQty('onion', 1250);
    expect(usePosStore.getState().lines[0].qty).toBe(1250);
    s.removeLine('onion');
    const st = usePosStore.getState();
    expect(st.lines).toEqual([]);
    expect(st.selected).toBeNull();
  });

  it('clearCart resets lines plus customer and paid ticket meta', () => {
    const s = usePosStore.getState();
    s.addProduct(onion, 1000, { openDrawerForKg: false });
    s.setCustomerName('Ramesh');
    s.setPaidRupees('200');
    s.clearCart();
    const st = usePosStore.getState();
    expect(st.lines).toEqual([]);
    expect(st.customerName).toBe('');
    expect(st.paidRupees).toBe('');
  });
});
