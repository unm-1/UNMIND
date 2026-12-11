import type {
  P2FlavorProfile,
  ReceiptEntry,
  RoastLevelCode,
  WorkExtendedMeta,
  WorkExternalLink,
  WorkExternalLinkKind,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../types/cafe';
import {
  inferLegacyRoastLevelCode,
  isValidRoastLevelCode,
  normalizeFlavorProfile,
  normalizePairingDessertMode,
  normalizePairingDrinkMode,
  normalizeRoastLevelCode,
  ROAST_LEVEL_MAP,
} from './roastingPairing';

export const WORK_SORT_MODE_LABELS: Record<WorkSortMode, string> = {
  manual: '수동 정렬',
  latest_release: '최신 출시순',
  oldest_release: '오래된 출시순',
  work_updated: '실제 작품 업데이트순',
  title_asc: '작품명순',
};

export const EXTERNAL_LINK_KIND_LABELS: Record<WorkExternalLinkKind, string> = {
  intro: '작품 소개 사이트',
  ost: '작품 OST',
  archive: '설정 / 아카이브',
  other: '기타 링크',
};

export function sanitizeCatalogUrl(raw?: string): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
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

export function sanitizeCatalogText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    // Strip unsafe control characters except tab and newline
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Current calendar date in KST (Asia/Seoul, UTC+9) formatted as YYYY.MM.DD.
 */
export function getKstTodayDotDate(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

/**
 * Parses flexible date notations like "2026.12.05", "2026-11-28", "2026.08", "2026"
 * into a comparable numeric score YYYYMMDD (0 when empty or invalid).
 */
export function parseDateSortScore(dateStr?: string): number {
  const cleaned = (dateStr ?? '').trim();
  if (!cleaned) return 0;
  const match = cleaned.match(/^(\d{4})(?:[.\-/](\d{1,2})(?:[.\-/](\d{1,2}))?)?/);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = match[2] ? Math.min(12, Math.max(1, Number(match[2]))) : 1;
  const day = match[3] ? Math.min(31, Math.max(1, Number(match[3]))) : 1;
  if (!Number.isFinite(year) || year < 1900 || year > 2999) return 0;
  return year * 10000 + month * 100 + day;
}

export function makeDeterministicSeriesId(name: string): string {
  const normalized = name.trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const hex = (hash >>> 0).toString(36);
  return slug ? `ser-${slug}-${hex}` : `ser-${hex}`;
}

export function sanitizeWorkExternalLinks(links?: WorkExternalLink[]): WorkExternalLink[] {
  if (!Array.isArray(links)) return [];
  return links
    .slice(0, 12)
    .map((item, idx): WorkExternalLink | null => {
      if (!item || typeof item !== 'object') return null;
      const safeUrl = sanitizeCatalogUrl(item.url);
      const label = sanitizeCatalogText(item.label, 80);
      if (!safeUrl && !label) return null;
      const kind: WorkExternalLinkKind =
        item.kind === 'intro' || item.kind === 'ost' || item.kind === 'archive'
          ? item.kind
          : 'other';
      return {
        id:
          sanitizeCatalogText(item.id, 64).replace(/[^a-zA-Z0-9_-]/g, '') ||
          `ext-${idx + 1}`,
        label: label || EXTERNAL_LINK_KIND_LABELS[kind],
        url: safeUrl,
        kind,
        enabled: item.enabled !== false,
      };
    })
    .filter((entry): entry is WorkExternalLink => entry !== null);
}

/**
 * Recursively removes `undefined`, functions, and symbols from plain objects/arrays
 * and normalizes non-finite numbers (`NaN`, `Infinity`) to `0` so Firestore
 * `set` / `update` / `WriteBatch` / `Transaction` payloads never fail validation.
 * Preserves Firestore sentinels (e.g. `serverTimestamp()`), `Timestamp`, and `Date`.
 */
export function sanitizeFirestoreValue<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as T;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value !== 'object') {
    return null as T;
  }
  if (Array.isArray(value)) {
    const cleanedArr: unknown[] = [];
    for (const item of value) {
      if (
        item === undefined ||
        typeof item === 'function' ||
        typeof item === 'symbol' ||
        typeof item === 'bigint'
      ) {
        continue;
      }
      cleanedArr.push(sanitizeFirestoreValue(item));
    }
    return cleanedArr as unknown as T;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const cleanedObj: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (
      val === undefined ||
      typeof val === 'function' ||
      typeof val === 'symbol' ||
      typeof val === 'bigint'
    ) {
      continue;
    }
    cleanedObj[key] = sanitizeFirestoreValue(val);
  }
  return cleanedObj as T;
}

