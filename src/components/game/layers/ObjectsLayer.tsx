import React from 'react';
import {resolveSeasonalPlantSlot} from '../../../data/assets';
import type {AssetSlot, PageId, SeasonType, SiteBrandConfig, TimeOfDay} from '../../../types/cafe';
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
  isRadioPlaying: boolean;
  animationsEnabled?: boolean;
  onEnterCafe: () => void;
  onOpenModal: (page: PageId, menuTab?: MenuBoardTab) => void;
  onHoverTip: (tip: string | null) => void;
}

interface InteriorHitZone {
  id: string;
  targetPage: PageId;
  menuTab?: MenuBoardTab;
  label: string;
  subLabel: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  labelLeftPct: number;
  labelTopPct: number;
  baristaLine: string;
  icon: React.ReactNode;
}

/**
 * Layer 2: Furniture, Props & Interactive Objects Layer
 * - All furniture, props, doors, and hitboxes stay at FIXED coordinates across seasons/day-night.
 * - Uses verified individual transparent PNG assets with `pixel-art` crisp rendering.
 * - Includes smooth steam rising, gentle hanging sign sway, candle/lamp glow, and turntable spin cues.
 */
export const ObjectsLayer: React.FC<ObjectsLayerProps> = ({
  scene,
  timeOfDay,
  season,
  brand,
  assets,
  isRadioPlaying,
  animationsEnabled = true,
  onEnterCafe,
  onOpenModal,
  onHoverTip,
}) => {
  const isEvening = timeOfDay === 'evening';
  const seasonalPlant = resolveSeasonalPlantSlot(assets, season);

  const interiorZones: InteriorHitZone[] = [
    {
      id: 'zone-roasting',
      targetPage: 'roasting',
      label: 'ROASTING',
      subLabel: '예정작 · 제작 중',
      leftPct: 10.8,
      topPct: 54.5,
      widthPct: 6.5,
      heightPct: 16,
      labelLeftPct: 14,
      labelTopPct: 51,
      baristaLine: '창가 로스팅 코너에서 차기 예정작 원두가 볶아지고 있어요!',
      icon: <PixelCoffeeBeans src={assets.objRoaster?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-seasonal',
      targetPage: 'menu',
      menuTab: 'seasonal',
      label: 'SEASONAL',
      subLabel: '신작 · 시즌 디저트',
      leftPct: 23.2,
      topPct: 56,
      widthPct: 11.2,
      heightPct: 21,
      labelLeftPct: 28.8,
      labelTopPct: 52.5,
      baristaLine: '유리 디저트 쇼케이스 안의 시즌 신작 블렌드를 주문해 보세요!',
      icon: <PixelDessertCase src={assets.objDessertCase?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-signature',
      targetPage: 'menu',
      menuTab: 'signature',
      label: 'SIGNATURE',
      subLabel: '대표 시리즈 에스프레소',
      leftPct: 35,
      topPct: 55.5,
      widthPct: 11.5,
      heightPct: 21,
      labelLeftPct: 40.5,
      labelTopPct: 52,
      baristaLine: 'LA TRINITÀ, 밀회, CHAPTER 40 — 우리 카페의 시그니처 대표작이에요.',
      icon: <PixelCoffeeMachine src={assets.objCoffeeMachine?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-receipt',
      targetPage: 'receipt',
      label: 'RECEIPT',
      subLabel: '업데이트 영수증',
      leftPct: 46.8,
      topPct: 63.5,
      widthPct: 5,
      heightPct: 14,
      labelLeftPct: 48.5,
      labelTopPct: 76.5,
      baristaLine: '카운터 영수증 보관함에서 작품별 업데이트 영수증을 확인해 보세요.',
      icon: <PixelReceiptIcon src={assets.objReceiptPos?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-menu',
      targetPage: 'menu',
      menuTab: 'all',
      label: 'MENU BOARD',
      subLabel: '전체·신작·예정작',
      leftPct: 51.8,
      topPct: 53.5,
      widthPct: 11.2,
      heightPct: 22,
      labelLeftPct: 57,
      labelTopPct: 50,
      baristaLine: '카운터 칠판 메뉴판을 누르면 전체 작품 목록을 한눈에 살펴볼 수 있어요!',
      icon: <PixelMenuBoard src={assets.objMenuBoard?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-about',
      targetPage: 'about',
      label: 'ABOUT US',
      subLabel: '스튜디오 · FAQ',
      leftPct: 7.5,
      topPct: 72.5,
      widthPct: 11.5,
      heightPct: 18.5,
      labelLeftPct: 13.2,
      labelTopPct: 69.5,
      baristaLine: '햇살 드는 창가 테이블에서 UNMIND COFFEE 소개와 FAQ를 읽어보세요.',
      icon: <PixelOpenSign src={assets.objSignboard?.src} isOpen={brand.isOpen} className="h-4 w-4" />,
    },
    {
      id: 'zone-note',
      targetPage: 'note',
      label: "BARISTA'S NOTE",
      subLabel: '제작 일지 · 서재',
      leftPct: 57.5,
      topPct: 71.5,
      widthPct: 17.5,
      heightPct: 19,
      labelLeftPct: 66.2,
      labelTopPct: 68.5,
      baristaLine: '아늑한 벨벳 소파에 앉아 오너 바리스타의 제작 일지를 읽어보실래요?',
      icon: <PixelSteamingCup src={assets.objCoffeeSteam?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-radio',
      targetPage: 'radio',
      label: 'CAFÉ RADIO',
      subLabel: '작품 OST 축음기',
      leftPct: 78.2,
      topPct: 56.5,
      widthPct: 6.2,
      heightPct: 19.5,
      labelLeftPct: 75.5,
      labelTopPct: 60.5,
      baristaLine: '금빛 축음기를 클릭해 카페 배경 음악(OST)을 재생해 보세요!',
      icon: (
        <PixelTurntable
          src={assets.objTurntable?.src}
          isPlaying={isRadioPlaying}
          className="h-4 w-4"
        />
      ),
    },
    {
      id: 'zone-notice',
      targetPage: 'notice',
      label: 'NOTICE',
      subLabel: '공지 게시판',
      leftPct: 78.2,
      topPct: 45.8,
      widthPct: 7.8,
      heightPct: 10.2,
      labelLeftPct: 81.8,
      labelTopPct: 43,
      baristaLine: '벽면 공지 게시판에서 최신 카페 안내와 출시 소식을 확인할 수 있어요.',
      icon: <PixelNoticeBoard src={assets.objNoticeBoard?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-letter',
      targetPage: 'letter',
      label: 'LETTER BOX',
      subLabel: 'Dear, Barista',
      leftPct: 84.5,
      topPct: 61,
      widthPct: 6.5,
      heightPct: 17,
      labelLeftPct: 88,
      labelTopPct: 81.5,
      baristaLine: '협탁 위 편지를 클릭해 바리스타에게 익명 응원을 남겨주세요!',
      icon: <PixelLetterBox src={assets.objLetterBox?.src} className="h-4 w-4" />,
    },
    {
      id: 'zone-staff',
      targetPage: 'staff',
      label: 'STAFF ONLY',
      subLabel: '백오피스 관리실',
      leftPct: 86.2,
      topPct: 32.5,
      widthPct: 11.4,
      heightPct: 38,
      labelLeftPct: 91.5,
      labelTopPct: 30,
      baristaLine: '오크 원목 문 너머는 오너 바리스타 전용 백오피스 공간이에요.',
      icon: <PixelStaffDoor src={assets.objStaffDoor?.src} className="h-4 w-4" />,
    },
  ];

  if (scene === 'exterior') {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {/* Top Green Arch Crest: Original Jerry Mouse Emblem Logo (unmodified) */}
        <div
          style={{left: '46.2%', top: '7.5%', width: '7.6%'}}
          className="pointer-events-none absolute aspect-square rounded-full border border-[#D4AA56]/75 bg-[#4B230A] shadow-md"
        >
          <img
            src={assets.brandLogo?.src}
            alt="UNMIND COFFEE 공식 로고"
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
        {animationsEnabled && (
          <div
            aria-hidden="true"
            style={{left: '69.3%', top: '72.6%'}}
            className="pointer-events-none absolute flex gap-1"
          >
            <span className="animate-steam-1 block h-2 w-0.5 rounded-none bg-[#FFF8EB]/85" />
            <span className="animate-steam-2 block h-2.5 w-0.5 rounded-none bg-[#FFF8EB]/75" />
            <span className="animate-steam-1 block h-1.5 w-0.5 rounded-none bg-[#FFF8EB]/70" />
          </div>
        )}

        {/* Fixed Clickable Double Entrance Doors */}
        <button
          type="button"
          onClick={onEnterCafe}
          onMouseEnter={() =>
            onHoverTip(`어서 오세요! 출입문을 클릭해 ${brand.brandName} 안으로 입장하세요.`)
          }
          onMouseLeave={() => onHoverTip(null)}
          style={{left: '42.8%', top: '41%', width: '14.4%', height: '47%'}}
          className="pointer-events-auto group absolute flex flex-col items-center justify-center rounded-xs border-2 border-transparent transition-all duration-150 hover:border-[#F5DFA4] hover:bg-[#FFF3CC]/12 focus-visible:border-[#F5DFA4] focus-visible:outline-none"
          aria-label="출입문을 클릭하여 카페 내부로 입장하기"
        >
          <span className="w-max whitespace-nowrap rounded-xs border-2 border-[#D4AA56] bg-[#24160F]/95 px-3 py-1 font-pixel text-[11px] font-bold tracking-wider text-[#F8EEDD] shadow-lg transition-transform duration-150 group-hover:-translate-y-1 sm:px-3.5 sm:text-xs">
            ENTER · 입장
          </span>
        </button>

        {/* Fixed Clickable Sidewalk A-Frame MENU Chalkboard */}
        <button
          type="button"
          onClick={() => onOpenModal('menu', 'all')}
          onMouseEnter={() => onHoverTip('입구 메뉴 입간판을 클릭해 전체 작품 목록을 확인해 보세요!')}
          onMouseLeave={() => onHoverTip(null)}
          style={{left: '63.6%', top: '67.5%', width: '12.6%', height: '26%'}}
          className="pointer-events-auto group absolute flex items-end justify-center rounded-xs border-2 border-transparent pb-1.5 transition-all duration-150 hover:border-[#F5DFA4] hover:bg-[#FFF3CC]/12 focus-visible:border-[#F5DFA4] focus-visible:outline-none"
          aria-label="메뉴 입간판을 클릭하여 작품 목록 보기"
        >
          <span className="w-max whitespace-nowrap rounded-xs border-2 border-[#D4AA56] bg-[#24160F]/96 px-3.5 py-1 font-pixel text-xs font-bold tracking-wider text-[#F5DFA4] shadow-lg transition-transform duration-150 group-hover:-translate-y-0.5 sm:px-4 sm:py-1.5 sm:text-sm">
            MENU BOARD
          </span>
        </button>
      </div>
    );
  }

  // INTERIOR LAYERED FURNITURE & PROPS (Fixed coordinates, crisp pixel-art)
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* --- A. Upper Hanging Plant & Right Wall Notice Sign --- */}
      {assets.objHangingPlant?.src && (
        <img
          src={assets.objHangingPlant.src}
          alt="행잉 플랜트"
          referrerPolicy="no-referrer"
          style={{left: '16.5%', top: '5%', width: '5.5%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}

      {assets.objNoticeBoard?.src && (
        <img
          src={assets.objNoticeBoard.src}
          alt="공지 게시판 벽걸이 액자"
          referrerPolicy="no-referrer"
          style={{left: '78.6%', top: '46.2%', width: '7.1%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}

      {/* --- B. Mid-ground Furniture Row (Fixed Anchors) --- */}
      {/* Left Roasting Corner: Side Table + Coffee Bag + Jar + Seasonal Planter */}
      {assets.furnSideTable?.src && (
        <img
          src={assets.furnSideTable.src}
          alt="로스팅 협탁"
          referrerPolicy="no-referrer"
          style={{left: '11.2%', top: '61.2%', width: '4.4%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.objRoaster?.src && (
        <img
          src={assets.objRoaster.src}
          alt="로스팅 원두 패키지"
          referrerPolicy="no-referrer"
          style={{left: '11.4%', top: '56.8%', width: '2.9%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.objCoffeeJar?.src && (
        <img
          src={assets.objCoffeeJar.src}
          alt="원두 유리병"
          referrerPolicy="no-referrer"
          style={{left: '13.9%', top: '58.4%', width: '1.8%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}

      {/* Seasonal Planter (swaps species cleanly at exact fixed floor coordinate) */}
      {seasonalPlant?.src && (
        <img
          src={seasonalPlant.src}
          alt={seasonalPlant.label}
          referrerPolicy="no-referrer"
          style={{left: '16.4%', top: '53.5%', width: '4.6%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}

      {/* Main Barista Counter (`counter_full.png` with Pastry Showcase, Espresso Machine & Menu Board) */}
      {assets.furnCounterFull?.src && (
        <img
          src={assets.furnCounterFull.src}
          alt="UNMIND COFFEE 메인 바리스타 카운터"
          referrerPolicy="no-referrer"
          style={{left: '22%', top: '53.8%', width: '41%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)]"
        />
      )}

      {/* Counter-top Receipt Drawer Box */}
      {assets.objReceiptPos?.src && (
        <img
          src={assets.objReceiptPos.src}
          alt="영수증 보관 서랍"
          referrerPolicy="no-referrer"
          style={{left: '47.5%', top: '63.6%', width: '3.6%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}

      {/* Espresso Machine Steam Animation */}
      {animationsEnabled && (
        <div
          aria-hidden="true"
          style={{left: '40.4%', top: '54%'}}
          className="pointer-events-none absolute flex gap-1"
        >
          <span className="animate-steam-1 block h-2.5 w-0.5 bg-[#FFF8EB]/85" />
          <span className="animate-steam-2 block h-2 w-0.5 bg-[#FFF8EB]/70" />
        </div>
      )}

      {/* Right Pillar Bookcase */}
      {assets.furnBookcase?.src && (
        <img
          src={assets.furnBookcase.src}
          alt="서재 책장"
          referrerPolicy="no-referrer"
          style={{left: '65.4%', top: '48.6%', width: '11.3%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.28)]"
        />
      )}

      {/* Gramophone Radio Table */}
      {assets.furnGramophoneTable?.src && (
        <div
          style={{left: '79%', top: '56.5%', width: '4.4%'}}
          className="pointer-events-none absolute"
        >
          <img
            src={assets.furnGramophoneTable.src}
            alt="CAFÉ RADIO 빈티지 축음기"
            referrerPolicy="no-referrer"
            className="pixel-art h-auto w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.32)]"
          />
          {isRadioPlaying && (
            <span className="animate-steam-1 absolute -top-2 right-0 font-pixel text-xs font-bold text-[#F5DFA4]">
              ♪
            </span>
          )}
        </div>
      )}

      {/* Right Side Table + Letter + Small Glowing Lamp */}
      {assets.furnSideTable?.src && (
        <img
          src={assets.furnSideTable.src}
          alt="우편함 협탁"
          referrerPolicy="no-referrer"
          style={{left: '85.2%', top: '65.2%', width: '5%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.28)]"
        />
      )}
      {assets.objLetterBox?.src && (
        <img
          src={assets.objLetterBox.src}
          alt="익명 우편물"
          referrerPolicy="no-referrer"
          style={{left: '85.5%', top: '63.6%', width: '3.1%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.objSmallLamp?.src && (
        <div
          style={{left: '88.3%', top: '60%', width: '2.2%'}}
          className="pointer-events-none absolute"
        >
          {isEvening && (
            <div
              aria-hidden="true"
              className="animate-window-glow absolute -inset-3 rounded-full bg-[#FFE082]/48 blur-md"
            />
          )}
          <img
            src={assets.objSmallLamp.src}
            alt="탁상 스탠드 램프"
            referrerPolicy="no-referrer"
            className="pixel-art relative h-auto w-full object-contain"
          />
        </div>
      )}

      {/* --- C. Foreground Floor Rugs, Seating & Café Table Props --- */}
      {/* Left Sunlit Window Table Group (ABOUT US) */}
      {assets.objGreenRug?.src && (
        <img
          src={assets.objGreenRug.src}
          alt=""
          referrerPolicy="no-referrer"
          style={{left: '3.8%', top: '81.5%', width: '16%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain opacity-95"
        />
      )}
      {assets.furnIvoryChair?.src && (
        <img
          src={assets.furnIvoryChair.src}
          alt="아이보리 의자"
          referrerPolicy="no-referrer"
          style={{left: '4.1%', top: '71.8%', width: '5.1%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.furnRoundTableFlowers?.src && (
        <img
          src={assets.furnRoundTableFlowers.src}
          alt="창가 원형 테이블"
          referrerPolicy="no-referrer"
          style={{left: '8.7%', top: '72.4%', width: '8.4%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.3)]"
        />
      )}
      {assets.furnWoodChairRed?.src && (
        <img
          src={assets.furnWoodChairRed.src}
          alt="원목 의자"
          referrerPolicy="no-referrer"
          style={{left: '16.5%', top: '72.2%', width: '5.4%'}}
          className="pixel-art pointer-events-none absolute h-auto -scale-x-100 object-contain"
        />
      )}
      {assets.objLatte?.src && (
        <img
          src={assets.objLatte.src}
          alt="라떼 잔"
          referrerPolicy="no-referrer"
          style={{left: '9.8%', top: '75.2%', width: '2.7%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.objOpenBook?.src && (
        <img
          src={assets.objOpenBook.src}
          alt="펼쳐진 소개 책자"
          referrerPolicy="no-referrer"
          style={{left: '12.9%', top: '76%', width: '3.2%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {/* Foreground Table Steam */}
      {animationsEnabled && (
        <div
          aria-hidden="true"
          style={{left: '10.9%', top: '72.5%'}}
          className="pointer-events-none absolute flex gap-1"
        >
          <span className="animate-steam-1 block h-2 w-0.5 bg-[#FFF8EB]/85" />
          <span className="animate-steam-2 block h-2 w-0.5 bg-[#FFF8EB]/70" />
        </div>
      )}

      {/* Right-Center Velvet Sofa Lounge Group (BARISTA'S NOTE) */}
      {assets.objRedRug?.src && (
        <img
          src={assets.objRedRug.src}
          alt=""
          referrerPolicy="no-referrer"
          style={{left: '55.5%', top: '81.5%', width: '22%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain opacity-95"
        />
      )}
      {assets.furnLaceTable?.src && (
        <img
          src={assets.furnLaceTable.src}
          alt="레이스 티 테이블"
          referrerPolicy="no-referrer"
          style={{left: '48.8%', top: '76.8%', width: '8.3%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.3)]"
        />
      )}
      {assets.objCandleStand?.src && (
        <div
          style={{left: '49.6%', top: '73%', width: '2%'}}
          className="pointer-events-none absolute"
        >
          {isEvening && (
            <div
              aria-hidden="true"
              className="animate-window-glow absolute -inset-3 rounded-full bg-[#FFCF6B]/55 blur-md"
            />
          )}
          <img
            src={assets.objCandleStand.src}
            alt="촛대"
            referrerPolicy="no-referrer"
            className="pixel-art relative h-auto w-full object-contain"
          />
        </div>
      )}
      {assets.objTeapot?.src && (
        <img
          src={assets.objTeapot.src}
          alt="티포트"
          referrerPolicy="no-referrer"
          style={{left: '51.4%', top: '75.8%', width: '2.6%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.objCroissant?.src && (
        <img
          src={assets.objCroissant.src}
          alt="크루아상"
          referrerPolicy="no-referrer"
          style={{left: '53.6%', top: '77.8%', width: '2.9%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain"
        />
      )}
      {assets.furnSofaWithStool?.src && (
        <img
          src={assets.furnSofaWithStool.src}
          alt="라운지 소파"
          referrerPolicy="no-referrer"
          style={{left: '58.4%', top: '71.4%', width: '16%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]"
        />
      )}
      {assets.furnRedArmchair?.src && (
        <img
          src={assets.furnRedArmchair.src}
          alt="버건디 암체어"
          referrerPolicy="no-referrer"
          style={{left: '76.6%', top: '76.6%', width: '8.4%'}}
          className="pixel-art pointer-events-none absolute h-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.32)]"
        />
      )}

      {/* --- D. Fixed Interactive Hitboxes & Hover Tags --- */}
      {interiorZones.map((zone) => {
        const isMenuBoard = zone.id === 'zone-menu';
        const placeBelow = zone.id === 'zone-letter' || zone.id === 'zone-receipt';
        return (
          <React.Fragment key={zone.id}>
            {/* Clickable spatial area right over the painted furniture/prop */}
            <button
              type="button"
              onClick={() => onOpenModal(zone.targetPage, zone.menuTab)}
              onMouseEnter={() => onHoverTip(zone.baristaLine)}
              onMouseLeave={() => onHoverTip(null)}
              style={{
                left: `${zone.leftPct}%`,
                top: `${zone.topPct}%`,
                width: `${zone.widthPct}%`,
                height: `${zone.heightPct}%`,
              }}
              className={`pointer-events-auto group absolute rounded-xs border-2 border-transparent transition-colors duration-150 hover:border-[#F5DFA4]/85 hover:bg-[#FFF5D6]/10 focus-visible:border-[#F5DFA4] focus-visible:outline-none ${
                isMenuBoard ? 'z-22' : 'z-20'
              }`}
              aria-label={`${zone.label} (${zone.subLabel}) 열기`}
            >
              {/* Compact Desktop Nameplate anchored cleanly at fixed position */}
              <span
                style={{
                  left: '50%',
                  top: placeBelow ? 'calc(100% + 5px)' : '-10px',
                  transform: placeBelow ? 'translateX(-50%)' : 'translate(-50%, -100%)',
                }}
                className={`pointer-events-none absolute hidden w-max max-w-none shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xs shadow-md transition-transform duration-150 group-hover:-translate-y-0.5 md:inline-flex ${
                  isMenuBoard
                    ? 'border-2 border-[#D4AA56] bg-[#24160F]/96 px-3.5 py-1.5 text-[#F5DFA4] group-hover:bg-[#713D16] group-hover:text-[#F8EEDD]'
                    : 'border border-[#AC7D55] bg-[#2B1B14]/94 px-2.5 py-1 text-[#F8EEDD] group-hover:border-[#F5DFA4] group-hover:bg-[#713D16]'
                }`}
              >
                <span className="shrink-0">{zone.icon}</span>
                <span
                  className={`font-pixel leading-none tracking-wide whitespace-nowrap ${
                    isMenuBoard
                      ? 'text-xs font-bold sm:text-[13px]'
                      : 'text-[10px] font-semibold sm:text-[11px]'
                  }`}
                >
                  {zone.label}
                </span>
              </span>

              {/* Compact mobile dot pin inside zone */}
              <span className="flex h-5 w-5 items-center justify-center rounded-xs border border-[#F8EEDD] bg-[#713D16]/90 text-[10px] font-bold text-[#F8EEDD] shadow md:hidden">
                •
              </span>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
};
