export type PageId =
  | 'home'
  | 'menu'
  | 'signature'
  | 'seasonal'
  | 'roasting'
  | 'note'
  | 'receipt'
  | 'notice'
  | 'letter'
  | 'scrapbook'
  | 'radio'
  | 'about'
  | 'staff';

export type ThemeMode = 'daylight' | 'espresso';

export type TimeOfDay = 'morning' | 'evening';

export type AdminDefaultTimePreset = 'dawn' | 'day' | 'dusk' | 'night';

export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';

export type SeasonalMood = SeasonType;

export type EnvironmentComboKey = `${TimeOfDay}-${SeasonType}`;

export type AssetLayerType =
  | 'background'
  | 'scenery'
  | 'furniture'
  | 'object'
  | 'mascot'
  | 'ui'
  | 'cover';

export type MouseExpressionKey =
  | 'smile'
  | 'blush'
  | 'surprised'
  | 'confused'
  | 'skeptical'
  | 'worried'
  | 'tear';

export interface BaristaDialogueEntry {
  id: string;
  expression: MouseExpressionKey;
  line: string;
}

export interface NavDirectoryItem {
  id: PageId;
  enLabel: string;
  koLabel: string;
  group: 'main' | 'works' | 'workshop' | 'lounge' | 'creator';
  description: string;
  visible?: boolean;
  order?: number;
}

export interface SocialLinkItem {
  id: string;
  label: string;
  url: string;
  /** Whether to show this external link button on the main café bottom bar. Defaults to false for legacy items. */
  showOnHome?: boolean;
  /** Whether to show this external link button on the ABOUT US page. Defaults to true. */
  visible?: boolean;
}

export interface SiteBrandConfig {
  brandName: string;
  logoLineOne: string;
  logoLineTwo: string;
  subBrand: string;
  establishedYear: string;
  creatorRoleLabel: string;
  platformName: string;
  platformUrl: string;
  /** Whether to show the primary platform (CRACK) shortcut button on the homepage and ABOUT US page. Defaults to true. */
  showPlatformShortcut?: boolean;
  slogan: string;
  letterRecipient: string;
  isOpen: boolean;
  openHoursText: string;
  welcomeHeadline: string;
  welcomeMessage: string;
  seasonalMood: SeasonalMood;
  faviconUrl?: string;
  profileBio?: string;
  socialLinks?: SocialLinkItem[];
}

export type WorkCategory = 'signature' | 'seasonal' | 'single';

export type WorkSortMode =
  | 'manual'
  | 'latest_release'
  | 'oldest_release'
  | 'work_updated'
  | 'title_asc';

export type WorkExternalLinkKind = 'intro' | 'ost' | 'archive' | 'other';

export interface WorkExternalLink {
  id: string;
  label: string;
  url: string;
  kind?: WorkExternalLinkKind;
  enabled: boolean;
}

export interface WorkSeriesItem {
  id: string;
  name: string;
  description: string;
  coverUrl?: string;
  sortOrder: number;
  isPublic?: boolean;
}

export type RoastLevelCode = 'lv1' | 'lv2' | 'lv3' | 'lv4' | 'lv5' | 'lv6';

export type PairingMenuCategory = 'coffee' | 'tea' | 'non_coffee' | 'dessert';

export interface PairingMenuItem {
  id: string;
  name: string;
  englishName?: string;
  category: PairingMenuCategory;
  description?: string;
  imageUrl?: string;
  isPublic: boolean;
  sortOrder: number;
}

export interface P2FlavorProfile {
  sweetness: number | null; // 로맨스·달달함 (1-5 or null 미설정)
  tension: number | null;   // 긴장감·갈등·서스펜스 (1-5 or null 미설정)
  body: number | null;      // 느와르·어두움·피폐·서사의 무게감 (1-5 or null 미설정)
  depth: number | null;     // 세계관·인물·서사의 깊이 (1-5 or null 미설정)
}

export type PairingSelectionMode = 'unset' | 'catalog' | 'custom';
export type DessertSelectionMode = 'unset' | 'catalog' | 'custom' | 'none';

