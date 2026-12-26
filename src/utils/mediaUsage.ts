import type {
  BaristaNote,
  CafeDecorPlacement,
  NoticeItem,
  PixelCollectionItem,
  RadioTrack,
  RoastingProject,
  ScrapbookPost,
  SiteBrandConfig,
  SiteSettingsConfig,
  WorkItem,
} from '../types/cafe';

export interface MediaUsageSource {
  brand: SiteBrandConfig;
  siteSettings: SiteSettingsConfig;
  assetOverrides: Record<string, string>;
  works: WorkItem[];
  roasting: RoastingProject[];
  notes: BaristaNote[];
  notices: NoticeItem[];
  radioTracks: RadioTrack[];
  pixelCollection: PixelCollectionItem[];
  cafeDecor: CafeDecorPlacement[];
  scrapbookPosts?: ScrapbookPost[];
}

export type MediaUsageMap = Map<string, string[]>;

const UPLOAD_PATH_REGEX = /\/uploads\/(?:(?:images|dots|audio|lyrics)\/)?[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.(?:png|jpg|jpeg|gif|webp|mp3|lrc)/gi;

function extractUploadKeysFromText(text: string | undefined | null): string[] {
  if (!text) return [];
  const matches = text.match(UPLOAD_PATH_REGEX);
  if (!matches) return [];
  return matches.map((m) => m.replace(/^\/uploads\//i, ''));
}

function recordKeys(map: MediaUsageMap, text: string | undefined | null, label: string): void {
  const keys = extractUploadKeysFromText(text);
  if (keys.length === 0) return;
  for (const key of keys) {
    const existing = map.get(key);
    if (!existing) {
      map.set(key, [label]);
    } else if (!existing.includes(label)) {
      existing.push(label);
    }
  }
}

/**
 * Scans the already-loaded admin bundle for references to `/uploads/...` R2 keys.
 * Zero additional Firestore reads required.
 */
export function buildMediaUsageMap(source: MediaUsageSource | null | undefined): MediaUsageMap {
  const map: MediaUsageMap = new Map();
  if (!source) return map;

  recordKeys(map, source.brand.faviconUrl, '설정 · 파비콘');

  for (const [slotKey, url] of Object.entries(source.assetOverrides ?? {})) {
    recordKeys(map, url, `이미지 교체 · ${slotKey}`);
  }

  for (const ser of source.siteSettings.seriesCatalog ?? []) {
    recordKeys(map, ser.coverUrl, `시리즈 [${ser.name}] 대표 이미지`);
  }

  for (const menu of source.siteSettings.pairingMenuCatalog ?? []) {
    recordKeys(map, menu.imageUrl, `페어링 메뉴 [${menu.name}] 이미지`);
  }

  for (const guest of source.siteSettings.cafeGuests ?? []) {
    recordKeys(map, guest.imageUrl, `손님 캐릭터 [${guest.name}]`);
  }

  for (const work of source.works ?? []) {
    recordKeys(map, work.thumbnailUrl, `작품 [${work.title}] 썸네일`);
    recordKeys(map, work.pairingImageUrl, `작품 [${work.title}] 페어링 이미지`);
    recordKeys(map, work.summary, `작품 [${work.title}] 소개 본문`);
  }

  for (const r of source.roasting ?? []) {
    recordKeys(map, r.previewNote, `로스팅 [${r.workingTitle}] 티저 메모`);
  }

  for (const n of source.notes ?? []) {
    const body = (n.paragraphs ?? []).join('\n');
    recordKeys(map, body, `바리스타 노트 [${n.title}]`);
  }

  for (const notice of source.notices ?? []) {
    recordKeys(map, notice.content, `공지사항 [${notice.title}]`);
  }

  for (const track of source.radioTracks ?? []) {
    recordKeys(map, track.url, `라디오 [${track.title}] 음원`);
    recordKeys(map, track.coverUrl, `라디오 [${track.title}] 앨범 커버`);
  }

  for (const item of source.pixelCollection ?? []) {
    recordKeys(map, item.imageUrl, `도트 보관함 [${item.name}]`);
  }

  for (const decor of source.cafeDecor ?? []) {
    recordKeys(map, decor.imageUrl, `카페 장식 [${decor.name || decor.id}]`);
  }

  for (const post of source.scrapbookPosts ?? []) {
    recordKeys(map, post.thumbnailUrl, `SCRAPBOOK [${post.title}] 썸네일`);
    recordKeys(map, post.content, `SCRAPBOOK [${post.title}] 본문`);
  }

  return map;
}

export function getMediaUsages(
  map: MediaUsageMap,
  item: {key: string; url?: string}
): string[] {
  const direct = map.get(item.key);
  if (direct && direct.length > 0) return direct;
  if (item.url) {
    const matched = extractUploadKeysFromText(item.url);
    for (const k of matched) {
      const hit = map.get(k);
      if (hit && hit.length > 0) return hit;
    }
  }
  return [];
}
