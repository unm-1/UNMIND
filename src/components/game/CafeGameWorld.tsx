import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  ExternalLink,
  Eye,
  EyeOff,
  Maximize2,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import {resolveMouseExpressionSlot} from '../../data/assets';
import {resolveBaristaDialogues} from '../../data/baristaDialogues';
import {getVisibleNavGroups} from '../../data/navGroups';
import {usePanZoomViewport} from '../../hooks/usePanZoomViewport';
import {playCuteMouseSqueak, playCuteStepPop} from '../../services/soundEffects';
import {
  exitDocumentFullscreen,
  isDocumentFullscreen,
  requestElementFullscreen,
  supportsNativeFullscreen,
} from '../../utils/cafeViewport';
import {sanitizeCatalogUrl} from '../../utils/workCatalog';
import type {
  AdminDefaultTimePreset,
  AssetSlot,
  BaristaDialogueEntry,
  CafeDecorPlacement,
  CafeGuestCharacter,
  CafeSpatialLayoutConfig,
  NavDirectoryItem,
  PageId,
  RadioTrack,
  SeasonType,
  SiteBrandConfig,
  TimeOfDay,
  WorkItem,
} from '../../types/cafe';
import {SafeImage} from '../common/SafeImage';
import {
  PixelCoffeeBeans,
  PixelCoffeeMachine,
  PixelDessertCase,
  PixelLetterBox,
  PixelMenuBoard,
  PixelNoticeBoard,
  PixelOpenSign,
  PixelReceiptIcon,
  PixelScrapbook,
  PixelSeasonalDecor,
  PixelStaffDoor,
  PixelSteamingCup,
  PixelTurntable,
} from '../pixel/PixelSprites';
import {CafeExploreHud} from './CafeExploreHud';
import type {MenuBoardTab} from './CafeMenuBoardModal';
import {RadioQuickMenu} from './RadioQuickMenu';
import {BackgroundLayer} from './layers/BackgroundLayer';
import {CafeDecorLayer} from './layers/CafeDecorLayer';
import {
  CafeGuestsLayer,
  type GuestDialogueOverlayPayload,
} from './layers/CafeGuestsLayer';
import {MascotLayer, type MouseStagePosition} from './layers/MascotLayer';
import {ObjectsLayer} from './layers/ObjectsLayer';
import {UiDecorationLayer} from './layers/UiDecorationLayer';

export type CafeScene = 'exterior' | 'interior';

const DialogueTicker: React.FC<{text: string}> = ({text}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [shouldScroll, setShouldScroll] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const checkOverflow = () => {
      setShouldScroll(measure.scrollWidth > container.clientWidth + 2);
    };

    checkOverflow();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(container);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [text]);

  const speedClass =
    text.length > 55 ? 'animate-dialogue-ticker-slow' : 'animate-dialogue-ticker';

  return (
    <div
      ref={containerRef}
      className="relative mt-0.5 flex h-5 items-center overflow-hidden text-xs font-medium text-[#302019] sm:h-6 sm:text-sm dark:text-[#F8EEDD]"
    >
      {/* Hidden single-line width probe for overflow detection */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap"
      >
        {text}
      </span>

      {shouldScroll ? (
        <div key={text} className={`flex w-max items-center ${speedClass}`}>
          <span className="shrink-0 whitespace-nowrap pr-12">{text}</span>
          <span aria-hidden="true" className="shrink-0 whitespace-nowrap pr-12">
            {text}
          </span>
        </div>
      ) : (
        <span className="truncate whitespace-nowrap">{text}</span>
      )}
    </div>
  );
};

const SEASON_BUTTONS: Array<{id: SeasonType; label: string}> = [
  {id: 'spring', label: '봄'},
  {id: 'summer', label: '여름'},
  {id: 'autumn', label: '가을'},
  {id: 'winter', label: '겨울'},
];

const TIME_PRESET_BUTTONS: Array<{
  preset: AdminDefaultTimePreset;
  timeOfDay: TimeOfDay;
  label: string;
  aria: string;
  icon: 'morning' | 'evening';
}> = [
  {preset: 'dawn', timeOfDay: 'morning', label: '아침', aria: '아침 시간대 선택', icon: 'morning'},
  {preset: 'day', timeOfDay: 'morning', label: '낮', aria: '낮 시간대 선택', icon: 'morning'},
  {preset: 'dusk', timeOfDay: 'evening', label: '저녁', aria: '저녁 시간대 선택', icon: 'evening'},
  {preset: 'night', timeOfDay: 'evening', label: '밤', aria: '밤 시간대 선택', icon: 'evening'},
];

interface CafeGameWorldProps {
  scene: CafeScene;
  brand: SiteBrandConfig;
  timeOfDay: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  season: SeasonType;
  assets: Record<string, AssetSlot>;
  guests?: CafeGuestCharacter[];
  cafeDecor?: CafeDecorPlacement[];
  navMenuItems?: NavDirectoryItem[];
  spatialLayout?: CafeSpatialLayoutConfig;
  activeEventTag?: string;
  guestDragEnabled?: boolean;
  baristaDialogues?: BaristaDialogueEntry[];
  exteriorGuideText?: string;
  interiorGuideText?: string;
  activeTrack?: RadioTrack;
  radioTracks?: RadioTrack[];
  works?: WorkItem[];
  isRadioPlaying: boolean;
  weatherEffectsEnabled?: boolean;
  animationsEnabled?: boolean;
  hasOpenModal?: boolean;
  onEnterCafe: () => void;
  onExitCafe: () => void;
  onOpenModal: (page: PageId, menuTab?: MenuBoardTab) => void;
  onChangeTimeOfDay: (time: TimeOfDay) => void;
  onChangeTimePreset?: (preset: AdminDefaultTimePreset) => void;
  onChangeSeason: (season: SeasonType) => void;
  onToggleRadio: () => void;
  onSelectTrack?: (trackId: string) => void;
  onSelectWork?: (work: WorkItem) => void;
}

