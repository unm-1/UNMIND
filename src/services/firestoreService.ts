import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {CAFE_ASSETS} from '../data/assets';
import {
  BRAND_CONFIG,
  NAV_DIRECTORY,
  PREVIEW_FAQS,
  PREVIEW_NOTES,
  PREVIEW_NOTICES,
  PREVIEW_RECEIPTS,
  PREVIEW_ROASTING,
  PREVIEW_WORKS,
} from '../data/mockCatalog';
import {auth, db, FIREBASE_META, handleFirestoreError, OperationType, testConnection} from '../lib/firebase';
import type {
  AdminLetterItem,
  AssetSlot,
  AuditLogEntry,
  BaristaNote,
  CafeDecorPlacement,
  CafeEnvironmentConfig,
  CafeGuestCharacter,
  ContentBackupBundle,
  DbConnectionState,
  LegacySecuritySyncStatus,
  LetterAttachment,
  LetterPolicyConfig,
  LettersBackupBundle,
  LetterStatus,
  NavDirectoryItem,
  NoticeItem,
  PairingMenuItem,
  PixelCollectionItem,
  RadioLyricLine,
  RadioTrack,
  ReceiptEntry,
  RoastingProject,
  ScrapbookCategoryItem,
  ScrapbookPost,
  ScrapbookStatus,
  SiteBrandConfig,
  SiteSettingsConfig,
  WorkExtendedMeta,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../types/cafe';
import {
  isDataOrBase64ImageUrl,
  normalizeGuestScene,
  sanitizeCafeGuests,
  stripPrivateGuests,
} from '../utils/cafeGuests';
import {DEFAULT_SPATIAL_LAYOUT, sanitizeSpatialLayout} from '../utils/cafeLayout';
import {
  makeDecorPlacementId,
  makePixelCollectionId,
  normalizeDecorScene,
  normalizeDecorSeason,
  normalizePixelCategory,
  normalizeUrlForDuplicateCheck,
  sanitizeCafeDecorPlacement,
  sanitizeDecorEventDate,
  sanitizeDecorEventTag,
  sanitizePixelCollectionItem,
  sanitizePixelImageUrl,
  stripPrivateDecorPlacements,
} from '../utils/pixelCollection';
import {
  isValidRoastLevelCode,
  ROAST_LEVEL_MAP,
  sanitizePairingMenuCatalog,
} from '../utils/roastingPairing';
import {
  buildWorkExtendedMeta,
  getKstTodayDotDate,
  makeDeterministicSeriesId,
  mergeWorkWithMeta,
  normalizeWorkSortMode,
  sanitizeCatalogText,
  sanitizeFirestoreValue,
  sanitizeSeriesCatalog,
} from '../utils/workCatalog';
import {contentService} from './contentService';

export const DEFAULT_ENVIRONMENT_CONFIG: CafeEnvironmentConfig = {
  defaultTimePreset: 'day',
  defaultTimeOfDay: 'morning',
  defaultSeason: 'spring',
  weatherEffectsEnabled: true,
  animationsEnabled: true,
};

export const DEFAULT_LETTER_POLICY: LetterPolicyConfig = {
  acceptingLetters: false,
  allowAttachments: true,
  fanartQuotaMb: 2048,
  intervalSeconds: 60,
  dailyPerIpLimit: 5,
  dailyGlobalLimit: 1000,
  retentionDays: 2,
  forbiddenNotice:
    '욕설·비방·개인정보(연락처/실명)·불법 홍보·스팸 도배는 사전 통보 없이 차단 및 삭제될 수 있습니다.',
};

export function normalizeNavMenuItems(rawItems: unknown): NavDirectoryItem[] {
  const defaultById = new Map(NAV_DIRECTORY.map((item, idx) => [item.id, {item, idx}]));
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return NAV_DIRECTORY.map((item, idx) => ({
      ...item,
      visible: true,
      order: idx + 1,
    }));
  }

  const seen = new Set<string>();
  const normalized: NavDirectoryItem[] = [];
  rawItems.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const rec = entry as Partial<NavDirectoryItem>;
    const id = rec.id;
    if (!id || !defaultById.has(id) || seen.has(id)) return;
    seen.add(id);
    const def = defaultById.get(id)!.item;
    normalized.push({
      ...def,
      id,
      enLabel: typeof rec.enLabel === 'string' && rec.enLabel.trim() ? rec.enLabel.trim() : def.enLabel,
      koLabel: typeof rec.koLabel === 'string' && rec.koLabel.trim() ? rec.koLabel.trim() : def.koLabel,
      description: typeof rec.description === 'string' ? rec.description : def.description,
      visible: rec.visible !== false,
      order: Number.isFinite(Number(rec.order)) ? Number(rec.order) : idx + 1,
    });
  });

  NAV_DIRECTORY.forEach((def, idx) => {
    if (!seen.has(def.id)) {
      normalized.push({
        ...def,
        visible: true,
        order: normalized.length + idx + 1,
      });
    }
  });

  return normalized
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((item, idx) => ({
      ...item,
      order: idx + 1,
    }));
}

export const DEFAULT_SITE_SETTINGS: SiteSettingsConfig = {
  maintenanceMode: false,
  maintenanceMessage: '잠시 카페 원두와 메뉴를 정비하고 있습니다. 곧 다시 문을 열겠습니다.',
  boardEnabled: true,
  visitorPostingEnabled: false,
  lettersEnabled: false,
  radioEnabled: true,
  scrapbookEnabled: true,
  letterForbiddenNotice: DEFAULT_LETTER_POLICY.forbiddenNotice,
  navMenuItems: normalizeNavMenuItems(NAV_DIRECTORY),
  faqs: PREVIEW_FAQS,
  cafeGuests: [],
  guestDragEnabled: true,
  activeEventTag: '',
  spatialLayout: DEFAULT_SPATIAL_LAYOUT,
};

export const DEFAULT_SCRAPBOOK_CATEGORIES: ScrapbookCategoryItem[] = [
  {id: 'fan_art', label: 'FAN ART', description: '팬아트 소개 및 기록', sortOrder: 1, isVisible: true},
  {id: 'behind', label: 'BEHIND', description: '작업 비하인드와 제작 과정', sortOrder: 2, isVisible: true},
  {id: 'diary', label: 'DIARY', description: '일상과 짧은 메모', sortOrder: 3, isVisible: true},
  {id: 'etc', label: 'ETC', description: '자유로운 이야기', sortOrder: 4, isVisible: true},
];

export interface PublicCafeSnapshot {
  fromFirestore: boolean;
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  siteSettings: SiteSettingsConfig;
  assets: Record<string, AssetSlot>;
  cafeDecor: CafeDecorPlacement[];
  works: WorkItem[];
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  notices: NoticeItem[];
  radioTracks: RadioTrack[];
  scrapbookCategories: ScrapbookCategoryItem[];
  scrapbookPosts: ScrapbookPost[];
  cachedAtMs: number;
}

const PUBLIC_CACHE_KEY = 'unmind_public_snapshot_v1';
const PUBLIC_CACHE_TTL_MS = 120_000; // 2 minutes client cache to preserve Firestore free quota

let memoryPublicCache: PublicCafeSnapshot | null = null;

export function sanitizeSafeUrl(raw?: string): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (value.startsWith('/')) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeText(raw: unknown, maxLen: number): string {
  return sanitizeCatalogText(raw, maxLen);
}

export function makeSafeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeDocId(raw: string | undefined, fallbackPrefix: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  return cleaned || makeSafeDocId(fallbackPrefix);
}

function serializeLyrics(lyrics: RadioLyricLine[]): Array<{t: number; o: string; k: string}> {
  return lyrics.slice(0, 400).map(([t, o, k]) => ({
    t: Number.isFinite(t) ? Number(t) : 0,
    o: String(o ?? '').slice(0, 240),
    k: String(k ?? '').slice(0, 240),
  }));
}

function deserializeLyrics(raw: unknown): RadioLyricLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): RadioLyricLine | null => {
      if (Array.isArray(item) && item.length >= 3) {
        return [Number(item[0]) || 0, String(item[1] ?? ''), String(item[2] ?? '')];
      }
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        return [Number(rec.t) || 0, String(rec.o ?? ''), String(rec.k ?? '')];
      }
      return null;
    })
    .filter((entry): entry is RadioLyricLine => entry !== null);
}

function mergeAssetsWithOverrides(overrides?: Record<string, string>): Record<string, AssetSlot> {
  const next: Record<string, AssetSlot> = {};
  for (const [key, slot] of Object.entries(CAFE_ASSETS)) {
    const customSrc = overrides?.[key];
    next[key] = customSrc ? {...slot, src: sanitizeSafeUrl(customSrc) || slot.src} : {...slot};
  }
  return next;
}

function mapWorkFromDoc(
  data: DocumentData,
  workMetaMap?: Record<string, WorkExtendedMeta>,
  seriesCatalog?: WorkSeriesItem[]
): WorkItem {
  const id = String(data.id);
  const base: WorkItem = {
    id,
    code: String(data.code ?? 'WRK'),
    title: String(data.title ?? ''),
    koreanTitle: String(data.koreanTitle ?? ''),
    subtitle: String(data.subtitle ?? ''),
    seriesName: data.seriesName ? String(data.seriesName) : undefined,
    category: (data.category as WorkItem['category']) || 'signature',
    genre: String(data.genre ?? ''),
    format: (data.format as WorkItem['format']) || '스토리챗',
    roastLevel: String(data.roastLevel ?? ''),
    tastingNotes: Array.isArray(data.tastingNotes) ? data.tastingNotes.map(String) : [],
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    releasedAt: String(data.releasedAt ?? ''),
    isNew: Boolean(data.isNew),
    isFeatured: Boolean(data.isFeatured),
    isPublic: data.isPublic !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    coverAssetKey: String(data.coverAssetKey ?? 'coverLaTrinita'),
    thumbnailUrl: data.thumbnailUrl ? sanitizeSafeUrl(String(data.thumbnailUrl)) : undefined,
    summary: String(data.summary ?? ''),
    pairingDrink: String(data.pairingDrink ?? ''),
    platformLabel: String(data.platformLabel ?? 'CRACK에서 플레이'),
    externalUrl: sanitizeSafeUrl(String(data.externalUrl ?? '')) || 'https://crack.wrtn.ai',
    flavor: {
      sweetness: Number(data.flavor?.sweetness ?? 3),
      tension: Number(data.flavor?.tension ?? 3),
      darkness: Number(data.flavor?.darkness ?? 3),
      immersion: Number(data.flavor?.immersion ?? 3),
    },
  };
  return mergeWorkWithMeta(base, workMetaMap?.[id], seriesCatalog);
}

function mapRoastingFromDoc(data: DocumentData): RoastingProject {
  return {
    id: String(data.id),
    code: String(data.code ?? ''),
    workingTitle: String(data.workingTitle ?? ''),
    genre: String(data.genre ?? ''),
    stage: (data.stage as RoastingProject['stage']) || '생두 선별',
    progress: Number(data.progress ?? 0),
    targetRelease: String(data.targetRelease ?? ''),
    beanOrigin: String(data.beanOrigin ?? ''),
    previewNote: String(data.previewNote ?? ''),
    isPublic: data.isPublic !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
  };
}

function parseNotePublishedDateMs(raw: string | undefined): number {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[./]/g, '-');
  if (!cleaned) return 0;
  const match = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const ts = Date.UTC(year, month, day);
  return Number.isFinite(ts) ? ts : 0;
}

export function compareNotesRecentFirst(a: BaristaNote, b: BaristaNote): number {
  const dateDiff = parseNotePublishedDateMs(b.publishedAt) - parseNotePublishedDateMs(a.publishedAt);
  if (dateDiff !== 0) return dateDiff;
  const createdDiff = (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
  if (createdDiff !== 0) return createdDiff;
  const numDiff = String(b.number ?? '').localeCompare(String(a.number ?? ''), 'ko', {
    numeric: true,
  });
  if (numDiff !== 0) return numDiff;
  return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
}

export function sortNotesForDisplay(notes: BaristaNote[]): BaristaNote[] {
  return [...notes].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return compareNotesRecentFirst(a, b);
  });
}

function mapNoteFromDoc(data: DocumentData): BaristaNote {
  const rawCreatedAt = data.createdAt;
  const createdAtMs =
    rawCreatedAt && typeof rawCreatedAt.toMillis === 'function'
      ? Number(rawCreatedAt.toMillis())
      : 0;
  return {
    id: String(data.id),
    number: String(data.number ?? ''),
    title: String(data.title ?? ''),
    category: (data.category as BaristaNote['category']) || '제작 일지',
    publishedAt: String(data.publishedAt ?? ''),
    readTime: String(data.readTime ?? ''),
    relatedWork: data.relatedWork ? String(data.relatedWork) : undefined,
    excerpt: String(data.excerpt ?? ''),
    paragraphs: Array.isArray(data.paragraphs) ? data.paragraphs.map(String) : [],
    isPublic: data.isPublic !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
  };
}

function mapReceiptFromDoc(data: DocumentData): ReceiptEntry {
  return {
    id: String(data.id),
    receiptNo: String(data.receiptNo ?? ''),
    workId: String(data.workId ?? ''),
    workTitle: String(data.workTitle ?? ''),
    version: String(data.version ?? ''),
    updatedAt: String(data.updatedAtText ?? ''),
    barista: String(data.barista ?? 'HEAD BARISTA'),
    items: Array.isArray(data.items)
      ? data.items.map((item: Record<string, unknown>) => ({
          itemCode: String(item.itemCode ?? ''),
          description: String(item.description ?? ''),
          detail: String(item.detail ?? ''),
        }))
      : [],
    footerNote: String(data.footerNote ?? ''),
    isPublic: data.isPublic !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
  };
}

function mapNoticeFromDoc(data: DocumentData): NoticeItem {
  return {
    id: String(data.id),
    pinCode: String(data.pinCode ?? ''),
    category: (data.category as NoticeItem['category']) || '운영 안내',
    title: String(data.title ?? ''),
    publishedAt: String(data.publishedAt ?? ''),
    isPinned: Boolean(data.isPinned),
    isPublic: data.isPublic !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    content: String(data.content ?? ''),
    authorName: data.authorName ? String(data.authorName) : undefined,
    isVisitorPost: Boolean(data.isVisitorPost),
    adminReply: typeof data.adminReply === 'string' && data.adminReply.trim() ? data.adminReply : undefined,
    adminRepliedAt: typeof data.adminRepliedAt === 'string' && data.adminRepliedAt.trim() ? data.adminRepliedAt : undefined,
  };
}

function buildWorkPayload(work: WorkItem, id: string) {
  const title = sanitizeText(work.title, 120);
  if (!title) {
    throw new Error('작품 제목이 비어 있습니다.');
  }
  const resolvedCrackUrl = sanitizeSafeUrl(work.crackUrl ?? work.externalUrl);
  const resolvedCrackLabel = sanitizeText(work.crackLabel ?? work.platformLabel, 120);
  const resolvedRoastLabel =
    work.roastLevelCode && isValidRoastLevelCode(work.roastLevelCode)
      ? ROAST_LEVEL_MAP[work.roastLevelCode].label
      : sanitizeText(work.roastLevel, 80);

  let resolvedLegacyDrink = '';
  if (work.pairingDrinkMode === 'unset') {
    resolvedLegacyDrink = '';
  } else if (work.pairingDrinkMode === 'custom') {
    resolvedLegacyDrink = sanitizeText(work.pairingDrinkCustom ?? '', 200);
  } else if (work.pairingDrinkMode === 'catalog') {
    resolvedLegacyDrink = sanitizeText(work.pairingDrinkName ?? work.pairingDrink ?? '', 200);
  } else {
    resolvedLegacyDrink = sanitizeText(work.pairingDrink, 200);
  }

  const ruleCompliantFlavorScore = (
    p2Val: number | null | undefined,
    legacyVal: number | undefined
  ) => {
    const candidate = p2Val !== undefined && p2Val !== null ? p2Val : legacyVal;
    const num = Number(candidate);
    if (!Number.isFinite(num) || num < 1) return 1;
    return Math.max(1, Math.min(5, Math.round(num)));
  };

  return {
    id,
    code: sanitizeText(work.code, 32) || 'WRK',
    title,
    koreanTitle: sanitizeText(work.koreanTitle, 120),
    subtitle: sanitizeText(work.subtitle, 200),
    seriesName: sanitizeText(work.seriesName ?? '', 120),
    category: work.category === 'seasonal' || work.category === 'single' ? work.category : 'signature',
    genre: sanitizeText(work.genre, 120),
    format: sanitizeText(work.format, 64) || '스토리챗',
    roastLevel: resolvedRoastLabel,
    tastingNotes: (work.tastingNotes ?? []).slice(0, 10).map((t) => sanitizeText(t, 64)).filter(Boolean),
    tags: (work.tags ?? []).slice(0, 12).map((t) => sanitizeText(t, 40)).filter(Boolean),
    releasedAt: sanitizeText(work.releasedAt, 32),
    isNew: Boolean(work.isNew),
    isFeatured: Boolean(work.isFeatured),
    isPublic: work.isPublic !== false,
    sortOrder: Number.isFinite(work.sortOrder) ? Number(work.sortOrder) : 0,
    coverAssetKey: sanitizeText(work.coverAssetKey || 'coverLaTrinita', 80),
    thumbnailUrl: sanitizeSafeUrl(work.thumbnailUrl),
    summary: sanitizeText(work.summary, 2000),
    pairingDrink: resolvedLegacyDrink,
    platformLabel: resolvedCrackLabel || 'CRACK에서 플레이',
    externalUrl: resolvedCrackUrl || 'https://crack.wrtn.ai',
    flavor: {
      sweetness: ruleCompliantFlavorScore(work.flavorProfile?.sweetness, work.flavor?.sweetness),
      tension: ruleCompliantFlavorScore(work.flavorProfile?.tension, work.flavor?.tension),
      darkness: ruleCompliantFlavorScore(work.flavorProfile?.body, work.flavor?.darkness),
      immersion: ruleCompliantFlavorScore(work.flavorProfile?.depth, work.flavor?.immersion),
    },
    updatedAt: serverTimestamp(),
  };
}

