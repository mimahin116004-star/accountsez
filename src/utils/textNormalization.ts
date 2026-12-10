import Fuse from 'fuse.js';

export type ProfileFieldDomain = 'person' | 'business' | 'address' | 'note' | 'product' | 'generic';

const BANGLA_CHAR_RE = /[\u0980-\u09FF]/;
const LATIN_LETTER_RE = /[A-Za-z]/;

const HONORIFIC_MAP: Record<string, string> = {
  'md.': 'Md.',
  'mr.': 'Mr.',
  'mrs.': 'Mrs.',
  'ms.': 'Ms.',
  'dr.': 'Dr.',
  'prof.': 'Prof.',
  'engr.': 'Engr.',
  'st.': 'St.',
  'rd.': 'Rd.',
  'co.': 'Co.',
  'ltd.': 'Ltd.',
  'pvt.': 'Pvt.',
  'inc.': 'Inc.',
  'no.': 'No.',
  md: 'Md.',
  mr: 'Mr.',
  mrs: 'Mrs.',
  ms: 'Ms.',
  dr: 'Dr.',
  engr: 'Engr.',
  prof: 'Prof.',
  haji: 'Haji',
  alhaj: 'Alhaj',
};

const LOWERCASE_CONNECTORS = new Set([
  'of',
  'and',
  'for',
  'in',
  'at',
  'to',
  'by',
  'the',
  'bin',
  'ibn',
  'binte',
  'ul',
  'al',
]);

const KNOWN_ACRONYMS = new Set([
  'A/C',
  'AC',
  'BD',
  'BIN',
  'CO',
  'EZ',
  'ID',
  'KG',
  'LLC',
  'MFS',
  'NID',
  'PCS',
  'PVC',
  'TIN',
  'TV',
  'UK',
  'USA',
  'VAT',
]);

/**
 * High-confidence spelling corrections applied automatically (and as suggestions)
 * when a word is clearly misspelled in English profile/product/location fields.
 * Valid uncommon names remain untouched unless explicitly matched here or accepted by the user.
 */