export const CafeGameWorld: React.FC<CafeGameWorldProps> = ({
  scene,
  brand,
  timeOfDay,
  timePreset,
  season,
  assets,
  guests = [],
  cafeDecor = [],
  navMenuItems,
  spatialLayout,
  activeEventTag,
  guestDragEnabled = true,
  baristaDialogues,
  exteriorGuideText,
  interiorGuideText,
  activeTrack,
  radioTracks = [],
  works = [],
  isRadioPlaying,
  weatherEffectsEnabled = true,
  animationsEnabled = true,
  hasOpenModal = false,
  onEnterCafe,
  onExitCafe,
  onOpenModal,
  onChangeTimeOfDay,
  onChangeTimePreset,
  onChangeSeason,
  onToggleRadio,
  onSelectTrack,
  onSelectWork,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [isEntering, setIsEntering] = useState(false);
  const [hoveredTip, setHoveredTip] = useState<string | null>(null);
  const [speechPopupOpen, setSpeechPopupOpen] = useState(false);
  const [dialogueIndex, setDialogueIndex] = useState(0);
  const [showMenuLabels, setShowMenuLabels] = useState(true);
  const [moodOpen, setMoodOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const moodMenuRef = useRef<HTMLDivElement | null>(null);
  const linksMenuRef = useRef<HTMLDivElement | null>(null);
  const [guestDialogueOverlay, setGuestDialogueOverlay] =
    useState<GuestDialogueOverlayPayload | null>(null);
  const [activeDecorPopover, setActiveDecorPopover] = useState<{
    decor: CafeDecorPlacement;
    work: WorkItem;
  } | null>(null);

  useEffect(() => {
    setActiveDecorPopover(null);
    setMoodOpen(false);
    setLinksOpen(false);
  }, [scene, hasOpenModal]);

  useEffect(() => {
    if (!moodOpen && !linksOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (moodOpen && moodMenuRef.current && !moodMenuRef.current.contains(target)) {
        setMoodOpen(false);
      }
      if (linksOpen && linksMenuRef.current && !linksMenuRef.current.contains(target)) {
        setLinksOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoodOpen(false);
        setLinksOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moodOpen, linksOpen]);

  const homeExternalLinks = useMemo(() => {
    const list: Array<{id: string; label: string; url: string; isPrimary?: boolean}> = [];
    const platformUrl = sanitizeCatalogUrl(brand.platformUrl);
    if (brand.showPlatformShortcut !== false && brand.platformName.trim() && platformUrl) {
      list.push({
        id: 'primary-platform',
        label: brand.platformName.trim(),
        url: platformUrl,
        isPrimary: true,
      });
    }
    (brand.socialLinks ?? []).forEach((soc) => {
      const safeUrl = sanitizeCatalogUrl(soc.url);
      if (
        soc.showOnHome === true &&
        soc.visible !== false &&
        soc.label.trim().length > 0 &&
        safeUrl
      ) {
        list.push({
          id: soc.id,
          label: soc.label.trim(),
          url: safeUrl,
        });
      }
    });
    return list;
  }, [brand.showPlatformShortcut, brand.platformName, brand.platformUrl, brand.socialLinks]);

  const activeTimePreset = timePreset ?? (timeOfDay === 'evening' ? 'night' : 'day');

  useEffect(() => {
    if (!activeDecorPopover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveDecorPopover(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDecorPopover]);

  const activeBaristaDialogues = useMemo(
    () => resolveBaristaDialogues(baristaDialogues),
    [baristaDialogues]
  );

  // P5 Exploration & Zoom state (client-local only, zero Firestore writes)
  const [isExploreMode, setIsExploreMode] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Mouse Barista position & touch-relocation state
  const [mousePos, setMousePos] = useState<MouseStagePosition>({x: 38, y: 84.5});
  const [mouseFacing, setMouseFacing] = useState<'left' | 'right'>('right');
  const [hasManualMousePos, setHasManualMousePos] = useState(false);
  const [isRelocatingMouse, setIsRelocatingMouse] = useState(false);

  const nativeFullscreenSupported = useMemo(() => supportsNativeFullscreen(), []);
  const effectiveAnimations = animationsEnabled && isTabVisible && !prefersReducedMotion;
  const effectiveWeather = weatherEffectsEnabled && isTabVisible && !prefersReducedMotion;

  // Track browser tab visibility & reduced-motion preference
  useEffect(() => {
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', handleMotionChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      mq.removeEventListener?.('change', handleMotionChange);
    };
  }, []);

  // Track inline zoom state so wheel scroll in normal PC 100% mode stays untouched
  const [inlineZoomActive, setInlineZoomActive] = useState(false);

  const viewport = usePanZoomViewport({
    minScale: 1,
    maxScale: 4.5,
    zoomStep: 0.25,
    wheelZoomEnabled: isExploreMode || inlineZoomActive,
    dragPanEnabled: isExploreMode || inlineZoomActive,
    pinchZoomEnabled: isExploreMode || inlineZoomActive,
    gesturesDisabled: isRelocatingMouse,
    externalWorldRef: stageRef,
  });

  // Sync inlineZoomActive automatically when user zooms back to 100% in normal mode
  useEffect(() => {
    if (!isExploreMode && !viewport.isZoomed && inlineZoomActive) {
      setInlineZoomActive(false);
    } else if (!isExploreMode && viewport.isZoomed && !inlineZoomActive) {
      setInlineZoomActive(true);
    }
  }, [isExploreMode, viewport.isZoomed, inlineZoomActive]);

  // Sync native fullscreen events
  useEffect(() => {
    const syncFullscreen = () => {
      setIsNativeFullscreen(isDocumentFullscreen());
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    };
  }, []);

  // Lock background page scroll cleanly while full-viewport exploration mode is active
  useEffect(() => {
    if (!isExploreMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isExploreMode]);

  const {
    fitToViewportHeight,
    resetView,
    viewportElementRef: exploreViewportRef,
    transform: viewportTransform,
  } = viewport;

  const enterExploreMode = useCallback(
    (preferFitHeight: boolean = false) => {
      setIsExploreMode(true);
      setHoveredTip(null);

      const shouldFitHeight =
        preferFitHeight ||
        (typeof window !== 'undefined' &&
          (window.innerWidth < 768 || window.innerHeight > window.innerWidth * 0.72));

      window.requestAnimationFrame(() => {
        if (shouldFitHeight) {
          fitToViewportHeight();
          window.setTimeout(() => fitToViewportHeight(), 140);
        } else {
          resetView(viewportTransform.scale > 1.01 ? viewportTransform.scale : 1);
        }
      });
    },
    [fitToViewportHeight, resetView, viewportTransform.scale]
  );

  const exitExploreMode = useCallback(() => {
    void exitDocumentFullscreen();
    setIsExploreMode(false);
    setInlineZoomActive(false);
    window.requestAnimationFrame(() => {
      resetView(1);
    });
  }, [resetView]);

  const handleToggleFullscreen = useCallback(async () => {
    if (isDocumentFullscreen()) {
      await exitDocumentFullscreen();
      return;
    }
    await requestElementFullscreen(exploreViewportRef.current);
  }, [exploreViewportRef]);

  // Re-fit cleanly when mobile rotates between portrait and landscape during exploration mode
  useEffect(() => {
    if (!isExploreMode) return;
    const handleOrientation = () => {
      window.setTimeout(() => {
        if (window.innerWidth < 1024 && window.innerHeight > window.innerWidth * 0.72) {
          fitToViewportHeight();
        }
      }, 220);
    };
    window.addEventListener('orientationchange', handleOrientation);
    return () => window.removeEventListener('orientationchange', handleOrientation);
  }, [isExploreMode, fitToViewportHeight]);

  // ESC key exits exploration mode only when no modal/speech/relocate overlay is open
  useEffect(() => {
    if (!isExploreMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (hasOpenModal) return;
      if (isRelocatingMouse) {
        setIsRelocatingMouse(false);
        return;
      }
      if (speechPopupOpen) {
        setSpeechPopupOpen(false);
        return;
      }
      exitExploreMode();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExploreMode, hasOpenModal, isRelocatingMouse, speechPopupOpen, exitExploreMode]);

  const handleResetExploreOrInline = useCallback(() => {
    if (
      isExploreMode &&
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || window.innerHeight > window.innerWidth * 0.72)
    ) {
      fitToViewportHeight();
      return;
    }
    resetView(1);
  }, [isExploreMode, fitToViewportHeight, resetView]);

  const minimapBgSrc =
    scene === 'exterior' ? assets.cafeExterior?.src : assets.cafeInterior?.src;

  const safeDialogueIndex =
    activeBaristaDialogues.length > 0 ? dialogueIndex % activeBaristaDialogues.length : 0;
  const currentDialogue = activeBaristaDialogues[safeDialogueIndex] ?? activeBaristaDialogues[0];
  const activeMascotSlot = resolveMouseExpressionSlot(assets, currentDialogue.expression);

  const visiblePageIds = React.useMemo(() => {
    if (!navMenuItems || navMenuItems.length === 0) return null;
    const set = new Set<PageId>();
    navMenuItems.forEach((item) => {
      if (item.visible !== false) set.add(item.id);
    });
    return set;
  }, [navMenuItems]);

  const orderByPageId = React.useMemo(() => {
    const map = new Map<PageId, number>();
    navMenuItems?.forEach((item, idx) => {
      map.set(item.id, Number.isFinite(Number(item.order)) ? Number(item.order) : idx + 1);
    });
    return map;
  }, [navMenuItems]);

  const isNavItemVisible = (navId: PageId): boolean =>
    !visiblePageIds || visiblePageIds.has(navId);

  const anyMenuVisible =
    isNavItemVisible('menu') || isNavItemVisible('signature') || isNavItemVisible('seasonal');

  const mobileRooms: Array<{
    id: string;
    navId: PageId;
    targetPage: PageId;
    menuTab?: MenuBoardTab;
    label: string;
    subLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'mob-menu',
      navId: 'menu' as const,
      targetPage: 'menu' as const,
      menuTab: 'all' as const,
      label: 'MENU BOARD',
      subLabel: '전체·신작·예정',
      icon: <PixelMenuBoard src={assets.objMenuBoard?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-sig',
      navId: 'signature' as const,
      targetPage: 'menu' as const,
      menuTab: 'signature' as const,
      label: 'SIGNATURE',
      subLabel: '대표 시리즈',
      icon: <PixelCoffeeMachine src={assets.objCoffeeMachine?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-sea',
      navId: 'seasonal' as const,
      targetPage: 'menu' as const,
      menuTab: 'seasonal' as const,
      label: 'SEASONAL',
      subLabel: '신작 디저트',
      icon: <PixelDessertCase src={assets.objDessertCase?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-roast',
      navId: 'roasting' as const,
      targetPage: 'roasting' as const,
      label: 'ROASTING',
      subLabel: '예정작',
      icon: <PixelCoffeeBeans src={assets.objRoaster?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-note',
      navId: 'note' as const,
      targetPage: 'note' as const,
      label: "BARISTA'S NOTE",
      subLabel: '제작 일지',
      icon: <PixelSteamingCup src={assets.objCoffeeSteam?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-receipt',
      navId: 'receipt' as const,
      targetPage: 'receipt' as const,
      label: 'RECEIPT',
      subLabel: '업데이트',
      icon: <PixelReceiptIcon src={assets.objReceiptPos?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-radio',
      navId: 'radio' as const,
      targetPage: 'radio' as const,
      label: 'CAFÉ RADIO',
      subLabel: '작품 OST',
      icon: (
        <PixelTurntable
          src={assets.objTurntable?.src}
          isPlaying={isRadioPlaying}
          className="h-5 w-5"
        />
      ),
    },
    {
      id: 'mob-letter',
      navId: 'letter' as const,
      targetPage: 'letter' as const,
      label: 'LETTER BOX',
      subLabel: '익명 우편함',
      icon: <PixelLetterBox src={assets.objLetterBox?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-notice',
      navId: 'notice' as const,
      targetPage: 'notice' as const,
      label: 'NOTICE',
      subLabel: '공지사항',
      icon: <PixelNoticeBoard src={assets.objNoticeBoard?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-scrapbook',
      navId: 'scrapbook' as const,
      targetPage: 'scrapbook' as const,
      label: 'SCRAPBOOK',
      subLabel: '스크랩북',
      icon: <PixelScrapbook src={assets.objScrapbook?.src} className="h-5 w-5" />,
    },
    {
      id: 'mob-about',
      navId: 'about' as const,
      targetPage: 'about' as const,
      label: 'ABOUT US',
      subLabel: '소개 · FAQ',
      icon: (
        <PixelOpenSign
          src={assets.objSignboard?.src}
          isOpen={brand.isOpen}
          className="h-5 w-5"
        />
      ),
    },
    {
      id: 'mob-staff',
      navId: 'staff' as const,
      targetPage: 'staff' as const,
      label: 'STAFF ONLY',
      subLabel: '백오피스',
      icon: <PixelStaffDoor src={assets.objStaffDoor?.src} className="h-5 w-5" />,
    },
  ]
    .filter((spot) => isNavItemVisible(spot.navId))
    .sort((a, b) => (orderByPageId.get(a.navId) ?? 99) - (orderByPageId.get(b.navId) ?? 99));

  const mobileRoomByNavId = new Map(mobileRooms.map((spot) => [spot.navId, spot]));
  const mobileGroupCards =
    navMenuItems && navMenuItems.length > 0 ? getVisibleNavGroups(navMenuItems) : [];
  const staffMobileRoom = mobileRoomByNavId.get('staff');

  const handleDoorEnter = () => {
    setSpeechPopupOpen(false);
    setIsRelocatingMouse(false);
    setHoveredTip(null);
    setIsEntering(true);
    window.setTimeout(() => {
      onEnterCafe();
      setIsEntering(false);
    }, 240);
  };

  const advanceDialogue = useCallback(() => {
    setDialogueIndex((prev) => (prev + 1) % activeBaristaDialogues.length);
  }, [activeBaristaDialogues.length]);

  const handleBaristaTap = useCallback(() => {
    advanceDialogue();
    setSpeechPopupOpen(true);
    setHoveredTip(null);
  }, [advanceDialogue]);

  const handleBottomPortraitOrTalk = () => {
    if (scene === 'exterior') {
      handleDoorEnter();
      return;
    }
    playCuteMouseSqueak();
    handleBaristaTap();
  };

  const handleMovePosition = useCallback(
    (pos: MouseStagePosition, facing: 'left' | 'right', isManual: boolean) => {
      setMousePos(pos);
      setMouseFacing(facing);
      if (isManual) {
        setHasManualMousePos(true);
      }
    },
    []
  );

  const handleStageRelocateClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isRelocatingMouse || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.max(6, Math.min(94, Math.round(rawX * 10) / 10));
    const clampedY = Math.max(50, Math.min(94.5, Math.round(rawY * 10) / 10));

    const nextFacing = clampedX < mousePos.x ? 'left' : 'right';
    setMousePos({x: clampedX, y: clampedY});
    setMouseFacing(nextFacing);
    setHasManualMousePos(true);
    setIsRelocatingMouse(false);
    playCuteStepPop();
    setHoveredTip('찍찍! 바리스타가 새로운 자리로 총총 이동했어요.');
  };

  const defaultExteriorGuide = `어서 오세요! ${brand.brandName} 앞입니다. 출입문을 클릭해 입장하거나 메뉴 입간판·낮/밤·사계절 효과를 눌러보세요.`;
  const defaultInteriorGuide =
    '메뉴판·디저트·축음기·우편함을 누르거나, 쥐 바리스타를 터치·드래그해 자리를 옮겨보세요!';

  const activeDialogue =
    scene === 'exterior'
      ? (exteriorGuideText ?? '').trim() || defaultExteriorGuide
      : isRelocatingMouse
        ? '이동할 카페 바닥 위치를 터치하거나 클릭해 주세요!'
        : hoveredTip || (interiorGuideText ?? '').trim() || defaultInteriorGuide;

  const dialogueFrameSrc = assets.uiDialogueFrame?.src;

  return (
    <div className="flex flex-1 flex-col justify-between gap-3 px-3 py-3 sm:px-5 sm:py-4 lg:overflow-hidden">
      {/* Main Layered Game Stage */}
      <div className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col justify-center">
        <div
          ref={viewport.viewportRef}
          {...viewport.viewportEventHandlers}
          className={
            isExploreMode
              ? `cafe-stage-nodrag fixed inset-0 z-[45] h-[100dvh] w-screen overflow-hidden bg-[#140B08] select-none touch-none ${
                  viewport.isPanning
                    ? 'cursor-grabbing [&_*]:!cursor-grabbing'
                    : viewport.canPan && !isRelocatingMouse
                      ? 'cursor-grab'
                      : 'cursor-default'
                }`
              : `cafe-stage-nodrag relative mx-auto aspect-video w-full overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#241711] shadow-xl transition-opacity duration-300 dark:border-[#AC7D55] ${
                  isEntering ? 'scale-[1.02] opacity-0' : 'opacity-100'
                } ${
                  viewport.isZoomed
                    ? viewport.isPanning
                      ? 'cursor-grabbing [&_*]:!cursor-grabbing touch-none'
                      : 'cursor-grab touch-none'
                    : ''
                }`
          }
        >
          {/* Single Transformed 16:9 World Container: All Layers Share Exact World Coordinates */}
          <div
            ref={stageRef}
            style={viewport.worldStyle}
            className="cafe-stage-nodrag relative overflow-hidden select-none"
          >
            {/* Layer 1: Background & Scenery Layer */}
            <BackgroundLayer
              scene={scene}
              timeOfDay={timeOfDay}
              season={season}
              brand={brand}
              assets={assets}
              weatherEffectsEnabled={effectiveWeather}
              animationsEnabled={effectiveAnimations}
            />

            {/* Layer 2: Furniture & Props Layer */}
            <ObjectsLayer
              scene={scene}
              timeOfDay={timeOfDay}
              season={season}
              brand={brand}
              assets={assets}
              navMenuItems={navMenuItems}
              spatialLayout={spatialLayout}
              isRadioPlaying={isRadioPlaying}
              animationsEnabled={effectiveAnimations}
              hideZoneLabels={!showMenuLabels}
              showLabelsOnMobile={isExploreMode}
              onEnterCafe={handleDoorEnter}
              onOpenModal={onOpenModal}
              onHoverTip={setHoveredTip}
            />

            {/* Layer 2.2: Café Decor Placements Layer (Interior & Exterior) */}
            <CafeDecorLayer
              scene={scene}
              decors={cafeDecor}
              works={works}
              timeOfDay={timeOfDay}
              timePreset={timePreset}
              season={season}
              activeEventTag={activeEventTag}
              onSelectDecorWork={
                onSelectWork
                  ? (payload) =>
                      setActiveDecorPopover((prev) =>
                        prev?.decor.id === payload.decor.id ? null : payload
                      )
                  : undefined
              }
              onHoverTip={setHoveredTip}
            />

            {/* Layer 2.5: Interactive Café Guests Layer */}
            <CafeGuestsLayer
              scene={scene}
              stageRef={stageRef}
              guests={guests}
              guestDragEnabled={guestDragEnabled}
              timeOfDay={timeOfDay}
              timePreset={timePreset}
              animationsEnabled={effectiveAnimations}
              renderInlineBubble={!isExploreMode && !viewport.isZoomed}
              onBubbleChange={setGuestDialogueOverlay}
              onHoverTip={setHoveredTip}
            />

            {/* Layer 3: Expressive Touch-Movable Mouse Barista Layer */}
            <MascotLayer
              scene={scene}
              stageRef={stageRef}
              assets={assets}
              expression={currentDialogue.expression}
              speechPopupOpen={speechPopupOpen}
              position={mousePos}
              facing={mouseFacing}
              hasManualPos={hasManualMousePos}
              isRelocating={isRelocatingMouse}
              animationsEnabled={effectiveAnimations}
              onMovePosition={handleMovePosition}
              onBaristaTap={handleBaristaTap}
              onHoverTip={setHoveredTip}
            />

            {/* Optional Tap-to-Relocate Destination Overlay */}
            {scene === 'interior' && isRelocatingMouse && (
              <div
                onClick={handleStageRelocateClick}
                className="pointer-events-auto absolute inset-0 z-28 cursor-crosshair bg-[#1A100C]/20"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setIsRelocatingMouse(false);
                }}
                aria-label="바리스타를 이동시킬 카페 위치 클릭"
              >
                <div className="pointer-events-none absolute inset-x-4 bottom-[6%] top-[50%] rounded-sm border-2 border-dashed border-[#F5DFA4]/80 bg-[#F5DFA4]/8" />
              </div>
            )}

          </div>

          {/* Unclipped 1x Guest Dialogue Card (always shown on mobile, zoom, or explore mode) */}
          {guestDialogueOverlay && !speechPopupOpen && (
            <div
              role="status"
              aria-label={`${guestDialogueOverlay.guest.name} 대화창`}
              onPointerDown={(e) => e.stopPropagation()}
              className={`pointer-events-auto absolute inset-x-3 bottom-3 z-[50] mx-auto max-h-[calc(100%-24px)] max-w-sm overflow-y-auto rounded-xs border-2 border-[#713D16] bg-[#FBF5EA]/96 p-3 text-[#302019] shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-80 sm:-translate-x-1/2 dark:border-[#AC7D55] dark:bg-[#241711]/96 dark:text-[#F8EEDD] ${
                isExploreMode || viewport.isZoomed ? 'block' : 'block md:hidden'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#F3E6D0] p-0.5 dark:border-[#4A3226] dark:bg-[#1B110C]">
                  <img
                    src={guestDialogueOverlay.guest.imageUrl}
                    alt={guestDialogueOverlay.guest.name}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="pixel-art h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-[#DCC3A3] pb-1 dark:border-[#4A3226]">
                    <span className="truncate font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                      {guestDialogueOverlay.guest.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => guestDialogueOverlay.onClose()}
                      aria-label="대화창 닫기"
                      className="rounded-xs p-0.5 opacity-75 hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-keep text-xs leading-snug">
                    {guestDialogueOverlay.text}
                  </p>
                  {guestDialogueOverlay.hasMultipleLines && (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => guestDialogueOverlay.onNext()}
                        className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2 py-0.5 text-[10px] font-semibold text-[#713D16] hover:bg-[#F3E6D0] dark:border-[#AC7D55] dark:text-[#F5DFA4] dark:hover:bg-[#302019]"
                      >
                        <MessageCircle className="h-3 w-3" />
                        <span>한마디 더</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Floating Work-Detail Popover for Work-Linked Decor / Menu Images (outside zoom transform) */}
          {activeDecorPopover && onSelectWork && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setActiveDecorPopover(null)}
                className="pointer-events-auto absolute inset-0 z-[48]"
              />
              <div
                role="dialog"
                aria-label={`${activeDecorPopover.decor.name} 작품 안내`}
                className="pointer-events-auto absolute bottom-3 left-1/2 z-[50] flex w-[min(92%,340px)] -translate-x-1/2 items-center gap-3 rounded-sm border-2 border-[#AC7D55] bg-[#2B1B14]/95 px-3.5 py-2.5 text-[#F8EEDD] shadow-2xl backdrop-blur-xs"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#AC7D55]/60 bg-[#1B110C] p-1">
                  <img
                    src={activeDecorPopover.decor.imageUrl}
                    alt={activeDecorPopover.decor.name}
                    referrerPolicy="no-referrer"
                    className="pixel-art h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-pixel text-[11px] text-[#F5DFA4]">
                    {activeDecorPopover.decor.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-bold text-[#F8EEDD]">
                    {activeDecorPopover.work.title}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const targetWork = activeDecorPopover.work;
                        setActiveDecorPopover(null);
                        onSelectWork(targetWork);
                      }}
                      className="rounded-xs bg-[#AC7D55] px-2.5 py-1 text-[11px] font-bold text-[#1A100C] hover:bg-[#F5DFA4]"
                    >
                      작품 상세
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDecorPopover(null)}
                      className="rounded-xs border border-[#AC7D55]/55 px-2 py-1 text-[11px] text-[#DCC3A3] hover:border-[#F5DFA4] hover:text-[#F8EEDD]"
                    >
                      닫기
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Layer 4: Crisp 1x UI Decoration, Live Clock HUD & Speech Popup Overlay (outside zoom transform) */}
          <UiDecorationLayer
            scene={scene}
            timeOfDay={timeOfDay}
            timePreset={timePreset}
            season={season}
            brand={brand}
            assets={assets}
            expression={currentDialogue.expression}
            speechPopupOpen={speechPopupOpen}
            speechText={currentDialogue.line}
            isRelocatingMouse={isRelocatingMouse}
            hideTopHud={isExploreMode || !showMenuLabels}
            onCloseSpeech={() => setSpeechPopupOpen(false)}
            onNextSpeech={() => {
              playCuteMouseSqueak();
              advanceDialogue();
            }}
            onStartRelocateMouse={() => {
              playCuteStepPop();
              setSpeechPopupOpen(false);
              setIsRelocatingMouse(true);
            }}
            onCancelRelocateMouse={() => setIsRelocatingMouse(false)}
            onOpenMenu={
              anyMenuVisible
                ? () => {
                    setSpeechPopupOpen(false);
                    onOpenModal('menu');
                  }
                : undefined
            }
          />

          {/* Normal Mode PC Stage Floating Zoom & Immersive Explore Trigger */}
          {!isExploreMode && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute bottom-2.5 right-2.5 z-35 hidden items-center gap-1 rounded-xs border border-[#AC7D55] bg-[#241711]/92 p-1 text-[#F8EEDD] shadow-lg md:flex"
            >
              {viewport.isZoomed && (
                <>
                  <button
                    type="button"
                    onClick={() => viewport.zoomOut()}
                    disabled={viewport.transform.scale <= viewport.minScale + 0.01}
                    className="flex h-7 w-7 items-center justify-center rounded-xs transition-colors hover:bg-[#3A251B] disabled:opacity-35"
                    aria-label="화면 축소"
                    title="화면 축소 (-)"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[40px] px-1 text-center font-mono-tabular text-[11px] font-bold text-[#F5DFA4]">
                    {viewport.displayZoomPct}%
                  </span>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setInlineZoomActive(true);
                  viewport.zoomIn();
                }}
                disabled={viewport.transform.scale >= viewport.maxScale - 0.01}
                className="flex h-7 items-center gap-1 rounded-xs px-2 text-[11px] font-semibold transition-colors hover:bg-[#3A251B] disabled:opacity-35"
                aria-label="화면 확대"
                title="화면 확대 (+)"
              >
                <Plus className="h-3.5 w-3.5 text-[#F5DFA4]" />
                {!viewport.isZoomed && <span>확대</span>}
              </button>
              {viewport.isZoomed && (
                <button
                  type="button"
                  onClick={() => {
                    viewport.resetView(1);
                    setInlineZoomActive(false);
                  }}
                  className="flex h-7 items-center gap-1 border-l border-[#5E4132] px-2 text-[11px] font-semibold text-[#DCC3A3] transition-colors hover:bg-[#3A251B] hover:text-[#F8EEDD]"
                  aria-label="화면 초기화"
                  title="100% 초기화"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>초기화</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowMenuLabels((prev) => !prev)}
                className={`inline-flex h-7 items-center gap-1 border-l border-[#5E4132] px-2 text-[11px] font-semibold transition-colors hover:bg-[#3A251B] ${
                  showMenuLabels ? 'text-[#DCC3A3] hover:text-[#F8EEDD]' : 'text-[#F5DFA4]'
                }`}
                aria-pressed={!showMenuLabels}
                aria-label={showMenuLabels ? '메뉴 이름표 숨기기' : '메뉴 이름표 표시하기'}
                title={showMenuLabels ? '도트 위 메뉴·안내 UI 숨기기' : '도트 위 메뉴·안내 UI 표시하기'}
              >
                {showMenuLabels ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-[#F5DFA4]" />
                )}
                <span>{showMenuLabels ? '메뉴 숨기기' : '메뉴 표시'}</span>
              </button>
              <button
                type="button"
                onClick={() => enterExploreMode(false)}
                className="inline-flex h-7 items-center gap-1.5 border-l border-[#5E4132] pl-2.5 pr-2 text-[11px] font-bold text-[#F5DFA4] transition-colors hover:bg-[#3A251B]"
                aria-label="몰입형 카페 탐색 모드 열기"
                title="몰입형 탐색 모드 (휠 확대 · 드래그 · 미니맵 · 전체화면)"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>카페 탐색</span>
              </button>
            </div>
          )}

          {/* Full-Viewport Immersive Exploration HUD */}
          {isExploreMode && (
            <CafeExploreHud
              scene={scene}
              timeOfDay={timeOfDay}
              timePreset={timePreset}
              season={season}
              displayZoomPct={viewport.displayZoomPct}
              minScale={viewport.minScale}
              maxScale={viewport.maxScale}
              currentScale={viewport.transform.scale}
              minimapRect={viewport.minimapRect}
              minimapBgSrc={minimapBgSrc}
              nativeFullscreenSupported={nativeFullscreenSupported}
              isNativeFullscreen={isNativeFullscreen}
              isRadioPlaying={isRadioPlaying}
              activeTrack={activeTrack}
              radioTracks={radioTracks}
              works={works}
              quickMenuItems={mobileRooms}
              navMenuItems={navMenuItems}
              onZoomIn={viewport.zoomIn}
              onZoomOut={viewport.zoomOut}
              onResetView={handleResetExploreOrInline}
              onToggleFullscreen={() => void handleToggleFullscreen()}
              onExitExplore={exitExploreMode}
              onJumpToWorldPct={viewport.jumpToWorldPct}
              onEnterCafe={handleDoorEnter}
              onExitCafe={onExitCafe}
              onChangeTimeOfDay={onChangeTimeOfDay}
              onChangeTimePreset={onChangeTimePreset}
              onChangeSeason={onChangeSeason}
              onToggleRadio={onToggleRadio}
              onSelectTrack={onSelectTrack}
              onOpenModal={onOpenModal}
              showMenuLabels={showMenuLabels}
              onToggleMenuLabels={() => setShowMenuLabels((prev) => !prev)}
            />
          )}
        </div>

        {/* Mobile Dedicated '카페 탐색하기' Entry Button (Preserves Normal Mobile Screen) */}
        <div className="mt-2.5 flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={() => enterExploreMode(true)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-sm border-2 border-[#713D16] bg-[#302019] px-4 py-2 text-xs font-bold text-[#F8EEDD] shadow-sm transition-colors active:bg-[#4A3022] dark:border-[#AC7D55] dark:bg-[#241711]"
          >
            <Compass className="h-4 w-4 text-[#F5DFA4]" />
            <span>카페 탐색하기</span>
            <span className="font-mono-tabular text-[10px] font-normal text-[#DCC3A3]">
              (확대·스와이프)
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowMenuLabels((prev) => !prev)}
            aria-pressed={!showMenuLabels}
            className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-sm border-2 px-3 py-2 text-xs font-bold shadow-sm transition-colors ${
              showMenuLabels
                ? 'border-[#DCC3A3] bg-[#FBF5EA] text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]'
                : 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
            }`}
          >
            {showMenuLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{showMenuLabels ? '메뉴 숨김' : '메뉴 표시'}</span>
          </button>
        </div>

        {/* Mobile / Small-Tablet 2x2 Group Card Dock */}
        {scene === 'interior' ? (
          <div className="mt-2.5 space-y-2 md:hidden">
            {mobileGroupCards.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {mobileGroupCards.map((group) => {
                  const firstSpot = mobileRoomByNavId.get(group.firstVisiblePage);
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() =>
                        onOpenModal(
                          firstSpot?.targetPage ?? group.firstVisiblePage,
                          firstSpot?.menuTab
                        )
                      }
                      className="flex min-h-[58px] min-w-0 items-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-2 text-left transition-colors active:bg-[#F3E6D0] dark:border-[#4A3226] dark:bg-[#241711]"
                    >
                      <span className="shrink-0">{firstSpot?.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-pixel text-[11px] font-bold text-[#302019] dark:text-[#F8EEDD]">
                          {group.label}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-[#713D16] dark:text-[#DCC3A3]">
                          {group.summaryLine}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {staffMobileRoom && (
              <button
                type="button"
                onClick={() =>
                  onOpenModal(staffMobileRoom.targetPage, staffMobileRoom.menuTab)
                }
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm border border-[#713D16] bg-[#713D16] px-3 py-2 text-left text-[#F8EEDD] transition-colors active:bg-[#5A2F10] dark:border-[#AC7D55] dark:bg-[#4A3226]"
              >
                <span className="shrink-0">{staffMobileRoom.icon}</span>
                <span className="font-pixel text-[11px] font-bold">
                  {staffMobileRoom.label}
                </span>
                <span className="text-[10px] opacity-90">{staffMobileRoom.subLabel}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 md:hidden">
            <button
              type="button"
              onClick={handleDoorEnter}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-sm bg-[#713D16] px-5 py-2.5 text-xs font-bold text-[#F8EEDD]"
            >
              <DoorOpen className="h-4 w-4" />
              <span>카페 문 열고 입장하기</span>
            </button>
            {anyMenuVisible && (
              <button
                type="button"
                onClick={() => onOpenModal('menu')}
                className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-[#713D16] bg-[#FBF5EA] px-4 py-2.5 text-xs font-semibold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]"
              >
                메뉴판 미리보기
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom UI Decoration Dialogue Box & Time/Season Controls */}
      <div
        className="relative z-30 mx-auto w-full max-w-[1220px] rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3 sm:px-4 sm:py-3 dark:border-[#4A3226] dark:bg-[#241711]"
        style={
          dialogueFrameSrc
            ? {
                backgroundImage: `url(${dialogueFrameSrc})`,
                backgroundSize: '100% 100%',
              }
            : undefined
        }
      >
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center lg:gap-4">
          {/* Mascot Portrait & Dialogue */}
          <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
            <button
              type="button"
              onClick={handleBottomPortraitOrTalk}
              className="animate-mascot-bob flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-[#713D16] bg-[#F8EEDD] p-0.5 dark:border-[#AC7D55] dark:bg-[#1B110C]"
              aria-label="오너 쥐 바리스타 말 걸기"
            >
              <SafeImage
                src={activeMascotSlot?.src}
                alt="오너 바리스타 마스코트"
                fallbackTitle="BARISTA"
                pixelArt
                className="h-full w-full object-contain"
              />
            </button>

            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="flex min-w-0 items-center gap-2 overflow-hidden text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                <span className="max-w-full truncate whitespace-nowrap font-pixel font-bold">
                  {brand.creatorRoleLabel}
                </span>
                {brand.slogan?.trim() && (
                  <>
                    <span aria-hidden="true" className="shrink-0">
                      ·
                    </span>
                    <span className="min-w-0 flex-1 truncate font-pixel">{brand.slogan}</span>
                  </>
                )}
              </div>
              <DialogueTicker text={activeDialogue} />
            </div>
          </div>

          {/* Right Bottom Controls: Scene Nav + Mood Popover + Radio + External Links Popover */}
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap lg:justify-end">
            {scene === 'exterior' ? (
              <button
                type="button"
                onClick={handleDoorEnter}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm bg-[#713D16] px-3.5 py-2 text-xs font-semibold text-[#F8EEDD] transition-colors hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                <DoorOpen className="h-3.5 w-3.5 shrink-0" />
                <span>카페 입장하기</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleBottomPortraitOrTalk}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border border-[#713D16] bg-[#F3E6D0] px-3 py-2 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#EAD8BA] dark:border-[#AC7D55] dark:bg-[#302019] dark:text-[#F8EEDD]"
                >
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>말 걸기</span>
                </button>
                <button
                  type="button"
                  onClick={onExitCafe}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-medium text-[#302019] transition-colors hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]"
                >
                  <DoorOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>카페 밖으로</span>
                </button>
              </>
            )}

            {/* Combined Mood Popover: Time (4) + Season (4) */}
            <div ref={moodMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setLinksOpen(false);
                  setMoodOpen((prev) => !prev);
                }}
                aria-expanded={moodOpen}
                aria-haspopup="dialog"
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2.5 py-2 text-xs font-semibold transition-colors ${
                  moodOpen
                    ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3] dark:hover:border-[#AC7D55]'
                }`}
              >
                <PixelSeasonalDecor className="h-4 w-4 shrink-0" mood={season} />
                <span>분위기</span>
                {moodOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>

              {moodOpen && (
                <>
                  <div
                    aria-hidden="true"
                    onClick={() => setMoodOpen(false)}
                    className="fixed inset-0 z-[75] bg-[#140B08]/55 md:hidden"
                  />
                  <div
                    role="dialog"
                    aria-label="카페 분위기 선택 (시간대 및 계절)"
                    className="fixed inset-x-3 bottom-3 z-[80] rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] p-3.5 text-[#302019] shadow-2xl md:absolute md:inset-x-auto md:right-0 md:bottom-full md:z-[70] md:mb-2 md:w-[272px] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]"
                  >
                    <div className="flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
                      <span className="font-pixel text-xs font-bold text-[#713D16] dark:text-[#F5DFA4]">
                        분위기 설정
                      </span>
                      <button
                        type="button"
                        onClick={() => setMoodOpen(false)}
                        aria-label="분위기 선택창 닫기"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-xs border border-[#DCC3A3] text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#4A3226] dark:text-[#DCC3A3] dark:hover:bg-[#302019]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-3 space-y-3">
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold text-[#713D16] dark:text-[#DCC3A3]">
                          시간대
                        </p>
                        <div
                          role="group"
                          aria-label="카페 시간대 선택"
                          className="grid grid-cols-4 gap-1"
                        >
                          {TIME_PRESET_BUTTONS.map((tb) => {
                            const active = activeTimePreset === tb.preset;
                            return (
                              <button
                                key={tb.preset}
                                type="button"
                                aria-label={tb.aria}
                                onClick={() => {
                                  if (onChangeTimePreset) {
                                    onChangeTimePreset(tb.preset);
                                  } else {
                                    onChangeTimeOfDay(tb.timeOfDay);
                                  }
                                }}
                                className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xs border px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                  active
                                    ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                    : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019]/80 hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]'
                                }`}
                              >
                                {tb.icon === 'morning' ? (
                                  <Sun className="h-3 w-3 shrink-0" />
                                ) : (
                                  <Moon className="h-3 w-3 shrink-0" />
                                )}
                                <span>{tb.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold text-[#713D16] dark:text-[#DCC3A3]">
                          계절
                        </p>
                        <div
                          role="group"
                          aria-label="계절 선택"
                          className="grid grid-cols-4 gap-1"
                        >
                          {SEASON_BUTTONS.map((sb) => {
                            const active = season === sb.id;
                            return (
                              <button
                                key={sb.id}
                                type="button"
                                onClick={() => onChangeSeason(sb.id)}
                                className={`min-h-[36px] rounded-xs border px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                  active
                                    ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                                    : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019]/80 hover:border-[#566B50] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]'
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
                </>
              )}
            </div>

            {/* Mini Radio Trigger + Quick Song Picker */}
            <RadioQuickMenu
              tracks={radioTracks}
              works={works}
              activeTrack={activeTrack}
              isRadioPlaying={isRadioPlaying}
              variant="bar"
              onToggleRadio={onToggleRadio}
              onSelectTrack={(trackId) => onSelectTrack?.(trackId)}
              onOpenRadioModal={
                !navMenuItems || navMenuItems.some((m) => m.id === 'radio' && m.visible !== false)
                  ? () => onOpenModal('radio')
                  : undefined
              }
            />

            {/* Grouped External Links Popover ("작품 보러 가기") */}
            {homeExternalLinks.length > 0 && (
              <div ref={linksMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMoodOpen(false);
                    setLinksOpen((prev) => !prev);
                  }}
                  aria-expanded={linksOpen}
                  aria-haspopup="menu"
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-3 py-2 text-xs font-semibold transition-colors ${
                    linksOpen
                      ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                      : 'border-[#713D16] bg-[#F8EEDD] text-[#713D16] hover:bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#DCC3A3] dark:hover:bg-[#302019]'
                  }`}
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>작품 보러 가기</span>
                  {linksOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                  )}
                </button>

                {linksOpen && (
                  <>
                    <div
                      aria-hidden="true"
                      onClick={() => setLinksOpen(false)}
                      className="fixed inset-0 z-[75] bg-[#140B08]/55 md:hidden"
                    />
                    <div
                      role="menu"
                      aria-label="작품 보러 가기 외부 링크 목록"
                      className="fixed inset-x-3 bottom-3 z-[80] flex max-h-[60dvh] flex-col overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] text-[#302019] shadow-2xl md:absolute md:inset-x-auto md:right-0 md:bottom-full md:z-[70] md:mb-2 md:w-[220px] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]"
                    >
                      <div className="flex shrink-0 items-center justify-between border-b border-[#DCC3A3] bg-[#F3E6D0] px-3.5 py-2 md:hidden dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <span className="font-pixel text-xs font-bold text-[#713D16] dark:text-[#F5DFA4]">
                          작품 보러 가기
                        </span>
                        <button
                          type="button"
                          onClick={() => setLinksOpen(false)}
                          aria-label="링크 목록 닫기"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-xs border border-[#DCC3A3] text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#4A3226] dark:text-[#DCC3A3]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex-1 divide-y divide-dashed divide-[#DCC3A3] overflow-y-auto dark:divide-[#4A3226]">
                        {homeExternalLinks.map((link) => (
                          <a
                            key={link.id}
                            role="menuitem"
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setLinksOpen(false)}
                            className="flex min-h-[44px] items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold transition-colors hover:bg-[#EFE3CE] dark:hover:bg-[#302019]"
                          >
                            <span
                              className={`truncate ${
                                link.isPrimary
                                  ? 'font-pixel font-bold text-[#713D16] dark:text-[#F5DFA4]'
                                  : 'text-[#302019] dark:text-[#F8EEDD]'
                              }`}
                            >
                              {link.label}
                            </span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#713D16] dark:text-[#AC7D55]" />
                          </a>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
