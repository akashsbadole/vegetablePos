import { amountToQty, type Product, type Unit, type VoiceLang } from './pos';

export type Intent =
  | { type: 'add'; pid: string; qty: number }
  | { type: 'remove'; pid: string }
  | { type: 'total' }
  | { type: 'clear' }
  | { type: 'hold' };

/** Normalise Latin + Devanagari speech text: lowercase, strip nukta, Devanagari digits -> ASCII, punctuation -> separators. */
export const norm = (s: string): string =>
  s.normalize('NFD').replace(/\u093C/g, '').normalize('NFC').toLowerCase()
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/[,;+&।|]/g, ' | ').replace(/\.(?!\d)/g, ' ')
    .replace(/[^a-z0-9\u0900-\u097F.₹|]/g, ' ').replace(/\s+/g, ' ').trim();

const set = (...a: string[]) => new Set(a.map(norm));

const ALIASES: Record<string, string[]> = {
  onion: ['onion', 'pyaz', 'pyaaz', 'kanda', 'प्याज', 'कांदा', 'कांदे', 'कंदा'],
  potato: ['potato', 'aloo', 'alu', 'batata', 'bataka', 'आलू', 'बटाटा', 'बटाटे'],
  tomato: ['tomato', 'tamatar', 'टमाटर', 'टोमॅटो', 'टोमाटो'],
  coriander: ['coriander', 'cilantro', 'dhaniya', 'dhania', 'kothimbir', 'kothmir', 'धनिया', 'कोथिंबीर', 'कोथिम्बीर'],
  'green-chilli': ['chilli', 'chili', 'mirchi', 'mirch', 'hari mirch', 'hari mirchi', 'मिर्च', 'मिर्ची', 'मिरची', 'हरी मिर्च', 'हिरवी मिरची'],
  ginger: ['ginger', 'adrak', 'ale', 'अदरक', 'अद्रक', 'आले', 'आलं'],
  garlic: ['garlic', 'lehsun', 'lahsun', 'lasun', 'लहसुन', 'लसुन', 'लसूण'],
  spinach: ['spinach', 'palak', 'पालक'],
  'bhindi-okra': ['bhindi', 'okra', 'ladyfinger', 'ladies finger', 'भिंडी', 'भेंडी'],
  cauliflower: ['cauliflower', 'flower', 'phoolgobhi', 'phool gobhi', 'fulkobi', 'फूलगोभी', 'फूल गोभी', 'फुलकोबी', 'फ्लॉवर'],
  cabbage: ['cabbage', 'patta gobhi', 'pattagobhi', 'kobi', 'पत्ता गोभी', 'पत्तागोभी', 'कोबी'],
  brinjal: ['brinjal', 'baingan', 'vangi', 'eggplant', 'बैंगन', 'वांगी', 'वांगे'],
  carrot: ['carrot', 'gajar', 'गाजर'],
  lemon: ['lemon', 'nimbu', 'nimboo', 'limbu', 'नींबू', 'निंबू', 'लिंबू'],
  capsicum: ['capsicum', 'shimla mirch', 'simla mirch', 'shimla', 'bell pepper', 'शिमला मिर्च', 'ढोबळी मिरची', 'ढब्बू'],
  beetroot: ['beetroot', 'beet', 'chukandar', 'चुकंदर', 'बीट', 'बीटरूट'],
  radish: ['radish', 'mooli', 'muli', 'मूली', 'मुळा', 'मुली'],
  'lauki-bottle-gourd': ['lauki', 'dudhi', 'doodhi', 'bottle gourd', 'लौकी', 'दुधी', 'दूधी'],
  'green-peas': ['peas', 'matar', 'vatana', 'मटर', 'मटार', 'वाटाणा'],
  cucumber: ['cucumber', 'kheera', 'kakdi', 'kakri', 'खीरा', 'खीरे', 'काकडी', 'ककड़ी'],
};
const ALIAS_N: Record<string, string[]> = Object.fromEntries(Object.entries(ALIASES).map(([k, v]) => [k, v.map(norm)]));
const aliasesOf = (p: Product): string[] => [norm(p.name.replace(/[()]/g, ' ')), norm(p.variantLabel ?? ''), ...(ALIAS_N[p.id] ?? []), ...(p.aliases ?? []).map(norm)].filter(Boolean);

