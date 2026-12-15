import type { CategoryId, Unit } from './pos';

/** Sellable SKU seed. A pack variant is its own row (unit 'pc', qty 1000 = 1 pack) so Line/cart/voice code is unchanged.
 * gstRate/hsn default to exempt/blank pending the Phase-1 GST audit classification per SKU. */
export interface CatalogEntry {
  name: string; emoji: string; category: CategoryId; unit: Unit; rate: number;
  variantLabel?: string; packQty?: number; hsn?: string; gstRate?: number; aliases?: string[];
}

type Base = [string, string, CategoryId, Unit, number, string[]?];

const BASE: Base[] = [
  ['Onion', '🧅', 'staples', 'kg', 30, ['onion', 'pyaz', 'pyaaz', 'kanda', 'प्याज', 'कांदा']],
  ['Potato', '🥔', 'roots', 'kg', 28, ['potato', 'aloo', 'alu', 'batata', 'आलू', 'बटाटा']],
  ['Tomato', '🍅', 'staples', 'kg', 40, ['tomato', 'tamatar', 'टमाटर']],
  ['Coriander', '🌿', 'herbs', 'bunch', 10, ['coriander', 'dhaniya', 'dhania', 'kothimbir', 'धनिया', 'कोथिंबीर']],
  ['Green Chilli', '🌶️', 'herbs', 'kg', 80, ['chilli', 'mirchi', 'hari mirch', 'मिर्ची', 'हरी मिर्च']],
  ['Ginger', '🌰', 'herbs', 'kg', 120, ['ginger', 'adrak', 'अदरक', 'आले']],
  ['Garlic', '🧄', 'herbs', 'kg', 200, ['garlic', 'lehsun', 'lasun', 'लहसुन', 'लसूण']],
  ['Spinach', '🍃', 'leafy', 'bunch', 20, ['spinach', 'palak', 'पालक']],
  ['Bhindi (Okra)', '🟩', 'staples', 'kg', 60, ['bhindi', 'okra', 'भिंडी', 'भेंडी']],
  ['Cauliflower', '🥦', 'seasonal', 'pc', 30, ['cauliflower', 'phoolgobhi', 'फूलगोभी', 'फुलकोबी']],
  ['Cabbage', '🥬', 'leafy', 'pc', 25, ['cabbage', 'pattagobhi', 'पत्ता गोभी', 'कोबी']],
  ['Brinjal', '🍆', 'staples', 'kg', 50, ['brinjal', 'baingan', 'vangi', 'बैंगन', 'वांगी']],
  ['Carrot', '🥕', 'roots', 'kg', 50, ['carrot', 'gajar', 'गाजर']],
  ['Lemon', '🍋', 'seasonal', 'pc', 5, ['lemon', 'nimbu', 'nimboo', 'limbu', 'नींबू', 'लिंबू']],
  ['Capsicum', '🫑', 'seasonal', 'kg', 80, ['capsicum', 'shimla mirch', 'शिमला मिर्च']],
  ['Beetroot', '🟣', 'roots', 'kg', 40, ['beetroot', 'chukandar', 'बीट']],
  ['Radish', '⚪', 'roots', 'kg', 30, ['radish', 'mooli', 'muli', 'मूली', 'मुळा']],
  ['Lauki (Bottle Gourd)', '🍈', 'staples', 'pc', 35, ['lauki', 'dudhi', 'doodhi', 'लौकी', 'दुधी']],
  ['Green Peas', '🌱', 'seasonal', 'kg', 120, ['peas', 'matar', 'vatana', 'मटर', 'वाटाणा']],
  ['Cucumber', '🥒', 'seasonal', 'kg', 40, ['cucumber', 'kheera', 'kakdi', 'खीरा', 'काकडी']],
  ['Methi (Fenugreek)', '🍃', 'leafy', 'bunch', 15, ['methi', 'fenugreek', 'मेथी']],
  ['Shepu (Dill)', '🌿', 'leafy', 'bunch', 15, ['shepu', 'dill', 'शेपू']],
  ['Lal Math (Amaranth)', '🍃', 'leafy', 'bunch', 20, ['lal math', 'amaranth', 'लाल माठ']],
  ['Bathua', '🍃', 'leafy', 'bunch', 15, ['bathua', 'बथुआ']],
  ['Sarson (Mustard Greens)', '🍃', 'leafy', 'bunch', 20, ['sarson', 'mustard greens', 'सरसों']],
  ['Lettuce', '🥬', 'leafy', 'pc', 30, ['lettuce', 'सलाद पत्ता']],
  ['Spring Onion', '🧅', 'leafy', 'bunch', 15, ['spring onion', 'hara pyaz', 'हरा प्याज']],
  ['Spring Garlic', '🧄', 'leafy', 'bunch', 20, ['spring garlic', 'हरा लहसुन']],
  ['Red Spinach', '🍃', 'leafy', 'bunch', 20, ['red spinach', 'लाल पालक']],
  ['Mint (Pudina)', '🌿', 'herbs', 'bunch', 10, ['mint', 'pudina', 'पुदीना']],
  ['Curry Leaves', '🌿', 'herbs', 'bunch', 10, ['curry leaves', 'kadi patta', 'कड़ी पत्ता', 'कढीपत्ता']],
  ['Basil', '🌿', 'herbs', 'bunch', 20, ['basil', 'तुलसी']],
  ['Tulsi', '🌿', 'herbs', 'bunch', 10, ['tulsi', 'holy basil']],
  ['Lemongrass', '🌿', 'herbs', 'bunch', 20, ['lemongrass', 'गवती चहा']],
  ['Betel Leaves', '🍃', 'herbs', 'bunch', 20, ['betel leaves', 'paan', 'पान']],
  ['Parsley', '🌿', 'herbs', 'bunch', 25, ['parsley']],
  ['Sweet Potato', '🍠', 'roots', 'kg', 60, ['sweet potato', 'shakarkand', 'रतालू']],
  ['Arbi (Colocasia)', '🟤', 'roots', 'kg', 70, ['arbi', 'colocasia', 'अरबी']],
  ['Suran (Yam)', '🟤', 'roots', 'kg', 50, ['suran', 'yam', 'जिमीकंद']],
  ['Turnip', '⚪', 'roots', 'kg', 40, ['turnip', 'shalgam', 'शलजम']],
  ['Lotus Stem', '⚪', 'roots', 'kg', 100, ['lotus stem', 'kamal kakdi', 'कमल ककड़ी']],
  ['Red Onion', '🧅', 'staples', 'kg', 35, ['red onion', 'lal pyaz', 'लाल प्याज']],
  ['White Onion', '🧅', 'staples', 'kg', 30, ['white onion', 'safed pyaz', 'सफेद प्याज']],
  ['Desi Tomato', '🍅', 'staples', 'kg', 45, ['desi tomato', 'देसी टमाटर']],
  ['Long Brinjal', '🍆', 'staples', 'kg', 55, ['long brinjal', 'lambi baingan', 'लंबा बैंगन']],
  ['Round Brinjal', '🍆', 'staples', 'kg', 50, ['round brinjal', 'gol baingan', 'गोल बैंगन']],
  ['Turai (Ridge Gourd)', '🥒', 'staples', 'kg', 45, ['turai', 'ridge gourd', 'gilki', 'तुरई']],
  ['Snake Gourd', '🥒', 'staples', 'kg', 55, ['snake gourd', 'chichinda', 'चीचिंड़ा']],
  ['Karela (Bitter Gourd)', '🟢', 'staples', 'kg', 70, ['karela', 'bitter gourd', 'करेला', 'कारले']],
  ['Parwal (Pointed Gourd)', '🟢', 'staples', 'kg', 80, ['parwal', 'pointed gourd', 'परवल']],
  ['Tendli (Ivy Gourd)', '🟢', 'staples', 'kg', 90, ['tendli', 'ivy gourd', 'टिंडली']],
  ['Tinda', '🟢', 'staples', 'kg', 60, ['tinda', 'टिंडा']],
  ['Drumstick', '🥒', 'seasonal', 'kg', 90, ['drumstick', 'sahjan', 'मुनगा', 'शेवगा']],
  ['Pumpkin', '🎃', 'seasonal', 'kg', 30, ['pumpkin', 'kaddu', 'भोपळा', 'कद्दू']],
  ['Ash Gourd (Petha)', '🍈', 'seasonal', 'kg', 25, ['ash gourd', 'petha', 'पेठा']],
  ['Raw Papaya', '🍈', 'seasonal', 'kg', 30, ['raw papaya', 'kachcha papita', 'कच्चा पपीता']],
  ['Raw Banana', '🍌', 'seasonal', 'kg', 40, ['raw banana', 'kela', 'कच्चा केला']],
  ['Kairi (Raw Mango)', '🥭', 'seasonal', 'kg', 80, ['kairi', 'raw mango', 'कैरी']],
  ['Watermelon', '🍉', 'seasonal', 'pc', 80, ['watermelon', 'tarbooz', 'तरबूज']],
  ['Muskmelon', '🍈', 'seasonal', 'pc', 50, ['muskmelon', 'kharbuja', 'खरबूजा']],
  ['Papaya (Ripe)', '🍈', 'seasonal', 'pc', 40, ['papaya', 'papiita', 'पपीता']],
  ['Guava', '🍐', 'seasonal', 'kg', 60, ['guava', 'amrood', 'अमरूद']],
  ['Singhara (Water Chestnut)', '🟤', 'seasonal', 'kg', 80, ['singhara', 'water chestnut', 'सिंघाड़ा']],
  ['Jackfruit (Raw)', '🍈', 'seasonal', 'pc', 120, ['raw jackfruit', 'kathal', 'कटहल']],
  ['French Beans', '🫘', 'seasonal', 'kg', 90, ['french beans', 'beans', 'फलियाँ']],
  ['Broad Beans', '🫘', 'seasonal', 'kg', 100, ['broad beans', 'bakla', 'बकला']],
  ['Cluster Beans', '🫘', 'seasonal', 'kg', 80, ['cluster beans', 'gawar', 'ग्वार']],
  ['Cow Peas (Chawli)', '🫘', 'seasonal', 'kg', 90, ['cow peas', 'chawli', 'चवली']],
  ['Sweet Corn', '🌽', 'seasonal', 'pc', 20, ['sweet corn', 'makka', 'मक्का']],
  ['Baby Corn', '🌽', 'seasonal', 'kg', 120, ['baby corn', 'छोटा मक्का']],
  ['Zucchini', '🥒', 'seasonal', 'kg', 90, ['zucchini']],
  ['Yellow Capsicum', '🫑', 'seasonal', 'kg', 140, ['yellow capsicum', 'पीली शिमला']],
  ['Red Capsicum', '🫑', 'seasonal', 'kg', 140, ['red capsicum', 'लाल शिमला']],
  ['Broccoli', '🥦', 'seasonal', 'pc', 40, ['broccoli', 'हरा फूलगोभी']],
  ['Red Cabbage', '🟣', 'leafy', 'pc', 35, ['red cabbage', 'लाल पत्ता गोभी']],
  ['Patra Leaves', '🍃', 'leafy', 'bunch', 25, ['patra', 'अळूची पाने']],
  ['Moringa Leaves', '🍃', 'leafy', 'bunch', 20, ['moringa leaves', 'drumstick leaves', 'सहजन पत्ती']],
  ['Mushroom Pack 200g', '🍄', 'seasonal', 'pc', 50, ['mushroom']],
];