const EXACT_TYPO_CORRECTIONS: Record<string, string> = {
  // Bangladeshi localities & districts
  keranigonj: 'Keraniganj',
  keranigunj: 'Keraniganj',
  karaniganj: 'Keraniganj',
  keranigong: 'Keraniganj',
  narayangonj: 'Narayanganj',
  narayonganj: 'Narayanganj',
  narayongonj: 'Narayanganj',
  chittgong: 'Chittagong',
  chitagonj: 'Chittagong',
  chattogram: 'Chattogram',
  chattagram: 'Chattogram',
  gazipor: 'Gazipur',
  gajipur: 'Gazipur',
  savar: 'Savar',
  savor: 'Savar',
  uttora: 'Uttara',
  uttra: 'Uttara',
  mirpor: 'Mirpur',
  meerpur: 'Mirpur',
  mohammadpor: 'Mohammadpur',
  mohamadpur: 'Mohammadpur',
  mohammodpur: 'Mohammadpur',
  dhanmondhi: 'Dhanmondi',
  dhanmandi: 'Dhanmondi',
  golshan: 'Gulshan',
  gulshon: 'Gulshan',
  bananee: 'Banani',
  bonani: 'Banani',
  motijhil: 'Motijheel',
  motijeel: 'Motijheel',
  jatrabaree: 'Jatrabari',
  jatabari: 'Jatrabari',
  bashundora: 'Bashundhara',
  basundhara: 'Bashundhara',
  kawran: 'Karwan',
  shylet: 'Sylhet',
  silhet: 'Sylhet',
  rajshahee: 'Rajshahi',
  rajshai: 'Rajshahi',
  khulnaa: 'Khulna',
  barishal: 'Barishal',
  barisal: 'Barisal',
  cumilla: 'Cumilla',
  comilla: 'Comilla',
  mymenshing: 'Mymensingh',
  mymensing: 'Mymensingh',
  bogra: 'Bogra',
  bogura: 'Bogura',
  tongi: 'Tongi',
  tongee: 'Tongi',
  fatullah: 'Fatullah',
  fatula: 'Fatullah',
  narsingdhi: 'Narsingdi',
  norshingdi: 'Narsingdi',
  ashulia: 'Ashulia',
  ashuliya: 'Ashulia',
  nawabgonj: 'Nawabganj',
  manikgonj: 'Manikganj',
  munshigonj: 'Munshiganj',
  sirajgonj: 'Sirajganj',
  sunamgonj: 'Sunamganj',
  habigonj: 'Habiganj',
  kishoregonj: 'Kishoreganj',
  brahmanbaria: 'Brahmanbaria',
  brahmanbariya: 'Brahmanbaria',

  // Timber & product terms
  mahagony: 'Mahogany',
  mahogony: 'Mahogany',
  mahogani: 'Mahogany',
  mehogoni: 'Mahogany',
  mehgoni: 'Mahogany',
  shagoon: 'Shagun',
  sagoon: 'Shagun',
  teek: 'Teak',
  gambhar: 'Gamari',
  choukath: 'Chowkath',
  dril: 'Drill',
  meshin: 'Machine',
  mashin: 'Machine',
  plywod: 'Plywood',
  cementt: 'Cement',
  hardwere: 'Hardware',
  hardwar: 'Hardware',

  // Business / party / honorific words
  bismilah: 'Bismillah',
  treders: 'Traders',
  traderss: 'Traders',
  enterprize: 'Enterprise',
  enterprises: 'Enterprises',
  distributer: 'Distributor',
  distributors: 'Distributors',
  constuction: 'Construction',
  construcion: 'Construction',
  suppliar: 'Supplier',
  customar: 'Customer',
  genarel: 'General',
  generel: 'General',
  stor: 'Store',
  refinary: 'Refinery',
  factry: 'Factory',
  factroy: 'Factory',
  fatory: 'Factory',
  factorry: 'Factory',
  mils: 'Mills',
  millz: 'Mills',
  industris: 'Industries',
  industres: 'Industries',
  industri: 'Industry',
  garmnts: 'Garments',
  garmentz: 'Garments',
  textilez: 'Textiles',
  textil: 'Textiles',
  stiel: 'Steel',
  founry: 'Foundry',
  packging: 'Packaging',
  packagng: 'Packaging',
  spining: 'Spinning',
  spinnng: 'Spinning',
  korim: 'Karim',
  abdol: 'Abdul',
  rofik: 'Rafiq',
  rofiq: 'Rafiq',
  mizanur: 'Mizanur',
  hasan: 'Hasan',
  tariqul: 'Tariqul',
  tarikul: 'Tariqul',
};

