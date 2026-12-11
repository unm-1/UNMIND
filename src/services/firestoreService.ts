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
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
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
  CafeEnvironmentConfig,
  ContentBackupBundle,
  DbConnectionState,
  LetterPolicyConfig,
  LettersBackupBundle,
  LetterStatus,
  NoticeItem,
  RadioLyricLine,
  RadioTrack,
  ReceiptEntry,
  RoastingProject,
  SiteBrandConfig,
  SiteSettingsConfig,
  WorkExtendedMeta,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../types/cafe';
import {
  buildWorkExtendedMeta,
  getKstTodayDotDate,
  makeDeterministicSeriesId,
  mergeWorkWithMeta,
  normalizeWorkSortMode,
  sanitizeCatalogText,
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
  intervalSeconds: 60,
  dailyPerIpLimit: 5,
  dailyGlobalLimit: 1000,
  retentionDays: 2,
  forbiddenNotice:
    '욕설·비방·개인정보(연락처/실명)·불법 홍보·스팸 도배는 사전 통보 없이 차단 및 삭제될 수 있습니다.',
};

export const DEFAULT_SITE_SETTINGS: SiteSettingsConfig = {
  maintenanceMode: false,
  maintenanceMessage: '잠시 카페 원두와 메뉴를 정비하고 있습니다. 곧 다시 문을 열겠습니다.',
  boardEnabled: true,
  visitorPostingEnabled: false,
  lettersEnabled: false,
  radioEnabled: true,
  letterForbiddenNotice: DEFAULT_LETTER_POLICY.forbiddenNotice,
  navMenuItems: NAV_DIRECTORY.map((item, idx) => ({
    ...item,
    visible: true,
    order: idx + 1,
  })),
  faqs: PREVIEW_FAQS,
};

export interface PublicCafeSnapshot {
  fromFirestore: boolean;
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  siteSettings: SiteSettingsConfig;
  assets: Record<string, AssetSlot>;
  works: WorkItem[];
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  notices: NoticeItem[];
  radioTracks: RadioTrack[];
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

function mapNoteFromDoc(data: DocumentData): BaristaNote {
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
  };
}

