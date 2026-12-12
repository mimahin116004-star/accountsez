import type { CustomProductCluster, Language, Product } from '../types/ledger.ts';
import { round2 } from './accounting.ts';
import { normalizeBanglaNFC } from './banglaInput.ts';
import { localizeLedgerText } from './bilingualEngine.ts';

export interface ProductGroupDescriptor {
  key: string;
  labelEn: string;
  labelBn: string;
  isCustom?: boolean;
  autoKey?: string;
}

export interface GroupUnitSummary {
  unit: string;
  totalQty: number;
  totalValue: number;
}

export interface StockSnapshotSlice {
  quantity: number;
  avgCost: number;
  totalValue: number;
}

export interface ProductRowWithStock {
  product: Product;
  stock: StockSnapshotSlice;
}

export interface InventoryCluster {
  key: string;
  labelEn: string;
  labelBn: string;
  isGroup: boolean;
  source: 'custom' | 'auto' | 'standalone';
  customClusterId?: string;
  autoKey?: string;
  items: ProductRowWithStock[];
  unitSummaries: GroupUnitSummary[];
  totalQtyAllUnits: number;
  totalValueAllUnits: number;
}

export interface BuildInventoryClustersOptions {
  customClusters?: CustomProductCluster[];
  dismissedAutoClusterKeys?: string[];
}

interface StaticProductFamily {
  key: string;
  labelEn: string;
  labelBn: string;
  /** Keywords matched against normalized English or Bangla product name */
  matchEn: RegExp[];
  matchBn: RegExp[];
  /** Optional negative guard so e.g. Engine Oil doesn't go into Vegetable Oil */
  excludeEn?: RegExp[];
  excludeBn?: RegExp[];
}