function buildRoastingPayload(item: RoastingProject, id: string) {
  const workingTitle = sanitizeText(item.workingTitle, 160);
  if (!workingTitle) {
    throw new Error('로스팅 예정작 제목이 비어 있습니다.');
  }
  return {
    id,
    code: sanitizeText(item.code || 'RST', 32),
    workingTitle,
    genre: sanitizeText(item.genre, 120),
    stage: sanitizeText(item.stage || '생두 선별', 48),
    progress: Math.max(0, Math.min(100, Number(item.progress) || 0)),
    targetRelease: sanitizeText(item.targetRelease, 64),
    beanOrigin: sanitizeText(item.beanOrigin, 120),
    previewNote: sanitizeText(item.previewNote, 1500),
    isPublic: item.isPublic !== false,
    sortOrder: Number.isFinite(item.sortOrder) ? Number(item.sortOrder) : 0,
    updatedAt: serverTimestamp(),
  };
}

function buildNotePayload(note: BaristaNote, id: string) {
  const title = sanitizeText(note.title, 180);
  if (!title) {
    throw new Error('바리스타 노트 제목이 비어 있습니다.');
  }
  return {
    id,
    number: sanitizeText(note.number || 'NO.01', 32),
    title,
    category: sanitizeText(note.category || '제작 일지', 48),
    publishedAt: sanitizeText(note.publishedAt, 32),
    readTime: sanitizeText(note.readTime || '3 min read', 32),
    relatedWork: sanitizeText(note.relatedWork ?? '', 120),
    excerpt: sanitizeText(note.excerpt, 600),
    paragraphs: (note.paragraphs ?? []).slice(0, 40).map((p) => String(p).slice(0, 3000)),
    isPublic: note.isPublic !== false,
    sortOrder: Number.isFinite(note.sortOrder) ? Number(note.sortOrder) : 0,
    updatedAt: serverTimestamp(),
  };
}

function buildReceiptPayload(rcpt: ReceiptEntry, id: string) {
  const workTitle = sanitizeText(rcpt.workTitle, 120);
  if (!workTitle) {
    throw new Error('영수증 대상 작품명이 비어 있습니다.');
  }
  return {
    id,
    receiptNo: sanitizeText(rcpt.receiptNo || 'RCPT-001', 48),
    workId: sanitizeText(rcpt.workId || '', 128),
    workTitle,
    version: sanitizeText(rcpt.version || 'v1.0', 32),
    updatedAtText: sanitizeText(rcpt.updatedAt, 32),
    barista: sanitizeText(rcpt.barista || 'HEAD BARISTA', 64),
    items: (rcpt.items ?? []).slice(0, 25).map((item) => ({
      itemCode: sanitizeText(item.itemCode, 32),
      description: sanitizeText(item.description, 160),
      detail: sanitizeText(item.detail, 400),
    })),
    footerNote: sanitizeText(rcpt.footerNote, 240),
    isPublic: rcpt.isPublic !== false,
    sortOrder: Number.isFinite(rcpt.sortOrder) ? Number(rcpt.sortOrder) : 0,
    updatedAt: serverTimestamp(),
  };
}

function buildNoticePayload(notice: NoticeItem, id: string) {
  const title = sanitizeText(notice.title, 180);
  if (!title) {
    throw new Error('공지사항 제목이 비어 있습니다.');
  }
  return {
    id,
    pinCode: sanitizeText(notice.pinCode || 'PIN-01', 32),
    category: sanitizeText(notice.category || '운영 안내', 48),
    title,
    publishedAt: sanitizeText(notice.publishedAt, 32),
    isPinned: Boolean(notice.isPinned),
    isPublic: notice.isPublic !== false,
    sortOrder: Number.isFinite(notice.sortOrder) ? Number(notice.sortOrder) : 0,
    content: sanitizeText(notice.content, 4000),
    authorName: sanitizeText(notice.authorName ?? 'UNMIND BARISTA', 64),
    isVisitorPost: Boolean(notice.isVisitorPost),
    adminReply: sanitizeText(notice.adminReply ?? '', 2000),
    adminRepliedAt: notice.adminReply?.trim()
      ? sanitizeText(notice.adminRepliedAt ?? '', 32)
      : '',
    updatedAt: serverTimestamp(),
  };
}

function buildRadioTrackPayload(track: RadioTrack, id: string) {
  const title = sanitizeText(track.title, 160);
  const url = sanitizeSafeUrl(track.url);
  if (!title || !url) {
    throw new Error('곡 제목과 올바른 음원 URL(https:// 또는 /)이 필요합니다.');
  }
  return {
    id,
    trackNo: sanitizeText(track.trackNo || 'TRACK', 32),
    project: sanitizeText(track.project || 'UNMIND COFFEE', 120),
    workId: sanitizeText(track.workId ?? '', 128),
    character: sanitizeText(track.character, 120),
    latin: sanitizeText(track.latin ?? '', 120),
    title,
    artist: sanitizeText(track.artist ?? track.character, 120),
    coverUrl: sanitizeSafeUrl(track.coverUrl),
    url,
    plainLyrics: String(track.plainLyrics ?? '').slice(0, 12000),
    koreanLyrics: String(track.koreanLyrics ?? '').slice(0, 12000),
    syncedLyrics: serializeLyrics(track.lyrics ?? []),
    isPublic: track.isPublic !== false,
    sortOrder: Number.isFinite(track.sortOrder) ? Number(track.sortOrder) : 0,
    updatedAt: serverTimestamp(),
  };
}

function mapRadioTrackFromDoc(data: DocumentData): RadioTrack {
  return {
    id: String(data.id),
    trackNo: String(data.trackNo ?? ''),
    project: String(data.project ?? ''),
    workId: data.workId ? String(data.workId) : undefined,
    character: String(data.character ?? ''),
    latin: data.latin ? String(data.latin) : undefined,
    title: String(data.title ?? ''),
    artist: data.artist ? String(data.artist) : undefined,
    coverUrl: data.coverUrl ? sanitizeSafeUrl(String(data.coverUrl)) : undefined,
    url: sanitizeSafeUrl(String(data.url ?? '')),
    plainLyrics: data.plainLyrics ? String(data.plainLyrics) : undefined,
    koreanLyrics: data.koreanLyrics ? String(data.koreanLyrics) : undefined,
    lyrics: deserializeLyrics(data.syncedLyrics),
    isPublic: data.isPublic !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
  };
}

function isPermissionDeniedError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as {code?: unknown}).code).toLowerCase()
      : '';
  if (code.includes('permission-denied')) return true;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('insufficient permissions');
}

async function safeListDocs(q: Query<DocumentData>): Promise<{
  docs: QueryDocumentSnapshot<DocumentData>[];
  permissionDenied: boolean;
}> {
  try {
    const snap = await getDocs(q);
    return {docs: snap.docs, permissionDenied: false};
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return {docs: [], permissionDenied: true};
    }
    throw error;
  }
}

function mapPixelCollectionFromDoc(data: DocumentData): PixelCollectionItem {
  const normalized = sanitizePixelCollectionItem({
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    imageUrl: String(data.imageUrl ?? ''),
    category: normalizePixelCategory(data.category),
    workId: data.workId ? String(data.workId) : undefined,
    characterName: data.characterName ? String(data.characterName) : undefined,
    description: String(data.description ?? ''),
    adminMemo: String(data.adminMemo ?? ''),
    isActive: data.isActive !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    createdAtMs: data.createdAt ? toMillis(data.createdAt) : undefined,
    updatedAtMs: data.updatedAt ? toMillis(data.updatedAt) : undefined,
  });
  return normalized;
}

function buildPixelCollectionPayload(item: PixelCollectionItem, id: string) {
  const name = sanitizeText(item.name, 100);
  if (!name) {
    throw new Error('도트 이미지 이름을 입력해 주세요.');
  }
  const rawUrl = (item.imageUrl ?? '').trim();
  if (!rawUrl) {
    throw new Error('도트 이미지 URL을 입력해 주세요.');
  }
  if (isDataOrBase64ImageUrl(rawUrl)) {
    throw new Error('Base64(data:) 이미지는 Firestore에 직접 저장할 수 없습니다.');
  }
  const imageUrl = sanitizePixelImageUrl(rawUrl);
  if (!imageUrl || imageUrl.length > 1024) {
    throw new Error('올바른 이미지 URL(https://, http:// 또는 / 경로, 최대 1024자)만 허용됩니다.');
  }
  return sanitizeFirestoreValue({
    id,
    name,
    imageUrl,
    category: normalizePixelCategory(item.category),
    workId: sanitizeText(item.workId ?? '', 128).replace(/[^a-zA-Z0-9_-]/g, ''),
    characterName: sanitizeText(item.characterName ?? '', 80),
    description: sanitizeText(item.description ?? '', 600),
    adminMemo: sanitizeText(item.adminMemo ?? '', 600),
    isActive: item.isActive !== false,
    sortOrder: Number.isFinite(Number(item.sortOrder)) ? Math.round(Number(item.sortOrder)) : 1,
    updatedAt: serverTimestamp(),
  });
}

function mapCafeDecorFromDoc(data: DocumentData): CafeDecorPlacement {
  return sanitizeCafeDecorPlacement({
    id: String(data.id ?? ''),
    collectionItemId: data.collectionItemId ? String(data.collectionItemId) : undefined,
    pairingMenuId: data.pairingMenuId ? String(data.pairingMenuId) : undefined,
    workId: data.workId ? String(data.workId) : undefined,
    name: String(data.name ?? ''),
    imageUrl: String(data.imageUrl ?? ''),
    scene: normalizeDecorScene(data.scene),
    x: Number(data.x),
    y: Number(data.y),
    scale: Number(data.scale),
    flipX: Boolean(data.flipX),
    layerOrder: Number(data.layerOrder),
    timeSlot: data.timeSlot,
    season: normalizeDecorSeason(data.season),
    eventTag: data.eventTag ? sanitizeDecorEventTag(String(data.eventTag)) : '',
    eventStartDate: data.eventStartDate ? sanitizeDecorEventDate(String(data.eventStartDate)) : '',
    eventEndDate: data.eventEndDate ? sanitizeDecorEventDate(String(data.eventEndDate)) : '',
    isVisible: data.isVisible !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
  });
}

function buildCafeDecorPayload(decor: CafeDecorPlacement, id: string) {
  const rawUrl = (decor.imageUrl ?? '').trim();
  if (!rawUrl || isDataOrBase64ImageUrl(rawUrl)) {
    throw new Error('유효한 도트 이미지 URL(Base64 불가)이 필요합니다.');
  }
  const normalized = sanitizeCafeDecorPlacement({...decor, id});
  if (!normalized.imageUrl || normalized.imageUrl.length > 1024) {
    throw new Error('장식 이미지 URL은 https://, http:// 또는 / 경로(최대 1024자)만 허용됩니다.');
  }
  return sanitizeFirestoreValue({
    id,
    collectionItemId: normalized.collectionItemId ?? '',
    pairingMenuId: normalized.pairingMenuId ?? '',
    workId: normalized.workId ?? '',
    name: normalized.name,
    imageUrl: normalized.imageUrl,
    scene: normalized.scene,
    x: normalized.x,
    y: normalized.y,
    scale: normalized.scale,
    flipX: normalized.flipX,
    layerOrder: normalized.layerOrder,
    timeSlot: normalized.timeSlot,
    season: normalized.season,
    eventTag: normalized.eventTag ?? '',
    eventStartDate: normalized.eventStartDate ?? '',
    eventEndDate: normalized.eventEndDate ?? '',
    isVisible: normalized.isVisible,
    sortOrder: normalized.sortOrder,
    updatedAt: serverTimestamp(),
  });
}

function mapCafeGuestFromDoc(data: DocumentData): CafeGuestCharacter | null {
  const [clean] = sanitizeCafeGuests([data]);
  return clean ?? null;
}

function areCafeGuestsEqual(a: CafeGuestCharacter, b: CafeGuestCharacter): boolean {
  if (
    a.id !== b.id ||
    a.name !== b.name ||
    (a.workId ?? '') !== (b.workId ?? '') ||
    a.imageUrl !== b.imageUrl ||
    a.scale !== b.scale ||
    a.flipX !== b.flipX ||
    a.layerOrder !== b.layerOrder ||
    a.defaultX !== b.defaultX ||
    a.defaultY !== b.defaultY ||
    a.isVisible !== b.isVisible ||
    normalizeGuestScene(a.scene) !== normalizeGuestScene(b.scene) ||
    a.timeSlot !== b.timeSlot ||
    a.isRandomSpawn !== b.isRandomSpawn ||
    a.spawnProbability !== b.spawnProbability ||
    a.movementEnabled !== b.movementEnabled ||
    a.moveRange !== b.moveRange ||
    a.dialogueEnabled !== b.dialogueEnabled ||
    a.sortOrder !== b.sortOrder ||
    a.dialogues.length !== b.dialogues.length
  ) {
    return false;
  }
  for (let i = 0; i < a.dialogues.length; i++) {
    if (a.dialogues[i] !== b.dialogues[i]) return false;
  }
  return true;
}

function buildCafeGuestDocPayload(guest: CafeGuestCharacter, id: string) {
  const rawUrl = (guest.imageUrl ?? '').trim();
  if (rawUrl && isDataOrBase64ImageUrl(rawUrl)) {
    throw new Error('Base64(data:) 이미지는 Firestore에 직접 저장할 수 없습니다.');
  }
  const [clean] = sanitizeCafeGuests([{...guest, id}]);
  if (!clean) {
    throw new Error('손님 캐릭터 이름이 비어 있습니다.');
  }
  if (clean.imageUrl.length > 1024) {
    throw new Error('캐릭터 이미지 URL은 최대 1024자까지 허용됩니다.');
  }
  return sanitizeFirestoreValue({
    id,
    name: clean.name,
    workId: clean.workId ?? '',
    imageUrl: clean.imageUrl,
    scale: clean.scale,
    flipX: clean.flipX,
    layerOrder: clean.layerOrder,
    defaultX: clean.defaultX,
    defaultY: clean.defaultY,
    isVisible: clean.isVisible,
    scene: normalizeGuestScene(clean.scene),
    timeSlot: clean.timeSlot,
    isRandomSpawn: clean.isRandomSpawn,
    spawnProbability: clean.spawnProbability,
    movementEnabled: clean.movementEnabled,
    moveRange: clean.moveRange,
    dialogueEnabled: clean.dialogueEnabled,
    dialogues: clean.dialogues,
    sortOrder: clean.sortOrder,
    updatedAt: serverTimestamp(),
  });
}

function makeGuestDedupSignature(
  guest: Pick<
    CafeGuestCharacter,
    | 'id'
    | 'name'
    | 'imageUrl'
    | 'workId'
    | 'defaultX'
    | 'defaultY'
    | 'scene'
    | 'timeSlot'
    | 'isVisible'
    | 'isRandomSpawn'
    | 'spawnProbability'
  >
): string {
  const normUrl = normalizeUrlForDuplicateCheck(guest.imageUrl);
  const normName = guest.name.trim().toLowerCase();
  const normWork = (guest.workId ?? '').trim();
  const spawnKey = `${guest.defaultX},${guest.defaultY},${normalizeGuestScene(guest.scene)},${guest.timeSlot},${guest.isVisible},${guest.isRandomSpawn},${guest.spawnProbability}`;
  if (normName && normUrl) {
    return `nu:${normName}||${normUrl}||${normWork}||${spawnKey}`;
  }
  return `id:${guest.id}||${normName}||${spawnKey}`;
}

export function projectPublicWorkMetaMap(
  fullMetaMap: Record<string, WorkExtendedMeta> | undefined,
  worksVisibilityMap: Map<string, boolean>,
  fullPairingCatalog: PairingMenuItem[]
): Record<string, WorkExtendedMeta> {
  if (!fullMetaMap || typeof fullMetaMap !== 'object') return {};
  const privatePairingIds = new Set(
    fullPairingCatalog.filter((m) => m.isPublic === false).map((m) => m.id)
  );
  const publicMetaMap: Record<string, WorkExtendedMeta> = {};

  for (const [workId, rawMeta] of Object.entries(fullMetaMap)) {
    if (!rawMeta || typeof rawMeta !== 'object') continue;
    // Strip metadata for all hidden (isPublic === false) or unknown/deleted works
    if (worksVisibilityMap.get(workId) !== true) {
      continue;
    }
    const nextMeta: WorkExtendedMeta = {...rawMeta};
    if (nextMeta.pairingPublished === false) {
      nextMeta.pairingDrinkMode = 'unset';
      nextMeta.pairingDrinkId = '';
      nextMeta.pairingDrinkCustom = '';
      nextMeta.pairingDrinkName = '';
      nextMeta.pairingDessertMode = 'unset';
      nextMeta.pairingDessertId = '';
      nextMeta.pairingDessertCustom = '';
      nextMeta.pairingDessertName = '';
      nextMeta.pairingImageUrl = '';
      nextMeta.baristaComment = '';
    } else {
      if (
        nextMeta.pairingDrinkMode === 'catalog' &&
        nextMeta.pairingDrinkId &&
        privatePairingIds.has(nextMeta.pairingDrinkId)
      ) {
        nextMeta.pairingDrinkMode = 'unset';
        nextMeta.pairingDrinkId = '';
        nextMeta.pairingDrinkName = '';
      }
      if (
        nextMeta.pairingDessertMode === 'catalog' &&
        nextMeta.pairingDessertId &&
        privatePairingIds.has(nextMeta.pairingDessertId)
      ) {
        nextMeta.pairingDessertMode = 'unset';
        nextMeta.pairingDessertId = '';
        nextMeta.pairingDessertName = '';
      }
    }
    if (nextMeta.showExternalLinks === false) {
      nextMeta.crackUrl = '';
      nextMeta.externalLinks = [];
    }
    publicMetaMap[workId] = sanitizeFirestoreValue(nextMeta);
  }
  return publicMetaMap;
}

