import type {
  DessertSelectionMode,
  P2FlavorProfile,
  PairingMenuCategory,
  PairingMenuItem,
  PairingSelectionMode,
  RoastLevelCode,
  WorkItem,
} from '../types/cafe';
import {sanitizeCatalogText, sanitizeCatalogUrl, sanitizeFirestoreValue} from './workCatalog';

export interface RoastLevelMeta {
  code: RoastLevelCode;
  levelNumber: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  label: string;
  moodNote: string;
  beanColor: string;
  beanCreaseColor: string;
  beanBorderColor: string;
}

export const ROAST_LEVEL_OPTIONS: RoastLevelMeta[] = [
  {
    code: 'lv1',
    levelNumber: 1,
    name: 'Light',
    label: 'Lv.1 Light',
    moodNote: '맑고 산뜻한 여운, 가볍고 발랄한 톤',
    beanColor: '#D4A373',
    beanCreaseColor: '#9C6B3F',
    beanBorderColor: '#9C6B3F',
  },
  {
    code: 'lv2',
    levelNumber: 2,
    name: 'Medium Light',
    label: 'Lv.2 Medium Light',
    moodNote: '부드러운 온기와 경쾌한 감정선',
    beanColor: '#B57D4C',
    beanCreaseColor: '#7D4E29',
    beanBorderColor: '#7D4E29',
  },
  {
    code: 'lv3',
    levelNumber: 3,
    name: 'Medium',
    label: 'Lv.3 Medium',
    moodNote: '균형 잡힌 서사와 안정적인 몰입감',
    beanColor: '#8C542D',
    beanCreaseColor: '#563016',
    beanBorderColor: '#563016',
  },
  {
    code: 'lv4',
    levelNumber: 4,
    name: 'Medium Dark',
    label: 'Lv.4 Medium Dark',
    moodNote: '짙어지는 밀도와 여운이 남는 긴장감',
    beanColor: '#63381D',
    beanCreaseColor: '#361B0B',
    beanBorderColor: '#361B0B',
  },
  {
    code: 'lv5',
    levelNumber: 5,
    name: 'Dark',
    label: 'Lv.5 Dark',
    moodNote: '묵직하고 짙은 그림자, 강한 감정 진폭',
    beanColor: '#422211',
    beanCreaseColor: '#1E0E06',
    beanBorderColor: '#1E0E06',
  },
  {
    code: 'lv6',
    levelNumber: 6,
    name: 'Extra Dark',
    label: 'Lv.6 Extra Dark',
    moodNote: '압도적인 무게감과 농밀한 어둠의 서사',
    beanColor: '#25120A',
    beanCreaseColor: '#0E0603',
    beanBorderColor: '#0E0603',
  },
];

export const ROAST_LEVEL_MAP: Record<RoastLevelCode, RoastLevelMeta> = ROAST_LEVEL_OPTIONS.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<RoastLevelCode, RoastLevelMeta>
);

export const ROAST_DISCLAIMER_TEXT =
  '로스팅 단계는 작품의 전체적인 분위기와 무게감을 표현하며, 작품의 완성도나 품질을 평가하는 지표가 아닙니다.';

export const FLAVOR_AXIS_META: Array<{
  key: keyof P2FlavorProfile;
  enLabel: string;
  koLabel: string;
  description: string;
}> = [
  {
    key: 'sweetness',
    enLabel: 'Sweetness',
    koLabel: '로맨스 · 달달함',
    description: '로맨스·설렘·다정한 온기의 밀도',
  },
  {
    key: 'tension',
    enLabel: 'Tension',
    koLabel: '긴장감 · 서스펜스',
    description: '갈등·서스펜스·심리전의 긴장감',
  },
  {
    key: 'body',
    enLabel: 'Body',
    koLabel: '느와르 · 무게감',
    description: '느와르·어두움·피폐·서사의 무게감',
  },
  {
    key: 'depth',
    enLabel: 'Depth',
    koLabel: '세계관 · 서사 깊이',
    description: '세계관·인물·서사 설정의 깊이',
  },
];

export const PAIRING_CATEGORY_LABELS: Record<PairingMenuCategory, string> = {
  coffee: '커피',
  tea: '차 (TEA)',
  non_coffee: '논커피 음료',
  dessert: '디저트',
};

export function isValidRoastLevelCode(raw: unknown): raw is RoastLevelCode {
  return (
    raw === 'lv1' ||
    raw === 'lv2' ||
    raw === 'lv3' ||
    raw === 'lv4' ||
    raw === 'lv5' ||
    raw === 'lv6'
  );
}

