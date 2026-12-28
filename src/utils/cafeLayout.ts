import type {
  BuiltInFurnitureOverride,
  CafeSpatialLayoutConfig,
  DecorSceneType,
  MenuZoneLabelAnchor,
  MenuZoneOverride,
  PageId,
} from '../types/cafe';
import type {MenuBoardTab} from '../components/game/CafeMenuBoardModal';

export interface BuiltInFurnitureDefinition {
  id: string;
  label: string;
  scene: DecorSceneType;
  assetKey: string;
  x: number;
  y: number;
  widthPct: number;
  flipX: boolean;
  layerOrder: number;
  isVisible: boolean;
  linkedZoneId?: string;
  dropShadowClass?: string;
  isSeasonalPlant?: boolean;
  altFallback?: string;
}

export interface DefaultMenuZoneDefinition {
  id: string;
  scene: DecorSceneType;
  targetPage: PageId;
  menuTab?: MenuBoardTab;
  label: string;
  subLabel: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  baristaLine: string;
  primaryFurnitureId?: string;
}

export const DEFAULT_FURNITURE_DEFINITIONS: BuiltInFurnitureDefinition[] = [
  {
    id: 'furn_hanging_plant',
    label: '행잉 플랜트',
    scene: 'interior',
    assetKey: 'objHangingPlant',
    x: 16.5,
    y: 5,
    widthPct: 5.5,
    flipX: false,
    layerOrder: 4,
    isVisible: true,
  },
  {
    id: 'furn_notice_board',
    label: '공지 게시판 벽걸이 액자',
    scene: 'interior',
    assetKey: 'objNoticeBoard',
    x: 78.6,
    y: 46.2,
    widthPct: 7.1,
    flipX: false,
    layerOrder: 5,
    isVisible: true,
    linkedZoneId: 'zone-notice',
  },
  {
    id: 'furn_scrapbook_board',
    label: '스크랩북 코르크보드 (SCRAPBOOK)',
    scene: 'interior',
    assetKey: 'objScrapbook',
    x: 66.2,
    y: 34,
    widthPct: 9.8,
    flipX: false,
    layerOrder: 5,
    isVisible: true,
    linkedZoneId: 'zone-scrapbook',
    dropShadowClass: 'drop-shadow-[0_4px_6px_rgba(0,0,0,0.3)]',
  },
  {
    id: 'furn_roast_table',
    label: '로스팅 협탁',
    scene: 'interior',
    assetKey: 'furnSideTable',
    x: 11.2,
    y: 61.2,
    widthPct: 4.4,
    flipX: false,
    layerOrder: 8,
    isVisible: true,
    linkedZoneId: 'zone-roasting',
  },
  {
    id: 'furn_roaster_bag',
    label: '로스팅 원두 패키지',
    scene: 'interior',
    assetKey: 'objRoaster',
    x: 11.4,
    y: 56.8,
    widthPct: 2.9,
    flipX: false,
    layerOrder: 9,
    isVisible: true,
    linkedZoneId: 'zone-roasting',
  },
  {
    id: 'furn_coffee_jar',
    label: '원두 유리병',
    scene: 'interior',
    assetKey: 'objCoffeeJar',
    x: 13.9,
    y: 58.4,
    widthPct: 1.8,
    flipX: false,
    layerOrder: 9,
    isVisible: true,
  },
  {
    id: 'furn_seasonal_plant',
    label: '계절 플랜트 (봄/여름/가을/겨울)',
    scene: 'interior',
    assetKey: 'objPlantSpring',
    isSeasonalPlant: true,
    x: 16.4,
    y: 53.5,
    widthPct: 4.6,
    flipX: false,
    layerOrder: 9,
    isVisible: true,
  },
  {
    id: 'furn_counter_full',
    label: '메인 바리스타 카운터 (쇼케이스·머신·메뉴)',
    scene: 'interior',
    assetKey: 'furnCounterFull',
    x: 22,
    y: 53.8,
    widthPct: 41,
    flipX: false,
    layerOrder: 10,
    isVisible: true,
    linkedZoneId: 'zone-menu',
    dropShadowClass: 'drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)]',
  },
  {
    id: 'furn_receipt_pos',
    label: '영수증 보관 서랍',
    scene: 'interior',
    assetKey: 'objReceiptPos',
    x: 47.5,
    y: 63.6,
    widthPct: 3.6,
    flipX: false,
    layerOrder: 11,
    isVisible: true,
    linkedZoneId: 'zone-receipt',
  },
  {
    id: 'furn_bookcase',
    label: '서재 책장',
    scene: 'interior',
    assetKey: 'furnBookcase',
    x: 65.4,
    y: 48.6,
    widthPct: 11.3,
    flipX: false,
    layerOrder: 10,
    isVisible: true,
    dropShadowClass: 'drop-shadow-[0_4px_6px_rgba(0,0,0,0.28)]',
  },
  {
    id: 'furn_gramophone',
    label: 'CAFÉ RADIO 빈티지 축음기',
    scene: 'interior',
    assetKey: 'furnGramophoneTable',
    x: 79,
    y: 56.5,
    widthPct: 4.4,
    flipX: false,
    layerOrder: 11,
    isVisible: true,
    linkedZoneId: 'zone-radio',
    dropShadowClass: 'drop-shadow-[0_4px_6px_rgba(0,0,0,0.32)]',
  },
  {
    id: 'furn_letter_table',
    label: '우편함 협탁',
    scene: 'interior',
    assetKey: 'furnSideTable',
    x: 85.2,
    y: 65.2,
    widthPct: 5,
    flipX: false,
    layerOrder: 10,
    isVisible: true,
    linkedZoneId: 'zone-letter',
    dropShadowClass: 'drop-shadow-[0_4px_6px_rgba(0,0,0,0.28)]',
  },
  {
    id: 'furn_letter_box',
    label: '익명 우편물',
    scene: 'interior',
    assetKey: 'objLetterBox',
    x: 85.5,
    y: 63.6,
    widthPct: 3.1,
    flipX: false,
    layerOrder: 12,
    isVisible: true,
    linkedZoneId: 'zone-letter',
  },
  {
    id: 'furn_small_lamp',
    label: '탁상 스탠드 램프',
    scene: 'interior',
    assetKey: 'objSmallLamp',
    x: 88.3,
    y: 60,
    widthPct: 2.2,
    flipX: false,
    layerOrder: 12,
    isVisible: true,
  },
  {
    id: 'furn_green_rug',
    label: '창가 그린 러그',
    scene: 'interior',
    assetKey: 'objGreenRug',
    x: 3.8,
    y: 81.5,
    widthPct: 16,
    flipX: false,
    layerOrder: 6,
    isVisible: true,
  },
  {
    id: 'furn_ivory_chair',
    label: '아이보리 의자',
    scene: 'interior',
    assetKey: 'furnIvoryChair',
    x: 4.1,
    y: 71.8,
    widthPct: 5.1,
    flipX: false,
    layerOrder: 13,
    isVisible: true,
  },
  {
    id: 'furn_window_table',
    label: '창가 원형 테이블 (ABOUT US)',
    scene: 'interior',
    assetKey: 'furnRoundTableFlowers',
    x: 8.7,
    y: 72.4,
    widthPct: 8.4,
    flipX: false,
    layerOrder: 14,
    isVisible: true,
    linkedZoneId: 'zone-about',
    dropShadowClass: 'drop-shadow-[0_6px_8px_rgba(0,0,0,0.3)]',
  },
  {
    id: 'furn_wood_chair_red',
    label: '원목 의자',
    scene: 'interior',
    assetKey: 'furnWoodChairRed',
    x: 16.5,
    y: 72.2,
    widthPct: 5.4,
    flipX: true,
    layerOrder: 13,
    isVisible: true,
  },
  {
    id: 'furn_table_latte',
    label: '라떼 잔',
    scene: 'interior',
    assetKey: 'objLatte',
    x: 9.8,
    y: 75.2,
    widthPct: 2.7,
    flipX: false,
    layerOrder: 15,
    isVisible: true,
  },
  {
    id: 'furn_open_book',
    label: '펼쳐진 소개 책자',
    scene: 'interior',
    assetKey: 'objOpenBook',
    x: 12.9,
    y: 76,
    widthPct: 3.2,
    flipX: false,
    layerOrder: 15,
    isVisible: true,
    linkedZoneId: 'zone-about',
  },
  {
    id: 'furn_red_rug',
    label: '라운지 버건디 러그',
    scene: 'interior',
    assetKey: 'objRedRug',
    x: 55.5,
    y: 81.5,
    widthPct: 22,
    flipX: false,
    layerOrder: 6,
    isVisible: true,
  },
  {
    id: 'furn_lace_table',
    label: '레이스 티 테이블',
    scene: 'interior',
    assetKey: 'furnLaceTable',
    x: 48.8,
    y: 76.8,
    widthPct: 8.3,
    flipX: false,
    layerOrder: 14,
    isVisible: true,
    dropShadowClass: 'drop-shadow-[0_6px_8px_rgba(0,0,0,0.3)]',
  },
  {
    id: 'furn_candle_stand',
    label: '촛대',
    scene: 'interior',
    assetKey: 'objCandleStand',
    x: 49.6,
    y: 73,
    widthPct: 2,
    flipX: false,
    layerOrder: 15,
    isVisible: true,
  },
  {
    id: 'furn_teapot',
    label: '티포트',
    scene: 'interior',
    assetKey: 'objTeapot',
    x: 51.4,
    y: 75.8,
    widthPct: 2.6,
    flipX: false,
    layerOrder: 15,
    isVisible: true,
  },
  {
    id: 'furn_croissant',
    label: '크루아상',
    scene: 'interior',
    assetKey: 'objCroissant',
    x: 53.6,
    y: 77.8,
    widthPct: 2.9,
    flipX: false,
    layerOrder: 15,
    isVisible: true,
  },
  {
    id: 'furn_sofa_stool',
    label: '라운지 소파 (BARISTA NOTE)',
    scene: 'interior',
    assetKey: 'furnSofaWithStool',
    x: 58.4,
    y: 71.4,
    widthPct: 16,
    flipX: false,
    layerOrder: 14,
    isVisible: true,
    linkedZoneId: 'zone-note',
    dropShadowClass: 'drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]',
  },
  {
    id: 'furn_red_armchair',
    label: '버건디 암체어',
    scene: 'interior',
    assetKey: 'furnRedArmchair',
    x: 76.6,
    y: 76.6,
    widthPct: 8.4,
    flipX: false,
    layerOrder: 15,
    isVisible: true,
  },
];

