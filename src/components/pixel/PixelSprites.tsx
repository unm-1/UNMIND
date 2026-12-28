import React from 'react';
import {
  BookOpen,
  CakeSlice,
  ClipboardList,
  Coffee,
  Disc3,
  DoorClosed,
  Flame,
  Flower2,
  Leaf,
  Mail,
  Receipt,
  Snowflake,
  Sparkles,
  Store,
  Sun,
} from 'lucide-react';
import type {SeasonType} from '../../types/cafe';

interface SpriteProps {
  className?: string;
  src?: string;
  alt?: string;
}

/**
 * Asset-Slot-First Prop Renderer:
 * - Renders the creator's uploaded PNG/WebP pixel asset with `pixel-art` when `src` exists.
 * - Otherwise renders a clean architectural/café fallback icon without forcing makeshift code-drawn pixel SVGs.
 */
export const PixelAssetSlotView: React.FC<
  SpriteProps & {fallback: React.ReactNode}
> = ({className = 'w-6 h-6', src, alt = '', fallback}) => {
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        className={`pixel-art object-contain ${className}`}
      />
    );
  }
  return <span className={`inline-flex items-center justify-center ${className}`}>{fallback}</span>;
};

export const PixelCoffeeMachine: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="에스프레소 머신"
    className={className}
    fallback={<Coffee className="h-full w-full text-[#713D16] dark:text-[#DCC3A3]" />}
  />
);

export const PixelSteamingCup: React.FC<SpriteProps & {animate?: boolean}> = ({
  className = 'w-6 h-6',
  src,
  animate = false,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="따뜻한 커피잔"
    className={`${className} ${animate ? 'animate-mascot-bob' : ''}`}
    fallback={<Coffee className="h-full w-full text-[#713D16] dark:text-[#DCC3A3]" />}
  />
);

export const PixelDessertCase: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="디저트 진열대"
    className={className}
    fallback={<CakeSlice className="h-full w-full text-[#AC7D55] dark:text-[#F8EEDD]" />}
  />
);

export const PixelCoffeeBeans: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="로스팅 원두"
    className={className}
    fallback={<Flame className="h-full w-full text-[#B86A32] dark:text-[#E8A438]" />}
  />
);

export const PixelReceiptIcon: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="업데이트 영수증"
    className={className}
    fallback={<Receipt className="h-full w-full text-[#713D16] dark:text-[#DCC3A3]" />}
  />
);

export const PixelMenuBoard: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="카페 메뉴판"
    className={className}
    fallback={<BookOpen className="h-full w-full text-[#713D16] dark:text-[#F8EEDD]" />}
  />
);

export const PixelNoticeBoard: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="공지 게시판"
    className={className}
    fallback={<ClipboardList className="h-full w-full text-[#713D16] dark:text-[#DCC3A3]" />}
  />
);

export const PixelLetterBox: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="익명 우편함"
    className={className}
    fallback={<Mail className="h-full w-full text-[#713D16] dark:text-[#F8EEDD]" />}
  />
);

export const PixelScrapbook: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="스크랩북"
    className={className}
    fallback={<BookOpen className="h-full w-full text-[#713D16] dark:text-[#F5DFA4]" />}
  />
);

export const PixelTurntable: React.FC<SpriteProps & {isPlaying?: boolean}> = ({
  className = 'w-6 h-6',
  src,
  isPlaying = false,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="턴테이블 라디오"
    className={`${className} ${isPlaying ? 'animate-vinyl-spin' : ''}`}
    fallback={<Disc3 className="h-full w-full text-[#713D16] dark:text-[#DCC3A3]" />}
  />
);

export const PixelOpenSign: React.FC<SpriteProps & {isOpen?: boolean}> = ({
  className = 'w-6 h-6',
  src,
  isOpen = true,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="카페 간판"
    className={className}
    fallback={
      <Store
        className={`h-full w-full ${
          isOpen ? 'text-[#566B50] dark:text-[#8FB085]' : 'text-[#713D16] dark:text-[#AC7D55]'
        }`}
      />
    }
  />
);

export const PixelStaffDoor: React.FC<SpriteProps> = ({
  className = 'w-6 h-6',
  src,
}) => (
  <PixelAssetSlotView
    src={src}
    alt="STAFF ONLY 문"
    className={className}
    fallback={<DoorClosed className="h-full w-full text-[#713D16] dark:text-[#AC7D55]" />}
  />
);

export const PixelSeasonalDecor: React.FC<SpriteProps & {mood?: SeasonType}> = ({
  className = 'w-5 h-5',
  src,
  mood = 'spring',
}) => {
  const icon =
    mood === 'spring' ? (
      <Flower2 className="h-full w-full text-[#D86C88]" />
    ) : mood === 'summer' ? (
      <Sun className="h-full w-full text-[#566B50] dark:text-[#8EB582]" />
    ) : mood === 'autumn' ? (
      <Leaf className="h-full w-full text-[#C96B2B]" />
    ) : (
      <Snowflake className="h-full w-full text-[#5B8AB0] dark:text-[#CFE8FA]" />
    );

  return (
    <PixelAssetSlotView
      src={src}
      alt={`${mood} 계절 장식`}
      className={className}
      fallback={icon}
    />
  );
};

export const PixelChibiMouseBarista: React.FC<SpriteProps> = ({
  className = 'w-12 h-12',
  src = 'https://raw.githubusercontent.com/unm-1/unmind-coffee-assets/main/assets/characters/mouse_smile.png',
}) => (
  <img
    src={src}
    alt="오너 바리스타 마스코트"
    referrerPolicy="no-referrer"
    className={`pixel-art object-contain ${className}`}
  />
);

export const PixelSpriteByType: React.FC<SpriteProps & {type?: string}> = ({
  type,
  className = 'w-8 h-8',
  src,
}) => {
  if (src) {
    return (
      <img
        src={src}
        alt={type || '픽셀 에셋'}
        referrerPolicy="no-referrer"
        className={`pixel-art object-contain ${className}`}
      />
    );
  }
  switch (type) {
    case 'coffeeMachine':
      return <PixelCoffeeMachine className={className} />;
    case 'steamingCup':
      return <PixelSteamingCup className={className} />;
    case 'dessert':
      return <PixelDessertCase className={className} />;
    case 'beans':
      return <PixelCoffeeBeans className={className} />;
    case 'receipt':
      return <PixelReceiptIcon className={className} />;
    case 'menuBoard':
      return <PixelMenuBoard className={className} />;
    case 'noticeBoard':
      return <PixelNoticeBoard className={className} />;
    case 'letterBox':
      return <PixelLetterBox className={className} />;
    case 'scrapbook':
      return <PixelScrapbook className={className} />;
    case 'turntable':
      return <PixelTurntable className={className} />;
    case 'openSign':
      return <PixelOpenSign className={className} />;
    case 'staffDoor':
      return <PixelStaffDoor className={className} />;
    case 'seasonalDecor':
      return <PixelSeasonalDecor className={className} />;
    default:
      return <Sparkles className={`text-[#713D16] dark:text-[#AC7D55] ${className}`} />;
  }
};
