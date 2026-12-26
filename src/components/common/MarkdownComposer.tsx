import React, {useRef, useState} from 'react';
import {
  Bold,
  Code,
  Columns2,
  Eye,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  Pencil,
  Quote,
  Strikethrough,
} from 'lucide-react';
import {SafeMarkdown} from './SafeMarkdown';

interface MarkdownComposerProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  maxLength?: number;
  allowBlockquote?: boolean;
  /** Controls whether SafeMarkdown renders ![alt](url) image URLs in preview only. */
  allowImagesInPreview?: boolean;
  defaultMode?: 'write' | 'preview' | 'split';
}

type ComposerViewMode = 'write' | 'split' | 'preview';

/**
 * Storage-free Markdown composer for public forms (zero upload, zero R2 picker,
 * zero separate image/storage buttons). Reuses SafeMarkdown for live preview.
 */
export const MarkdownComposer: React.FC<MarkdownComposerProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  rows = 8,
  required = false,
  maxLength,
  allowBlockquote = true,
  allowImagesInPreview = true,
  defaultMode = 'write',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mode, setMode] = useState<ComposerViewMode>(defaultMode);

  const clampValue = (next: string): string => {
    if (typeof maxLength !== 'number') return next;
    const chars = Array.from(next);
    if (chars.length <= maxLength) return next;
    return chars.slice(0, maxLength).join('');
  };

  const applyWrap = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(clampValue(`${value}${before}${fallbackText}${after}`));
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const inner = selected || fallbackText;
    const nextValue = clampValue(`${value.slice(0, start)}${before}${inner}${after}${value.slice(end)}`);
    onChange(nextValue);

    window.requestAnimationFrame(() => {
      el.focus();
      const selStart = Math.min(start + before.length, nextValue.length);
      const selEnd = Math.min(selStart + inner.length, nextValue.length);
      el.setSelectionRange(selStart, selEnd);
    });
  };

  const applyLinePrefix = (prefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      const sep = value && !value.endsWith('\n') ? '\n' : '';
      onChange(clampValue(`${value}${sep}${prefix}${fallbackText}`));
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
      const nextValue = clampValue(`${value.slice(0, start)}${prefixed}${value.slice(end)}`);
      onChange(nextValue);
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(Math.min(start, nextValue.length), Math.min(start + prefixed.length, nextValue.length));
      });
      return;
    }

    const beforeLine = value.slice(0, lineStart);
    const afterLine = value.slice(lineStart);
    const needsText = !afterLine || afterLine.startsWith('\n');
    const insertion = needsText ? `${prefix}${fallbackText}` : prefix;
    const nextValue = clampValue(`${beforeLine}${insertion}${afterLine}`);
    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = Math.min(lineStart + insertion.length, nextValue.length);
      const selStart = Math.min(needsText ? lineStart + prefix.length : pos, nextValue.length);
      el.setSelectionRange(selStart, pos);
    });
  };

  const insertCodeBlock = () => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || '내용 입력';
    const leadingNewline = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const trailingNewline = end < value.length && value[end] !== '\n' ? '\n' : '';
    const snippet = `${leadingNewline}\`\`\`\n${selected}\n\`\`\`${trailingNewline}`;
    const nextValue = clampValue(`${value.slice(0, start)}${snippet}${value.slice(end)}`);
    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el?.focus();
      const codeStart = Math.min(start + leadingNewline.length + 4, nextValue.length);
      const codeEnd = Math.min(codeStart + selected.length, nextValue.length);
      el?.setSelectionRange(codeStart, codeEnd);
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
  ];

  const charCount = Array.from(value).length;
  const isOverLimit = typeof maxLength === 'number' && charCount > maxLength;

  return (
    <div className="space-y-1.5">
      {(label || typeof maxLength === 'number') && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {label && (
            <label
              htmlFor={id}
              className="block text-xs font-semibold text-[#302019] dark:text-[#DCC3A3]"
            >
              {label}
            </label>
          )}
          {typeof maxLength === 'number' && (
            <span
              className={`font-mono-tabular text-[11px] ${
                isOverLimit
                  ? 'font-bold text-[#8C2B22] dark:text-[#F4ACA4]'
                  : 'text-[#713D16] dark:text-[#AC7D55]'
              }`}
            >
              {charCount} / {maxLength}
            </span>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]">
        {/* Toolbar + View Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#DCC3A3] bg-[#F3E6D0] px-2 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]">
          <div className="flex flex-wrap items-center gap-0.5">
            {mode !== 'preview' ? (
              toolbarButtons.map((btn) => (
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
              ))
            ) : (
              <span className="px-1.5 text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                미리보기
              </span>
            )}
          </div>

          <div
            role="group"
            aria-label="편집기 보기 모드"
            className="inline-flex shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] text-[10px] font-bold dark:border-[#4A3226] dark:bg-[#1B110C]"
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
              id={id}
              ref={textareaRef}
              rows={rows}
              required={required}
              maxLength={maxLength}
              placeholder={placeholder}
              value={value}
              onChange={(e) => onChange(clampValue(e.target.value))}
              className="w-full resize-y bg-[#F8EEDD] p-3.5 text-sm leading-relaxed text-[#302019] placeholder:text-[#713D16]/50 focus:outline-none dark:bg-[#1B110C] dark:text-[#F8EEDD]"
            />
          )}

          {mode !== 'write' && (
            <div className="max-h-[420px] min-h-[160px] overflow-y-auto bg-[#FBF5EA] p-3.5 text-sm text-[#302019] dark:bg-[#241711] dark:text-[#F8EEDD]">
              {value.trim() ? (
                <SafeMarkdown content={value} allowImages={allowImagesInPreview} />
              ) : (
                <p className="text-xs opacity-55">작성한 마크다운 미리보기가 여기에 표시됩니다.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
