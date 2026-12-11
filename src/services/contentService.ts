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
import {CAFE_ASSETS} from '../data/assets';
import {mergeWorkWithMeta} from '../utils/workCatalog';
import type {
  AssetSlot,
  BaristaNote,
  FaqItem,
  NavDirectoryItem,
  NoticeItem,
  RadioLyricLine,
  RadioTrack,
  ReceiptEntry,
  RoastingProject,
  SiteBrandConfig,
  WorkItem,
} from '../types/cafe';

export const OST_JSON_PATH = '/assets/aistudio/ost_all_11_0139cceb.json';

interface RawOstEntry {
  project: string;
  character: string;
  latin?: string;
  title: string;
  url: string;
  lyrics?: RadioLyricLine[];
}

export interface CafeContentSnapshot {
  isPreviewMode: boolean;
  phaseLabel: string;
  brand: SiteBrandConfig;
  directory: NavDirectoryItem[];
  works: WorkItem[];
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  notices: NoticeItem[];
  faqs: FaqItem[];
  assets: Record<string, AssetSlot>;
}

/**
 * Service abstraction layer prepared for future Cloudflare Workers / D1 / R2 integration.
 */
export const contentService = {
  getSnapshot(): CafeContentSnapshot {
    return {
      isPreviewMode: false,
      phaseLabel: 'FIREBASE LIVE CMS',
      brand: BRAND_CONFIG,
      directory: NAV_DIRECTORY,
      works: PREVIEW_WORKS.map((w) => mergeWorkWithMeta(w)),
      roasting: PREVIEW_ROASTING,
      notes: PREVIEW_NOTES,
      receipts: PREVIEW_RECEIPTS,
      notices: PREVIEW_NOTICES,
      faqs: PREVIEW_FAQS,
      assets: CAFE_ASSETS,
    };
  },

  async loadOstTracks(): Promise<RadioTrack[]> {
    const res = await fetch(OST_JSON_PATH);
    if (!res.ok) {
      throw new Error(`OST 목록을 불러오지 못했습니다 (${res.status})`);
    }
    const raw: RawOstEntry[] = await res.json();
    return raw.map((item, idx) => ({
      id: `ost-${idx + 1}`,
      trackNo: `TRACK ${String(idx + 1).padStart(2, '0')}`,
      project: item.project,
      character: item.character,
      latin: item.latin,
      title: item.title,
      url: item.url,
      lyrics: Array.isArray(item.lyrics) ? item.lyrics : [],
    }));
  },
};