function buildDualCatalogAndSettingsPayloads(params: {
  baseSettings: Record<string, unknown>;
  fullSeriesCatalog?: WorkSeriesItem[];
  fullPairingCatalog: PairingMenuItem[];
  fullWorkMetaMap: Record<string, WorkExtendedMeta>;
  worksVisibilityMap: Map<string, boolean>;
  cafeGuestsMigrated: boolean;
  publicDocGuests: CafeGuestCharacter[];
}): {
  publicSettingsPayload: Record<string, unknown>;
  catalogMetaPayload: Record<string, unknown>;
} {
  const cleanSeries =
    params.fullSeriesCatalog !== undefined
      ? sanitizeSeriesCatalog(params.fullSeriesCatalog)
      : undefined;
  const cleanPairings = sanitizePairingMenuCatalog(params.fullPairingCatalog);
  const cleanMetaMap = sanitizeFirestoreValue(params.fullWorkMetaMap ?? {});

  const publicSeries = cleanSeries?.filter((s) => s.isPublic !== false);
  const publicPairings = cleanPairings.filter((m) => m.isPublic !== false);
  const publicMetaMap = projectPublicWorkMetaMap(
    cleanMetaMap,
    params.worksVisibilityMap,
    cleanPairings
  );

  const catalogMetaPayload = sanitizeFirestoreValue({
    ...(cleanSeries !== undefined ? {seriesCatalog: cleanSeries} : {}),
    pairingMenuCatalog: cleanPairings,
    workMetaMap: cleanMetaMap,
    cafeGuestsMigrated: Boolean(params.cafeGuestsMigrated),
  });

  const publicSettingsPayload = sanitizeFirestoreValue({
    ...DEFAULT_SITE_SETTINGS,
    ...params.baseSettings,
    navMenuItems: normalizeNavMenuItems(params.baseSettings.navMenuItems),
    activeEventTag: sanitizeDecorEventTag(String(params.baseSettings.activeEventTag ?? '')) ?? '',
    spatialLayout: sanitizeSpatialLayout(params.baseSettings.spatialLayout),
    ...(publicSeries !== undefined ? {seriesCatalog: publicSeries} : {}),
    pairingMenuCatalog: publicPairings,
    workMetaMap: publicMetaMap,
    cafeGuests: params.cafeGuestsMigrated ? [] : sanitizeCafeGuests(params.publicDocGuests),
    cafeGuestsMigrated: Boolean(params.cafeGuestsMigrated),
  });

  return {publicSettingsPayload, catalogMetaPayload};
}

async function fetchWorksVisibilityMap(
  overrides?: Map<string, boolean>
): Promise<Map<string, boolean>> {
  const snap = await getDocs(query(collection(db, 'works'), limit(250)));
  const map = new Map<string, boolean>();
  snap.docs.forEach((d) => {
    map.set(d.id, d.data()?.isPublic !== false);
  });
  if (overrides) {
    overrides.forEach((val, key) => {
      map.set(key, val);
    });
  }
  return map;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as {seconds: number}).seconds) * 1000;
  }
  if (typeof val === 'number') return val;
  return Date.now();
}

export function invalidatePublicCache(): void {
  memoryPublicCache = null;
  try {
    sessionStorage.removeItem(PUBLIC_CACHE_KEY);
  } catch {
    // ignore storage restriction
  }
}