const NUM = new Map<string, number>(Object.entries({
  one: 1, ek: 1, एक: 1, two: 2, do: 2, दो: 2, दोन: 2, three: 3, teen: 3, तीन: 3, four: 4, char: 4, chaar: 4, चार: 4,
  five: 5, paanch: 5, panch: 5, पांच: 5, पाच: 5, six: 6, chhe: 6, छह: 6, सहा: 6, seven: 7, saat: 7, सात: 7,
  eight: 8, aath: 8, आठ: 8, nine: 9, nau: 9, नौ: 9, नऊ: 9, ten: 10, das: 10, दस: 10, दहा: 10,
  half: 0.5, aadha: 0.5, adha: 0.5, आधा: 0.5, आधी: 0.5, अर्धा: 0.5, quarter: 0.25, paav: 0.25, pav: 0.25, पाव: 0.25,
  derh: 1.5, dedh: 1.5, डेढ़: 1.5, दीड: 1.5, dhai: 2.5, adhai: 2.5, ढाई: 2.5, अडीच: 2.5, sava: 1.25, सवा: 1.25, pauna: 0.75, पौना: 0.75,
}).map(([k, v]) => [norm(k), v]));

const SEP = set('and', 'aur', 'plus', 'then', 'phir', 'और', 'आणि', 'अनि', 'व', 'फिर');
const KG = set('kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'किलो', 'किग्रा', 'केजी');
const G = set('g', 'gm', 'gms', 'gram', 'grams', 'ग्राम', 'ग्रॅम', 'ग्रैम');
const RS = set('rs', 'rupee', 'rupees', 'rupaye', 'rupay', 'rupaya', '₹', 'रुपये', 'रुपए', 'रुपया', 'रुपयांचा', 'रुपयांचे', 'रुपयाचे', 'रु', 'रू');
const REMOVE = set('remove', 'delete', 'hatao', 'hata', 'हटाओ', 'हटा', 'काढा', 'काढ');
const CLEAR = set('clear', 'cancel', 'reset', 'रद्द', 'रद', 'क्लियर', 'कैंसल', 'साफ');
const HOLD = set('hold', 'park', 'होल्ड', 'रोको', 'रुको', 'थांबा');
const TOTAL = set('total', 'bill', 'kitna', 'kitne', 'kitni', 'टोटल', 'कुल', 'कितना', 'कितने', 'किती', 'एकूण');

const isNum = (t: string) => /^₹?\d/.test(t);
const clamp = (q: number) => Math.min(Math.max(q, 10), 100000);

/** Command/unit/number tokens never take part in fuzzy matching, so noise cannot turn "remove" into a product. */
const STOP = new Set<string>([...SEP, ...REMOVE, ...CLEAR, ...HOLD, ...TOTAL, ...KG, ...G, ...RS]);
const isStop = (t: string) => STOP.has(t) || /\d/.test(t);

/** English plural forms -> singular candidates: onions→onion, tomatoes→tomato, chillies→chilli, bunches→bunch. */
const VAR: Record<string, string[]> = {};
const variants = (t: string): string[] => {
  const hit = VAR[t];
  if (hit) return hit;
  const out = new Set<string>([t]);
  if (/^[a-z]+$/.test(t) && t.length > 3) {
    if (t.endsWith('ies')) out.add(t.slice(0, -3) + 'y');
    if (t.endsWith('es')) out.add(t.slice(0, -2));
    if (t.endsWith('s') && !t.endsWith('ss')) out.add(t.slice(0, -1));
  }
  const arr = [...out];
  VAR[t] = arr;
  return arr;
};
const sameTok = (a: string, b: string): boolean => {
  if (a === b) return true;
  const vb = variants(b);
  return variants(a).some((x) => vb.includes(x));
};

const lev = (a: string, b: string): number => {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
};

/** Conservative ASR-noise match: union/onin→onion, shimla mirchi→shimla mirch. Rejects tomato↔potato. */
const fuzzyTok = (a: string, b: string): { dist: number; maxLen: number } | null => {
  if (!/^[a-z]+$/.test(a) || !/^[a-z]+$/.test(b)) return null;
  let dist = Infinity, maxLen = 0;
  for (const x of variants(a)) for (const y of variants(b)) {
    if (x.length < 4 || y.length < 4) continue;
    const d = lev(x, y), ml = Math.max(x.length, y.length);
    if (d < dist || (d === dist && ml > maxLen)) { dist = d; maxLen = ml; }
  }
  if (!Number.isFinite(dist) || !maxLen) return null;
  const limit = maxLen >= 6 ? 2 : 1;
  if (dist > limit || 1 - dist / maxLen < 0.75) return null;
  return { dist, maxLen };
};

interface LexEntry { p: Product; toks: string[] }
const buildLex = (products: Product[]): LexEntry[] => {
  const out: LexEntry[] = [];
  for (const p of products) {
    const seen = new Set<string>();
    for (const a of aliasesOf(p)) {
      const s = a.trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push({ p, toks: s.split(' ') });
    }
  }
  return out;
};

function quantity(toks: string[], p: Product): number {
  for (let i = 0; i < toks.length; i++) {
    const m = toks[i].match(/^(₹)?(\d+(?:\.\d+)?)(.*)$/);
    if (!m) continue;
    const v = parseFloat(m[2]);
    if (!(v > 0)) continue;
    const u = m[3] || toks[i + 1] || '';
    if (m[1] || RS.has(u) || RS.has(toks[i - 1] ?? '')) return p.rate > 0 ? clamp(amountToQty(Math.round(v * 100), p.rate)) : 1000;
    if (p.unit === 'kg') return clamp(G.has(u) ? Math.round(v) : KG.has(u) ? Math.round(v * 1000) : v >= 50 ? Math.round(v) : Math.round(v * 1000));
    return G.has(u) ? 1000 : clamp(Math.round(v * 1000));
  }
  return 1000;
}

function parseOne(text: string, lex: LexEntry[]): Intent[] {
  const toks = norm(text).split(' ').filter(Boolean).map((t) => (SEP.has(t) ? '|' : NUM.has(t) ? String(NUM.get(t)) : t));
  const segs: string[][] = [];
  let cur: string[] = [];
  for (const t of toks) { if (t === '|') { if (cur.length) segs.push(cur); cur = []; } else cur.push(t); }
  if (cur.length) segs.push(cur);

  const out: Intent[] = [];
  for (const seg of segs) {
    const ms: { start: number; end: number; p: Product }[] = [];
    for (let i = 0; i < seg.length;) {
      let best: { n: number; exact: boolean; sim: number; p: Product } | null = null;
      for (const al of lex) {
        const n = al.toks.length;
        if (n > seg.length - i) continue;
        let exact = true, dist = 0, total = 0, ok = true;
        for (let k = 0; k < n; k++) {
          const a = al.toks[k], b = seg[i + k];
          if (sameTok(a, b)) { total += Math.max(a.length, b.length); continue; }
          exact = false;
          if (isStop(b)) { ok = false; break; }
          const f = fuzzyTok(a, b);
          if (!f) { ok = false; break; }
          dist += f.dist; total += f.maxLen;
        }
        if (!ok || !total) continue;
        const sim = 1 - dist / total;
        if (!exact && sim < 0.8) continue;
        if (!best || n > best.n || (n === best.n && (exact !== best.exact ? exact : sim > best.sim))) {
          best = { n, exact, sim, p: al.p };
        }
      }
      if (best) { ms.push({ start: i, end: i + best.n, p: best.p }); i += best.n; } else i++;
    }
    if (!ms.length) {
      if (seg.some((t) => CLEAR.has(t))) out.push({ type: 'clear' });
      else if (seg.some((t) => HOLD.has(t))) out.push({ type: 'hold' });
      else if (seg.some((t) => TOTAL.has(t))) out.push({ type: 'total' });
      continue;
    }
    const remove = seg.some((t) => REMOVE.has(t));
    const qtyFirst = ms.length > 1 && seg.slice(0, ms[0].start).some(isNum);
    const cuts = ms.slice(0, -1).map((m, k) => {
      const gap = seg.slice(m.end, ms[k + 1].start);
      const idx = qtyFirst ? gap.findIndex(isNum) : -1;
      return idx < 0 ? ms[k + 1].start : m.end + idx;
    });
    ms.forEach((m, k) => {
      if (remove) { out.push({ type: 'remove', pid: m.p.id }); return; }
      const group = seg.slice(k === 0 ? 0 : cuts[k - 1], k === ms.length - 1 ? seg.length : cuts[k]);
      out.push({ type: 'add', pid: m.p.id, qty: quantity(group, m.p) });
    });
  }
  return out;
}

/** Tries every recogniser alternative (helps in noisy counters) and keeps the one that understood the most. */
export function parseVoice(alts: string[], products: Product[]): Intent[] {
  const lex = buildLex(products);
  let best: Intent[] = [];
  for (const a of alts) { const r = parseOne(a, lex); if (r.length > best.length) best = r; }
  return best;
}

const W = {
  'en-IN': { kg: 'kilo', g: 'grams', bunch: 'bunch', pc: 'piece', rs: 'rupees', total: 'Total', ret: 'Return', order: 'Order', huh: 'Sorry, say again', cleared: 'Cart cleared', removed: 'Removed' },
  'hi-IN': { kg: 'किलो', g: 'ग्राम', bunch: 'गड्डी', pc: 'पीस', rs: 'रुपये', total: 'कुल', ret: 'वापस दें', order: 'ऑर्डर', huh: 'फिर से बोलिए', cleared: 'कार्ट खाली', removed: 'हटाया' },
  'mr-IN': { kg: 'किलो', g: 'ग्रॅम', bunch: 'जुडी', pc: 'नग', rs: 'रुपये', total: 'एकूण', ret: 'परत द्या', order: 'ऑर्डर', huh: 'पुन्हा सांगा', cleared: 'कार्ट रिकामे', removed: 'काढले' },
} as const;

const spokenQty = (l: VoiceLang, unit: Unit, qty: number): string =>
  unit === 'kg' ? (qty < 1000 ? `${qty} ${W[l].g}` : `${+(qty / 1000).toFixed(2)} ${W[l].kg}`) : `${+(qty / 1000).toFixed(2)} ${W[l][unit]}`;
const spokenMoney = (l: VoiceLang, p: number): string => `${+(p / 100).toFixed(2)} ${W[l].rs}`;

export const say = {
  item: (l: VoiceLang, name: string, unit: Unit, qty: number, amount: number) => `${name} ${spokenQty(l, unit, qty)}, ${spokenMoney(l, amount)}`,
  total: (l: VoiceLang, p: number) => `${W[l].total} ${spokenMoney(l, p)}`,
  order: (l: VoiceLang, token: number, p: number) => `${W[l].order} ${token}, ${spokenMoney(l, p)}`,
  ret: (l: VoiceLang, p: number) => `${W[l].ret} ${spokenMoney(l, p)}`,
  huh: (l: VoiceLang) => W[l].huh,
  cleared: (l: VoiceLang) => W[l].cleared,
  removed: (l: VoiceLang) => W[l].removed,
};

export function speak(text: string, lang: VoiceLang): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const s = window.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = s.getVoices();
  const v = [lang.slice(0, 2), 'hi', 'en'].map((p) => voices.find((x) => x.lang.replace('_', '-').toLowerCase().startsWith(p))).find(Boolean);
  u.lang = v ? v.lang : lang;
  if (v) u.voice = v;
  u.rate = 0.95; u.volume = 1;
  s.speak(u);
}
