import Fuse, { type IFuseOptions } from 'fuse.js';
import type { Language, Product } from '../types/ledger.ts';
import { normalizeBanglaNFC } from './banglaInput.ts';
import { localizeLedgerText, resolveLocalizedRecordField } from './bilingualEngine.ts';

export interface FuzzySearchItem {
  id: string;
  name: string;
  code: string;
  searchCode?: string;
  searchAliases?: string;
  unit: string;
  stockQty: number;
  unitPrice?: number;
}

export interface FuzzySearchOptions {
  threshold?: number;
  limit?: number;
}

/**
 * Generates a readable short SKU/Code for any product (using an explicit sku/code if
 * present on the product object, otherwise deriving a clean uppercase code from ID).
 */
export function deriveProductCode(product: Product & { sku?: string; code?: string }): string {
  const explicit = (product.sku || product.code || '').trim();
  if (explicit) return explicit.toUpperCase();

  const rawId = (product.id || '').trim();
  if (!rawId) return 'ITEM';

  // Friendly readable demo codes (e.g. "prod-rice" -> "SKU-RICE") or short suffix for generated IDs
  const cleanSuffix = rawId.replace(/^prod[-_]?/i, '');
  if (cleanSuffix.length > 0 && cleanSuffix.length <= 10 && !/^\d{8,}/.test(cleanSuffix)) {
    return `SKU-${cleanSuffix.toUpperCase()}`;
  }
  const tail = cleanSuffix.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
  return `SKU-${tail || 'ITEM'}`;
}

export function buildProductSearchItems(
  products: Product[],
  getStock: (productId: string) => { quantity: number; avgCost: number } | undefined,
  lang: Language = 'en'
): FuzzySearchItem[] {
  return products.map((p) => {
    const stock = getStock(p.id);
    const code = deriveProductCode(p as Product & { sku?: string; code?: string });
    const localizedName = resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product');
    const enAlias = resolveLocalizedRecordField(p.name, p.nameBn, 'en', 'product');
    const bnAlias = resolveLocalizedRecordField(p.name, p.nameBn, 'bn', 'product');
    return {
      id: p.id,
      name: normalizeBanglaNFC(localizedName),
      code: normalizeBanglaNFC(code),
      searchCode: normalizeBanglaNFC(`${code} ${p.id}`),
      searchAliases: normalizeBanglaNFC(`${p.name} ${p.nameBn || ''} ${enAlias} ${bnAlias}`),
      unit: normalizeBanglaNFC(p.unit),
      stockQty: stock?.quantity ?? 0,
      unitPrice: stock?.avgCost ?? 0,
    };
  });
}

/**
 * Optimal String Alignment (restricted Damerau-Levenshtein) edit distance using
 * NFC-normalized Unicode code points so Bangla যুক্তবর্ণ / matra typos and swapped
 * adjacent characters rank accurately within the 0.4 threshold.
 */
export function damerauLevenshtein(aRaw: string, bRaw: string): number {
  const a = Array.from(normalizeBanglaNFC(aRaw));
  const b = Array.from(normalizeBanglaNFC(bRaw));
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function normalizedTokenTypoScore(query: string, candidateText: string, threshold: number): number | null {
  const q = normalizeBanglaNFC(query).trim().toLowerCase();
  const qLen = Array.from(q).length;
  if (qLen < 2) return null;

  const tokens = normalizeBanglaNFC(candidateText)
    .toLowerCase()
    .split(/[^a-z0-9\u0980-\u09ff]+/i)
    .filter(Boolean);

  let bestScore: number | null = null;
  for (const tok of tokens) {
    if (tok === q) return 0;
    if (tok.startsWith(q)) {
      const prefixScore = 0.05;
      bestScore = bestScore === null ? prefixScore : Math.min(bestScore, prefixScore);
      continue;
    }
    if (tok.includes(q)) {
      const subScore = 0.1;
      bestScore = bestScore === null ? subScore : Math.min(bestScore, subScore);
      continue;
    }

    const tokLen = Array.from(tok).length;
    const maxLen = Math.max(qLen, tokLen);
    if (maxLen === 0) continue;
    const dist = damerauLevenshtein(q, tok);
    const ratio = dist / maxLen;
    if (ratio <= threshold) {
      bestScore = bestScore === null ? ratio : Math.min(bestScore, ratio);
    }
  }

  // Also support multi-word query comparison directly
  if (q.includes(' ')) {
    const full = normalizeBanglaNFC(candidateText).toLowerCase();
    const maxLen = Math.max(qLen, Array.from(full).length);
    const ratio = damerauLevenshtein(q, full) / Math.max(1, maxLen);
    if (ratio <= threshold) {
      bestScore = bestScore === null ? ratio : Math.min(bestScore, ratio);
    }
  }

  return bestScore;
}

const DEFAULT_THRESHOLD = 0.4;

export function fuzzySearchItems<T extends FuzzySearchItem>(
  items: T[],
  query: string,
  options: FuzzySearchOptions = {}
): T[] {
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const trimmed = normalizeBanglaNFC(query).trim();
  if (!trimmed) {
    return typeof options.limit === 'number' ? items.slice(0, options.limit) : items;
  }

  const normalizedItems = items.map((item) => ({
    original: item,
    name: normalizeBanglaNFC(item.name),
    code: normalizeBanglaNFC(item.code),
    searchCode: normalizeBanglaNFC(item.searchCode || ''),
    searchAliases: normalizeBanglaNFC(item.searchAliases || ''),
    unit: normalizeBanglaNFC(item.unit),
    id: item.id,
  }));

  const fuseConfig: IFuseOptions<(typeof normalizedItems)[number]> = {
    threshold,
    ignoreLocation: true,
    includeScore: true,
    minMatchCharLength: 1,
    shouldSort: true,
    keys: [
      { name: 'name', weight: 0.55 },
      { name: 'searchAliases', weight: 0.25 },
      { name: 'code', weight: 0.12 },
      { name: 'searchCode', weight: 0.05 },
      { name: 'unit', weight: 0.03 },
    ],
  };

  const fuse = new Fuse(normalizedItems, fuseConfig);
  const fuseHits = fuse.search(trimmed);
  const scoredById = new Map<string, { item: T; score: number }>();

  for (const hit of fuseHits) {
    const baseScore = typeof hit.score === 'number' ? hit.score : 0.3;
    scoredById.set(hit.item.id, { item: hit.item.original, score: baseScore });
  }

  // Augment with Damerau-Levenshtein token check so swapped adjacent characters
  // or Bangla composite/matra typos always rank reliably under the 0.4 threshold.
  const qLower = trimmed.toLowerCase();
  for (const normItem of normalizedItems) {
    const item = normItem.original;
    const exactName = normItem.name.trim().toLowerCase();
    const exactCode = normItem.code.trim().toLowerCase();
    if (exactName === qLower || exactCode === qLower || item.id.toLowerCase() === qLower) {
      scoredById.set(item.id, { item, score: 0 });
      continue;
    }

    const combinedTarget = `${normItem.name} ${normItem.searchAliases} ${normItem.code} ${normItem.searchCode} ${normItem.unit}`;
    const dlScore = normalizedTokenTypoScore(qLower, combinedTarget, threshold);
    if (dlScore !== null) {
      const existing = scoredById.get(item.id);
      if (!existing || dlScore < existing.score) {
        scoredById.set(item.id, { item, score: dlScore });
      }
    }
  }

  const ranked = Array.from(scoredById.values())
    .sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name))
    .map((entry) => entry.item);

  return typeof options.limit === 'number' ? ranked.slice(0, options.limit) : ranked;
}