export function normalizeRoastLevelCode(raw: unknown): RoastLevelCode | '' | undefined {
  if (raw === '') return '';
  if (isValidRoastLevelCode(raw)) return raw;
  return undefined;
}

/**
 * Maps legacy free-text `roastLevel` values ONLY when `roastLevelCode` has never been
 * explicitly set/cleared in `workMetaMap`. Never overrides explicit unset (`''`).
 */
export function inferLegacyRoastLevelCode(rawRoastLevel?: string): RoastLevelCode | undefined {
  const text = (rawRoastLevel ?? '').trim().toLowerCase();
  if (!text) return undefined;
  if (text.includes('lv.6') || text.includes('extra dark')) return 'lv6';
  if (text.includes('lv.5') || (text.includes('dark') && !text.includes('medium')) || text.includes('다크 에스프레소') || text.includes('풀시티')) {
    return 'lv5';
  }
  if (text.includes('lv.4') || text.includes('medium dark') || text.includes('미디엄 다크')) {
    return 'lv4';
  }
  if (text.includes('lv.2') || text.includes('medium light') || text.includes('미디엄 라이트')) {
    return 'lv2';
  }
  if (text.includes('lv.3') || text.includes('medium') || text.includes('미디엄')) {
    return 'lv3';
  }
  if (text.includes('lv.1') || text.includes('light') || text.includes('라이트') || text.includes('말차')) {
    return 'lv1';
  }
  return undefined;
}

export function normalizeFlavorScore(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1 || num > 5) return null;
  return Math.round(num);
}

export function normalizeFlavorProfile(raw?: Partial<P2FlavorProfile> | null): P2FlavorProfile {
  return {
    sweetness: normalizeFlavorScore(raw?.sweetness),
    tension: normalizeFlavorScore(raw?.tension),
    body: normalizeFlavorScore(raw?.body),
    depth: normalizeFlavorScore(raw?.depth),
  };
}

export function createEmptyFlavorProfile(): P2FlavorProfile {
  return {
    sweetness: null,
    tension: null,
    body: null,
    depth: null,
  };
}

export function makeDeterministicMenuId(name: string, category: PairingMenuCategory): string {
  const normalized = `${category}:${name.trim().toLowerCase()}`;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(36);
  return `pmenu-${category.replace('_', '')}-${hex}`;
}

export function normalizePairingCategory(raw: unknown): PairingMenuCategory {
  if (raw === 'coffee' || raw === 'tea' || raw === 'non_coffee' || raw === 'dessert') {
    return raw;
  }
  return 'coffee';
}

export function sanitizePairingMenuCatalog(items?: PairingMenuItem[]): PairingMenuItem[] {
  if (!Array.isArray(items)) return [];
  const seenIds = new Set<string>();
  const cleaned: PairingMenuItem[] = [];

  items.slice(0, 120).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const name = sanitizeCatalogText(item.name, 80);
    if (!name) return;
    const category = normalizePairingCategory(item.category);
    const rawId = String(item.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
    const id =
      rawId && !seenIds.has(rawId)
        ? rawId
        : makeDeterministicMenuId(`${name}-${idx}`, category);
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const englishName = sanitizeCatalogText(item.englishName ?? '', 80);
    const description = sanitizeCatalogText(item.description ?? '', 300);
    const imageUrl = sanitizeCatalogUrl(item.imageUrl);

    const entry: PairingMenuItem = {
      id,
      name,
      category,
      ...(englishName ? {englishName} : {}),
      ...(description ? {description} : {}),
      ...(imageUrl ? {imageUrl} : {}),
      sortOrder: Number.isFinite(item.sortOrder) ? Number(item.sortOrder) : idx + 1,
      isPublic: item.isPublic !== false,
    };
    cleaned.push(sanitizeFirestoreValue(entry));
  });

  return cleaned.sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko')
  );
}

export function normalizePairingDrinkMode(raw: unknown): PairingSelectionMode | undefined {
  if (raw === 'unset' || raw === 'catalog' || raw === 'custom') return raw;
  return undefined;
}

export function normalizePairingDessertMode(raw: unknown): DessertSelectionMode | undefined {
  if (raw === 'unset' || raw === 'catalog' || raw === 'custom' || raw === 'none') {
    return raw;
  }
  return undefined;
}

