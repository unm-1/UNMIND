import type {
  AdminDefaultTimePreset,
  CafeDecorPlacement,
  CafeGuestCharacter,
  DecorSceneType,
  DecorSeasonSlot,
  PairingMenuItem,
  PixelCollectionCategory,
  PixelCollectionItem,
  SeasonType,
  TimeOfDay,
  WorkItem,
} from '../types/cafe';
import {
  doesGuestMatchTimeSlot,
  isDataOrBase64ImageUrl,
  normalizeGuestTimeSlot,
  sanitizeGuestImageUrl,
} from './cafeGuests';
import {sanitizeCatalogText, sanitizeFirestoreValue} from './workCatalog';

export const PIXEL_COLLECTION_CATEGORIES: Array<{
  value: PixelCollectionCategory;
  label: string;
}> = [
  {value: 'character', label: '캐릭터'},
  {value: 'pigeon', label: '전서조'},
  {value: 'animal', label: '동물'},
  {value: 'furniture', label: '가구'},
  {value: 'prop', label: '소품'},
  {value: 'cafe_menu', label: '카페 메뉴'},
  {value: 'food_drink', label: '음식 및 음료'},
  {value: 'plant', label: '식물'},
  {value: 'seasonal_decor', label: '계절 장식'},
  {value: 'easter_egg', label: '이스터에그'},
  {value: 'other', label: '기타'},
];

export const PIXEL_CATEGORY_LABEL_MAP: Record<PixelCollectionCategory, string> =
  PIXEL_COLLECTION_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.value] = item.label;
      return acc;
    },
    {} as Record<PixelCollectionCategory, string>
  );

export const DECOR_SEASON_OPTIONS: Array<{
  value: DecorSeasonSlot;
  label: string;
  shortLabel: string;
}> = [
  {value: 'all', label: '사계절 공통 (항상 표시)', shortLabel: '사계절'},
  {value: 'spring', label: '봄 전용 (Spring)', shortLabel: '봄'},
  {value: 'summer', label: '여름 전용 (Summer)', shortLabel: '여름'},
  {value: 'autumn', label: '가을 전용 (Autumn)', shortLabel: '가을'},
  {value: 'winter', label: '겨울 전용 (Winter)', shortLabel: '겨울'},
];

export const DECOR_SCENE_OPTIONS: Array<{
  value: DecorSceneType;
  label: string;
  shortLabel: string;
}> = [
  {value: 'interior', label: '카페 실내 (INTERIOR)', shortLabel: '실내'},
  {value: 'exterior', label: '카페 실외 (EXTERIOR)', shortLabel: '실외'},
];

export const DECOR_COORD_BOUNDS = {
  minX: 2,
  maxX: 98,
  minY: 5,
  maxY: 98,
} as const;

export const DECOR_SCALE_BOUNDS = {
  min: 0.3,
  max: 3.0,
} as const;

export const DECOR_EVENT_PRESETS: Array<{value: string; label: string}> = [
  {value: '', label: '상시 / 이벤트 조건 없음'},
  {value: 'opening', label: '오픈 기념 / 특별 행사'},
  {value: 'valentine', label: '발렌타인 / 화이트데이'},
  {value: 'halloween', label: '할로윈 스페셜'},
  {value: 'christmas', label: '크리스마스 / 연말'},
  {value: 'anniversary', label: '작품 기념일 / 콜라보'},
];

export function sanitizeDecorEventTag(raw: unknown): string {
  return sanitizeCatalogText(raw ?? '', 40)
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
}

export function sanitizeDecorEventDate(raw: unknown): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : '';
}

export function normalizePixelCategory(raw: unknown): PixelCollectionCategory {
  if (
    raw === 'character' ||
    raw === 'pigeon' ||
    raw === 'animal' ||
    raw === 'furniture' ||
    raw === 'prop' ||
    raw === 'cafe_menu' ||
    raw === 'food_drink' ||
    raw === 'plant' ||
    raw === 'seasonal_decor' ||
    raw === 'easter_egg' ||
    raw === 'other'
  ) {
    return raw;
  }
  return 'other';
}

export function normalizeDecorScene(raw: unknown): DecorSceneType {
  return raw === 'exterior' ? 'exterior' : 'interior';
}

export function normalizeDecorSeason(raw: unknown): DecorSeasonSlot {
  if (
    raw === 'spring' ||
    raw === 'summer' ||
    raw === 'autumn' ||
    raw === 'winter' ||
    raw === 'all'
  ) {
    return raw;
  }
  return 'all';
}

export function clampDecorCoordinates(
  x: number,
  y: number
): {x: number; y: number} {
  const safeX = Number.isFinite(x) ? x : 50;
  const safeY = Number.isFinite(y) ? y : 72;
  return {
    x:
      Math.round(
        Math.max(DECOR_COORD_BOUNDS.minX, Math.min(DECOR_COORD_BOUNDS.maxX, safeX)) * 10
      ) / 10,
    y:
      Math.round(
        Math.max(DECOR_COORD_BOUNDS.minY, Math.min(DECOR_COORD_BOUNDS.maxY, safeY)) * 10
      ) / 10,
  };
}

