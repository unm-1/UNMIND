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