export function resolveWorkRoast(work: WorkItem): RoastLevelMeta | null {
  if (work.roastLevelCode && isValidRoastLevelCode(work.roastLevelCode)) {
    return ROAST_LEVEL_MAP[work.roastLevelCode];
  }
  return null;
}

export function resolveWorkFlavorMetrics(work: WorkItem): Array<{
  key: keyof P2FlavorProfile;
  enLabel: string;
  koLabel: string;
  description: string;
  value: number;
}> {
  const profile = work.flavorProfile;
  if (!profile) return [];
  return FLAVOR_AXIS_META.map((axis) => {
    const val = normalizeFlavorScore(profile[axis.key]);
    if (val === null) return null;
    return {
      ...axis,
      value: val,
    };
  }).filter(
    (
      entry
    ): entry is {
      key: keyof P2FlavorProfile;
      enLabel: string;
      koLabel: string;
      description: string;
      value: number;
    } => entry !== null
  );
}

export interface ResolvedPairingChoice {
  source: 'catalog' | 'custom' | 'legacy';
  menuId?: string;
  name: string;
  englishName?: string;
  categoryLabel?: string;
  description?: string;
  imageUrl?: string;
  isPrivateCatalog?: boolean;
}

export interface ResolvedWorkPairing {
  published: boolean;
  drink: ResolvedPairingChoice | null;
  dessert: ResolvedPairingChoice | null;
  dessertNoneSelected: boolean;
  pairingImageUrl: string;
  baristaComment: string;
  hasAnyContent: boolean;
}

export function resolveWorkPairing(
  work: WorkItem,
  pairingMenuCatalog: PairingMenuItem[] = [],
  includePrivateMenu = false
): ResolvedWorkPairing {
  const published = work.pairingPublished !== false;
  const catalogById = new Map<string, PairingMenuItem>();
  pairingMenuCatalog.forEach((item) => {
    catalogById.set(item.id, item);
  });

  // 1. Drink resolution
  let drink: ResolvedPairingChoice | null = null;
  const drinkMode = work.pairingDrinkMode;
  if (drinkMode === 'catalog') {
    const catalogItem = work.pairingDrinkId ? catalogById.get(work.pairingDrinkId) : undefined;
    if (catalogItem) {
      if (includePrivateMenu || catalogItem.isPublic !== false) {
        drink = {
          source: 'catalog',
          menuId: catalogItem.id,
          name: catalogItem.name,
          englishName: catalogItem.englishName,
          categoryLabel: PAIRING_CATEGORY_LABELS[catalogItem.category],
          description: catalogItem.description,
          imageUrl: catalogItem.imageUrl,
          isPrivateCatalog: catalogItem.isPublic === false,
        };
      }
    } else if (work.pairingDrinkName?.trim()) {
      drink = {
        source: 'legacy',
        name: work.pairingDrinkName.trim(),
      };
    }
  } else if (drinkMode === 'custom') {
    const customName = (work.pairingDrinkCustom ?? '').trim();
    if (customName) {
      drink = {
        source: 'custom',
        name: customName,
      };
    }
  } else if (drinkMode === undefined && work.pairingDrink?.trim()) {
    drink = {
      source: 'legacy',
      name: work.pairingDrink.trim(),
    };
  }

  // 2. Dessert resolution
  let dessert: ResolvedPairingChoice | null = null;
  const dessertMode = work.pairingDessertMode;
  const dessertNoneSelected = dessertMode === 'none';
  if (dessertMode === 'catalog') {
    const catalogItem = work.pairingDessertId ? catalogById.get(work.pairingDessertId) : undefined;
    if (catalogItem) {
      if (includePrivateMenu || catalogItem.isPublic !== false) {
        dessert = {
          source: 'catalog',
          menuId: catalogItem.id,
          name: catalogItem.name,
          englishName: catalogItem.englishName,
          categoryLabel: PAIRING_CATEGORY_LABELS[catalogItem.category],
          description: catalogItem.description,
          imageUrl: catalogItem.imageUrl,
          isPrivateCatalog: catalogItem.isPublic === false,
        };
      }
    } else if (work.pairingDessertName?.trim()) {
      dessert = {
        source: 'legacy',
        name: work.pairingDessertName.trim(),
      };
    }
  } else if (dessertMode === 'custom') {
    const customDessert = (work.pairingDessertCustom ?? '').trim();
    if (customDessert) {
      dessert = {
        source: 'custom',
        name: customDessert,
      };
    }
  }

  // 3. Pairing image & Barista comment
  const directPairingImage = sanitizeCatalogUrl(work.pairingImageUrl);
  const pairingImageUrl =
    directPairingImage || drink?.imageUrl || dessert?.imageUrl || '';
  const baristaComment = sanitizeCatalogText(work.baristaComment ?? '', 600);

  const hasAnyContent = Boolean(drink || dessert || directPairingImage || baristaComment);

  return {
    published,
    drink,
    dessert,
    dessertNoneSelected,
    pairingImageUrl,
    baristaComment,
    hasAnyContent,
  };
}