export function clampDecorScale(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1;
  return (
    Math.round(
      Math.max(DECOR_SCALE_BOUNDS.min, Math.min(DECOR_SCALE_BOUNDS.max, num)) * 100
    ) / 100
  );
}

/**
 * Validates and normalizes pixel image URL (PNG/GIF/WebP or external CDN URL).
 * Blocks Base64 (`data:`) and `blob:` payloads strictly.
 */
export function sanitizePixelImageUrl(raw?: string): string {
  return sanitizeGuestImageUrl(raw);
}

export function isSupportedPixelImageFormatHint(
  rawUrl?: string
): 'PNG' | 'GIF' | 'WEBP' | 'URL' {
  const url = (rawUrl ?? '').trim().toLowerCase().split(/[?#]/)[0] || '';
  if (url.endsWith('.gif')) return 'GIF';
  if (url.endsWith('.webp')) return 'WEBP';
  if (url.endsWith('.png')) return 'PNG';
  return 'URL';
}

export function isExplicitlyDisallowedImageExtension(rawUrl?: string): boolean {
  const path = (rawUrl ?? '').trim().toLowerCase().split(/[?#]/)[0] || '';
  if (!path) return false;
  return /\.(svg|html?|js|json|txt|pdf|zip|mp3|wav|mp4|webm)$/i.test(path);
}

export function normalizeUrlForDuplicateCheck(raw?: string): string {
  const clean = sanitizePixelImageUrl(raw);
  if (!clean) return '';
  return clean.trim().replace(/\/+$/, '');
}

export function findDuplicateCollectionUrls(
  items: PixelCollectionItem[],
  candidateUrl: string,
  excludeId?: string
): PixelCollectionItem[] {
  const target = normalizeUrlForDuplicateCheck(candidateUrl);
  if (!target) return [];
  return items.filter((item) => {
    if (excludeId && item.id === excludeId) return false;
    return normalizeUrlForDuplicateCheck(item.imageUrl) === target;
  });
}

export function makePixelCollectionId(seed?: string): string {
  const cleanSeed = (seed ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleanSeed) return cleanSeed;
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return `pxl-${Date.now().toString(36)}-${rand}`;
}

export function makeDecorPlacementId(seed?: string): string {
  const cleanSeed = (seed ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleanSeed) return cleanSeed;
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return `dec-${Date.now().toString(36)}-${rand}`;
}

export function sanitizePixelCollectionItem(
  rawItem: Partial<PixelCollectionItem>,
  fallbackIndex = 1
): PixelCollectionItem {
  const name = sanitizeCatalogText(rawItem.name, 100);
  const imageUrl = sanitizePixelImageUrl(rawItem.imageUrl);
  const rawId = String(rawItem.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  const id = rawId || makePixelCollectionId();
  const workId = sanitizeCatalogText(rawItem.workId ?? '', 128).replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  const characterName = sanitizeCatalogText(rawItem.characterName ?? '', 80);

  return sanitizeFirestoreValue({
    id,
    name: name || '이름 없는 도트',
    imageUrl,
    category: normalizePixelCategory(rawItem.category),
    ...(workId ? {workId} : {}),
    ...(characterName ? {characterName} : {}),
    description: sanitizeCatalogText(rawItem.description ?? '', 600),
    adminMemo: sanitizeCatalogText(rawItem.adminMemo ?? '', 600),
    isActive: rawItem.isActive !== false,
    sortOrder: Number.isFinite(Number(rawItem.sortOrder))
      ? Math.round(Number(rawItem.sortOrder))
      : fallbackIndex,
    ...(typeof rawItem.createdAtMs === 'number' ? {createdAtMs: rawItem.createdAtMs} : {}),
    ...(typeof rawItem.updatedAtMs === 'number' ? {updatedAtMs: rawItem.updatedAtMs} : {}),
  });
}

export function sanitizeCafeDecorPlacement(
  rawDecor: Partial<CafeDecorPlacement>,
  fallbackIndex = 1
): CafeDecorPlacement {
  const rawId = String(rawDecor.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  const id = rawId || makeDecorPlacementId();
  const collectionItemId = sanitizeCatalogText(
    rawDecor.collectionItemId ?? '',
    128
  ).replace(/[^a-zA-Z0-9_-]/g, '');
  const pairingMenuId = sanitizeCatalogText(
    rawDecor.pairingMenuId ?? '',
    128
  ).replace(/[^a-zA-Z0-9_-]/g, '');
  const workId = sanitizeCatalogText(
    rawDecor.workId ?? '',
    128
  ).replace(/[^a-zA-Z0-9_-]/g, '');
  const coords = clampDecorCoordinates(Number(rawDecor.x), Number(rawDecor.y));
  const layerOrder = Number.isFinite(Number(rawDecor.layerOrder))
    ? Math.max(1, Math.min(99, Math.round(Number(rawDecor.layerOrder))))
    : 10;
  const sortOrder = Number.isFinite(Number(rawDecor.sortOrder))
    ? Math.round(Number(rawDecor.sortOrder))
    : fallbackIndex;

  return sanitizeFirestoreValue({
    id,
    ...(collectionItemId ? {collectionItemId} : {}),
    ...(pairingMenuId ? {pairingMenuId} : {}),
    ...(workId ? {workId} : {}),
    name: sanitizeCatalogText(rawDecor.name ?? '', 100) || '카페 장식',
    imageUrl: sanitizePixelImageUrl(rawDecor.imageUrl),
    scene: normalizeDecorScene(rawDecor.scene),
    x: coords.x,
    y: coords.y,
    scale: clampDecorScale(rawDecor.scale),
    flipX: Boolean(rawDecor.flipX),
    layerOrder,
    timeSlot: normalizeGuestTimeSlot(rawDecor.timeSlot),
    season: normalizeDecorSeason(rawDecor.season),
    eventTag: sanitizeDecorEventTag(rawDecor.eventTag),
    eventStartDate: sanitizeDecorEventDate(rawDecor.eventStartDate),
    eventEndDate: sanitizeDecorEventDate(rawDecor.eventEndDate),
    isVisible: rawDecor.isVisible !== false,
    sortOrder,
  });
}

export function stripPrivateDecorPlacements(
  decors?: CafeDecorPlacement[]
): CafeDecorPlacement[] {
  if (!Array.isArray(decors)) return [];
  return decors
    .map((d, idx) => sanitizeCafeDecorPlacement(d, idx + 1))
    .filter((d) => d.isVisible !== false && Boolean(d.imageUrl))
    .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);
}

export interface PixelCollectionUsageSummary {
  guestNames: string[];
  decorLocations: Array<{
    id: string;
    name: string;
    scene: DecorSceneType;
    isVisible: boolean;
  }>;
  pairingMenuNames: string[];
  workPairingTitles: string[];
  totalCount: number;
}

export function getCollectionItemUsages(
  item: PixelCollectionItem,
  guests: CafeGuestCharacter[],
  decors: CafeDecorPlacement[],
  pairingMenus: PairingMenuItem[] = [],
  works: WorkItem[] = []
): PixelCollectionUsageSummary {
  const itemNormUrl = normalizeUrlForDuplicateCheck(item.imageUrl);
  const guestNames = guests
    .filter((g) => {
      const gUrl = normalizeUrlForDuplicateCheck(g.imageUrl);
      return Boolean(itemNormUrl && gUrl && gUrl === itemNormUrl);
    })
    .map((g) => g.name);

  const decorLocations = decors
    .filter((d) => {
      if (d.collectionItemId && d.collectionItemId === item.id) return true;
      const dUrl = normalizeUrlForDuplicateCheck(d.imageUrl);
      return Boolean(itemNormUrl && dUrl && dUrl === itemNormUrl);
    })
    .map((d) => ({
      id: d.id,
      name: d.name,
      scene: d.scene,
      isVisible: d.isVisible !== false,
    }));

  const pairingMenuNames = pairingMenus
    .filter((m) => {
      const mUrl = normalizeUrlForDuplicateCheck(m.imageUrl ?? '');
      return Boolean(itemNormUrl && mUrl && mUrl === itemNormUrl);
    })
    .map((m) => m.name);

  const workPairingTitles = works
    .filter((w) => {
      const wUrl = normalizeUrlForDuplicateCheck(w.pairingImageUrl ?? '');
      return Boolean(itemNormUrl && wUrl && wUrl === itemNormUrl);
    })
    .map((w) => w.title);

  return {
    guestNames,
    decorLocations,
    pairingMenuNames,
    workPairingTitles,
    totalCount:
      guestNames.length +
      decorLocations.length +
      pairingMenuNames.length +
      workPairingTitles.length,
  };
}

export function doesDecorMatchTimeAndSeason(
  decor: Pick<CafeDecorPlacement, 'timeSlot' | 'season' | 'eventTag' | 'eventStartDate' | 'eventEndDate'>,
  timePreset?: AdminDefaultTimePreset,
  fallbackTimeOfDay?: TimeOfDay,
  activeSeason?: SeasonType,
  activeEventTag?: string,
  currentDateIso?: string
): boolean {
  if (!doesGuestMatchTimeSlot(decor.timeSlot, timePreset, fallbackTimeOfDay)) {
    return false;
  }
  const normalizedSeason = normalizeDecorSeason(decor.season);
  if (normalizedSeason !== 'all' && activeSeason && normalizedSeason !== activeSeason) {
    return false;
  }

  const tag = sanitizeDecorEventTag(decor.eventTag);
  const start = sanitizeDecorEventDate(decor.eventStartDate);
  const end = sanitizeDecorEventDate(decor.eventEndDate);
  const hasDateWindow = Boolean(start || end);

  if (!tag && !hasDateWindow) {
    return true;
  }

  const today = currentDateIso ?? new Date().toISOString().slice(0, 10);
  const inDateWindow =
    hasDateWindow && (!start || today >= start) && (!end || today <= end);
  const activeTag = sanitizeDecorEventTag(activeEventTag);

  if (tag) {
    if (activeTag) {
      return activeTag === tag;
    }
    return hasDateWindow ? inDateWindow : false;
  }

  return inDateWindow;
}

export {isDataOrBase64ImageUrl};