export function sanitizeSeriesCatalog(seriesList?: WorkSeriesItem[]): WorkSeriesItem[] {
  if (!Array.isArray(seriesList)) return [];
  const seenIds = new Set<string>();
  const cleaned: WorkSeriesItem[] = [];
  seriesList.slice(0, 60).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const name = sanitizeCatalogText(item.name, 120);
    if (!name) return;
    const rawId = String(item.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
    const id = rawId && !seenIds.has(rawId) ? rawId : makeDeterministicSeriesId(`${name}-${idx}`);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    const safeCoverUrl = sanitizeCatalogUrl(item.coverUrl);
    const entry: WorkSeriesItem = {
      id,
      name,
      description: sanitizeCatalogText(item.description ?? '', 600),
      ...(safeCoverUrl ? {coverUrl: safeCoverUrl} : {}),
      sortOrder: Number.isFinite(item.sortOrder) ? Number(item.sortOrder) : idx + 1,
      isPublic: item.isPublic !== false,
    };
    cleaned.push(sanitizeFirestoreValue(entry));
  });
  return cleaned.sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko')
  );
}

export function normalizeWorkSortMode(raw: unknown): WorkSortMode {
  if (
    raw === 'manual' ||
    raw === 'latest_release' ||
    raw === 'oldest_release' ||
    raw === 'work_updated' ||
    raw === 'title_asc'
  ) {
    return raw;
  }
  return 'manual';
}