const CANONICAL_SPELLING_CORPUS: Array<{ word: string; domains: ProfileFieldDomain[] }> = [
  // Localities & Addresses
  { word: 'Keraniganj', domains: ['address', 'generic', 'business'] },
  { word: 'Narayanganj', domains: ['address', 'generic'] },
  { word: 'Chattogram', domains: ['address', 'generic'] },
  { word: 'Chittagong', domains: ['address', 'generic'] },
  { word: 'Gazipur', domains: ['address', 'generic'] },
  { word: 'Dhaka', domains: ['address', 'generic'] },
  { word: 'Savar', domains: ['address', 'generic'] },
  { word: 'Uttara', domains: ['address', 'generic'] },
  { word: 'Mirpur', domains: ['address', 'generic'] },
  { word: 'Mohammadpur', domains: ['address', 'generic'] },
  { word: 'Dhanmondi', domains: ['address', 'generic'] },
  { word: 'Gulshan', domains: ['address', 'generic'] },
  { word: 'Banani', domains: ['address', 'generic'] },
  { word: 'Motijheel', domains: ['address', 'generic'] },
  { word: 'Jatrabari', domains: ['address', 'generic'] },
  { word: 'Bashundhara', domains: ['address', 'generic'] },
  { word: 'Karwan', domains: ['address', 'generic'] },
  { word: 'Sylhet', domains: ['address', 'generic'] },
  { word: 'Rajshahi', domains: ['address', 'generic'] },
  { word: 'Khulna', domains: ['address', 'generic'] },
  { word: 'Barishal', domains: ['address', 'generic'] },
  { word: 'Cumilla', domains: ['address', 'generic'] },
  { word: 'Mymensingh', domains: ['address', 'generic'] },
  { word: 'Bogura', domains: ['address', 'generic'] },
  { word: 'Tongi', domains: ['address', 'generic'] },
  { word: 'Fatullah', domains: ['address', 'generic'] },
  { word: 'Narsingdi', domains: ['address', 'generic'] },
  { word: 'Ashulia', domains: ['address', 'generic'] },
  { word: 'Manikganj', domains: ['address', 'generic'] },
  { word: 'Munshiganj', domains: ['address', 'generic'] },
  { word: 'Brahmanbaria', domains: ['address', 'generic'] },
  { word: 'Road', domains: ['address', 'generic'] },
  { word: 'Market', domains: ['address', 'business', 'generic'] },
  { word: 'Bazar', domains: ['address', 'business', 'generic'] },

  // Common Bangladeshi Person Names
  { word: 'Abdul', domains: ['person', 'business', 'generic'] },
  { word: 'Karim', domains: ['person', 'business', 'generic'] },
  { word: 'Rahim', domains: ['person', 'business', 'generic'] },
  { word: 'Hasan', domains: ['person', 'business', 'generic'] },
  { word: 'Rafiq', domains: ['person', 'business', 'generic'] },
  { word: 'Mizan', domains: ['person', 'business', 'generic'] },
  { word: 'Tariqul', domains: ['person', 'generic'] },
  { word: 'Islam', domains: ['person', 'business', 'generic'] },
  { word: 'Nadia', domains: ['person', 'business', 'generic'] },
  { word: 'Kamal', domains: ['person', 'generic'] },
  { word: 'Jamal', domains: ['person', 'generic'] },
  { word: 'Salam', domains: ['person', 'generic'] },
  { word: 'Barkat', domains: ['person', 'generic'] },
  { word: 'Faruk', domains: ['person', 'generic'] },
  { word: 'Siddique', domains: ['person', 'generic'] },
  { word: 'Rahman', domains: ['person', 'business', 'generic'] },
  { word: 'Hossain', domains: ['person', 'generic'] },
  { word: 'Uddin', domains: ['person', 'generic'] },
  { word: 'Chowdhury', domains: ['person', 'business', 'generic'] },
  { word: 'Mahmud', domains: ['person', 'generic'] },

  // Business / Trade Terms
  { word: 'Bismillah', domains: ['business', 'generic'] },
  { word: 'Hardware', domains: ['business', 'product', 'generic'] },
  { word: 'Traders', domains: ['business', 'generic'] },
  { word: 'Enterprise', domains: ['business', 'generic'] },
  { word: 'Distributors', domains: ['business', 'generic'] },
  { word: 'Construction', domains: ['business', 'generic'] },
  { word: 'Builders', domains: ['business', 'generic'] },
  { word: 'General', domains: ['business', 'generic'] },
  { word: 'Store', domains: ['business', 'generic'] },
  { word: 'Timber', domains: ['business', 'product', 'generic'] },
  { word: 'Sawmill', domains: ['business', 'address', 'generic'] },
  { word: 'Trading', domains: ['business', 'generic'] },
  { word: 'Refinery', domains: ['business', 'generic'] },
  { word: 'Factory', domains: ['business', 'address', 'generic'] },
  { word: 'Mills', domains: ['business', 'generic'] },
  { word: 'Mill', domains: ['business', 'generic'] },
  { word: 'Industries', domains: ['business', 'generic'] },
  { word: 'Industrial', domains: ['business', 'address', 'generic'] },
  { word: 'Agro', domains: ['business', 'generic'] },
  { word: 'Steel', domains: ['business', 'product', 'generic'] },
  { word: 'Garments', domains: ['business', 'generic'] },
  { word: 'Textiles', domains: ['business', 'generic'] },
  { word: 'Foundry', domains: ['business', 'generic'] },
  { word: 'Packaging', domains: ['business', 'generic'] },
  { word: 'Spinning', domains: ['business', 'generic'] },
  { word: 'Plant', domains: ['business', 'address', 'generic'] },

  // Product / Notes Words
  { word: 'Mahogany', domains: ['product', 'note', 'generic'] },
  { word: 'Shagun', domains: ['product', 'note', 'generic'] },
  { word: 'Gamari', domains: ['product', 'note', 'generic'] },
  { word: 'Plywood', domains: ['product', 'note', 'generic'] },
  { word: 'Cement', domains: ['product', 'note', 'generic'] },
  { word: 'Machine', domains: ['product', 'note', 'generic'] },
  { word: 'Drill', domains: ['product', 'note', 'generic'] },
];

