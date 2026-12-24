import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  Music,
  RefreshCw,
  Search,
  Trash2,
  Upload,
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
import type {ConfirmDialogState, ToastKind} from './AdminHelpers';
import {useMediaUsageMap} from './MediaUsageContext';

type LibraryTab = 'all' | MediaCategory;

interface AdminUploadsSectionProps {
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

const CATEGORY_TABS: Array<{id: LibraryTab; label: string}> = [
  {id: 'all', label: '전체'},
  {id: 'images', label: '일반 이미지'},
  {id: 'dots', label: '도트 · 카페 장식'},
  {id: 'audio', label: 'OST 음악'},
  {id: 'lyrics', label: 'LRC 가사'},
];

export const AdminUploadsSection: React.FC<AdminUploadsSectionProps> = ({
  onToast,
  onRequestConfirm,
}) => {
  const usageMap = useMediaUsageMap();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<LibraryTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [items, setItems] = useState<UploadedMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<MediaCategory>('images');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lrcPreview, setLrcPreview] = useState<{key: string; text: string; loading: boolean} | null>(
    null
  );

  // Sync default upload category when switching filter tabs
  useEffect(() => {
    if (activeTab !== 'all') {
      setUploadCategory(activeTab);
    }
  }, [activeTab]);

  const loadList = useCallback(async (tab: LibraryTab, nextCursor?: string | null) => {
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
  }, []);

