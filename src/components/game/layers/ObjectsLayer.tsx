import React, {useEffect, useMemo, useState} from 'react';
import {resolveSeasonalPlantSlot} from '../../../data/assets';
import type {
  AssetSlot,
  CafeSpatialLayoutConfig,
  NavDirectoryItem,
  PageId,
  SeasonType,
  SiteBrandConfig,
  TimeOfDay,
} from '../../../types/cafe';
import {
  resolveFurnitureLayouts,
  resolveMenuZoneLayouts,
  resolveZoneLabelAlpha,
  resolveZoneLabelCoords,
} from '../../../utils/cafeLayout';
import {BrandLogoEmblem} from '../../common/BrandLogoEmblem';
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
  PixelStaffDoor,
  PixelSteamingCup,
  PixelTurntable,
} from '../../pixel/PixelSprites';
import type {MenuBoardTab} from '../CafeMenuBoardModal';

interface ObjectsLayerProps {
  scene: 'exterior' | 'interior';
  timeOfDay: TimeOfDay;
  season: SeasonType;
  brand: SiteBrandConfig;
  assets: Record<string, AssetSlot>;
  navMenuItems?: NavDirectoryItem[];
  spatialLayout?: CafeSpatialLayoutConfig;
  isRadioPlaying: boolean;
  animationsEnabled?: boolean;
  hideZones?: boolean;
  hideZoneLabels?: boolean;
  showLabelsOnMobile?: boolean;
  onEnterCafe: () => void;
  onOpenModal: (page: PageId, menuTab?: MenuBoardTab) => void;
  onHoverTip: (tip: string | null) => void;
}

const ALWAYS_VISIBLE_INTERIOR_LABELS = new Set<string>([
  'zone-menu',
  'zone-note',
  'zone-notice',
  'zone-about',
]);

/**
 * Layer 2: Furniture, Props & Interactive Objects Layer
 * - Respects Admin spatialLayout (empty café background mode, per-furniture position/scale/flip/layer/visibility).
 * - Respects Admin navMenuItems visibility & linked clickable hitbox zones.
 */