export const DEFAULT_INTERIOR_ZONES: DefaultMenuZoneDefinition[] = [
  {
    id: 'zone-roasting',
    scene: 'interior',
    targetPage: 'roasting',
    label: 'ROASTING',
    subLabel: '예정작 · 제작 중',
    leftPct: 10.8,
    topPct: 54.5,
    widthPct: 6.5,
    heightPct: 16,
    baristaLine: '창가 로스팅 코너에서 차기 예정작 원두가 볶아지고 있어요!',
    primaryFurnitureId: 'furn_roast_table',
  },
  {
    id: 'zone-seasonal',
    scene: 'interior',
    targetPage: 'menu',
    menuTab: 'seasonal',
    label: 'SEASONAL',
    subLabel: '신작 · 시즌 디저트',
    leftPct: 23.2,
    topPct: 56,
    widthPct: 11.2,
    heightPct: 21,
    baristaLine: '유리 디저트 쇼케이스 안의 시즌 신작 블렌드를 주문해 보세요!',
    primaryFurnitureId: 'furn_counter_full',
  },
  {
    id: 'zone-signature',
    scene: 'interior',
    targetPage: 'menu',
    menuTab: 'signature',
    label: 'SIGNATURE',
    subLabel: '대표 시리즈 에스프레소',
    leftPct: 35,
    topPct: 55.5,
    widthPct: 11.5,
    heightPct: 21,
    baristaLine: 'LA TRINITÀ, 밀회, CHAPTER 40 — 우리 카페의 시그니처 대표작이에요.',
    primaryFurnitureId: 'furn_counter_full',
  },
  {
    id: 'zone-receipt',
    scene: 'interior',
    targetPage: 'receipt',
    label: 'RECEIPT',
    subLabel: '업데이트 영수증',
    leftPct: 46.8,
    topPct: 63.5,
    widthPct: 5,
    heightPct: 14,
    baristaLine: '카운터 영수증 보관함에서 작품별 업데이트 영수증을 확인해 보세요.',
    primaryFurnitureId: 'furn_receipt_pos',
  },
  {
    id: 'zone-menu',
    scene: 'interior',
    targetPage: 'menu',
    menuTab: 'all',
    label: 'MENU BOARD',
    subLabel: '전체·신작·예정작',
    leftPct: 51.8,
    topPct: 53.5,
    widthPct: 11.2,
    heightPct: 22,
    baristaLine: '카운터 칠판 메뉴판을 누르면 전체 작품 목록을 한눈에 살펴볼 수 있어요!',
    primaryFurnitureId: 'furn_counter_full',
  },
  {
    id: 'zone-about',
    scene: 'interior',
    targetPage: 'about',
    label: 'ABOUT US',
    subLabel: '스튜디오 · FAQ',
    leftPct: 7.5,
    topPct: 72.5,
    widthPct: 11.5,
    heightPct: 18.5,
    baristaLine: '햇살 드는 창가 테이블에서 UNMIND COFFEE 소개와 FAQ를 읽어보세요.',
    primaryFurnitureId: 'furn_window_table',
  },
  {
    id: 'zone-note',
    scene: 'interior',
    targetPage: 'note',
    label: "BARISTA'S NOTE",
    subLabel: '제작 일지 · 서재',
    leftPct: 57.5,
    topPct: 71.5,
    widthPct: 17.5,
    heightPct: 19,
    baristaLine: '아늑한 벨벳 소파에 앉아 오너 바리스타의 제작 일지를 읽어보실래요?',
    primaryFurnitureId: 'furn_sofa_stool',
  },
  {
    id: 'zone-scrapbook',
    scene: 'interior',
    targetPage: 'scrapbook',
    label: 'SCRAPBOOK',
    subLabel: '스크랩북 · 기록',
    leftPct: 66.2,
    topPct: 34,
    widthPct: 9.8,
    heightPct: 11.6,
    baristaLine: '벽면 코르크보드 스크랩북을 눌러 팬아트와 작업 비하인드를 구경해 보세요!',
    primaryFurnitureId: 'furn_scrapbook_board',
  },
  {
    id: 'zone-radio',
    scene: 'interior',
    targetPage: 'radio',
    label: 'CAFÉ RADIO',
    subLabel: '작품 OST 축음기',
    leftPct: 78.2,
    topPct: 56.5,
    widthPct: 6.2,
    heightPct: 19.5,
    baristaLine: '금빛 축음기를 클릭해 카페 배경 음악(OST)을 재생해 보세요!',
    primaryFurnitureId: 'furn_gramophone',
  },
  {
    id: 'zone-notice',
    scene: 'interior',
    targetPage: 'notice',
    label: 'NOTICE',
    subLabel: '공지 게시판',
    leftPct: 78.2,
    topPct: 45.8,
    widthPct: 7.8,
    heightPct: 10.2,
    baristaLine: '벽면 공지 게시판에서 최신 카페 안내와 출시 소식을 확인할 수 있어요.',
    primaryFurnitureId: 'furn_notice_board',
  },
  {
    id: 'zone-letter',
    scene: 'interior',
    targetPage: 'letter',
    label: 'LETTER BOX',
    subLabel: 'Dear, Barista',
    leftPct: 84.5,
    topPct: 61,
    widthPct: 6.5,
    heightPct: 17,
    baristaLine: '협탁 위 편지를 클릭해 바리스타에게 익명 응원을 남겨주세요!',
    primaryFurnitureId: 'furn_letter_box',
  },
  {
    id: 'zone-staff',
    scene: 'interior',
    targetPage: 'staff',
    label: 'STAFF ONLY',
    subLabel: '백오피스 관리실',
    leftPct: 86.2,
    topPct: 32.5,
    widthPct: 11.4,
    heightPct: 38,
    baristaLine: '오크 원목 문 너머는 오너 바리스타 전용 백오피스 공간이에요.',
  },
];