export function mergeWorkWithMeta(
  work: WorkItem,
  meta?: WorkExtendedMeta,
  seriesList?: WorkSeriesItem[]
): WorkItem {
  const effectiveSeriesList = seriesList ?? [];
  const matchedSeries =
    (meta?.seriesId ? effectiveSeriesList.find((s) => s.id === meta.seriesId) : undefined) ??
    (work.seriesId ? effectiveSeriesList.find((s) => s.id === work.seriesId) : undefined) ??
    (work.seriesName?.trim()
      ? effectiveSeriesList.find(
          (s) => s.name.trim().toLowerCase() === work.seriesName!.trim().toLowerCase()
        )
      : undefined);

  const resolvedSeriesId =
    meta?.seriesId !== undefined
      ? meta.seriesId || undefined
      : matchedSeries?.id ??
        (work.seriesName?.trim() ? makeDeterministicSeriesId(work.seriesName.trim()) : undefined);

  const resolvedSeriesName =
    meta?.seriesId === ''
      ? undefined
      : matchedSeries?.name ?? (work.seriesName?.trim() || undefined);

  const crackUrl =
    meta?.crackUrl !== undefined
      ? sanitizeCatalogUrl(meta.crackUrl)
      : sanitizeCatalogUrl(work.crackUrl ?? work.externalUrl);

  const crackLabel =
    meta?.crackLabel !== undefined
      ? sanitizeCatalogText(meta.crackLabel, 120)
      : sanitizeCatalogText(work.crackLabel ?? work.platformLabel, 120);

  const crackEnabled =
    meta?.crackEnabled !== undefined
      ? Boolean(meta.crackEnabled)
      : work.crackEnabled !== undefined
        ? Boolean(work.crackEnabled)
        : true;

  const externalLinks =
    meta?.externalLinks !== undefined
      ? sanitizeWorkExternalLinks(meta.externalLinks)
      : sanitizeWorkExternalLinks(work.externalLinks);

  const metaRoastCode = normalizeRoastLevelCode(meta?.roastLevelCode);
  let resolvedRoastCode: RoastLevelCode | undefined;
  let resolvedRoastLevel = work.roastLevel;

  if (metaRoastCode === '') {
    resolvedRoastCode = undefined;
    resolvedRoastLevel = '';
  } else if (metaRoastCode && isValidRoastLevelCode(metaRoastCode)) {
    resolvedRoastCode = metaRoastCode;
    resolvedRoastLevel = ROAST_LEVEL_MAP[metaRoastCode].label;
  } else if (work.roastLevelCode && isValidRoastLevelCode(work.roastLevelCode)) {
    resolvedRoastCode = work.roastLevelCode;
    resolvedRoastLevel = ROAST_LEVEL_MAP[work.roastLevelCode].label;
  } else {
    resolvedRoastCode = inferLegacyRoastLevelCode(work.roastLevel);
  }

  let resolvedFlavorProfile: P2FlavorProfile;
  if (meta?.flavorProfile !== undefined) {
    resolvedFlavorProfile = normalizeFlavorProfile(meta.flavorProfile);
  } else if (work.flavorProfile !== undefined) {
    resolvedFlavorProfile = normalizeFlavorProfile(work.flavorProfile);
  } else {
    resolvedFlavorProfile = normalizeFlavorProfile({
      sweetness: work.flavor?.sweetness,
      tension: work.flavor?.tension,
      body: work.flavor?.darkness,
      depth: work.flavor?.immersion,
    });
  }

  const pairingDrinkMode =
    normalizePairingDrinkMode(meta?.pairingDrinkMode) ??
    normalizePairingDrinkMode(work.pairingDrinkMode);
  const pairingDrinkId = sanitizeCatalogText(
    meta?.pairingDrinkId ?? work.pairingDrinkId ?? '',
    80
  ).replace(/[^a-zA-Z0-9_-]/g, '');
  const pairingDrinkCustom = sanitizeCatalogText(
    meta?.pairingDrinkCustom ?? work.pairingDrinkCustom ?? '',
    160
  );
  const pairingDrinkName = sanitizeCatalogText(
    meta?.pairingDrinkName ?? work.pairingDrinkName ?? '',
    160
  );

  const pairingDessertMode =
    normalizePairingDessertMode(meta?.pairingDessertMode) ??
    normalizePairingDessertMode(work.pairingDessertMode);
  const pairingDessertId = sanitizeCatalogText(
    meta?.pairingDessertId ?? work.pairingDessertId ?? '',
    80
  ).replace(/[^a-zA-Z0-9_-]/g, '');
  const pairingDessertCustom = sanitizeCatalogText(
    meta?.pairingDessertCustom ?? work.pairingDessertCustom ?? '',
    160
  );
  const pairingDessertName = sanitizeCatalogText(
    meta?.pairingDessertName ?? work.pairingDessertName ?? '',
    160
  );

  const pairingImageUrl = sanitizeCatalogUrl(
    meta?.pairingImageUrl !== undefined ? meta.pairingImageUrl : work.pairingImageUrl
  );
  const baristaComment = sanitizeCatalogText(
    meta?.baristaComment !== undefined ? meta.baristaComment : work.baristaComment ?? '',
    600
  );
  const pairingPublished =
    meta?.pairingPublished !== undefined
      ? Boolean(meta.pairingPublished)
      : work.pairingPublished !== undefined
        ? Boolean(work.pairingPublished)
        : true;

  return {
    ...work,
    seriesId: resolvedSeriesId,
    seriesName: resolvedSeriesName,
    roastLevel: resolvedRoastLevel,
    roastLevelCode: resolvedRoastCode,
    flavorProfile: resolvedFlavorProfile,
    pairingDrinkMode,
    pairingDrinkId,
    pairingDrinkCustom,
    pairingDrinkName,
    pairingDessertMode,
    pairingDessertId,
    pairingDessertCustom,
    pairingDessertName,
    pairingImageUrl,
    baristaComment,
    pairingPublished,
    workUpdatedAt:
      meta?.workUpdatedAt !== undefined
        ? sanitizeCatalogText(meta.workUpdatedAt, 32)
        : sanitizeCatalogText(work.workUpdatedAt ?? '', 32),
    siteEditedAt:
      meta?.siteEditedAt !== undefined
        ? sanitizeCatalogText(meta.siteEditedAt, 32)
        : sanitizeCatalogText(work.siteEditedAt ?? '', 32),
    isSeasonal:
      meta?.isSeasonal !== undefined
        ? Boolean(meta.isSeasonal)
        : work.isSeasonal !== undefined
          ? Boolean(work.isSeasonal)
          : work.category === 'seasonal',
    showExternalLinks:
      meta?.showExternalLinks !== undefined
        ? Boolean(meta.showExternalLinks)
        : work.showExternalLinks !== undefined
          ? Boolean(work.showExternalLinks)
          : true,
    crackUrl,
    crackLabel: crackLabel || 'CRACK에서 플레이',
    crackEnabled,
    externalLinks,
  };
}