function buildWorkPayload(work: WorkItem, id: string) {
  const title = sanitizeText(work.title, 120);
  if (!title) {
    throw new Error('작품 제목이 비어 있습니다.');
  }
  const resolvedCrackUrl = sanitizeSafeUrl(work.crackUrl ?? work.externalUrl);
  const resolvedCrackLabel = sanitizeText(work.crackLabel ?? work.platformLabel, 120);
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
    roastLevel: sanitizeText(work.roastLevel, 80),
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
    pairingDrink: sanitizeText(work.pairingDrink, 200),
    platformLabel: resolvedCrackLabel || 'CRACK에서 플레이',
    externalUrl: resolvedCrackUrl || 'https://crack.wrtn.ai',
    flavor: {
      sweetness: Math.max(1, Math.min(5, Number(work.flavor?.sweetness) || 3)),
      tension: Math.max(1, Math.min(5, Number(work.flavor?.tension) || 3)),
      darkness: Math.max(1, Math.min(5, Number(work.flavor?.darkness) || 3)),
      immersion: Math.max(1, Math.min(5, Number(work.flavor?.immersion) || 3)),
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
      works: PREVIEW_WORKS.map((w, i) =>
        mergeWorkWithMeta({...w, isPublic: true, sortOrder: i + 1})
      ),
      roasting: PREVIEW_ROASTING.map((r, i) => ({...r, isPublic: true, sortOrder: i + 1})),
      notes: PREVIEW_NOTES.map((n, i) => ({...n, isPublic: true, sortOrder: i + 1})),
      receipts: PREVIEW_RECEIPTS.map((r, i) => ({...r, isPublic: true, sortOrder: i + 1})),
      notices: PREVIEW_NOTICES.map((n, i) => ({...n, isPublic: true, sortOrder: i + 1})),
      radioTracks: fallbackOst.map((t, i) => ({...t, isPublic: true, sortOrder: i + 1})),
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
      const rawWorkMetaMap = rawSettingsPayload?.workMetaMap;

      const assetOverrides = assetsSnap.exists()
        ? ((assetsSnap.data()?.payload?.overrides as Record<string, string>) || {})
        : undefined;

      const works = worksSnap.docs
        .map((d) => mapWorkFromDoc(d.data(), rawWorkMetaMap, rawSeriesCatalog))
        .filter((w) => w.isPublic !== false)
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

      const siteSettings: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...(rawSettingsPayload ?? {}),
        menuSortMode: normalizeWorkSortMode(rawSettingsPayload?.menuSortMode),
        seriesCatalog: rawSeriesCatalog?.filter((s) => s.isPublic !== false),
        workMetaMap: publicWorkMetaMap,
      };
      const roasting = roastingSnap.docs
        .map((d) => mapRoastingFromDoc(d.data()))
        .filter((r) => r.isPublic !== false)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const notes = notesSnap.docs
        .map((d) => mapNoteFromDoc(d.data()))
        .filter((n) => n.isPublic !== false)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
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

      const resolved: PublicCafeSnapshot = {
        fromFirestore: true,
        brand,
        environment,
        siteSettings,
        assets: mergeAssetsWithOverrides(assetOverrides),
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
        assetsSnap,
        policySnap,
        metaSnap,
        worksSnap,
        roastingSnap,
        notesSnap,
        receiptsSnap,
        noticesSnap,
        radioSnap,
        auditSnap,
        unreadCountSnap,
        recentLettersSnap,
      ] = await Promise.all([
        getDoc(doc(db, 'public_config', 'brand')),
        getDoc(doc(db, 'public_config', 'environment')),
        getDoc(doc(db, 'public_config', 'site_settings')),
        getDoc(doc(db, 'public_config', 'assets_registry')),
        getDoc(doc(db, 'private_config', 'letter_policy')),
        getDoc(doc(db, 'meta', 'migration')),
        getDocs(query(collection(db, 'works'), orderBy('sortOrder', 'asc'), limit(100))),
        getDocs(query(collection(db, 'roasting'), orderBy('sortOrder', 'asc'), limit(50))),
        getDocs(query(collection(db, 'notes'), orderBy('sortOrder', 'asc'), limit(50))),
        getDocs(query(collection(db, 'receipts'), orderBy('sortOrder', 'asc'), limit(50))),
        getDocs(query(collection(db, 'notices'), orderBy('sortOrder', 'asc'), limit(100))),
        getDocs(query(collection(db, 'radio_tracks'), orderBy('sortOrder', 'asc'), limit(100))),
        getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(12))),
        getCountFromServer(query(collection(db, 'letters'), where('status', '==', 'unread'))),
        getDocs(query(collection(db, 'letters'), orderBy('createdAt', 'desc'), limit(8))),
      ]);

      const rawSettingsPayload = settingsSnap.exists()
        ? (settingsSnap.data()?.payload as Partial<SiteSettingsConfig>)
        : undefined;
      const resolvedSeriesCatalog = Array.isArray(rawSettingsPayload?.seriesCatalog)
        ? sanitizeSeriesCatalog(rawSettingsPayload.seriesCatalog)
        : undefined;
      const resolvedWorkMetaMap = rawSettingsPayload?.workMetaMap ?? {};

      const siteSettings: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...(rawSettingsPayload ?? {}),
        menuSortMode: normalizeWorkSortMode(rawSettingsPayload?.menuSortMode),
        seriesCatalog: resolvedSeriesCatalog,
        workMetaMap: resolvedWorkMetaMap,
      };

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
        notes: notesSnap.docs.map((d) => mapNoteFromDoc(d.data())),
        receipts: receiptsSnap.docs.map((d) => mapReceiptFromDoc(d.data())),
        notices: noticesSnap.docs
          .map((d) => mapNoticeFromDoc(d.data()))
          .sort(
            (a, b) =>
              Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
              (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
          ),
        radioTracks: radioSnap.docs.map((d) => mapRadioTrackFromDoc(d.data())),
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
    const ref = doc(db, 'public_config', docId);
    try {
      const existing = await getDoc(ref);
      let nextPayload = payload;
      if (docId === 'site_settings' && existing.exists()) {
        const existingPayload = (existing.data()?.payload as Record<string, unknown>) || {};
        nextPayload = {
          ...payload,
          ...(Object.prototype.hasOwnProperty.call(payload, 'seriesCatalog') ||
          existingPayload.seriesCatalog === undefined
            ? {}
            : {seriesCatalog: existingPayload.seriesCatalog}),
          ...(Object.prototype.hasOwnProperty.call(payload, 'menuSortMode') ||
          existingPayload.menuSortMode === undefined
            ? {}
            : {menuSortMode: existingPayload.menuSortMode}),
          ...(Object.prototype.hasOwnProperty.call(payload, 'workMetaMap') ||
          existingPayload.workMetaMap === undefined
            ? {}
            : {workMetaMap: existingPayload.workMetaMap}),
        };
      }
      const data = {
        configType: docId,
        payload: nextPayload,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      };
      if (existing.exists()) {
        await updateDoc(ref, {
          payload: nextPayload,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, data);
      }
      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_CONFIG', docId, auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `public_config/${docId}`);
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
    const id = work.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('work');
    const workRef = doc(db, 'works', id);
    const settingsRef = doc(db, 'public_config', 'site_settings');

    try {
      const [existingWork, existingSettingsSnap] = await Promise.all([
        getDoc(workRef),
        getDoc(settingsRef),
      ]);

      const rawSettings = existingSettingsSnap.exists()
        ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
        : {};
      const existingSeries = Array.isArray(rawSettings.seriesCatalog)
        ? sanitizeSeriesCatalog(rawSettings.seriesCatalog)
        : undefined;
      const existingMetaMap = {...(rawSettings.workMetaMap ?? {})};

      const matchedSeries =
        work.seriesId && existingSeries
          ? existingSeries.find((s) => s.id === work.seriesId)
          : undefined;

      const resolvedWork: WorkItem = {
        ...work,
        id,
        seriesId: work.seriesId ?? (work.seriesName?.trim() ? makeDeterministicSeriesId(work.seriesName) : ''),
        seriesName: matchedSeries ? matchedSeries.name : work.seriesName ?? '',
        siteEditedAt: options?.stampSiteEdited ? getKstTodayDotDate() : work.siteEditedAt ?? '',
      };

      const basePayload = buildWorkPayload(resolvedWork, id);
      existingMetaMap[id] = buildWorkExtendedMeta(resolvedWork);

      const nextSettingsPayload: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...rawSettings,
        workMetaMap: existingMetaMap,
      };

      const batch = writeBatch(db);
      if (isNewRecord || !existingWork.exists()) {
        batch.set(workRef, {...basePayload, createdAt: serverTimestamp()});
      } else {
        batch.update(workRef, {...basePayload, createdAt: existingWork.data().createdAt});
      }

      if (existingSettingsSnap.exists()) {
        batch.update(settingsRef, {
          payload: nextSettingsPayload,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(settingsRef, {
          configType: 'site_settings',
          payload: nextSettingsPayload,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog(
        isNewRecord ? 'CREATE_WORK' : 'UPDATE_WORK',
        'works',
        basePayload.title
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `works/${id}`);
    }
  },

  async reorderWorksManualBatch(
    updates: Array<{id: string; sortOrder: number}>,
    auditLabel = '작품 수동 정렬 순서 변경'
  ): Promise<void> {
    if (updates.length === 0) return;
    try {
      const batch = writeBatch(db);
      updates.forEach((u) => {
        const cleanId = u.id.replace(/[^a-zA-Z0-9_-]/g, '');
        if (!cleanId) return;
        batch.update(doc(db, 'works', cleanId), {
          sortOrder: Number(u.sortOrder) || 0,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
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
    const settingsRef = doc(db, 'public_config', 'site_settings');

    try {
      const existingSettingsSnap = await getDoc(settingsRef);
      const rawSettings = existingSettingsSnap.exists()
        ? ((existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
        : {};
      const nextMetaMap = {...(rawSettings.workMetaMap ?? {})};

      const batch = writeBatch(db);
      if (params.workUpdates && params.workUpdates.length > 0) {
        const existingSnaps = await Promise.all(
          params.workUpdates.map((w) => getDoc(doc(db, 'works', w.id)))
        );
        params.workUpdates.forEach((w, idx) => {
          const id = w.id.replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) return;
          const snap = existingSnaps[idx];
          const payload = buildWorkPayload(w, id);
          nextMetaMap[id] = buildWorkExtendedMeta(w);
          const workRef = doc(db, 'works', id);
          if (snap.exists()) {
            batch.update(workRef, {...payload, createdAt: snap.data().createdAt});
          } else {
            batch.set(workRef, {...payload, createdAt: serverTimestamp()});
          }
        });
      }

      const nextSettingsPayload: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...rawSettings,
        ...(params.seriesCatalog !== undefined
          ? {seriesCatalog: sanitizeSeriesCatalog(params.seriesCatalog)}
          : {}),
        ...(params.menuSortMode !== undefined
          ? {menuSortMode: normalizeWorkSortMode(params.menuSortMode)}
          : {}),
        workMetaMap: nextMetaMap,
      };

      if (existingSettingsSnap.exists()) {
        batch.update(settingsRef, {
          payload: nextSettingsPayload,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(settingsRef, {
          configType: 'site_settings',
          payload: nextSettingsPayload,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog('UPDATE_MENU_CATALOG', 'site_settings', params.auditLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'public_config/site_settings');
    }
  },

  async deleteWork(id: string, title: string): Promise<void> {
    const uid = auth.currentUser?.uid ?? '';
    const settingsRef = doc(db, 'public_config', 'site_settings');
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'works', id));
      const existingSettingsSnap = await getDoc(settingsRef);
      if (existingSettingsSnap.exists()) {
        const rawSettings = (existingSettingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {};
        if (rawSettings.workMetaMap && id in rawSettings.workMetaMap) {
          const nextMetaMap = {...rawSettings.workMetaMap};
          delete nextMetaMap[id];
          batch.update(settingsRef, {
            payload: {...DEFAULT_SITE_SETTINGS, ...rawSettings, workMetaMap: nextMetaMap},
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      invalidatePublicCache();
      await this.appendAuditLog('DELETE_WORK', 'works', title);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `works/${id}`);
    }
  },

  async saveNotice(notice: NoticeItem, isNewRecord: boolean): Promise<void> {
    const id = notice.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeDocId('notice');
    const ref = doc(db, 'notices', id);
    const payload = buildNoticePayload(notice, id);
    try {
      const existing = await getDoc(ref);
      if (isNewRecord || !existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, {...payload, createdAt: existing.data().createdAt});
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
    const payload = buildRoastingPayload(item, id);
    try {
      const existing = await getDoc(ref);
      if (isNewRecord || !existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, {...payload, createdAt: existing.data().createdAt});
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
    const payload = buildNotePayload(note, id);
    try {
      const existing = await getDoc(ref);
      if (isNewRecord || !existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, {...payload, createdAt: existing.data().createdAt});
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
    const payload = buildReceiptPayload(rcpt, id);
    try {
      const existing = await getDoc(ref);
      if (isNewRecord || !existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, {...payload, createdAt: existing.data().createdAt});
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
    const payload = buildRadioTrackPayload(track, id);
    try {
      const existing = await getDoc(ref);
      if (isNewRecord || !existing.exists()) {
        await setDoc(ref, {...payload, createdAt: serverTimestamp()});
      } else {
        await updateDoc(ref, {...payload, createdAt: existing.data().createdAt});
      }
      invalidatePublicCache();
      await this.appendAuditLog(isNewRecord ? 'CREATE_TRACK' : 'UPDATE_TRACK', 'radio_tracks', payload.title);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `radio_tracks/${id}`);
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
        intervalSeconds: Math.max(5, Math.min(86400, Number(policy.intervalSeconds) || 60)),
        dailyPerIpLimit: Math.max(1, Math.min(100, Number(policy.dailyPerIpLimit) || 5)),
        dailyGlobalLimit: Math.max(1, Math.min(10000, Number(policy.dailyGlobalLimit) || 1000)),
        retentionDays: Math.max(1, Math.min(30, Number(policy.retentionDays) || 2)),
        forbiddenNotice: sanitizeText(policy.forbiddenNotice, 600),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      await this.appendAuditLog('UPDATE_LETTER_POLICY', 'private_config', '익명 쪽지 수신/스팸 제한 설정');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'private_config/letter_policy');
    }
  },

  async listLettersPage(options: {
    folder: 'all' | 'unread' | 'starred' | 'archived' | 'trash';
    pageSize?: number;
    cursorDoc?: QueryDocumentSnapshot<DocumentData> | null;
  }): Promise<{
    items: AdminLetterItem[];
    lastDoc: QueryDocumentSnapshot<DocumentData> | null;
    hasMore: boolean;
  }> {
    const pageSize = options.pageSize ?? 20;
    const colRef = collection(db, 'letters');
    const constraints = [];

    if (options.folder === 'unread') {
      constraints.push(where('status', '==', 'unread'));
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
        })
        .filter((item) => (options.folder === 'all' ? item.status !== 'trash' : true));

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
            })
            .filter((item) => (options.folder === 'all' ? item.status !== 'trash' : true))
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
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    try {
      if (bundle.brand) {
        const brandRef = doc(db, 'public_config', 'brand');
        const brandSnap = await getDoc(brandRef);
        if (overwriteExisting || !brandSnap.exists()) {
          ops.push((batch) =>
            batch.set(brandRef, {
              configType: 'brand',
              payload: bundle.brand,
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
          ops.push((batch) =>
            batch.set(envRef, {
              configType: 'environment',
              payload: bundle.environment,
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
      const settingsRef = doc(db, 'public_config', 'site_settings');
      const settingsSnap = await getDoc(settingsRef);
      const existingSettingsPayload = settingsSnap.exists()
        ? ((settingsSnap.data()?.payload as Partial<SiteSettingsConfig>) ?? {})
        : {};
      const nextWorkMetaMap: Record<string, WorkExtendedMeta> = {
        ...(existingSettingsPayload.workMetaMap ?? {}),
      };
      let shouldWriteSettings = false;
      let nextSettingsPayload: SiteSettingsConfig = {
        ...DEFAULT_SITE_SETTINGS,
        ...existingSettingsPayload,
      };

      if (bundle.siteSettings) {
        if (overwriteExisting || !settingsSnap.exists()) {
          nextSettingsPayload = {
            ...DEFAULT_SITE_SETTINGS,
            ...bundle.siteSettings,
            seriesCatalog: Array.isArray(bundle.siteSettings.seriesCatalog)
              ? sanitizeSeriesCatalog(bundle.siteSettings.seriesCatalog)
              : existingSettingsPayload.seriesCatalog,
            menuSortMode:
              bundle.siteSettings.menuSortMode !== undefined
                ? normalizeWorkSortMode(bundle.siteSettings.menuSortMode)
                : existingSettingsPayload.menuSortMode,
            workMetaMap: {
              ...nextWorkMetaMap,
              ...(bundle.siteSettings.workMetaMap ?? {}),
            },
          };
          shouldWriteSettings = true;
        }
      }

      if (Array.isArray(bundle.seriesCatalog)) {
        if (overwriteExisting || existingSettingsPayload.seriesCatalog === undefined) {
          nextSettingsPayload = {
            ...nextSettingsPayload,
            seriesCatalog: sanitizeSeriesCatalog(bundle.seriesCatalog),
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
          ops.push((batch) =>
            batch.set(assetsRef, {
              configType: 'assets_registry',
              payload: {overrides: bundle.assetOverrides},
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            })
          );
        }
      }

      if (Array.isArray(bundle.works)) {
        for (const [idx, w] of bundle.works.slice(0, 100).entries()) {
          const id = String(w.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'works', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const normalizedWork: WorkItem = {...w, id, sortOrder: w.sortOrder ?? idx + 1};
          const payload = buildWorkPayload(normalizedWork, id);
          const createdAtValue = snap.exists() ? snap.data().createdAt : serverTimestamp();
          ops.push((batch) => batch.set(ref, {...payload, createdAt: createdAtValue}));
          nextWorkMetaMap[id] = buildWorkExtendedMeta(normalizedWork);
          shouldWriteSettings = true;
        }
      }

      if (shouldWriteSettings) {
        const finalSettingsPayload: SiteSettingsConfig = {
          ...nextSettingsPayload,
          workMetaMap: nextWorkMetaMap,
        };
        ops.push((batch) =>
          batch.set(settingsRef, {
            configType: 'site_settings',
            payload: finalSettingsPayload,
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
          const payload = buildRoastingPayload({...r, sortOrder: r.sortOrder ?? idx + 1}, id);
          const createdAtValue = snap.exists() ? snap.data().createdAt : serverTimestamp();
          ops.push((batch) => batch.set(ref, {...payload, createdAt: createdAtValue}));
        }
      }

      if (Array.isArray(bundle.notes)) {
        for (const [idx, n] of bundle.notes.slice(0, 100).entries()) {
          const id = String(n.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'notes', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = buildNotePayload({...n, sortOrder: n.sortOrder ?? idx + 1}, id);
          const createdAtValue = snap.exists() ? snap.data().createdAt : serverTimestamp();
          ops.push((batch) => batch.set(ref, {...payload, createdAt: createdAtValue}));
        }
      }

      if (Array.isArray(bundle.receipts)) {
        for (const [idx, rcpt] of bundle.receipts.slice(0, 100).entries()) {
          const id = String(rcpt.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'receipts', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = buildReceiptPayload({...rcpt, sortOrder: rcpt.sortOrder ?? idx + 1}, id);
          const createdAtValue = snap.exists() ? snap.data().createdAt : serverTimestamp();
          ops.push((batch) => batch.set(ref, {...payload, createdAt: createdAtValue}));
        }
      }

      if (Array.isArray(bundle.notices)) {
        for (const [idx, n] of bundle.notices.slice(0, 100).entries()) {
          const id = String(n.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'notices', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = buildNoticePayload({...n, sortOrder: n.sortOrder ?? idx + 1}, id);
          const createdAtValue = snap.exists() ? snap.data().createdAt : serverTimestamp();
          ops.push((batch) => batch.set(ref, {...payload, createdAt: createdAtValue}));
        }
      }

      if (Array.isArray(bundle.radioTracks)) {
        for (const [idx, t] of bundle.radioTracks.slice(0, 100).entries()) {
          const id = String(t.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const ref = doc(db, 'radio_tracks', id);
          const snap = await getDoc(ref);
          if (snap.exists() && !overwriteExisting) continue;
          const payload = buildRadioTrackPayload({...t, sortOrder: t.sortOrder ?? idx + 1}, id);
          const createdAtValue = snap.exists() ? snap.data().createdAt : serverTimestamp();
          ops.push((batch) => batch.set(ref, {...payload, createdAt: createdAtValue}));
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
        const message = sanitizeText(item.message, 500);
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
};