export const ObjectsLayer: React.FC<ObjectsLayerProps> = ({
  scene,
  timeOfDay,
  season,
  brand,
  assets,
  navMenuItems,
  spatialLayout,
  isRadioPlaying,
  animationsEnabled = true,
  hideZones = false,
  hideZoneLabels = false,
  showLabelsOnMobile = false,
  onEnterCafe,
  onOpenModal,
  onHoverTip,
}) => {
  const isEvening = timeOfDay === 'evening';
  const seasonalPlant = resolveSeasonalPlantSlot(assets, season);
  const [hoveredLabelId, setHoveredLabelId] = useState<string | null>(null);
  const [focusedZoneId, setFocusedZoneId] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    const sync = () => setIsTouchDevice(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  const {bgAlpha, borderAlpha} = useMemo(
    () => resolveZoneLabelAlpha(spatialLayout),
    [spatialLayout]
  );

  const getLabelSurfaceStyle = (
    zoneId: string,
    variant: 'primary' | 'secondary'
  ): React.CSSProperties => {
    const isHovered = hoveredLabelId === zoneId || focusedZoneId === zoneId;
    if (isHovered) {
      return {
        backgroundColor: 'rgba(113, 61, 22, 0.95)',
        borderColor: variant === 'primary' ? 'rgba(212, 170, 86, 1)' : 'rgba(245, 223, 164, 1)',
      };
    }
    const bgRgb = variant === 'primary' ? '36, 22, 15' : '43, 27, 20';
    const borderRgb = variant === 'primary' ? '212, 170, 86' : '172, 125, 85';
    return {
      backgroundColor: `rgba(${bgRgb}, ${bgAlpha})`,
      borderColor: `rgba(${borderRgb}, ${borderAlpha})`,
    };
  };

  const getLabelSurfaceClasses = (zoneId: string): string => {
    const isHovered = hoveredLabelId === zoneId || focusedZoneId === zoneId;
    const parts: string[] = [];
    if (isHovered || bgAlpha > 0.02 || borderAlpha > 0.02) {
      parts.push('shadow-md');
    }
    if (!isHovered && bgAlpha > 0.02) {
      parts.push('backdrop-blur-[2px]');
    }
    if (!isHovered && bgAlpha < 0.35) {
      parts.push('drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]');
    }
    return parts.join(' ');
  };

  const visiblePageIds = useMemo(() => {
    if (!navMenuItems || navMenuItems.length === 0) return null;
    const set = new Set<PageId>();
    navMenuItems.forEach((item) => {
      if (item.visible !== false) set.add(item.id);
    });
    return set;
  }, [navMenuItems]);

  const isNavVisible = (navId: PageId): boolean => !visiblePageIds || visiblePageIds.has(navId);

  const zoneIconById = useMemo<Record<string, React.ReactNode>>(
    () => ({
      'zone-roasting': <PixelCoffeeBeans src={assets.objRoaster?.src} className="h-4 w-4" />,
      'zone-seasonal': <PixelDessertCase src={assets.objDessertCase?.src} className="h-4 w-4" />,
      'zone-signature': (
        <PixelCoffeeMachine src={assets.objCoffeeMachine?.src} className="h-4 w-4" />
      ),
      'zone-receipt': <PixelReceiptIcon src={assets.objReceiptPos?.src} className="h-4 w-4" />,
      'zone-menu': <PixelMenuBoard src={assets.objMenuBoard?.src} className="h-4 w-4" />,
      'zone-about': (
        <PixelOpenSign
          src={assets.objSignboard?.src}
          isOpen={brand.isOpen}
          className="h-4 w-4"
        />
      ),
      'zone-note': <PixelSteamingCup src={assets.objCoffeeSteam?.src} className="h-4 w-4" />,
      'zone-radio': (
        <PixelTurntable
          src={assets.objTurntable?.src}
          isPlaying={isRadioPlaying}
          className="h-4 w-4"
        />
      ),
      'zone-notice': <PixelNoticeBoard src={assets.objNoticeBoard?.src} className="h-4 w-4" />,
      'zone-scrapbook': <PixelScrapbook src={assets.objScrapbook?.src} className="h-4 w-4" />,
      'zone-letter': <PixelLetterBox src={assets.objLetterBox?.src} className="h-4 w-4" />,
      'zone-staff': <PixelStaffDoor src={assets.objStaffDoor?.src} className="h-4 w-4" />,
    }),
    [assets, brand.isOpen, isRadioPlaying]
  );

  const resolvedExteriorZones = useMemo(
    () => resolveMenuZoneLayouts('exterior', spatialLayout),
    [spatialLayout]
  );

  const resolvedFurniture = useMemo(
    () => resolveFurnitureLayouts(spatialLayout),
    [spatialLayout]
  );

  const resolvedInteriorZones = useMemo(() => {
    return resolveMenuZoneLayouts('interior', spatialLayout).filter((zone) => {
      if (zone.isVisible === false) return false;
      if (zone.id === 'zone-menu') return isNavVisible('menu');
      if (zone.id === 'zone-signature') return isNavVisible('signature');
      if (zone.id === 'zone-seasonal') return isNavVisible('seasonal');
      return isNavVisible(zone.targetPage);
    });
  }, [spatialLayout, visiblePageIds]);

  if (scene === 'exterior') {
    const extDoorZone = resolvedExteriorZones.find((z) => z.id === 'zone-ext-door');
    const extMenuZone = resolvedExteriorZones.find((z) => z.id === 'zone-ext-menu');
    const showExtMenu =
      Boolean(extMenuZone && extMenuZone.isVisible !== false) &&
      (isNavVisible('menu') || isNavVisible('signature') || isNavVisible('seasonal'));

    return (
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {/* Top Green Arch Crest: Original Jerry Mouse Emblem Logo */}
        <div
          style={{left: '46.2%', top: '7.5%', width: '7.6%'}}
          className="pointer-events-none absolute aspect-square rounded-full border border-[#D4AA56]/75 bg-[#4B230A] shadow-md"
        >
          <img
            src={assets.brandLogo?.src}
            alt="UNMIND COFFEE 공식 로고"
            draggable={false}
            referrerPolicy="no-referrer"
            className="h-full w-full rounded-full object-cover"
          />
        </div>

        {/* Right Bracket Hanging Signboard: Gentle sway + crisp emblem & OPEN status */}
        <div
          style={{left: '91.4%', top: '35.2%', width: '7.4%', height: '12%'}}
          className={`${animationsEnabled ? 'animate-sign-sway ' : ''}pointer-events-none absolute flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xs px-0.5`}
        >
          <BrandLogoEmblem
            src={assets.brandLogo?.src}
            sizeClass="h-4 w-4 sm:h-5 sm:w-5 md:h-6 md:w-6 shrink-0 border-[#D4AA56]"
          />
          <span className="max-w-full truncate font-pixel text-[7px] font-bold leading-none tracking-wider text-[#F5DFA4] sm:text-[8px] md:text-[9px]">
            {brand.isOpen ? 'OPEN' : 'CLOSE'}
          </span>
        </div>

        {/* Animated Coffee Steam above Sidewalk Chalkboard Menu Cup */}
        {animationsEnabled && showExtMenu && extMenuZone && (
          <div
            aria-hidden="true"
            style={{
              left: `${extMenuZone.leftPct + extMenuZone.widthPct * 0.45}%`,
              top: `${extMenuZone.topPct + extMenuZone.heightPct * 0.2}%`,
            }}
            className="pointer-events-none absolute flex gap-1"
          >
            <span className="animate-steam-1 block h-2 w-0.5 rounded-none bg-[#FFF8EB]/85" />
            <span className="animate-steam-2 block h-2.5 w-0.5 rounded-none bg-[#FFF8EB]/75" />
            <span className="animate-steam-1 block h-1.5 w-0.5 rounded-none bg-[#FFF8EB]/70" />
          </div>
        )}

        {/* Clickable Double Entrance Doors */}
        {!hideZones && extDoorZone && extDoorZone.isVisible !== false && (() => {
          const labelPos = resolveZoneLabelCoords(extDoorZone);
          return (
            <>
              <button
                type="button"
                onClick={onEnterCafe}
                onMouseEnter={() =>
                  onHoverTip(`어서 오세요! 출입문을 클릭해 ${brand.brandName} 안으로 입장하세요.`)
                }
                onMouseLeave={() => onHoverTip(null)}
                style={{
                  left: `${extDoorZone.leftPct}%`,
                  top: `${extDoorZone.topPct}%`,
                  width: `${extDoorZone.widthPct}%`,
                  height: `${extDoorZone.heightPct}%`,
                }}
                className="pointer-events-auto group absolute rounded-xs border-2 border-transparent transition-all duration-150 hover:border-[#F5DFA4] hover:bg-[#FFF3CC]/12 focus-visible:border-[#F5DFA4] focus-visible:outline-none"
                aria-label="출입문을 클릭하여 카페 내부로 입장하기"
              />
              {!hideZoneLabels && extDoorZone.showLabel !== false && (
                <button
                  type="button"
                  onClick={onEnterCafe}
                  onMouseEnter={() => {
                    setHoveredLabelId(extDoorZone.id);
                    onHoverTip(`어서 오세요! 출입문을 클릭해 ${brand.brandName} 안으로 입장하세요.`);
                  }}
                  onMouseLeave={() => {
                    setHoveredLabelId((prev) => (prev === extDoorZone.id ? null : prev));
                    onHoverTip(null);
                  }}
                  onFocus={() => setHoveredLabelId(extDoorZone.id)}
                  onBlur={() => setHoveredLabelId((prev) => (prev === extDoorZone.id ? null : prev))}
                  style={{
                    left: `${labelPos.xPct}%`,
                    top: `${labelPos.yPct}%`,
                    transform: labelPos.transform,
                    zIndex: 111,
                    ...getLabelSurfaceStyle(extDoorZone.id, 'primary'),
                  }}
                  className={`pointer-events-auto absolute w-max whitespace-nowrap rounded-xs border-2 px-3 py-1 font-pixel text-[11px] font-bold tracking-wider text-[#F8EEDD] transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-none sm:px-3.5 sm:text-xs ${getLabelSurfaceClasses(extDoorZone.id)}`}
                  aria-label="출입문을 클릭하여 카페 내부로 입장하기"
                >
                  {extDoorZone.label}
                </button>
              )}
            </>
          );
        })()}

        {/* Clickable Sidewalk A-Frame MENU Chalkboard */}
        {!hideZones && showExtMenu && extMenuZone && (() => {
          const labelPos = resolveZoneLabelCoords(extMenuZone);
          return (
            <>
              <button
                type="button"
                onClick={() => onOpenModal('menu')}
                onMouseEnter={() => onHoverTip(extMenuZone.baristaLine)}
                onMouseLeave={() => onHoverTip(null)}
                style={{
                  left: `${extMenuZone.leftPct}%`,
                  top: `${extMenuZone.topPct}%`,
                  width: `${extMenuZone.widthPct}%`,
                  height: `${extMenuZone.heightPct}%`,
                }}
                className="pointer-events-auto group absolute rounded-xs border-2 border-transparent transition-all duration-150 hover:border-[#F5DFA4] hover:bg-[#FFF3CC]/12 focus-visible:border-[#F5DFA4] focus-visible:outline-none"
                aria-label="메뉴 입간판을 클릭하여 작품 목록 보기"
              />
              {!hideZoneLabels && extMenuZone.showLabel !== false && (
                <button
                  type="button"
                  onClick={() => onOpenModal('menu')}
                  onMouseEnter={() => {
                    setHoveredLabelId(extMenuZone.id);
                    onHoverTip(extMenuZone.baristaLine);
                  }}
                  onMouseLeave={() => {
                    setHoveredLabelId((prev) => (prev === extMenuZone.id ? null : prev));
                    onHoverTip(null);
                  }}
                  onFocus={() => setHoveredLabelId(extMenuZone.id)}
                  onBlur={() => setHoveredLabelId((prev) => (prev === extMenuZone.id ? null : prev))}
                  style={{
                    left: `${labelPos.xPct}%`,
                    top: `${labelPos.yPct}%`,
                    transform: labelPos.transform,
                    zIndex: 112,
                    ...getLabelSurfaceStyle(extMenuZone.id, 'primary'),
                  }}
                  className={`pointer-events-auto absolute w-max whitespace-nowrap rounded-xs border-2 px-3.5 py-1 font-pixel text-xs font-bold tracking-wider text-[#F5DFA4] transition-all duration-150 hover:-translate-y-0.5 hover:text-[#F8EEDD] focus-visible:outline-none sm:px-4 sm:py-1.5 sm:text-sm ${getLabelSurfaceClasses(extMenuZone.id)}`}
                  aria-label="메뉴 입간판을 클릭하여 작품 목록 보기"
                >
                  {extMenuZone.label}
                </button>
              )}
            </>
          );
        })()}
      </div>
    );
  }

  const counterFurn = resolvedFurniture.find((f) => f.id === 'furn_counter_full' && f.isVisible);
  const latteFurn = resolvedFurniture.find((f) => f.id === 'furn_table_latte' && f.isVisible);

  // INTERIOR LAYERED FURNITURE & PROPS (Dynamic coordinates & empty café mode aware)
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {resolvedFurniture.map((furn) => {
        if (!furn.isVisible) return null;
        if (furn.id === 'furn_scrapbook_board' && !isNavVisible('scrapbook')) return null;
        const slot = furn.isSeasonalPlant ? seasonalPlant : assets[furn.assetKey];
        const src = slot?.src;
        if (!src) return null;

        const baseStyle: React.CSSProperties = {
          left: `${furn.x}%`,
          top: `${furn.y}%`,
          width: `${furn.widthPct}%`,
          zIndex: furn.layerOrder,
        };

        if (furn.id === 'furn_small_lamp') {
          return (
            <div key={furn.id} style={baseStyle} className="pointer-events-none absolute">
              {isEvening && (
                <div
                  aria-hidden="true"
                  className="animate-window-glow absolute -inset-3 rounded-full bg-[#FFE082]/48 blur-md"
                />
              )}
              <img
                src={src}
                alt={furn.label}
                draggable={false}
                referrerPolicy="no-referrer"
                style={{transform: furn.flipX ? 'scaleX(-1)' : undefined}}
                className="pixel-art relative h-auto w-full object-contain"
              />
            </div>
          );
        }

        if (furn.id === 'furn_candle_stand') {
          return (
            <div key={furn.id} style={baseStyle} className="pointer-events-none absolute">
              {isEvening && (
                <div
                  aria-hidden="true"
                  className="animate-window-glow absolute -inset-3 rounded-full bg-[#FFCF6B]/55 blur-md"
                />
              )}
              <img
                src={src}
                alt={furn.label}
                draggable={false}
                referrerPolicy="no-referrer"
                style={{transform: furn.flipX ? 'scaleX(-1)' : undefined}}
                className="pixel-art relative h-auto w-full object-contain"
              />
            </div>
          );
        }

        if (furn.id === 'furn_gramophone') {
          return (
            <div key={furn.id} style={baseStyle} className="pointer-events-none absolute">
              <img
                src={src}
                alt={furn.label}
                draggable={false}
                referrerPolicy="no-referrer"
                style={{transform: furn.flipX ? 'scaleX(-1)' : undefined}}
                className={`pixel-art h-auto w-full object-contain ${furn.dropShadowClass ?? ''}`}
              />
              {isRadioPlaying && (
                <span className="animate-steam-1 absolute -top-2 right-0 font-pixel text-xs font-bold text-[#F5DFA4]">
                  ♪
                </span>
              )}
            </div>
          );
        }

        return (
          <img
            key={furn.id}
            src={src}
            alt={furn.isSeasonalPlant ? (slot?.label ?? furn.label) : furn.label}
            draggable={false}
            referrerPolicy="no-referrer"
            style={{
              ...baseStyle,
              transform: furn.flipX ? 'scaleX(-1)' : undefined,
            }}
            className={`pixel-art pointer-events-none absolute h-auto object-contain ${
              furn.id === 'furn_green_rug' || furn.id === 'furn_red_rug' ? 'opacity-95 ' : ''
            }${furn.dropShadowClass ?? ''}`}
          />
        );
      })}

      {/* Espresso Machine Steam Animation (follows Counter placement) */}
      {animationsEnabled && counterFurn && (
        <div
          aria-hidden="true"
          style={{
            left: `${counterFurn.x + counterFurn.widthPct * 0.448}%`,
            top: `${counterFurn.y + 0.2}%`,
            zIndex: counterFurn.layerOrder + 1,
          }}
          className="pointer-events-none absolute flex gap-1"
        >
          <span className="animate-steam-1 block h-2.5 w-0.5 bg-[#FFF8EB]/85" />
          <span className="animate-steam-2 block h-2 w-0.5 bg-[#FFF8EB]/70" />
        </div>
      )}

      {/* Foreground Table Steam (follows Latte placement) */}
      {animationsEnabled && latteFurn && (
        <div
          aria-hidden="true"
          style={{
            left: `${latteFurn.x + 1.1}%`,
            top: `${Math.max(0, latteFurn.y - 2.7)}%`,
            zIndex: latteFurn.layerOrder + 1,
          }}
          className="pointer-events-none absolute flex gap-1"
        >
          <span className="animate-steam-1 block h-2 w-0.5 bg-[#FFF8EB]/85" />
          <span className="animate-steam-2 block h-2 w-0.5 bg-[#FFF8EB]/70" />
        </div>
      )}

      {/* Interactive Hitboxes & Hover Tags */}
      {!hideZones &&
        resolvedInteriorZones.map((zone) => {
          const isMenuBoard = zone.id === 'zone-menu';
          const isPrimaryLabel = ALWAYS_VISIBLE_INTERIOR_LABELS.has(zone.id);
          const isActive = hoveredLabelId === zone.id || focusedZoneId === zone.id;
          const labelAllowed = !hideZoneLabels && zone.showLabel !== false;
          const shouldRenderLabel = labelAllowed && (isPrimaryLabel || isActive);
          const showDotOnAllMobile = !showLabelsOnMobile && labelAllowed;
          const showTouchSecondaryDot = isTouchDevice && !isPrimaryLabel && labelAllowed;
          const labelPos = resolveZoneLabelCoords(zone);
          return (
            <React.Fragment key={zone.id}>
              <button
                type="button"
                onClick={() => onOpenModal(zone.targetPage, zone.menuTab)}
                onMouseEnter={() => {
                  setHoveredLabelId(zone.id);
                  onHoverTip(zone.baristaLine);
                }}
                onMouseLeave={() => {
                  setHoveredLabelId((prev) => (prev === zone.id ? null : prev));
                  onHoverTip(null);
                }}
                onFocus={() => {
                  setFocusedZoneId(zone.id);
                  onHoverTip(zone.baristaLine);
                }}
                onBlur={() => {
                  setFocusedZoneId((prev) => (prev === zone.id ? null : prev));
                  onHoverTip(null);
                }}
                style={{
                  left: `${zone.leftPct}%`,
                  top: `${zone.topPct}%`,
                  width: `${zone.widthPct}%`,
                  height: `${zone.heightPct}%`,
                  zIndex: isMenuBoard ? 112 : isActive ? 114 : 110,
                }}
                className="pointer-events-auto group absolute flex items-center justify-center rounded-xs border-2 border-transparent transition-colors duration-150 hover:border-[#F5DFA4]/85 hover:bg-[#FFF5D6]/10 focus-visible:border-[#F5DFA4] focus-visible:outline-none"
                aria-label={`${zone.label} (${zone.subLabel}) 열기`}
              >
                {(showDotOnAllMobile || showTouchSecondaryDot) && (
                  <span
                    aria-hidden="true"
                    style={{
                      backgroundColor: isPrimaryLabel
                        ? `rgba(113, 61, 22, ${Math.max(0.75, bgAlpha)})`
                        : 'rgba(113, 61, 22, 0.85)',
                      borderColor: isPrimaryLabel
                        ? `rgba(248, 238, 221, ${Math.max(0.85, borderAlpha)})`
                        : 'rgba(245, 223, 164, 0.9)',
                    }}
                    className={`items-center justify-center rounded-full border shadow-sm drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${
                      showTouchSecondaryDot
                        ? 'flex h-3 w-3 sm:h-3.5 sm:w-3.5'
                        : 'flex h-3 w-3 md:hidden'
                    }`}
                  />
                )}
              </button>

              {shouldRenderLabel && (
                isPrimaryLabel ? (
                  <button
                    type="button"
                    onClick={() => onOpenModal(zone.targetPage, zone.menuTab)}
                    onMouseEnter={() => {
                      setHoveredLabelId(zone.id);
                      onHoverTip(zone.baristaLine);
                    }}
                    onMouseLeave={() => {
                      setHoveredLabelId((prev) => (prev === zone.id ? null : prev));
                      onHoverTip(null);
                    }}
                    onFocus={() => {
                      setFocusedZoneId(zone.id);
                      onHoverTip(zone.baristaLine);
                    }}
                    onBlur={() => {
                      setFocusedZoneId((prev) => (prev === zone.id ? null : prev));
                      onHoverTip(null);
                    }}
                    style={{
                      left: `${labelPos.xPct}%`,
                      top: `${labelPos.yPct}%`,
                      transform: labelPos.transform,
                      zIndex: isMenuBoard ? 113 : 111,
                      ...getLabelSurfaceStyle(zone.id, isMenuBoard ? 'primary' : 'secondary'),
                    }}
                    className={`pointer-events-auto absolute w-max max-w-none shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xs transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-none ${
                      showLabelsOnMobile ? 'inline-flex' : 'hidden md:inline-flex'
                    } ${
                      isMenuBoard
                        ? 'border-2 px-3.5 py-1.5 text-[#F5DFA4] hover:text-[#F8EEDD]'
                        : 'border px-2.5 py-1 text-[#F8EEDD]'
                    } ${getLabelSurfaceClasses(zone.id)}`}
                    aria-label={`${zone.label} (${zone.subLabel}) 열기`}
                  >
                    <span className="shrink-0">{zoneIconById[zone.id]}</span>
                    <span
                      className={`font-pixel leading-none tracking-wide whitespace-nowrap ${
                        isMenuBoard
                          ? 'text-xs font-bold sm:text-[13px]'
                          : 'text-[10px] font-semibold sm:text-[11px]'
                      }`}
                    >
                      {zone.label}
                    </span>
                  </button>
                ) : (
                  <div
                    aria-hidden="true"
                    style={{
                      left: `${labelPos.xPct}%`,
                      top: `${labelPos.yPct}%`,
                      transform: labelPos.transform,
                      zIndex: 115,
                      ...getLabelSurfaceStyle(zone.id, 'secondary'),
                    }}
                    className={`pointer-events-none absolute inline-flex w-max max-w-none shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xs border px-2.5 py-1 text-[#F8EEDD] transition-opacity duration-150 ${getLabelSurfaceClasses(zone.id)}`}
                  >
                    <span className="shrink-0">{zoneIconById[zone.id]}</span>
                    <span className="font-pixel text-[10px] font-semibold leading-none tracking-wide whitespace-nowrap sm:text-[11px]">
                      {zone.label}
                    </span>
                  </div>
                )
              )}
            </React.Fragment>
          );
        })}
    </div>
  );
};
