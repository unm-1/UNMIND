import React from 'react';
import {Hand, Minus, Plus, RotateCcw, ZoomIn} from 'lucide-react';

interface AdminStageZoomToolbarProps {
  displayZoomPct: number;
  currentScale: number;
  minScale: number;
  maxScale: number;
  selectedLabel?: string;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
}

/**
 * Compact viewport zoom bar for Admin placement studios.
 * Clearly separates viewport viewing zoom (화면 보기 배율) from actual object scale/coordinates
 * so zooming or panning never alters saved placements or marks drafts dirty.
 */
export const AdminStageZoomToolbar: React.FC<AdminStageZoomToolbarProps> = ({
  displayZoomPct,
  currentScale,
  minScale,
  maxScale,
  selectedLabel,
  onZoomIn,
  onZoomOut,
  onResetView,
}) => {
  const canZoomIn = currentScale < maxScale - 0.01;
  const canZoomOut = currentScale > minScale + 0.01;
  const isZoomed = currentScale > minScale + 0.01;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-[11px] dark:border-[#4A3226] dark:bg-[#241711]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 font-bold text-[#713D16] dark:text-[#F5DFA4]">
          <ZoomIn className="h-3.5 w-3.5" />
          <span>편집 화면 확대</span>
        </span>

        <div
          role="group"
          aria-label="편집 화면 확대 배율 조절"
          className="inline-flex items-center rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-0.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
        >
          <button
            type="button"
            onClick={onZoomOut}
            disabled={!canZoomOut}
            className="flex h-7 w-7 items-center justify-center rounded-xs hover:bg-[#EFE3CE] disabled:opacity-35 dark:hover:bg-[#302019]"
            aria-label="편집 화면 축소"
            title="화면 축소"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[46px] px-1.5 text-center font-mono-tabular font-bold text-[#302019] dark:text-[#F5DFA4]">
            {displayZoomPct}%
          </span>
          <button
            type="button"
            onClick={onZoomIn}
            disabled={!canZoomIn}
            className="flex h-7 w-7 items-center justify-center rounded-xs hover:bg-[#EFE3CE] disabled:opacity-35 dark:hover:bg-[#302019]"
            aria-label="편집 화면 확대"
            title="화면 확대"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetView}
            disabled={!isZoomed}
            className="inline-flex h-7 items-center gap-1 border-l border-[#DCC3A3] px-2 font-semibold text-[#713D16] hover:bg-[#EFE3CE] disabled:opacity-40 dark:border-[#4A3226] dark:text-[#DCC3A3] dark:hover:bg-[#302019]"
            aria-label="편집 화면 100% 초기화"
          >
            <RotateCcw className="h-3 w-3" />
            <span>100%</span>
          </button>
        </div>

        <span className="inline-flex items-center gap-1 text-[10px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
          <Hand className="h-3 w-3 shrink-0 text-[#566B50] dark:text-[#96B78B]" />
          <span>
            마우스 휠 확대 · {isZoomed ? '빈 공간 드래그로 화면 이동' : '확대 시 빈 공간 드래그 이동'} (실제 오브젝트 크기·좌표 변경 없음)
          </span>
        </span>
      </div>

      {selectedLabel && (
        <span className="rounded-xs border border-[#AC7D55]/60 bg-[#F3E6D0] px-2 py-0.5 font-semibold text-[#713D16] dark:bg-[#302019] dark:text-[#F5DFA4]">
          선택: {selectedLabel}
        </span>
      )}
    </div>
  );
};
