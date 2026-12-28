import React, {useEffect, useState} from 'react';
import {Image as ImageIcon, Maximize2, X} from 'lucide-react';
import {sanitizeCatalogUrl} from '../../utils/workCatalog';
import {SafeImage} from './SafeImage';

/**
 * Splits markdown text on blank lines (`\n{2,}`) while keeping fenced code blocks
 * (``` ... ```) intact so Firestore `notes.paragraphs` never breaks a multi-line code block.
 */
export function splitMarkdownIntoParagraphs(raw: string): string[] {
  const normalized = String(raw ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let buffer: string[] = [];
  let inFence = false;

  const flush = () => {
    const joined = buffer.join('\n').trim();
    if (joined) {
      blocks.push(joined);
    }
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inFence = !inFence;
      buffer.push(line);
      continue;
    }
    if (!inFence && trimmed === '') {
      flush();
      continue;
    }
    buffer.push(line);
  }
  flush();
  return blocks;
}

function isSafeMarkdownUrl(raw: string): string {
  const cleaned = sanitizeCatalogUrl(raw.trim());
  if (!cleaned) return '';
  return cleaned;
}

function isExternalImageUrl(src: string): boolean {
  if (!/^https?:\/\//i.test(src)) return false;
  if (typeof window === 'undefined') return true;
  try {
    return new URL(src).origin !== window.location.origin;
  } catch {
    return true;
  }
}

function getDisplayHost(src: string): string {
  try {
    return new URL(src).hostname;
  } catch {
    return '외부 주소';
  }
}

const DeferredExternalImage: React.FC<{
  src: string;
  alt: string;
  block?: boolean;
  onImageClick?: (src: string, alt: string) => void;
}> = ({src, alt, block = false, onImageClick}) => {
  const [loaded, setLoaded] = useState(false);

  if (loaded) {
    return onImageClick ? (
      <button
        type="button"
        onClick={() => onImageClick(src, alt || '첨부 이미지')}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] text-left dark:border-[#4A3226] dark:bg-[#1B110C]"
        title="클릭하여 원본 크기로 확대"
      >
        <SafeImage
          src={src}
          alt={alt || '첨부 이미지'}
          fallbackTitle={alt || '이미지'}
          loading="lazy"
          className="block h-auto w-full"
        />
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-xs bg-[#1A100C]/70 px-1.5 py-1 text-[10px] font-semibold text-[#F8EEDD] opacity-0 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-3 w-3" />
          <span>확대</span>
        </span>
      </button>
    ) : (
      <SafeImage
        src={src}
        alt={alt || '첨부 이미지'}
        fallbackTitle={alt || '이미지'}
        loading="lazy"
        className="block h-auto w-full rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#1B110C]"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setLoaded(true)}
      className={`${
        block ? 'flex w-full' : 'inline-flex'
      } items-center gap-2 rounded-sm border border-dashed border-[#AC7D55] bg-[#F3E6D0]/70 px-3 py-2 text-left text-xs text-[#302019] transition-colors hover:border-[#713D16] hover:bg-[#EFE0C7] dark:border-[#6A4835] dark:bg-[#241711] dark:text-[#DCC3A3] dark:hover:border-[#AC7D55]`}
    >
      <ImageIcon className="h-4 w-4 shrink-0 text-[#713D16] dark:text-[#F5DFA4]" />
      <span className="min-w-0">
        <span className="block font-semibold">
          외부 이미지 보기 (클릭 시 불러오기)
        </span>
        <span className="block truncate text-[10px] opacity-75">
          {getDisplayHost(src)} · 개인정보 보호를 위해 자동 로드하지 않음
        </span>
      </span>
    </button>
  );
};

function renderMarkdownImage(
  safeSrc: string,
  alt: string,
  deferExternalImages: boolean,
  onImageClick?: (src: string, alt: string) => void
): React.ReactNode {
  const shouldDefer = deferExternalImages && isExternalImageUrl(safeSrc);
  if (shouldDefer) {
    return (
      <DeferredExternalImage
        src={safeSrc}
        alt={alt || '외부 이미지'}
        block
        onImageClick={onImageClick}
      />
    );
  }
  if (onImageClick) {
    return (
      <button
        type="button"
        onClick={() => onImageClick(safeSrc, alt || '첨부 이미지')}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] text-left dark:border-[#4A3226] dark:bg-[#1B110C]"
        title="클릭하여 원본 크기로 확대"
      >
        <SafeImage
          src={safeSrc}
          alt={alt || '첨부 이미지'}
          fallbackTitle={alt || '이미지'}
          loading="lazy"
          className="block h-auto w-full"
        />
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-xs bg-[#1A100C]/70 px-1.5 py-1 text-[10px] font-semibold text-[#F8EEDD] opacity-0 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-3 w-3" />
          <span>확대</span>
        </span>
      </button>
    );
  }
  return (
    <SafeImage
      src={safeSrc}
      alt={alt || '첨부 이미지'}
      fallbackTitle={alt || '이미지'}
      loading="lazy"
      className="block h-auto w-full rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#1B110C]"
    />
  );
}

function parseInlineMarkdown(
  text: string,
  keyPrefix: string,
  allowImages: boolean,
  deferExternalImages: boolean,
  onImageClick?: (src: string, alt: string) => void
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIdx = 0;

  while (cursor < text.length) {
    const rest = text.slice(cursor);

    // 1. Inline code: `code`
    if (rest.startsWith('`')) {
      const end = rest.indexOf('`', 1);
      if (end > 1) {
        nodes.push(
          <code
            key={`${keyPrefix}-code-${tokenIdx++}`}
            className="rounded-xs border border-[#DCC3A3] bg-[#F3E6D0] px-1.5 py-0.5 font-mono text-[0.88em] text-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F5DFA4]"
          >
            {rest.slice(1, end)}
          </code>
        );
        cursor += end + 1;
        continue;
      }
    }

    // 2. Inline image: ![alt](url)
    const imgMatch = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/);
    if (imgMatch) {
      const alt = imgMatch[1].trim();
      const safeSrc = allowImages ? isSafeMarkdownUrl(imgMatch[2]) : '';
      if (safeSrc) {
        nodes.push(
          <span key={`${keyPrefix}-img-${tokenIdx++}`} className="my-2 block w-full">
            {renderMarkdownImage(safeSrc, alt, deferExternalImages, onImageClick)}
            {alt && (
              <span className="mt-1 block text-xs text-[#713D16]/75 dark:text-[#DCC3A3]/75">
                {alt}
              </span>
            )}
          </span>
        );
      } else {
        nodes.push(imgMatch[0]);
      }
      cursor += imgMatch[0].length;
      continue;
    }

    // 3. Inline link: [label](url)
    const linkMatch = rest.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/);
    if (linkMatch) {
      const label = linkMatch[1];
      const safeHref = isSafeMarkdownUrl(linkMatch[2]);
      if (safeHref) {
        nodes.push(
          <a
            key={`${keyPrefix}-link-${tokenIdx++}`}
            href={safeHref}
            target={safeHref.startsWith('/') ? undefined : '_blank'}
            rel={safeHref.startsWith('/') ? undefined : 'noopener noreferrer'}
            className="font-medium text-[#713D16] underline decoration-[#AC7D55] underline-offset-2 hover:text-[#5B3010] dark:text-[#F5DFA4] dark:hover:text-[#F8EEDD]"
          >
            {parseInlineMarkdown(label, `${keyPrefix}-l${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
          </a>
        );
      } else {
        nodes.push(label);
      }
      cursor += linkMatch[0].length;
      continue;
    }

    // 4. Bold + Italic: ***text*** or ___text___
    const boldItalicMatch = rest.match(/^\*\*\*([^*]+?)\*\*\*/);
    if (boldItalicMatch) {
      nodes.push(
        <strong key={`${keyPrefix}-bi-${tokenIdx++}`} className="font-bold italic">
          {parseInlineMarkdown(boldItalicMatch[1], `${keyPrefix}-bi${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
        </strong>
      );
      cursor += boldItalicMatch[0].length;
      continue;
    }

    // 5. Bold: **text** or __text__
    const boldMatch = rest.match(/^\*\*([^*]+?)\*\*/);
    if (boldMatch) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${tokenIdx++}`} className="font-bold">
          {parseInlineMarkdown(boldMatch[1], `${keyPrefix}-b${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
        </strong>
      );
      cursor += boldMatch[0].length;
      continue;
    }
    const boldUnderMatch = rest.match(/^__([^_]+?)__(?![A-Za-z0-9])/);
    if (boldUnderMatch && (cursor === 0 || !/[A-Za-z0-9]/.test(text[cursor - 1]))) {
      nodes.push(
        <strong key={`${keyPrefix}-bu-${tokenIdx++}`} className="font-bold">
          {parseInlineMarkdown(boldUnderMatch[1], `${keyPrefix}-bu${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
        </strong>
      );
      cursor += boldUnderMatch[0].length;
      continue;
    }

    // 6. Italic: *text* or _text_
    const italicMatch = rest.match(/^\*([^*\n]+?)\*/);
    if (italicMatch) {
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx++}`} className="italic">
          {parseInlineMarkdown(italicMatch[1], `${keyPrefix}-i${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
        </em>
      );
      cursor += italicMatch[0].length;
      continue;
    }
    const italicUnderMatch = rest.match(/^_([^_\n]+?)_(?![A-Za-z0-9])/);
    if (italicUnderMatch && (cursor === 0 || !/[A-Za-z0-9]/.test(text[cursor - 1]))) {
      nodes.push(
        <em key={`${keyPrefix}-iu-${tokenIdx++}`} className="italic">
          {parseInlineMarkdown(italicUnderMatch[1], `${keyPrefix}-iu${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
        </em>
      );
      cursor += italicUnderMatch[0].length;
      continue;
    }

    // 7. Strikethrough: ~~text~~
    const strikeMatch = rest.match(/^~~([^~\n]+?)~~/);
    if (strikeMatch) {
      nodes.push(
        <del key={`${keyPrefix}-s-${tokenIdx++}`} className="opacity-75 line-through">
          {parseInlineMarkdown(strikeMatch[1], `${keyPrefix}-s${tokenIdx}`, allowImages, deferExternalImages, onImageClick)}
        </del>
      );
      cursor += strikeMatch[0].length;
      continue;
    }

    // 8. Consume plain text until next potential markdown trigger
    const nextTrigger = rest.slice(1).search(/[`!*_~[]/);
    if (nextTrigger === -1) {
      nodes.push(rest);
      break;
    }
    nodes.push(rest.slice(0, nextTrigger + 1));
    cursor += nextTrigger + 1;
  }

  return nodes;
}

function renderTextWithLineBreaks(
  lines: string[],
  keyPrefix: string,
  allowImages: boolean,
  deferExternalImages: boolean,
  onImageClick?: (src: string, alt: string) => void
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      out.push(<br key={`${keyPrefix}-br-${idx}`} />);
    }
    out.push(
      ...parseInlineMarkdown(
        line,
        `${keyPrefix}-ln-${idx}`,
        allowImages,
        deferExternalImages,
        onImageClick
      )
    );
  });
  return out;
}

interface SafeMarkdownProps {
  content: string;
  className?: string;
  allowImages?: boolean;
  deferExternalImages?: boolean;
  enableImageZoom?: boolean;
}

/**
 * Pure React-element Markdown renderer (zero `dangerouslySetInnerHTML`).
 * Supports headings (#~######), bold (**), italic (*), strikethrough (~~),
 * inline code (`), fenced code blocks (```), images (![]()), links ([]()),
 * lists (- / * / 1.), blockquotes (>), and horizontal rules (---).
 */
export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({
  content,
  className = '',
  allowImages = true,
  deferExternalImages = false,
  enableImageZoom = false,
}) => {
  const [zoomedImage, setZoomedImage] = useState<{src: string; alt: string} | null>(null);

  useEffect(() => {
    if (!zoomedImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setZoomedImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedImage]);

  const onImageClick = enableImageZoom
    ? (src: string, alt: string) => setZoomedImage({src, alt})
    : undefined;

  const normalized = String(content ?? '').replace(/\r\n?/g, '\n');
  if (!normalized.trim()) {
    return null;
  }

  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Skip empty lines between blocks
    if (!trimmed) {
      i += 1;
      continue;
    }

    // 1. Fenced code block: ```lang ... ```
    const fenceMatch = trimmed.match(/^```([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1];
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && /^```\s*$/.test(lines[i].trim())) {
        i += 1;
      }
      blocks.push(
        <div
          key={`md-code-${blockKey++}`}
          className="overflow-hidden rounded-sm border border-[#AC7D55]/70 bg-[#241711] text-[#F8EEDD] dark:border-[#6A4835] dark:bg-[#140C09]"
        >
          {lang && (
            <div className="border-b border-[#4A3226] bg-[#302019] px-3 py-1 font-mono text-[10px] tracking-wider text-[#F5DFA4] uppercase">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed whitespace-pre">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    // 2. Horizontal rule: --- or ***
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`md-hr-${blockKey++}`}
          className="my-2 border-t border-dashed border-[#AC7D55]/70 dark:border-[#6A4835]"
        />
      );
      i += 1;
      continue;
    }

    // 3. Headings: # ~ ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const key = `md-h-${blockKey++}`;
      const children = parseInlineMarkdown(
        headingText,
        key,
        allowImages,
        deferExternalImages,
        onImageClick
      );

      if (level === 1) {
        blocks.push(
          <h1
            key={key}
            className="border-b border-[#DCC3A3] pb-1.5 text-2xl font-bold leading-tight text-[#302019] dark:border-[#4A3226] dark:text-[#F8EEDD]"
          >
            {children}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key}
            className="text-xl font-bold leading-snug text-[#302019] dark:text-[#F8EEDD]"
          >
            {children}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={key}
            className="text-lg font-bold leading-snug text-[#713D16] dark:text-[#F5DFA4]"
          >
            {children}
          </h3>
        );
      } else if (level === 4) {
        blocks.push(
          <h4
            key={key}
            className="text-base font-semibold leading-snug text-[#713D16] dark:text-[#DCC3A3]"
          >
            {children}
          </h4>
        );
      } else if (level === 5) {
        blocks.push(
          <h5
            key={key}
            className="text-sm font-semibold leading-snug text-[#713D16]/90 dark:text-[#DCC3A3]/90"
          >
            {children}
          </h5>
        );
      } else {
        blocks.push(
          <h6
            key={key}
            className="text-xs font-semibold leading-snug text-[#713D16]/80 dark:text-[#DCC3A3]/75"
          >
            {children}
          </h6>
        );
      }
      i += 1;
      continue;
    }

    // 4. Standalone image line: ![alt](url)
    const standaloneImgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
    if (standaloneImgMatch) {
      const alt = standaloneImgMatch[1].trim();
      const safeSrc = allowImages ? isSafeMarkdownUrl(standaloneImgMatch[2]) : '';
      if (safeSrc) {
        blocks.push(
          <figure key={`md-fig-${blockKey++}`} className="my-2 w-full">
            {renderMarkdownImage(safeSrc, alt, deferExternalImages, onImageClick)}
            {alt && (
              <figcaption className="mt-1.5 text-xs text-[#713D16]/75 dark:text-[#DCC3A3]/75">
                {alt}
              </figcaption>
            )}
          </figure>
        );
        i += 1;
        continue;
      }
    }

    // 5. Blockquote: > quote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const key = `md-q-${blockKey++}`;
      blocks.push(
        <blockquote
          key={key}
          className="rounded-r-xs border-l-4 border-[#AC7D55] bg-[#F3E6D0]/70 px-3.5 py-2 text-[#302019]/90 dark:bg-[#1B110C]/80 dark:text-[#DCC3A3]"
        >
          {renderTextWithLineBreaks(quoteLines, key, allowImages, deferExternalImages, onImageClick)}
        </blockquote>
      );
      continue;
    }

    // 6. Unordered list: - item or * item
    if (/^[-*]\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      const key = `md-ul-${blockKey++}`;
      blocks.push(
        <ul key={key} className="list-disc space-y-1 pl-5">
          {listItems.map((item, idx) => (
            <li key={`${key}-${idx}`}>
              {parseInlineMarkdown(item, `${key}-${idx}`, allowImages, deferExternalImages, onImageClick)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 7. Ordered list: 1. item
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      const key = `md-ol-${blockKey++}`;
      blocks.push(
        <ol key={key} className="list-decimal space-y-1 pl-5">
          {listItems.map((item, idx) => (
            <li key={`${key}-${idx}`}>
              {parseInlineMarkdown(item, `${key}-${idx}`, allowImages, deferExternalImages, onImageClick)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // 8. Paragraph (collect consecutive plain lines until blank or block starter)
    const paraLines: string[] = [rawLine];
    i += 1;
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim();
      if (
        !nextTrimmed ||
        /^```/.test(nextTrimmed) ||
        /^(#{1,6})\s+/.test(nextTrimmed) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrimmed) ||
        /^>\s?/.test(nextTrimmed) ||
        /^[-*]\s+/.test(nextTrimmed) ||
        /^\d+\.\s+/.test(nextTrimmed) ||
        /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.test(nextTrimmed)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    const key = `md-p-${blockKey++}`;
    blocks.push(
      <p key={key} className="break-words leading-relaxed">
        {renderTextWithLineBreaks(paraLines, key, allowImages, deferExternalImages, onImageClick)}
      </p>
    );
  }

  return (
    <>
      <div className={`space-y-3 ${className}`}>{blocks}</div>
      {zoomedImage && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#120A07]/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="이미지 확대 보기"
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="relative max-h-[92vh] max-w-[94vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              aria-label="확대 창 닫기"
              className="absolute -top-3 -right-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#AC7D55] bg-[#241711] text-[#F8EEDD] shadow-lg hover:bg-[#713D16]"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={zoomedImage.src}
              alt={zoomedImage.alt}
              className="block max-h-[86vh] max-w-[92vw] rounded-sm border border-[#AC7D55] bg-[#1A100C] object-contain shadow-2xl"
            />
            {zoomedImage.alt && (
              <p className="mt-2 text-center text-xs text-[#F8EEDD]/85">{zoomedImage.alt}</p>
            )}
          </div>
        </div>
      )}
    </>
  );
};