export const firestoreService = {
  async checkConnection(): Promise<DbConnectionState> {
    const conn = await testConnection();
    let seeded = false;
    if (conn.ok && auth.currentUser) {
      try {
        const metaSnap = await getDoc(doc(db, 'meta', 'migration'));
        seeded = metaSnap.exists() && Boolean(metaSnap.data()?.seeded);
      } catch {
        // Non-admin users cannot read meta/migration; inspect brand doc instead
        try {
          const brandSnap = await getDoc(doc(db, 'public_config', 'brand'));
          seeded = brandSnap.exists();
        } catch {
          seeded = false;
        }
      }
    }
    return {
      connected: conn.ok,
      latencyMs: conn.latencyMs,
      projectId: FIREBASE_META.projectId,
      databaseId: FIREBASE_META.databaseId,
      seeded,
      errorMessage: conn.error,
    };
  },

  /**
   * Loads public café data with short-lived caching.
   * Falls back to mockCatalog.ts + ost_all_11.json seamlessly until Firestore is seeded.
   */
  async loadPublicCafeData(forceRefresh = false): Promise<PublicCafeSnapshot> {
    const now = Date.now();
    if (!forceRefresh && memoryPublicCache && now - memoryPublicCache.cachedAtMs < PUBLIC_CACHE_TTL_MS) {
      return memoryPublicCache;
    }
    if (!forceRefresh) {
      try {
        const cachedRaw = sessionStorage.getItem(PUBLIC_CACHE_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as PublicCafeSnapshot;
          if (parsed && now - parsed.cachedAtMs < PUBLIC_CACHE_TTL_MS) {
            memoryPublicCache = parsed;
            return parsed;
          }
        }
      } catch {
        // ignore invalid cache
      }
    }

    const fallbackOst = await contentService.loadOstTracks().catch(() => [] as RadioTrack[]);
    const fallbackSnapshot: PublicCafeSnapshot = {
      fromFirestore: false,
      brand: BRAND_CONFIG,
      environment: DEFAULT_ENVIRONMENT_CONFIG,
      siteSettings: DEFAULT_SITE_SETTINGS,
      assets: CAFE_ASSETS,
      cafeDecor: [],
      works: PREVIEW_WORKS.map((w, i) =>
        mergeWorkWithMeta({...w, isPublic: true, sortOrder: i + 1})
      ),
      roasting: PREVIEW_ROASTING.map((r, i) => ({...r, isPublic: true, sortOrder: i + 1})),
      notes: PREVIEW_NOTES.map((n, i) => ({...n, isPublic: true, sortOrder: i + 1})),
      receipts: PREVIEW_RECEIPTS.map((r, i) => ({...r, isPublic: true, sortOrder: i + 1})),
      notices: PREVIEW_NOTICES.map((n, i) => ({...n, isPublic: true, sortOrder: i + 1})),
      radioTracks: fallbackOst.map((t, i) => ({...t, isPublic: true, sortOrder: i + 1})),
      scrapbookCategories: DEFAULT_SCRAPBOOK_CATEGORIES,
      scrapbookPosts: [],
      cachedAtMs: now,
    };

    try {
      const [
        brandSnap,
        envSnap,
        settingsSnap,
        assetsSnap,
        worksSnap,
        roastingSnap,
        notesSnap,
        receiptsSnap,
        noticesSnap,
        radioSnap,
        decorResult,
        guestsResult,
        scrapbookCatsResult,
        scrapbookPostsResult,
      ] = await Promise.all([
        getDoc(doc(db, 'public_config', 'brand')),
        getDoc(doc(db, 'public_config', 'environment')),
        getDoc(doc(db, 'public_config', 'site_settings')),
        getDoc(doc(db, 'public_config', 'assets_registry')),
        getDocs(query(collection(db, 'works'), where('isPublic', '==', true), limit(100))),
        getDocs(query(collection(db, 'roasting'), where('isPublic', '==', true), limit(50))),
        getDocs(query(collection(db, 'notes'), where('isPublic', '==', true), limit(50))),
        getDocs(query(collection(db, 'receipts'), where('isPublic', '==', true), limit(50))),
        getDocs(query(collection(db, 'notices'), where('isPublic', '==', true), limit(50))),
        getDocs(query(collection(db, 'radio_tracks'), where('isPublic', '==', true), limit(50))),
        safeListDocs(query(collection(db, 'cafe_decor'), where('isVisible', '==', true), limit(150))),
        safeListDocs(query(collection(db, 'cafe_guests'), where('isVisible', '==', true), limit(100))),
        safeListDocs(query(collection(db, 'scrapbook_categories'), where('isVisible', '==', true), limit(40))),
        safeListDocs(query(collection(db, 'scrapbook_posts'), where('status', '==', 'published'), limit(120))),
      ]);

      const hasSeededBrand = brandSnap.exists();
      const hasAnyCollectionDocs =
        !worksSnap.empty ||
        !roastingSnap.empty ||
        !notesSnap.empty ||
        !receiptsSnap.empty ||
        !noticesSnap.empty ||
        !radioSnap.empty;
      if (!hasSeededBrand && !hasAnyCollectionDocs) {
        memoryPublicCache = fallbackSnapshot;
        return fallbackSnapshot;
      }

      const brand = hasSeededBrand
        ? ({...BRAND_CONFIG, ...(brandSnap.data()?.payload as Partial<SiteBrandConfig>)} as SiteBrandConfig)
        : BRAND_CONFIG;

      const environment = envSnap.exists()
        ? ({
            ...DEFAULT_ENVIRONMENT_CONFIG,
            ...(envSnap.data()?.payload as Partial<CafeEnvironmentConfig>),
          } as CafeEnvironmentConfig)
        : DEFAULT_ENVIRONMENT_CONFIG;

      const rawSettingsPayload = settingsSnap.exists()
        ? (settingsSnap.data()?.payload as Partial<SiteSettingsConfig>)
        : undefined;

      const rawSeriesCatalog = Array.isArray(rawSettingsPayload?.seriesCatalog)
        ? sanitizeSeriesCatalog(rawSettingsPayload.seriesCatalog)
        : undefined;
      const rawPairingMenuCatalog = Array.isArray(rawSettingsPayload?.pairingMenuCatalog)
        ? sanitizePairingMenuCatalog(rawSettingsPayload.pairingMenuCatalog)
        : [];
      const privatePairingMenuIds = new Set(
        rawPairingMenuCatalog.filter((m) => m.isPublic === false).map((m) => m.id)
      );
      const rawWorkMetaMap = rawSettingsPayload?.workMetaMap;

      const assetOverrides = assetsSnap.exists()
        ? ((assetsSnap.data()?.payload?.overrides as Record<string, string>) || {})
        : undefined;

      const works = worksSnap.docs
        .map((d) => mapWorkFromDoc(d.data(), rawWorkMetaMap, rawSeriesCatalog))
        .filter((w) => w.isPublic !== false)
        .map((w) => {
          const hideDrink =
            w.pairingDrinkMode === 'catalog' &&
            Boolean(w.pairingDrinkId) &&
            privatePairingMenuIds.has(w.pairingDrinkId!);
          const hideDessert =
            w.pairingDessertMode === 'catalog' &&
            Boolean(w.pairingDessertId) &&
            privatePairingMenuIds.has(w.pairingDessertId!);
          if (!hideDrink && !hideDessert) return w;
          return {
            ...w,
            ...(hideDrink ? {pairingDrinkName: ''} : {}),
            ...(hideDessert ? {pairingDessertName: ''} : {}),
          };
        })
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

      const publicWorkIds = new Set(works.map((w) => w.id));
      const publicWorkMetaMap: Record<string, WorkExtendedMeta> = {};
      if (rawWorkMetaMap) {
        for (const [wid, meta] of Object.entries(rawWorkMetaMap)) {
          if (publicWorkIds.has(wid)) {
            publicWorkMetaMap[wid] = meta;
          }
        }
      }

      const collectionGuests = !guestsResult.permissionDenied
        ? guestsResult.docs
            .map((d) => mapCafeGuestFromDoc(d.data()))
            .filter((g): g is CafeGuestCharacter => g !== null)
        : [];
      const resolvedPublicGuests = !guestsResult.permissionDenied
        ? stripPrivateGuests(collectionGuests)
        : stripPrivateGuests(rawSettingsPayload?.cafeGuests);

      const siteSettings: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...(rawSettingsPayload ?? {}),
        navMenuItems: normalizeNavMenuItems(rawSettingsPayload?.navMenuItems),
        menuSortMode: normalizeWorkSortMode(rawSettingsPayload?.menuSortMode),
        seriesCatalog: rawSeriesCatalog?.filter((s) => s.isPublic !== false),
        pairingMenuCatalog: rawPairingMenuCatalog.filter((m) => m.isPublic !== false),
        workMetaMap: publicWorkMetaMap,
        cafeGuests: resolvedPublicGuests,
        guestDragEnabled: rawSettingsPayload?.guestDragEnabled !== false,
        activeEventTag: sanitizeDecorEventTag(rawSettingsPayload?.activeEventTag) ?? '',
        spatialLayout: sanitizeSpatialLayout(rawSettingsPayload?.spatialLayout),
      };
      const cafeDecor = !decorResult.permissionDenied
        ? stripPrivateDecorPlacements(
            decorResult.docs.map((d) => mapCafeDecorFromDoc(d.data()))
          )
        : [];
      const roasting = roastingSnap.docs
        .map((d) => mapRoastingFromDoc(d.data()))
        .filter((r) => r.isPublic !== false)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const notes = sortNotesForDisplay(
        notesSnap.docs
          .map((d) => mapNoteFromDoc(d.data()))
          .filter((n) => n.isPublic !== false)
      );
      const receipts = receiptsSnap.docs
        .map((d) => mapReceiptFromDoc(d.data()))
        .filter((r) => r.isPublic !== false)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const notices = noticesSnap.docs
        .map((d) => mapNoticeFromDoc(d.data()))
        .filter((n) => n.isPublic !== false)
        .sort(
          (a, b) =>
            Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
            (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
        );
      const radioTracks = radioSnap.docs
        .map((d) => mapRadioTrackFromDoc(d.data()))
        .filter((t) => t.isPublic !== false)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

      const scrapbookCategories =
        !scrapbookCatsResult.permissionDenied && scrapbookCatsResult.docs.length > 0
          ? scrapbookCatsResult.docs
              .map((d) => mapScrapbookCategoryFromDoc(d.data()))
              .filter((c) => c.isVisible !== false)
              .sort((a, b) => a.sortOrder - b.sortOrder)
          : DEFAULT_SCRAPBOOK_CATEGORIES;

      const scrapbookPosts = !scrapbookPostsResult.permissionDenied
        ? sortScrapbookPosts(
            scrapbookPostsResult.docs
              .map((d) => mapScrapbookPostFromDoc(d.data()))
              .filter((p) => p.status === 'published'),
            'latest'
          )
        : [];

      const resolved: PublicCafeSnapshot = {
        fromFirestore: true,
        brand,
        environment,
        siteSettings,
        assets: mergeAssetsWithOverrides(assetOverrides),
        cafeDecor,
        works: hasSeededBrand ? works : works.length > 0 ? works : fallbackSnapshot.works,
        roasting: hasSeededBrand ? roasting : roasting.length > 0 ? roasting : fallbackSnapshot.roasting,
        notes: hasSeededBrand ? notes : notes.length > 0 ? notes : fallbackSnapshot.notes,
        receipts: hasSeededBrand ? receipts : receipts.length > 0 ? receipts : fallbackSnapshot.receipts,
        notices: hasSeededBrand ? notices : notices.length > 0 ? notices : fallbackSnapshot.notices,
        radioTracks: hasSeededBrand
          ? radioTracks
          : radioTracks.length > 0
            ? radioTracks
            : fallbackSnapshot.radioTracks,
        scrapbookCategories,
        scrapbookPosts,
        cachedAtMs: now,
      };

      memoryPublicCache = resolved;
      try {
        sessionStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(resolved));
      } catch {
        // ignore quota errors
      }
      return resolved;
    } catch (error) {
      console.warn('Public Firestore fetch fallback:', error);
      memoryPublicCache = fallbackSnapshot;
      return fallbackSnapshot;
    }
  },

  /**
   * One-time safe migration from mockCatalog.ts + ost_all_11.json.
   * NEVER duplicates or overwrites existing Firestore records edited by the admin.
   */
  async migrateInitialDataSafely(adminUid: string): Promise<{
    alreadySeeded: boolean;
    migratedCount: number;
  }> {
    const metaRef = doc(db, 'meta', 'migration');
    try {
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists() && metaSnap.data()?.seeded === true) {
        return {alreadySeeded: true, migratedCount: 0};
      }

      // Check across collections so existing manual/admin data is NEVER overwritten
      const [
        existingBrand,
        existingEnv,
        existingSettings,
        existingWorks,
        existingRoasting,
        existingNotes,
        existingReceipts,
        existingNotices,
        existingRadio,
      ] = await Promise.all([
        getDoc(doc(db, 'public_config', 'brand')),
        getDoc(doc(db, 'public_config', 'environment')),
        getDoc(doc(db, 'public_config', 'site_settings')),
        getCountFromServer(collection(db, 'works')),
        getCountFromServer(collection(db, 'roasting')),
        getCountFromServer(collection(db, 'notes')),
        getCountFromServer(collection(db, 'receipts')),
        getCountFromServer(collection(db, 'notices')),
        getCountFromServer(collection(db, 'radio_tracks')),
      ]);

      const hasExistingContent =
        existingBrand.exists() ||
        existingEnv.exists() ||
        existingSettings.exists() ||
        existingWorks.data().count > 0 ||
        existingRoasting.data().count > 0 ||
        existingNotes.data().count > 0 ||
        existingReceipts.data().count > 0 ||
        existingNotices.data().count > 0 ||
        existingRadio.data().count > 0;

      if (hasExistingContent) {
        await setDoc(metaRef, {
          seeded: true,
          version: 1,
          seededByUid: adminUid,
          seededAt: serverTimestamp(),
        });
        return {alreadySeeded: true, migratedCount: 0};
      }

      const ostTracks = await contentService.loadOstTracks().catch(() => [] as RadioTrack[]);
      const candidateWrites: Array<{ref: ReturnType<typeof doc>; data: Record<string, unknown>}> = [
        {
          ref: doc(db, 'public_config', 'brand'),
          data: {
            configType: 'brand',
            payload: {
              ...BRAND_CONFIG,
              faviconUrl: CAFE_ASSETS.brandLogo?.src || '',
              profileBio:
                'AI 캐릭터챗과 스토리챗을 빚는 1인 창작 스튜디오 UNMIND COFFEE입니다.',
              socialLinks: [
                {id: 'soc-crack', label: 'CRACK', url: BRAND_CONFIG.platformUrl},
              ],
            },
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        },
        {
          ref: doc(db, 'public_config', 'environment'),
          data: {
            configType: 'environment',
            payload: DEFAULT_ENVIRONMENT_CONFIG,
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        },
        {
          ref: doc(db, 'public_config', 'site_settings'),
          data: {
            configType: 'site_settings',
            payload: DEFAULT_SITE_SETTINGS,
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        },
        {
          ref: doc(db, 'public_config', 'assets_registry'),
          data: {
            configType: 'assets_registry',
            payload: {overrides: {}},
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        },
        {
          ref: doc(db, 'private_config', 'letter_policy'),
          data: {
            ...DEFAULT_LETTER_POLICY,
            updatedAt: serverTimestamp(),
          },
        },
        ...PREVIEW_WORKS.map((w, idx) => ({
          ref: doc(db, 'works', w.id),
          data: {
            ...buildWorkPayload(
              {
                ...w,
                thumbnailUrl: CAFE_ASSETS[w.coverAssetKey]?.src ?? '',
                isPublic: true,
                sortOrder: idx + 1,
              },
              w.id
            ),
            createdAt: serverTimestamp(),
          },
        })),
        ...PREVIEW_ROASTING.map((r, idx) => ({
          ref: doc(db, 'roasting', r.id),
          data: {
            ...buildRoastingPayload({...r, isPublic: true, sortOrder: idx + 1}, r.id),
            createdAt: serverTimestamp(),
          },
        })),
        ...PREVIEW_NOTES.map((n, idx) => ({
          ref: doc(db, 'notes', n.id),
          data: {
            ...buildNotePayload({...n, isPublic: true, sortOrder: idx + 1}, n.id),
            createdAt: serverTimestamp(),
          },
        })),
        ...PREVIEW_RECEIPTS.map((rcpt, idx) => ({
          ref: doc(db, 'receipts', rcpt.id),
          data: {
            ...buildReceiptPayload({...rcpt, isPublic: true, sortOrder: idx + 1}, rcpt.id),
            createdAt: serverTimestamp(),
          },
        })),
        ...PREVIEW_NOTICES.map((not, idx) => ({
          ref: doc(db, 'notices', not.id),
          data: {
            ...buildNoticePayload(
              {
                ...not,
                authorName: 'UNMIND BARISTA',
                isVisitorPost: false,
                isPublic: true,
                sortOrder: idx + 1,
              },
              not.id
            ),
            createdAt: serverTimestamp(),
          },
        })),
        ...ostTracks.map((trk, idx) => ({
          ref: doc(db, 'radio_tracks', trk.id),
          data: {
            ...buildRadioTrackPayload(
              {
                ...trk,
                workId: trk.project === 'LA TRINITÀ' ? 'la-trinita' : '',
                artist: trk.character,
                isPublic: true,
                sortOrder: idx + 1,
              },
              trk.id
            ),
            createdAt: serverTimestamp(),
          },
        })),
      ];

      // Per-document existence check: guarantee zero overwrites even on partial DBs
      const existingSnaps = await Promise.all(candidateWrites.map((w) => getDoc(w.ref)));
      const batch = writeBatch(db);
      let count = 0;

      candidateWrites.forEach((item, idx) => {
        if (!existingSnaps[idx].exists()) {
          batch.set(item.ref, item.data);
          count++;
        }
      });

      const logId = makeSafeDocId('audit');
      batch.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: adminUid,
        action: 'INITIAL_MIGRATION',
        targetType: 'system',
        targetTitle: `초기 데이터 ${count}건 안전 마이그레이션`,
        createdAt: serverTimestamp(),
      });

      batch.set(metaRef, {
        seeded: true,
        version: 1,
        seededByUid: adminUid,
        seededAt: serverTimestamp(),
      });

      await batch.commit();
      invalidatePublicCache();
      return {alreadySeeded: false, migratedCount: count};
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'meta/migration');
    }
  },

  async appendAuditLog(action: string, targetType: string, targetTitle: string): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const id = makeSafeDocId('audit');
    try {
      await setDoc(doc(db, 'audit_logs', id), {
        id,
        actorUid: uid,
        action: sanitizeText(action, 48),
        targetType: sanitizeText(targetType, 48),
        targetTitle: sanitizeText(targetTitle, 160),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('Audit log write skipped:', error);
    }
  },

  async loadAdminBundle(): Promise<{
    brand: SiteBrandConfig;
    environment: CafeEnvironmentConfig;
    siteSettings: SiteSettingsConfig;
    assetOverrides: Record<string, string>;
    letterPolicy: LetterPolicyConfig;
    works: WorkItem[];
    roasting: RoastingProject[];
    notes: BaristaNote[];
    receipts: ReceiptEntry[];
    notices: NoticeItem[];
    radioTracks: RadioTrack[];
    pixelCollection: PixelCollectionItem[];
    cafeDecor: CafeDecorPlacement[];
    scrapbookCategories: ScrapbookCategoryItem[];
    scrapbookPosts: ScrapbookPost[];
    rulesStatus: {
      pixelCollectionReady: boolean;
      cafeDecorReady: boolean;
      cafeGuestsReady: boolean;
      scrapbookReady: boolean;
    };
    legacySecuritySync: LegacySecuritySyncStatus;
    auditLogs: AuditLogEntry[];
    unreadLettersCount: number;
    recentLetters: AdminLetterItem[];
    seeded: boolean;
  }> {
    try {
      const [
        brandSnap,
        envSnap,
        settingsSnap,
        catalogMetaSnap,
        assetsSnap,
        policySnap,
        metaSnap,
        worksSnap,
        roastingSnap,
        notesSnap,
        receiptsSnap,
        noticesSnap,
        radioSnap,
        pixelCollectionResult,
        cafeDecorResult,
        cafeGuestsResult,
        scrapbookCatsResult,
        scrapbookPostsResult,
        auditSnap,
        unreadCountSnap,
        recentLettersSnap,
      ] = await Promise.all([
        getDoc(doc(db, 'public_config', 'brand')),
        getDoc(doc(db, 'public_config', 'environment')),
        getDoc(doc(db, 'public_config', 'site_settings')),
        getDoc(doc(db, 'private_config', 'catalog_meta')),
        getDoc(doc(db, 'public_config', 'assets_registry')),
        getDoc(doc(db, 'private_config', 'letter_policy')),
        getDoc(doc(db, 'meta', 'migration')),
        getDocs(query(collection(db, 'works'), orderBy('sortOrder', 'asc'), limit(150))),
        getDocs(query(collection(db, 'roasting'), orderBy('sortOrder', 'asc'), limit(50))),
        getDocs(query(collection(db, 'notes'), orderBy('sortOrder', 'asc'), limit(50))),
        getDocs(query(collection(db, 'receipts'), orderBy('sortOrder', 'asc'), limit(50))),
        getDocs(query(collection(db, 'notices'), orderBy('sortOrder', 'asc'), limit(100))),
        getDocs(query(collection(db, 'radio_tracks'), orderBy('sortOrder', 'asc'), limit(100))),
        safeListDocs(query(collection(db, 'pixel_collection'), limit(300))),
        safeListDocs(query(collection(db, 'cafe_decor'), limit(200))),
        safeListDocs(query(collection(db, 'cafe_guests'), limit(100))),
        safeListDocs(query(collection(db, 'scrapbook_categories'), limit(50))),
        safeListDocs(query(collection(db, 'scrapbook_posts'), limit(200))),
        getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(12))),
        getCountFromServer(query(collection(db, 'letters'), where('status', '==', 'unread'))),
        getDocs(query(collection(db, 'letters'), orderBy('createdAt', 'desc'), limit(8))),
      ]);

      const rawSettingsPayload = settingsSnap.exists()
        ? (settingsSnap.data()?.payload as Partial<SiteSettingsConfig>)
        : undefined;
      const rawCatalogMetaPayload = catalogMetaSnap.exists()
        ? (catalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>)
        : undefined;

      const resolvedSeriesCatalog =
        Array.isArray(rawCatalogMetaPayload?.seriesCatalog)
          ? sanitizeSeriesCatalog(rawCatalogMetaPayload.seriesCatalog)
          : Array.isArray(rawSettingsPayload?.seriesCatalog)
            ? sanitizeSeriesCatalog(rawSettingsPayload.seriesCatalog)
            : undefined;
      const resolvedPairingMenuCatalog =
        Array.isArray(rawCatalogMetaPayload?.pairingMenuCatalog)
          ? sanitizePairingMenuCatalog(rawCatalogMetaPayload.pairingMenuCatalog)
          : Array.isArray(rawSettingsPayload?.pairingMenuCatalog)
            ? sanitizePairingMenuCatalog(rawSettingsPayload.pairingMenuCatalog)
            : [];
      const resolvedWorkMetaMap: Record<string, WorkExtendedMeta> = {
        ...(rawSettingsPayload?.workMetaMap ?? {}),
        ...(rawCatalogMetaPayload?.workMetaMap ?? {}),
      };
      const cafeGuestsMigrated = Boolean(
        rawCatalogMetaPayload?.cafeGuestsMigrated || rawSettingsPayload?.cafeGuestsMigrated
      );

      const collectionCafeGuests = !cafeGuestsResult.permissionDenied
        ? cafeGuestsResult.docs
            .map((d) => mapCafeGuestFromDoc(d.data()))
            .filter((g): g is CafeGuestCharacter => g !== null)
        : [];
      const fallbackSettingsGuests = Array.isArray(rawSettingsPayload?.cafeGuests)
        ? sanitizeCafeGuests(rawSettingsPayload.cafeGuests)
        : [];
      const resolvedCafeGuests = !cafeGuestsResult.permissionDenied
        ? collectionCafeGuests.length > 0 || cafeGuestsMigrated
          ? sanitizeCafeGuests(collectionCafeGuests)
          : fallbackSettingsGuests
        : fallbackSettingsGuests;

      const worksVisibilityMap = new Map<string, boolean>();
      worksSnap.docs.forEach((d) => {
        worksVisibilityMap.set(d.id, d.data()?.isPublic !== false);
      });
      const rawSettingsMetaMap = rawSettingsPayload?.workMetaMap ?? {};
      const hiddenWorkMetaInPublicDoc = Object.keys(rawSettingsMetaMap).filter(
        (wid) => worksVisibilityMap.get(wid) !== true
      ).length;
      const hiddenPairingItemsInPublicDoc = Array.isArray(rawSettingsPayload?.pairingMenuCatalog)
        ? rawSettingsPayload.pairingMenuCatalog.filter((m) => m && m.isPublic === false).length
        : 0;
      const hiddenSeriesInPublicDoc = Array.isArray(rawSettingsPayload?.seriesCatalog)
        ? rawSettingsPayload.seriesCatalog.filter((s) => s && s.isPublic === false).length
        : 0;
      const legacyGuestsInPublicDoc = Array.isArray(rawSettingsPayload?.cafeGuests)
        ? rawSettingsPayload.cafeGuests.length
        : 0;
      const hiddenGuestsInPublicDoc = Array.isArray(rawSettingsPayload?.cafeGuests)
        ? rawSettingsPayload.cafeGuests.filter((g) => g && g.isVisible === false).length
        : 0;
      const legacySecuritySync: LegacySecuritySyncStatus = {
        needsSync:
          legacyGuestsInPublicDoc > 0 ||
          hiddenGuestsInPublicDoc > 0 ||
          hiddenWorkMetaInPublicDoc > 0 ||
          hiddenPairingItemsInPublicDoc > 0 ||
          hiddenSeriesInPublicDoc > 0,
        legacyGuestsInPublicDoc,
        hiddenGuestsInPublicDoc,
        hiddenWorkMetaInPublicDoc,
        hiddenPairingItemsInPublicDoc,
        hiddenSeriesInPublicDoc,
      };

      const siteSettings: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...(rawSettingsPayload ?? {}),
        navMenuItems: normalizeNavMenuItems(rawSettingsPayload?.navMenuItems),
        menuSortMode: normalizeWorkSortMode(rawSettingsPayload?.menuSortMode),
        seriesCatalog: resolvedSeriesCatalog,
        pairingMenuCatalog: resolvedPairingMenuCatalog,
        workMetaMap: resolvedWorkMetaMap,
        cafeGuests: resolvedCafeGuests,
        cafeGuestsMigrated,
        guestDragEnabled: rawSettingsPayload?.guestDragEnabled !== false,
        activeEventTag: sanitizeDecorEventTag(rawSettingsPayload?.activeEventTag) ?? '',
        spatialLayout: sanitizeSpatialLayout(rawSettingsPayload?.spatialLayout),
      };

      const pixelCollection = pixelCollectionResult.docs
        .map((d) => mapPixelCollectionFromDoc(d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko'));

      const cafeDecor = cafeDecorResult.docs
        .map((d) => mapCafeDecorFromDoc(d.data()))
        .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);

      return {
        brand: brandSnap.exists()
          ? ({...BRAND_CONFIG, ...(brandSnap.data()?.payload as Partial<SiteBrandConfig>)} as SiteBrandConfig)
          : BRAND_CONFIG,
        environment: envSnap.exists()
          ? ({
              ...DEFAULT_ENVIRONMENT_CONFIG,
              ...(envSnap.data()?.payload as Partial<CafeEnvironmentConfig>),
            } as CafeEnvironmentConfig)
          : DEFAULT_ENVIRONMENT_CONFIG,
        siteSettings,
        assetOverrides: assetsSnap.exists()
          ? ((assetsSnap.data()?.payload?.overrides as Record<string, string>) || {})
          : {},
        letterPolicy: policySnap.exists()
          ? ({
              ...DEFAULT_LETTER_POLICY,
              ...(policySnap.data() as Partial<LetterPolicyConfig>),
            } as LetterPolicyConfig)
          : DEFAULT_LETTER_POLICY,
        works: worksSnap.docs.map((d) =>
          mapWorkFromDoc(d.data(), resolvedWorkMetaMap, resolvedSeriesCatalog)
        ),
        roasting: roastingSnap.docs.map((d) => mapRoastingFromDoc(d.data())),
        notes: sortNotesForDisplay(notesSnap.docs.map((d) => mapNoteFromDoc(d.data()))),
        receipts: receiptsSnap.docs.map((d) => mapReceiptFromDoc(d.data())),
        notices: noticesSnap.docs
          .map((d) => mapNoticeFromDoc(d.data()))
          .sort(
            (a, b) =>
              Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
              (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
          ),
        radioTracks: radioSnap.docs.map((d) => mapRadioTrackFromDoc(d.data())),
        pixelCollection,
        cafeDecor,
        scrapbookCategories:
          !scrapbookCatsResult.permissionDenied && scrapbookCatsResult.docs.length > 0
            ? scrapbookCatsResult.docs
                .map((d) => mapScrapbookCategoryFromDoc(d.data()))
                .sort((a, b) => a.sortOrder - b.sortOrder)
            : DEFAULT_SCRAPBOOK_CATEGORIES,
        scrapbookPosts: !scrapbookPostsResult.permissionDenied
          ? sortScrapbookPosts(
              scrapbookPostsResult.docs.map((d) => mapScrapbookPostFromDoc(d.data())),
              'latest'
            )
          : [],
        rulesStatus: {
          pixelCollectionReady: !pixelCollectionResult.permissionDenied,
          cafeDecorReady: !cafeDecorResult.permissionDenied,
          cafeGuestsReady: !cafeGuestsResult.permissionDenied,
          scrapbookReady: !scrapbookPostsResult.permissionDenied && !scrapbookCatsResult.permissionDenied,
        },
        legacySecuritySync,
        auditLogs: auditSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id),
            actorUid: String(data.actorUid ?? ''),
            action: String(data.action ?? ''),
            targetType: String(data.targetType ?? ''),
            targetTitle: String(data.targetTitle ?? ''),
            createdAtMs: toMillis(data.createdAt),
          };
        }),
        unreadLettersCount: unreadCountSnap.data().count,
        recentLetters: recentLettersSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id),
            nickname: String(data.nickname ?? '익명의 손님'),
            topic: String(data.topic ?? ''),
            message: String(data.message ?? ''),
            status: (data.status as LetterStatus) || 'unread',
            isStarred: Boolean(data.isStarred),
            senderHash: data.senderHash ? String(data.senderHash) : undefined,
            source: (data.source as AdminLetterItem['source']) || 'server-api',
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        }),
        seeded: metaSnap.exists() && Boolean(metaSnap.data()?.seeded),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'admin_bundle');
    }
  },

  async savePublicConfig(
    docId: 'brand' | 'environment' | 'site_settings' | 'assets_registry',
    payload: Record<string, unknown>,
    auditLabel: string
  ): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const ref = doc(db, 'public_config', docId);
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');
    let opPath = `public_config/${docId}`;
    try {
      let worksVisibilityMap = new Map<string, boolean>();
      if (docId === 'site_settings') {
        opPath = 'works';
        worksVisibilityMap = await fetchWorksVisibilityMap();
        opPath = 'public_config/site_settings (+ private_config/catalog_meta)';
      }

      await runTransaction(db, async (tx) => {
        const existing = await tx.get(ref);
        if (docId !== 'site_settings') {
          const nextPayload = sanitizeFirestoreValue({...payload});
          if (existing.exists()) {
            tx.update(ref, {
              payload: nextPayload,
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(ref, {
              configType: docId,
              payload: nextPayload,
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
          }
          return;
        }

        const existingCatalogMetaSnap = await tx.get(catalogMetaRef);
        const existingSettings = existing.exists()
          ? ((existing.data()?.payload as Partial<SiteSettingsConfig>) || {})
          : {};
        const existingCatalogMeta = existingCatalogMetaSnap.exists()
          ? ((existingCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) || {})
          : {};

        const incoming = payload as Partial<SiteSettingsConfig>;
        const fullSeriesCatalog = Object.prototype.hasOwnProperty.call(payload, 'seriesCatalog')
          ? Array.isArray(incoming.seriesCatalog)
            ? sanitizeSeriesCatalog(incoming.seriesCatalog)
            : undefined
          : Array.isArray(existingCatalogMeta.seriesCatalog)
            ? sanitizeSeriesCatalog(existingCatalogMeta.seriesCatalog)
            : Array.isArray(existingSettings.seriesCatalog)
              ? sanitizeSeriesCatalog(existingSettings.seriesCatalog)
              : undefined;

        const fullPairingCatalog = Object.prototype.hasOwnProperty.call(
          payload,
          'pairingMenuCatalog'
        )
          ? sanitizePairingMenuCatalog(incoming.pairingMenuCatalog)
          : sanitizePairingMenuCatalog(
              existingCatalogMeta.pairingMenuCatalog ?? existingSettings.pairingMenuCatalog
            );

        const fullWorkMetaMap: Record<string, WorkExtendedMeta> = Object.prototype.hasOwnProperty.call(
          payload,
          'workMetaMap'
        )
          ? {...(incoming.workMetaMap ?? {})}
          : {
              ...(existingSettings.workMetaMap ?? {}),
              ...(existingCatalogMeta.workMetaMap ?? {}),
            };

        const cafeGuestsMigrated = Boolean(
          incoming.cafeGuestsMigrated ??
            existingCatalogMeta.cafeGuestsMigrated ??
            existingSettings.cafeGuestsMigrated
        );

        const publicDocGuests = Object.prototype.hasOwnProperty.call(payload, 'cafeGuests')
          ? sanitizeCafeGuests(incoming.cafeGuests)
          : sanitizeCafeGuests(existingSettings.cafeGuests);

        const baseSettings: Record<string, unknown> = {
          ...DEFAULT_SITE_SETTINGS,
          ...existingSettings,
          ...payload,
          menuSortMode: normalizeWorkSortMode(
            incoming.menuSortMode ?? existingSettings.menuSortMode
          ),
          guestDragEnabled:
            incoming.guestDragEnabled !== undefined
              ? Boolean(incoming.guestDragEnabled)
              : existingSettings.guestDragEnabled !== false,
        };

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings,
          fullSeriesCatalog,
          fullPairingCatalog,
          fullWorkMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated,
          publicDocGuests,
        });

        if (existingCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (existing.exists()) {
          tx.update(ref, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(ref, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });
      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_CONFIG', docId, auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, opPath);
    }
  },

  async saveWork(work: WorkItem, isNewRecord: boolean): Promise<void> {
    return this.saveWorkWithMeta(work, isNewRecord, {stampSiteEdited: false});
  },

  async saveWorkWithMeta(
    work: WorkItem,
    isNewRecord: boolean,
    options?: {stampSiteEdited?: boolean}
  ): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const id = work.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('work');
    const workRef = doc(db, 'works', id);
    const settingsRef = doc(db, 'public_config', 'site_settings');
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');

    let opPath = `works/${id}`;
    try {
      const worksVisibilityMap = await fetchWorksVisibilityMap(
        new Map([[id, work.isPublic !== false]])
      );
      opPath = `works/${id} (+ public_config/site_settings, private_config/catalog_meta)`;
      let savedTitle = '';
      await runTransaction(db, async (tx) => {
        const [existingWork, existingSettingsSnap, existingCatalogMetaSnap] = await Promise.all([
          tx.get(workRef),
          tx.get(settingsRef),
          tx.get(catalogMetaRef),
        ]);

        const rawSettings = existingSettingsSnap.exists()
          ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};
        const rawCatalogMeta = existingCatalogMetaSnap.exists()
          ? ((existingCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};

        const existingSeries = Array.isArray(rawCatalogMeta.seriesCatalog)
          ? sanitizeSeriesCatalog(rawCatalogMeta.seriesCatalog)
          : Array.isArray(rawSettings.seriesCatalog)
            ? sanitizeSeriesCatalog(rawSettings.seriesCatalog)
            : undefined;
        const existingPairingCatalog = Array.isArray(rawCatalogMeta.pairingMenuCatalog)
          ? sanitizePairingMenuCatalog(rawCatalogMeta.pairingMenuCatalog)
          : Array.isArray(rawSettings.pairingMenuCatalog)
            ? sanitizePairingMenuCatalog(rawSettings.pairingMenuCatalog)
            : [];
        const existingMetaMap: Record<string, WorkExtendedMeta> = {
          ...(rawSettings.workMetaMap ?? {}),
          ...(rawCatalogMeta.workMetaMap ?? {}),
        };

        const matchedSeries =
          work.seriesId && existingSeries
            ? existingSeries.find((s) => s.id === work.seriesId)
            : undefined;
        const matchedDrink =
          work.pairingDrinkMode === 'catalog' && work.pairingDrinkId
            ? existingPairingCatalog.find((m) => m.id === work.pairingDrinkId)
            : undefined;
        const matchedDessert =
          work.pairingDessertMode === 'catalog' && work.pairingDessertId
            ? existingPairingCatalog.find((m) => m.id === work.pairingDessertId)
            : undefined;

        const resolvedWork: WorkItem = {
          ...work,
          id,
          seriesId:
            work.seriesId ??
            (work.seriesName?.trim() ? makeDeterministicSeriesId(work.seriesName) : ''),
          seriesName: matchedSeries ? matchedSeries.name : work.seriesName ?? '',
          pairingDrinkName: matchedDrink
            ? matchedDrink.name
            : work.pairingDrinkMode === 'catalog'
              ? work.pairingDrinkName ?? ''
              : '',
          pairingDessertName: matchedDessert
            ? matchedDessert.name
            : work.pairingDessertMode === 'catalog'
              ? work.pairingDessertName ?? ''
              : '',
          siteEditedAt: options?.stampSiteEdited ? getKstTodayDotDate() : work.siteEditedAt ?? '',
        };

        const basePayload = sanitizeFirestoreValue(buildWorkPayload(resolvedWork, id));
        savedTitle = basePayload.title;
        existingMetaMap[id] = buildWorkExtendedMeta(resolvedWork);

        const cafeGuestsMigrated = Boolean(
          rawCatalogMeta.cafeGuestsMigrated || rawSettings.cafeGuestsMigrated
        );

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings: rawSettings as Record<string, unknown>,
          fullSeriesCatalog: existingSeries,
          fullPairingCatalog: existingPairingCatalog,
          fullWorkMetaMap: existingMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated,
          publicDocGuests: sanitizeCafeGuests(rawSettings.cafeGuests),
        });

        if (!existingWork.exists()) {
          tx.set(workRef, {...basePayload, createdAt: serverTimestamp()});
        } else {
          tx.update(workRef, basePayload);
        }

        if (existingCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (existingSettingsSnap.exists()) {
          tx.update(settingsRef, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });

      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_WORK' : 'UPDATE_WORK',
        'works',
        savedTitle || work.title
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, opPath);
    }
  },

  async reorderWorksManualBatch(
    updates: Array<{id: string; sortOrder: number}>,
    auditLabel = '작품 수동 정렬 순서 변경'
  ): Promise<void> {
    if (updates.length === 0) return;
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const dedupMap = new Map<string, number>();
    updates.forEach((u) => {
      const cleanId = u.id.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId) return;
      dedupMap.set(cleanId, Number.isFinite(u.sortOrder) ? Math.trunc(u.sortOrder) : 0);
    });
    const cleanUpdates = Array.from(dedupMap.entries()).map(([id, sortOrder]) => ({id, sortOrder}));
    if (cleanUpdates.length === 0) return;

    try {
      await runTransaction(db, async (tx) => {
        const refs = cleanUpdates.map((u) => doc(db, 'works', u.id));
        const snaps = await Promise.all(refs.map((r) => tx.get(r)));
        cleanUpdates.forEach((u, idx) => {
          if (!snaps[idx].exists()) return;
          tx.update(refs[idx], {
            sortOrder: u.sortOrder,
            updatedAt: serverTimestamp(),
          });
        });
      });
      invalidatePublicCache();
      await this.appendAuditLog('REORDER_WORKS', 'works', auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'works');
    }
  },

  async saveMenuAndSeriesState(params: {
    seriesCatalog?: WorkSeriesItem[];
    menuSortMode?: WorkSortMode;
    workUpdates?: WorkItem[];
    auditLabel: string;
  }): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const settingsRef = doc(db, 'public_config', 'site_settings');
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');
    const sanitizedWorkUpdates = (params.workUpdates ?? [])
      .map((w) => {
        const id = w.id.replace(/[^a-zA-Z0-9_-]/g, '');
        return id ? {id, work: w, ref: doc(db, 'works', id)} : null;
      })
      .filter((entry): entry is {id: string; work: WorkItem; ref: ReturnType<typeof doc>} => entry !== null);

    let opPath = 'works';
    try {
      const visibilityOverrides = new Map<string, boolean>();
      sanitizedWorkUpdates.forEach((entry) => {
        visibilityOverrides.set(entry.id, entry.work.isPublic !== false);
      });
      const worksVisibilityMap = await fetchWorksVisibilityMap(visibilityOverrides);
      opPath = 'public_config/site_settings (+ private_config/catalog_meta)';

      await runTransaction(db, async (tx) => {
        const [existingSettingsSnap, existingCatalogMetaSnap, ...existingWorkSnaps] =
          await Promise.all([
            tx.get(settingsRef),
            tx.get(catalogMetaRef),
            ...sanitizedWorkUpdates.map((entry) => tx.get(entry.ref)),
          ]);

        const rawSettings = existingSettingsSnap.exists()
          ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};
        const rawCatalogMeta = existingCatalogMetaSnap.exists()
          ? ((existingCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};

        const nextMetaMap: Record<string, WorkExtendedMeta> = {
          ...(rawSettings.workMetaMap ?? {}),
          ...(rawCatalogMeta.workMetaMap ?? {}),
        };

        sanitizedWorkUpdates.forEach((entry, idx) => {
          const snap = existingWorkSnaps[idx];
          const payload = sanitizeFirestoreValue(buildWorkPayload(entry.work, entry.id));
          nextMetaMap[entry.id] = buildWorkExtendedMeta(entry.work);
          if (snap.exists()) {
            tx.update(entry.ref, payload);
          } else {
            tx.set(entry.ref, {...payload, createdAt: serverTimestamp()});
          }
        });

        const resolvedSeriesCatalog =
          params.seriesCatalog !== undefined
            ? sanitizeSeriesCatalog(params.seriesCatalog)
            : Array.isArray(rawCatalogMeta.seriesCatalog)
              ? sanitizeSeriesCatalog(rawCatalogMeta.seriesCatalog)
              : Array.isArray(rawSettings.seriesCatalog)
                ? sanitizeSeriesCatalog(rawSettings.seriesCatalog)
                : undefined;

        const fullPairingCatalog = Array.isArray(rawCatalogMeta.pairingMenuCatalog)
          ? sanitizePairingMenuCatalog(rawCatalogMeta.pairingMenuCatalog)
          : Array.isArray(rawSettings.pairingMenuCatalog)
            ? sanitizePairingMenuCatalog(rawSettings.pairingMenuCatalog)
            : [];

        const cafeGuestsMigrated = Boolean(
          rawCatalogMeta.cafeGuestsMigrated || rawSettings.cafeGuestsMigrated
        );

        const baseSettings: Record<string, unknown> = {
          ...DEFAULT_SITE_SETTINGS,
          ...rawSettings,
          ...(params.menuSortMode !== undefined
            ? {menuSortMode: normalizeWorkSortMode(params.menuSortMode)}
            : {}),
        };

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings,
          fullSeriesCatalog: resolvedSeriesCatalog,
          fullPairingCatalog,
          fullWorkMetaMap: nextMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated,
          publicDocGuests: sanitizeCafeGuests(rawSettings.cafeGuests),
        });

        if (existingCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (existingSettingsSnap.exists()) {
          tx.update(settingsRef, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });

      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_MENU_CATALOG', 'site_settings', params.auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, opPath);
    }
  },

  async savePairingMenuState(params: {
    pairingMenuCatalog: PairingMenuItem[];
    auditLabel: string;
  }): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const settingsRef = doc(db, 'public_config', 'site_settings');
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');
    const nextCatalog = sanitizePairingMenuCatalog(params.pairingMenuCatalog);
    const catalogById = new Map(nextCatalog.map((item) => [item.id, item]));

    let opPath = 'works';
    try {
      const worksVisibilityMap = await fetchWorksVisibilityMap();
      opPath = 'public_config/site_settings (+ private_config/catalog_meta)';
      await runTransaction(db, async (tx) => {
        const [existingSettingsSnap, existingCatalogMetaSnap] = await Promise.all([
          tx.get(settingsRef),
          tx.get(catalogMetaRef),
        ]);
        const rawSettings = existingSettingsSnap.exists()
          ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};
        const rawCatalogMeta = existingCatalogMetaSnap.exists()
          ? ((existingCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};

        const prevCatalog = sanitizePairingMenuCatalog(
          rawCatalogMeta.pairingMenuCatalog ?? rawSettings.pairingMenuCatalog
        );
        const prevById = new Map(prevCatalog.map((item) => [item.id, item]));
        const nextMetaMap: Record<string, WorkExtendedMeta> = {
          ...(rawSettings.workMetaMap ?? {}),
          ...(rawCatalogMeta.workMetaMap ?? {}),
        };

        const workDrinkChanges = new Map<string, string>();

        for (const [workId, rawMeta] of Object.entries(nextMetaMap)) {
          if (!rawMeta || typeof rawMeta !== 'object') continue;
          const updatedMeta: WorkExtendedMeta = {...rawMeta};
          let metaChanged = false;

          if (updatedMeta.pairingDrinkMode === 'catalog' && updatedMeta.pairingDrinkId) {
            const matched = catalogById.get(updatedMeta.pairingDrinkId);
            if (matched) {
              if (updatedMeta.pairingDrinkName !== matched.name) {
                updatedMeta.pairingDrinkName = matched.name;
                metaChanged = true;
                workDrinkChanges.set(workId, matched.name);
              }
            } else {
              const prevItem = prevById.get(updatedMeta.pairingDrinkId);
              const fallbackName = sanitizeText(
                updatedMeta.pairingDrinkName || prevItem?.name || '',
                160
              );
              updatedMeta.pairingDrinkId = '';
              if (fallbackName) {
                updatedMeta.pairingDrinkMode = 'custom';
                updatedMeta.pairingDrinkCustom = fallbackName;
                updatedMeta.pairingDrinkName = fallbackName;
                workDrinkChanges.set(workId, fallbackName);
              } else {
                updatedMeta.pairingDrinkMode = 'unset';
                updatedMeta.pairingDrinkCustom = '';
                updatedMeta.pairingDrinkName = '';
                workDrinkChanges.set(workId, '');
              }
              if (!updatedMeta.pairingImageUrl && prevItem?.imageUrl) {
                updatedMeta.pairingImageUrl = prevItem.imageUrl;
              }
              metaChanged = true;
            }
          }

          if (updatedMeta.pairingDessertMode === 'catalog' && updatedMeta.pairingDessertId) {
            const matched = catalogById.get(updatedMeta.pairingDessertId);
            if (matched) {
              if (updatedMeta.pairingDessertName !== matched.name) {
                updatedMeta.pairingDessertName = matched.name;
                metaChanged = true;
              }
            } else {
              const prevItem = prevById.get(updatedMeta.pairingDessertId);
              const fallbackName = sanitizeText(
                updatedMeta.pairingDessertName || prevItem?.name || '',
                160
              );
              updatedMeta.pairingDessertId = '';
              if (fallbackName) {
                updatedMeta.pairingDessertMode = 'custom';
                updatedMeta.pairingDessertCustom = fallbackName;
                updatedMeta.pairingDessertName = fallbackName;
              } else {
                updatedMeta.pairingDessertMode = 'unset';
                updatedMeta.pairingDessertCustom = '';
                updatedMeta.pairingDessertName = '';
              }
              metaChanged = true;
            }
          }

          if (metaChanged) {
            nextMetaMap[workId] = sanitizeFirestoreValue(updatedMeta);
          }
        }

        // Read referencing works BEFORE performing writes (Firestore transaction rule)
        const workIdsToSync = Array.from(workDrinkChanges.keys()).filter((wid) =>
          Boolean(wid.replace(/[^a-zA-Z0-9_-]/g, ''))
        );
        const workSnaps = await Promise.all(
          workIdsToSync.map((wid) => tx.get(doc(db, 'works', wid)))
        );

        workIdsToSync.forEach((wid, idx) => {
          const snap = workSnaps[idx];
          if (!snap.exists()) return;
          tx.update(doc(db, 'works', wid), {
            pairingDrink: sanitizeText(workDrinkChanges.get(wid) ?? '', 200),
            updatedAt: serverTimestamp(),
          });
        });

        const fullSeriesCatalog = Array.isArray(rawCatalogMeta.seriesCatalog)
          ? sanitizeSeriesCatalog(rawCatalogMeta.seriesCatalog)
          : Array.isArray(rawSettings.seriesCatalog)
            ? sanitizeSeriesCatalog(rawSettings.seriesCatalog)
            : undefined;

        const cafeGuestsMigrated = Boolean(
          rawCatalogMeta.cafeGuestsMigrated || rawSettings.cafeGuestsMigrated
        );

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings: rawSettings as Record<string, unknown>,
          fullSeriesCatalog,
          fullPairingCatalog: nextCatalog,
          fullWorkMetaMap: nextMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated,
          publicDocGuests: sanitizeCafeGuests(rawSettings.cafeGuests),
        });

        if (existingCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (existingSettingsSnap.exists()) {
          tx.update(settingsRef, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });

      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_PAIRING_MENU', 'site_settings', params.auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, opPath);
    }
  },

  async saveCafeGuestsState(params: {
    cafeGuests: CafeGuestCharacter[];
    guestDragEnabled?: boolean;
    auditLabel: string;
  }): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const settingsRef = doc(db, 'public_config', 'site_settings');
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');
    const cleanGuests = sanitizeCafeGuests(params.cafeGuests);

    // Explicitly verify Base64 rejection before committing any docs
    params.cafeGuests.forEach((rawGuest) => {
      if (rawGuest.imageUrl && isDataOrBase64ImageUrl(rawGuest.imageUrl)) {
        throw new Error('Base64(data:) 이미지는 Firestore에 직접 저장할 수 없습니다.');
      }
    });

    // Determine whether cafe_guests rules are already provisioned; NEVER hide write permission/validation errors!
    const existingResult = await safeListDocs(query(collection(db, 'cafe_guests'), limit(150)));
    let syncedSeparatedCollection = false;

    if (!existingResult.permissionDenied) {
      try {
        const existingMap = new Map(existingResult.docs.map((d) => [d.id, d]));
        const nextIds = new Set(cleanGuests.map((g) => g.id));
        const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

        cleanGuests.forEach((guest) => {
          const guestRef = doc(db, 'cafe_guests', guest.id);
          const existingSnap = existingMap.get(guest.id);
          if (existingSnap) {
            const existingRaw = existingSnap.data();
            const existingMapped = mapCafeGuestFromDoc(existingRaw);
            if (
              existingMapped &&
              existingRaw.id === guest.id &&
              areCafeGuestsEqual(existingMapped, guest)
            ) {
              return;
            }
            const payload = buildCafeGuestDocPayload(guest, guest.id);
            ops.push((batch) => batch.update(guestRef, payload));
          } else {
            const payload = buildCafeGuestDocPayload(guest, guest.id);
            ops.push((batch) => batch.set(guestRef, {...payload, createdAt: serverTimestamp()}));
          }
        });
        existingResult.docs.forEach((snapDoc) => {
          if (!nextIds.has(snapDoc.id)) {
            ops.push((batch) => batch.delete(snapDoc.ref));
          }
        });

        for (let i = 0; i < ops.length; i += 400) {
          const batch = writeBatch(db);
          ops.slice(i, i + 400).forEach((apply) => apply(batch));
          await batch.commit();
        }
        syncedSeparatedCollection = true;
      } catch (writeErr) {
        handleFirestoreError(writeErr, OperationType.WRITE, 'cafe_guests');
      }
    }

    let opPath = 'works';
    try {
      const worksVisibilityMap = await fetchWorksVisibilityMap();
      opPath = 'public_config/site_settings (+ private_config/catalog_meta)';
      await runTransaction(db, async (tx) => {
        const [existingSettingsSnap, existingCatalogMetaSnap] = await Promise.all([
          tx.get(settingsRef),
          tx.get(catalogMetaRef),
        ]);
        const rawSettings = existingSettingsSnap.exists()
          ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};
        const rawCatalogMeta = existingCatalogMetaSnap.exists()
          ? ((existingCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};

        const fullSeriesCatalog = Array.isArray(rawCatalogMeta.seriesCatalog)
          ? sanitizeSeriesCatalog(rawCatalogMeta.seriesCatalog)
          : Array.isArray(rawSettings.seriesCatalog)
            ? sanitizeSeriesCatalog(rawSettings.seriesCatalog)
            : undefined;
        const fullPairingCatalog = Array.isArray(rawCatalogMeta.pairingMenuCatalog)
          ? sanitizePairingMenuCatalog(rawCatalogMeta.pairingMenuCatalog)
          : Array.isArray(rawSettings.pairingMenuCatalog)
            ? sanitizePairingMenuCatalog(rawSettings.pairingMenuCatalog)
            : [];
        const fullWorkMetaMap: Record<string, WorkExtendedMeta> = {
          ...(rawSettings.workMetaMap ?? {}),
          ...(rawCatalogMeta.workMetaMap ?? {}),
        };

        const cafeGuestsMigrated =
          syncedSeparatedCollection ||
          Boolean(rawCatalogMeta.cafeGuestsMigrated || rawSettings.cafeGuestsMigrated);

        const baseSettings: Record<string, unknown> = {
          ...DEFAULT_SITE_SETTINGS,
          ...rawSettings,
          guestDragEnabled:
            params.guestDragEnabled !== undefined
              ? Boolean(params.guestDragEnabled)
              : rawSettings.guestDragEnabled !== false,
        };

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings,
          fullSeriesCatalog,
          fullPairingCatalog,
          fullWorkMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated,
          publicDocGuests: syncedSeparatedCollection ? [] : cleanGuests,
        });

        if (existingCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (existingSettingsSnap.exists()) {
          tx.update(settingsRef, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });

      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_CAFE_GUESTS', 'cafe_guests', params.auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, opPath);
    }
  },

  /**
   * Idempotent migration & privacy scrub:
   * 1) Migrates any legacy `site_settings.payload.cafeGuests` -> `cafe_guests/{id}` without duplication
   * 2) Verifies all migrated guests exist in `cafe_guests` collection before touching legacy data
   * 3) Moves full `workMetaMap`, `seriesCatalog`, and `pairingMenuCatalog` to `private_config/catalog_meta`
   * 4) Strips hidden characters, hidden work metadata, hidden pairing items, and hidden series from `public_config/site_settings`
   */
  async migrateLegacyDataAndCleanPublicConfig(): Promise<{
    migratedGuestsCount: number;
    skippedDuplicateGuestsCount: number;
    verifiedTotalGuests: number;
    removedGuestsFromPublicDoc: number;
    removedHiddenGuestsFromPublicDoc: number;
    scrubbedHiddenWorkMetaCount: number;
    scrubbedHiddenPairingCount: number;
    scrubbedHiddenSeriesCount: number;
  }> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }

    const settingsRef = doc(db, 'public_config', 'site_settings');
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');

    let settingsSnap;
    let catalogMetaSnap;
    let existingGuestsSnap;
    let worksVisibilityMap: Map<string, boolean>;

    try {
      [settingsSnap, catalogMetaSnap, existingGuestsSnap, worksVisibilityMap] = await Promise.all([
        getDoc(settingsRef),
        getDoc(catalogMetaRef),
        getDocs(query(collection(db, 'cafe_guests'), limit(200))),
        fetchWorksVisibilityMap(),
      ]);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'cafe_guests');
    }

    const rawSettings = settingsSnap.exists()
      ? ((settingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
      : {};
    const rawCatalogMeta = catalogMetaSnap.exists()
      ? ((catalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
      : {};

    const stableSnapshotKey = (val: unknown): string => {
      if (Array.isArray(val)) {
        return `[${val.map((item) => stableSnapshotKey(item)).join(',')}]`;
      }
      if (val && typeof val === 'object') {
        const entries = Object.entries(val as Record<string, unknown>).sort(([a], [b]) =>
          a.localeCompare(b)
        );
        return `{${entries
          .map(([k, v]) => `${JSON.stringify(k)}:${stableSnapshotKey(v)}`)
          .join(',')}}`;
      }
      return JSON.stringify(val ?? null);
    };

    const initialSettingsExists = settingsSnap.exists();
    const initialSettingsFingerprint = stableSnapshotKey(
      initialSettingsExists ? sanitizeFirestoreValue(rawSettings) : null
    );
    const initialCatalogMetaExists = catalogMetaSnap.exists();
    const initialCatalogMetaFingerprint = stableSnapshotKey(
      initialCatalogMetaExists ? sanitizeFirestoreValue(rawCatalogMeta) : null
    );
    const initialWorksVisibilityFingerprint = stableSnapshotKey(
      Array.from(worksVisibilityMap.entries()).sort(([a], [b]) => a.localeCompare(b))
    );

    const rawLegacyGuests = Array.isArray(rawSettings.cafeGuests) ? rawSettings.cafeGuests : [];
    const explicitLegacyIdByIndex = rawLegacyGuests.map((item) => {
      if (!item || typeof item !== 'object') return '';
      const rawId = String((item as Partial<CafeGuestCharacter>).id ?? '').replace(
        /[^a-zA-Z0-9_-]/g,
        ''
      );
      return rawId;
    });
    const explicitIdSet = new Set<string>(explicitLegacyIdByIndex.filter(Boolean));
    const legacyGuests = sanitizeCafeGuests(rawLegacyGuests);
    const removedGuestsFromPublicDoc = rawLegacyGuests.length;
    const removedHiddenGuestsFromPublicDoc = rawLegacyGuests.filter(
      (g) => g && g.isVisible === false
    ).length;

    const existingCollectionGuests = existingGuestsSnap.docs
      .map((d) => mapCafeGuestFromDoc(d.data()))
      .filter((g): g is CafeGuestCharacter => g !== null);
    const existingIds = new Set(existingGuestsSnap.docs.map((d) => d.id));
    const existingSignatures = new Set(
      existingCollectionGuests.map((g) => makeGuestDedupSignature(g))
    );

    const guestsToCreate: CafeGuestCharacter[] = [];
    let skippedDuplicateGuestsCount = 0;

    legacyGuests.forEach((guest) => {
      const sig = makeGuestDedupSignature(guest);
      const hasDistinctExplicitId = explicitIdSet.has(guest.id);
      // Never merge characters with different unique IDs; only skip if the exact ID already exists
      // or if an entry without an explicit ID already matches a migrated signature.
      if (
        existingIds.has(guest.id) ||
        (!hasDistinctExplicitId && guest.imageUrl && existingSignatures.has(sig))
      ) {
        skippedDuplicateGuestsCount++;
        return;
      }
      existingIds.add(guest.id);
      if (guest.imageUrl) {
        existingSignatures.add(sig);
      }
      guestsToCreate.push(guest);
    });

    if (guestsToCreate.length > 0) {
      try {
        for (let i = 0; i < guestsToCreate.length; i += 400) {
          const batch = writeBatch(db);
          guestsToCreate.slice(i, i + 400).forEach((guest) => {
            const payload = buildCafeGuestDocPayload(guest, guest.id);
            batch.set(doc(db, 'cafe_guests', guest.id), {
              ...payload,
              createdAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'cafe_guests');
      }
    }

    // Verification read BEFORE modifying public_config/site_settings:
    // Checks total count AND every persisted guest field including imageUrl, scale, flipX,
    // layerOrder, movement settings, sortOrder, and full dialogue contents.
    let verifiedTotalGuests = existingCollectionGuests.length;
    if (legacyGuests.length > 0 || guestsToCreate.length > 0) {
      const verifySnap = await getDocs(query(collection(db, 'cafe_guests'), limit(200)));
      const verifiedGuests = verifySnap.docs
        .map((d) => mapCafeGuestFromDoc(d.data()))
        .filter((g): g is CafeGuestCharacter => g !== null);
      const verifiedById = new Map<string, CafeGuestCharacter>();
      const verifiedBySig = new Map<string, CafeGuestCharacter>();
      verifiedGuests.forEach((g) => {
        verifiedById.set(g.id, g);
        verifiedBySig.set(makeGuestDedupSignature(g), g);
      });
      verifiedTotalGuests = verifiedGuests.length;

      const expectedMinimumTotal = existingCollectionGuests.length + guestsToCreate.length;
      if (verifiedTotalGuests < expectedMinimumTotal) {
        throw new Error(
          `손님 캐릭터 개수 검증 실패(예상 최소 ${expectedMinimumTotal}건, 확인 ${verifiedTotalGuests}건)로 공개 문서 정리를 중단했습니다.`
        );
      }

      for (const expectedGuest of legacyGuests) {
        const expectedSig = makeGuestDedupSignature(expectedGuest);
        const hasDistinctExplicitId = explicitIdSet.has(expectedGuest.id);
        const persisted = hasDistinctExplicitId
          ? verifiedById.get(expectedGuest.id)
          : verifiedById.get(expectedGuest.id) ??
            (expectedGuest.imageUrl ? verifiedBySig.get(expectedSig) : undefined);

        if (!persisted) {
          throw new Error(
            `손님 캐릭터 "${expectedGuest.name}"(${expectedGuest.id}) 이관 확인 실패로 공개 문서 정리를 중단했습니다.`
          );
        }

        const allFieldsMatched =
          persisted.name === expectedGuest.name &&
          (persisted.workId ?? '') === (expectedGuest.workId ?? '') &&
          persisted.imageUrl === expectedGuest.imageUrl &&
          persisted.scale === expectedGuest.scale &&
          persisted.flipX === expectedGuest.flipX &&
          persisted.layerOrder === expectedGuest.layerOrder &&
          persisted.defaultX === expectedGuest.defaultX &&
          persisted.defaultY === expectedGuest.defaultY &&
          persisted.isVisible === expectedGuest.isVisible &&
          persisted.timeSlot === expectedGuest.timeSlot &&
          persisted.isRandomSpawn === expectedGuest.isRandomSpawn &&
          persisted.spawnProbability === expectedGuest.spawnProbability &&
          persisted.movementEnabled === expectedGuest.movementEnabled &&
          persisted.moveRange === expectedGuest.moveRange &&
          persisted.dialogueEnabled === expectedGuest.dialogueEnabled &&
          persisted.sortOrder === expectedGuest.sortOrder &&
          persisted.dialogues.length === expectedGuest.dialogues.length &&
          persisted.dialogues.every((line, idx) => line === expectedGuest.dialogues[idx]);

        if (!allFieldsMatched) {
          throw new Error(
            `손님 캐릭터 "${expectedGuest.name}"(${expectedGuest.id}) 전체 설정 검증 불일치로 공개 문서 정리를 중단했습니다.`
          );
        }
      }
    }

    // Re-check works visibility right before cleanup transaction to detect concurrent work updates
    const latestWorksVisibilityMap = await fetchWorksVisibilityMap();
    const latestWorksVisibilityFingerprint = stableSnapshotKey(
      Array.from(latestWorksVisibilityMap.entries()).sort(([a], [b]) => a.localeCompare(b))
    );
    if (latestWorksVisibilityFingerprint !== initialWorksVisibilityFingerprint) {
      throw new Error(
        '마이그레이션 도중 작품 공개 설정이 변경되어 공개 문서 정리를 안전하게 중단했습니다. 새로고침 후 다시 확인해 주세요.'
      );
    }

    const scrubbedHiddenWorkMetaCount = Object.keys(rawSettings.workMetaMap ?? {}).filter(
      (wid) => worksVisibilityMap.get(wid) !== true
    ).length;
    const scrubbedHiddenPairingCount = Array.isArray(rawSettings.pairingMenuCatalog)
      ? rawSettings.pairingMenuCatalog.filter((m) => m && m.isPublic === false).length
      : 0;
    const scrubbedHiddenSeriesCount = Array.isArray(rawSettings.seriesCatalog)
      ? rawSettings.seriesCatalog.filter((s) => s && s.isPublic === false).length
      : 0;

    try {
      await runTransaction(db, async (tx) => {
        const [latestSettingsSnap, latestCatalogMetaSnap] = await Promise.all([
          tx.get(settingsRef),
          tx.get(catalogMetaRef),
        ]);
        const latestSettings = latestSettingsSnap.exists()
          ? ((latestSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};
        const latestCatalogMeta = latestCatalogMetaSnap.exists()
          ? ((latestCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};

        const latestSettingsFingerprint = stableSnapshotKey(
          latestSettingsSnap.exists() ? sanitizeFirestoreValue(latestSettings) : null
        );
        const latestCatalogMetaFingerprint = stableSnapshotKey(
          latestCatalogMetaSnap.exists() ? sanitizeFirestoreValue(latestCatalogMeta) : null
        );

        if (
          latestSettingsSnap.exists() !== initialSettingsExists ||
          latestSettingsFingerprint !== initialSettingsFingerprint ||
          latestCatalogMetaSnap.exists() !== initialCatalogMetaExists ||
          latestCatalogMetaFingerprint !== initialCatalogMetaFingerprint
        ) {
          throw new Error(
            '마이그레이션 도중 데이터가 수정되어 안전을 위해 공개 문서 정리를 중단했습니다. 새로고침 후 다시 실행해 주세요.'
          );
        }

        const fullSeriesCatalog =
          Array.isArray(latestCatalogMeta.seriesCatalog)
            ? sanitizeSeriesCatalog(latestCatalogMeta.seriesCatalog)
            : Array.isArray(latestSettings.seriesCatalog)
              ? sanitizeSeriesCatalog(latestSettings.seriesCatalog)
              : undefined;
        const fullPairingCatalog =
          Array.isArray(latestCatalogMeta.pairingMenuCatalog)
            ? sanitizePairingMenuCatalog(latestCatalogMeta.pairingMenuCatalog)
            : Array.isArray(latestSettings.pairingMenuCatalog)
              ? sanitizePairingMenuCatalog(latestSettings.pairingMenuCatalog)
              : [];
        const fullWorkMetaMap: Record<string, WorkExtendedMeta> = {
          ...(latestSettings.workMetaMap ?? {}),
          ...(latestCatalogMeta.workMetaMap ?? {}),
        };

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings: latestSettings as Record<string, unknown>,
          fullSeriesCatalog,
          fullPairingCatalog,
          fullWorkMetaMap,
          worksVisibilityMap: latestWorksVisibilityMap,
          cafeGuestsMigrated: true,
          publicDocGuests: [],
        });

        if (latestCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (latestSettingsSnap.exists()) {
          tx.update(settingsRef, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });

      invalidatePublicCache();
      await this.appendAuditLog(
        'MIGRATE_SECURITY_SPLIT',
        'cafe_guests',
        `캐릭터 이전 ${guestsToCreate.length}명 · 공개 문서 비공개 데이터 정리`
      );

      return {
        migratedGuestsCount: guestsToCreate.length,
        skippedDuplicateGuestsCount,
        verifiedTotalGuests,
        removedGuestsFromPublicDoc,
        removedHiddenGuestsFromPublicDoc,
        scrubbedHiddenWorkMetaCount,
        scrubbedHiddenPairingCount,
        scrubbedHiddenSeriesCount,
      };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        'public_config/site_settings (+ private_config/catalog_meta)'
      );
    }
  },

  async savePixelCollectionItem(
    item: PixelCollectionItem,
    isNewRecord: boolean
  ): Promise<void> {
    const id =
      String(item.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || makePixelCollectionId();
    const ref = doc(db, 'pixel_collection', id);
    const payload = buildPixelCollectionPayload(item, id);
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_PIXEL_ASSET' : 'UPDATE_PIXEL_ASSET',
        'pixel_collection',
        payload.name
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `pixel_collection/${id}`);
    }
  },

  async deletePixelCollectionItem(id: string, name: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'pixel_collection', id));
      await this.appendAuditLog('DELETE_PIXEL_ASSET', 'pixel_collection', name);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `pixel_collection/${id}`);
    }
  },

  async saveCafeDecorPlacement(
    decor: CafeDecorPlacement,
    isNewRecord: boolean
  ): Promise<void> {
    const id =
      String(decor.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || makeDecorPlacementId();
    const ref = doc(db, 'cafe_decor', id);
    const payload = buildCafeDecorPayload(decor, id);
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_CAFE_DECOR' : 'UPDATE_CAFE_DECOR',
        'cafe_decor',
        payload.name
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `cafe_decor/${id}`);
    }
  },

  async saveCafeDecorBatch(
    decors: CafeDecorPlacement[],
    auditLabel: string
  ): Promise<void> {
    try {
      const cleaned = decors.map((d, idx) => sanitizeCafeDecorPlacement(d, idx + 1));
      const existingDocs = await Promise.all(
        cleaned.map((d) => getDoc(doc(db, 'cafe_decor', d.id)))
      );
      for (let i = 0; i < cleaned.length; i += 400) {
        const batch = writeBatch(db);
        cleaned.slice(i, i + 400).forEach((decor, offset) => {
          const ref = doc(db, 'cafe_decor', decor.id);
          const payload = buildCafeDecorPayload(decor, decor.id);
          if (existingDocs[i + offset].exists()) {
            batch.update(ref, payload);
          } else {
            batch.set(ref, {...payload, createdAt: serverTimestamp()});
          }
        });
        await batch.commit();
      }
      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_CAFE_DECOR_STAGE', 'cafe_decor', auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'cafe_decor');
    }
  },

  async deleteCafeDecorPlacement(id: string, name: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'cafe_decor', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_CAFE_DECOR', 'cafe_decor', name);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `cafe_decor/${id}`);
    }
  },

  async deleteWork(id: string, title: string): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const settingsRef = doc(db, 'public_config', 'site_settings');
    const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');
    const workRef = doc(db, 'works', id);
    let opPath = 'works';
    try {
      const worksVisibilityMap = await fetchWorksVisibilityMap();
      worksVisibilityMap.delete(id);
      opPath = `works/${id} (+ public_config/site_settings, private_config/catalog_meta)`;

      await runTransaction(db, async (tx) => {
        const [existingSettingsSnap, existingCatalogMetaSnap] = await Promise.all([
          tx.get(settingsRef),
          tx.get(catalogMetaRef),
        ]);
        tx.delete(workRef);

        const rawSettings = existingSettingsSnap.exists()
          ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};
        const rawCatalogMeta = existingCatalogMetaSnap.exists()
          ? ((existingCatalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
          : {};

        const mergedMetaMap: Record<string, WorkExtendedMeta> = {
          ...(rawSettings.workMetaMap ?? {}),
          ...(rawCatalogMeta.workMetaMap ?? {}),
        };
        if (id in mergedMetaMap) {
          delete mergedMetaMap[id];
        }

        const fullSeriesCatalog = Array.isArray(rawCatalogMeta.seriesCatalog)
          ? sanitizeSeriesCatalog(rawCatalogMeta.seriesCatalog)
          : Array.isArray(rawSettings.seriesCatalog)
            ? sanitizeSeriesCatalog(rawSettings.seriesCatalog)
            : undefined;
        const fullPairingCatalog = Array.isArray(rawCatalogMeta.pairingMenuCatalog)
          ? sanitizePairingMenuCatalog(rawCatalogMeta.pairingMenuCatalog)
          : Array.isArray(rawSettings.pairingMenuCatalog)
            ? sanitizePairingMenuCatalog(rawSettings.pairingMenuCatalog)
            : [];
        const cafeGuestsMigrated = Boolean(
          rawCatalogMeta.cafeGuestsMigrated || rawSettings.cafeGuestsMigrated
        );

        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings: rawSettings as Record<string, unknown>,
          fullSeriesCatalog,
          fullPairingCatalog,
          fullWorkMetaMap: mergedMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated,
          publicDocGuests: sanitizeCafeGuests(rawSettings.cafeGuests),
        });

        if (existingCatalogMetaSnap.exists()) {
          tx.update(catalogMetaRef, {
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(catalogMetaRef, {
            configType: 'catalog_meta',
            payload: catalogMetaPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (existingSettingsSnap.exists()) {
          tx.update(settingsRef, {
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            configType: 'site_settings',
            payload: publicSettingsPayload,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      });
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_WORK', 'works', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, opPath);
    }
  },

  async saveNotice(notice: NoticeItem, isNewRecord: boolean): Promise<void> {
    const id = notice.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('notice');
    const ref = doc(db, 'notices', id);
    const payload = sanitizeFirestoreValue(buildNoticePayload(notice, id));
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_NOTICE' : 'UPDATE_NOTICE',
        'notices',
        payload.title
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `notices/${id}`);
    }
  },

  async deleteNotice(id: string, title: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'notices', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_NOTICE', 'notices', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notices/${id}`);
    }
  },

  async saveRoasting(item: RoastingProject, isNewRecord: boolean): Promise<void> {
    const id = item.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('roast');
    const ref = doc(db, 'roasting', id);
    const payload = sanitizeFirestoreValue(buildRoastingPayload(item, id));
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_ROASTING' : 'UPDATE_ROASTING',
        'roasting',
        payload.workingTitle
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `roasting/${id}`);
    }
  },

  async reorderRoasting(
    orderedItems: RoastingProject[],
    auditLabel = '로스팅 예정작 순서 변경'
  ): Promise<void> {
    if (orderedItems.length === 0) return;
    try {
      const batch = writeBatch(db);
      let changedCount = 0;
      orderedItems.forEach((item, idx) => {
        const nextOrder = idx + 1;
        if (item.sortOrder === nextOrder) return;
        const id = item.id.replace(/[^a-zA-Z0-9_-]/g, '');
        if (!id) return;
        batch.update(doc(db, 'roasting', id), {
          sortOrder: nextOrder,
          updatedAt: serverTimestamp(),
        });
        changedCount += 1;
      });
      if (changedCount === 0) return;
      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog('REORDER_ROASTING', 'roasting', `${auditLabel} (${changedCount}건)`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'roasting');
    }
  },

  async deleteRoasting(id: string, title: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'roasting', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_ROASTING', 'roasting', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `roasting/${id}`);
    }
  },

  async saveNote(note: BaristaNote, isNewRecord: boolean): Promise<void> {
    const id = note.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('note');
    const ref = doc(db, 'notes', id);
    const payload = sanitizeFirestoreValue(buildNotePayload(note, id));
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_NOTE' : 'UPDATE_NOTE',
        'notes',
        payload.title
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `notes/${id}`);
    }
  },

  async reorderNotes(
    orderedNotes: BaristaNote[],
    auditLabel = '노트 순서 변경'
  ): Promise<void> {
    if (orderedNotes.length === 0) return;
    try {
      const batch = writeBatch(db);
      let changedCount = 0;
      orderedNotes.forEach((note, idx) => {
        const nextOrder = idx + 1;
        if (note.sortOrder === nextOrder) return;
        const id = note.id.replace(/[^a-zA-Z0-9_-]/g, '');
        if (!id) return;
        batch.update(doc(db, 'notes', id), {
          sortOrder: nextOrder,
          updatedAt: serverTimestamp(),
        });
        changedCount += 1;
      });
      if (changedCount === 0) return;
      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog('REORDER_NOTES', 'notes', `${auditLabel} (${changedCount}건)`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'notes');
    }
  },

  async deleteNote(id: string, title: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'notes', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_NOTE', 'notes', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notes/${id}`);
    }
  },

  async saveReceipt(rcpt: ReceiptEntry, isNewRecord: boolean): Promise<void> {
    const id = rcpt.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('rcpt');
    const ref = doc(db, 'receipts', id);
    const payload = sanitizeFirestoreValue(buildReceiptPayload(rcpt, id));
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_RECEIPT' : 'UPDATE_RECEIPT',
        'receipts',
        `${payload.workTitle} (${payload.version})`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `receipts/${id}`);
    }
  },

  async deleteReceipt(id: string, title: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'receipts', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_RECEIPT', 'receipts', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `receipts/${id}`);
    }
  },

  async saveRadioTrack(track: RadioTrack, isNewRecord: boolean): Promise<void> {
    const id = track.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('ost');
    const ref = doc(db, 'radio_tracks', id);
    const payload = sanitizeFirestoreValue(buildRadioTrackPayload(track, id));
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, payload);
      }
      invalidatePublicCache();
      await this.appendAuditLog(isNewRecord ? 'CREATE_TRACK' : 'UPDATE_TRACK', 'radio_tracks', payload.title);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `radio_tracks/${id}`);
    }
  },

  async reorderRadioTracks(
    orderedTracks: RadioTrack[],
    auditLabel = 'OST 재생 순서 변경'
  ): Promise<void> {
    if (orderedTracks.length === 0) return;
    try {
      const batch = writeBatch(db);
      let changedCount = 0;
      orderedTracks.forEach((track, idx) => {
        const nextOrder = idx + 1;
        if (track.sortOrder === nextOrder) return;
        const id = track.id.replace(/[^a-zA-Z0-9_-]/g, '');
        if (!id) return;
        batch.update(doc(db, 'radio_tracks', id), {
          sortOrder: nextOrder,
          updatedAt: serverTimestamp(),
        });
        changedCount += 1;
      });
      if (changedCount === 0) return;
      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog(
        'REORDER_TRACKS',
        'radio_tracks',
        `${auditLabel} (${changedCount}곡)`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'radio_tracks');
    }
  },

  async deleteRadioTrack(id: string, title: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'radio_tracks', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_TRACK', 'radio_tracks', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `radio_tracks/${id}`);
    }
  },

  async saveLetterPolicy(policy: LetterPolicyConfig): Promise<void> {
    const ref = doc(db, 'private_config', 'letter_policy');
    try {
      const payload = {
        acceptingLetters: Boolean(policy.acceptingLetters),
        allowAttachments: policy.allowAttachments !== false,
        fanartQuotaMb: Math.max(50, Math.min(8192, Math.round(Number(policy.fanartQuotaMb) || 2048))),
        intervalSeconds: Math.max(5, Math.min(86400, Number(policy.intervalSeconds) || 60)),
        dailyPerIpLimit: Math.max(1, Math.min(100, Number(policy.dailyPerIpLimit) || 5)),
        dailyGlobalLimit: Math.max(1, Math.min(10000, Number(policy.dailyGlobalLimit) || 1000)),
        retentionDays: Math.max(1, Math.min(30, Number(policy.retentionDays) || 2)),
        forbiddenNotice: sanitizeText(policy.forbiddenNotice, 600),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      await this.appendAuditLog('UPDATE_LETTER_POLICY', 'private_config', '익명 쪽지 수신/첨부/스팸 제한 설정');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'private_config/letter_policy');
    }
  },

  async listLettersPage(options: {
    folder: 'all' | 'unread' | 'fanart' | 'starred' | 'archived' | 'trash';
    pageSize?: number;
    cursorDoc?: QueryDocumentSnapshot<DocumentData> | null;
  }): Promise<{
    items: AdminLetterItem[];
    lastDoc: QueryDocumentSnapshot<DocumentData> | null;
    hasMore: boolean;
  }> {
    const parseAttachments = (raw: unknown): LetterAttachment[] => {
      if (!Array.isArray(raw)) return [];
      const out: LetterAttachment[] = [];
      for (const entry of raw.slice(0, 3)) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const key = typeof rec.key === 'string' ? rec.key : '';
        if (!key) continue;
        const mime =
          rec.mimeType === 'image/png' || rec.mimeType === 'image/webp'
            ? rec.mimeType
            : 'image/jpeg';
        out.push({
          id: typeof rec.id === 'string' ? rec.id : `att_${out.length + 1}`,
          key,
          name: typeof rec.name === 'string' ? rec.name : 'fanart',
          mimeType: mime,
          size: Number(rec.size) || 0,
        });
      }
      return out;
    };

    const pageSize = options.pageSize ?? 20;
    const colRef = collection(db, 'letters');
    const constraints = [];

    if (options.folder === 'unread') {
      constraints.push(where('status', '==', 'unread'));
    } else if (options.folder === 'fanart') {
      constraints.push(where('hasAttachments', '==', true));
    } else if (options.folder === 'archived') {
      constraints.push(where('status', '==', 'archived'));
    } else if (options.folder === 'trash') {
      constraints.push(where('status', '==', 'trash'));
    } else if (options.folder === 'starred') {
      constraints.push(where('isStarred', '==', true));
    }

    constraints.push(orderBy('createdAt', 'desc'));
    if (options.cursorDoc) {
      constraints.push(startAfter(options.cursorDoc));
    }
    constraints.push(limit(pageSize + 1));

    try {
      const snap = await getDocs(query(colRef, ...constraints));
      const hasMore = snap.docs.length > pageSize;
      const sliced = snap.docs.slice(0, pageSize);
      const items: AdminLetterItem[] = sliced
        .map((d) => {
          const data = d.data();
          const attachments = parseAttachments(data.attachments);
          return {
            id: String(data.id),
            nickname: String(data.nickname ?? '익명의 손님'),
            topic: String(data.topic ?? ''),
            message: String(data.message ?? ''),
            attachments,
            hasAttachments: Boolean(data.hasAttachments || attachments.length > 0),
            status: (data.status as LetterStatus) || 'unread',
            isStarred: Boolean(data.isStarred),
            senderHash: data.senderHash ? String(data.senderHash) : undefined,
            source: (data.source as AdminLetterItem['source']) || 'server-api',
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        })
        .filter((item) =>
          options.folder === 'all' || options.folder === 'fanart' ? item.status !== 'trash' : true
        );

      return {
        items,
        lastDoc: sliced.length > 0 ? sliced[sliced.length - 1] : null,
        hasMore,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('index') || msg.includes('failed-precondition')) {
        try {
          const simpleConstraints = [];
          if (options.folder === 'unread') {
            simpleConstraints.push(where('status', '==', 'unread'));
          } else if (options.folder === 'fanart') {
            simpleConstraints.push(where('hasAttachments', '==', true));
          } else if (options.folder === 'archived') {
            simpleConstraints.push(where('status', '==', 'archived'));
          } else if (options.folder === 'trash') {
            simpleConstraints.push(where('status', '==', 'trash'));
          } else if (options.folder === 'starred') {
            simpleConstraints.push(where('isStarred', '==', true));
          }
          simpleConstraints.push(limit(Math.max(50, pageSize * 3)));
          const fallbackSnap = await getDocs(query(colRef, ...simpleConstraints));
          const items: AdminLetterItem[] = fallbackSnap.docs
            .map((d) => {
              const data = d.data();
              const attachments = parseAttachments(data.attachments);
              return {
                id: String(data.id),
                nickname: String(data.nickname ?? '익명의 손님'),
                topic: String(data.topic ?? ''),
                message: String(data.message ?? ''),
                attachments,
                hasAttachments: Boolean(data.hasAttachments || attachments.length > 0),
                status: (data.status as LetterStatus) || 'unread',
                isStarred: Boolean(data.isStarred),
                senderHash: data.senderHash ? String(data.senderHash) : undefined,
                source: (data.source as AdminLetterItem['source']) || 'server-api',
                createdAtMs: toMillis(data.createdAt),
                updatedAtMs: toMillis(data.updatedAt),
              };
            })
            .filter((item) =>
              options.folder === 'all' || options.folder === 'fanart' ? item.status !== 'trash' : true
            )
            .sort((a, b) => b.createdAtMs - a.createdAtMs)
            .slice(0, pageSize);
          return {items, lastDoc: null, hasMore: false};
        } catch (fallbackErr) {
          handleFirestoreError(fallbackErr, OperationType.LIST, 'letters');
        }
      }
      handleFirestoreError(error, OperationType.LIST, 'letters');
    }
  },

  async updateLettersBulk(
    ids: string[],
    patch: {status?: LetterStatus; isStarred?: boolean}
  ): Promise<void> {
    if (ids.length === 0) return;
    try {
      const batch = writeBatch(db);
      ids.forEach((id) => {
        const updateFields: Record<string, unknown> = {updatedAt: serverTimestamp()};
        if (patch.status !== undefined) updateFields.status = patch.status;
        if (patch.isStarred !== undefined) updateFields.isStarred = patch.isStarred;
        batch.update(doc(db, 'letters', id), updateFields);
      });
      await batch.commit();
      await this.appendAuditLog('BULK_UPDATE_LETTERS', 'letters', `${ids.length}건 상태 변경`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'letters');
    }
  },

  async deleteLettersPermanently(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      const batch = writeBatch(db);
      ids.forEach((id) => {
        batch.delete(doc(db, 'letters', id));
      });
      await batch.commit();
      await this.appendAuditLog('DELETE_LETTERS', 'letters', `${ids.length}건 영구 삭제`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'letters');
    }
  },

  async purgeExpiredRateLimitLogs(): Promise<number> {
    try {
      const now = Timestamp.now();
      const snap = await getDocs(
        query(collection(db, 'rate_limits'), where('expiresAt', '<', now), limit(100))
      );
      if (snap.empty) return 0;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      return snap.size;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'rate_limits');
    }
  },

  async exportLettersBackup(): Promise<LettersBackupBundle> {
    try {
      const snap = await getDocs(query(collection(db, 'letters'), orderBy('createdAt', 'desc'), limit(1000)));
      const letters: AdminLetterItem[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          nickname: String(data.nickname ?? '익명의 손님'),
          topic: String(data.topic ?? ''),
          message: String(data.message ?? ''),
          status: (data.status as LetterStatus) || 'unread',
          isStarred: Boolean(data.isStarred),
          source: (data.source as AdminLetterItem['source']) || 'server-api',
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      return {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        kind: 'letters',
        letters,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'letters');
    }
  },

  async restoreContentBackup(
    bundle: ContentBackupBundle,
    overwriteExisting: boolean
  ): Promise<number> {
    const uid = auth.currentUser?.uid ?? '';
    if (!uid) {
      throw new Error('관리자 로그인 세션이 확인되지 않았습니다.');
    }
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    try {
      if (bundle.brand) {
        const brandRef = doc(db, 'public_config', 'brand');
        const brandSnap = await getDoc(brandRef);
        if (overwriteExisting || !brandSnap.exists()) {
          const cleanBrand = sanitizeFirestoreValue(bundle.brand);
          ops.push((batch) =>
            brandSnap.exists()
              ? batch.update(brandRef, {
                  payload: cleanBrand,
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                })
              : batch.set(brandRef, {
                  configType: 'brand',
                  payload: cleanBrand,
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                })
          );
        }
      }
      if (bundle.environment) {
        const envRef = doc(db, 'public_config', 'environment');
        const envSnap = await getDoc(envRef);
        if (overwriteExisting || !envSnap.exists()) {
          const cleanEnv = sanitizeFirestoreValue(bundle.environment);
          ops.push((batch) =>
            envSnap.exists()
              ? batch.update(envRef, {
                  payload: cleanEnv,
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                })
              : batch.set(envRef, {
                  configType: 'environment',
                  payload: cleanEnv,
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                })
          );
        }
      }
      const settingsRef = doc(db, 'public_config', 'site_settings');
      const settingsSnap = await getDoc(settingsRef);
      const catalogMetaRef = doc(db, 'private_config', 'catalog_meta');
      const catalogMetaSnap = await getDoc(catalogMetaRef);
      const existingSettingsPayload = settingsSnap.exists()
        ? ((settingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
        : {};
      const existingCatalogMetaPayload = catalogMetaSnap.exists()
        ? ((catalogMetaSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
        : {};
      const worksVisibilityMap = await fetchWorksVisibilityMap();

      const nextWorkMetaMap: Record<string, WorkExtendedMeta> = {
        ...(existingSettingsPayload.workMetaMap ?? {}),
        ...(existingCatalogMetaPayload.workMetaMap ?? {}),
      };
      let shouldWriteSettings = false;
      let nextSeriesCatalog: WorkSeriesItem[] | undefined = Array.isArray(
        existingCatalogMetaPayload.seriesCatalog
      )
        ? sanitizeSeriesCatalog(existingCatalogMetaPayload.seriesCatalog)
        : Array.isArray(existingSettingsPayload.seriesCatalog)
          ? sanitizeSeriesCatalog(existingSettingsPayload.seriesCatalog)
          : undefined;
      let nextPairingCatalog: PairingMenuItem[] = sanitizePairingMenuCatalog(
        existingCatalogMetaPayload.pairingMenuCatalog ??
          existingSettingsPayload.pairingMenuCatalog
      );
      let nextCafeGuestsMigrated = Boolean(
        existingCatalogMetaPayload.cafeGuestsMigrated ||
          existingSettingsPayload.cafeGuestsMigrated
      );
      let nextSettingsPayload: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...existingSettingsPayload,
      };

      if (bundle.siteSettings) {
        if (overwriteExisting || !settingsSnap.exists()) {
          if (Array.isArray(bundle.siteSettings.seriesCatalog)) {
            nextSeriesCatalog = sanitizeSeriesCatalog(bundle.siteSettings.seriesCatalog);
          }
          if (Array.isArray(bundle.siteSettings.pairingMenuCatalog)) {
            nextPairingCatalog = sanitizePairingMenuCatalog(
              bundle.siteSettings.pairingMenuCatalog
            );
          }
          Object.assign(nextWorkMetaMap, bundle.siteSettings.workMetaMap ?? {});
          nextSettingsPayload = {
            ...DEFAULT_SITE_SETTINGS,
            ...bundle.siteSettings,
            menuSortMode:
              bundle.siteSettings.menuSortMode !== undefined
                ? normalizeWorkSortMode(bundle.siteSettings.menuSortMode)
                : existingSettingsPayload.menuSortMode !== undefined
                  ? normalizeWorkSortMode(existingSettingsPayload.menuSortMode)
                  : 'manual',
            guestDragEnabled:
              bundle.siteSettings.guestDragEnabled !== undefined
                ? Boolean(bundle.siteSettings.guestDragEnabled)
                : existingSettingsPayload.guestDragEnabled !== false,
          };
          shouldWriteSettings = true;
        }
      }

      if (Array.isArray(bundle.seriesCatalog)) {
        if (overwriteExisting || nextSeriesCatalog === undefined) {
          nextSeriesCatalog = sanitizeSeriesCatalog(bundle.seriesCatalog);
          shouldWriteSettings = true;
        }
      }

      if (Array.isArray(bundle.pairingMenuCatalog)) {
        if (overwriteExisting || nextPairingCatalog.length === 0) {
          nextPairingCatalog = sanitizePairingMenuCatalog(bundle.pairingMenuCatalog);
          shouldWriteSettings = true;
        }
      }

      const incomingGuests = sanitizeCafeGuests(
        Array.isArray(bundle.cafeGuests)
          ? bundle.cafeGuests
          : Array.isArray(bundle.siteSettings?.cafeGuests)
            ? bundle.siteSettings.cafeGuests
            : []
      );
      if (incomingGuests.length > 0) {
        const existingGuestDocsSnap = await getDocs(
          query(collection(db, 'cafe_guests'), limit(200))
        );
        const existingGuestMap = new Map(existingGuestDocsSnap.docs.map((d) => [d.id, d]));
        for (const guest of incomingGuests) {
          const ref = doc(db, 'cafe_guests', guest.id);
          const exists = existingGuestMap.has(guest.id);
          if (exists && !overwriteExisting) continue;
          const guestPayload = buildCafeGuestDocPayload(guest, guest.id);
          ops.push((batch) =>
            exists
              ? batch.update(ref, guestPayload)
              : batch.set(ref, {...guestPayload, createdAt: serverTimestamp()})
          );
        }
        nextCafeGuestsMigrated = true;
        shouldWriteSettings = true;
      }

      if (bundle.guestDragEnabled !== undefined) {
        if (overwriteExisting || existingSettingsPayload.guestDragEnabled === undefined) {
          nextSettingsPayload = {
            ...nextSettingsPayload,
            guestDragEnabled: Boolean(bundle.guestDragEnabled),
          };
          shouldWriteSettings = true;
        }
      }

      if (bundle.menuSortMode !== undefined) {
        if (overwriteExisting || existingSettingsPayload.menuSortMode === undefined) {
          nextSettingsPayload = {
            ...nextSettingsPayload,
            menuSortMode: normalizeWorkSortMode(bundle.menuSortMode),
          };
          shouldWriteSettings = true;
        }
      }

      if (bundle.assetOverrides) {
        const assetsRef = doc(db, 'public_config', 'assets_registry');
        const assetsSnap = await getDoc(assetsRef);
        if (overwriteExisting || !assetsSnap.exists()) {
          const cleanOverrides = sanitizeFirestoreValue(bundle.assetOverrides);
          ops.push((batch) =>
            assetsSnap.exists()
              ? batch.update(assetsRef, {
                  payload: {overrides: cleanOverrides},
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                })
              : batch.set(assetsRef, {
                  configType: 'assets_registry',
                  payload: {overrides: cleanOverrides},
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                })
          );
        }
      }

      if (Array.isArray(bundle.works)) {
        const restoreSeries = nextSeriesCatalog;
        for (const [idx, w] of bundle.works.slice(0, 100).entries()) {
          const id = String(w.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'works', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const normalizedWork = mergeWorkWithMeta(
            {...w, id, sortOrder: w.sortOrder ?? idx + 1},
            bundle.siteSettings?.workMetaMap?.[id],
            restoreSeries
          );
          const payload = sanitizeFirestoreValue(buildWorkPayload(normalizedWork, id));
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
          worksVisibilityMap.set(id, normalizedWork.isPublic !== false);
          nextWorkMetaMap[id] = buildWorkExtendedMeta(normalizedWork);
          shouldWriteSettings = true;
        }
      }

      if (shouldWriteSettings) {
        const {publicSettingsPayload, catalogMetaPayload} = buildDualCatalogAndSettingsPayloads({
          baseSettings: nextSettingsPayload as unknown as Record<string, unknown>,
          fullSeriesCatalog: nextSeriesCatalog,
          fullPairingCatalog: nextPairingCatalog,
          fullWorkMetaMap: nextWorkMetaMap,
          worksVisibilityMap,
          cafeGuestsMigrated: nextCafeGuestsMigrated,
          publicDocGuests: nextCafeGuestsMigrated ? [] : sanitizeCafeGuests(nextSettingsPayload.cafeGuests),
        });
        ops.push((batch) =>
          catalogMetaSnap.exists()
            ? batch.update(catalogMetaRef, {
                payload: catalogMetaPayload,
                updatedBy: uid,
                updatedAt: serverTimestamp(),
              })
            : batch.set(catalogMetaRef, {
                configType: 'catalog_meta',
                payload: catalogMetaPayload,
                updatedBy: uid,
                updatedAt: serverTimestamp(),
              })
        );
        ops.push((batch) =>
          settingsSnap.exists()
            ? batch.update(settingsRef, {
                payload: publicSettingsPayload,
                updatedBy: uid,
                updatedAt: serverTimestamp(),
              })
            : batch.set(settingsRef, {
                configType: 'site_settings',
                payload: publicSettingsPayload,
                updatedBy: uid,
                updatedAt: serverTimestamp(),
              })
        );
      }

      if (Array.isArray(bundle.roasting)) {
        for (const [idx, r] of bundle.roasting.slice(0, 100).entries()) {
          const id = String(r.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'roasting', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = sanitizeFirestoreValue(
            buildRoastingPayload({...r, sortOrder: r.sortOrder ?? idx + 1}, id)
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      if (Array.isArray(bundle.notes)) {
        for (const [idx, n] of bundle.notes.slice(0, 100).entries()) {
          const id = String(n.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'notes', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = sanitizeFirestoreValue(
            buildNotePayload({...n, sortOrder: n.sortOrder ?? idx + 1}, id)
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      if (Array.isArray(bundle.receipts)) {
        for (const [idx, rcpt] of bundle.receipts.slice(0, 100).entries()) {
          const id = String(rcpt.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'receipts', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = sanitizeFirestoreValue(
            buildReceiptPayload({...rcpt, sortOrder: rcpt.sortOrder ?? idx + 1}, id)
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      if (Array.isArray(bundle.notices)) {
        for (const [idx, n] of bundle.notices.slice(0, 100).entries()) {
          const id = String(n.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'notices', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = sanitizeFirestoreValue(
            buildNoticePayload({...n, sortOrder: n.sortOrder ?? idx + 1}, id)
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      if (Array.isArray(bundle.radioTracks)) {
        for (const [idx, t] of bundle.radioTracks.slice(0, 100).entries()) {
          const id = String(t.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'radio_tracks', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = sanitizeFirestoreValue(
            buildRadioTrackPayload({...t, sortOrder: t.sortOrder ?? idx + 1}, id)
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      if (Array.isArray(bundle.pixelCollection)) {
        for (const [idx, item] of bundle.pixelCollection.slice(0, 300).entries()) {
          const id =
            String(item.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '') ||
            makePixelCollectionId();
          if (!sanitizePixelImageUrl(item.imageUrl)) continue;
          const ref = doc(db, 'pixel_collection', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = buildPixelCollectionPayload(
            {...item, id, sortOrder: item.sortOrder ?? idx + 1},
            id
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      if (Array.isArray(bundle.cafeDecor)) {
        for (const [idx, decor] of bundle.cafeDecor.slice(0, 200).entries()) {
          const id =
            String(decor.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '') ||
            makeDecorPlacementId();
          if (!sanitizePixelImageUrl(decor.imageUrl)) continue;
          const ref = doc(db, 'cafe_decor', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = buildCafeDecorPayload(
            {...decor, id, sortOrder: decor.sortOrder ?? idx + 1},
            id
          );
          ops.push((batch) =>
            snap.exists()
              ? batch.update(ref, payload)
              : batch.set(ref, {...payload, createdAt: serverTimestamp()})
          );
        }
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
        await batch.commit();
      }

      invalidatePublicCache();
      if (ops.length > 0) {
        await this.appendAuditLog('RESTORE_BACKUP', 'system', `${bundle.kind} (${ops.length}건)`);
      }
      return ops.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'restore_backup');
    }
  },

  async restoreLettersBackup(
    bundle: LettersBackupBundle,
    overwriteExisting: boolean
  ): Promise<number> {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    try {
      for (const item of bundle.letters.slice(0, 200)) {
        const id = String(item.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('ltr');
        const message = Array.from(
          String(item.message ?? '')
            .replace(/\r\n?/g, '\n')
            .replace(/</g, '')
            .split('\n')
            .map((line) => {
              const quoteMatch = line.match(/^(\s*>+\s?)(.*)$/);
              if (quoteMatch) {
                return `${quoteMatch[1]}${quoteMatch[2].replace(/>/g, '')}`;
              }
              return line.replace(/>/g, '');
            })
            .join('\n')
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
            .trim()
        )
          .slice(0, 1000)
          .join('');
        if (!message) continue;
        const ref = doc(db, 'letters', id);
        const snap = await getDoc(ref);
        const status: LetterStatus =
          item.status === 'read' || item.status === 'archived' || item.status === 'trash'
            ? item.status
            : 'unread';

        if (snap.exists()) {
          if (!overwriteExisting) continue;
          ops.push((batch) =>
            batch.update(ref, {
              status,
              isStarred: Boolean(item.isStarred),
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          ops.push((batch) =>
            batch.set(ref, {
              id,
              nickname: sanitizeText(item.nickname || '익명의 손님', 32),
              topic: sanitizeText(item.topic || '작품 감상', 48),
              message,
              status,
              isStarred: Boolean(item.isStarred),
              source: 'backup-restore',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
        await batch.commit();
      }

      if (ops.length > 0) {
        await this.appendAuditLog('RESTORE_LETTERS_BACKUP', 'letters', `${ops.length}건 복원`);
      }
      return ops.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'letters_restore');
    }
  },

  async saveScrapbookCategory(category: ScrapbookCategoryItem, isNew: boolean): Promise<void> {
    const id = sanitizeDocId(category.id, 'cat');
    const path = `scrapbook_categories/${id}`;
    try {
      const ref = doc(db, 'scrapbook_categories', id);
      const payload: Record<string, unknown> = {
        id,
        label: sanitizeText(category.label || 'CATEGORY', 48),
        description: sanitizeText(category.description || '', 160),
        sortOrder: Number.isFinite(Number(category.sortOrder)) ? Number(category.sortOrder) : 0,
        isVisible: category.isVisible !== false,
        updatedAt: serverTimestamp(),
      };
      if (isNew) {
        payload.createdAt = serverTimestamp();
        await setDoc(ref, payload);
      } else {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, payload);
        } else {
          payload.createdAt = serverTimestamp();
          await setDoc(ref, payload);
        }
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNew ? 'CREATE_SCRAPBOOK_CAT' : 'UPDATE_SCRAPBOOK_CAT',
        'scrapbook_categories',
        String(payload.label)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async saveScrapbookCategoriesBatch(categories: ScrapbookCategoryItem[]): Promise<void> {
    try {
      const batch = writeBatch(db);
      for (let i = 0; i < categories.length; i++) {
        const cat = categories[i];
        const id = sanitizeDocId(cat.id, `cat_${i + 1}`);
        const ref = doc(db, 'scrapbook_categories', id);
        const snap = await getDoc(ref);
        const payload: Record<string, unknown> = {
          id,
          label: sanitizeText(cat.label || 'CATEGORY', 48),
          description: sanitizeText(cat.description || '', 160),
          sortOrder: i + 1,
          isVisible: cat.isVisible !== false,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          batch.update(ref, payload);
        } else {
          payload.createdAt = serverTimestamp();
          batch.set(ref, payload);
        }
      }
      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog(
        'UPDATE_SCRAPBOOK_CATS',
        'scrapbook_categories',
        `${categories.length}개 카테고리 저장`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'scrapbook_categories');
    }
  },

  async deleteScrapbookCategory(catId: string, label: string): Promise<void> {
    const id = sanitizeDocId(catId, 'cat');
    const path = `scrapbook_categories/${id}`;
    try {
      await deleteDoc(doc(db, 'scrapbook_categories', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_SCRAPBOOK_CAT', 'scrapbook_categories', label);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async saveScrapbookPost(post: ScrapbookPost, isNew: boolean): Promise<string> {
    const id = sanitizeDocId(post.id, 'scrap');
    const path = `scrapbook_posts/${id}`;
    try {
      const ref = doc(db, 'scrapbook_posts', id);
      const today = new Date().toISOString().slice(0, 10);
      const safeThumb = sanitizeSafeUrl(post.thumbnailUrl);
      const status: ScrapbookStatus =
        post.status === 'published' || post.status === 'private' ? post.status : 'draft';
      const payload: Record<string, unknown> = {
        id,
        title: sanitizeText(post.title || '제목 없음', 180),
        categoryId: sanitizeDocId(post.categoryId || 'etc', 'etc').slice(0, 64),
        content: String(post.content ?? '').slice(0, 50000),
        thumbnailUrl: safeThumb.slice(0, 1024),
        credit: sanitizeText(post.credit || '', 120),
        status,
        isPinned: Boolean(post.isPinned),
        sortOrder: Number.isFinite(Number(post.sortOrder)) ? Number(post.sortOrder) : 0,
        consentConfirmed: Boolean(post.consentConfirmed),
        sourceKind: post.sourceKind === 'fanart-import' ? 'fanart-import' : 'original',
        publishedAt: sanitizeText(post.publishedAt || today, 32) || today,
        editedAt: isNew ? '' : today,
        updatedAt: serverTimestamp(),
      };
      if (isNew) {
        payload.createdAt = serverTimestamp();
        await setDoc(ref, payload);
      } else {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, payload);
        } else {
          payload.createdAt = serverTimestamp();
          await setDoc(ref, payload);
        }
      }
      invalidatePublicCache();
      await this.appendAuditLog(
        isNew ? 'CREATE_SCRAPBOOK_POST' : 'UPDATE_SCRAPBOOK_POST',
        'scrapbook_posts',
        String(payload.title)
      );
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteScrapbookPost(postId: string, title: string): Promise<void> {
    const id = sanitizeDocId(postId, 'scrap');
    const path = `scrapbook_posts/${id}`;
    try {
      await deleteDoc(doc(db, 'scrapbook_posts', id));
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_SCRAPBOOK_POST', 'scrapbook_posts', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};

function mapScrapbookCategoryFromDoc(data: DocumentData): ScrapbookCategoryItem {
  return {
    id: String(data.id ?? ''),
    label: String(data.label ?? 'ETC'),
    description: typeof data.description === 'string' ? data.description : '',
    sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 0,
    isVisible: data.isVisible !== false,
  };
}

function mapScrapbookPostFromDoc(data: DocumentData): ScrapbookPost {
  const status: ScrapbookStatus =
    data.status === 'published' || data.status === 'private' ? data.status : 'draft';
  return {
    id: String(data.id ?? ''),
    title: String(data.title ?? ''),
    categoryId: String(data.categoryId ?? 'etc'),
    content: String(data.content ?? ''),
    thumbnailUrl: typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : '',
    credit: typeof data.credit === 'string' ? data.credit : '',
    status,
    isPinned: Boolean(data.isPinned),
    sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 0,
    consentConfirmed: Boolean(data.consentConfirmed),
    sourceKind: data.sourceKind === 'fanart-import' ? 'fanart-import' : 'original',
    publishedAt: String(data.publishedAt ?? ''),
    editedAt: typeof data.editedAt === 'string' ? data.editedAt : '',
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function sortScrapbookPosts(
  posts: ScrapbookPost[],
  sortOrder: 'latest' | 'oldest' = 'latest'
): ScrapbookPost[] {
  return [...posts].sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
    if (pinDiff !== 0) return pinDiff;
    const dateA = a.publishedAt || '';
    const dateB = b.publishedAt || '';
    if (dateA && dateB && dateA !== dateB) {
      return sortOrder === 'oldest' ? dateA.localeCompare(dateB) : dateB.localeCompare(dateA);
    }
    const msA = a.createdAtMs ?? 0;
    const msB = b.createdAtMs ?? 0;
    return sortOrder === 'oldest' ? msA - msB : msB - msA;
  });
}
