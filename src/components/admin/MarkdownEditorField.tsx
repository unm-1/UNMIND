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
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  Pencil,
  Quote,
  Strikethrough,
} from 'lucide-react';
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
  const [mode, setMode] = useState<EditorViewMode>(defaultMode);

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
              className="w-full resize-y bg-[#F8EEDD] p-3 text-xs leading-relaxed text-[#302019] focus:outline-none dark:bg-[#241711] dark:text-[#F8EEDD]"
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
    </div>
  );
};