export interface SpellingSuggestion {
  original: string;
  replacement: string;
  fullSuggestion: string;
  confidence: 'exact' | 'fuzzy';
}

function capitalizeWordSegment(seg: string, isFirstWord: boolean, domain: ProfileFieldDomain): string {
  if (!seg || BANGLA_CHAR_RE.test(seg) || !LATIN_LETTER_RE.test(seg)) {
    return seg;
  }

  // Extract leading/trailing punctuation around core letters (e.g. "(abdul)", "karim,", "md.")
  const match = seg.match(/^([^A-Za-z0-9]*)([A-Za-z0-9.''/-]+)([^A-Za-z0-9]*)$/);
  if (!match) return seg;
  const [, prefix, core, suffix] = match;

  const withTrailingDot = suffix.startsWith('.') ? `${core}.` : core;
  const lowerWithDot = withTrailingDot.toLowerCase();
  const lowerCore = core.toLowerCase();

  // Honorifics & common abbreviations (only apply bare honorifics like "md" -> "Md." in person/business contexts)
  if (HONORIFIC_MAP[lowerWithDot]) {
    const mapped = HONORIFIC_MAP[lowerWithDot];
    const cleanSuffix = suffix.startsWith('.') ? suffix.slice(1) : suffix;
    return `${prefix}${mapped}${cleanSuffix}`;
  }
  if (
    (domain === 'person' || domain === 'business') &&
    HONORIFIC_MAP[lowerCore] &&
    !suffix.startsWith('.')
  ) {
    return `${prefix}${HONORIFIC_MAP[lowerCore]}${suffix}`;
  }

  // Dotted initials like a.k. or r.k.m -> A.K. / R.K.M
  if (/^[A-Za-z](\.[A-Za-z])+\.?$/.test(withTrailingDot)) {
    const cleanSuffix = suffix.startsWith('.') ? suffix.slice(1) : suffix;
    const upperDotted = withTrailingDot
      .split('.')
      .map((part) => (part ? part.toUpperCase() : ''))
      .join('.');
    return `${prefix}${upperDotted}${cleanSuffix}`;
  }

  // Known acronyms or short intentional uppercase codes (<= 4 uppercase chars when user typed all uppercase)
  if (KNOWN_ACRONYMS.has(core.toUpperCase()) && core === core.toUpperCase()) {
    return `${prefix}${core.toUpperCase()}${suffix}`;
  }

  // Hyphenated parts: e.g. "al-amin" -> "Al-Amin"
  if (core.includes('-')) {
    const parts = core.split('-').map((p) => {
      if (!p) return p;
      const lp = p.toLowerCase();
      if (lp === 'al' || lp === 'ul') return lp.charAt(0).toUpperCase() + lp.slice(1);
      return lp.charAt(0).toUpperCase() + lp.slice(1);
    });
    return `${prefix}${parts.join('-')}${suffix}`;
  }

  // Middle lowercase connectors (e.g., "House of Timber", "Karim bin Ali")
  if (!isFirstWord && LOWERCASE_CONNECTORS.has(lowerCore) && domain !== 'person') {
    return `${prefix}${lowerCore}${suffix}`;
  }
  if (
    !isFirstWord &&
    domain === 'person' &&
    (lowerCore === 'bin' || lowerCore === 'ibn' || lowerCore === 'binte' || lowerCore === 'al' || lowerCore === 'ul')
  ) {
    return `${prefix}${lowerCore}${suffix}`;
  }

  // Preserve camelCase/mixed-case brand names if user deliberately capitalized inside (e.g. "iPhone", "eShop", "bKash")
  if (/^[a-z][A-Z]/.test(core) || (/[a-z]/.test(core) && /[A-Z]/.test(core.slice(1)))) {
    return seg;
  }

  // Default Title Case for English words (handles all-lowercase AND accidental ALL-CAPS words > 4 chars)
  const title = lowerCore.charAt(0).toUpperCase() + lowerCore.slice(1);
  return `${prefix}${title}${suffix}`;
}