export interface WorkExtendedMeta {
  seriesId?: string;
  workUpdatedAt?: string;
  siteEditedAt?: string;
  isSeasonal?: boolean;
  showExternalLinks?: boolean;
  crackUrl?: string;
  crackLabel?: string;
  crackEnabled?: boolean;
  externalLinks?: WorkExternalLink[];
  // P2 Roasting & Pairing fields (stored safely in site_settings.payload.workMetaMap)
  roastLevelCode?: RoastLevelCode | '';
  flavorProfile?: P2FlavorProfile;
  pairingDrinkMode?: PairingSelectionMode;
  pairingDrinkId?: string;
  pairingDrinkCustom?: string;
  pairingDrinkName?: string;
  pairingDessertMode?: DessertSelectionMode;
  pairingDessertId?: string;
  pairingDessertCustom?: string;
  pairingDessertName?: string;
  pairingImageUrl?: string;
  baristaComment?: string;
  pairingPublished?: boolean;
}

export interface FlavorProfile {
  sweetness: number; // 1-5
  tension: number;   // 1-5
  darkness: number;  // 1-5
  immersion: number; // 1-5
}

export interface WorkItem {
  id: string;
  code: string;
  title: string;
  koreanTitle: string;
  subtitle: string;
  seriesId?: string;
  seriesName?: string;
  category: WorkCategory;
  genre: string;
  format: '시리즈 스토리챗' | '단독 캐릭터챗' | '스토리챗';
  roastLevel: string;
  roastLevelCode?: RoastLevelCode;
  tastingNotes: string[];
  tags?: string[];
  releasedAt: string;
  workUpdatedAt?: string;
  siteEditedAt?: string;
  isNew?: boolean;
  isFeatured?: boolean;
  isSeasonal?: boolean;
  isPublic?: boolean;
  showExternalLinks?: boolean;
  sortOrder?: number;
  coverAssetKey: string;
  thumbnailUrl?: string;
  summary: string;
  pairingDrink: string;
  pairingDrinkMode?: PairingSelectionMode;
  pairingDrinkId?: string;
  pairingDrinkCustom?: string;
  pairingDrinkName?: string;
  pairingDessertMode?: DessertSelectionMode;
  pairingDessertId?: string;
  pairingDessertCustom?: string;
  pairingDessertName?: string;
  pairingImageUrl?: string;
  baristaComment?: string;
  pairingPublished?: boolean;
  platformLabel: string;
  externalUrl: string;
  crackUrl?: string;
  crackLabel?: string;
  crackEnabled?: boolean;
  externalLinks?: WorkExternalLink[];
  flavor: FlavorProfile;
  flavorProfile?: P2FlavorProfile;
}

export type RoastStage = '생두 선별' | '1차 크랙' | '로스팅 중' | '테이스팅 점검';

export interface RoastingProject {
  id: string;
  code: string;
  workingTitle: string;
  genre: string;
  stage: RoastStage;
  progress: number;
  targetRelease: string;
  beanOrigin: string;
  previewNote: string;
  isPublic?: boolean;
  sortOrder?: number;
}

export interface BaristaNote {
  id: string;
  number: string;
  title: string;
  category: '제작 일지' | '캐릭터 비하인드' | '카페 운영기';
  publishedAt: string;
  readTime: string;
  relatedWork?: string;
  excerpt: string;
  paragraphs: string[];
  isPublic?: boolean;
  sortOrder?: number;
  createdAtMs?: number;
}

export interface ReceiptLineItem {
  itemCode: string;
  description: string;
  detail: string;
}

export interface ReceiptEntry {
  id: string;
  receiptNo: string;
  workId: string;
  workTitle: string;
  version: string;
  updatedAt: string;
  barista: string;
  items: ReceiptLineItem[];
  footerNote: string;
  isPublic?: boolean;
  sortOrder?: number;
}

export interface NoticeItem {
  id: string;
  pinCode: string;
  category: '운영 안내' | '출시 공지' | '이벤트' | '방문자 방명록';
  title: string;
  publishedAt: string;
  isPinned?: boolean;
  isPublic?: boolean;
  sortOrder?: number;
  content: string;
  authorName?: string;
  isVisitorPost?: boolean;
  adminReply?: string;
  adminRepliedAt?: string;
}

export type RadioLyricLine = [number, string, string];

