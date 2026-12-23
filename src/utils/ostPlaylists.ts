import type {AssetSlot, RadioTrack, WorkItem} from '../types/cafe';

export const ALL_OST_PLAYLIST_KEY = 'ALL';

export interface OstPlaylistGroup {
  key: string;
  title: string;
  koreanTitle?: string;
  workId?: string;
  workCode?: string;
  coverUrl?: string;
  tracks: RadioTrack[];
}

function normalizeLabel(raw: string | undefined): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase();
}

/**
 * Groups OST tracks into per-work playlists.
 * Matches tracks to works via `workId` first, then falls back to `project`
 * title matching so tracks from the same work never split into duplicate cards.
 */
export function buildOstPlaylistGroups(
  tracks: RadioTrack[],
  works: WorkItem[] = [],
  assets: Record<string, AssetSlot> = {}
): OstPlaylistGroup[] {
  const workById = new Map<string, WorkItem>();
  const workByTitle = new Map<string, WorkItem>();

  for (const work of works) {
    workById.set(work.id, work);
    const enTitle = normalizeLabel(work.title);
    const koTitle = normalizeLabel(work.koreanTitle);
    if (enTitle) workByTitle.set(enTitle, work);
    if (koTitle) workByTitle.set(koTitle, work);
  }

  const groupMap = new Map<string, OstPlaylistGroup>();

  for (const track of tracks) {
    const rawWorkId = (track.workId ?? '').trim();
    const rawProject = (track.project ?? '').trim();
    const matchedWork =
      (rawWorkId ? workById.get(rawWorkId) : undefined) ??
      (rawProject ? workByTitle.get(normalizeLabel(rawProject)) : undefined);

    const key = matchedWork
      ? `work:${matchedWork.id}`
      : rawWorkId
        ? `work:${rawWorkId}`
        : `project:${normalizeLabel(rawProject) || '기타 ost'}`;

    const existing = groupMap.get(key);
    if (existing) {
      existing.tracks.push(track);
      if (!existing.coverUrl && track.coverUrl) {
        existing.coverUrl = track.coverUrl;
      }
      continue;
    }

    const workCover = matchedWork
      ? matchedWork.thumbnailUrl || assets[matchedWork.coverAssetKey]?.src
      : undefined;

    groupMap.set(key, {
      key,
      title: matchedWork?.title || rawProject || '기타 OST',
      koreanTitle: matchedWork?.koreanTitle || undefined,
      workId: matchedWork?.id || rawWorkId || undefined,
      workCode: matchedWork?.code || undefined,
      coverUrl: workCover || track.coverUrl || undefined,
      tracks: [track],
    });
  }

  return Array.from(groupMap.values());
}

/**
 * Resolves the active playback queue for a given playlist key.
 * Falls back to all tracks if `playlistKey` is `ALL` or no longer matches any group.
 */
export function resolvePlaylistTracks(
  groups: OstPlaylistGroup[],
  allTracks: RadioTrack[],
  playlistKey: string
): RadioTrack[] {
  if (!playlistKey || playlistKey === ALL_OST_PLAYLIST_KEY) {
    return allTracks;
  }
  const matched = groups.find((g) => g.key === playlistKey);
  if (matched && matched.tracks.length > 0) {
    return matched.tracks;
  }
  return allTracks;
}