export function buildWorkExtendedMeta(work: WorkItem): WorkExtendedMeta {
  const roastCode: RoastLevelCode | '' =
    work.roastLevelCode && isValidRoastLevelCode(work.roastLevelCode)
      ? work.roastLevelCode
      : '';
  const normalizedFlavor = work.flavorProfile
    ? normalizeFlavorProfile(work.flavorProfile)
    : undefined;
  const drinkMode = normalizePairingDrinkMode(work.pairingDrinkMode);
  const dessertMode = normalizePairingDessertMode(work.pairingDessertMode);

  return sanitizeFirestoreValue({
    seriesId: sanitizeCatalogText(work.seriesId ?? '', 80).replace(/[^a-zA-Z0-9_-]/g, ''),
    workUpdatedAt: sanitizeCatalogText(work.workUpdatedAt ?? '', 32),
    siteEditedAt: sanitizeCatalogText(work.siteEditedAt ?? '', 32),
    isSeasonal:
      work.isSeasonal !== undefined ? Boolean(work.isSeasonal) : work.category === 'seasonal',
    showExternalLinks: work.showExternalLinks !== false,
    crackUrl: sanitizeCatalogUrl(work.crackUrl ?? work.externalUrl),
    crackLabel: sanitizeCatalogText(work.crackLabel ?? work.platformLabel, 120) || 'CRACK에서 플레이',
    crackEnabled: work.crackEnabled !== false,
    externalLinks: sanitizeWorkExternalLinks(work.externalLinks),
    roastLevelCode: roastCode,
    ...(normalizedFlavor ? {flavorProfile: normalizedFlavor} : {}),
    ...(drinkMode ? {pairingDrinkMode: drinkMode} : {}),
    pairingDrinkId: sanitizeCatalogText(work.pairingDrinkId ?? '', 80).replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    ),
    pairingDrinkCustom: sanitizeCatalogText(work.pairingDrinkCustom ?? '', 160),
    pairingDrinkName: sanitizeCatalogText(work.pairingDrinkName ?? '', 160),
    ...(dessertMode ? {pairingDessertMode: dessertMode} : {}),
    pairingDessertId: sanitizeCatalogText(work.pairingDessertId ?? '', 80).replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    ),
    pairingDessertCustom: sanitizeCatalogText(work.pairingDessertCustom ?? '', 160),
    pairingDessertName: sanitizeCatalogText(work.pairingDessertName ?? '', 160),
    pairingImageUrl: sanitizeCatalogUrl(work.pairingImageUrl),
    baristaComment: sanitizeCatalogText(work.baristaComment ?? '', 600),
    pairingPublished: work.pairingPublished !== false,
  });
}

/**
 * Resolves effective series list:
 * - If admin explicitly saved `configuredSeries` (even an empty array after deleting all series),
 *   respect `configuredSeries` and do not resurrect deleted series.
 * - If `configuredSeries` is undefined (pre-P1 existing DB), non-destructively derive virtual series
 *   entries from distinct `work.seriesName` values in order of first appearance.
 */