/**
 * Automatically applies clean Title Case & honorific formatting to English names,
 * business entities, addresses, and notes, while preserving Bangla Unicode untouched.
 */
export function autoCapitalizeProfileText(
  input: string,
  domain: ProfileFieldDomain = 'generic'
): string {
  if (!input) return input;
  // Preserve leading/trailing whitespace shape if non-empty
  const tokens = input.split(/(\s+)/);
  let wordIndex = 0;
  return tokens
    .map((tok) => {
      if (!tok || /^\s+$/.test(tok)) return tok;
      const out = capitalizeWordSegment(tok, wordIndex === 0, domain);
      wordIndex += 1;
      return out;
    })
    .join('');
}

/**
 * Live-safe normalization that formats only completed words before trailing whitespace
 * so mid-word typing and cursor feel natural.
 */
export function autoCapitalizeCompletedWordsLive(
  input: string,
  domain: ProfileFieldDomain = 'generic'
): string {
  if (!input || !/\s/.test(input)) return input;
  const lastSpaceIdx = Math.max(input.lastIndexOf(' '), input.lastIndexOf('\t'));
  if (lastSpaceIdx < 0) return input;
  const head = input.slice(0, lastSpaceIdx + 1);
  const tail = input.slice(lastSpaceIdx + 1);
  return `${autoCapitalizeProfileText(head, domain)}${tail}`;
}

/**
 * Applies unambiguous high-confidence spelling fixes (from known Bangladeshi locality,
 * timber, and business/name typo maps) + Title Case capitalization.
 * Uncommon or unfamiliar names not in the typo dictionary are capitalized cleanly without overwriting.
 */
export function normalizeAndAutoCorrectProfileText(
  input: string,
  domain: ProfileFieldDomain = 'generic'
): string {
  if (!input) return input;
  const tokens = input.split(/(\s+)/);
  let wordIndex = 0;
  return tokens
    .map((tok) => {
      if (!tok || /^\s+$/.test(tok)) return tok;
      if (BANGLA_CHAR_RE.test(tok) || !LATIN_LETTER_RE.test(tok)) {
        wordIndex += 1;
        return tok;
      }
      const match = tok.match(/^([^A-Za-z0-9]*)([A-Za-z0-9''-]+)([^A-Za-z0-9]*)$/);
      if (match) {
        const [, prefix, core, suffix] = match;
        const lower = core.toLowerCase();
        const exactFix = EXACT_TYPO_CORRECTIONS[lower];
        if (exactFix) {
          wordIndex += 1;
          return `${prefix}${exactFix}${suffix}`;
        }
      }
      const capitalized = capitalizeWordSegment(tok, wordIndex === 0, domain);
      wordIndex += 1;
      return capitalized;
    })
    .join('');
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = Array.from({ length: n + 1 }, (_, j) => j);
  const curr = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        curr[j] = Math.min(curr[j], (i >= 2 && j >= 2 ? prev[j - 2] : i + j) + 1);
      }
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