const STATIC_PRODUCT_FAMILIES: StaticProductFamily[] = [
  {
    key: 'vegetable-oil',
    labelEn: 'Vegetable Oil',
    labelBn: 'ভোজ্য তেল',
    matchEn: [
      /\b(sunflower|soybean|soya|mustard|palm|canola|olive|corn|rice\s*bran|sesame|rapeseed|vegetable|cooking|edible)\s+oil\b/i,
      /\b(soybean|sunflower|mustard|palm|canola|olive)\b/i,
    ],
    matchBn: [
      /(সয়াবিন|সরিষা|সরিষার|সূর্যমুখী|পাম|ক্যানোলা|অলিভ|রাইস\s*ব্র্যান|ভোজ্য)\s*(তেল|অয়েল)/,
      /(সয়াবিন|সূর্যমুখী|ভোজ্য\s*তেল)/,
    ],
    excludeEn: [/\b(engine|motor|gear|hydraulic|hair|essential|baby|machine|brake|lubricant)\b/i],
    excludeBn: [/(ইঞ্জিন|মোটর|চুলের|মেশিন)/],
  },
  {
    key: 'rice',
    labelEn: 'Rice',
    labelBn: 'চাল',
    matchEn: [/\b(miniket|najirshail|chinigura|basmati|atap|kalijira|paijam|swarna|brri|boiled)?\s*rice\b/i],
    matchBn: [/(মিনিকেট|নাজিরশাইল|চিনিগুঁড়া|বাসমতী|আতপ|সিদ্ধ)?\s*চাল(?:\s|$|\()/],
    excludeEn: [/\brice\s*bran\s+oil\b/i, /\brice\s+cooker\b/i],
    excludeBn: [/(রাইস\s*কুকার|রাইস\s*ব্র্যান)/],
  },
  {
    key: 'sugar-sweeteners',
    labelEn: 'Sugar & Sweeteners',
    labelBn: 'চিনি ও মিষ্টি',
    matchEn: [/\b(refined|white|brown|raw|cane|organic)?\s*sugar\b/i, /\bjaggery\b/i, /\bgur\b/i],
    matchBn: [/(পরিশোধিত|সাদা|লাল|আখের)?\s*চিনি(?:\s|$|\()/, /গুড়/],
  },
  {
    key: 'flour-grains',
    labelEn: 'Flour & Grains',
    labelBn: 'আটা ও ময়দা',
    matchEn: [/\b(wheat\s*)?flour\b/i, /\b(atta|maida|suji|semolina|besan)\b/i],
    matchBn: [/(আটা|ময়দা|সুজি|বেসন)/],
  },
  {
    key: 'lentils-pulses',
    labelEn: 'Lentils & Pulses',
    labelBn: 'ডাল ও শস্য',
    matchEn: [/\b(lentil|masoor|moong|chana|mug|khesari|mashkalai|dal|pulses)\b/i],
    matchBn: [/(মসুর|মুগ|ছোলা|খেসারি|মাসকলাই)?\s*ডাল(?:\s|$|\()/],
  },
  {
    key: 'spices',
    labelEn: 'Spices',
    labelBn: 'মসলা',
    matchEn: [/\b(turmeric|chili|chilli|cumin|coriander|cardamom|cinnamon|spice|masala)\b/i],
    matchBn: [/(হলুদ|মরিচ|জিরা|ধনিয়া|এলাচ|দারুচিনি|মসলা)/],
  },
  {
    key: 'dairy-beverages',
    labelEn: 'Dairy & Beverages',
    labelBn: 'দুধ ও পানীয়',
    matchEn: [/\b(milk|tea|coffee|juice|mineral\s+water|drinking\s+water|condensed\s+milk)\b/i],
    matchBn: [/(দুধ|গুঁড়া\s*দুধ|চা|কফি|জুস|মিনারেল\s*ওয়াটার)/],
  },
  {
    key: 'doors-frames',
    labelEn: 'Doors & Frames',
    labelBn: 'দরজা ও চৌকাঠ',
    matchEn: [/\b(door|chowkath|choukath|door\s*frame|shutter|flush\s*door)\b/i],
    matchBn: [/(দরজা|চৌকাঠ|পাল্লা|ফ্লাশ\s*ডোর)/],
  },
  {
    key: 'timber-boards',
    labelEn: 'Timber & Boards',
    labelBn: 'কাঠ ও বোর্ড',
    matchEn: [/\b(timber|wood|plank|plywood|partex|melamine|mdf|hdf|veneer|batten|beam)\b/i],
    matchBn: [/(কাঠ|টিম্বার|তক্তা|প্লাইউড|পারটেক্স|মেলামাইন|বোর্ড|ভিনিয়ার)/],
  },
  {
    key: 'cement-masonry',
    labelEn: 'Cement & Masonry',
    labelBn: 'সিমেন্ট ও নির্মাণ সামগ্রী',
    matchEn: [/\b(cement|brick|sand|stone|concrete|mortar)\b/i],
    matchBn: [/(সিমেন্ট|ইট|বালি|পাথর|কংক্রিট)/],
  },
  {
    key: 'steel-rods',
    labelEn: 'Steel & Rods',
    labelBn: 'রড ও স্টিল',
    matchEn: [/\b(rod|steel\s*bar|tmt\s*bar|ms\s*rod|gi\s*wire|ss\s*gate|steel|iron\s*sheet)\b/i],
    matchBn: [/(রড|এম\s*এস\s*রড|স্টিল|জি\s*আই\s*তার|লোহা)/],
  },
  {
    key: 'pipes-plumbing',
    labelEn: 'Pipes & Plumbing',
    labelBn: 'পাইপ ও ফিটিংস',
    matchEn: [/\b(pvc\s*pipe|upvc\s*pipe|cpvc\s*pipe|gi\s*pipe|pipe|valve|tap|faucet|tank)\b/i],
    matchBn: [/(পাইপ|ভালভ|ট্যাপ|কল|ট্যাংক)/],
  },
  {
    key: 'electrical-lighting',
    labelEn: 'Electrical & Lighting',
    labelBn: 'ইলেকট্রিক ও লাইটিং',
    matchEn: [/\b(led\s*bulb|bulb|tube\s*light|switch|socket|cable|wire|breaker|mcb|fan|motor|pump)\b/i],
    matchBn: [/(বাল্ব|লাইট|সুইচ|সকেট|কেবল|তার|ব্রেকার|ফ্যান|মোটর|পাম্প)/],
  },
  {
    key: 'paints-finishes',
    labelEn: 'Paints & Finishes',
    labelBn: 'রং ও বার্নিশ',
    matchEn: [/\b(paint|varnish|lacquer|polish|primer|putty|thinner|enamel|distemper)\b/i],
    matchBn: [/(রং|বার্নিশ|ল্যাকার|পালিশ|পুটিং|প্রাইমার|থিনার)/],
  },
  {
    key: 'tools-hardware',
    labelEn: 'Tools & Hardware',
    labelBn: 'যন্ত্রপাতি ও হার্ডওয়্যার',
    matchEn: [/\b(drill|grinder|cutter|hammer|saw|wrench|spanner|plier|pliers|screwdriver|screw|nail|bolt|nut|lock|padlock|hinge|handle|latch)\b/i],
    matchBn: [/(ড্রিল|গ্রাইন্ডার|কাটার|হাতুড়ি|করাত|রেঞ্চ|স্ক্রু|পেরেক|বোল্ট|নাট|তালা|কব্জা|হ্যান্ডেল|ছিটকিনি)/],
  },
  {
    key: 'cleaning-toiletries',
    labelEn: 'Soap & Detergents',
    labelBn: 'সাবান ও ডিটারজেন্ট',
    matchEn: [/\b(soap|detergent|washing\s*powder|handwash|shampoo|cleaner|dishwash)\b/i],
    matchBn: [/(সাবান|ডিটারজেন্ট|ওয়াশিং\s*পাউডার|হ্যান্ডওয়াশ|শ্যাম্পু)/],
  },
];

const PACKAGING_OR_STOPWORDS = new Set([
  'bag', 'bags', 'sack', 'sacks', 'bosta', 'bottle', 'bottles', 'box', 'boxes',
  'pack', 'packs', 'packet', 'packets', 'carton', 'cartons', 'tin', 'tins',
  'can', 'cans', 'drum', 'drums', 'piece', 'pieces', 'pcs', 'pc', 'jar', 'jars',
  'pouch', 'pouches', 'roll', 'rolls', 'bundle', 'bundles', 'set', 'sets',
  'kg', 'kgs', 'gm', 'g', 'gram', 'grams', 'ltr', 'liter', 'liters', 'litre', 'litres', 'l', 'ml',
  'oz', 'lb', 'ft', 'feet', 'inch', 'mm', 'cm', 'm', 'meter', 'meters',
  'new', 'fresh', 'pure', 'best', 'special', 'extra', 'premium', 'super', 'standard',
  'small', 'medium', 'large', 'big', 'mini', 'regular', 'classic',
]);

function toTitleCase(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function findStaticFamily(nameRaw: string): ProductGroupDescriptor | null {
  const normBn = normalizeBanglaNFC(nameRaw).trim();
  const enForm = localizeLedgerText(normBn, 'en', 'product').trim();
  const bnForm = localizeLedgerText(normBn, 'bn', 'product').trim();

  for (const fam of STATIC_PRODUCT_FAMILIES) {
    const isExcludedEn = fam.excludeEn?.some((re) => re.test(enForm) || re.test(nameRaw));
    const isExcludedBn = fam.excludeBn?.some((re) => re.test(bnForm) || re.test(normBn));
    if (isExcludedEn || isExcludedBn) continue;

    const matchedEn = fam.matchEn.some((re) => re.test(enForm) || re.test(nameRaw));
    const matchedBn = fam.matchBn.some((re) => re.test(bnForm) || re.test(normBn));
    if (matchedEn || matchedBn) {
      return {
        key: fam.key,
        labelEn: fam.labelEn,
        labelBn: fam.labelBn,
      };
    }
  }
  return null;
}

export function findGroupDescriptorByKey(key: string): ProductGroupDescriptor | null {
  const clean = key.trim().toLowerCase();
  if (!clean) return null;
  const staticHit = STATIC_PRODUCT_FAMILIES.find((f) => f.key === clean);
  if (staticHit) {
    return {
      key: staticHit.key,
      labelEn: staticHit.labelEn,
      labelBn: staticHit.labelBn,
    };
  }
  if (clean.startsWith('head:')) {
    const token = clean.slice(5).trim();
    if (!token) return null;
    const labelEn = toTitleCase(token);
    const labelBn = localizeLedgerText(labelEn, 'bn', 'product') || labelEn;
    return { key: clean, labelEn, labelBn };
  }
  return null;
}

/**
 * Extracts a normalized head-noun candidate from an unseen product name by
 * stripping parenthetical pack descriptions, numerals/measures, and trailing
 * packaging terms (e.g., "Sony Wireless Headphone (Black)" -> "headphone").
 */
function extractFallbackHeadword(nameRaw: string): string | null {
  const enForm = localizeLedgerText(normalizeBanglaNFC(nameRaw), 'en', 'product')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|g|gm|l|ltr|ml|oz|lb|ft|mm|cm|m|pcs|pc)?\b/gi, ' ')
    .replace(/[^A-Za-z0-9\s-]/g, ' ')
    .trim();

  if (!enForm) return null;
  const tokens = enForm
    .split(/\s+/)
    .map((t) => t.toLowerCase().trim())
    .filter((t) => t.length >= 3 && !PACKAGING_OR_STOPWORDS.has(t));

  if (tokens.length === 0) return null;
  // Normalize simple plural suffix for clustering (e.g., "shirts" -> "shirt")
  const rawHead = tokens[tokens.length - 1];
  const singularHead =
    rawHead.length > 4 && rawHead.endsWith('s') && !rawHead.endsWith('ss')
      ? rawHead.slice(0, -1)
      : rawHead;
  return singularHead;
}

/**
 * Resolves the canonical product group descriptor for a product.
 * Explicit `product.groupKey` (if added directly inside a group) is respected,
 * otherwise static domain families and fallback headwords are used.
 */
export function classifyProductGroup(
  product: Pick<Product, 'name' | 'groupKey'>
): ProductGroupDescriptor | null {
  if (product.groupKey) {
    const explicit = findGroupDescriptorByKey(product.groupKey);
    if (explicit) return explicit;
  }
  const fam = findStaticFamily(product.name);
  if (fam) return fam;

  const head = extractFallbackHeadword(product.name);
  if (head) {
    const labelEn = toTitleCase(head);
    return {
      key: `head:${head}`,
      labelEn,
      labelBn: localizeLedgerText(labelEn, 'bn', 'product') || labelEn,
    };
  }
  return null;
}

/**
 * Checks if a candidate product name naturally fits any existing cluster/group.
 */
export function resolveAutoAssignedGroupKey(
  productName: string,
  existingProducts: Product[],
  options?: BuildInventoryClustersOptions
): ProductGroupDescriptor | null {
  const candidate = classifyProductGroup({ name: productName });
  if (!candidate) return null;

  const customClusters = options?.customClusters || [];
  const dismissedSet = new Set(options?.dismissedAutoClusterKeys || []);

  // If a custom cluster explicitly owns this auto family key, assign directly into that custom cluster
  const matchingCustom = customClusters.find((c) => c.autoKey === candidate.key);
  if (matchingCustom) {
    return {
      key: matchingCustom.id,
      labelEn: matchingCustom.name,
      labelBn:
        matchingCustom.nameBn?.trim() ||
        localizeLedgerText(matchingCustom.name, 'bn', 'product') ||
        matchingCustom.name,
      isCustom: true,
      autoKey: matchingCustom.autoKey,
    };
  }

  if (dismissedSet.has(candidate.key)) {
    return null;
  }

  const matchingExisting = existingProducts.some((p) => {
    const pGroup = classifyProductGroup(p);
    return pGroup?.key === candidate.key;
  });

  if (matchingExisting) {
    return candidate;
  }
  return null;
}

export function getGroupDisplayLabel(
  descriptor: Pick<ProductGroupDescriptor, 'labelEn' | 'labelBn'>,
  lang: Language
): string {
  return lang === 'bn' ? descriptor.labelBn : descriptor.labelEn;
}

function aggregateUnitSummaries(items: ProductRowWithStock[]): GroupUnitSummary[] {
  const byUnitKey = new Map<string, GroupUnitSummary>();
  for (const row of items) {
    const unitDisplay = (row.product.unit || 'Piece').trim() || 'Piece';
    const unitKey = unitDisplay.toLowerCase();
    const existing = byUnitKey.get(unitKey);
    if (existing) {
      existing.totalQty = round2(existing.totalQty + row.stock.quantity);
      existing.totalValue = round2(existing.totalValue + row.stock.totalValue);
    } else {
      byUnitKey.set(unitKey, {
        unit: unitDisplay,
        totalQty: round2(row.stock.quantity),
        totalValue: round2(row.stock.totalValue),
      });
    }
  }
  return Array.from(byUnitKey.values());
}

/**
 * Clusters products into user-customized groups and intelligent auto-groups
 * (when >= 2 unassigned products share a family or a product was explicitly
 * assigned to a group), while keeping unmatched or ungrouped singletons as
 * standalone items.
 */
export function buildInventoryClusters(
  products: Product[],
  getStock: (productId: string) => StockSnapshotSlice | undefined,
  options?: BuildInventoryClustersOptions
): InventoryCluster[] {
  const customClusters = options?.customClusters || [];
  const dismissedSet = new Set(options?.dismissedAutoClusterKeys || []);
  const customById = new Map(customClusters.map((c) => [c.id, c]));
  const supersededAutoKeys = new Set<string>();
  for (const c of customClusters) {
    if (c.autoKey) supersededAutoKeys.add(c.autoKey);
  }

  const rowByProductId = new Map<string, ProductRowWithStock>();
  for (const product of products) {
    const rawStock = getStock(product.id);
    const stock: StockSnapshotSlice = rawStock
      ? {
          quantity: rawStock.quantity,
          avgCost: rawStock.avgCost,
          totalValue: rawStock.totalValue,
        }
      : { quantity: 0, avgCost: 0, totalValue: 0 };
    rowByProductId.set(product.id, { product, stock });
  }

  // Assign each product to at most one custom cluster (explicit productIds list first, then groupKey)
  const assignedCustomByProductId = new Map<string, string>();
  for (const c of customClusters) {
    for (const pid of c.productIds) {
      if (rowByProductId.has(pid) && !assignedCustomByProductId.has(pid)) {
        assignedCustomByProductId.set(pid, c.id);
      }
    }
  }
  for (const product of products) {
    if (
      !assignedCustomByProductId.has(product.id) &&
      product.groupKey &&
      customById.has(product.groupKey)
    ) {
      assignedCustomByProductId.set(product.id, product.groupKey);
    }
  }

  const customBuckets = new Map<string, ProductRowWithStock[]>();
  for (const c of customClusters) {
    customBuckets.set(c.id, []);
  }

  const autoBuckets = new Map<
    string,
    { descriptor: ProductGroupDescriptor; items: ProductRowWithStock[] }
  >();
  const orderedAutoKeys: string[] = [];
  const standaloneRows: ProductRowWithStock[] = [];

  for (const product of products) {
    const row = rowByProductId.get(product.id)!;
    const customId = assignedCustomByProductId.get(product.id);
    if (customId) {
      customBuckets.get(customId)?.push(row);
      continue;
    }

    const desc = classifyProductGroup(product);
    if (
      !desc ||
      dismissedSet.has(desc.key) ||
      supersededAutoKeys.has(desc.key)
    ) {
      standaloneRows.push(row);
      continue;
    }

    let bucket = autoBuckets.get(desc.key);
    if (!bucket) {
      bucket = { descriptor: desc, items: [] };
      autoBuckets.set(desc.key, bucket);
      orderedAutoKeys.push(desc.key);
    }
    bucket.items.push(row);
  }

  const clusters: InventoryCluster[] = [];

  // 1. Custom groups first so user-created/edited groups are easy to manage at top
  for (const c of customClusters) {
    const items = customBuckets.get(c.id) || [];
    const unitSummaries = aggregateUnitSummaries(items);
    const totalQtyAllUnits = round2(unitSummaries.reduce((acc, u) => acc + u.totalQty, 0));
    const totalValueAllUnits = round2(items.reduce((acc, r) => acc + r.stock.totalValue, 0));
    const labelEn = c.name.trim() || 'Group';
    const labelBn =
      c.nameBn?.trim() || localizeLedgerText(labelEn, 'bn', 'product') || labelEn;
    clusters.push({
      key: c.id,
      labelEn,
      labelBn,
      isGroup: true,
      source: 'custom',
      customClusterId: c.id,
      ...(c.autoKey ? { autoKey: c.autoKey } : {}),
      items,
      unitSummaries,
      totalQtyAllUnits,
      totalValueAllUnits,
    });
  }

  // 2. Auto-detected clusters
  for (const key of orderedAutoKeys) {
    const bucket = autoBuckets.get(key)!;
    const hasExplicitGroup = bucket.items.some((r) => Boolean(r.product.groupKey));
    if (bucket.items.length >= 2 || hasExplicitGroup) {
      const unitSummaries = aggregateUnitSummaries(bucket.items);
      const totalQtyAllUnits = round2(unitSummaries.reduce((acc, u) => acc + u.totalQty, 0));
      const totalValueAllUnits = round2(
        bucket.items.reduce((acc, r) => acc + r.stock.totalValue, 0)
      );
      clusters.push({
        key: bucket.descriptor.key,
        labelEn: bucket.descriptor.labelEn,
        labelBn: bucket.descriptor.labelBn,
        isGroup: true,
        source: 'auto',
        autoKey: bucket.descriptor.key,
        items: bucket.items,
        unitSummaries,
        totalQtyAllUnits,
        totalValueAllUnits,
      });
    } else {
      standaloneRows.push(bucket.items[0]);
    }
  }

  // 3. Standalone items
  for (const row of standaloneRows) {
    const unitSummaries = aggregateUnitSummaries([row]);
    const totalQtyAllUnits = round2(unitSummaries.reduce((acc, u) => acc + u.totalQty, 0));
    clusters.push({
      key: `standalone:${row.product.id}`,
      labelEn: row.product.name,
      labelBn:
        row.product.nameBn?.trim() ||
        localizeLedgerText(row.product.name, 'bn', 'product'),
      isGroup: false,
      source: 'standalone',
      items: [row],
      unitSummaries,
      totalQtyAllUnits,
      totalValueAllUnits: round2(row.stock.totalValue),
    });
  }

  return clusters;
}

export interface UpsertCustomClusterParams {
  clusterId?: string;
  autoKeyToPromote?: string;
  name: string;
  nameBn?: string;
  productIds: string[];
  customClusters: CustomProductCluster[];
  dismissedAutoClusterKeys: string[];
  products: Product[];
  nowIso?: string;
}

export interface ProductGroupingMutationResult {
  customProductClusters: CustomProductCluster[];
  dismissedAutoClusterKeys: string[];
  products: Product[];
}

/**
 * Creates a new custom product group, edits an existing custom group, or
 * promotes an auto-detected group into a customized group with the selected
 * products while keeping each product in at most one custom cluster.
 */
export function upsertCustomProductCluster({
  clusterId,
  autoKeyToPromote,
  name,
  nameBn,
  productIds,
  customClusters,
  dismissedAutoClusterKeys,
  products,
  nowIso = new Date().toISOString(),
}: UpsertCustomClusterParams): ProductGroupingMutationResult {
  const cleanName = name.trim();
  const cleanNameBn = nameBn?.trim() ? normalizeBanglaNFC(nameBn.trim()) : undefined;
  const validProductIdSet = new Set(products.map((p) => p.id));
  const selectedIds = Array.from(
    new Set(productIds.filter((id) => validProductIdSet.has(id)))
  );
  const selectedSet = new Set(selectedIds);

  let targetId = clusterId;
  let nextClusters = customClusters.map((c) => ({
    ...c,
    productIds: c.productIds.filter((pid) => !selectedSet.has(pid)),
  }));

  if (targetId && nextClusters.some((c) => c.id === targetId)) {
    nextClusters = nextClusters.map((c) => {
      if (c.id !== targetId) return c;
      return {
        ...c,
        name: cleanName || c.name,
        ...(cleanNameBn ? { nameBn: cleanNameBn } : { nameBn: undefined }),
        productIds: selectedIds,
        updatedAt: nowIso,
      };
    });
  } else {
    targetId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newCluster: CustomProductCluster = {
      id: targetId,
      name: cleanName || 'Custom Group',
      ...(cleanNameBn ? { nameBn: cleanNameBn } : {}),
      productIds: selectedIds,
      ...(autoKeyToPromote ? { autoKey: autoKeyToPromote } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    nextClusters = [newCluster, ...nextClusters];
  }

  const nextDismissed = autoKeyToPromote
    ? dismissedAutoClusterKeys.filter((k) => k !== autoKeyToPromote)
    : [...dismissedAutoClusterKeys];

  const nextProducts = products.map((p) => {
    if (selectedSet.has(p.id)) {
      return { ...p, groupKey: targetId };
    }
    if (p.groupKey === targetId || (autoKeyToPromote && p.groupKey === autoKeyToPromote)) {
      const rest = { ...p };
      delete rest.groupKey;
      return rest;
    }
    return p;
  });

  return {
    customProductClusters: nextClusters,
    dismissedAutoClusterKeys: nextDismissed,
    products: nextProducts,
  };
}

export interface DeleteOrDismissClusterParams {
  clusterId?: string;
  autoKey?: string;
  customClusters: CustomProductCluster[];
  dismissedAutoClusterKeys: string[];
  products: Product[];
}

/**
 * Deletes a custom product cluster or ungroups/dismisses an auto-detected group
 * while keeping all underlying inventory products completely intact.
 */
export function deleteOrDismissProductCluster({
  clusterId,
  autoKey,
  customClusters,
  dismissedAutoClusterKeys,
  products,
}: DeleteOrDismissClusterParams): ProductGroupingMutationResult {
  const existingCustom = clusterId
    ? customClusters.find((c) => c.id === clusterId)
    : undefined;
  const resolvedAutoKey = autoKey || existingCustom?.autoKey;

  const nextClusters = clusterId
    ? customClusters.filter((c) => c.id !== clusterId)
    : [...customClusters];

  const dismissedSet = new Set(dismissedAutoClusterKeys);
  if (resolvedAutoKey) {
    dismissedSet.add(resolvedAutoKey);
  }

  const nextProducts = products.map((p) => {
    if (
      (clusterId && p.groupKey === clusterId) ||
      (resolvedAutoKey && p.groupKey === resolvedAutoKey)
    ) {
      const rest = { ...p };
      delete rest.groupKey;
      return rest;
    }
    return p;
  });

  return {
    customProductClusters: nextClusters,
    dismissedAutoClusterKeys: Array.from(dismissedSet),
    products: nextProducts,
  };
}