export const PAIRING_MENU_MAX_ITEMS = 120;

export function parsePairingCategoryInput(raw: unknown): PairingMenuCategory | null {
  const val = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!val) return null;
  if (val === 'coffee' || val === '커피') return 'coffee';
  if (
    val === 'tea' ||
    val === '차' ||
    val === '차 (tea)' ||
    val === '차(tea)' ||
    val === '홍차' ||
    val === '녹차'
  ) {
    return 'tea';
  }
  if (
    val === 'non_coffee' ||
    val === 'non-coffee' ||
    val === 'non coffee' ||
    val === 'noncoffee' ||
    val === '논커피' ||
    val === '논커피 음료' ||
    val === '음료'
  ) {
    return 'non_coffee';
  }
  if (val === 'dessert' || val === '디저트') return 'dessert';
  return null;
}

export function parsePairingPublicFlag(raw: unknown): boolean | null {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'boolean') return raw;
  const val = String(raw).trim().toLowerCase();
  if (!val) return true;
  if (
    val === 'true' ||
    val === 'y' ||
    val === 'yes' ||
    val === '1' ||
    val === 'on' ||
    val === '공개' ||
    val === 'public' ||
    val === 'o'
  ) {
    return true;
  }
  if (
    val === 'false' ||
    val === 'n' ||
    val === 'no' ||
    val === '0' ||
    val === 'off' ||
    val === '비공개' ||
    val === '숨김' ||
    val === 'private' ||
    val === 'x'
  ) {
    return false;
  }
  return null;
}

export function makePairingLookupKey(name: string, category: PairingMenuCategory): string {
  return `${category}::${name.trim().toLowerCase()}`;
}

export type PairingBulkRowStatus = 'new' | 'duplicate_existing' | 'duplicate_batch' | 'error';

export interface ParsedPairingBulkRow {
  rowKey: string;
  rowNumber: number;
  name: string;
  englishName: string;
  category: PairingMenuCategory | null;
  rawCategory: string;
  description: string;
  imageUrl: string;
  isPublic: boolean;
  status: PairingBulkRowStatus;
  matchedExistingId?: string;
  errors: string[];
}

export interface PairingBulkParseResult {
  format: 'json' | 'tsv' | null;
  rows: ParsedPairingBulkRow[];
  parseError?: string;
}

function isBulkHeaderRow(cols: string[]): boolean {
  const c0 = (cols[0] ?? '').trim().toLowerCase();
  const c2 = (cols[2] ?? '').trim().toLowerCase();
  return (
    (c0 === '메뉴명' || c0 === 'name' || c0 === '메뉴이름') &&
    (c2 === '분류' || c2 === 'category' || c2 === '카테고리')
  );
}

