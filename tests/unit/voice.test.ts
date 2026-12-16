import { describe, expect, it } from 'vitest';
import { CATALOG } from '@/lib/catalog';
import { parseVoice } from '@/lib/voice';
import { amountToQty, type Product } from '@/lib/pos';

const products: Product[] = CATALOG.map((c, i) => ({
  id: c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  sku: c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase(),
  name: c.name, emoji: c.emoji, category: c.category, unit: c.unit, rate: c.rate,
  sort: i, updatedAt: 0, dirty: 0, variantLabel: c.variantLabel, aliases: c.aliases, gstRate: c.gstRate,
}));

const add = (pid: string, qty: number) => ({ type: 'add' as const, pid, qty });

describe('voice parsing for a crowded counter', () => {
  it('understands English plurals and full phrases', () => {
    expect(parseVoice(['2 kilos of onions'], products)).toEqual([add('onion', 2000)]);
    expect(parseVoice(['two kilograms of onions'], products)).toEqual([add('onion', 2000)]);
    expect(parseVoice(['3 potatoes'], products)).toEqual([add('potato', 3000)]);
    expect(parseVoice(['2 kg onions 500 g tomatoes'], products)).toEqual([add('onion', 2000), add('tomato', 500)]);
    expect(parseVoice(['2 bunches of coriander'], products)).toEqual([add('coriander', 2000)]);
    expect(parseVoice(['2 kg green chillies'], products)).toEqual([add('green-chilli', 2000)]);
  });

  it('recovers from common ASR mishearings without inventing items', () => {
    expect(parseVoice(['2 kilo union'], products)).toEqual([add('onion', 2000)]);
    expect(parseVoice(['2 kilo onin'], products)).toEqual([add('onion', 2000)]);
    expect(parseVoice(['2 kilo tamater'], products)).toEqual([add('tomato', 2000)]);
    expect(parseVoice(['2 kg shimla mirchi'], products)).toEqual([add('capsicum', 2000)]);
    expect(parseVoice(['shimla mirchi'], products)).toEqual([add('capsicum', 1000)]);
    // Unknown / too-distant words must stay unrecognised rather than guessing a product.
    expect(parseVoice(['2 kilo opinion'], products)).toEqual([]);
    expect(parseVoice(['2 kg paneer'], products)).toEqual([]);
  });

  it('keeps Hindi / Marathi numbers and aliases working', () => {
    expect(parseVoice(['2 किलो प्याज'], products)[0]).toMatchObject(add('onion', 2000));
    expect(parseVoice(['dedh kilo kanda aur paav kilo tamatar'], products)).toEqual([add('onion', 1500), add('tomato', 250)]);
    expect(parseVoice(['aadha kilo pyaaz'], products)).toEqual([add('onion', 500)]);
    expect(parseVoice(['2 kg hara pyaz'], products)).toEqual([add('spring-onion', 2000)]);
  });

  it('keeps amount mode, mixed batches, packs and commands working', () => {
    expect(parseVoice(['50 rupees onion'], products)).toEqual([add('onion', amountToQty(5000, 3000))]);
    expect(parseVoice(['500g onion'], products)).toEqual([add('onion', 500)]);
    expect(parseVoice(['onion 2 kg tomato 500 g'], products)).toEqual([add('onion', 2000), add('tomato', 500)]);
    expect(parseVoice(['2 kg onion and 500 g tomato and 2 coriander'], products)).toEqual([add('onion', 2000), add('tomato', 500), add('coriander', 2000)]);
    expect(parseVoice(['2 kg onion 500g'], products)).toEqual([add('onion-500g', 2000)]);
    expect(parseVoice(['remove onions'], products)).toEqual([{ type: 'remove', pid: 'onion' }]);
    expect(parseVoice(['clear cart'], products)).toEqual([{ type: 'clear' }]);
    expect(parseVoice(['hold'], products)).toEqual([{ type: 'hold' }]);
    expect(parseVoice(['total'], products)).toEqual([{ type: 'total' }]);
  });

  it('does not let ASR noise turn commands or units into products', () => {
    expect(parseVoice(['remove union'], products)).toEqual([{ type: 'remove', pid: 'onion' }]);
    expect(parseVoice(['clear cart'], products)).toEqual([{ type: 'clear' }]);
    // Unit / command tokens are excluded from fuzzy product matching, so they stay commands (never a product id).
    expect(parseVoice(['2 kilo total'], products)).toEqual([{ type: 'total' }]);
    expect(parseVoice(['2 kilo kg'], products)).toEqual([]);
  });

  it('picks the recogniser alternative that understood the most', () => {
    expect(parseVoice(['2 kilo opinion', '2 kilo onion'], products)).toEqual([add('onion', 2000)]);
  });
});
