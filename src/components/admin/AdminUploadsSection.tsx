import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteUploadedImage,
  formatUploadBytes,
  listUploadedImages,
  uploadImageToR2,
  type UploadedImageItem,
} from '../../services/imageUploadService';
import type {ConfirmDialogState, ToastKind} from './AdminHelpers';

interface AdminUploadsSectionProps {
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

export const AdminUploadsSection: React.FC<AdminUploadsSectionProps> = ({
  onToast,
  onRequestConfirm,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<UploadedImageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadList = useCallback(async (nextCursor?: string | null) => {
    const append = Boolean(nextCursor);
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);
    try {
      const res = await listUploadedImages({limit: 100, cursor: nextCursor ?? undefined});
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      setTruncated(res.truncated);
      setCursor(res.cursor);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '이미지 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void loadList(null);
  }, [loadList]);

  const handleUploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) {
      onToast('error', 'PNG, JPG, GIF, WebP 이미지 파일만 업로드할 수 있습니다.');
      return;
    }
    setUploading(true);
    try {
      const added: UploadedImageItem[] = [];
      for (const file of list) {
        const result = await uploadImageToR2(file, {hint: file.name});
        added.push(result);
      }
      setItems((prev) => [...added.reverse(), ...prev]);
      onToast(
        'success',
        added.length === 1
          ? `업로드 완료: ${added[0].filename}`
          : `${added.length}장의 이미지가 R2에 업로드되었습니다.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '이미지 업로드에 실패했습니다.');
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

  const handleRequestDelete = (item: UploadedImageItem) => {
    onRequestConfirm({
      title: '업로드 이미지 삭제',
      description: `"${item.originalName || item.filename}" 이미지를 Cloudflare R2에서 영구 삭제합니다. 본문에서 이 주소를 사용 중이면 이미지가 깨질 수 있습니다.`,
      confirmLabel: '영구 삭제',
      danger: true,
      onConfirm: async () => {
        setDeletingKey(item.key);
        try {
          await deleteUploadedImage(item.key);
          setItems((prev) => prev.filter((it) => it.key !== item.key));
          onToast('success', `"${item.filename}" 이미지를 삭제했습니다.`);
        } catch (err) {
          onToast('error', err instanceof Error ? err.message : '이미지 삭제에 실패했습니다.');
        } finally {
          setDeletingKey(null);
        }
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            CLOUDFLARE R2 · PRIVATE BUCKET (unmind-uploads)
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            업로드 이미지 관리 ({items.length}장{truncated ? '+' : ''})
          </h2>
          <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
            PNG · JPG · GIF · WebP (최대 5MB) 파일이 비공개 R2 버킷에 저장되며 재배포 없이{' '}
            <span className="font-mono-tabular font-semibold">https://unmind.pages.dev/uploads/파일명</span>{' '}
            주소로 즉시 표시됩니다. 기존 GitHub 이미지 URL도 그대로 호환됩니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadList(null)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs font-semibold text-[#302019] hover:border-[#713D16] disabled:opacity-50 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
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
            <span>{uploading ? '업로드 중...' : '새 이미지 업로드'}</span>
          </button>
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
          <span>R2 이미지 목록을 불러오는 중입니다...</span>
        </div>
      ) : items.length === 0 && !errorMsg ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] py-14 text-center text-xs text-[#302019]/70 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]/70">
          <ImageIcon className="h-8 w-8 opacity-40" />
          <p className="font-semibold">아직 업로드된 이미지가 없습니다.</p>
          <p>위 버튼이나 각 글쓰기 에디터의 &quot;그림 첨부&quot;로 이미지를 올려보세요.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const isDeleting = deletingKey === item.key;
            const urlCopied = copiedKey === `${item.key}:주소`;
            const mdCopied = copiedKey === `${item.key}:마크다운`;
            const altLabel = (item.originalName || item.filename)
              .replace(/\.[^.]+$/, '')
              .replace(/[[\]()]/g, '')
              .trim() || '이미지';
            return (
              <div
                key={item.key}
                className="flex flex-col overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative flex h-40 w-full items-center justify-center overflow-hidden bg-[#FBF5EA] dark:bg-[#241711]"
                  title="새 탭에서 원본 이미지 열기"
                >
                  <img
                    src={item.url}
                    alt={altLabel}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain transition-transform duration-150 group-hover:scale-[1.02]"
                  />
                  <span className="absolute right-2 top-2 rounded-xs bg-[#1A100C]/75 p-1 text-[#F8EEDD] opacity-0 transition-opacity group-hover:opacity-100">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </span>
                </a>

                <div className="flex flex-1 flex-col gap-2 p-3 text-xs">
                  <div className="min-w-0">
                    <p
                      className="truncate font-semibold text-[#302019] dark:text-[#F8EEDD]"
                      title={item.originalName || item.filename}
                    >
                      {item.originalName || item.filename}
                    </p>
                    <p className="mt-0.5 truncate font-mono-tabular text-[10px] text-[#713D16] dark:text-[#AC7D55]">
                      {item.filename}
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-[10px] opacity-70">
                      {formatUploadBytes(item.size)} ·{' '}
                      {item.uploadedAt ? item.uploadedAt.slice(0, 10) : '-'}
                    </p>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.key, item.url, '주소')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
                    >
                      {urlCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>URL</span>
                    </button>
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
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleRequestDelete(item)}
                      className="inline-flex items-center justify-center rounded-xs border border-[#8C2B22]/50 px-2 py-1.5 text-[#8C2B22] hover:bg-[#8C2B22] hover:text-[#F8EEDD] disabled:opacity-45 dark:text-[#F4ACA4]"
                      title="이미지 삭제"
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
            onClick={() => void loadList(cursor)}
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