function evaluateParsedBulkRow(params: {
  rowNumber: number;
  rawName: unknown;
  rawEnglishName: unknown;
  rawCategory: unknown;
  rawDescription: unknown;
  rawImageUrl: unknown;
  rawIsPublic: unknown;
  existingByKey: Map<string, PairingMenuItem>;
  seenInBatch: Set<string>;
}): ParsedPairingBulkRow {
  const errors: string[] = [];
  const rawNameStr = String(params.rawName ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim();
  const rawEngStr = String(params.rawEnglishName ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim();
  const rawDescStr = String(params.rawDescription ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim();
  const rawCatStr = String(params.rawCategory ?? '').trim();
  const rawImgStr = String(params.rawImageUrl ?? '').trim();

  if (!rawNameStr) {
    errors.push('메뉴명이 비어 있습니다.');
  } else if (rawNameStr.length > 80) {
    errors.push(`메뉴명이 80자를 초과했습니다 (${rawNameStr.length}자).`);
  }
  if (rawEngStr.length > 80) {
    errors.push(`영문명이 80자를 초과했습니다 (${rawEngStr.length}자).`);
  }
  if (rawDescStr.length > 300) {
    errors.push(`설명이 300자를 초과했습니다 (${rawDescStr.length}자).`);
  }

  const parsedCategory = parsePairingCategoryInput(rawCatStr);
  if (!parsedCategory) {
    errors.push(
      `분류("${rawCatStr || '빈 값'}")가 올바르지 않습니다 (커피/차/논커피/디저트 또는 coffee/tea/non_coffee/dessert).`
    );
  }

  let safeImageUrl = '';
  if (rawImgStr) {
    if (/^(data|blob):/i.test(rawImgStr) || /;base64,/i.test(rawImgStr)) {
      errors.push('Base64(data:) 이미지는 저장할 수 없습니다.');
    } else {
      safeImageUrl = sanitizeCatalogUrl(rawImgStr);
      if (!safeImageUrl) {
        errors.push('이미지 URL은 https://, http:// 또는 / 경로만 허용됩니다.');
      }
    }
  }

  const parsedPublic = parsePairingPublicFlag(params.rawIsPublic);
  if (parsedPublic === null) {
    errors.push(`공개 여부("${String(params.rawIsPublic)}")를 해석할 수 없습니다 (true/false/공개/비공개).`);
  }

  let status: PairingBulkRowStatus = errors.length > 0 ? 'error' : 'new';
  let matchedExistingId: string | undefined;

  if (errors.length === 0 && parsedCategory) {
    const key = makePairingLookupKey(rawNameStr, parsedCategory);
    const existingMatch = params.existingByKey.get(key);
    if (params.seenInBatch.has(key)) {
      status = 'duplicate_batch';
    } else {
      params.seenInBatch.add(key);
      if (existingMatch) {
        status = 'duplicate_existing';
        matchedExistingId = existingMatch.id;
      }
    }
  }

  return {
    rowKey: `bulk-row-${params.rowNumber}`,
    rowNumber: params.rowNumber,
    name: sanitizeCatalogText(rawNameStr, 80),
    englishName: sanitizeCatalogText(rawEngStr, 80),
    category: parsedCategory,
    rawCategory: rawCatStr,
    description: sanitizeCatalogText(rawDescStr, 300),
    imageUrl: safeImageUrl,
    isPublic: parsedPublic ?? true,
    status,
    ...(matchedExistingId ? {matchedExistingId} : {}),
    errors,
  };
}

export function parsePairingMenuBulkInput(
  rawText: string,
  existingCatalog: PairingMenuItem[]
): PairingBulkParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {format: null, rows: []};
  }

  const existingByKey = new Map<string, PairingMenuItem>();
  existingCatalog.forEach((item) => {
    existingByKey.set(makePairingLookupKey(item.name, item.category), item);
  });
  const seenInBatch = new Set<string>();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      let list: unknown[] | null = null;
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.items)) list = obj.items;
        else if (Array.isArray(obj.pairingMenuCatalog)) list = obj.pairingMenuCatalog;
      }
      if (!list) {
        return {
          format: 'json',
          rows: [],
          parseError: 'JSON은 메뉴 객체 배열([...]) 또는 { items: [...] } 형식이어야 합니다.',
        };
      }
      const rows = list.map((rawItem, idx) => {
        if (!rawItem || typeof rawItem !== 'object') {
          return {
            rowKey: `bulk-row-${idx + 1}`,
            rowNumber: idx + 1,
            name: '',
            englishName: '',
            category: null,
            rawCategory: '',
            description: '',
            imageUrl: '',
            isPublic: true,
            status: 'error' as const,
            errors: ['객체 형식이 아닙니다.'],
          };
        }
        const rec = rawItem as Record<string, unknown>;
        return evaluateParsedBulkRow({
          rowNumber: idx + 1,
          rawName: rec.name ?? rec['메뉴명'],
          rawEnglishName: rec.englishName ?? rec['영문명'],
          rawCategory: rec.category ?? rec['분류'],
          rawDescription: rec.description ?? rec['설명'],
          rawImageUrl: rec.imageUrl ?? rec['이미지 URL'] ?? rec['이미지URL'],
          rawIsPublic: rec.isPublic ?? rec['공개 여부'] ?? rec['공개여부'],
          existingByKey,
          seenInBatch,
        });
      });
      return {format: 'json', rows};
    } catch (err) {
      return {
        format: 'json',
        rows: [],
        parseError: `JSON 파싱 오류: ${err instanceof Error ? err.message : '형식을 확인해 주세요.'}`,
      };
    }
  }

  // Parse as TSV
  const lines = trimmed.replace(/\r\n?/g, '\n').split('\n');
  const rows: ParsedPairingBulkRow[] = [];
  lines.forEach((rawLine, idx) => {
    if (!rawLine.trim()) return;
    const cols = rawLine.split('\t');
    if (rows.length === 0 && isBulkHeaderRow(cols)) {
      return;
    }
    rows.push(
      evaluateParsedBulkRow({
        rowNumber: idx + 1,
        rawName: cols[0] ?? '',
        rawEnglishName: cols[1] ?? '',
        rawCategory: cols[2] ?? '',
        rawDescription: cols[3] ?? '',
        rawImageUrl: cols[4] ?? '',
        rawIsPublic: cols[5] ?? '',
        existingByKey,
        seenInBatch,
      })
    );
  });

  return {format: 'tsv', rows};
}