export function resolveEffectiveSeriesCatalog(
  works: WorkItem[],
  configuredSeries?: WorkSeriesItem[]
): WorkSeriesItem[] {
  if (Array.isArray(configuredSeries)) {
    return sanitizeSeriesCatalog(configuredSeries);
  }
  const map = new Map<string, WorkSeriesItem>();
  const sortedWorks = [...works].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  sortedWorks.forEach((w) => {
    const rawName = w.seriesName?.trim();
    if (!rawName) return;
    const id = w.seriesId || makeDeterministicSeriesId(rawName);
    if (!map.has(id)) {
      map.set(id, {
        id,
        name: rawName,
        description: '',
        sortOrder: map.size + 1,
        isPublic: true,
      });
    }
  });
  return Array.from(map.values());
}

export function sortWorksByMode(works: WorkItem[], mode: WorkSortMode): WorkItem[] {
  const list = [...works];
  const byManual = (a: WorkItem, b: WorkItem) =>
    (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.title.localeCompare(b.title, 'ko');

  if (mode === 'manual') {
    return list.sort(byManual);
  }
  if (mode === 'latest_release') {
    return list.sort(
      (a, b) =>
        parseDateSortScore(b.releasedAt) - parseDateSortScore(a.releasedAt) || byManual(a, b)
    );
  }
  if (mode === 'oldest_release') {
    return list.sort((a, b) => {
      const sa = parseDateSortScore(a.releasedAt) || Number.MAX_SAFE_INTEGER;
      const sb = parseDateSortScore(b.releasedAt) || Number.MAX_SAFE_INTEGER;
      return sa - sb || byManual(a, b);
    });
  }
  if (mode === 'work_updated') {
    return list.sort((a, b) => {
      const sa =
        parseDateSortScore(a.workUpdatedAt) || parseDateSortScore(a.releasedAt);
      const sb =
        parseDateSortScore(b.workUpdatedAt) || parseDateSortScore(b.releasedAt);
      return sb - sa || byManual(a, b);
    });
  }
  // title_asc
  return list.sort(
    (a, b) => a.title.localeCompare(b.title, 'ko') || byManual(a, b)
  );
}

/**
 * Sorts series items according to active sort mode.
 * When `onlyPublicWorksForDate` is true, date metrics for auto-sorting inspect ONLY
 * public works (`w.isPublic !== false`) inside each series so unpublished drafts do not
 * pull a series to the top of the public menu board.
 */
export function sortSeriesByMode(
  seriesList: WorkSeriesItem[],
  works: WorkItem[],
  mode: WorkSortMode,
  onlyPublicWorksForDate = true
): WorkSeriesItem[] {
  const list = [...seriesList];
  const byManual = (a: WorkSeriesItem, b: WorkSeriesItem) =>
    a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko');

  if (mode === 'manual') {
    return list.sort(byManual);
  }
  if (mode === 'title_asc') {
    return list.sort((a, b) => a.name.localeCompare(b.name, 'ko') || byManual(a, b));
  }

  const getSeriesWorks = (series: WorkSeriesItem) =>
    works.filter((w) => {
      if (onlyPublicWorksForDate && w.isPublic === false) return false;
      return (
        (w.seriesId && w.seriesId === series.id) ||
        (!w.seriesId &&
          w.seriesName &&
          w.seriesName.trim().toLowerCase() === series.name.trim().toLowerCase())
      );
    });

  if (mode === 'latest_release') {
    return list.sort((a, b) => {
      const maxA = Math.max(0, ...getSeriesWorks(a).map((w) => parseDateSortScore(w.releasedAt)));
      const maxB = Math.max(0, ...getSeriesWorks(b).map((w) => parseDateSortScore(w.releasedAt)));
      return maxB - maxA || byManual(a, b);
    });
  }

  if (mode === 'oldest_release') {
    return list.sort((a, b) => {
      const scoresA = getSeriesWorks(a)
        .map((w) => parseDateSortScore(w.releasedAt))
        .filter((n) => n > 0);
      const scoresB = getSeriesWorks(b)
        .map((w) => parseDateSortScore(w.releasedAt))
        .filter((n) => n > 0);
      const minA = scoresA.length > 0 ? Math.min(...scoresA) : Number.MAX_SAFE_INTEGER;
      const minB = scoresB.length > 0 ? Math.min(...scoresB) : Number.MAX_SAFE_INTEGER;
      return minA - minB || byManual(a, b);
    });
  }

  // work_updated
  return list.sort((a, b) => {
    const maxA = Math.max(
      0,
      ...getSeriesWorks(a).map(
        (w) => parseDateSortScore(w.workUpdatedAt) || parseDateSortScore(w.releasedAt)
      )
    );
    const maxB = Math.max(
      0,
      ...getSeriesWorks(b).map(
        (w) => parseDateSortScore(w.workUpdatedAt) || parseDateSortScore(w.releasedAt)
      )
    );
    return maxB - maxA || byManual(a, b);
  });
}

export function getSeasonalWorks(works: WorkItem[]): WorkItem[] {
  const seen = new Set<string>();
  return works
    .filter((w) => {
      if (w.isPublic === false) return false;
      const matches = Boolean(w.isNew) || Boolean(w.isSeasonal) || w.category === 'seasonal';
      if (!matches || seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    })
    .sort(
      (a, b) =>
        parseDateSortScore(b.releasedAt) - parseDateSortScore(a.releasedAt) ||
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        a.title.localeCompare(b.title, 'ko')
    );
}

export function getBaristaPickWorks(works: WorkItem[]): WorkItem[] {
  const seen = new Set<string>();
  return works
    .filter((w) => {
      if (w.isPublic === false || !w.isFeatured) return false;
      if (seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    })
    .sort((a, b) => {
      const sa = parseDateSortScore(a.workUpdatedAt) || parseDateSortScore(a.releasedAt);
      const sb = parseDateSortScore(b.workUpdatedAt) || parseDateSortScore(b.releasedAt);
      return (
        sb - sa ||
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        a.title.localeCompare(b.title, 'ko')
      );
    });
}

export function sortReceiptsByWorkUpdate(
  receipts: ReceiptEntry[],
  works: WorkItem[]
): ReceiptEntry[] {
  const workMap = new Map<string, WorkItem>();
  works.forEach((w) => {
    workMap.set(w.id, w);
  });
  return [...receipts].sort((a, b) => {
    const workA = a.workId ? workMap.get(a.workId) : undefined;
    const workB = b.workId ? workMap.get(b.workId) : undefined;
    const scoreA =
      parseDateSortScore(workA?.workUpdatedAt) ||
      parseDateSortScore(a.updatedAt) ||
      parseDateSortScore(workA?.releasedAt);
    const scoreB =
      parseDateSortScore(workB?.workUpdatedAt) ||
      parseDateSortScore(b.updatedAt) ||
      parseDateSortScore(workB?.releasedAt);
    return scoreB - scoreA || (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });
}

export function getVisibleWorkLinks(work: WorkItem): {
  crackLink: {label: string; url: string} | null;
  extraLinks: WorkExternalLink[];
} {
  if (work.showExternalLinks === false) {
    return {crackLink: null, extraLinks: []};
  }
  const crackRawUrl = sanitizeCatalogUrl(work.crackUrl ?? work.externalUrl);
  const crackEnabled = work.crackEnabled !== false;
  const crackLink =
    crackEnabled && crackRawUrl
      ? {
          label: sanitizeCatalogText(work.crackLabel ?? work.platformLabel, 120) || 'CRACK에서 플레이',
          url: crackRawUrl,
        }
      : null;

  const extraLinks = sanitizeWorkExternalLinks(work.externalLinks).filter(
    (link) => link.enabled && Boolean(link.url)
  );

  return {crackLink, extraLinks};
}

export function isWorkInSeries(work: WorkItem, series: WorkSeriesItem): boolean {
  if (work.seriesId) {
    return work.seriesId === series.id;
  }
  return Boolean(
    work.seriesName?.trim() &&
      work.seriesName.trim().toLowerCase() === series.name.trim().toLowerCase()
  );
}
