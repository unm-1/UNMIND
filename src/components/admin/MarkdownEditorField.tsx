import React, {useEffect, useRef, useState} from 'react';
import {
  Bold,
  Code,
  Columns2,
  Eye,
  FileCode2,
  FolderOpen,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  Loader2,
  Pencil,
  Quote,
  Strikethrough,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteUploadedImage,
  formatUploadBytes,
  listUploadedImages,
  uploadImageToR2,
  type UploadedImageItem,
} from '../../services/imageUploadService';
import {SafeMarkdown} from '../common/SafeMarkdown';

interface MarkdownEditorFieldProps {
  label?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  maxLength?: number;
  helperText?: string;
  defaultMode?: 'write' | 'preview' | 'split';
  allowBlockquote?: boolean;
  allowImages?: boolean;
}

type EditorViewMode = 'write' | 'split' | 'preview';

export const MarkdownEditorField: React.FC<MarkdownEditorFieldProps> = ({
  label,
  value,
  onChange,
  placeholder,
  rows = 6,
  required = false,
  maxLength,
  helperText,
  defaultMode = 'write',
  allowBlockquote = false,
  allowImages = true,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const [mode, setMode] = useState<EditorViewMode>(defaultMode);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerItems, setPickerItems] = useState<UploadedImageItem[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [pickerDeletingKey, setPickerDeletingKey] = useState<string | null>(null);
  const [pickerConfirmDeleteKey, setPickerConfirmDeleteKey] = useState<string | null>(null);

  const openPicker = async () => {
    setPickerOpen(true);
    setPickerLoading(true);
    setPickerError(null);
    setPickerConfirmDeleteKey(null);
    try {
      const res = await listUploadedImages({limit: 100});
      setPickerItems(res.items);
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : '이미지 목록을 불러오지 못했습니다.');
    } finally {
      setPickerLoading(false);
    }
  };

  const handlePickerDelete = async (item: UploadedImageItem) => {
    setPickerDeletingKey(item.key);
    setPickerConfirmDeleteKey(null);
    setPickerError(null);
    try {
      await deleteUploadedImage(item.key);
      setPickerItems((prev) => prev.filter((it) => it.key !== item.key));
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : '이미지 삭제에 실패했습니다.');
    } finally {
      setPickerDeletingKey(null);
    }
  };

  const insertImageMarkdown = (url: string, altText: string) => {
    const currentVal = valueRef.current;
    const el = textareaRef.current;
    const safeAlt =
      altText
        .replace(/\.[^.]+$/, '')
        .replace(/[[\]()]/g, '')
        .trim()
        .slice(0, 40) || '이미지';
    const start = el?.selectionStart ?? currentVal.length;
    const end = el?.selectionEnd ?? currentVal.length;
    const leadingNewline = start > 0 && currentVal[start - 1] !== '\n' ? '\n' : '';
    const trailingNewline = end < currentVal.length && currentVal[end] !== '\n' ? '\n' : '';
    const snippet = `${leadingNewline}![${safeAlt}](${url})${trailingNewline}`;
    const nextValue = `${currentVal.slice(0, start)}${snippet}${currentVal.slice(end)}`;
    valueRef.current = nextValue;
    onChange(nextValue);

    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleUploadFiles = async (files: FileList | File[]) => {
    if (!allowImages || isUploading) return;
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setUploadNotice({
        kind: 'error',
        text: 'PNG, JPG, GIF, WebP 이미지 파일만 첨부할 수 있습니다.',
      });
      return;
    }

    setIsUploading(true);
    setUploadNotice(null);
    let uploadedCount = 0;
    let lastUrl = '';

    try {
      for (const file of imageFiles) {
        const result = await uploadImageToR2(file, {hint: file.name});
        insertImageMarkdown(result.url, file.name);
        uploadedCount += 1;
        lastUrl = result.url;
      }
      setUploadNotice({
        kind: 'success',
        text:
          uploadedCount === 1
            ? `업로드 완료! 본문에 즉시 삽입되었습니다 (${lastUrl}).`
            : `${uploadedCount}장의 이미지가 업로드되어 본문에 즉시 삽입되었습니다.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '이미지 업로드에 실패했습니다.';
      setUploadNotice({kind: 'error', text: msg});
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLTextAreaElement>) => {
    if (!allowImages) return;
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const hasImage = Array.from(files).some((f) => f.type.startsWith('image/'));
    if (!hasImage) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    void handleUploadFiles(files);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!allowImages) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedImages: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) pastedImages.push(f);
      }
    }
    if (pastedImages.length === 0) return;
    e.preventDefault();
    void handleUploadFiles(pastedImages);
  };

  const applyWrap = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const inner = selected || fallbackText;
    const nextValue = `${value.slice(0, start)}${before}${inner}${after}${value.slice(end)}`;
    onChange(nextValue);

    window.requestAnimationFrame(() => {
      el.focus();
      const selStart = start + before.length;
      el.setSelectionRange(selStart, selStart + inner.length);
    });
  };

  const applyLinePrefix = (prefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      const sep = value && !value.endsWith('\n') ? '\n' : '';
      onChange(`${value}${sep}${prefix}${fallbackText}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const selected = value.slice(start, end);

    if (selected) {
      const prefixed = selected
        .split('\n')
        .map((line) => `${prefix}${line}`)
        .join('\n');
      const nextValue = `${value.slice(0, start)}${prefixed}${value.slice(end)}`;
      onChange(nextValue);
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start, start + prefixed.length);
      });
      return;
    }

    const beforeLine = value.slice(0, lineStart);
    const afterLine = value.slice(lineStart);
    const needsText = !afterLine || afterLine.startsWith('\n');
    const insertion = needsText ? `${prefix}${fallbackText}` : prefix;
    const nextValue = `${beforeLine}${insertion}${afterLine}`;
    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = lineStart + insertion.length;
      el.setSelectionRange(needsText ? lineStart + prefix.length : pos, pos);
    });
  };

  const insertCodeBlock = () => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || '여기에 내용을 입력하세요';
    const leadingNewline = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const trailingNewline = end < value.length && value[end] !== '\n' ? '\n' : '';
    const snippet = `${leadingNewline}\`\`\`\n${selected}\n\`\`\`${trailingNewline}`;
    const nextValue = `${value.slice(0, start)}${snippet}${value.slice(end)}`;
    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el?.focus();
      const codeStart = start + leadingNewline.length + 4;
      el?.setSelectionRange(codeStart, codeStart + selected.length);
    });
  };

  const toolbarButtons: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      key: 'h1',
      label: '큰 제목 (#)',
      icon: <Heading1 className="h-3.5 w-3.5" />,
      onClick: () => applyLinePrefix('# ', '제목'),
    },
    {
      key: 'h2',
      label: '중간 제목 (##)',
      icon: <Heading2 className="h-3.5 w-3.5" />,
      onClick: () => applyLinePrefix('## ', '소제목'),
    },
    {
      key: 'h3',
      label: '작은 제목 (###)',
      icon: <Heading3 className="h-3.5 w-3.5" />,
      onClick: () => applyLinePrefix('### ', '작은 제목'),
    },
    {
      key: 'bold',
      label: '굵게 (**말**)',
      icon: <Bold className="h-3.5 w-3.5" />,
      onClick: () => applyWrap('**', '**', '굵은 글씨'),
    },
    {
      key: 'italic',
      label: '기울기 (*말*)',
      icon: <Italic className="h-3.5 w-3.5" />,
      onClick: () => applyWrap('*', '*', '기울인 글씨'),
    },
    {
      key: 'strike',
      label: '취소선 (~~말~~)',
      icon: <Strikethrough className="h-3.5 w-3.5" />,
      onClick: () => applyWrap('~~', '~~', '취소선'),
    },
    {
      key: 'code',
      label: '인라인 코드 (`코드`)',
      icon: <Code className="h-3.5 w-3.5" />,
      onClick: () => applyWrap('`', '`', '코드'),
    },
    {
      key: 'codeblock',
      label: '코드 블록 (```)',
      icon: <FileCode2 className="h-3.5 w-3.5" />,
      onClick: insertCodeBlock,
    },
    {
      key: 'list',
      label: '목록 (- 항목)',
      icon: <List className="h-3.5 w-3.5" />,
      onClick: () => applyLinePrefix('- ', '목록 항목'),
    },
    ...(allowBlockquote
      ? [
          {
            key: 'quote',
            label: '인용 (> 문장)',
            icon: <Quote className="h-3.5 w-3.5" />,
            onClick: () => applyLinePrefix('> ', '인용 문장'),
          },
        ]
      : []),
    {
      key: 'link',
      label: '링크 ([제목](주소))',
      icon: <Link2 className="h-3.5 w-3.5" />,
      onClick: () => applyWrap('[', '](https://example.com)', '링크 이름'),
    },
    ...(allowImages
      ? [
          {
            key: 'image',
            label: '이미지 (!(주소))',
            icon: <ImageIcon className="h-3.5 w-3.5" />,
            onClick: () => applyWrap('![](', ')', 'https://이미지주소'),
          },
        ]
      : []),
  ];

  const isOverLimit = typeof maxLength === 'number' && value.length > maxLength;

  return (
    <div className="space-y-1.5">
      {(label || typeof maxLength === 'number') && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {label && <label className="block text-xs font-semibold">{label}</label>}
          {typeof maxLength === 'number' && (
            <span
              className={`font-mono-tabular text-[11px] ${
                isOverLimit
                  ? 'font-bold text-[#8C2B22] dark:text-[#F4ACA4]'
                  : 'opacity-70'
              }`}
            >
              {value.length} / {maxLength}자
            </span>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#241711]">
        {/* Toolbar + View Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#DCC3A3] bg-[#F3E6D0] px-2 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]">
          <div className="flex flex-wrap items-center gap-0.5">
            {mode !== 'preview' ? (
              <>
                {toolbarButtons.map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={btn.onClick}
                    title={btn.label}
                    aria-label={btn.label}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-xs text-[#302019] transition-colors hover:bg-[#DCC3A3]/70 hover:text-[#713D16] dark:text-[#DCC3A3] dark:hover:bg-[#3A251B] dark:hover:text-[#F5DFA4]"
                  >
                    {btn.icon}
                  </button>
                ))}
                {allowImages && (
                  <>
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
                      disabled={isUploading}
                      onClick={() => fileInputRef.current?.click()}
                      title="내 기기에서 이미지 업로드 (Cloudflare R2 저장 · 드래그/붙여넣기 가능)"
                      aria-label="이미지 파일 업로드"
                      className="ml-1 inline-flex h-7 items-center gap-1 rounded-xs border border-[#713D16]/45 bg-[#FBF5EA] px-2 text-[11px] font-semibold text-[#713D16] transition-colors hover:bg-[#713D16] hover:text-[#F8EEDD] disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#AC7D55]/50 dark:bg-[#241711] dark:text-[#F5DFA4] dark:hover:bg-[#AC7D55] dark:hover:text-[#1A100C]"
                    >
                      {isUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>{isUploading ? '업로드 중...' : '그림 첨부'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void openPicker()}
                      title="R2에 업로드된 이미지 보관함 열기 (선택 삽입 · 삭제)"
                      aria-label="업로드 이미지 보관함"
                      className="inline-flex h-7 items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 text-[11px] font-semibold text-[#302019] transition-colors hover:border-[#713D16] hover:text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3] dark:hover:border-[#AC7D55]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">보관함</span>
                    </button>
                  </>
                )}
              </>
            ) : (
              <span className="px-1.5 text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                마크다운 미리보기
              </span>
            )}
          </div>

          <div
            role="group"
            aria-label="편집기 보기 모드"
            className="inline-flex shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] text-[10px] font-bold dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <button
              type="button"
              onClick={() => setMode('write')}
              className={`inline-flex items-center gap-1 px-2 py-1 ${
                mode === 'write'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>작성</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('split')}
              className={`hidden items-center gap-1 border-l border-[#DCC3A3] px-2 py-1 md:inline-flex dark:border-[#4A3226] ${
                mode === 'split'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Columns2 className="h-3 w-3" />
              <span>분할</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1 border-l border-[#DCC3A3] px-2 py-1 dark:border-[#4A3226] ${
                mode === 'preview'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>미리보기</span>
            </button>
          </div>
        </div>

        {/* Inline Upload Status Banner */}
        {uploadNotice && (
          <div
            role="status"
            className={`flex items-start justify-between gap-2 border-b px-3 py-2 text-[11px] leading-relaxed ${
              uploadNotice.kind === 'success'
                ? 'border-[#566B50]/35 bg-[#566B50]/12 text-[#2F3F2B] dark:bg-[#566B50]/20 dark:text-[#DCEBD7]'
                : 'border-[#8C2B22]/35 bg-[#8C2B22]/10 text-[#6F1E17] dark:bg-[#8C2B22]/20 dark:text-[#F4ACA4]'
            }`}
          >
            <span className="min-w-0 break-all">{uploadNotice.text}</span>
            <button
              type="button"
              onClick={() => setUploadNotice(null)}
              aria-label="알림 닫기"
              className="shrink-0 rounded-xs p-0.5 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Editor / Preview Body */}
        <div
          className={
            mode === 'split'
              ? 'grid grid-cols-1 divide-y divide-[#DCC3A3] md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-[#4A3226]'
              : ''
          }
        >
          {mode !== 'preview' && (
            <textarea
              ref={textareaRef}
              rows={rows}
              required={required}
              placeholder={placeholder}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onDragOver={(e) => {
                if (!allowImages) return;
                if (e.dataTransfer?.types?.includes('Files')) {
                  e.preventDefault();
                  setIsDragOver(true);
                }
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              onPaste={handlePaste}
              className={`w-full resize-y bg-[#F8EEDD] p-3 text-xs leading-relaxed text-[#302019] focus:outline-none dark:bg-[#241711] dark:text-[#F8EEDD] ${
                isDragOver ? 'ring-2 ring-inset ring-[#713D16] dark:ring-[#F5DFA4]' : ''
              }`}
            />
          )}

          {mode !== 'write' && (
            <div className="max-h-[420px] min-h-[110px] overflow-y-auto bg-[#FBF5EA] p-3.5 text-sm text-[#302019] dark:bg-[#1B110C] dark:text-[#F8EEDD]">
              {value.trim() ? (
                <SafeMarkdown content={value} allowImages={allowImages} />
              ) : (
                <p className="text-xs opacity-55">작성한 마크다운 미리보기가 여기에 표시됩니다.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {helperText && (
        <p className="text-[10px] text-[#302019]/70 dark:text-[#DCC3A3]/70">{helperText}</p>
      )}

      {/* Compact R2 Image Library Picker Modal */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="업로드 이미지 보관함"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/75 p-4"
        >
          <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border-2 border-[#AC7D55] bg-[#FBF5EA] text-[#302019] shadow-2xl dark:bg-[#241711] dark:text-[#F8EEDD]">
            <div className="flex items-center justify-between border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
              <div>
                <p className="font-pixel text-[10px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                  CLOUDFLARE R2 UPLOADS
                </p>
                <h4 className="text-sm font-bold">업로드 이미지 보관함 (클릭하여 본문에 삽입)</h4>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="보관함 닫기"
                className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {pickerError && (
                <div className="mb-3 rounded-xs border border-[#8C2B22]/40 bg-[#8C2B22]/10 p-3 text-xs text-[#6F1E17] dark:bg-[#8C2B22]/20 dark:text-[#F4ACA4]">
                  {pickerError}
                </div>
              )}

              {pickerLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#713D16] dark:text-[#DCC3A3]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>이미지 목록을 불러오는 중...</span>
                </div>
              ) : pickerItems.length === 0 && !pickerError ? (
                <p className="py-12 text-center text-xs opacity-65">
                  아직 업로드된 이미지가 없습니다. 에디터의 &quot;그림 첨부&quot; 버튼으로 올려보세요.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {pickerItems.map((item) => {
                    const displayLabel = item.originalName || item.filename;
                    const isDel = pickerDeletingKey === item.key;
                    return (
                      <div
                        key={item.key}
                        className="flex flex-col overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            insertImageMarkdown(item.url, displayLabel);
                            setUploadNotice({
                              kind: 'success',
                              text: `보관함 이미지가 본문에 삽입되었습니다 (${item.url}).`,
                            });
                            setPickerOpen(false);
                          }}
                          className="group flex h-28 w-full items-center justify-center overflow-hidden bg-[#FBF5EA] p-1 dark:bg-[#241711]"
                          title="본문에 삽입하기"
                        >
                          <img
                            src={item.url}
                            alt={displayLabel}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain transition-transform group-hover:scale-105"
                          />
                        </button>
                        <div className="flex items-center justify-between gap-1.5 border-t border-[#DCC3A3]/70 px-2 py-1.5 text-[10px] dark:border-[#4A3226]">
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold" title={displayLabel}>
                              {displayLabel}
                            </p>
                            <p className="font-mono-tabular opacity-65">
                              {formatUploadBytes(item.size)}
                            </p>
                          </div>
                          {pickerConfirmDeleteKey === item.key ? (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={isDel}
                                onClick={() => void handlePickerDelete(item)}
                                className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD] hover:bg-[#701F18] disabled:opacity-45"
                              >
                                {isDel ? '삭제중' : '확인'}
                              </button>
                              <button
                                type="button"
                                disabled={isDel}
                                onClick={() => setPickerConfirmDeleteKey(null)}
                                className="rounded-xs border border-[#DCC3A3] px-1 py-0.5 text-[10px] font-semibold dark:border-[#4A3226]"
                              >
                                취소
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isDel}
                              onClick={() => setPickerConfirmDeleteKey(item.key)}
                              title="R2에서 삭제"
                              aria-label={`${displayLabel} 삭제`}
                              className="shrink-0 rounded-xs border border-[#8C2B22]/40 p-1 text-[#8C2B22] hover:bg-[#8C2B22] hover:text-[#F8EEDD] disabled:opacity-45 dark:text-[#F4ACA4]"
                            >
                              {isDel ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
