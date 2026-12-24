import React, {useEffect, useState} from 'react';
import {Clock, MessageCircle, Move, X} from 'lucide-react';
import {resolveMouseExpressionSlot} from '../../../data/assets';
import type {
  AdminDefaultTimePreset,
  AssetSlot,
  MouseExpressionKey,
  SeasonType,
  SiteBrandConfig,
  TimeOfDay,
} from '../../../types/cafe';
import {SafeImage} from '../../common/SafeImage';

interface UiDecorationLayerProps {
  scene: 'exterior' | 'interior';
  timeOfDay: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  season: SeasonType;
  brand: SiteBrandConfig;
  assets: Record<string, AssetSlot>;
  expression: MouseExpressionKey;
  speechPopupOpen: boolean;
  speechText: string;
  isRelocatingMouse: boolean;
  hideTopHud?: boolean;
  onCloseSpeech: () => void;
  onNextSpeech: () => void;
  onStartRelocateMouse: () => void;
  onCancelRelocateMouse: () => void;
  onOpenMenu?: () => void;
}

const SEASON_KO: Record<SeasonType, string> = {
  spring: '봄',
  summer: '여름',
  autumn: '가을',
  winter: '겨울',
};

const TIME_KO: Record<TimeOfDay, string> = {
  morning: '낮',
  evening: '밤',
};

const PRESET_KO: Record<AdminDefaultTimePreset, string> = {
  dawn: '아침',
  day: '낮',
  dusk: '저녁',
  night: '밤',
};

const EXPRESSION_BADGE_KO: Record<MouseExpressionKey, string> = {
  smile: '방긋 미소',
  blush: '수줍 발그레',
  surprised: '깜짝 놀람',
  confused: '갸우뚱',
  skeptical: '지긋이 의심',
  worried: '바쁨·허둥지둥',
  tear: '감동·울먹',
};

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

function formatLiveClock(now: Date): {desktop: string; compact: string} {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const day = WEEKDAY_KO[now.getDay()];

  const hour24 = now.getHours();
  const period = hour24 < 12 ? '오전' : '오후';
  const hour12 = hour24 % 12 || 12;
  const hh = String(hour12).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const sec = String(now.getSeconds()).padStart(2, '0');

  return {
    desktop: `${yyyy}.${mm}.${dd} (${day}) · ${period} ${hh}:${min}:${sec}`,
    compact: `${mm}.${dd} (${day}) ${period} ${hh}:${min}`,
  };
}

/**
 * Layer 4: UI Decoration Layer
 * - Clean HUD scene + season + day/night readout
 * - Live updating real-world date & clock display
 * - Barista click expression, speech popup, and touch-relocation banner
 */
