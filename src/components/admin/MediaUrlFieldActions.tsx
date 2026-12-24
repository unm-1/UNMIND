import React, {useRef, useState} from 'react';
import {FolderOpen, Loader2, Upload} from 'lucide-react';
import {
  MEDIA_CATEGORY_META,
  uploadMediaToR2,
  type MediaCategory,
  type UploadedMediaItem,
} from '../../services/imageUploadService';
import {R2MediaPickerModal} from './R2MediaPickerModal';

interface MediaUrlFieldActionsProps {
  category: MediaCategory;
  /** Which tabs are shown inside the picker modal (defaults to [category] or image+dots for images/dots) */
  allowedCategories?: MediaCategory[];
  /** Called immediately after upload succeeds or user picks a file from the R2 library */
  onSelect: (item: UploadedMediaItem) => void;
  onToast?: (kind: 'success' | 'error' | 'info', text: string) => void;
  hint?: string;
  compact?: boolean;
  uploadLabel?: string;
  libraryLabel?: string;
  pickerTitle?: string;
}

export const MediaUrlFieldActions: React.FC<MediaUrlFieldActionsProps> = ({
  category,
  allowedCategories,
  onSelect,
  onToast,
  hint,
  compact = false,
  uploadLabel,
  libraryLabel,
  pickerTitle,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const meta = MEDIA_CATEGORY_META[category];
  const resolvedAllowed: MediaCategory[] =
    allowedCategories ??
    (category === 'images' || category === 'dots' ? ['images', 'dots'] : [category]);

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setUploading(true);
    try {
      const uploaded = await uploadMediaToR2(file, {
        category,
        hint: hint || file.name,
      });
      onSelect(uploaded);
      onToast?.('success', `${meta.shortLabel} 업로드 완료: URL이 자동 입력되었습니다.`);
    } catch (err) {
      onToast?.('error', err instanceof Error ? err.message : '업로드에 실패했습니다.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const btnPadding = compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]';

  return (
    <>
      <div className="inline-flex shrink-0 items-center gap-1">
        <input
          ref={fileInputRef}
          type="file"
          accept={meta.accept}
          onChange={(e) => void handleFileChange(e.target.files)}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          title={`R2에 ${meta.label} 업로드 (${meta.formatsLabel}, 최대 ${meta.maxLabel})`}
          aria-label={`${meta.label} 업로드`}
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xs border border-[#713D16]/45 bg-[#FBF5EA] font-semibold text-[#713D16] transition-colors hover:bg-[#713D16] hover:text-[#F8EEDD] disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#AC7D55]/50 dark:bg-[#241711] dark:text-[#F5DFA4] dark:hover:bg-[#AC7D55] dark:hover:text-[#1A100C] ${btnPadding}`}
        >
          {uploading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Upload className="h-3 w-3" />
          )}
          <span>{uploading ? '업로드중' : uploadLabel || '업로드'}</span>
        </button>

        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          title={`R2 ${meta.label} 보관함 열기`}
          aria-label={`${meta.label} 보관함 열기`}
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] font-semibold text-[#302019] transition-colors hover:border-[#713D16] hover:text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3] dark:hover:border-[#AC7D55] ${btnPadding}`}
        >
          <FolderOpen className="h-3 w-3" />
          <span>{libraryLabel || '보관함'}</span>
        </button>
      </div>

      <R2MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory={category}
        allowedCategories={resolvedAllowed}
        title={pickerTitle || `R2 보관함에서 ${meta.label} 선택`}
        onToast={onToast}
        onSelect={(item) => {
          onSelect(item);
          setPickerOpen(false);
          onToast?.('success', `"${item.originalName || item.filename}" 선택됨`);
        }}
      />
    </>
  );
};