export type RadioRepeatMode = 'all' | 'one';

export interface RadioTrack {
  id: string;
  trackNo: string;
  project: string;
  workId?: string;
  character: string;
  latin?: string;
  title: string;
  artist?: string;
  coverUrl?: string;
  url: string;
  plainLyrics?: string;
  koreanLyrics?: string;
  lyrics: RadioLyricLine[];
  isPublic?: boolean;
  sortOrder?: number;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface AssetSlot {
  key: string;
  label: string;
  layer: AssetLayerType;
  category:
    | '배경 (Background)'
    | '풍경 (Scenery)'
    | '가구 (Furniture)'
    | '오브젝트 (Objects)'
    | '마스코트 (Mascot)'
    | 'UI 장식 (UI)'
    | '작품 커버 (Covers)';
  src?: string;
  altFrameSrc?: string;
  recommendedPath: string;
  aspectRatio: string;
  replaceableNote: string;
}

export interface CafeEnvironmentConfig {
  defaultTimePreset: AdminDefaultTimePreset;
  defaultTimeOfDay: TimeOfDay;
  defaultSeason: SeasonType;
  weatherEffectsEnabled: boolean;
  animationsEnabled: boolean;
}

export type GuestTimeSlot = 'all' | 'morning' | 'day' | 'evening' | 'night';
export type GuestSceneType = 'interior' | 'exterior' | 'both';

export type PixelCollectionCategory =
  | 'character'
  | 'pigeon'
  | 'animal'
  | 'furniture'
  | 'prop'
  | 'cafe_menu'
  | 'food_drink'
  | 'plant'
  | 'seasonal_decor'
  | 'easter_egg'
  | 'other';

export interface PixelCollectionItem {
  id: string;
  name: string;
  imageUrl: string;
  category: PixelCollectionCategory;
  workId?: string;
  characterName?: string;
  description: string;
  adminMemo: string;
  isActive: boolean;
  sortOrder: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type DecorSceneType = 'exterior' | 'interior';
export type DecorSeasonSlot = 'all' | SeasonType;

export interface CafeDecorPlacement {
  id: string;
  collectionItemId?: string;
  pairingMenuId?: string;
  workId?: string;
  name: string;
  imageUrl: string;
  scene: DecorSceneType;
  x: number;
  y: number;
  scale: number;
  flipX: boolean;
  layerOrder: number;
  timeSlot: GuestTimeSlot;
  season: DecorSeasonSlot;
  eventTag?: string;
  eventStartDate?: string;
  eventEndDate?: string;
  isVisible: boolean;
  sortOrder: number;
}

export type CafeInteriorBackgroundMode = 'default' | 'empty';

export interface BuiltInFurnitureOverride {
  id: string;
  x: number;
  y: number;
  widthPct: number;
  flipX: boolean;
  layerOrder: number;
  isVisible: boolean;
}

export type MenuZoneLabelAnchor = 'top' | 'bottom' | 'left' | 'right' | 'center';

export interface MenuZoneOverride {
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  isVisible?: boolean;
  labelAnchor?: MenuZoneLabelAnchor;
  labelOffsetX?: number;
  labelOffsetY?: number;
  showLabel?: boolean;
}

export interface CafeSpatialLayoutConfig {
  interiorBgMode: CafeInteriorBackgroundMode;
  autoLinkZones: boolean;
  zoneLabelBgOpacity?: number;
  zoneLabelBorderOpacity?: number;
  furnitureOverrides: Record<string, BuiltInFurnitureOverride>;
  zoneOverrides: Record<string, MenuZoneOverride>;
}

export interface CafeGuestCharacter {
  id: string;
  name: string;
  workId?: string;
  imageUrl: string;
  scale: number;
  flipX: boolean;
  layerOrder: number;
  defaultX: number;
  defaultY: number;
  isVisible: boolean;
  scene?: GuestSceneType;
  timeSlot: GuestTimeSlot;
  isRandomSpawn: boolean;
  spawnProbability: number;
  movementEnabled: boolean;
  moveRange: number;
  dialogueEnabled: boolean;
  dialogues: string[];
  sortOrder: number;
}

export interface SiteSettingsConfig {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  boardEnabled: boolean;
  visitorPostingEnabled: boolean;
  lettersEnabled: boolean;
  radioEnabled: boolean;
  scrapbookEnabled?: boolean;
  letterForbiddenNotice: string;
  navMenuItems: NavDirectoryItem[];
  faqs: FaqItem[];
  seriesCatalog?: WorkSeriesItem[];
  menuSortMode?: WorkSortMode;
  pairingMenuCatalog?: PairingMenuItem[];
  workMetaMap?: Record<string, WorkExtendedMeta>;
  cafeGuests?: CafeGuestCharacter[];
  cafeGuestsMigrated?: boolean;
  guestDragEnabled?: boolean;
  activeEventTag?: string;
  spatialLayout?: CafeSpatialLayoutConfig;
  baristaDialogues?: BaristaDialogueEntry[];
  exteriorGuideText?: string;
  interiorGuideText?: string;
}

export interface LegacySecuritySyncStatus {
  needsSync: boolean;
  legacyGuestsInPublicDoc: number;
  hiddenGuestsInPublicDoc: number;
  hiddenWorkMetaInPublicDoc: number;
  hiddenPairingItemsInPublicDoc: number;
  hiddenSeriesInPublicDoc: number;
}

export type LetterStatus = 'unread' | 'read' | 'archived' | 'trash';

export interface LetterAttachment {
  id: string;
  key: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  size: number;
}

export interface AdminLetterItem {
  id: string;
  nickname: string;
  topic: string;
  message: string;
  attachments?: LetterAttachment[];
  hasAttachments?: boolean;
  status: LetterStatus;
  isStarred: boolean;
  senderHash?: string;
  source: 'server-api' | 'backup-restore';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LetterPolicyConfig {
  acceptingLetters: boolean;
  allowAttachments?: boolean;
  fanartQuotaMb?: number;
  intervalSeconds: number;
  dailyPerIpLimit: number;
  dailyGlobalLimit: number;
  retentionDays: number;
  forbiddenNotice: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetTitle: string;
  createdAtMs: number;
}

export interface DbConnectionState {
  connected: boolean;
  latencyMs: number | null;
  projectId: string;
  databaseId: string;
  seeded: boolean;
  errorMessage?: string;
}

export interface ContentBackupBundle {
  schemaVersion: number;
  exportedAt: string;
  kind:
    | 'full-content'
    | 'works'
    | 'notices'
    | 'radio'
    | 'environment'
    | 'site_settings'
    | 'cafe_guests'
    | 'pixel_collection'
    | 'cafe_decor';
  brand?: SiteBrandConfig;
  environment?: CafeEnvironmentConfig;
  siteSettings?: SiteSettingsConfig;
  assetOverrides?: Record<string, string>;
  seriesCatalog?: WorkSeriesItem[];
  menuSortMode?: WorkSortMode;
  pairingMenuCatalog?: PairingMenuItem[];
  cafeGuests?: CafeGuestCharacter[];
  guestDragEnabled?: boolean;
  pixelCollection?: PixelCollectionItem[];
  cafeDecor?: CafeDecorPlacement[];
  works?: WorkItem[];
  roasting?: RoastingProject[];
  notes?: BaristaNote[];
  receipts?: ReceiptEntry[];
  notices?: NoticeItem[];
  radioTracks?: RadioTrack[];
}

export interface LettersBackupBundle {
  schemaVersion: number;
  exportedAt: string;
  kind: 'letters';
  letters: AdminLetterItem[];
}

export type ScrapbookStatus = 'draft' | 'published' | 'private';

export interface ScrapbookCategoryItem {
  id: string;
  label: string;
  description?: string;
  sortOrder: number;
  isVisible: boolean;
}

export interface ScrapbookPost {
  id: string;
  title: string;
  categoryId: string;
  content: string;
  thumbnailUrl?: string;
  credit?: string;
  status: ScrapbookStatus;
  isPinned: boolean;
  sortOrder?: number;
  consentConfirmed?: boolean;
  sourceKind?: 'original' | 'fanart-import';
  publishedAt: string;
  editedAt?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ScrapbookImportDraft {
  imageUrl: string;
  imageAlt: string;
  setAsThumbnail: boolean;
  token: number;
}