export const UiDecorationLayer: React.FC<UiDecorationLayerProps> = ({
  scene,
  timeOfDay,
  timePreset,
  season,
  brand,
  assets,
  expression,
  speechPopupOpen,
  speechText,
  isRelocatingMouse,
  hideTopHud = false,
  onCloseSpeech,
  onNextSpeech,
  onStartRelocateMouse,
  onCancelRelocateMouse,
  onOpenMenu,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      setNow(new Date());
    };
    const timer = window.setInterval(tick, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') setNow(new Date());
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const cornerSrc = assets.uiCornerOrnament?.src;
  const activeMascotSlot = resolveMouseExpressionSlot(assets, expression);
  const formattedClock = formatLiveClock(now);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {cornerSrc && (
        <>
          <img
            src={cornerSrc}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            className="pixel-art absolute left-1 top-1 z-30 h-6 w-6 object-contain"
          />
          <img
            src={cornerSrc}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            className="pixel-art absolute right-1 top-1 z-30 h-6 w-6 -scale-x-100 object-contain"
          />
        </>
      )}

      {!hideTopHud && (
        <>
          {/* Left HUD Readout */}
          <div
            className={`absolute top-2.5 z-30 rounded-xs border border-[#AC7D55] bg-[#2B1B14]/92 px-2.5 py-1 font-pixel text-[10px] text-[#F8EEDD] shadow ${
              cornerSrc ? 'left-8' : 'left-2.5'
            }`}
          >
            {scene === 'exterior' ? 'EXTERIOR · 입구' : 'INTERIOR · 홀'} · {SEASON_KO[season]} ·{' '}
            {timePreset ? PRESET_KO[timePreset] : TIME_KO[timeOfDay]}
          </div>

          {/* Right Live Date & Time HUD Readout */}
          <div
            aria-live="off"
            className={`absolute top-2.5 z-30 inline-flex items-center gap-1.5 rounded-xs border border-[#AC7D55] bg-[#2B1B14]/92 px-2.5 py-1 font-mono-tabular text-[10px] font-medium text-[#F5DFA4] shadow sm:text-[11px] ${
              cornerSrc ? 'right-8' : 'right-2.5'
            }`}
          >
            <Clock className="h-3 w-3 shrink-0 text-[#AC7D55]" />
            <span className="hidden whitespace-nowrap sm:inline">{formattedClock.desktop}</span>
            <span className="whitespace-nowrap sm:hidden">{formattedClock.compact}</span>
          </div>
        </>
      )}

      {/* Tap-to-Relocate Prompt Bar */}
      {scene === 'interior' && isRelocatingMouse && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-[50] flex w-max max-w-[92%] -translate-x-1/2 items-center gap-2.5 rounded-xs border-2 border-[#D4AA56] bg-[#2B1B14]/95 px-3.5 py-2 text-xs text-[#F8EEDD] shadow-xl">
          <Move className="h-3.5 w-3.5 shrink-0 text-[#F5DFA4]" />
          <span className="font-medium">이동할 카페 바닥 위치를 터치·클릭해 주세요</span>
          <button
            type="button"
            onClick={onCancelRelocateMouse}
            className="shrink-0 rounded-xs border border-[#AC7D55] px-2 py-0.5 text-[11px] font-semibold text-[#F5DFA4] hover:bg-[#3B261C]"
          >
            취소
          </button>
        </div>
      )}

      {/* Mouse Barista Expression & Speech Popup Window */}
      {scene === 'interior' && speechPopupOpen && (
        <div
          role="dialog"
          aria-label="오너 바리스타 대화창"
          className="pointer-events-auto absolute inset-x-3 bottom-3 z-[50] mx-auto max-h-[calc(100%-24px)] max-w-sm overflow-y-auto rounded-xs border-2 border-[#713D16] bg-[#F8EEDD] p-3.5 text-[#302019] shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-96 sm:-translate-x-1/2 dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-0.5 sm:h-14 sm:w-14 dark:border-[#4A3226] dark:bg-[#1B110C]">
              <SafeImage
                src={activeMascotSlot?.src}
                alt={`쥐 바리스타 (${EXPRESSION_BADGE_KO[expression]})`}
                fallbackTitle="BARISTA"
                pixelArt
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                    {brand.creatorRoleLabel}
                  </span>
                  <span className="text-[10px] text-[#566B50] dark:text-[#96B78B]">
                    · {EXPRESSION_BADGE_KO[expression]}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCloseSpeech}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xs text-[#302019]/75 hover:bg-[#EFE3CE] dark:text-[#DCC3A3] dark:hover:bg-[#302019]"
                  aria-label="대화창 닫기"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-keep text-xs font-semibold leading-snug sm:text-sm">
                {speechText}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-[#DCC3A3] pt-2.5 dark:border-[#4A3226]">
            <button
              type="button"
              onClick={onStartRelocateMouse}
              className="inline-flex items-center gap-1 rounded-xs border border-[#566B50] px-2.5 py-1 text-[11px] font-semibold text-[#566B50] hover:bg-[#566B50]/10 dark:border-[#96B78B] dark:text-[#96B78B]"
            >
              <Move className="h-3 w-3" />
              <span>위치 옮기기</span>
            </button>
            <button
              type="button"
              onClick={onNextSpeech}
              className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2.5 py-1 text-[11px] font-semibold text-[#713D16] hover:bg-[#F3E6D0] dark:border-[#AC7D55] dark:text-[#DCC3A3] dark:hover:bg-[#302019]"
            >
              <MessageCircle className="h-3 w-3" />
              <span>한마디 더</span>
            </button>
            {onOpenMenu && (
              <button
                type="button"
                onClick={onOpenMenu}
                className="rounded-xs bg-[#713D16] px-2.5 py-1 text-[11px] font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                메뉴판 보기
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
