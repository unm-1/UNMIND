import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ChevronDown, ChevronUp, FileText, Pause, Play, X} from 'lucide-react';
import type {RadioTrack, WorkItem} from '../../types/cafe';

interface RadioQuickMenuProps {
  tracks: RadioTrack[];
  works?: WorkItem[];
  activeTrack?: RadioTrack;
  isRadioPlaying: boolean;
  variant?: 'bar' | 'hud';
  onToggleRadio: () => void;
  onSelectTrack: (trackId: string) => void;
  onOpenRadioModal?: () => void;
}

/**
 * Compact split radio quick control: play/pause toggle + popover song picker.
 * Song rows display strictly: title, artist/character, and linked work title.
 */
export const RadioQuickMenu: React.FC<RadioQuickMenuProps> = ({
  tracks,
  works = [],
  activeTrack,
  isRadioPlaying,
  variant = 'bar',
  onToggleRadio,
  onSelectTrack,
  onOpenRadioModal,
}) => {
  const [open, setOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const workTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of works) {
      map.set(w.id, w.title);
    }
    return map;
  }, [works]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const isHud = variant === 'hud';
  const groupClasses = isHud
    ? isRadioPlaying
      ? 'border-[#96B78B] bg-[#566B50] text-[#F8EEDD]'
      : 'border-[#AC7D55] bg-[#241711]/95 text-[#F8EEDD]'
    : isRadioPlaying
      ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
      : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]';

  const dividerClass = isHud
    ? isRadioPlaying
      ? 'border-[#F8EEDD]/25'
      : 'border-[#AC7D55]/50'
    : isRadioPlaying
      ? 'border-[#F8EEDD]/25'
      : 'border-[#DCC3A3] dark:border-[#4A3226]';

  const hoverClass = isHud
    ? isRadioPlaying
      ? 'hover:bg-[#495B44]'
      : 'hover:bg-[#3A251B]'
    : isRadioPlaying
      ? 'hover:bg-[#495B44]'
      : 'hover:bg-[#EFE3CE] dark:hover:bg-[#302019]';

  return (
    <div ref={rootRef} className="relative shrink-0">
      <div
        className={`inline-flex items-stretch overflow-hidden border transition-colors ${
          isHud ? 'min-h-[36px] rounded-xs shadow' : 'rounded-sm'
        } ${groupClasses}`}
      >
        <button
          type="button"
          onClick={onToggleRadio}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-xs font-medium transition-colors ${hoverClass}`}
          title={`CAFÉ RADIO: ${activeTrack?.title || '작품 OST'}`}
        >
          {isRadioPlaying ? (
            <Pause className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Play className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className={`font-pixel ${isHud ? 'text-[10px]' : 'text-[11px]'}`}>
            RADIO
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (!open && rootRef.current) {
              const rect = rootRef.current.getBoundingClientRect();
              setAlignLeft(rect.right < 340);
            }
            setOpen((prev) => !prev);
          }}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label="라디오 빠른 곡 선택 목록 열기"
          title="빠른 곡 선택"
          className={`inline-flex items-center justify-center border-l px-2 transition-colors ${dividerClass} ${hoverClass}`}
        >
          {open ? (
            isHud ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )
          ) : isHud ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {open && (
        <>
          {/* Mobile/tablet backdrop for viewport-fitted bottom sheet */}
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[75] bg-[#140B08]/55 md:hidden"
          />

          <div
            role="listbox"
            aria-label="라디오 빠른 곡 선택"
            className={`fixed inset-x-3 bottom-3 z-[80] flex max-h-[65dvh] flex-col overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] text-[#302019] shadow-2xl md:absolute md:inset-x-auto md:z-[70] md:w-[320px] md:max-h-[min(55dvh,320px)] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD] ${
              alignLeft ? 'md:left-0' : 'md:right-0'
            } ${
              isHud
                ? 'md:top-full md:bottom-auto md:mt-2 md:mb-0'
                : 'md:bottom-full md:top-auto md:mb-2 md:mt-0'
            }`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[#DCC3A3] bg-[#F3E6D0] px-3.5 py-2 md:hidden dark:border-[#4A3226] dark:bg-[#1B110C]">
              <span className="font-pixel text-xs font-bold text-[#713D16] dark:text-[#F5DFA4]">
                RADIO
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="빠른 곡 선택 닫기"
                className="inline-flex h-7 w-7 items-center justify-center rounded-xs border border-[#DCC3A3] text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#4A3226] dark:text-[#DCC3A3]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {tracks.length === 0 ? (
              <p className="px-3.5 py-4 text-center text-xs text-[#713D16]/75 dark:text-[#DCC3A3]/75">
                등록된 OST 트랙이 없습니다.
              </p>
            ) : (
              <div className="flex-1 divide-y divide-dashed divide-[#DCC3A3] overflow-y-auto overscroll-contain dark:divide-[#4A3226]">
              {tracks.map((track) => {
                const isCurrent = track.id === activeTrack?.id;
                const singerLabel = (track.artist || track.character || '').trim();
                const workLabel = (
                  (track.workId ? workTitleById.get(track.workId) : undefined) ||
                  track.project ||
                  ''
                ).trim();

                return (
                  <button
                    key={track.id}
                    type="button"
                    role="option"
                    aria-selected={isCurrent}
                    onClick={() => {
                      if (isCurrent && isRadioPlaying) {
                        onToggleRadio();
                      } else {
                        onSelectTrack(track.id);
                      }
                      setOpen(false);
                    }}
                    className={`block w-full px-3.5 py-2.5 text-left transition-colors ${
                      isCurrent
                        ? 'bg-[#F3E6D0] dark:bg-[#3A251B]'
                        : 'hover:bg-[#EFE3CE]/70 dark:hover:bg-[#302019]'
                    }`}
                  >
                    <p
                      className={`truncate text-xs font-bold ${
                        isCurrent
                          ? 'text-[#713D16] dark:text-[#F5DFA4]'
                          : 'text-[#302019] dark:text-[#F8EEDD]'
                      }`}
                    >
                      {track.title}
                    </p>
                    {(singerLabel || workLabel) && (
                      <p className="mt-0.5 truncate text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/80">
                        {[singerLabel, workLabel].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

            {onOpenRadioModal && (
              <div className="shrink-0 border-t border-[#DCC3A3] bg-[#F3E6D0] p-2 dark:border-[#4A3226] dark:bg-[#1B110C]">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenRadioModal();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xs bg-[#713D16] px-3 py-2 text-xs font-semibold text-[#F8EEDD] transition-colors hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C] dark:hover:bg-[#BE8F67]"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>가사 · 전체 OST 보기</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
