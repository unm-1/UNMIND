import React, {useCallback, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  Eye,
  EyeOff,
  Map as MapIcon,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type {
  AdminDefaultTimePreset,
  NavDirectoryItem,
  PageId,
  RadioTrack,
  SeasonType,
  TimeOfDay,
  WorkItem,
} from '../../types/cafe';
import type {MinimapRectPct} from '../../utils/cafeViewport';
import {getVisibleNavGroups} from '../../data/navGroups';
import type {MenuBoardTab} from './CafeMenuBoardModal';
import {RadioQuickMenu} from './RadioQuickMenu';

export interface ExploreQuickMenuItem {
  id: string;
  navId: PageId;
  targetPage: PageId;
  menuTab?: MenuBoardTab;
  label: string;
  subLabel: string;
  icon: React.ReactNode;
}

interface CafeExploreHudProps {
  scene: 'exterior' | 'interior';
  timeOfDay: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  season: SeasonType;
  displayZoomPct: number;
  minScale: number;
  maxScale: number;
  currentScale: number;
  minimapRect: MinimapRectPct;
  minimapBgSrc?: string;
  nativeFullscreenSupported: boolean;
  isNativeFullscreen: boolean;
  isRadioPlaying: boolean;
  activeTrack?: RadioTrack;
  radioTracks?: RadioTrack[];
  works?: WorkItem[];
  quickMenuItems: ExploreQuickMenuItem[];
  navMenuItems?: NavDirectoryItem[];
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onToggleFullscreen: () => void;
  onExitExplore: () => void;
  onJumpToWorldPct: (pctX: number, pctY: number) => void;
  onEnterCafe: () => void;
  onExitCafe: () => void;
  onChangeTimeOfDay: (time: TimeOfDay) => void;
  onChangeTimePreset?: (preset: AdminDefaultTimePreset) => void;
  onChangeSeason: (season: SeasonType) => void;
  onToggleRadio: () => void;
  onSelectTrack?: (trackId: string) => void;
  onOpenModal: (page: PageId, menuTab?: MenuBoardTab) => void;
  showMenuLabels?: boolean;
  onToggleMenuLabels?: () => void;
}

const SEASON_OPTIONS: Array<{id: SeasonType; label: string}> = [
  {id: 'spring', label: '봄'},
  {id: 'summer', label: '여름'},
  {id: 'autumn', label: '가을'},
  {id: 'winter', label: '겨울'},
];

const TIME_OPTIONS: Array<{
  preset: AdminDefaultTimePreset;
  timeOfDay: TimeOfDay;
  label: string;
  icon: 'morning' | 'evening';
}> = [
  {preset: 'dawn', timeOfDay: 'morning', label: '아침', icon: 'morning'},
  {preset: 'day', timeOfDay: 'morning', label: '낮', icon: 'morning'},
  {preset: 'dusk', timeOfDay: 'evening', label: '저녁', icon: 'evening'},
  {preset: 'night', timeOfDay: 'evening', label: '밤', icon: 'evening'},
];

const SEASON_KO: Record<SeasonType, string> = {
  spring: '봄',
  summer: '여름',
  autumn: '가을',
  winter: '겨울',
};

const PRESET_KO: Record<AdminDefaultTimePreset, string> = {
  dawn: '아침',
  day: '낮',
  dusk: '저녁',
  night: '밤',
};

export const CafeExploreHud: React.FC<CafeExploreHudProps> = ({
  scene,
  timeOfDay,
  timePreset,
  season,
  displayZoomPct,
  minScale,
  maxScale,
  currentScale,
  minimapRect,
  minimapBgSrc,
  nativeFullscreenSupported,
  isNativeFullscreen,
  isRadioPlaying,
  activeTrack,
  radioTracks = [],
  works = [],
  quickMenuItems,
  navMenuItems,
  onZoomIn,
  onZoomOut,
  onResetView,
  onToggleFullscreen,
  onExitExplore,
  onJumpToWorldPct,
  onEnterCafe,
  onExitCafe,
  onChangeTimeOfDay,
  onChangeTimePreset,
  onChangeSeason,
  onToggleRadio,
  onSelectTrack,
  onOpenModal,
  showMenuLabels = true,
  onToggleMenuLabels,
}) => {
  const [showMinimap, setShowMinimap] = useState(true);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'env' | 'menu'>('none');
  const [controlsCollapsed, setControlsCollapsed] = useState(false);

  const minimapRef = useRef<HTMLDivElement | null>(null);
  const minimapDraggingRef = useRef(false);

  const activePreset: AdminDefaultTimePreset =
    timePreset ?? (timeOfDay === 'evening' ? 'night' : 'day');

  const handleMinimapPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = minimapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const pctX = ((clientX - rect.left) / rect.width) * 100;
      const pctY = ((clientY - rect.top) / rect.height) * 100;
      onJumpToWorldPct(pctX, pctY);
    },
    [onJumpToWorldPct]
  );

  const canZoomIn = currentScale < maxScale - 0.01;
  const canZoomOut = currentScale > minScale + 0.01;

  const quickItemByNavId = useMemo(() => {
    const map = new Map<PageId, ExploreQuickMenuItem>();
    quickMenuItems.forEach((item) => map.set(item.navId, item));
    return map;
  }, [quickMenuItems]);

  const groupedQuickMenu = useMemo(() => {
    if (!navMenuItems || navMenuItems.length === 0) return [];
    return getVisibleNavGroups(navMenuItems)
      .map((group) => ({
        id: group.id,
        label: group.label,
        items: group.visibleItems
          .map((entry) => quickItemByNavId.get(entry.id))
          .filter((item): item is ExploreQuickMenuItem => Boolean(item)),
      }))
      .filter((group) => group.items.length > 0);
  }, [navMenuItems, quickItemByNavId]);

  const staffQuickItem = quickItemByNavId.get('staff');

  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 flex flex-col justify-between p-2 sm:p-3"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top Bar: Exit + Compact Controls */}
      <div className="flex items-start justify-between gap-2">
        {/* Left: Always-Visible Exit Button + Scene/Env Summary */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onExitExplore}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xs border-2 border-[#D4AA56] bg-[#241711]/95 px-3 py-1.5 text-xs font-bold text-[#F8EEDD] shadow-lg transition-colors hover:bg-[#3A251B] active:bg-[#4A3022]"
            aria-label="일반 화면으로 돌아가기"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#F5DFA4]" />
            <span>일반 화면</span>
            <span className="hidden font-mono-tabular text-[10px] font-normal text-[#DCC3A3] md:inline">
              (ESC)
            </span>
          </button>

          <div className="hidden items-center gap-1.5 rounded-xs border border-[#AC7D55]/80 bg-[#241711]/90 px-2.5 py-2 font-pixel text-[10px] text-[#F5DFA4] shadow sm:inline-flex">
            <Compass className="h-3.5 w-3.5 text-[#AC7D55]" />
            <span>
              {scene === 'exterior' ? 'EXTERIOR · 입구' : 'INTERIOR · 홀'} · {SEASON_KO[season]} ·{' '}
              {PRESET_KO[activePreset]}
            </span>
          </div>
        </div>

        {/* Right: Zoom + Action Cluster (Collapsible on Mobile) */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {/* Zoom Controls */}
            <div
              role="group"
              aria-label="화면 배율 조절"
              className="flex items-center rounded-xs border border-[#AC7D55] bg-[#241711]/95 p-0.5 text-[#F8EEDD] shadow-lg"
            >
              <button
                type="button"
                onClick={onZoomOut}
                disabled={!canZoomOut}
                className="flex h-9 w-9 items-center justify-center rounded-xs transition-colors hover:bg-[#3A251B] disabled:opacity-35"
                aria-label="화면 축소"
                title="축소 (-)"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span
                className="min-w-[46px] px-1 text-center font-mono-tabular text-[11px] font-bold text-[#F5DFA4]"
                aria-label={`현재 확대 배율 ${displayZoomPct}%`}
              >
                {displayZoomPct}%
              </span>
              <button
                type="button"
                onClick={onZoomIn}
                disabled={!canZoomIn}
                className="flex h-9 w-9 items-center justify-center rounded-xs transition-colors hover:bg-[#3A251B] disabled:opacity-35"
                aria-label="화면 확대"
                title="확대 (+)"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetView}
                className="flex h-9 items-center gap-1 border-l border-[#5E4132] px-2 text-[11px] font-semibold text-[#DCC3A3] transition-colors hover:bg-[#3A251B] hover:text-[#F8EEDD]"
                aria-label="화면 초기화"
                title="화면 초기화"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">초기화</span>
              </button>
            </div>

            {/* Mobile Toolbar Collapse Toggle */}
            <button
              type="button"
              onClick={() => {
                setControlsCollapsed((prev) => !prev);
                setOpenDrawer('none');
              }}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xs border border-[#AC7D55] bg-[#241711]/95 text-[#F8EEDD] shadow-lg sm:hidden"
              aria-label={controlsCollapsed ? '탐색 도구 펼치기' : '탐색 도구 접기'}
              aria-expanded={!controlsCollapsed}
            >
              {controlsCollapsed ? (
                <ChevronDown className="h-4 w-4 text-[#F5DFA4]" />
              ) : (
                <ChevronUp className="h-4 w-4 text-[#F5DFA4]" />
              )}
            </button>

            {/* Fullscreen Button (only when supported by browser) */}
            {nativeFullscreenSupported && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="hidden h-10 items-center gap-1.5 rounded-xs border border-[#AC7D55] bg-[#241711]/95 px-2.5 text-[11px] font-semibold text-[#F8EEDD] shadow-lg transition-colors hover:bg-[#3A251B] sm:inline-flex"
                aria-label={isNativeFullscreen ? '전체화면 해제' : '전체화면 진입'}
                title={isNativeFullscreen ? '전체화면 해제' : '전체화면'}
              >
                {isNativeFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-[#F5DFA4]" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-[#F5DFA4]" />
                )}
                <span className="hidden md:inline">
                  {isNativeFullscreen ? '전체화면 해제' : '전체화면'}
                </span>
              </button>
            )}
          </div>

          {/* Secondary Utility Strip (Always visible on >=sm; collapsible on mobile) */}
          <div
            className={`${
              controlsCollapsed ? 'hidden sm:flex' : 'flex'
            } flex-wrap items-center justify-end gap-1.5`}
          >
            {/* Scene Toggle */}
            <button
              type="button"
              onClick={scene === 'exterior' ? onEnterCafe : onExitCafe}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xs border border-[#AC7D55] bg-[#241711]/95 px-2.5 py-1 text-[11px] font-semibold text-[#F8EEDD] shadow transition-colors hover:bg-[#3A251B]"
            >
              <DoorOpen className="h-3.5 w-3.5 text-[#F5DFA4]" />
              <span>{scene === 'exterior' ? '실내 입장' : '실외로'}</span>
            </button>

            {/* Environment Drawer Toggle (Time / Season) */}
            <button
              type="button"
              onClick={() => setOpenDrawer((prev) => (prev === 'env' ? 'none' : 'env'))}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-xs border px-2.5 py-1 text-[11px] font-semibold shadow transition-colors ${
                openDrawer === 'env'
                  ? 'border-[#F5DFA4] bg-[#713D16] text-[#F8EEDD]'
                  : 'border-[#AC7D55] bg-[#241711]/95 text-[#F8EEDD] hover:bg-[#3A251B]'
              }`}
              aria-expanded={openDrawer === 'env'}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#F5DFA4]" />
              <span>시간·계절</span>
            </button>

            {/* CAFÉ RADIO Toggle + Quick Song Picker */}
            <RadioQuickMenu
              tracks={radioTracks}
              works={works}
              activeTrack={activeTrack}
              isRadioPlaying={isRadioPlaying}
              variant="hud"
              onToggleRadio={onToggleRadio}
              onSelectTrack={(trackId) => onSelectTrack?.(trackId)}
              onOpenRadioModal={
                !navMenuItems || navMenuItems.some((m) => m.id === 'radio' && m.visible !== false)
                  ? () => onOpenModal('radio')
                  : undefined
              }
            />

            {/* Quick Menu Drawer Toggle */}
            {quickMenuItems.length > 0 && (
              <button
                type="button"
                onClick={() => setOpenDrawer((prev) => (prev === 'menu' ? 'none' : 'menu'))}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-xs border px-2.5 py-1 text-[11px] font-semibold shadow transition-colors ${
                  openDrawer === 'menu'
                    ? 'border-[#F5DFA4] bg-[#713D16] text-[#F8EEDD]'
                    : 'border-[#AC7D55] bg-[#241711]/95 text-[#F8EEDD] hover:bg-[#3A251B]'
                }`}
                aria-expanded={openDrawer === 'menu'}
              >
                <Menu className="h-3.5 w-3.5 text-[#F5DFA4]" />
                <span>메뉴</span>
              </button>
            )}

            {/* Menu Labels ON/OFF Toggle */}
            {onToggleMenuLabels && (
              <button
                type="button"
                onClick={onToggleMenuLabels}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-xs border px-2.5 py-1 text-[11px] font-semibold shadow transition-colors ${
                  showMenuLabels
                    ? 'border-[#AC7D55] bg-[#241711]/95 text-[#F8EEDD] hover:bg-[#3A251B]'
                    : 'border-[#F5DFA4] bg-[#3A251B] text-[#F5DFA4]'
                }`}
                aria-pressed={!showMenuLabels}
                title={showMenuLabels ? '도트 위 메뉴 이름표 숨기기' : '도트 위 메뉴 이름표 표시하기'}
              >
                {showMenuLabels ? (
                  <Eye className="h-3.5 w-3.5 text-[#F5DFA4]" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-[#F5DFA4]" />
                )}
                <span>{showMenuLabels ? '메뉴 숨기기' : '메뉴 표시'}</span>
              </button>
            )}

            {/* Minimap ON/OFF Toggle */}
            <button
              type="button"
              onClick={() => setShowMinimap((prev) => !prev)}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-xs border px-2.5 py-1 text-[11px] font-semibold shadow transition-colors ${
                showMinimap
                  ? 'border-[#F5DFA4] bg-[#3A251B] text-[#F5DFA4]'
                  : 'border-[#AC7D55] bg-[#241711]/95 text-[#DCC3A3] hover:bg-[#3A251B]'
              }`}
              aria-pressed={showMinimap}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>미니맵</span>
            </button>

            {/* Mobile Fullscreen fallback button inside strip if supported */}
            {nativeFullscreenSupported && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xs border border-[#AC7D55] bg-[#241711]/95 px-2.5 py-1 text-[11px] font-semibold text-[#F8EEDD] shadow sm:hidden"
              >
                {isNativeFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-[#F5DFA4]" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-[#F5DFA4]" />
                )}
                <span>{isNativeFullscreen ? '축소' : '전체'}</span>
              </button>
            )}
          </div>

          {/* Collapsible Environment Panel (Time of Day & Season) */}
          {openDrawer === 'env' && (
            <div className="w-64 rounded-xs border-2 border-[#AC7D55] bg-[#241711]/96 p-3 text-[#F8EEDD] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#4A3226] pb-1.5">
                <span className="font-pixel text-[10px] font-bold text-[#F5DFA4]">
                  시간대 · 계절 전환
                </span>
                <button
                  type="button"
                  onClick={() => setOpenDrawer('none')}
                  className="rounded-xs p-0.5 text-[#DCC3A3] hover:bg-[#3A251B]"
                  aria-label="시간·계절 패널 닫기"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-2.5 space-y-2.5">
                <div>
                  <p className="mb-1 text-[10px] text-[#DCC3A3]">시간대</p>
                  <div className="grid grid-cols-4 gap-1">
                    {TIME_OPTIONS.map((tb) => {
                      const active = activePreset === tb.preset;
                      return (
                        <button
                          key={tb.preset}
                          type="button"
                          onClick={() => {
                            if (onChangeTimePreset) {
                              onChangeTimePreset(tb.preset);
                            } else {
                              onChangeTimeOfDay(tb.timeOfDay);
                            }
                          }}
                          className={`inline-flex min-h-[32px] items-center justify-center gap-0.5 rounded-xs border text-[11px] font-semibold ${
                            active
                              ? 'border-[#F5DFA4] bg-[#713D16] text-[#F8EEDD]'
                              : 'border-[#4A3226] bg-[#1B110C] text-[#DCC3A3] hover:border-[#AC7D55]'
                          }`}
                        >
                          {tb.icon === 'morning' ? (
                            <Sun className="h-3 w-3" />
                          ) : (
                            <Moon className="h-3 w-3" />
                          )}
                          <span>{tb.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[10px] text-[#DCC3A3]">계절</p>
                  <div className="grid grid-cols-4 gap-1">
                    {SEASON_OPTIONS.map((sb) => {
                      const active = season === sb.id;
                      return (
                        <button
                          key={sb.id}
                          type="button"
                          onClick={() => onChangeSeason(sb.id)}
                          className={`min-h-[32px] rounded-xs border text-[11px] font-semibold ${
                            active
                              ? 'border-[#96B78B] bg-[#566B50] text-[#F8EEDD]'
                              : 'border-[#4A3226] bg-[#1B110C] text-[#DCC3A3] hover:border-[#AC7D55]'
                          }`}
                        >
                          {sb.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Collapsible Quick Menu Drawer (Only visible menu items) */}
          {openDrawer === 'menu' && (
            <div className="max-h-[60dvh] w-64 overflow-y-auto rounded-xs border-2 border-[#AC7D55] bg-[#241711]/96 p-2.5 text-[#F8EEDD] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#4A3226] pb-1.5">
                <span className="font-pixel text-[10px] font-bold text-[#F5DFA4]">
                  CAFÉ DIRECTORY
                </span>
                <button
                  type="button"
                  onClick={() => setOpenDrawer('none')}
                  className="rounded-xs p-0.5 text-[#DCC3A3] hover:bg-[#3A251B]"
                  aria-label="메뉴 목록 닫기"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 space-y-2.5">
                {groupedQuickMenu.length > 0 ? (
                  <>
                    {groupedQuickMenu.map((group) => (
                      <div key={group.id}>
                        <p className="mb-1 px-0.5 font-pixel text-[10px] font-bold tracking-wider text-[#F5DFA4]">
                          {group.label}
                        </p>
                        <div className="grid grid-cols-1 gap-1">
                          {group.items.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setOpenDrawer('none');
                                onOpenModal(item.targetPage, item.menuTab);
                              }}
                              className="flex min-h-[38px] items-center gap-2 rounded-xs border border-[#4A3226] bg-[#1B110C] px-2.5 py-1.5 text-left transition-colors hover:border-[#AC7D55] hover:bg-[#302019]"
                            >
                              <span className="shrink-0">{item.icon}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-pixel text-[10px] font-bold text-[#F8EEDD]">
                                  {item.label}
                                </span>
                                <span className="block truncate text-[10px] text-[#DCC3A3]/80">
                                  {item.subLabel}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                    {staffQuickItem && (
                      <div className="border-t border-[#4A3226] pt-2">
                        <button
                          key={staffQuickItem.id}
                          type="button"
                          onClick={() => {
                            setOpenDrawer('none');
                            onOpenModal(staffQuickItem.targetPage, staffQuickItem.menuTab);
                          }}
                          className="flex min-h-[38px] w-full items-center gap-2 rounded-xs border border-[#AC7D55]/70 bg-[#302019] px-2.5 py-1.5 text-left transition-colors hover:border-[#F5DFA4]"
                        >
                          <span className="shrink-0">{staffQuickItem.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-pixel text-[10px] font-bold text-[#F5DFA4]">
                              {staffQuickItem.label}
                            </span>
                            <span className="block truncate text-[10px] text-[#DCC3A3]/85">
                              {staffQuickItem.subLabel}
                            </span>
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="grid grid-cols-1 gap-1">
                    {quickMenuItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setOpenDrawer('none');
                          onOpenModal(item.targetPage, item.menuTab);
                        }}
                        className="flex min-h-[38px] items-center gap-2 rounded-xs border border-[#4A3226] bg-[#1B110C] px-2.5 py-1.5 text-left transition-colors hover:border-[#AC7D55] hover:bg-[#302019]"
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-pixel text-[10px] font-bold text-[#F8EEDD]">
                            {item.label}
                          </span>
                          <span className="block truncate text-[10px] text-[#DCC3A3]/80">
                            {item.subLabel}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Gesture Hint (Left) + Interactive Minimap (Right) */}
      <div className="flex items-end justify-between gap-2">
        <div className="hidden rounded-xs border border-[#5E4132] bg-[#1B110C]/85 px-2.5 py-1 text-[10px] text-[#DCC3A3] shadow sm:block">
          빈 공간 드래그로 이동 · 휠/핀치로 확대 · 손님/메뉴 터치 가능
        </div>

        {showMinimap && (
          <div className="pointer-events-auto ml-auto flex flex-col items-end gap-1">
            <div className="w-[152px] rounded-xs border-2 border-[#AC7D55] bg-[#1A100C]/95 p-1 shadow-2xl sm:w-[192px]">
              <div className="mb-1 flex items-center justify-between px-0.5">
                <span className="font-pixel text-[9px] font-bold text-[#F5DFA4]">MINIMAP</span>
                <span className="font-mono-tabular text-[9px] text-[#DCC3A3]">
                  클릭·드래그 이동
                </span>
              </div>
              <div
                ref={minimapRef}
                role="slider"
                aria-label="미니맵 카메라 이동"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(minimapRect.left + minimapRect.width / 2)}
                tabIndex={0}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  minimapDraggingRef.current = true;
                  handleMinimapPoint(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!minimapDraggingRef.current) return;
                  e.stopPropagation();
                  handleMinimapPoint(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  minimapDraggingRef.current = false;
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                onPointerCancel={() => {
                  minimapDraggingRef.current = false;
                }}
                className="relative aspect-video w-full cursor-crosshair overflow-hidden rounded-xs border border-[#5E4132] bg-[#241711] touch-none select-none"
              >
                {minimapBgSrc && (
                  <img
                    src={minimapBgSrc}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="pixel-art pointer-events-none h-full w-full object-cover opacity-75"
                  />
                )}
                {/* Current Viewport Box */}
                <div
                  aria-hidden="true"
                  style={{
                    left: `${minimapRect.left}%`,
                    top: `${minimapRect.top}%`,
                    width: `${minimapRect.width}%`,
                    height: `${minimapRect.height}%`,
                  }}
                  className="pointer-events-none absolute border-2 border-[#F5DFA4] bg-[#F5DFA4]/20 shadow-[0_0_0_999px_rgba(14,8,5,0.45)]"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