export function applyPairingBulkRows(params: {
  existingCatalog: PairingMenuItem[];
  rows: ParsedPairingBulkRow[];
  selectedRowKeys: Set<string>;
  duplicateStrategy: 'skip' | 'update';
  generateId?: () => string;
}): {
  nextCatalog: PairingMenuItem[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  error?: string;
} {
  const baseCatalog = sanitizePairingMenuCatalog(params.existingCatalog);
  const nextCatalog = baseCatalog.map((item) => ({...item}));
  const byId = new Map<string, number>();
  const usedIds = new Set<string>();
  nextCatalog.forEach((item, idx) => {
    byId.set(item.id, idx);
    usedIds.add(item.id);
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let nextSortOrder = nextCatalog.reduce((max, it) => Math.max(max, it.sortOrder), 0);

  for (const row of params.rows) {
    if (!params.selectedRowKeys.has(row.rowKey)) {
      skippedCount += 1;
      continue;
    }
    if (row.status === 'error' || !row.category || !row.name) {
      skippedCount += 1;
      continue;
    }
    if (row.status === 'duplicate_batch') {
      skippedCount += 1;
      continue;
    }
    if (row.status === 'duplicate_existing') {
      if (params.duplicateStrategy === 'skip' || !row.matchedExistingId) {
        skippedCount += 1;
        continue;
      }
      const existingIdx = byId.get(row.matchedExistingId);
      if (existingIdx === undefined) {
        skippedCount += 1;
        continue;
      }
      const prev = nextCatalog[existingIdx];
      nextCatalog[existingIdx] = sanitizeFirestoreValue({
        id: prev.id,
        name: prev.name,
        category: prev.category,
        ...(row.englishName ? {englishName: row.englishName} : {}),
        ...(row.description ? {description: row.description} : {}),
        ...(row.imageUrl ? {imageUrl: row.imageUrl} : {}),
        isPublic: row.isPublic,
        sortOrder: prev.sortOrder,
      });
      updatedCount += 1;
      continue;
    }

    // New item
    let newId = params.generateId ? params.generateId() : makeDeterministicMenuId(row.name, row.category);
    let suffix = 1;
    while (usedIds.has(newId)) {
      suffix += 1;
      newId = params.generateId
        ? params.generateId()
        : makeDeterministicMenuId(`${row.name}-${suffix}`, row.category);
    }
    usedIds.add(newId);
    nextSortOrder += 1;
    nextCatalog.push(
      sanitizeFirestoreValue({
        id: newId,
        name: row.name,
        category: row.category,
        ...(row.englishName ? {englishName: row.englishName} : {}),
        ...(row.description ? {description: row.description} : {}),
        ...(row.imageUrl ? {imageUrl: row.imageUrl} : {}),
        isPublic: row.isPublic,
        sortOrder: nextSortOrder,
      })
    );
    addedCount += 1;
  }

  if (nextCatalog.length > PAIRING_MENU_MAX_ITEMS) {
    return {
      nextCatalog: baseCatalog,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      error: `공통 페어링 메뉴는 최대 ${PAIRING_MENU_MAX_ITEMS}종까지 등록할 수 있습니다 (적용 후 ${nextCatalog.length}종). 임의로 누락하지 않으므로 선택 항목을 줄여 주세요.`,
    };
  }

  return {
    nextCatalog: sanitizePairingMenuCatalog(nextCatalog),
    addedCount,
    updatedCount,
    skippedCount,
  };
}

export function exportPairingMenuJsonPayload(catalog: PairingMenuItem[]): {
  exportedAt: string;
  version: number;
  count: number;
  items: PairingMenuItem[];
} {
  const clean = sanitizePairingMenuCatalog(catalog);
  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    count: clean.length,
    items: clean,
  };
}

