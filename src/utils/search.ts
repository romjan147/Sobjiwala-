import { MARKET_MAP, type MarketKey, type Product, type VegCategory } from '../types';

/**
 * Normalize Bengali Unicode variants (e.g. precomposed vs nukta-decomposed য়/ড়/ঢ়)
 * so Bangla searches match reliably regardless of keyboard (Avro, Bijoy, Gboard, Ridmik).
 */
export function normalizeBengaliText(input: string): string {
  return String(input || '')
    .normalize('NFC')
    .replace(/\u09AF\u09BC/g, '\u09DF') // য + ় -> য়
    .replace(/\u09A1\u09BC/g, '\u09DC') // ড + ় -> ড়
    .replace(/\u09A2\u09BC/g, '\u09DD') // ঢ + ় -> ঢ়
    .replace(/\u09DF/g, 'য়')
    .replace(/\u09DC/g, 'ড়')
    .replace(/\u09DD/g, 'ঢ়')
    .replace(/[\u0981]/g, '') // drop chandrabindu so পেয়াজ matches পেঁয়াজ
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const BN_CONSONANTS: Record<string, string> = {
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'ch',
  ছ: 'chh',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'bh',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 'sh',
  ষ: 'sh',
  স: 's',
  হ: 'h',
  'ড়': 'r',
  'ঢ়': 'rh',
  'য়': 'y',
  'ৎ': 't',
  'ং': 'ng',
  'ঃ': 'h',
};

const BN_VOWELS: Record<string, string> = {
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  ঋ: 'ri',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};

const BN_MATRAS: Record<string, string> = {
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
};

/**
 * Lightweight rule-based Bengali -> Banglish transliterator so even brand-new
 * custom items added by the shopkeeper work with Banglish searches automatically.
 */
export function bengaliToBanglish(input: string): string {
  const s = normalizeBengaliText(input);
  let out = '';

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = s[i + 1] ?? '';

    // Handle composed chars like ড় / ঢ় / য় (two code points after replacement)
    const pair = ch + next;
    if (pair === 'ড়' || pair === 'ঢ়' || pair === 'য়') {
      const mapped = BN_CONSONANTS[pair];
      const after = s[i + 2] ?? '';
      out += mapped;
      if (after === '্') {
        i += 2;
        continue;
      }
      if (BN_MATRAS[after]) {
        out += BN_MATRAS[after];
        i += 2;
        continue;
      }
      if (after && after !== ' ' && i + 2 < s.length - 1) {
        out += 'o';
      }
      i += 1;
      continue;
    }

    if (BN_VOWELS[ch]) {
      out += BN_VOWELS[ch];
      continue;
    }

    if (BN_MATRAS[ch]) {
      out += BN_MATRAS[ch];
      continue;
    }

    if (ch === '্') {
      continue;
    }

    if (BN_CONSONANTS[ch]) {
      out += BN_CONSONANTS[ch];
      // Add inherent vowel if followed by another consonant or end-of-word vowel-like sound
      if (next && next !== ' ' && !BN_MATRAS[next] && next !== '্') {
        out += 'o';
      }
      continue;
    }

    out += ch;
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Fold common Banglish spelling variations into a canonical phonetic key:
 * e.g. "peaj" / "peyaj" / "piaj" / "piyaj" -> similar tokens, "aloo" -> "alu", "machh" -> "mach".
 */
export function normalizePhoneticLatin(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/['"`.,\-_/()]+/g, ' ')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/v/g, 'b')
    .replace(/sh/g, 's')
    .replace(/chh/g, 'ch')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/rh/g, 'r')
    .replace(/zh/g, 'j')
    .replace(/z/g, 'j')
    .replace(/w/g, 'o')
    .replace(/ee|ea|ei|ie/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/ey|ay|ya/g, 'ia')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const MARKET_KEYWORDS: Record<MarketKey, string[]> = {
  veg: ['সবজি', 'সবজি বাজার', 'শাক', 'vegetable', 'vegetables', 'veggie', 'veg', 'sobji', 'shobji', 'bajar', 'bazar', 'shak', 'sak'],
  fish: ['মাছ', 'মাছের বাজার', 'fish', 'seafood', 'mach', 'maach', 'machh', 'macher'],
  meat: ['মাংস', 'মাংসের বাজার', 'meat', 'mangsho', 'mangso', 'goshto', 'gosto'],
  fruit: ['ফল', 'ফল বাজার', 'ফলমূল', 'fruit', 'fruits', 'fol', 'phol', 'folmul'],
  ready_to_cook: [
    'রেডি টু কুক',
    'কাটা',
    'কাটা সবজি',
    'পরিষ্কার',
    'রেডি',
    'ready to cook',
    'ready',
    'cook',
    'cut',
    'chopped',
    'peeled',
    'cleaned',
    'sliced',
    'diced',
    'kata',
    'katakuti',
    'poriskar',
    'chola',
    'chhola',
    'rtc',
  ],
};

const CATEGORY_KEYWORDS: Record<VegCategory, string[]> = {
  leafy: ['পাতা সবজি', 'শাক', 'leafy', 'greens', 'shak', 'sak', 'pata'],
  fruit: ['তরকারি', 'torkari'],
  root: ['মূল সবজি', 'root', 'mul'],
  spice: ['মসলা', 'ঝাল', 'spice', 'spices', 'mosla', 'moshla', 'jhal'],
};

/**
 * Rich bilingual + Banglish synonym table for all standard products so common
 * spelling variants always hit on the very first keystroke.
 */
const PRODUCT_KEYWORDS_BY_ID: Record<string, string[]> = {
  // Vegetables
  potato: ['আলু', 'potato', 'alu', 'aloo', 'gol alu'],
  onion: ['পেঁয়াজ', 'পেয়াজ', 'পিঁয়াজ', 'পিয়াজ', 'onion', 'peyaj', 'peaj', 'piaj', 'piyaj', 'peonj'],
  tomato: ['টমেটো', 'tomato', 'tometo', 'tamatar'],
  brinjal: ['বেগুন', 'brinjal', 'eggplant', 'aubergine', 'begun', 'begoon'],
  spinach: ['পালং শাক', 'পালং', 'spinach', 'palong', 'palong shak', 'palong sak', 'palak'],
  garlic: ['রসুন', 'garlic', 'roshun', 'rosun', 'rashun'],
  ginger: ['আদা', 'ginger', 'ada'],
  okra: ['ঢেঁড়স', 'ঢেড়স', 'ভেন্ডি', 'okra', 'lady finger', 'ladies finger', 'dherosh', 'dheros', 'dharosh', 'bhendi', 'vendi'],
  potol: ['পটল', 'pointed gourd', 'potol', 'patal', 'parwal'],
  kochu: ['কচুর মুখী', 'কচু', 'কচুমুখী', 'taro', 'taro root', 'kochu', 'kochur mukhi', 'mukhi'],
  lau: ['লাউ', 'bottle gourd', 'gourd', 'lau', 'kodu'],
  kumra: ['কুমড়া', 'মিষ্টি কুমড়া', 'pumpkin', 'kumra', 'mishti kumra', 'misti kumra', 'kaddu'],
  red_spinach: ['লাল শাক', 'লালশাক', 'red spinach', 'red amaranth', 'lal shak', 'lal sak', 'lalshak'],
  green_chili: ['কাঁচা মরিচ', 'কাচামরিচ', 'মরিচ', 'green chili', 'green chilli', 'chili', 'chilli', 'kacha morich', 'morich', 'lanka'],
  lemon: ['লেবু', 'lemon', 'lime', 'lebu', 'kagoji lebu'],
  coriander: ['ধনেপাতা', 'ধনে পাতা', 'coriander', 'cilantro', 'dhonepata', 'dhone pata', 'dhonia', 'dhania'],
  carrot: ['গাজর', 'carrot', 'gajor'],
  cauliflower: ['ফুলকপি', 'cauliflower', 'fulkopi', 'phulkopi', 'ful kopi', 'kopi'],
  cabbage: ['বাঁধাকপি', 'বাধাকপি', 'cabbage', 'badhakopi', 'bandhakopi', 'badha kopi', 'kopi'],
  cucumber: ['শসা', 'cucumber', 'shosha', 'sosa', 'khira'],

  // Fish
  fish_rohu: ['রুই মাছ', 'রুই', 'rohu', 'rui', 'ruhi', 'rui mach', 'mach'],
  fish_katla: ['কাতলা মাছ', 'কাতলা', 'katla', 'catla', 'katol', 'katla mach'],
  fish_hilsa: ['ইলিশ মাছ', 'ইলিশ', 'hilsa', 'ilish', 'elish', 'ilish mach'],
  fish_tilapia: ['তেলাপিয়া মাছ', 'তেলাপিয়া', 'tilapia', 'telapia', 'telapiya'],
  fish_pangas: ['পাঙ্গাস মাছ', 'পাঙ্গাস', 'পাঙাশ', 'pangas', 'pangash', 'pangasius'],
  fish_shrimp: ['চিংড়ি মাছ', 'চিংড়ি', 'shrimp', 'prawn', 'chingri', 'chingri mach'],

  // Meat
  meat_beef: ['গরুর মাংস', 'গরু', 'beef', 'goru', 'gorur mangsho', 'gorur mangso', 'gorur goshto'],
  meat_mutton: ['খাসির মাংস', 'খাসি', 'mutton', 'goat', 'khashi', 'khasir mangsho', 'khasir mangso'],
  meat_broiler: ['ব্রয়লার মুরগি', 'ব্রয়লার', 'মুরগি', 'broiler', 'chicken', 'murgi', 'murgir mangsho', 'broilar'],
  meat_sonali: ['সোনালী মুরগি', 'সোনালী', 'দেশি মুরগি', 'sonali', 'chicken', 'sonali murgi', 'murgi'],
  meat_duck: ['হাঁসের মাংস', 'হাঁস', 'হাসের মাংস', 'duck', 'has', 'hash', 'hasher mangsho', 'haser mangsho'],

  // Fruits
  fruit_mango: ['পাকা আম', 'আম', 'mango', 'aam', 'am', 'paka am'],
  fruit_banana: ['সবরি কলা', 'কলা', 'banana', 'kola', 'sobri kola', 'shobri kola'],
  fruit_apple: ['আপেল', 'apple', 'apel'],
  fruit_orange: ['কমলা', 'orange', 'komola', 'malta'],
  fruit_guava: ['পেয়ারা', 'guava', 'peyara', 'peara'],
  fruit_coconut: ['ডাব', 'নারিকেল', 'green coconut', 'coconut', 'dab', 'daab', 'narikel'],

  // Ready to Cook
  rtc_potato: ['কাটা আলু', 'cut potato', 'peeled potato', 'diced potato', 'kata alu', 'kata aloo', 'ready potato'],
  rtc_onion: ['কাটা পেঁয়াজ', 'কাটা পেয়াজ', 'sliced onion', 'chopped onion', 'kata peyaj', 'kata peaj', 'kata piaj', 'kata piyaj'],
  rtc_mixed_veg: ['মিক্সড কাটা সবজি', 'মিক্সড সবজি', 'কাটা সবজি', 'mixed cut vegetables', 'mixed vegetables', 'kata sobji', 'mix sobji', 'mixed sobji'],
  rtc_potol_okra: ['কাটা পটল ও ঢেঁড়স', 'কাটা পটল', 'কাটা ঢেঁড়স', 'cut potol okra', 'kata potol', 'kata dherosh', 'kata dheros'],
  rtc_garlic: ['ছোলা রসুন', 'খোসা ছাড়ানো রসুন', 'peeled garlic', 'chola roshun', 'chhola roshun', 'chola rosun', 'kata roshun'],
  rtc_fish_rohu: ['কাটা ও পরিষ্কার রুই মাছ', 'কাটা রুই মাছ', 'পরিষ্কার রুই', 'cleaned rohu', 'cut rohu fish', 'kata rui', 'poriskar rui'],
  rtc_fish_shrimp: ['পরিষ্কার চিংড়ি মাছ', 'কাটা চিংড়ি', 'cleaned shrimp', 'peeled shrimp', 'poriskar chingri', 'kata chingri'],
  rtc_meat_chicken: ['কাটা ও রেডি মুরগির মাংস', 'কাটা মুরগি', 'রেডি চিকেন', 'cut chicken', 'ready chicken', 'kata murgi', 'ready murgi'],
};

function tokenize(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/**
 * Matches a search query in Bangla, English, or Banglish regardless of active app language.
 * Multi-word queries (e.g. "kata alu" / "কাটা আলু" / "cut potato") match when every token matches.
 */
export function matchesMultilingualSearch(
  query: string,
  product: Pick<Product, 'id' | 'name' | 'category' | 'iconKey'>,
  marketKey: MarketKey,
  englishProductName: string,
  marketLabelEn?: string
): boolean {
  const rawQuery = query.trim();
  if (!rawQuery) return true;

  const bnQuery = normalizeBengaliText(rawQuery);
  const latinQuery = rawQuery.toLowerCase().trim();
  const phoneticQuery = normalizePhoneticLatin(latinQuery);
  const compactQuery = phoneticQuery.replace(/\s+/g, '');

  const keywords: string[] = [
    product.name,
    englishProductName,
    bengaliToBanglish(product.name),
    MARKET_MAP[marketKey].label,
    marketLabelEn || '',
    ...MARKET_KEYWORDS[marketKey],
    ...(marketKey === 'veg' ? CATEGORY_KEYWORDS[product.category] : []),
    ...(PRODUCT_KEYWORDS_BY_ID[product.id] ?? []),
  ];

  // Build normalized haystack strings
  const bnHaystack = normalizeBengaliText(keywords.join(' '));
  const rawLatinHaystack = keywords.join(' ').toLowerCase();
  const phoneticHaystack = normalizePhoneticLatin(rawLatinHaystack);
  const compactHaystack = phoneticHaystack.replace(/\s+/g, '');

  // Fast direct substring checks (handles exact Bangla, English, or space-less Banglish)
  if (bnQuery && bnHaystack.includes(bnQuery)) return true;
  if (latinQuery && rawLatinHaystack.includes(latinQuery)) return true;
  if (phoneticQuery && phoneticHaystack.includes(phoneticQuery)) return true;
  if (compactQuery.length >= 2 && compactHaystack.includes(compactQuery)) return true;

  // Token-by-token match for mixed/multi-word queries like "kata potato" or "কাটা alu"
  const rawTokens = tokenize(rawQuery);
  if (rawTokens.length > 1) {
    return rawTokens.every((tok) => {
      const bnTok = normalizeBengaliText(tok);
      const latTok = tok.toLowerCase();
      const phTok = normalizePhoneticLatin(tok);
      return (
        (bnTok && bnHaystack.includes(bnTok)) ||
        (latTok && rawLatinHaystack.includes(latTok)) ||
        (phTok && phoneticHaystack.includes(phTok)) ||
        (phTok.length >= 2 && compactHaystack.includes(phTok))
      );
    });
  }

  return false;
}