const PACK_SOURCES = [
  'Onion', 'Potato', 'Tomato', 'Green Chilli', 'Ginger', 'Garlic', 'Bhindi (Okra)', 'Brinjal',
  'Carrot', 'Beetroot', 'Radish', 'Green Peas', 'Cucumber', 'Sweet Potato', 'Arbi (Colocasia)',
  'Suran (Yam)', 'Turnip', 'Pumpkin', 'Turai (Ridge Gourd)', 'Karela (Bitter Gourd)',
  'Parwal (Pointed Gourd)', 'Tendli (Ivy Gourd)', 'Tinda', 'French Beans', 'Capsicum', 'Drumstick',
  'Snake Gourd', 'Cluster Beans', 'Baby Corn', 'Zucchini',
];
const PACKS: { label: string; qtyMilli: number; fraction: number }[] = [
  { label: '250g pack', qtyMilli: 250, fraction: 0.25 },
  { label: '500g pack', qtyMilli: 500, fraction: 0.5 },
  { label: '1kg pack', qtyMilli: 1000, fraction: 1 },
];

export const CATALOG: CatalogEntry[] = [
  ...BASE.map(([name, emoji, category, unit, rs, aliases]) => ({
    name, emoji, category, unit, rate: rs * 100, gstRate: 0, aliases: aliases ?? [],
  })),
  ...BASE.filter(([name]) => PACK_SOURCES.includes(name)).flatMap(([name, emoji, category, , rs]) =>
    PACKS.map((p) => ({
      name: `${name} ${p.label.replace(' pack', '')}`,
      emoji, category, unit: 'pc' as Unit,
      rate: Math.round(rs * 100 * p.fraction),
      variantLabel: p.label, packQty: p.qtyMilli, gstRate: 0,
      aliases: [`${name} ${p.label.replace(' pack', '')}`],
    }))),
];