export const DEFAULT_EXTERIOR_ZONES: DefaultMenuZoneDefinition[] = [
  {
    id: 'zone-ext-door',
    scene: 'exterior',
    targetPage: 'home',
    label: 'ENTER · 입장',
    subLabel: '카페 출입문',
    leftPct: 42.8,
    topPct: 41,
    widthPct: 14.4,
    heightPct: 47,
    baristaLine: '출입문을 클릭해 카페 안으로 입장하세요.',
  },
  {
    id: 'zone-ext-menu',
    scene: 'exterior',
    targetPage: 'menu',
    menuTab: 'all',
    label: 'MENU BOARD',
    subLabel: '실외 메뉴 입간판',
    leftPct: 63.6,
    topPct: 67.5,
    widthPct: 12.6,
    heightPct: 26,
    baristaLine: '입구 메뉴 입간판을 클릭해 전체 작품 목록을 확인해 보세요!',
  },
];

export const DEFAULT_ZONE_LABEL_BG_OPACITY = 55;
export const DEFAULT_ZONE_LABEL_BORDER_OPACITY = 55;

export const DEFAULT_SPATIAL_LAYOUT: CafeSpatialLayoutConfig = {
  interiorBgMode: 'default',
  autoLinkZones: true,
  zoneLabelBgOpacity: DEFAULT_ZONE_LABEL_BG_OPACITY,
  zoneLabelBorderOpacity: DEFAULT_ZONE_LABEL_BORDER_OPACITY,
  furnitureOverrides: {},
  zoneOverrides: {},
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(min, Math.min(max, num)) * 10) / 10;
}