/**
 * Produces non-destructive spelling correction suggestions for English tokens using
 * both exact typo mappings and Fuse.js + Levenshtein matching against curated domain terms
 * plus any business-specific vocabulary (existing customers/suppliers/products).
 */
export function suggestProfileSpelling(
  input: string,
  domain: ProfileFieldDomain = 'generic',
  extraWords: string[] = []
): SpellingSuggestion[] {
  if (!input || !LATIN_LETTER_RE.test(input)) return [];
  const trimmed = input.trim();
  if (!trimmed) return [];

  const candidateWordsMap = new Map<string, string>();
  for (const item of CANONICAL_SPELLING_CORPUS) {
    if (domain === 'generic' || item.domains.includes(domain) || item.domains.includes('generic')) {
      candidateWordsMap.set(item.word.toLowerCase(), item.word);
    }
  }
  for (const raw of extraWords) {
    for (const part of String(raw || '').split(/\s+/)) {
      const clean = part.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
      if (clean.length >= 3 && LATIN_LETTER_RE.test(clean) && !BANGLA_CHAR_RE.test(clean)) {
        candidateWordsMap.set(clean.toLowerCase(), autoCapitalizeProfileText(clean, domain));
      }
    }
  }

  const candidateWords = Array.from(candidateWordsMap.values());
  const fuse = new Fuse(
    candidateWords.map((word) => ({ word })),
    {
      keys: ['word'],
      threshold: 0.42,
      includeScore: true,
      ignoreLocation: true,
      minMatchCharLength: 3,
    }
  );

  const parts = input.split(/(\s+)/);
  const suggestions: SpellingSuggestion[] = [];
  const seenKey = new Set<string>();

  parts.forEach((tok, idx) => {
    if (!tok || /^\s+$/.test(tok) || BANGLA_CHAR_RE.test(tok) || !LATIN_LETTER_RE.test(tok)) {
      return;
    }
    const match = tok.match(/^([^A-Za-z0-9]*)([A-Za-z]{3,})([^A-Za-z0-9]*)$/);
    if (!match) return;
    const [, prefix, core, suffix] = match;
    const lower = core.toLowerCase();

    // Skip if already a known canonical word
    if (candidateWordsMap.has(lower)) return;

    const exact = EXACT_TYPO_CORRECTIONS[lower];
    let replacement: string | null = exact || null;
    let confidence: 'exact' | 'fuzzy' = 'exact';

    if (!replacement) {
      const maxEdits = core.length <= 3 ? 1 : 2;
      const hits = fuse.search(core);
      for (const hit of hits) {
        const cand = hit.item.word;
        const candLower = cand.toLowerCase();
        if (candLower === lower) continue;
        const allowed = core.length === 4 && cand.length <= 4 ? 1 : maxEdits;
        const dist = editDistance(lower, candLower);
        if (dist <= allowed && Math.abs(cand.length - core.length) <= 2) {
          replacement = cand;
          confidence = 'fuzzy';
          break;
        }
      }

      if (!replacement) {
        let bestDist = maxEdits + 1;
        let bestCand: string | null = null;
        for (const cand of candidateWords) {
          const candLower = cand.toLowerCase();
          if (Math.abs(cand.length - core.length) > 2) continue;
          const allowed = core.length === 4 && cand.length <= 4 ? 1 : maxEdits;
          const dist = editDistance(lower, candLower);
          if (dist <= allowed && dist < bestDist && candLower[0] === lower[0]) {
            bestDist = dist;
            bestCand = cand;
          }
        }
        if (bestCand) {
          replacement = bestCand;
          confidence = 'fuzzy';
        }
      }
    }

    if (!replacement) return;
    const key = `${idx}:${lower}->${replacement.toLowerCase()}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);

    const rebuilt = parts
      .map((p, pIdx) =>
        pIdx === idx
          ? `${prefix}${replacement}${suffix}`
          : autoCapitalizeProfileText(p, domain)
      )
      .join('');

    suggestions.push({
      original: core,
      replacement,
      fullSuggestion: rebuilt,
      confidence,
    });
  });

  return suggestions;
}
