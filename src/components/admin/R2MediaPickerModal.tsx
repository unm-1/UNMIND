import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  Loader2,
  Music,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteUploadedMedia,
  fetchLrcText,
  formatUploadBytes,
  listUploadedMedia,
  MEDIA_CATEGORY_META,
  uploadMediaToR2,
  type MediaCategory,
  type UploadedMediaItem,
} from '../../services/imageUploadService';
import {getMediaUsages} from '../../utils/mediaUsage';
import {useMediaUsageMap} from './MediaUsageContext';

type FilterTab = 'all' | MediaCategory;

interface R2MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: UploadedMediaItem) => void;
  title?: string;
  /** Default active filter tab when opened */
  defaultCategory?: FilterTab;
  /** Restrict visible tabs & selectable categories (e.g. ['images', 'dots'] for markdown editors) */
  allowedCategories?: MediaCategory[];
  /** Optional toast callback */
  onToast?: (kind: 'success' | 'error' | 'info', text: string) => void;
}

const ALL_CATEGORIES: MediaCategory[] = ['images', 'dots', 'audio', 'lyrics'];

export const R2MediaPickerModal: React.FC<R2MediaPickerModalProps> = ({
  open,
  onClose,
  onSelect,
  title = 'R2 통합 미디어 보관함에서 선택',
  defaultCategory = 'images',
  allowedCategories,
  onToast,
}) => {
  const usageMap = useMediaUsageMap();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visibleCategories = useMemo(
    () => (allowedCategories && allowedCategories.length > 0 ? allowedCategories : ALL_CATEGORIES),
    [allowedCategories]
  );

  const initialTab: FilterTab = useMemo(() => {
    if (visibleCategories.length === 1) return visibleCategories[0];
    if (defaultCategory === 'all') return 'all';
    return visibleCategories.includes(defaultCategory) ? defaultCategory : visibleCategories[0];
  }, [defaultCategory, visibleCategories]);

  const [activeTab, setActiveTab] = useState<FilterTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [items, setItems] = useState<UploadedMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [lrcPreview, setLrcPreview] = useState<{key: string; text: string; loading: boolean} | null>(
    null
  );

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSearchQuery('');
      setConfirmDeleteKey(null);
      setLrcPreview(null);
    }
  }, [open, initialTab]);

  const loadItems = useCallback(
    async (tab: FilterTab, nextCursor?: string | null) => {
      const append = Boolean(nextCursor);
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      try {
        const res = await listUploadedMedia({
          category: tab,
          limit: 100,
          cursor: nextCursor ?? undefined,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTruncated(res.truncated);
        setCursor(res.cursor);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '미디어 목록을 불러오지 못했습니다.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    void loadItems(activeTab, null);
  }, [open, activeTab, loadItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!visibleCategories.includes(item.category)) return false;
      if (!q) return true;
      return (
        item.filename.toLowerCase().includes(q) ||
        item.originalName.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, visibleCategories]);

  if (!open) return null;

  const uploadTargetCategory: MediaCategory =
    activeTab === 'all' ? visibleCategories[0] : activeTab;
  const uploadMeta = MEDIA_CATEGORY_META[uploadTargetCategory];

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const file = files[0];
      const uploaded = await uploadMediaToR2(file, {
        category: uploadTargetCategory,
        hint: file.name,
      });
      setItems((prev) => [uploaded, ...prev]);
      onToast?.('success', `업로드 완료: ${uploaded.filename}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '파일 업로드에 실패했습니다.';
      setErrorMsg(msg);
      onToast?.('error', msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyUrl = async (item: UploadedMediaItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedKey(item.key);
      onToast?.('success', '파일 URL을 복사했습니다.');
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      onToast?.('error', '클립보드 복사에 실패했습니다.');
    }
  };

  const handleDelete = async (item: UploadedMediaItem) => {
    setDeletingKey(item.key);
    setConfirmDeleteKey(null);
    setErrorMsg(null);
    try {
      await deleteUploadedMedia(item.key);
      setItems((prev) => prev.filter((it) => it.key !== item.key));
      if (lrcPreview?.key === item.key) setLrcPreview(null);
      onToast?.('success', `"${item.filename}" 파일을 삭제했습니다.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '파일 삭제에 실패했습니다.';
      setErrorMsg(msg);
      onToast?.('error', msg);
    } finally {
      setDeletingKey(null);
    }
  };

  const handleToggleLrcPreview = async (item: UploadedMediaItem) => {
    if (lrcPreview?.key === item.key) {
      setLrcPreview(null);
      return;
    }
    setLrcPreview({key: item.key, text: '', loading: true});
    try {
      const text = await fetchLrcText(item.url);
      setLrcPreview({key: item.key, text, loading: false});
    } catch (err) {
      setLrcPreview({
        key: item.key,
        text: err instanceof Error ? err.message : '미리보기를 불러오지 못했습니다.',
        loading: false,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/75 p-3 sm:p-5"
    >
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-sm border-2 border-[#AC7D55] bg-[#FBF5EA] text-[#302019] shadow-2xl dark:bg-[#241711] dark:text-[#F8EEDD]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
          <div className="min-w-0">
            <p className="font-pixel text-[10px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
              CLOUDFLARE R2 · unmind-uploads
            </p>
            <h4 className="truncate text-sm font-bold sm:text-base">{title}</h4>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept={uploadMeta.accept}
              onChange={(e) => void handleUpload(e.target.files)}
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-2.5 py-1.5 text-[11px] font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
              title={`${uploadMeta.label} (${uploadMeta.formatsLabel}, 최대 ${uploadMeta.maxLabel}) 바로 업로드`}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{uploadMeta.shortLabel} 업로드</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadItems(activeTab, null)}
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-1.5 hover:border-[#713D16] disabled:opacity-50 dark:border-[#4A3226] dark:bg-[#241711]"
              aria-label="새로고침"
              title="목록 새로고침"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="보관함 닫기"
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-1.5 hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] bg-[#F8EEDD] px-4 py-2.5 dark:border-[#4A3226] dark:bg-[#1F140E]">
          <div className="flex flex-wrap gap-1">
            {visibleCategories.length > 1 && (
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`rounded-xs px-2.5 py-1 text-[11px] font-semibold ${
                  activeTab === 'all'
                    ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'border border-[#DCC3A3] bg-[#FBF5EA] text-[#302019] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]'
                }`}
              >
                전체
              </button>
            )}
            {visibleCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveTab(cat)}
                className={`rounded-xs px-2.5 py-1 text-[11px] font-semibold ${
                  activeTab === cat
                    ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'border border-[#DCC3A3] bg-[#FBF5EA] text-[#302019] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]'
                }`}
              >
                {MEDIA_CATEGORY_META[cat].label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[180px] flex-1 sm:max-w-[260px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="파일명 · 원본명 검색"
              className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pl-8 pr-2.5 text-xs focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {errorMsg && (
            <div className="mb-3 rounded-xs border border-[#8C2B22]/40 bg-[#8C2B22]/10 p-3 text-xs text-[#6F1E17] dark:bg-[#8C2B22]/20 dark:text-[#F4ACA4]">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-xs text-[#713D16] dark:text-[#DCC3A3]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>미디어 목록을 불러오는 중입니다...</span>
            </div>
          ) : filteredItems.length === 0 && !errorMsg ? (
            <p className="py-14 text-center text-xs opacity-65">
              표시할 파일이 없습니다. 상단의 &quot;{uploadMeta.shortLabel} 업로드&quot; 버튼으로 새 파일을 올려보세요.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map((item) => {
                const usages = getMediaUsages(usageMap, item);
                const displayLabel = item.originalName || item.filename;
                const isDel = deletingKey === item.key;
                const isConfirming = confirmDeleteKey === item.key;
                const isDot = item.category === 'dots';
                const isGif = /\.gif$/i.test(item.filename);
                const isCopied = copiedKey === item.key;
                const showLrcBody = lrcPreview?.key === item.key;

                return (
                  <div
                    key={item.key}
                    className="flex flex-col overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                  >
                    {/* Media Preview */}
                    {item.category === 'images' || item.category === 'dots' ? (
                      <button
                        type="button"
                        onClick={() => onSelect(item)}
                        className={`relative flex h-32 w-full items-center justify-center overflow-hidden p-1.5 ${
                          isDot || isGif
                            ? 'bg-[repeating-conic-gradient(#d8cfc2_0%_25%,#f4efe6_0%_50%)] bg-[length:14px_14px]'
                            : 'bg-[#FBF5EA] dark:bg-[#241711]'
                        }`}
                        title="클릭하여 선택"
                      >
                        <img
                          src={item.url}
                          alt={displayLabel}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className={`h-full w-full object-contain ${isDot ? 'pixel-art' : ''}`}
                        />
                        {isGif && (
                          <span className="absolute left-1.5 top-1.5 rounded-xs bg-[#1A100C]/80 px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-[#F5DFA4]">
                            GIF
                          </span>
                        )}
                      </button>
                    ) : item.category === 'audio' ? (
                      <div className="flex flex-col gap-2 border-b border-[#DCC3A3]/70 bg-[#FBF5EA] p-3 dark:border-[#4A3226] dark:bg-[#241711]">
                        <div className="flex items-center gap-2 text-[#713D16] dark:text-[#F5DFA4]">
                          <Music className="h-4 w-4 shrink-0" />
                          <span className="truncate font-semibold">MP3 미리듣기</span>
                        </div>
                        <audio controls preload="none" src={item.url} className="h-8 w-full" />
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 border-b border-[#DCC3A3]/70 bg-[#FBF5EA] p-3 dark:border-[#4A3226] dark:bg-[#241711]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                            <FileText className="h-4 w-4 shrink-0" />
                            <span>LRC 가사</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleToggleLrcPreview(item)}
                            className="rounded-xs border border-[#DCC3A3] px-2 py-0.5 text-[10px] font-semibold hover:border-[#713D16] dark:border-[#4A3226]"
                          >
                            {showLrcBody ? '접기' : '내용 보기'}
                          </button>
                        </div>
                        {showLrcBody && (
                          <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-xs border border-[#DCC3A3]/70 bg-[#F8EEDD] p-2 font-mono-tabular text-[10px] leading-relaxed dark:border-[#4A3226] dark:bg-[#1B110C]">
                            {lrcPreview.loading ? '불러오는 중...' : lrcPreview.text}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Meta + Badges */}
                    <div className="flex flex-1 flex-col gap-1.5 p-2.5">
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="min-w-0 truncate font-semibold" title={displayLabel}>
                          {displayLabel}
                        </p>
                        <span className="shrink-0 rounded-xs bg-[#F3E6D0] px-1.5 py-0.5 text-[9px] font-bold text-[#713D16] dark:bg-[#2B1B14] dark:text-[#F5DFA4]">
                          {MEDIA_CATEGORY_META[item.category].shortLabel}
                        </span>
                      </div>

                      <p className="truncate font-mono-tabular text-[10px] opacity-70" title={item.key}>
                        {item.filename} · {formatUploadBytes(item.size)}
                        {item.isLegacy ? ' · 기존 경로' : ''}
                      </p>

                      {usages.length > 0 && (
                        <div
                          className="flex items-start gap-1 rounded-xs border border-[#D97706]/50 bg-[#FFFBEB] px-2 py-1 text-[10px] text-[#92400E] dark:border-[#D97706]/60 dark:bg-[#3B2611] dark:text-[#FDE68A]"
                          title={usages.join('\n')}
                        >
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span className="line-clamp-2">
                            사용 중 {usages.length}곳 ({usages[0]}
                            {usages.length > 1 ? ` 외 ${usages.length - 1}곳` : ''})
                          </span>
                        </div>
                      )}

                      {isConfirming ? (
                        <div className="mt-auto space-y-1.5 rounded-xs border border-[#8C2B22]/50 bg-[#8C2B22]/10 p-2 text-[10px]">
                          <p className="font-semibold text-[#7A1F18] dark:text-[#F4ACA4]">
                            {usages.length > 0
                              ? `현재 ${usages.length}곳에서 사용 중입니다! 삭제하면 깨질 수 있습니다.`
                              : 'R2에서 영구 삭제할까요?'}
                          </p>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-0.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              disabled={isDel}
                              onClick={() => void handleDelete(item)}
                              className="rounded-xs bg-[#8C2B22] px-2 py-0.5 font-bold text-[#F8EEDD] hover:bg-[#701F18] disabled:opacity-45"
                            >
                              {isDel ? '삭제중' : '영구 삭제'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-auto flex items-center gap-1 pt-1">
                          <button
                            type="button"
                            onClick={() => onSelect(item)}
                            className="flex-1 rounded-xs bg-[#713D16] px-2 py-1 text-[11px] font-bold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                          >
                            선택
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyUrl(item)}
                            title="URL 복사"
                            aria-label="URL 복사"
                            className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-1 hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
                          >
                            {isCopied ? (
                              <Check className="h-3.5 w-3.5 text-[#566B50]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isDel}
                            onClick={() => setConfirmDeleteKey(item.key)}
                            title="삭제"
                            aria-label={`${item.filename} 삭제`}
                            className="rounded-xs border border-[#8C2B22]/45 p-1 text-[#8C2B22] hover:bg-[#8C2B22] hover:text-[#F8EEDD] disabled:opacity-45 dark:text-[#F4ACA4]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {truncated && cursor && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadItems(activeTab, cursor)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#FBF5EA] px-4 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#F3E6D0] disabled:opacity-50 dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>더 불러오기</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
