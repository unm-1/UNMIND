import React, {useEffect, useRef, useState} from 'react';
import {ChevronDown, ChevronUp} from 'lucide-react';
import {SafeMarkdown} from './SafeMarkdown';

interface CollapsibleMarkdownPreviewProps {
  content: string;
  /** Tailwind typography/color classes applied to the markdown content. */
  className?: string;
  /** Tailwind gradient `from-*` and `via-*` classes matching the surrounding card background. */
  fadeClassName?: string;
  /** Tailwind `max-h-[...]` class approximating ~5 lines while collapsed. */
  collapsedMaxHeightClassName?: string;
  /** Pixel height threshold beyond which the fade & expand button appear. */
  overflowThresholdPx?: number;
  allowImages?: boolean;
  controlsId?: string;
}

/**
 * Renders Markdown clamped to ~5 lines by default with a smooth bottom fade
 * and expand/collapse toggle only when the content (including lazy images) overflows.
 */
export const CollapsibleMarkdownPreview: React.FC<CollapsibleMarkdownPreviewProps> = ({
  content,
  className = 'text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]',
  fadeClassName = 'from-[#FBF5EA] via-[#FBF5EA]/85 dark:from-[#241711] dark:via-[#241711]/85',
  collapsedMaxHeightClassName = 'max-h-[120px]',
  overflowThresholdPx = 132,
  allowImages = true,
  controlsId,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setExpanded(false);
    setIsOverflowing(false);
  }, [content]);

  useEffect(() => {
    if (!content.trim()) {
      setIsOverflowing(false);
      return;
    }
    const el = contentRef.current;
    if (!el) return;

    const checkOverflow = () => {
      setIsOverflowing(el.scrollHeight > overflowThresholdPx);
    };

    checkOverflow();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [content, overflowThresholdPx]);

  if (!content.trim()) return null;

  return (
    <div>
      <div className="relative">
        <div
          id={controlsId}
          className={!expanded && isOverflowing ? `${collapsedMaxHeightClassName} overflow-hidden` : ''}
        >
          <div ref={contentRef} className={className}>
            <SafeMarkdown content={content} allowImages={allowImages} />
          </div>
        </div>
        {!expanded && isOverflowing && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t to-transparent ${fadeClassName}`}
          />
        )}
      </div>
      {isOverflowing && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls={controlsId}
          className="mt-2 inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#F3E6D0]/70 px-2.5 py-1 text-[11px] font-semibold text-[#713D16] transition-colors hover:bg-[#EFE3CE] focus-visible:outline-2 focus-visible:outline-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C]/80 dark:text-[#F5DFA4] dark:hover:bg-[#302019]"
        >
          <span>{expanded ? '접기' : '펼쳐보기'}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      )}
    </div>
  );
};