  useEffect(() => {
    void loadList(activeTab, null);
  }, [activeTab, loadList]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.filename.toLowerCase().includes(q) ||
        item.originalName.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const activeUploadMeta = MEDIA_CATEGORY_META[uploadCategory];

  const handleUploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    setUploading(true);
    try {
      const added: UploadedMediaItem[] = [];
      for (const file of list) {
        const result = await uploadMediaToR2(file, {
          category: uploadCategory,
          hint: file.name,
        });
        added.push(result);
      }
      if (activeTab === 'all' || activeTab === uploadCategory) {
        setItems((prev) => [...added.reverse(), ...prev]);
      } else {
        setActiveTab(uploadCategory);
      }
      onToast(
        'success',
        added.length === 1
          ? `업로드 완료 (${activeUploadMeta.shortLabel}): ${added[0].filename}`
          : `${added.length}개의 파일이 R2(${activeUploadMeta.folderHint})에 업로드되었습니다.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '파일 업로드에 실패했습니다.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(`${key}:${label}`);
      onToast('success', `${label}를 클립보드에 복사했습니다.`);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      onToast('error', '클립보드 복사에 실패했습니다.');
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
        text: err instanceof Error ? err.message : '가사 내용을 불러오지 못했습니다.',
        loading: false,
      });
    }
  };

  const handleRequestDelete = (item: UploadedMediaItem) => {
    const usages = getMediaUsages(usageMap, item);
    const usageWarning =
      usages.length > 0
        ? `\n\n[주의] 현재 ${usages.length}곳에서 사용 중입니다:\n- ${usages.slice(0, 6).join('\n- ')}${usages.length > 6 ? `\n외 ${usages.length - 6}곳` : ''}`
        : '';

    onRequestConfirm({
      title: usages.length > 0 ? '사용 중인 파일 삭제 경고' : '업로드 파일 삭제',
      description: `"${item.originalName || item.filename}" 파일을 Cloudflare R2에서 영구 삭제합니다.${usageWarning}\n삭제하면 해당 주소를 사용하는 곳에서 파일이 깨질 수 있습니다.`,
      confirmLabel: usages.length > 0 ? '그래도 영구 삭제' : '영구 삭제',
      danger: true,
      onConfirm: async () => {
        setDeletingKey(item.key);
        try {
          await deleteUploadedMedia(item.key);
          setItems((prev) => prev.filter((it) => it.key !== item.key));
          if (lrcPreview?.key === item.key) setLrcPreview(null);
          onToast('success', `"${item.filename}" 파일을 삭제했습니다.`);
        } catch (err) {
          onToast('error', err instanceof Error ? err.message : '파일 삭제에 실패했습니다.');
        } finally {
          setDeletingKey(null);
        }
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            CLOUDFLARE R2 · PRIVATE BUCKET (unmind-uploads / UPLOADS)
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            통합 미디어 보관함 ({filteredItems.length}
            {truncated ? '+' : ''}건)
          </h2>
          <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
            이미지·도트(PNG/JPG/GIF/WebP, 최대 5MB) · OST 음악(MP3, 최대 20MB, 구간 이동 Range 지원) ·
            가사(LRC, 최대 1MB). 기존 업로드 파일 경로와 외부 GitHub URL은 그대로 유지됩니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value as MediaCategory)}
            aria-label="업로드 파일 유형"
            className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-2 text-xs font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <option value="images">일반 이미지 (uploads/images/)</option>
            <option value="dots">도트·장식 (uploads/dots/)</option>
            <option value="audio">OST 음악 (uploads/audio/)</option>
            <option value="lyrics">LRC 가사 (uploads/lyrics/)</option>
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadList(activeTab, null)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs font-semibold text-[#302019] hover:border-[#713D16] disabled:opacity-50 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept={activeUploadMeta.accept}
            multiple
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleUploadFiles(e.target.files);
              }
            }}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            <span>{uploading ? '업로드 중...' : `${activeUploadMeta.shortLabel} 업로드`}</span>
          </button>
        </div>
      </div>

      {/* Category Filter Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-2 dark:border-[#4A3226] dark:bg-[#1B110C]">
        <div className="flex flex-wrap gap-1">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/85 hover:bg-[#FBF5EA] dark:text-[#DCC3A3] dark:hover:bg-[#241711]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[200px] flex-1 sm:max-w-[280px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="파일명 · 원본명 · URL 검색"
            className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pl-8 pr-3 text-xs focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711]"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-sm border border-[#8C2B22]/40 bg-[#8C2B22]/10 p-4 text-xs leading-relaxed text-[#6F1E17] dark:bg-[#8C2B22]/20 dark:text-[#F4ACA4]">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] py-14 text-xs text-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>R2 미디어 목록을 불러오는 중입니다...</span>
        </div>
      ) : filteredItems.length === 0 && !errorMsg ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] py-14 text-center text-xs text-[#302019]/70 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]/70">
          <FolderOpen className="h-8 w-8 opacity-40" />
          <p className="font-semibold">조건에 맞는 파일이 없습니다.</p>
          <p>우측 상단 업로드 버튼이나 각 메뉴 URL 옆의 업로드 버튼으로 새 파일을 올려보세요.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const isDeleting = deletingKey === item.key;
            const urlCopied = copiedKey === `${item.key}:주소`;
            const mdCopied = copiedKey === `${item.key}:마크다운`;
            const isDot = item.category === 'dots';
            const isImageLike = item.category === 'images' || item.category === 'dots';
            const isGif = /\.gif$/i.test(item.filename);
            const usages = getMediaUsages(usageMap, item);
            const showLrcBody = lrcPreview?.key === item.key;

            const altLabel =
              (item.originalName || item.filename)
                .replace(/\.[^.]+$/, '')
                .replace(/[[\]()]/g, '')
                .trim() || '이미지';

            return (
              <div
                key={item.key}
                className="flex flex-col overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                {isImageLike ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`group relative flex h-40 w-full items-center justify-center overflow-hidden p-1.5 ${
                      isDot || isGif
                        ? 'bg-[repeating-conic-gradient(#d8cfc2_0%_25%,#f4efe6_0%_50%)] bg-[length:14px_14px]'
                        : 'bg-[#FBF5EA] dark:bg-[#241711]'
                    }`}
                    title="새 탭에서 원본 이미지 열기"
                  >
                    <img
                      src={item.url}
                      alt={altLabel}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className={`h-full w-full object-contain transition-transform duration-150 group-hover:scale-[1.03] ${
                        isDot ? 'pixel-art' : ''
                      }`}
                    />
                    {isGif && (
                      <span className="absolute left-2 top-2 rounded-xs bg-[#1A100C]/80 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#F5DFA4]">
                        GIF
                      </span>
                    )}
                    <span className="absolute right-2 top-2 rounded-xs bg-[#1A100C]/75 p-1 text-[#F8EEDD] opacity-0 transition-opacity group-hover:opacity-100">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </span>
                  </a>
                ) : item.category === 'audio' ? (
                  <div className="flex h-40 flex-col justify-center gap-3 border-b border-[#DCC3A3]/70 bg-[#FBF5EA] p-4 dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#713D16] dark:text-[#F5DFA4]">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <Music className="h-4 w-4" />
                        <span>MP3 미리듣기</span>
                      </span>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xs border border-[#DCC3A3] p-1 hover:border-[#713D16] dark:border-[#4A3226]"
                        title="새 탭에서 열기"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <audio controls preload="none" src={item.url} className="h-9 w-full" />
                  </div>
                ) : (
                  <div className="flex min-h-[160px] flex-col gap-2 border-b border-[#DCC3A3]/70 bg-[#FBF5EA] p-3.5 dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#713D16] dark:text-[#F5DFA4]">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <FileText className="h-4 w-4" />
                        <span>LRC 가사 파일</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggleLrcPreview(item)}
                          className="rounded-xs border border-[#DCC3A3] px-2 py-0.5 text-[10px] font-semibold hover:border-[#713D16] dark:border-[#4A3226]"
                        >
                          {showLrcBody ? '접기' : '미리보기'}
                        </button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xs border border-[#DCC3A3] p-1 hover:border-[#713D16] dark:border-[#4A3226]"
                          title="새 탭에서 열기"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                    {showLrcBody ? (
                      <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-xs border border-[#DCC3A3]/70 bg-[#F8EEDD] p-2 font-mono-tabular text-[10px] leading-relaxed dark:border-[#4A3226] dark:bg-[#1B110C]">
                        {lrcPreview.loading ? '불러오는 중...' : lrcPreview.text}
                      </pre>
                    ) : (
                      <p className="my-auto text-center text-[11px] opacity-65">
                        &quot;미리보기&quot;를 눌러 싱크 가사 내용을 확인하세요.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-1 flex-col gap-2 p-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className="min-w-0 truncate font-semibold text-[#302019] dark:text-[#F8EEDD]"
                        title={item.originalName || item.filename}
                      >
                        {item.originalName || item.filename}
                      </p>
                      <span className="shrink-0 rounded-xs bg-[#F3E6D0] px-1.5 py-0.5 text-[9px] font-bold text-[#713D16] dark:bg-[#2B1B14] dark:text-[#F5DFA4]">
                        {MEDIA_CATEGORY_META[item.category].shortLabel}
                      </span>
                    </div>
                    <p
                      className="mt-0.5 truncate font-mono-tabular text-[10px] text-[#713D16] dark:text-[#AC7D55]"
                      title={item.key}
                    >
                      {item.key}
                      {item.isLegacy ? ' (기존 경로)' : ''}
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-[10px] opacity-70">
                      {formatUploadBytes(item.size)} ·{' '}
                      {item.uploadedAt ? item.uploadedAt.slice(0, 10) : '-'}
                    </p>
                  </div>

                  {usages.length > 0 && (
                    <div
                      className="flex items-start gap-1.5 rounded-xs border border-[#D97706]/50 bg-[#FFFBEB] px-2 py-1.5 text-[10px] text-[#92400E] dark:border-[#D97706]/60 dark:bg-[#3B2611] dark:text-[#FDE68A]"
                      title={usages.join('\n')}
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="line-clamp-2">
                        사용 중 {usages.length}곳 ({usages[0]}
                        {usages.length > 1 ? ` 외 ${usages.length - 1}곳` : ''})
                      </span>
                    </div>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.key, item.url, '주소')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
                    >
                      {urlCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>URL</span>
                    </button>
                    {isImageLike && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(item.key, `![${altLabel}](${item.url})`, '마크다운')
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xs border border-[#713D16]/45 bg-[#F3E6D0] px-2 py-1.5 text-[11px] font-semibold text-[#713D16] hover:bg-[#713D16] hover:text-[#F8EEDD] dark:border-[#AC7D55]/50 dark:bg-[#2B1B14] dark:text-[#F5DFA4] dark:hover:bg-[#AC7D55] dark:hover:text-[#1A100C]"
                      >
                        {mdCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>MD</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleRequestDelete(item)}
                      className="inline-flex items-center justify-center rounded-xs border border-[#8C2B22]/50 px-2 py-1.5 text-[#8C2B22] hover:bg-[#8C2B22] hover:text-[#F8EEDD] disabled:opacity-45 dark:text-[#F4ACA4]"
                      title="파일 삭제"
                      aria-label={`${item.filename} 삭제`}
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {truncated && cursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadList(activeTab, cursor)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#FBF5EA] px-4 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#F3E6D0] disabled:opacity-50 dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
          >
            {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>더 불러오기</span>
          </button>
        </div>
      )}
    </div>
  );
};
