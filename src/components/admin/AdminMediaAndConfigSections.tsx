import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Music,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {CAFE_ASSETS} from '../../data/assets';
import {
  BARISTA_DIALOGUE_MAX_LENGTH,
  BARISTA_DIALOGUES_MAX_COUNT,
  cloneDefaultBaristaDialogues,
  MOUSE_EXPRESSION_OPTIONS,
  resolveBaristaDialogues,
  sanitizeBaristaDialogues,
} from '../../data/baristaDialogues';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import {getViewCount} from '../../services/viewCountService';
import type {
  AdminDefaultTimePreset,
  BaristaDialogueEntry,
  BaristaNote,
  CafeDecorPlacement,
  CafeEnvironmentConfig,
  ContentBackupBundle,
  LettersBackupBundle,
  MouseExpressionKey,
  NoticeItem,
  PixelCollectionItem,
  RadioTrack,
  ReceiptEntry,
  RoastingProject,
  SeasonType,
  SiteBrandConfig,
  SiteSettingsConfig,
  WorkItem,
} from '../../types/cafe';
import {DECOR_EVENT_PRESETS, sanitizeDecorEventTag} from '../../utils/pixelCollection';
import {fetchLrcText} from '../../services/imageUploadService';
import {
  downloadJsonFile,
  formatSafeErrorMessage,
  formatSyncedLyricsText,
  parseSyncedLyricsText,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';
import {MediaUrlFieldActions} from './MediaUrlFieldActions';

/* -------------------------------------------------------------------------- */
/* 1. CAFÉ RADIO OST & SYNCED LYRICS                                          */
/* -------------------------------------------------------------------------- */

interface AdminRadioSectionProps {
  tracks: RadioTrack[];
  works: WorkItem[];
  postViews?: Record<string, number>;
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const AdminRadioSection: React.FC<AdminRadioSectionProps> = ({
  tracks,
  works,
  postViews,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [editing, setEditing] = useState<RadioTrack | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [syncedText, setSyncedText] = useState('');
  const [saving, setSaving] = useState(false);

  const sorted = useMemo(
    () => [...tracks].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [tracks]
  );

  const startNewTrack = () => {
    const maxSort =
      sorted.length > 0
        ? Math.max(
            ...sorted.map((item, idx) =>
              typeof item.sortOrder === 'number' ? item.sortOrder : idx + 1
            )
          )
        : 0;
    setIsNew(true);
    setEditing({
      id: makeSafeDocId('ost'),
      trackNo: `TRACK ${String(tracks.length + 1).padStart(2, '0')}`,
      project: works[0]?.title ?? 'UNMIND COFFEE',
      workId: works[0]?.id ?? '',
      character: '',
      title: '',
      artist: '',
      coverUrl: '',
      url: '',
      plainLyrics: '',
      koreanLyrics: '',
      lyrics: [],
      isPublic: true,
      sortOrder: maxSort + 1,
    });
    setSyncedText('');
    onDirtyChange(true);
  };

  const handleSaveTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim() || !editing.url.trim()) {
      onToast('error', '곡 제목과 음원 URL을 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      const parsedLyrics = parseSyncedLyricsText(syncedText);
      const next: RadioTrack = {
        ...editing,
        lyrics: parsedLyrics,
      };
      await firestoreService.saveRadioTrack(next, isNew);
      onDirtyChange(false);
      setEditing(null);
      await onReload();
      onToast('success', `"${next.title}" 트랙이 저장되었습니다.`);
    } catch (err) {
      onToast('error', `트랙 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    if (saving) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const reordered = [...sorted];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setSaving(true);
    try {
      await firestoreService.reorderRadioTracks(
        reordered,
        `트랙 ${delta < 0 ? '위로' : '아래로'} 이동: ${moved.title}`
      );
      await onReload();
      onToast('success', `"${moved.title}" 재생 순서를 변경했습니다.`);
    } catch (err) {
      onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            CAFÉ RADIO OST · SYNCED LYRICS
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            음악 및 싱크 가사 관리 ({tracks.length}곡)
          </h2>
        </div>
        <button
          type="button"
          onClick={startNewTrack}
          className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>새 OST 트랙 등록</span>
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSaveTrack}
          className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-5 dark:border-[#AC7D55] dark:bg-[#1B110C]"
        >
          <h3 className="text-sm font-bold">
            {isNew ? '새 OST 트랙 등록' : `트랙 수정: ${editing.title}`}
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold">곡 제목 *</label>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => {
                  setEditing({...editing, title: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">아티스트 / 캐릭터</label>
              <input
                type="text"
                value={editing.artist ?? editing.character}
                onChange={(e) => {
                  setEditing({
                    ...editing,
                    artist: e.target.value,
                    character: e.target.value || editing.character,
                  });
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">작품 묶음 / 연결 작품</label>
              <select
                value={editing.workId ?? ''}
                onChange={(e) => {
                  const chosen = works.find((w) => w.id === e.target.value);
                  setEditing({
                    ...editing,
                    workId: e.target.value,
                    project: chosen ? chosen.title : editing.project,
                  });
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="">직접 입력 ({editing.project})</option>
                {works.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title} ({w.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="block text-xs font-semibold">음원 URL (MP3/스트림) *</label>
                <MediaUrlFieldActions
                  compact
                  category="audio"
                  allowedCategories={['audio']}
                  hint={editing.title || 'ost'}
                  onToast={onToast}
                  onSelect={(item) => {
                    setEditing((prev) => (prev ? {...prev, url: item.url} : prev));
                    onDirtyChange(true);
                  }}
                />
              </div>
              <input
                type="url"
                required
                value={editing.url}
                onChange={(e) => {
                  setEditing({...editing, url: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="https://..."
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="block text-xs font-semibold">앨범 커버 이미지 URL (선택)</label>
                <MediaUrlFieldActions
                  compact
                  category="images"
                  hint={editing.title ? `${editing.title}-cover` : 'cover'}
                  onToast={onToast}
                  onSelect={(item) => {
                    setEditing((prev) => (prev ? {...prev, coverUrl: item.url} : prev));
                    onDirtyChange(true);
                  }}
                />
              </div>
              <input
                type="url"
                value={editing.coverUrl ?? ''}
                onChange={(e) => {
                  setEditing({...editing, coverUrl: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="https://..."
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>

          {editing.url && (
            <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 dark:border-[#4A3226] dark:bg-[#241711]">
              <p className="mb-1 text-[11px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                미리듣기 (재생 누르기 전까지 음원 로딩 안 함)
              </p>
              <audio controls preload="none" src={editing.url} className="h-8 w-full" />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold">
                싱크 가사 ([mm:ss.xx] 원문 | 한국어 번역 — 줄당 1행)
              </label>
              <MediaUrlFieldActions
                compact
                category="lyrics"
                allowedCategories={['lyrics']}
                uploadLabel="LRC 업로드"
                libraryLabel="LRC 보관함"
                hint={editing.title || 'lyrics'}
                onToast={onToast}
                onSelect={async (item) => {
                  try {
                    const text = await fetchLrcText(item.url);
                    const parsed = parseSyncedLyricsText(text);
                    if (parsed.length === 0) {
                      onToast('error', 'LRC 파일에서 가사 줄을 찾지 못했습니다.');
                      return;
                    }
                    const apply = () => {
                      setSyncedText(formatSyncedLyricsText(parsed));
                      onDirtyChange(true);
                      onToast(
                        'success',
                        `LRC 가사 ${parsed.length}줄을 불러왔습니다. 저장하기를 눌러 반영하세요.`
                      );
                    };
                    if (syncedText.trim()) {
                      onRequestConfirm({
                        title: '싱크 가사 덮어쓰기',
                        description: `선택한 "${item.originalName || item.filename}"(${parsed.length}줄) 내용으로 현재 입력된 싱크 가사를 교체할까요?`,
                        confirmLabel: '불러오기',
                        onConfirm: apply,
                      });
                    } else {
                      apply();
                    }
                  } catch (err) {
                    onToast(
                      'error',
                      err instanceof Error ? err.message : 'LRC 가사 내용을 불러오지 못했습니다.'
                    );
                  }
                }}
              />
            </div>
            <textarea
              rows={6}
              value={syncedText}
              onChange={(e) => {
                setSyncedText(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="[00:12.50] Original lyric | 한국어 번역"
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">일반 가사 (싱크 없을 때 대체 표시)</label>
              <textarea
                rows={3}
                value={editing.plainLyrics ?? ''}
                onChange={(e) => {
                  setEditing({...editing, plainLyrics: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">한국어 전체 가사 (선택)</label>
              <textarea
                rows={3}
                value={editing.koreanLyrics ?? ''}
                onChange={(e) => {
                  setEditing({...editing, koreanLyrics: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={editing.isPublic !== false}
                onChange={(e) => {
                  setEditing({...editing, isPublic: e.target.checked});
                  onDirtyChange(true);
                }}
                className="accent-[#713D16]"
              />
              <span>공개 재생목록 포함</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  onDirtyChange(false);
                }}
                className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 text-xs"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-sm bg-[#713D16] px-4 py-1.5 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                {saving ? '저장 중...' : '저장하기'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {sorted.map((trk, idx) => (
          <div
            key={trk.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]">
                {trk.coverUrl ? (
                  <img
                    src={trk.coverUrl}
                    alt={trk.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Music className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-mono-tabular text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                  #{idx + 1} · {trk.trackNo} · {trk.project} · {trk.artist || trk.character}
                  {trk.isPublic === false ? ' · [비공개]' : ''}
                </p>
                <p className="truncate text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                  {trk.title}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span
                className="mr-1 inline-flex items-center gap-0.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]"
                title="관리자 전용 재생/조회수"
              >
                <Eye className="h-2.5 w-2.5" />
                {getViewCount(postViews, 'radio', trk.id).toLocaleString('ko-KR')}
              </span>
              <span className="mr-2 font-mono-tabular text-[11px] opacity-75">
                싱크 {trk.lyrics.length}줄
              </span>
              <button
                type="button"
                disabled={saving || idx === 0}
                onClick={() => handleMove(idx, -1)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                title="위로"
                aria-label={`${trk.title} 위로 이동`}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={saving || idx === sorted.length - 1}
                onClick={() => handleMove(idx, 1)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                title="아래로"
                aria-label={`${trk.title} 아래로 이동`}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await firestoreService.saveRadioTrack(
                    {...trk, isPublic: trk.isPublic === false},
                    false
                  );
                  await onReload();
                  onToast('success', '트랙 공개 여부를 변경했습니다.');
                }}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="공개/비공개"
              >
                {trk.isPublic === false ? (
                  <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsNew(false);
                  setEditing({...trk});
                  setSyncedText(formatSyncedLyricsText(trk.lyrics));
                }}
                className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
              >
                수정
              </button>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: '트랙 삭제',
                    description: `"${trk.title}" OST 트랙을 삭제하시겠습니까?`,
                    confirmLabel: '삭제',
                    danger: true,
                    onConfirm: async () => {
                      await firestoreService.deleteRadioTrack(trk.id, trk.title);
                      await onReload();
                      onToast('success', '트랙이 삭제되었습니다.');
                    },
                  })
                }
                className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                title="삭제"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. IMAGE ASSETS URL REGISTRY (URL-only, Lazy Thumbnails)                   */
/* -------------------------------------------------------------------------- */

interface AdminAssetsSectionProps {
  assetOverrides: Record<string, string>;
  onSaveOverrides: (next: Record<string, string>) => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const AdminAssetsSection: React.FC<AdminAssetsSectionProps> = ({
  assetOverrides,
  onSaveOverrides,
  onToast,
  onDirtyChange,
}) => {
  const [draftOverrides, setDraftOverrides] = useState<Record<string, string>>(assetOverrides);
  const [categoryFilter, setCategoryFilter] = useState<string>('전체');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftOverrides(assetOverrides);
  }, [assetOverrides]);

  const slots = useMemo(() => Object.values(CAFE_ASSETS), []);
  const categories = useMemo(
    () => ['전체', ...Array.from(new Set(slots.map((s) => s.category)))],
    [slots]
  );
  const filteredSlots = useMemo(
    () => (categoryFilter === '전체' ? slots : slots.filter((s) => s.category === categoryFilter)),
    [slots, categoryFilter]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(draftOverrides)) {
        const trimmed = v.trim();
        if (trimmed) cleaned[k] = trimmed;
      }
      await onSaveOverrides(cleaned);
      onDirtyChange(false);
      onToast('success', '이미지 URL 레지스트리가 저장되었습니다.');
    } catch (err) {
      onToast('error', `저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            PIXEL ART PROPS &amp; ILLUSTRATION INVENTORY · ADMIN ONLY
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            카페 도트 가구 · 소품 인벤토리 및 이미지 URL 관리 ({slots.length}종)
          </h2>
          <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
            외부 CDN/GitHub Raw/R2 이미지 URL만 저장하며 Firestore에 바이너리를 업로드하지 않습니다. 가구·소품 인벤토리 목록은 방문자 ABOUT US에서 분리되어 관리자 전용으로 관리됩니다.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-sm bg-[#713D16] px-5 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          {saving ? '저장 중...' : '이미지 변경사항 저장'}
        </button>
      </div>

      <div className="flex flex-wrap gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-xs px-2.5 py-1.5 text-xs font-semibold ${
              categoryFilter === cat
                ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'text-[#302019]/80 dark:text-[#DCC3A3]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filteredSlots.map((slot) => {
          const overrideVal = draftOverrides[slot.key] ?? '';
          const activePreviewUrl = overrideVal || slot.src || '';
          return (
            <div
              key={slot.key}
              className="flex items-start gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
            >
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]">
                {activePreviewUrl ? (
                  <img
                    src={activePreviewUrl}
                    alt={slot.label}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className={`pixel-art h-full w-full ${
                      slot.layer === 'background' || slot.layer === 'scenery' || slot.layer === 'cover'
                        ? 'object-cover'
                        : 'object-contain'
                    }`}
                  />
                ) : (
                  <span className="font-mono-tabular text-[10px] opacity-50">EMPTY</span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-bold text-[#302019] dark:text-[#F8EEDD]">
                    {slot.label}
                  </p>
                  {overrideVal && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = {...draftOverrides};
                        delete next[slot.key];
                        setDraftOverrides(next);
                        onDirtyChange(true);
                      }}
                      title="기본 경로로 복원"
                      className="inline-flex items-center gap-1 text-[11px] text-[#713D16] hover:underline dark:text-[#AC7D55]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>초기화</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                  {slot.category} · {slot.aspectRatio}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="url"
                    value={overrideVal}
                    onChange={(e) => {
                      setDraftOverrides({...draftOverrides, [slot.key]: e.target.value});
                      onDirtyChange(true);
                    }}
                    placeholder={slot.src || slot.recommendedPath}
                    className="min-w-[140px] flex-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                  <MediaUrlFieldActions
                    compact
                    category={
                      slot.layer === 'background' ||
                      slot.layer === 'scenery' ||
                      slot.layer === 'cover'
                        ? 'images'
                        : 'dots'
                    }
                    hint={slot.key}
                    onToast={onToast}
                    onSelect={(item) => {
                      setDraftOverrides((prev) => ({...prev, [slot.key]: item.url}));
                      onDirtyChange(true);
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </form>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. CAFÉ DEFAULT ENVIRONMENT & SITE SETTINGS                                */
/* -------------------------------------------------------------------------- */

interface AdminSettingsSectionProps {
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  siteSettings: SiteSettingsConfig;
  onSaveAllSettings: (
    nextBrand: SiteBrandConfig,
    nextEnv: CafeEnvironmentConfig,
    nextSettings: SiteSettingsConfig
  ) => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const AdminSettingsSection: React.FC<AdminSettingsSectionProps> = ({
  brand,
  environment,
  siteSettings,
  onSaveAllSettings,
  onToast,
  onDirtyChange,
}) => {
  const [brandDraft, setBrandDraft] = useState<SiteBrandConfig>(brand);
  const [envDraft, setEnvDraft] = useState<CafeEnvironmentConfig>(environment);
  const [settingsDraft, setSettingsDraft] = useState<SiteSettingsConfig>(siteSettings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBrandDraft(brand);
  }, [brand]);

  useEffect(() => {
    setEnvDraft(environment);
  }, [environment]);

  useEffect(() => {
    setSettingsDraft(siteSettings);
  }, [siteSettings]);

  const handlePresetChange = (preset: AdminDefaultTimePreset) => {
    const derivedTime = preset === 'dawn' || preset === 'day' ? 'morning' : 'evening';
    setEnvDraft({
      ...envDraft,
      defaultTimePreset: preset,
      defaultTimeOfDay: derivedTime,
    });
    onDirtyChange(true);
  };

  const handleMoveMenu = (index: number, delta: -1 | 1) => {
    const sorted = [...settingsDraft.navMenuItems].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const swapped = [...sorted];
    const tmp = swapped[index];
    swapped[index] = swapped[targetIdx];
    swapped[targetIdx] = tmp;
    const reordered = swapped.map((item, i) => ({...item, order: i + 1}));
    setSettingsDraft({...settingsDraft, navMenuItems: reordered});
    onDirtyChange(true);
  };

  const hasCustomBaristaDialogues =
    Array.isArray(settingsDraft.baristaDialogues) && settingsDraft.baristaDialogues.length > 0;
  const displayedBaristaDialogues: BaristaDialogueEntry[] = hasCustomBaristaDialogues
    ? settingsDraft.baristaDialogues!
    : resolveBaristaDialogues(settingsDraft.baristaDialogues);

  const updateBaristaDialogues = (nextList: BaristaDialogueEntry[]) => {
    setSettingsDraft({...settingsDraft, baristaDialogues: nextList});
    onDirtyChange(true);
  };

  const handleMoveBaristaDialogue = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= displayedBaristaDialogues.length) return;
    const swapped = [...displayedBaristaDialogues];
    const tmp = swapped[index];
    swapped[index] = swapped[targetIdx];
    swapped[targetIdx] = tmp;
    updateBaristaDialogues(swapped);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const nextSettings: SiteSettingsConfig = {
        ...settingsDraft,
        ...(Array.isArray(settingsDraft.baristaDialogues)
          ? {baristaDialogues: sanitizeBaristaDialogues(settingsDraft.baristaDialogues)}
          : {}),
        exteriorGuideText: (settingsDraft.exteriorGuideText ?? '').trim().slice(0, 240),
        interiorGuideText: (settingsDraft.interiorGuideText ?? '').trim().slice(0, 240),
      };
      await onSaveAllSettings(brandDraft, envDraft, nextSettings);
      onDirtyChange(false);
      onToast('success', '카페 기본 환경 및 사이트 설정이 저장되었습니다.');
    } catch (err) {
      onToast('error', `설정 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const orderedMenus = [...settingsDraft.navMenuItems].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            CAFÉ ENVIRONMENT &amp; SITE SETTINGS
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            카페 기본 분위기 · 브랜드 · 운영 설정
          </h2>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-sm bg-[#713D16] px-5 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          {saving ? '저장 중...' : '전체 설정 저장'}
        </button>
      </div>

      {/* Section A: Default Environment */}
      <section className="space-y-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-5 dark:border-[#4A3226] dark:bg-[#1B110C]">
        <div>
          <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
            1. 카페 기본 시간대 · 계절 · 효과 (신규 방문자 기본값)
          </h3>
          <p className="mt-0.5 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
            방문자 기본 화면은 현재 날짜의 계절과 시간(아침 05~09 · 낮 10~16 · 저녁 17~19 · 밤 20~04시)에 맞춰 자동 동기화되며, 직접 선택한 값은 브라우저(localStorage)에 유지됩니다.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold">기본 시간대 프리셋</label>
            <select
              value={envDraft.defaultTimePreset}
              onChange={(e) => handlePresetChange(e.target.value as AdminDefaultTimePreset)}
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <option value="dawn">아침 (Dawn · 낮 무드)</option>
              <option value="day">낮 (Day · 낮 무드)</option>
              <option value="dusk">저녁 (Dusk · 밤 무드)</option>
              <option value="night">밤 (Night · 밤 무드)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold">기본 계절</label>
            <select
              value={envDraft.defaultSeason}
              onChange={(e) => {
                setEnvDraft({...envDraft, defaultSeason: e.target.value as SeasonType});
                onDirtyChange(true);
              }}
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <option value="spring">봄 (벚꽃)</option>
              <option value="summer">여름 (햇살/반딧불)</option>
              <option value="autumn">가을 (낙엽)</option>
              <option value="winter">겨울 (눈)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-xs font-semibold">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={envDraft.weatherEffectsEnabled}
              onChange={(e) => {
                setEnvDraft({...envDraft, weatherEffectsEnabled: e.target.checked});
                onDirtyChange(true);
              }}
              className="accent-[#713D16]"
            />
            <span>날씨 효과 ON (꽃잎·햇살·낙엽·눈)</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={envDraft.animationsEnabled}
              onChange={(e) => {
                setEnvDraft({...envDraft, animationsEnabled: e.target.checked});
                onDirtyChange(true);
              }}
              className="accent-[#713D16]"
            />
            <span>커피 김 · 간판 · 조명 애니메이션 ON</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[#DCC3A3] pt-3 sm:grid-cols-2 dark:border-[#4A3226]">
          <div>
            <label className="block text-xs font-semibold">
              활성 카페 이벤트 프리셋 (이벤트 장식 연동)
            </label>
            <select
              value={
                DECOR_EVENT_PRESETS.some((p) => p.value === (settingsDraft.activeEventTag ?? ''))
                  ? (settingsDraft.activeEventTag ?? '')
                  : '__custom__'
              }
              onChange={(e) => {
                const v = e.target.value;
                if (v === '__custom__') return;
                setSettingsDraft({...settingsDraft, activeEventTag: v});
                onDirtyChange(true);
              }}
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            >
              {DECOR_EVENT_PRESETS.map((preset) => (
                <option key={preset.value || '__none__'} value={preset.value}>
                  {preset.label}
                </option>
              ))}
              {!DECOR_EVENT_PRESETS.some(
                (p) => p.value === (settingsDraft.activeEventTag ?? '')
              ) && (
                <option value="__custom__">
                  직접 입력: {settingsDraft.activeEventTag}
                </option>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">
              활성 이벤트 태그 직접 입력 (최대 40자, 영문/한글)
            </label>
            <input
              type="text"
              maxLength={40}
              value={settingsDraft.activeEventTag ?? ''}
              onChange={(e) => {
                setSettingsDraft({
                  ...settingsDraft,
                  activeEventTag: sanitizeDecorEventTag(e.target.value),
                });
                onDirtyChange(true);
              }}
              placeholder="예: christmas, anniversary, spring-fair (비우면 없음)"
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>
        </div>
      </section>

      {/* Section B: Brand & Profile */}
      <section className="space-y-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-5 dark:border-[#4A3226] dark:bg-[#1B110C]">
        <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
          2. 카페 브랜드 · 로고 · 파비콘 · 소개글
        </h3>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold">공식 브랜드명</label>
            <input
              type="text"
              value={brandDraft.brandName}
              onChange={(e) => {
                setBrandDraft({...brandDraft, brandName: e.target.value});
                onDirtyChange(true);
              }}
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">로고 1행 / 2행</label>
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                value={brandDraft.logoLineOne}
                onChange={(e) => {
                  setBrandDraft({...brandDraft, logoLineOne: e.target.value});
                  onDirtyChange(true);
                }}
                className="w-1/2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
              <input
                type="text"
                value={brandDraft.logoLineTwo}
                onChange={(e) => {
                  setBrandDraft({...brandDraft, logoLineTwo: e.target.value});
                  onDirtyChange(true);
                }}
                className="w-1/2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="block text-xs font-semibold">파비콘 URL</label>
              <MediaUrlFieldActions
                compact
                category="dots"
                hint="favicon"
                onToast={onToast}
                onSelect={(item) => {
                  setBrandDraft((prev) => ({...prev, faviconUrl: item.url}));
                  onDirtyChange(true);
                }}
              />
            </div>
            <input
              type="url"
              value={brandDraft.faviconUrl ?? ''}
              onChange={(e) => {
                setBrandDraft({...brandDraft, faviconUrl: e.target.value});
                onDirtyChange(true);
              }}
              placeholder="https://..."
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold">슬로건</label>
            <input
              type="text"
              value={brandDraft.slogan}
              onChange={(e) => {
                setBrandDraft({...brandDraft, slogan: e.target.value});
                onDirtyChange(true);
              }}
              className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold">대표 바로가기 (CRACK)</label>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                <input
                  type="checkbox"
                  checked={brandDraft.showPlatformShortcut !== false}
                  onChange={(e) => {
                    setBrandDraft({...brandDraft, showPlatformShortcut: e.target.checked});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>홈·소개에 버튼 표시</span>
              </label>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="버튼 이름 (예: CRACK)"
                value={brandDraft.platformName}
                onChange={(e) => {
                  setBrandDraft({...brandDraft, platformName: e.target.value});
                  onDirtyChange(true);
                }}
                className="w-28 shrink-0 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
              <input
                type="url"
                placeholder="https://crack.wrtn.ai"
                value={brandDraft.platformUrl}
                onChange={(e) => {
                  setBrandDraft({...brandDraft, platformUrl: e.target.value});
                  onDirtyChange(true);
                }}
                className="min-w-0 flex-1 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold">프로필 소개 문구</label>
          <textarea
            rows={2}
            value={brandDraft.profileBio ?? ''}
            onChange={(e) => {
              setBrandDraft({...brandDraft, profileBio: e.target.value});
              onDirtyChange(true);
            }}
            className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
          />
        </div>

        {/* Social / External Shortcut Links Editor */}
        <div className="space-y-2 border-t border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold">외부 바로가기 · SNS 목록</span>
              <p className="text-[11px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
                &quot;홈 표시&quot;를 켜면 메인 카페 하단에 바로가기 버튼으로 표시됩니다. (http:// 또는 https:// 주소만 노출)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextLinks = [
                  ...(brandDraft.socialLinks ?? []),
                  {
                    id: makeSafeDocId('soc'),
                    label: '',
                    url: 'https://',
                    showOnHome: true,
                    visible: true,
                  },
                ];
                setBrandDraft({...brandDraft, socialLinks: nextLinks});
                onDirtyChange(true);
              }}
              className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2 py-1 text-[11px] font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
            >
              <Plus className="h-3 w-3" />
              <span>링크 추가</span>
            </button>
          </div>
          {(brandDraft.socialLinks ?? []).map((soc, sIdx) => (
            <div
              key={soc.id}
              className="flex flex-wrap items-center gap-2 rounded-xs border border-[#DCC3A3]/70 bg-[#FBF5EA]/60 p-2 dark:border-[#4A3226] dark:bg-[#241711]/60"
            >
              <input
                type="text"
                placeholder="버튼 이름 (예: X / 포스타입 / 유튜브)"
                value={soc.label}
                onChange={(e) => {
                  const next = [...(brandDraft.socialLinks ?? [])];
                  next[sIdx] = {...soc, label: e.target.value};
                  setBrandDraft({...brandDraft, socialLinks: next});
                  onDirtyChange(true);
                }}
                className="w-40 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
              <input
                type="url"
                placeholder="https://..."
                value={soc.url}
                onChange={(e) => {
                  const next = [...(brandDraft.socialLinks ?? [])];
                  next[sIdx] = {...soc, url: e.target.value};
                  setBrandDraft({...brandDraft, socialLinks: next});
                  onDirtyChange(true);
                }}
                className="min-w-[180px] flex-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
              <label className="flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold">
                <input
                  type="checkbox"
                  checked={soc.showOnHome === true}
                  onChange={(e) => {
                    const next = [...(brandDraft.socialLinks ?? [])];
                    next[sIdx] = {...soc, showOnHome: e.target.checked};
                    setBrandDraft({...brandDraft, socialLinks: next});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>홈 표시</span>
              </label>
              <label className="flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold">
                <input
                  type="checkbox"
                  checked={soc.visible !== false}
                  onChange={(e) => {
                    const next = [...(brandDraft.socialLinks ?? [])];
                    next[sIdx] = {...soc, visible: e.target.checked};
                    setBrandDraft({...brandDraft, socialLinks: next});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>소개 표시</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = (brandDraft.socialLinks ?? []).filter((l) => l.id !== soc.id);
                  setBrandDraft({...brandDraft, socialLinks: next});
                  onDirtyChange(true);
                }}
                className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                title="링크 삭제"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={brandDraft.isOpen}
            onChange={(e) => {
              setBrandDraft({...brandDraft, isOpen: e.target.checked});
              onDirtyChange(true);
            }}
            className="accent-[#713D16]"
          />
          <span>카페 외부 간판 OPEN 상태 표시</span>
        </label>
      </section>

      {/* Section C: Feature Flags & Maintenance */}
      <section className="space-y-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-5 dark:border-[#4A3226] dark:bg-[#1B110C]">
        <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
          3. 기능 활성화 및 점검 모드
        </h3>

        <div className="flex flex-wrap gap-5 text-xs font-semibold">
          <label className="flex items-center gap-2 text-[#8C2B22] dark:text-[#F4ACA4]">
            <input
              type="checkbox"
              checked={settingsDraft.maintenanceMode}
              onChange={(e) => {
                setSettingsDraft({...settingsDraft, maintenanceMode: e.target.checked});
                onDirtyChange(true);
              }}
              className="accent-[#8C2B22]"
            />
            <span>카페 점검 모드 활성화 (일반 방문자 화면 제한)</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settingsDraft.boardEnabled}
              onChange={(e) => {
                setSettingsDraft({...settingsDraft, boardEnabled: e.target.checked});
                onDirtyChange(true);
              }}
              className="accent-[#713D16]"
            />
            <span>공지사항 게시판 사용</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settingsDraft.lettersEnabled}
              onChange={(e) => {
                setSettingsDraft({...settingsDraft, lettersEnabled: e.target.checked});
                onDirtyChange(true);
              }}
              className="accent-[#713D16]"
            />
            <span>익명 쪽지 기능 사용</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settingsDraft.radioEnabled}
              onChange={(e) => {
                setSettingsDraft({...settingsDraft, radioEnabled: e.target.checked});
                onDirtyChange(true);
              }}
              className="accent-[#713D16]"
            />
            <span>CAFÉ RADIO 사용</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold">점검 모드 안내 메시지</label>
          <input
            type="text"
            value={settingsDraft.maintenanceMessage}
            onChange={(e) => {
              setSettingsDraft({...settingsDraft, maintenanceMessage: e.target.value});
              onDirtyChange(true);
            }}
            className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
          />
        </div>

        {/* Navigation Menu Order & Visibility */}
        <div>
          <p className="mb-2 text-xs font-semibold">메뉴 노출 및 순서 설정</p>
          <div className="space-y-1.5">
            {orderedMenus.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={item.visible !== false}
                    onChange={(e) => {
                      const nextMenus = orderedMenus.map((m) =>
                        m.id === item.id ? {...m, visible: e.target.checked} : m
                      );
                      setSettingsDraft({...settingsDraft, navMenuItems: nextMenus});
                      onDirtyChange(true);
                    }}
                    className="accent-[#713D16]"
                  />
                  <span className="font-pixel font-bold">{item.enLabel}</span>
                  <span className="opacity-75">({item.koLabel})</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMoveMenu(idx, -1)}
                    className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                    title="위로"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveMenu(idx, 1)}
                    className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                    title="아래로"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* FAQ Editor */}
        <div className="space-y-2 border-t border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">자주 묻는 질문 (FAQ)</span>
            <button
              type="button"
              onClick={() => {
                const nextFaqs = [
                  ...settingsDraft.faqs,
                  {id: makeSafeDocId('faq'), question: '', answer: ''},
                ];
                setSettingsDraft({...settingsDraft, faqs: nextFaqs});
                onDirtyChange(true);
              }}
              className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2 py-1 text-[11px] font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
            >
              <Plus className="h-3 w-3" />
              <span>FAQ 추가</span>
            </button>
          </div>
          {settingsDraft.faqs.map((fq, fIdx) => (
            <div
              key={fq.id}
              className="space-y-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-3 dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="질문"
                  value={fq.question}
                  onChange={(e) => {
                    const next = [...settingsDraft.faqs];
                    next[fIdx] = {...fq, question: e.target.value};
                    setSettingsDraft({...settingsDraft, faqs: next});
                    onDirtyChange(true);
                  }}
                  className="flex-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSettingsDraft({
                      ...settingsDraft,
                      faqs: settingsDraft.faqs.filter((item) => item.id !== fq.id),
                    });
                    onDirtyChange(true);
                  }}
                  className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                  title="FAQ 삭제"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                rows={2}
                placeholder="답변"
                value={fq.answer}
                onChange={(e) => {
                  const next = [...settingsDraft.faqs];
                  next[fIdx] = {...fq, answer: e.target.value};
                  setSettingsDraft({...settingsDraft, faqs: next});
                  onDirtyChange(true);
                }}
                className="w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-2 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Section D: Owner Mouse Barista Dialogues */}
      <section className="space-y-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-5 dark:border-[#4A3226] dark:bg-[#1B110C]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
              4. 오너 쥐 바리스타 대사 설정
            </h3>
            <p className="mt-1 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
              바리스타 쥐를 클릭하거나 &quot;말 걸기&quot; 버튼을 눌렀을 때 순서대로 나오는 표정과 대사를 편집할 수 있습니다.
              {!hasCustomBaristaDialogues && ' (현재 기본 대사 사용 중)'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-tabular text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
              {displayedBaristaDialogues.length} / {BARISTA_DIALOGUES_MAX_COUNT}
            </span>
            <button
              type="button"
              onClick={() => updateBaristaDialogues(cloneDefaultBaristaDialogues())}
              className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 text-[11px] font-semibold text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>기본 대사 복원</span>
            </button>
            <button
              type="button"
              disabled={displayedBaristaDialogues.length >= BARISTA_DIALOGUES_MAX_COUNT}
              onClick={() =>
                updateBaristaDialogues([
                  ...displayedBaristaDialogues,
                  {
                    id: makeSafeDocId('barista'),
                    expression: 'smile',
                    line: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2.5 py-1 text-[11px] font-semibold text-[#713D16] disabled:opacity-45 dark:border-[#AC7D55] dark:text-[#F5DFA4]"
            >
              <Plus className="h-3 w-3" />
              <span>대사 추가</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {displayedBaristaDialogues.map((entry, dIdx) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-start gap-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <div className="flex items-center gap-1.5">
                <span className="w-6 shrink-0 text-center font-mono-tabular text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                  #{dIdx + 1}
                </span>
                <select
                  aria-label={`바리스타 대사 ${dIdx + 1} 표정`}
                  value={entry.expression}
                  onChange={(e) => {
                    const next = [...displayedBaristaDialogues];
                    next[dIdx] = {
                      ...entry,
                      expression: e.target.value as MouseExpressionKey,
                    };
                    updateBaristaDialogues(next);
                  }}
                  className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                >
                  {MOUSE_EXPRESSION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                maxLength={BARISTA_DIALOGUE_MAX_LENGTH}
                placeholder="예: “어서 오세요! 오늘도 향긋한 커피 준비해 드릴게요!”"
                value={entry.line}
                onChange={(e) => {
                  const next = [...displayedBaristaDialogues];
                  next[dIdx] = {...entry, line: e.target.value};
                  updateBaristaDialogues(next);
                }}
                className="min-w-[200px] flex-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={dIdx === 0}
                  onClick={() => handleMoveBaristaDialogue(dIdx, -1)}
                  className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                  title="위로"
                  aria-label="대사 위로 이동"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={dIdx === displayedBaristaDialogues.length - 1}
                  onClick={() => handleMoveBaristaDialogue(dIdx, 1)}
                  className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                  title="아래로"
                  aria-label="대사 아래로 이동"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateBaristaDialogues(
                      displayedBaristaDialogues.filter((item) => item.id !== entry.id)
                    )
                  }
                  className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                  title="대사 삭제"
                  aria-label="대사 삭제"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
          빈 대사는 저장 시 자동 제외되며, 모든 대사를 비워두면 기본 대사가 표시됩니다. 대사당 최대 {BARISTA_DIALOGUE_MAX_LENGTH}자, 최대 {BARISTA_DIALOGUES_MAX_COUNT}개까지 등록할 수 있습니다.
        </p>

        <div className="space-y-3 border-t border-dashed border-[#DCC3A3] pt-4 dark:border-[#4A3226]">
          <div>
            <h4 className="text-xs font-bold text-[#302019] dark:text-[#F8EEDD]">
              하단 기본 안내 문구 (실외 · 실내)
            </h4>
            <p className="mt-0.5 text-[11px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
              방문자가 말풍선을 누르기 전 하단 대화창에 기본으로 보이는 안내 문구입니다. 비워두면 기본 안내 문구가 표시됩니다.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="exterior-guide-text"
                  className="text-xs font-semibold text-[#713D16] dark:text-[#F5DFA4]"
                >
                  실외 기본 안내 문구
                </label>
                {settingsDraft.exteriorGuideText && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsDraft({...settingsDraft, exteriorGuideText: ''});
                      onDirtyChange(true);
                    }}
                    className="text-[10px] font-semibold text-[#713D16] hover:underline dark:text-[#DCC3A3]"
                  >
                    기본값 복원
                  </button>
                )}
              </div>
              <textarea
                id="exterior-guide-text"
                rows={2}
                maxLength={240}
                value={settingsDraft.exteriorGuideText ?? ''}
                onChange={(e) => {
                  setSettingsDraft({...settingsDraft, exteriorGuideText: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder={`어서 오세요! ${brandDraft.brandName} 앞입니다. 출입문을 클릭해 입장하거나 메뉴 입간판·낮/밤·사계절 효과를 눌러보세요.`}
                className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs leading-relaxed dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="interior-guide-text"
                  className="text-xs font-semibold text-[#713D16] dark:text-[#F5DFA4]"
                >
                  실내 기본 안내 문구
                </label>
                {settingsDraft.interiorGuideText && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsDraft({...settingsDraft, interiorGuideText: ''});
                      onDirtyChange(true);
                    }}
                    className="text-[10px] font-semibold text-[#713D16] hover:underline dark:text-[#DCC3A3]"
                  >
                    기본값 복원
                  </button>
                )}
              </div>
              <textarea
                id="interior-guide-text"
                rows={2}
                maxLength={240}
                value={settingsDraft.interiorGuideText ?? ''}
                onChange={(e) => {
                  setSettingsDraft({...settingsDraft, interiorGuideText: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="메뉴판·디저트·축음기·우편함을 누르거나, 쥐 바리스타를 터치·드래그해 자리를 옮겨보세요!"
                className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs leading-relaxed dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>
        </div>
      </section>
    </form>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. JSON BACKUP & RESTORE                                                   */
/* -------------------------------------------------------------------------- */

interface AdminBackupSectionProps {
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  siteSettings: SiteSettingsConfig;
  assetOverrides: Record<string, string>;
  works: WorkItem[];
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  notices: NoticeItem[];
  radioTracks: RadioTrack[];
  pixelCollection?: PixelCollectionItem[];
  cafeDecor?: CafeDecorPlacement[];
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

const VALID_BACKUP_KINDS = new Set([
  'full-content',
  'works',
  'notices',
  'radio',
  'environment',
  'site_settings',
  'cafe_guests',
  'pixel_collection',
  'cafe_decor',
  'letters',
]);

export const AdminBackupSection: React.FC<AdminBackupSectionProps> = ({
  brand,
  environment,
  siteSettings,
  assetOverrides,
  works,
  roasting,
  notes,
  receipts,
  notices,
  radioTracks,
  pixelCollection = [],
  cafeDecor = [],
  onReload,
  onToast,
  onRequestConfirm,
}) => {
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<
    ContentBackupBundle | LettersBackupBundle | null
  >(null);
  const [busy, setBusy] = useState(false);

  const stamp = new Date().toISOString().slice(0, 10);

  const exportContent = (kind: ContentBackupBundle['kind']) => {
    const bundle: ContentBackupBundle = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      kind,
    };
    if (kind === 'full-content' || kind === 'site_settings') {
      bundle.brand = brand;
      bundle.siteSettings = siteSettings;
      bundle.assetOverrides = assetOverrides;
    }
    if (kind === 'full-content' || kind === 'site_settings' || kind === 'cafe_guests') {
      bundle.cafeGuests = siteSettings.cafeGuests ?? [];
      bundle.guestDragEnabled = siteSettings.guestDragEnabled !== false;
    }
    if (kind === 'full-content' || kind === 'environment') {
      bundle.environment = environment;
    }
    if (kind === 'full-content' || kind === 'works') {
      bundle.works = works;
      if (siteSettings.seriesCatalog) {
        bundle.seriesCatalog = siteSettings.seriesCatalog;
      }
      if (siteSettings.menuSortMode) {
        bundle.menuSortMode = siteSettings.menuSortMode;
      }
      if (siteSettings.pairingMenuCatalog) {
        bundle.pairingMenuCatalog = siteSettings.pairingMenuCatalog;
      }
    }
    if (kind === 'full-content') {
      bundle.roasting = roasting;
      bundle.notes = notes;
      bundle.receipts = receipts;
    }
    if (kind === 'full-content' || kind === 'notices') {
      bundle.notices = notices;
    }
    if (kind === 'full-content' || kind === 'radio') {
      bundle.radioTracks = radioTracks;
    }
    if (kind === 'full-content' || kind === 'pixel_collection') {
      bundle.pixelCollection = pixelCollection;
    }
    if (kind === 'full-content' || kind === 'cafe_decor') {
      bundle.cafeDecor = cafeDecor;
    }
    downloadJsonFile(`unmind-coffee-${kind}-${stamp}.json`, bundle);
    onToast('success', `${kind} JSON 백업 파일을 다운로드했습니다.`);
  };

  const handleExportLetters = async () => {
    setBusy(true);
    try {
      const bundle = await firestoreService.exportLettersBackup();
      downloadJsonFile(`unmind-coffee-letters-${stamp}.json`, bundle);
      onToast('success', `익명 쪽지 ${bundle.letters.length}건 별도 백업을 다운로드했습니다.`);
    } catch (err) {
      onToast('error', `백업 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        parsed.schemaVersion !== 1 ||
        typeof parsed.kind !== 'string' ||
        !VALID_BACKUP_KINDS.has(parsed.kind)
      ) {
        onToast('error', '올바른 UNMIND COFFEE JSON 백업 파일 스키마(v1)가 아닙니다.');
        return;
      }
      if (parsed.kind === 'letters' && !Array.isArray(parsed.letters)) {
        onToast('error', '쪽지 백업 파일에 letters 배열이 없습니다.');
        return;
      }
      const arrayFields = [
        'works',
        'seriesCatalog',
        'pairingMenuCatalog',
        'cafeGuests',
        'pixelCollection',
        'cafeDecor',
        'roasting',
        'notes',
        'receipts',
        'notices',
        'radioTracks',
      ] as const;
      for (const field of arrayFields) {
        if (parsed[field] !== undefined && !Array.isArray(parsed[field])) {
          onToast('error', `백업 파일의 ${field} 형식이 올바르지 않습니다.`);
          return;
        }
      }
      setParsedPreview(parsed as unknown as ContentBackupBundle | LettersBackupBundle);
      onToast('info', '백업 파일을 검증했습니다. 아래 복원 버튼을 눌러 반영하세요.');
    } catch {
      onToast('error', 'JSON 파일을 해석할 수 없습니다.');
    } finally {
      e.target.value = '';
    }
  };

  const previewSummary = useMemo(() => {
    if (!parsedPreview) return '';
    if (parsedPreview.kind === 'letters') {
      return `쪽지 ${parsedPreview.letters.length}건`;
    }
    const parts: string[] = [];
    if (parsedPreview.brand) parts.push('브랜드 설정');
    if (parsedPreview.environment) parts.push('환경 설정');
    if (parsedPreview.siteSettings) parts.push('사이트 설정');
    if (parsedPreview.assetOverrides) parts.push('에셋 오버라이드');
    if (parsedPreview.seriesCatalog) parts.push(`시리즈 ${parsedPreview.seriesCatalog.length}개`);
    if (parsedPreview.pairingMenuCatalog) {
      parts.push(`페어링 메뉴 ${parsedPreview.pairingMenuCatalog.length}종`);
    }
    const guestsList =
      parsedPreview.cafeGuests ?? parsedPreview.siteSettings?.cafeGuests;
    if (guestsList) parts.push(`손님 캐릭터 ${guestsList.length}명`);
    if (parsedPreview.pixelCollection) {
      parts.push(`도트 보관함 ${parsedPreview.pixelCollection.length}점`);
    }
    if (parsedPreview.cafeDecor) {
      parts.push(`카페 장식 ${parsedPreview.cafeDecor.length}개`);
    }
    if (parsedPreview.works) parts.push(`작품 ${parsedPreview.works.length}건`);
    if (parsedPreview.roasting) parts.push(`로스팅 ${parsedPreview.roasting.length}건`);
    if (parsedPreview.notes) parts.push(`노트 ${parsedPreview.notes.length}건`);
    if (parsedPreview.receipts) parts.push(`영수증 ${parsedPreview.receipts.length}건`);
    if (parsedPreview.notices) parts.push(`공지 ${parsedPreview.notices.length}건`);
    if (parsedPreview.radioTracks) parts.push(`OST ${parsedPreview.radioTracks.length}곡`);
    return parts.join(' · ') || '포함 항목 없음';
  }, [parsedPreview]);

  const handleRestoreConfirmed = () => {
    if (!parsedPreview) return;
    onRequestConfirm({
      title: 'JSON 백업 복원 확인',
      description: `선택한 "${parsedPreview.kind}" 백업을 Firestore에 복원하시겠습니까? (${
        overwriteExisting ? '기존 동일 ID 데이터 덮어쓰기 활성' : '신규 ID만 추가'
      })`,
      confirmLabel: '복원 실행',
      danger: overwriteExisting,
      onConfirm: async () => {
        setBusy(true);
        try {
          let count = 0;
          if (parsedPreview.kind === 'letters') {
            count = await firestoreService.restoreLettersBackup(
              parsedPreview as LettersBackupBundle,
              overwriteExisting
            );
          } else {
            count = await firestoreService.restoreContentBackup(
              parsedPreview as ContentBackupBundle,
              overwriteExisting
            );
          }
          setParsedPreview(null);
          await onReload();
          onToast('success', `백업 복원 완료: ${count}건 반영됨`);
        } catch (err) {
          onToast('error', `복원 실패: ${formatSafeErrorMessage(err)}`);
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
          JSON BACKUP &amp; RESTORE · ZERO SECRETS
        </p>
        <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
          데이터 백업 및 복원
        </h2>
        <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
          모든 백업 JSON 파일에는 인증 키, 서비스 계정 비밀정보, 개인 IP 원본이 전혀 포함되지 않습니다.
        </p>
      </div>

      {/* Export Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          type="button"
          onClick={() => exportContent('full-content')}
          className="flex items-center justify-between rounded-sm border border-[#713D16] bg-[#713D16] p-4 text-left text-xs font-semibold text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          <span>전체 콘텐츠 통합 백업 (JSON)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('works')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>작품 카탈로그 백업 ({works.length}건)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('notices')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>공지사항 백업 ({notices.length}건)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('radio')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>음악·가사 백업 ({radioTracks.length}곡)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('environment')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>환경·설정 백업</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('cafe_guests')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>손님 캐릭터 백업 ({siteSettings.cafeGuests?.length ?? 0}명)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('pixel_collection')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>도트 보관함 백업 ({pixelCollection.length}점)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => exportContent('cafe_decor')}
          className="flex items-center justify-between rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-left text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <span>카페 장식 배치 백업 ({cafeDecor.length}개)</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleExportLetters}
          className="flex items-center justify-between rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 text-left text-xs font-semibold text-[#713D16] dark:border-[#6A4835] dark:bg-[#241711] dark:text-[#F5DFA4]"
        >
          <span>익명 쪽지 별도 백업</span>
          <Download className="h-4 w-4 shrink-0" />
        </button>
      </div>

      {/* Restore Panel */}
      <div className="space-y-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-5 dark:border-[#4A3226] dark:bg-[#1B110C]">
        <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
          JSON 파일 불러오기 및 복원
        </h3>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-[#713D16] bg-[#FBF5EA] px-4 py-2 text-xs font-semibold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]">
            <Upload className="h-4 w-4" />
            <span>JSON 백업 파일 선택</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleFilePick}
              className="hidden"
            />
          </label>

          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={overwriteExisting}
              onChange={(e) => setOverwriteExisting(e.target.checked)}
              className="accent-[#713D16]"
            />
            <span>동일 ID 기존 데이터 덮어쓰기 (해제 시 신규 항목만 추가)</span>
          </label>
        </div>

        {parsedPreview && (
          <div className="space-y-3 rounded-sm border border-[#566B50] bg-[#566B50]/10 p-4 text-xs">
            <p className="font-bold">
              검증 완료: 종류 `{parsedPreview.kind}` · 추출 시각 {parsedPreview.exportedAt}
            </p>
            {previewSummary && (
              <p className="text-[11px] opacity-85">포함 데이터: {previewSummary}</p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRestoreConfirmed}
                className="rounded-sm bg-[#566B50] px-4 py-2 font-semibold text-[#F8EEDD]"
              >
                {busy ? '복원 중...' : '데이터베이스에 복원하기'}
              </button>
              <button
                type="button"
                onClick={() => setParsedPreview(null)}
                className="rounded-sm border border-[#DCC3A3] px-3 py-2"
              >
                취소
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