function clampOpacityPct(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function resolveZoneLabelAlpha(spatialLayout?: CafeSpatialLayoutConfig): {
  bgOpacityPct: number;
  borderOpacityPct: number;
  bgAlpha: number;
  borderAlpha: number;
} {
  const bgOpacityPct = clampOpacityPct(
    spatialLayout?.zoneLabelBgOpacity,
    DEFAULT_ZONE_LABEL_BG_OPACITY
  );
  const borderOpacityPct = clampOpacityPct(
    spatialLayout?.zoneLabelBorderOpacity,
    DEFAULT_ZONE_LABEL_BORDER_OPACITY
  );
  return {
    bgOpacityPct,
    borderOpacityPct,
    bgAlpha: bgOpacityPct / 100,
    borderAlpha: borderOpacityPct / 100,
  };
}

const VALID_LABEL_ANCHORS: ReadonlySet<MenuZoneLabelAnchor> = new Set([
  'top',
  'bottom',
  'left',
  'right',
  'center',
]);

export function getDefaultZoneLabelAnchor(zoneId: string): MenuZoneLabelAnchor {
  if (zoneId === 'zone-ext-door') return 'center';
  if (zoneId === 'zone-ext-menu' || zoneId === 'zone-letter' || zoneId === 'zone-receipt') {
    return 'bottom';
  }
  return 'top';
}

export interface ResolvedMenuZoneLayout extends DefaultMenuZoneDefinition {
  isVisible: boolean;
  labelAnchor: MenuZoneLabelAnchor;
  labelOffsetX: number;
  labelOffsetY: number;
  showLabel: boolean;
}

export function resolveZoneLabelCoords(zone: {
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  labelAnchor?: MenuZoneLabelAnchor;
  labelOffsetX?: number;
  labelOffsetY?: number;
}): {xPct: number; yPct: number; transform: string} {
  const anchor = zone.labelAnchor ?? getDefaultZoneLabelAnchor(zone.id);
  const offsetX = Number.isFinite(zone.labelOffsetX) ? (zone.labelOffsetX as number) : 0;
  const offsetY = Number.isFinite(zone.labelOffsetY) ? (zone.labelOffsetY as number) : 0;

  let baseX = zone.leftPct + zone.widthPct / 2;
  let baseY = zone.topPct;
  let transform = 'translate(-50%, calc(-100% - 10px))';

  switch (anchor) {
    case 'bottom':
      baseX = zone.leftPct + zone.widthPct / 2;
      baseY = zone.topPct + zone.heightPct;
      transform =
        zone.id === 'zone-ext-menu' ? 'translate(-50%, calc(-100% - 6px))' : 'translate(-50%, 5px)';
      break;
    case 'left':
      baseX = zone.leftPct;
      baseY = zone.topPct + zone.heightPct / 2;
      transform = 'translate(calc(-100% - 8px), -50%)';
      break;
    case 'right':
      baseX = zone.leftPct + zone.widthPct;
      baseY = zone.topPct + zone.heightPct / 2;
      transform = 'translate(8px, -50%)';
      break;
    case 'center':
      baseX = zone.leftPct + zone.widthPct / 2;
      baseY = zone.topPct + zone.heightPct / 2;
      transform = 'translate(-50%, -50%)';
      break;
    case 'top':
    default:
      baseX = zone.leftPct + zone.widthPct / 2;
      baseY = zone.topPct;
      transform = 'translate(-50%, calc(-100% - 10px))';
      break;
  }

  return {
    xPct: Math.round(Math.max(0, Math.min(100, baseX + offsetX)) * 10) / 10,
    yPct: Math.round(Math.max(0, Math.min(100, baseY + offsetY)) * 10) / 10,
    transform,
  };
}

export function sanitizeSpatialLayout(raw?: unknown): CafeSpatialLayoutConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      interiorBgMode: 'default',
      autoLinkZones: true,
      zoneLabelBgOpacity: DEFAULT_ZONE_LABEL_BG_OPACITY,
      zoneLabelBorderOpacity: DEFAULT_ZONE_LABEL_BORDER_OPACITY,
      furnitureOverrides: {},
      zoneOverrides: {},
    };
  }
  const src = raw as Partial<CafeSpatialLayoutConfig>;
  const interiorBgMode = src.interiorBgMode === 'empty' ? 'empty' : 'default';
  const autoLinkZones = src.autoLinkZones !== false;
  const zoneLabelBgOpacity = clampOpacityPct(
    src.zoneLabelBgOpacity,
    DEFAULT_ZONE_LABEL_BG_OPACITY
  );
  const zoneLabelBorderOpacity = clampOpacityPct(
    src.zoneLabelBorderOpacity,
    DEFAULT_ZONE_LABEL_BORDER_OPACITY
  );

  const furnitureOverrides: Record<string, BuiltInFurnitureOverride> = {};
  if (src.furnitureOverrides && typeof src.furnitureOverrides === 'object') {
    DEFAULT_FURNITURE_DEFINITIONS.forEach((def) => {
      const ov = src.furnitureOverrides?.[def.id];
      if (!ov || typeof ov !== 'object') return;
      furnitureOverrides[def.id] = {
        id: def.id,
        x: clampNumber(ov.x, 0, 96, def.x),
        y: clampNumber(ov.y, 0, 96, def.y),
        widthPct: clampNumber(ov.widthPct, 1, 75, def.widthPct),
        flipX: ov.flipX !== undefined ? Boolean(ov.flipX) : def.flipX,
        layerOrder: Math.max(
          1,
          Math.min(99, Math.round(Number(ov.layerOrder) || def.layerOrder))
        ),
        isVisible: ov.isVisible !== false,
      };
    });
  }

  const allZoneDefs = [...DEFAULT_INTERIOR_ZONES, ...DEFAULT_EXTERIOR_ZONES];
  const zoneOverrides: Record<string, MenuZoneOverride> = {};
  if (src.zoneOverrides && typeof src.zoneOverrides === 'object') {
    allZoneDefs.forEach((def) => {
      const ov = src.zoneOverrides?.[def.id];
      if (!ov || typeof ov !== 'object') return;
      const defaultAnchor = getDefaultZoneLabelAnchor(def.id);
      const rawAnchor = ov.labelAnchor as MenuZoneLabelAnchor | undefined;
      const nextOv: MenuZoneOverride = {
        id: def.id,
        leftPct: clampNumber(ov.leftPct, 0, 96, def.leftPct),
        topPct: clampNumber(ov.topPct, 0, 96, def.topPct),
        widthPct: clampNumber(ov.widthPct, 2, 60, def.widthPct),
        heightPct: clampNumber(ov.heightPct, 3, 60, def.heightPct),
        isVisible: ov.isVisible !== false,
      };
      if (rawAnchor && VALID_LABEL_ANCHORS.has(rawAnchor)) {
        nextOv.labelAnchor = rawAnchor;
      }
      if (ov.labelOffsetX !== undefined) {
        nextOv.labelOffsetX = clampNumber(ov.labelOffsetX, -80, 80, 0);
      }
      if (ov.labelOffsetY !== undefined) {
        nextOv.labelOffsetY = clampNumber(ov.labelOffsetY, -80, 80, 0);
      }
      if (ov.showLabel !== undefined) {
        nextOv.showLabel = ov.showLabel !== false;
      }
      zoneOverrides[def.id] = nextOv;
    });
  }

  return {
    interiorBgMode,
    autoLinkZones,
    zoneLabelBgOpacity,
    zoneLabelBorderOpacity,
    furnitureOverrides,
    zoneOverrides,
  };
}

