import {collection, getDocs, limit, query} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';

export type PostViewType =
  | 'work'
  | 'note'
  | 'receipt'
  | 'notice'
  | 'roasting'
  | 'scrapbook'
  | 'radio';

export const POST_VIEW_TYPE_LABELS: Record<PostViewType, string> = {
  work: '작품',
  scrapbook: '스크랩북',
  note: '바리스타 노트',
  notice: '공지·방명록',
  receipt: '업데이트 영수증',
  roasting: '로스팅 예정작',
  radio: '라디오 OST',
};

const SESSION_KEY = 'unmind_viewed_items_v1';
const ITEM_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;
const memoryViewed = new Set<string>();

export function makePostViewKey(itemType: PostViewType, itemId: string): string {
  return `${itemType}__${itemId}`;
}

export function getViewCount(
  map: Record<string, number> | undefined,
  itemType: PostViewType,
  itemId: string
): number {
  if (!map || !itemId) return 0;
  return map[makePostViewKey(itemType, itemId)] ?? 0;
}

function readSessionViewed(): Set<string> {
  const result = new Set<string>(memoryViewed);
  if (typeof window === 'undefined') return result;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (typeof entry === 'string') result.add(entry);
      }
    }
  } catch {
    // ignore storage errors
  }
  return result;
}

function markSessionViewed(viewKey: string): void {
  memoryViewed.add(viewKey);
  if (typeof window === 'undefined') return;
  try {
    const set = readSessionViewed();
    set.add(viewKey);
    const trimmed = Array.from(set).slice(-300);
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

/**
 * Records a single visitor view for an item once per browser session.
 * Silently skips on /admin routes so admin checks do not inflate visitor counts.
 */
export function recordPostView(itemType: PostViewType, itemId: string | undefined | null): void {
  if (typeof window === 'undefined') return;
  const normalizedId = String(itemId ?? '').trim();
  if (!normalizedId || !ITEM_ID_REGEX.test(normalizedId)) return;
  if (window.location.pathname.startsWith('/admin')) return;

  const viewKey = makePostViewKey(itemType, normalizedId);
  if (readSessionViewed().has(viewKey)) return;
  markSessionViewed(viewKey);

  try {
    const payload = JSON.stringify({itemType, itemId: normalizedId});
    void fetch('/api/views', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: payload,
      keepalive: true,
    }).catch(() => {
      // swallow network errors silently for visitors
    });
  } catch {
    // ignore
  }
}

/**
 * Admin-only read of post_views collection.
 * Returns a lookup map keyed by `${itemType}__${itemId}` -> count.
 */
export async function fetchAdminPostViews(): Promise<Record<string, number>> {
  const map: Record<string, number> = {};
  try {
    const snap = await getDocs(query(collection(db, 'post_views'), limit(500)));
    snap.docs.forEach((d) => {
      const data = d.data();
      const id = String(data.id ?? d.id);
      const rawCount = Number(data.count ?? 0);
      if (id && Number.isFinite(rawCount) && rawCount >= 0) {
        map[id] = Math.trunc(rawCount);
      }
    });
    return map;
  } catch (error) {
    // Gracefully return empty map if rules are not yet deployed, while logging permission context
    if (error && typeof error === 'object' && 'code' in error && (error as {code?: string}).code === 'permission-denied') {
      return {};
    }
    handleFirestoreError(error, OperationType.LIST, 'post_views');
    return map;
  }
}