export function resolveFurnitureLayouts(
  spatialLayout?: CafeSpatialLayoutConfig
): Array<BuiltInFurnitureDefinition & BuiltInFurnitureOverride> {
  const clean = sanitizeSpatialLayout(spatialLayout);
  return DEFAULT_FURNITURE_DEFINITIONS.map((def) => {
    const ov = clean.furnitureOverrides[def.id];
    const resolvedVisible =
      clean.interiorBgMode === 'empty'
        ? ov
          ? ov.isVisible !== false
          : false
        : ov
          ? ov.isVisible !== false
          : def.isVisible;
    return {
      ...def,
      x: ov ? ov.x : def.x,
      y: ov ? ov.y : def.y,
      widthPct: ov ? ov.widthPct : def.widthPct,
      flipX: ov ? ov.flipX : def.flipX,
      layerOrder: ov ? ov.layerOrder : def.layerOrder,
      isVisible: resolvedVisible,
    };
  }).sort((a, b) => a.layerOrder - b.layerOrder);
}

export function resolveMenuZoneLayouts(
  scene: DecorSceneType,
  spatialLayout?: CafeSpatialLayoutConfig
): ResolvedMenuZoneLayout[] {
  const clean = sanitizeSpatialLayout(spatialLayout);
  const defs = scene === 'exterior' ? DEFAULT_EXTERIOR_ZONES : DEFAULT_INTERIOR_ZONES;
  const furnById = new Map(DEFAULT_FURNITURE_DEFINITIONS.map((d) => [d.id, d]));

  return defs.map((def) => {
    const defaultAnchor = getDefaultZoneLabelAnchor(def.id);
    const explicitZone = clean.zoneOverrides[def.id];
    if (explicitZone) {
      return {
        ...def,
        leftPct: explicitZone.leftPct,
        topPct: explicitZone.topPct,
        widthPct: explicitZone.widthPct,
        heightPct: explicitZone.heightPct,
        isVisible: explicitZone.isVisible !== false,
        labelAnchor: explicitZone.labelAnchor ?? defaultAnchor,
        labelOffsetX: explicitZone.labelOffsetX ?? 0,
        labelOffsetY: explicitZone.labelOffsetY ?? 0,
        showLabel: explicitZone.showLabel !== false,
      };
    }

    // If autoLinkZones is active and the primary furniture has moved, translate zone by the exact delta
    if (clean.autoLinkZones && def.primaryFurnitureId) {
      const furnDef = furnById.get(def.primaryFurnitureId);
      const furnOv = clean.furnitureOverrides[def.primaryFurnitureId];
      if (furnDef && furnOv) {
        const dx = furnOv.x - furnDef.x;
        const dy = furnOv.y - furnDef.y;
        const scaleRatio = furnDef.widthPct > 0 ? furnOv.widthPct / furnDef.widthPct : 1;
        const relLeft = (def.leftPct - furnDef.x) * scaleRatio;
        const relTop = (def.topPct - furnDef.y) * scaleRatio;
        return {
          ...def,
          leftPct: clampNumber(furnOv.x + relLeft, 0, 96, def.leftPct + dx),
          topPct: clampNumber(furnOv.y + relTop, 0, 96, def.topPct + dy),
          widthPct: clampNumber(def.widthPct * scaleRatio, 2, 60, def.widthPct),
          heightPct: clampNumber(def.heightPct * scaleRatio, 3, 60, def.heightPct),
          isVisible: true,
          labelAnchor: defaultAnchor,
          labelOffsetX: 0,
          labelOffsetY: 0,
          showLabel: true,
        };
      }
    }

    return {
      ...def,
      isVisible: true,
      labelAnchor: defaultAnchor,
      labelOffsetX: 0,
      labelOffsetY: 0,
      showLabel: true,
    };
  });
}
