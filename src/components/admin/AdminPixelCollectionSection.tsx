import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FolderOpen,
  ImagePlus,
  Layers,
  LayoutGrid,
  Link2,
  Maximize2,
  Move,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {firestoreService} from '../../services/firestoreService';
import type {
  AdminDefaultTimePreset,
  AssetSlot,
  BuiltInFurnitureOverride,
  CafeDecorPlacement,
  CafeEnvironmentConfig,
  CafeGuestCharacter,
  CafeSpatialLayoutConfig,
  DecorSceneType,
  DecorSeasonSlot,
  GuestTimeSlot,
  MenuZoneLabelAnchor,
  MenuZoneOverride,
  PairingMenuItem,
  PixelCollectionCategory,
  PixelCollectionItem,
  SeasonType,
  SiteBrandConfig,
  SiteSettingsConfig,
  TimeOfDay,
  WorkItem,
} from '../../types/cafe';
import {usePanZoomViewport} from '../../hooks/usePanZoomViewport';
import {GUEST_TIME_SLOT_OPTIONS} from '../../utils/cafeGuests';
import {AdminStageZoomToolbar} from './AdminStageZoomToolbar';
import {
  DEFAULT_EXTERIOR_ZONES,
  DEFAULT_FURNITURE_DEFINITIONS,
  DEFAULT_INTERIOR_ZONES,
  DEFAULT_SPATIAL_LAYOUT,
  DEFAULT_ZONE_LABEL_BG_OPACITY,
  DEFAULT_ZONE_LABEL_BORDER_OPACITY,
  getDefaultZoneLabelAnchor,
  resolveFurnitureLayouts,
  resolveMenuZoneLayouts,
  resolveZoneLabelAlpha,
  resolveZoneLabelCoords,
  sanitizeSpatialLayout,
} from '../../utils/cafeLayout';
import {
  clampDecorCoordinates,
  clampDecorScale,
  DECOR_COORD_BOUNDS,
  DECOR_EVENT_PRESETS,
  DECOR_SCALE_BOUNDS,
  DECOR_SCENE_OPTIONS,
  DECOR_SEASON_OPTIONS,
  doesDecorMatchTimeAndSeason,
  findDuplicateCollectionUrls,
  getCollectionItemUsages,
  isDataOrBase64ImageUrl,
  isExplicitlyDisallowedImageExtension,
  isSupportedPixelImageFormatHint,
  makeDecorPlacementId,
  makePixelCollectionId,
  normalizeUrlForDuplicateCheck,
  PIXEL_CATEGORY_LABEL_MAP,
  PIXEL_COLLECTION_CATEGORIES,
  sanitizeDecorEventDate,
  sanitizeDecorEventTag,
  sanitizePixelImageUrl,
} from '../../utils/pixelCollection';
import {PAIRING_CATEGORY_LABELS} from '../../utils/roastingPairing';
import {BackgroundLayer} from '../game/layers/BackgroundLayer';
import {ObjectsLayer} from '../game/layers/ObjectsLayer';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';
import {MediaUrlFieldActions} from './MediaUrlFieldActions';

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(113,61,22,0.12) 25%, transparent 25%), ' +
    'linear-gradient(-45deg, rgba(113,61,22,0.12) 25%, transparent 25%), ' +
    'linear-gradient(45deg, transparent 75%, rgba(113,61,22,0.12) 75%), ' +
    'linear-gradient(-45deg, transparent 75%, rgba(113,61,22,0.12) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

function presetToTimeOfDay(preset: AdminDefaultTimePreset): TimeOfDay {
  return preset === 'dusk' || preset === 'night' ? 'evening' : 'morning';
}

/* -------------------------------------------------------------------------- */
/* REUSABLE PIXEL COLLECTION PICKER MODAL (Used by Guests & Decor Studio)     */
/* -------------------------------------------------------------------------- */

interface PixelCollectionPickerModalProps {
  isOpen: boolean;
  items: PixelCollectionItem[];
  works: WorkItem[];
  title?: string;
  initialCharacterFilter?: string;
  initialWorkFilter?: string;
  initialCategoryFilter?: PixelCollectionCategory | 'all';
  onSelect: (item: PixelCollectionItem) => void;
  onClose: () => void;
}

export const PixelCollectionPickerModal: React.FC<PixelCollectionPickerModalProps> = ({
  isOpen,
  items,
  works,
  title = 'PIXEL COLLECTION에서 도트 이미지 선택',
  initialCharacterFilter = '',
  initialWorkFilter = 'all',
  initialCategoryFilter = 'all',
  onSelect,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PixelCollectionCategory | 'all'>(
    initialCategoryFilter
  );
  const [workFilter, setWorkFilter] = useState<string>(initialWorkFilter || 'all');
  const [characterFilter, setCharacterFilter] = useState<string>(initialCharacterFilter);
  const [includeInactive, setIncludeInactive] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setCategoryFilter(initialCategoryFilter);
    setWorkFilter(initialWorkFilter || 'all');
    setCharacterFilter(initialCharacterFilter);
  }, [isOpen, initialCharacterFilter, initialWorkFilter, initialCategoryFilter]);

  const workTitleById = useMemo(() => {
    const map = new Map<string, string>();
    works.forEach((w) => map.set(w.id, w.title));
    return map;
  }, [works]);

  const distinctCharacters = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.characterName?.trim()) set.add(it.characterName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!includeInactive && item.isActive === false) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (workFilter === '__none__' && item.workId) return false;
      if (workFilter !== 'all' && workFilter !== '__none__' && item.workId !== workFilter) {
        return false;
      }
      if (characterFilter && characterFilter !== 'all') {
        if ((item.characterName ?? '').trim() !== characterFilter) return false;
      }
      if (!q) return true;
      const wTitle = item.workId ? workTitleById.get(item.workId) ?? '' : '';
      return (
        item.name.toLowerCase().includes(q) ||
        (item.characterName ?? '').toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        wTitle.toLowerCase().includes(q)
      );
    });
  }, [
    items,
    includeInactive,
    categoryFilter,
    workFilter,
    characterFilter,
    searchQuery,
    workTitleById,
  ]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] text-[#302019] shadow-2xl dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F8EEDD]">
        <div className="flex items-center justify-between gap-3 border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
          <div>
            <p className="font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
              PIXEL COLLECTION PICKER
            </p>
            <h3 className="text-sm font-bold sm:text-base">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-1.5 text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
            aria-label="선택 창 닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-2 border-b border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs sm:grid-cols-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 opacity-60" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="도트명 · 캐릭터 · 설명 검색"
              className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pr-2.5 pl-8 dark:border-[#4A3226] dark:bg-[#241711]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as PixelCollectionCategory | 'all')
            }
            aria-label="분류 필터"
            className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <option value="all">전체 분류</option>
            {PIXEL_COLLECTION_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>

          <select
            value={workFilter}
            onChange={(e) => setWorkFilter(e.target.value)}
            aria-label="연결 작품 필터"
            className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <option value="all">전체 작품</option>
            <option value="__none__">작품 미지정</option>
            {works.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>

          <select
            value={characterFilter}
            onChange={(e) => setCharacterFilter(e.target.value)}
            aria-label="연결 캐릭터 필터"
            className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <option value="">전체 캐릭터</option>
            {distinctCharacters.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-[#DCC3A3]/70 px-4 py-2 text-[11px] dark:border-[#4A3226]">
          <span>
            표시 중: <strong className="font-mono-tabular">{filteredItems.length}</strong>개
          </span>
          <label className="flex items-center gap-1.5 font-semibold">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="accent-[#713D16]"
            />
            <span>사용 OFF 이미지도 포함</span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {filteredItems.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-8 text-center text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
              <p className="font-semibold">조건에 맞는 도트 이미지가 없습니다.</p>
              <p className="mt-1 opacity-75">
                필터를 초기화하거나 &quot;도트 보관함 · 장식&quot; 메뉴에서 먼저 도트 이미지를 등록해 주세요.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filteredItems.map((item) => {
                const fmt = isSupportedPixelImageFormatHint(item.imageUrl);
                const workTitle = item.workId ? workTitleById.get(item.workId) : undefined;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item)}
                    className={`group flex flex-col overflow-hidden rounded-sm border text-left transition-colors hover:border-[#713D16] dark:hover:border-[#AC7D55] ${
                      item.isActive
                        ? 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                        : 'border-[#8C2B22]/50 bg-[#F3E6D0]/70 opacity-70 dark:bg-[#1B110C]/60'
                    }`}
                  >
                    <div
                      style={CHECKERBOARD_STYLE}
                      className="relative flex h-28 w-full items-center justify-center overflow-hidden border-b border-[#DCC3A3] p-2 dark:border-[#4A3226]"
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="pixel-art max-h-full max-w-full object-contain transition-transform group-hover:scale-105"
                      />
                      <span className="absolute top-1.5 right-1.5 rounded-xs bg-[#1A100C]/80 px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-[#F5DFA4]">
                        {fmt}
                      </span>
                    </div>
                    <div className="space-y-1 p-2.5 text-xs">
                      <p className="truncate font-bold">{item.name}</p>
                      <p className="truncate text-[10px] text-[#713D16] dark:text-[#AC7D55]">
                        {PIXEL_CATEGORY_LABEL_MAP[item.category]}
                        {item.characterName ? ` · ${item.characterName}` : ''}
                      </p>
                      {workTitle && (
                        <p className="truncate text-[10px] opacity-75">{workTitle}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* MAIN SECTION: PIXEL COLLECTION VAULT + CAFÉ DECOR PLACEMENT STUDIO         */
/* -------------------------------------------------------------------------- */

interface AdminPixelCollectionSectionProps {
  items: PixelCollectionItem[];
  decorPlacements: CafeDecorPlacement[];
  guests: CafeGuestCharacter[];
  works: WorkItem[];
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  siteSettings?: SiteSettingsConfig;
  assets: Record<string, AssetSlot>;
  rulesStatus: {
    pixelCollectionReady: boolean;
    cafeDecorReady: boolean;
    cafeGuestsReady: boolean;
  };
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

type PixelSubTab = 'vault' | 'decor' | 'spatial';
type VaultGroupMode = 'all' | 'category' | 'work' | 'character';

function createBlankCollectionItem(nextOrder: number): PixelCollectionItem {
  return {
    id: makePixelCollectionId(),
    name: '',
    imageUrl: '',
    category: 'character',
    workId: '',
    characterName: '',
    description: '',
    adminMemo: '',
    isActive: true,
    sortOrder: nextOrder,
  };
}

export const AdminPixelCollectionSection: React.FC<AdminPixelCollectionSectionProps> = ({
  items,
  decorPlacements,
  guests,
  works,
  brand,
  environment,
  siteSettings,
  assets,
  rulesStatus,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [subTab, setSubTab] = useState<PixelSubTab>('vault');
  const [saving, setSaving] = useState(false);

  // Vault filters & grouping
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PixelCollectionCategory | 'all'>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [groupMode, setGroupMode] = useState<VaultGroupMode>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Lightbox Zoom Preview
  const [previewItem, setPreviewItem] = useState<PixelCollectionItem | null>(null);
  const [previewZoom, setPreviewZoom] = useState<'fit' | 1 | 2 | 3>(2);
  const [previewDims, setPreviewDims] = useState<{w: number; h: number} | null>(null);

  // Vault CRUD form
  const [editingItem, setEditingItem] = useState<PixelCollectionItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);

  // Decor Studio State
  const [decorDraft, setDecorDraft] = useState<CafeDecorPlacement[]>(decorPlacements);
  const [studioScene, setStudioScene] = useState<DecorSceneType>('interior');
  const [studioPreset, setStudioPreset] = useState<AdminDefaultTimePreset>(
    environment.defaultTimePreset ?? 'day'
  );
  const [studioSeason, setStudioSeason] = useState<SeasonType>(
    environment.defaultSeason ?? 'spring'
  );
  const [studioEventTag, setStudioEventTag] = useState<string>(
    siteSettings?.activeEventTag ?? ''
  );
  const [studioDateIso, setStudioDateIso] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [showHiddenDecor, setShowHiddenDecor] = useState(true);
  const [selectedDecorId, setSelectedDecorId] = useState<string>(
    () => decorPlacements[0]?.id ?? ''
  );
  const [hasDecorDraftChanges, setHasDecorDraftChanges] = useState(false);
  const [decorVaultPickerOpen, setDecorVaultPickerOpen] = useState(false);
  const [decorMenuPickerOpen, setDecorMenuPickerOpen] = useState(false);
  const [decorMenuSearch, setDecorMenuSearch] = useState('');

  // Built-in Spatial Layout Studio State (Background / Furniture / Menu Hitboxes)
  const [spatialDraft, setSpatialDraft] = useState<CafeSpatialLayoutConfig>(() =>
    sanitizeSpatialLayout(siteSettings?.spatialLayout)
  );
  const [hasSpatialDraftChanges, setHasSpatialDraftChanges] = useState(false);
  const [spatialScene, setSpatialScene] = useState<DecorSceneType>('interior');
  const [spatialEditTarget, setSpatialEditTarget] = useState<'furniture' | 'zone'>('furniture');
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string>(
    () => DEFAULT_FURNITURE_DEFINITIONS[0]?.id ?? 'furn_counter_full'
  );
  const [selectedZoneId, setSelectedZoneId] = useState<string>('zone-menu');
  const [showZoneOverlayInFurnitureMode, setShowZoneOverlayInFurnitureMode] = useState(true);
  const [linkLabelOpacity, setLinkLabelOpacity] = useState(true);

  // Drag stage state for Decor Studio & Spatial Studio
  const stageRef = useRef<HTMLDivElement | null>(null);
  const spatialStageRef = useRef<HTMLDivElement | null>(null);
  const [draggingDecorId, setDraggingDecorId] = useState<string | null>(null);
  const [draggingSpatialId, setDraggingSpatialId] = useState<string | null>(null);

  // Viewport zoom & pan for precision admin placement (local view state only; zero coordinate mutation)
  const decorStageViewport = usePanZoomViewport({
    minScale: 1,
    maxScale: 3.5,
    zoomStep: 0.25,
    wheelZoomEnabled: true,
    dragPanEnabled: true,
    pinchZoomEnabled: true,
    externalWorldRef: stageRef,
  });

  const spatialStageViewport = usePanZoomViewport({
    minScale: 1,
    maxScale: 3.5,
    zoomStep: 0.25,
    wheelZoomEnabled: true,
    dragPanEnabled: true,
    pinchZoomEnabled: true,
    externalWorldRef: spatialStageRef,
  });
  const dragMetaRef = useRef<{
    decorId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const spatialDragMetaRef = useRef<{
    kind: 'furniture' | 'zone' | 'zone-resize' | 'zone-label';
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    startW?: number;
    startH?: number;
  } | null>(null);

  useEffect(() => {
    setDecorDraft(decorPlacements);
    setHasDecorDraftChanges(false);
    setSelectedDecorId((prev) =>
      prev && decorPlacements.some((d) => d.id === prev)
        ? prev
        : decorPlacements.find((d) => d.scene === studioScene)?.id ??
          decorPlacements[0]?.id ??
          ''
    );
  }, [decorPlacements]);

  useEffect(() => {
    setStudioEventTag(siteSettings?.activeEventTag ?? '');
  }, [siteSettings?.activeEventTag]);

  useEffect(() => {
    setSpatialDraft(sanitizeSpatialLayout(siteSettings?.spatialLayout));
    setHasSpatialDraftChanges(false);
  }, [siteSettings?.spatialLayout]);

  useEffect(() => {
    onDirtyChange(editingItem !== null || hasDecorDraftChanges || hasSpatialDraftChanges);
  }, [editingItem, hasDecorDraftChanges, hasSpatialDraftChanges, onDirtyChange]);

  // Global pointer drag listeners for Decor Stage & Spatial Stage
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      const stageEl = stageRef.current;
      if (meta && e.pointerId === meta.pointerId && stageEl) {
        const rect = stageEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const dxPct = ((e.clientX - meta.startClientX) / rect.width) * 100;
        const dyPct = ((e.clientY - meta.startClientY) / rect.height) * 100;
        const next = clampDecorCoordinates(meta.startX + dxPct, meta.startY + dyPct);

        setDecorDraft((prev) =>
          prev.map((d) => (d.id === meta.decorId ? {...d, x: next.x, y: next.y} : d))
        );
        setHasDecorDraftChanges(true);
        return;
      }

      const spMeta = spatialDragMetaRef.current;
      const spStageEl = spatialStageRef.current;
      if (spMeta && e.pointerId === spMeta.pointerId && spStageEl) {
        const rect = spStageEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const dxPct = ((e.clientX - spMeta.startClientX) / rect.width) * 100;
        const dyPct = ((e.clientY - spMeta.startClientY) / rect.height) * 100;
        const nextX = Math.round(Math.max(0, Math.min(96, spMeta.startX + dxPct)) * 10) / 10;
        const nextY = Math.round(Math.max(0, Math.min(96, spMeta.startY + dyPct)) * 10) / 10;

        if (spMeta.kind === 'furniture') {
          setSpatialDraft((prev) => {
            const resolved = resolveFurnitureLayouts(prev).find((f) => f.id === spMeta.id);
            if (!resolved) return prev;
            const currentOv: BuiltInFurnitureOverride = {
              id: resolved.id,
              x: nextX,
              y: nextY,
              widthPct: resolved.widthPct,
              flipX: resolved.flipX,
              layerOrder: resolved.layerOrder,
              isVisible: resolved.isVisible,
            };
            return {
              ...prev,
              furnitureOverrides: {
                ...prev.furnitureOverrides,
                [spMeta.id]: currentOv,
              },
            };
          });
        } else if (spMeta.kind === 'zone-resize') {
          const nextW =
            Math.round(Math.max(2, Math.min(60, (spMeta.startW ?? 10) + dxPct)) * 10) / 10;
          const nextH =
            Math.round(Math.max(3, Math.min(60, (spMeta.startH ?? 10) + dyPct)) * 10) / 10;
          setSpatialDraft((prev) => {
            const resolved = resolveMenuZoneLayouts(spatialScene, prev).find(
              (z) => z.id === spMeta.id
            );
            if (!resolved) return prev;
            const currentOv: MenuZoneOverride = {
              id: resolved.id,
              leftPct: resolved.leftPct,
              topPct: resolved.topPct,
              widthPct: nextW,
              heightPct: nextH,
              isVisible: resolved.isVisible,
              labelAnchor: resolved.labelAnchor,
              labelOffsetX: resolved.labelOffsetX,
              labelOffsetY: resolved.labelOffsetY,
              showLabel: resolved.showLabel,
            };
            return {
              ...prev,
              zoneOverrides: {
                ...prev.zoneOverrides,
                [spMeta.id]: currentOv,
              },
            };
          });
        } else if (spMeta.kind === 'zone-label') {
          const nextOffX = Math.round(Math.max(-80, Math.min(80, spMeta.startX + dxPct)) * 10) / 10;
          const nextOffY = Math.round(Math.max(-80, Math.min(80, spMeta.startY + dyPct)) * 10) / 10;
          setSpatialDraft((prev) => {
            const resolved = resolveMenuZoneLayouts(spatialScene, prev).find(
              (z) => z.id === spMeta.id
            );
            if (!resolved) return prev;
            const currentOv: MenuZoneOverride = {
              id: resolved.id,
              leftPct: resolved.leftPct,
              topPct: resolved.topPct,
              widthPct: resolved.widthPct,
              heightPct: resolved.heightPct,
              isVisible: resolved.isVisible,
              labelAnchor: resolved.labelAnchor,
              labelOffsetX: nextOffX,
              labelOffsetY: nextOffY,
              showLabel: resolved.showLabel,
            };
            return {
              ...prev,
              zoneOverrides: {
                ...prev.zoneOverrides,
                [spMeta.id]: currentOv,
              },
            };
          });
        } else {
          setSpatialDraft((prev) => {
            const resolved = resolveMenuZoneLayouts(spatialScene, prev).find(
              (z) => z.id === spMeta.id
            );
            if (!resolved) return prev;
            const currentOv: MenuZoneOverride = {
              id: resolved.id,
              leftPct: nextX,
              topPct: nextY,
              widthPct: resolved.widthPct,
              heightPct: resolved.heightPct,
              isVisible: resolved.isVisible,
              labelAnchor: resolved.labelAnchor,
              labelOffsetX: resolved.labelOffsetX,
              labelOffsetY: resolved.labelOffsetY,
              showLabel: resolved.showLabel,
            };
            return {
              ...prev,
              zoneOverrides: {
                ...prev.zoneOverrides,
                [spMeta.id]: currentOv,
              },
            };
          });
        }
        setHasSpatialDraftChanges(true);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (meta && e.pointerId === meta.pointerId) {
        dragMetaRef.current = null;
        setDraggingDecorId(null);
      }
      const spMeta = spatialDragMetaRef.current;
      if (spMeta && e.pointerId === spMeta.pointerId) {
        spatialDragMetaRef.current = null;
        setDraggingSpatialId(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [spatialScene]);

  const workTitleById = useMemo(() => {
    const map = new Map<string, string>();
    works.forEach((w) => map.set(w.id, w.title));
    return map;
  }, [works]);

  const workCodeById = useMemo(() => {
    const map = new Map<string, string>();
    works.forEach((w) => map.set(w.id, w.code));
    return map;
  }, [works]);

  const pairingMenusWithImages = useMemo(
    () => (siteSettings?.pairingMenuCatalog ?? []).filter((m) => Boolean((m.imageUrl ?? '').trim())),
    [siteSettings?.pairingMenuCatalog]
  );

  const linkedWorksByPairingMenuId = useMemo(() => {
    const map = new Map<string, WorkItem[]>();
    works.forEach((w) => {
      if (w.pairingDrinkMode === 'catalog' && w.pairingDrinkId) {
        const list = map.get(w.pairingDrinkId) ?? [];
        if (!list.some((x) => x.id === w.id)) list.push(w);
        map.set(w.pairingDrinkId, list);
      }
      if (w.pairingDessertMode === 'catalog' && w.pairingDessertId) {
        const list = map.get(w.pairingDessertId) ?? [];
        if (!list.some((x) => x.id === w.id)) list.push(w);
        map.set(w.pairingDessertId, list);
      }
    });
    return map;
  }, [works]);

  const filteredPairingMenusForDecor = useMemo(() => {
    const q = decorMenuSearch.trim().toLowerCase();
    if (!q) return pairingMenusWithImages;
    return pairingMenusWithImages.filter((m) => {
      const catLabel = PAIRING_CATEGORY_LABELS[m.category] ?? '';
      const linkedTitles = (linkedWorksByPairingMenuId.get(m.id) ?? [])
        .map((w) => w.title)
        .join(' ');
      return (
        m.name.toLowerCase().includes(q) ||
        (m.englishName ?? '').toLowerCase().includes(q) ||
        catLabel.toLowerCase().includes(q) ||
        linkedTitles.toLowerCase().includes(q)
      );
    });
  }, [pairingMenusWithImages, decorMenuSearch, linkedWorksByPairingMenuId]);

  const knownCharacterNames = useMemo(() => {
    const set = new Set<string>();
    guests.forEach((g) => {
      if (g.name.trim()) set.add(g.name.trim());
    });
    items.forEach((it) => {
      if (it.characterName?.trim()) set.add(it.characterName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [guests, items]);

  // Usage map per PixelCollectionItem id
  const usageByItemId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getCollectionItemUsages>>();
    const pairingMenus = siteSettings?.pairingMenuCatalog ?? [];
    items.forEach((item) => {
      map.set(item.id, getCollectionItemUsages(item, guests, decorDraft, pairingMenus, works));
    });
    return map;
  }, [items, guests, decorDraft, siteSettings?.pairingMenuCatalog, works]);

  const filteredVaultItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (activeFilter === 'active' && !item.isActive) return false;
      if (activeFilter === 'inactive' && item.isActive) return false;
      if (!q) return true;
      const workTitle = item.workId ? workTitleById.get(item.workId) ?? '' : '';
      const workCode = item.workId ? workCodeById.get(item.workId) ?? '' : '';
      const categoryLabel = PIXEL_CATEGORY_LABEL_MAP[item.category] ?? '';
      return (
        item.name.toLowerCase().includes(q) ||
        (item.characterName ?? '').toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.adminMemo.toLowerCase().includes(q) ||
        item.imageUrl.toLowerCase().includes(q) ||
        workTitle.toLowerCase().includes(q) ||
        workCode.toLowerCase().includes(q) ||
        categoryLabel.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, categoryFilter, activeFilter, searchQuery, workTitleById, workCodeById]);

  const groupedVaultSections = useMemo(() => {
    if (groupMode === 'all') {
      return [{key: '__all__', label: `전체 도트 보관함`, items: filteredVaultItems}];
    }
    if (groupMode === 'category') {
      const catGroups = new Map<
        string,
        {key: string; label: string; sortWeight: number; items: PixelCollectionItem[]}
      >();
      filteredVaultItems.forEach((item) => {
        const catIndex = PIXEL_COLLECTION_CATEGORIES.findIndex(
          (c) => c.value === item.category
        );
        const key = `cat:${item.category}`;
        const label = PIXEL_CATEGORY_LABEL_MAP[item.category] ?? item.category;
        if (!catGroups.has(key)) {
          catGroups.set(key, {
            key,
            label,
            sortWeight: catIndex >= 0 ? catIndex : 999,
            items: [],
          });
        }
        catGroups.get(key)!.items.push(item);
      });
      return Array.from(catGroups.values())
        .sort((a, b) => a.sortWeight - b.sortWeight || a.label.localeCompare(b.label, 'ko'))
        .map(({key, label, items: list}) => ({key, label, items: list}));
    }

    const groups = new Map<string, {key: string; label: string; items: PixelCollectionItem[]}>();
    filteredVaultItems.forEach((item) => {
      let key = '';
      let label = '';
      if (groupMode === 'work') {
        key = item.workId ? `work:${item.workId}` : 'work:__none__';
        label = item.workId
          ? workTitleById.get(item.workId) || item.workId
          : '연결 작품 미지정';
      } else {
        const ch = item.characterName?.trim();
        key = ch ? `char:${ch}` : 'char:__none__';
        label = ch || '연결 캐릭터 미지정 (사물/장식)';
      }
      if (!groups.has(key)) {
        groups.set(key, {key, label, items: []});
      }
      groups.get(key)!.items.push(item);
    });
    return Array.from(groups.values()).sort((a, b) => {
      if (a.key.endsWith('__none__')) return 1;
      if (b.key.endsWith('__none__')) return -1;
      return a.label.localeCompare(b.label, 'ko');
    });
  }, [filteredVaultItems, groupMode, workTitleById]);

  const handleExpandAllVaultGroups = () => {
    setCollapsedGroups({});
  };

  const handleCollapseAllVaultGroups = () => {
    const next: Record<string, boolean> = {};
    groupedVaultSections.forEach((group) => {
      if (group.key !== '__all__') next[group.key] = true;
    });
    setCollapsedGroups(next);
  };

  // Duplicate URL matches in the active editing form
  const duplicateUrlMatches = useMemo(() => {
    if (!editingItem) return [];
    return findDuplicateCollectionUrls(
      items,
      editingItem.imageUrl,
      isNewItem ? undefined : editingItem.id
    );
  }, [editingItem, items, isNewItem]);

  /* ------------------------------------------------------------------------ */
  /* VAULT CRUD HANDLERS                                                      */
  /* ------------------------------------------------------------------------ */

  const startNewAsset = () => {
    setIsNewItem(true);
    setEditingItem(createBlankCollectionItem(items.length + 1));
  };

  const startEditAsset = (item: PixelCollectionItem) => {
    setIsNewItem(false);
    setEditingItem({...item});
  };

  const handleDuplicateAsset = (item: PixelCollectionItem) => {
    setIsNewItem(true);
    setEditingItem({
      ...item,
      id: makePixelCollectionId(),
      name: `${item.name} (복제)`,
      sortOrder: items.length + 1,
    });
    onToast(
      'info',
      '동일한 정보로 복제 초안을 열었습니다. 새 포즈·변형 이미지 URL을 입력해 저장하세요.'
    );
  };

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      onToast('success', '이미지 URL을 클립보드에 복사했습니다.');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      onToast('error', '클립보드 복사에 실패했습니다.');
    }
  };

  const commitSaveAsset = async (itemToSave: PixelCollectionItem) => {
    setSaving(true);
    try {
      await firestoreService.savePixelCollectionItem(itemToSave, isNewItem);
      setEditingItem(null);
      await onReload();
      onToast(
        'success',
        isNewItem
          ? `"${itemToSave.name}" 도트 이미지를 보관함에 등록했습니다.`
          : `"${itemToSave.name}" 도트 이미지를 수정했습니다.`
      );
    } catch (err) {
      onToast('error', `도트 이미지 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAssetForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const cleanName = editingItem.name.trim();
    if (!cleanName) {
      onToast('error', '도트 이름을 입력해 주세요.');
      return;
    }
    const rawUrl = editingItem.imageUrl.trim();
    if (!rawUrl) {
      onToast('error', '이미지 URL을 입력해 주세요. (PNG, GIF, WebP URL)');
      return;
    }
    if (isDataOrBase64ImageUrl(rawUrl)) {
      onToast(
        'error',
        'Base64(data:) 이미지는 Firestore에 저장할 수 없습니다. 외부 CDN/R2/GitHub Raw 또는 / 경로 URL을 사용해 주세요.'
      );
      return;
    }
    if (isExplicitlyDisallowedImageExtension(rawUrl)) {
      onToast('error', 'PNG, GIF, WebP 이미지 URL만 등록할 수 있습니다.');
      return;
    }
    const safeUrl = sanitizePixelImageUrl(rawUrl);
    if (!safeUrl) {
      onToast('error', '이미지 URL은 https://, http:// 또는 / 경로만 허용됩니다.');
      return;
    }

    const prepared: PixelCollectionItem = {
      ...editingItem,
      name: cleanName,
      imageUrl: safeUrl,
    };

    if (duplicateUrlMatches.length > 0) {
      const existingNames = duplicateUrlMatches.map((m) => `"${m.name}"`).join(', ');
      onRequestConfirm({
        title: '동일한 이미지 URL 중복 등록 확인',
        description: `입력하신 이미지 URL이 이미 보관함 항목(${existingNames})에 등록되어 있습니다. 같은 이미지를 중복 등록하시겠습니까?`,
        confirmLabel: '그래도 중복 등록',
        onConfirm: () => {
          void commitSaveAsset(prepared);
        },
      });
      return;
    }

    await commitSaveAsset(prepared);
  };

  const handleToggleAssetActive = async (item: PixelCollectionItem) => {
    setSaving(true);
    try {
      await firestoreService.savePixelCollectionItem(
        {...item, isActive: !item.isActive},
        false
      );
      await onReload();
      onToast(
        'success',
        `"${item.name}" 사용 여부를 ${!item.isActive ? 'ON' : 'OFF'}으로 변경했습니다.`
      );
    } catch (err) {
      onToast('error', `상태 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAsset = (item: PixelCollectionItem) => {
    const usage = usageByItemId.get(item.id);
    const hasUsage = usage && usage.totalCount > 0;
    const usageDetails: string[] = [];
    if (usage?.guestNames.length) {
      usageDetails.push(`손님 캐릭터: ${usage.guestNames.join(', ')}`);
    }
    if (usage?.decorLocations.length) {
      usageDetails.push(
        `카페 장식: ${usage.decorLocations
          .map((d) => `[${d.scene === 'exterior' ? '실외' : '실내'}] ${d.name}`)
          .join(', ')}`
      );
    }
    if (usage?.pairingMenuNames.length) {
      usageDetails.push(`페어링 메뉴: ${usage.pairingMenuNames.join(', ')}`);
    }
    if (usage?.workPairingTitles.length) {
      usageDetails.push(`작품 페어링: ${usage.workPairingTitles.join(', ')}`);
    }

    onRequestConfirm({
      title: hasUsage ? '사용 중인 도트 이미지 삭제 경고' : '도트 이미지 삭제 확인',
      description: hasUsage
        ? `"${item.name}" 이미지는 현재 사용 중입니다(${usageDetails.join(' / ')}). 보관함에서 삭제하더라도 기존 배치/캐릭터의 이미지 URL 스냅샷은 즉시 깨지지 않지만, 보관함 관리 및 재선택에서는 제거됩니다. 계속 삭제하시겠습니까?`
        : `"${item.name}" 도트 이미지를 PIXEL COLLECTION 보관함에서 삭제하시겠습니까?`,
      confirmLabel: '보관함에서 삭제',
      danger: true,
      onConfirm: async () => {
        try {
          await firestoreService.deletePixelCollectionItem(item.id, item.name);
          if (editingItem?.id === item.id) {
            setEditingItem(null);
          }
          await onReload();
          onToast('success', `"${item.name}" 이미지를 보관함에서 삭제했습니다.`);
        } catch (err) {
          onToast('error', `삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  /* ------------------------------------------------------------------------ */
  /* DECOR PLACEMENT STUDIO HANDLERS                                          */
  /* ------------------------------------------------------------------------ */

  const selectedDecor = useMemo(
    () => decorDraft.find((d) => d.id === selectedDecorId) ?? null,
    [decorDraft, selectedDecorId]
  );

  const stageDecorItems = useMemo(() => {
    const previewTimeOfDay = presetToTimeOfDay(studioPreset);
    return decorDraft
      .filter((d) => {
        if (d.scene !== studioScene) return false;
        if (!showHiddenDecor && !d.isVisible) return false;
        return doesDecorMatchTimeAndSeason(
          d,
          studioPreset,
          previewTimeOfDay,
          studioSeason,
          studioEventTag,
          studioDateIso
        );
      })
      .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);
  }, [
    decorDraft,
    studioScene,
    showHiddenDecor,
    studioPreset,
    studioSeason,
    studioEventTag,
    studioDateIso,
  ]);

  // Spatial Studio derived state
  const resolvedSpatialFurniture = useMemo(
    () => resolveFurnitureLayouts(spatialDraft),
    [spatialDraft]
  );

  const resolvedSpatialZones = useMemo(
    () => resolveMenuZoneLayouts(spatialScene, spatialDraft),
    [spatialScene, spatialDraft]
  );

  const zoneLabelAlpha = useMemo(
    () => resolveZoneLabelAlpha(spatialDraft),
    [spatialDraft]
  );

  const updateZoneLabelOpacity = (
    target: 'bg' | 'border' | 'both',
    valuePct: number
  ) => {
    const clamped = Math.max(0, Math.min(100, Math.round(valuePct)));
    setSpatialDraft((prev) => ({
      ...prev,
      zoneLabelBgOpacity:
        target === 'bg' || target === 'both' || linkLabelOpacity
          ? clamped
          : resolveZoneLabelAlpha(prev).bgOpacityPct,
      zoneLabelBorderOpacity:
        target === 'border' || target === 'both' || linkLabelOpacity
          ? clamped
          : resolveZoneLabelAlpha(prev).borderOpacityPct,
    }));
    setHasSpatialDraftChanges(true);
  };

  const selectedFurniture = useMemo(
    () =>
      resolvedSpatialFurniture.find((f) => f.id === selectedFurnitureId) ??
      resolvedSpatialFurniture[0] ??
      null,
    [resolvedSpatialFurniture, selectedFurnitureId]
  );

  const selectedZone = useMemo(
    () =>
      resolvedSpatialZones.find((z) => z.id === selectedZoneId) ??
      resolvedSpatialZones[0] ??
      null,
    [resolvedSpatialZones, selectedZoneId]
  );

  const spatialStageDecorPreview = useMemo(() => {
    const previewTimeOfDay = presetToTimeOfDay(studioPreset);
    return decorDraft
      .filter((d) => {
        if (d.isVisible === false || !d.imageUrl) return false;
        if (d.scene !== spatialScene) return false;
        return doesDecorMatchTimeAndSeason(
          d,
          studioPreset,
          previewTimeOfDay,
          studioSeason,
          siteSettings?.activeEventTag,
          studioDateIso
        );
      })
      .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);
  }, [
    decorDraft,
    spatialScene,
    studioPreset,
    studioSeason,
    siteSettings?.activeEventTag,
    studioDateIso,
  ]);

  const updateFurnitureOverride = (
    furnitureId: string,
    patch: Partial<BuiltInFurnitureOverride>
  ) => {
    setSpatialDraft((prev) => {
      const current = resolveFurnitureLayouts(prev).find((f) => f.id === furnitureId);
      if (!current) return prev;
      const nextOv: BuiltInFurnitureOverride = {
        id: furnitureId,
        x: patch.x ?? current.x,
        y: patch.y ?? current.y,
        widthPct: patch.widthPct ?? current.widthPct,
        flipX: patch.flipX !== undefined ? patch.flipX : current.flipX,
        layerOrder: patch.layerOrder ?? current.layerOrder,
        isVisible: patch.isVisible !== undefined ? patch.isVisible : current.isVisible,
      };
      return {
        ...prev,
        furnitureOverrides: {
          ...prev.furnitureOverrides,
          [furnitureId]: nextOv,
        },
      };
    });
    setHasSpatialDraftChanges(true);
  };

  const resetSingleFurniture = (furnitureId: string) => {
    setSpatialDraft((prev) => {
      const nextOverrides = {...prev.furnitureOverrides};
      delete nextOverrides[furnitureId];
      return {
        ...prev,
        furnitureOverrides: nextOverrides,
      };
    });
    setHasSpatialDraftChanges(true);
  };

  const updateZoneOverride = (zoneId: string, patch: Partial<MenuZoneOverride>) => {
    setSpatialDraft((prev) => {
      const current = resolveMenuZoneLayouts(spatialScene, prev).find((z) => z.id === zoneId);
      if (!current) return prev;
      const nextOv: MenuZoneOverride = {
        id: zoneId,
        leftPct: patch.leftPct ?? current.leftPct,
        topPct: patch.topPct ?? current.topPct,
        widthPct: patch.widthPct ?? current.widthPct,
        heightPct: patch.heightPct ?? current.heightPct,
        isVisible: patch.isVisible !== undefined ? patch.isVisible : current.isVisible,
        labelAnchor: patch.labelAnchor ?? current.labelAnchor,
        labelOffsetX:
          patch.labelOffsetX !== undefined ? patch.labelOffsetX : current.labelOffsetX,
        labelOffsetY:
          patch.labelOffsetY !== undefined ? patch.labelOffsetY : current.labelOffsetY,
        showLabel: patch.showLabel !== undefined ? patch.showLabel : current.showLabel,
      };
      return {
        ...prev,
        zoneOverrides: {
          ...prev.zoneOverrides,
          [zoneId]: nextOv,
        },
      };
    });
    setHasSpatialDraftChanges(true);
  };

  const resetSingleZone = (zoneId: string) => {
    setSpatialDraft((prev) => {
      const nextOverrides = {...prev.zoneOverrides};
      delete nextOverrides[zoneId];
      return {
        ...prev,
        zoneOverrides: nextOverrides,
      };
    });
    setHasSpatialDraftChanges(true);
  };

  const handleSaveSpatialLayout = async () => {
    const prevSaved = sanitizeSpatialLayout(siteSettings?.spatialLayout);
    setSaving(true);
    try {
      const sanitized = sanitizeSpatialLayout(spatialDraft);
      await firestoreService.savePublicConfig(
        'site_settings',
        {spatialLayout: sanitized} as unknown as Record<string, unknown>,
        '카페 기본 배경·가구·메뉴 영역 배치 저장'
      );
      setHasSpatialDraftChanges(false);
      await onReload();
      onToast('success', '카페 기본 배경 · 가구 · 메뉴 영역 배치가 저장되었습니다.');
    } catch (err) {
      setSpatialDraft(prevSaved);
      onToast('error', `공간 배치 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const currentSceneAllDecor = useMemo(
    () =>
      decorDraft
        .filter((d) => d.scene === studioScene)
        .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder),
    [decorDraft, studioScene]
  );

  const updateSelectedDecorDraft = (patch: Partial<CafeDecorPlacement>) => {
    if (!selectedDecorId) return;
    setDecorDraft((prev) =>
      prev.map((d) => (d.id === selectedDecorId ? {...d, ...patch} : d))
    );
    setHasDecorDraftChanges(true);
  };

  const pickPrimaryLinkedWorkId = (menuId: string): string | undefined => {
    const list = linkedWorksByPairingMenuId.get(menuId) ?? [];
    if (list.length === 0) return undefined;
    return (list.find((w) => w.isPublic !== false) ?? list[0])?.id;
  };

  const persistNewDecorPlacement = async (newDecor: CafeDecorPlacement) => {
    const prevDraft = decorDraft;
    setDecorDraft((prev) => [...prev, newDecor]);
    setSelectedDecorId(newDecor.id);

    setSaving(true);
    try {
      await firestoreService.saveCafeDecorPlacement(newDecor, true);
      setHasDecorDraftChanges(false);
      await onReload();
      onToast(
        'success',
        `"${newDecor.name}" 장식을 ${studioScene === 'exterior' ? '실외' : '실내'} 무대에 배치했습니다.`
      );
    } catch (err) {
      setDecorDraft(prevDraft);
      onToast('error', `장식 배치 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddAssetToDecorStage = async (asset: PixelCollectionItem) => {
    setDecorVaultPickerOpen(false);
    const sameSceneCount = decorDraft.filter((d) => d.scene === studioScene).length;
    const offsetX = Math.min(86, 20 + ((sameSceneCount * 9) % 62));
    const offsetY = studioScene === 'exterior' ? 76 : 68;
    const assetNorm = normalizeUrlForDuplicateCheck(asset.imageUrl);
    const matchedMenu = assetNorm
      ? pairingMenusWithImages.find(
          (m) => normalizeUrlForDuplicateCheck(m.imageUrl ?? '') === assetNorm
        )
      : undefined;
    const autoWorkId =
      asset.workId || (matchedMenu ? pickPrimaryLinkedWorkId(matchedMenu.id) : undefined);

    const newDecor: CafeDecorPlacement = {
      id: makeDecorPlacementId(),
      collectionItemId: asset.id,
      ...(matchedMenu ? {pairingMenuId: matchedMenu.id} : {}),
      ...(autoWorkId ? {workId: autoWorkId} : {}),
      name: asset.name,
      imageUrl: asset.imageUrl,
      scene: studioScene,
      x: offsetX,
      y: offsetY,
      scale: 1,
      flipX: false,
      layerOrder: Math.min(99, 10 + sameSceneCount),
      timeSlot: 'all',
      season: 'all',
      isVisible: true,
      sortOrder: decorDraft.length + 1,
    };

    await persistNewDecorPlacement(newDecor);
  };

  const handleAddMenuToDecorStage = async (menu: PairingMenuItem) => {
    setDecorMenuPickerOpen(false);
    const cleanUrl = sanitizePixelImageUrl(menu.imageUrl ?? '');
    if (!cleanUrl) {
      onToast('error', '유효한 이미지 URL이 등록된 메뉴만 배치할 수 있습니다.');
      return;
    }
    const sameSceneCount = decorDraft.filter((d) => d.scene === studioScene).length;
    const offsetX = Math.min(86, 20 + ((sameSceneCount * 9) % 62));
    const offsetY = studioScene === 'exterior' ? 76 : 68;
    const menuNorm = normalizeUrlForDuplicateCheck(cleanUrl);
    const matchedVaultItem = menuNorm
      ? items.find((it) => normalizeUrlForDuplicateCheck(it.imageUrl) === menuNorm)
      : undefined;
    const autoWorkId = pickPrimaryLinkedWorkId(menu.id) ?? matchedVaultItem?.workId;

    const newDecor: CafeDecorPlacement = {
      id: makeDecorPlacementId(),
      ...(matchedVaultItem ? {collectionItemId: matchedVaultItem.id} : {}),
      pairingMenuId: menu.id,
      ...(autoWorkId ? {workId: autoWorkId} : {}),
      name: menu.name,
      imageUrl: cleanUrl,
      scene: studioScene,
      x: offsetX,
      y: offsetY,
      scale: 1,
      flipX: false,
      layerOrder: Math.min(99, 10 + sameSceneCount),
      timeSlot: 'all',
      season: 'all',
      isVisible: true,
      sortOrder: decorDraft.length + 1,
    };

    await persistNewDecorPlacement(newDecor);
  };

  const handleSaveDecorBatch = async () => {
    const prevSaved = decorPlacements;
    setSaving(true);
    try {
      await firestoreService.saveCafeDecorBatch(
        decorDraft,
        `카페 장식 배치 저장 (${decorDraft.length}건)`
      );
      setHasDecorDraftChanges(false);
      await onReload();
      onToast('success', '카페 장식 배치 상태를 저장했습니다.');
    } catch (err) {
      setDecorDraft(prevSaved);
      onToast('error', `장식 배치 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDecorVisibility = async (decor: CafeDecorPlacement) => {
    const prevDraft = decorDraft;
    const nextDecor = {...decor, isVisible: !decor.isVisible};
    setDecorDraft((prev) => prev.map((d) => (d.id === decor.id ? nextDecor : d)));
    setSaving(true);
    try {
      await firestoreService.saveCafeDecorPlacement(nextDecor, false);
      await onReload();
      onToast(
        'success',
        `"${decor.name}" 장식을 ${nextDecor.isVisible ? '표시 ON' : '숨김 OFF'}으로 변경했습니다.`
      );
    } catch (err) {
      setDecorDraft(prevDraft);
      onToast('error', `장식 표시 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDecorPlacement = (decor: CafeDecorPlacement) => {
    onRequestConfirm({
      title: '카페 장식 배치 제거',
      description: `"${decor.name}" 장식 배치를 카페 무대에서 제거하시겠습니까? (PIXEL COLLECTION 보관함의 원본 이미지는 삭제되지 않습니다.)`,
      confirmLabel: '배치만 제거',
      danger: true,
      onConfirm: async () => {
        const prevDraft = decorDraft;
        setDecorDraft((prev) => prev.filter((d) => d.id !== decor.id));
        if (selectedDecorId === decor.id) {
          setSelectedDecorId('');
        }
        try {
          await firestoreService.deleteCafeDecorPlacement(decor.id, decor.name);
          await onReload();
          onToast('success', `"${decor.name}" 배치를 제거했습니다. (원본 도트는 보존됨)`);
        } catch (err) {
          setDecorDraft(prevDraft);
          onToast('error', `배치 제거 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  const previewTimeOfDay = presetToTimeOfDay(studioPreset);

  return (
    <div className="space-y-6">
      {/* Header + Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            P3-2 PIXEL COLLECTION · ADMIN VAULT &amp; CAFÉ DECOR
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            도트 이미지 보관함 ({items.length}개) · 카페 장식 배치 ({decorDraft.length}곳)
          </h2>
          <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
            PNG · GIF · WebP URL만 저장합니다(Base64 저장 금지). 보관함 데이터는 방문자에게 노출되지 않습니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-0.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
            <button
              type="button"
              onClick={() => setSubTab('vault')}
              className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 font-semibold ${
                subTab === 'vault'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>도트 이미지 보관함</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('decor')}
              className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 font-semibold ${
                subTab === 'decor'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>카페 장식 배치 (계절·이벤트)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('spatial')}
              className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 font-semibold ${
                subTab === 'spatial'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>기본 배경 · 가구 · 메뉴 배치</span>
            </button>
          </div>

          {subTab === 'vault' && (
            <button
              type="button"
              onClick={startNewAsset}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 도트 등록</span>
            </button>
          )}
          {subTab === 'decor' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDecorMenuSearch('');
                  setDecorMenuPickerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#EFE0C6] px-3.5 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#E7D1AE] dark:border-[#AC7D55] dark:bg-[#332118] dark:text-[#F5DFA4]"
              >
                <Coffee className="h-3.5 w-3.5" />
                <span>페어링 메뉴에서 추가</span>
              </button>
              <button
                type="button"
                onClick={() => setDecorVaultPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>보관함에서 장식 추가</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Rules Pending Notice Banner (if firestore.rules has not been updated yet) */}
      {(!rulesStatus.pixelCollectionReady || !rulesStatus.cafeDecorReady) && (
        <div className="flex items-start gap-2.5 rounded-sm border-2 border-[#B4463C] bg-[#B4463C]/10 p-4 text-xs leading-relaxed text-[#7A1F18] dark:text-[#F4ACA4]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-bold">Firestore 보안 규칙 반영 필요</p>
            <p className="mt-0.5">
              현재 Firestore 규칙에{' '}
              {!rulesStatus.pixelCollectionReady && <code>pixel_collection</code>}
              {!rulesStatus.pixelCollectionReady && !rulesStatus.cafeDecorReady && ', '}
              {!rulesStatus.cafeDecorReady && <code>cafe_decor</code>} 컬렉션 규칙이 아직 반영되지 않아 읽기/쓰기가 차단될 수 있습니다. 보고된 규칙 수정안을 Firebase Console에 적용해 주세요.
            </p>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 1: PIXEL COLLECTION VAULT                                    */}
      {/* ==================================================================== */}
      {subTab === 'vault' && (
        <div className="space-y-5">
          {/* Add / Edit Asset Form */}
          {editingItem && (
            <form
              onSubmit={handleSubmitAssetForm}
              className="space-y-4 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-5 text-xs dark:border-[#AC7D55] dark:bg-[#1B110C]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
                <h3 className="text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                  {isNewItem
                    ? '새 도트 이미지 등록'
                    : `도트 이미지 수정: ${editingItem.name}`}
                </h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm bg-[#713D16] px-4 py-1.5 font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                  >
                    {saving ? '저장 중...' : '보관함에 저장'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold">도트 이름 *</label>
                  <input
                    type="text"
                    required
                    value={editingItem.name}
                    onChange={(e) =>
                      setEditingItem({...editingItem, name: e.target.value})
                    }
                    placeholder="예: 루카스 - 커피 마시는 포즈"
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>

                <div>
                  <label className="block font-semibold">분류 *</label>
                  <select
                    value={editingItem.category}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        category: e.target.value as PixelCollectionCategory,
                      })
                    }
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    {PIXEL_COLLECTION_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <label className="flex w-full items-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 font-semibold dark:border-[#4A3226] dark:bg-[#241711]">
                    <input
                      type="checkbox"
                      checked={editingItem.isActive}
                      onChange={(e) =>
                        setEditingItem({...editingItem, isActive: e.target.checked})
                      }
                      className="accent-[#713D16]"
                    />
                    <span>사용 여부 ON (선택기에서 노출)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold">연결 작품 (선택)</label>
                  <select
                    value={editingItem.workId ?? ''}
                    onChange={(e) =>
                      setEditingItem({...editingItem, workId: e.target.value})
                    }
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    <option value="">연결 작품 없음</option>
                    {works.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title} ({w.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold">연결 캐릭터 이름 (선택)</label>
                  <input
                    type="text"
                    list="pixel-collection-char-list"
                    value={editingItem.characterName ?? ''}
                    onChange={(e) =>
                      setEditingItem({...editingItem, characterName: e.target.value})
                    }
                    placeholder="예: 루카스 / 로렌조 / 비둘기"
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                  <datalist id="pixel-collection-char-list">
                    {knownCharacterNames.map((ch) => (
                      <option key={ch} value={ch} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* URL Input + Transparent Checkerboard Preview */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="space-y-1.5 sm:col-span-9">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className="block font-semibold">
                      이미지 URL * (PNG · GIF · WebP 지원 · Base64 저장 금지)
                    </label>
                    <MediaUrlFieldActions
                      compact
                      category="dots"
                      hint={editingItem.name || 'dot'}
                      onToast={onToast}
                      onSelect={(item) => {
                        setEditingItem((prev) =>
                          prev ? {...prev, imageUrl: item.url} : prev
                        );
                      }}
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={editingItem.imageUrl}
                    onChange={(e) =>
                      setEditingItem({...editingItem, imageUrl: e.target.value})
                    }
                    placeholder="https://... 또는 /assets/pixels/example.png"
                    className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                  {isDataOrBase64ImageUrl(editingItem.imageUrl) && (
                    <p className="font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                      Base64(`data:`) 이미지는 저장할 수 없습니다. 외부 URL 또는 `/` 경로만 입력해 주세요.
                    </p>
                  )}
                  {isExplicitlyDisallowedImageExtension(editingItem.imageUrl) && (
                    <p className="font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                      PNG, GIF, WebP 형식의 이미지 URL만 지원합니다.
                    </p>
                  )}
                  {duplicateUrlMatches.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[#D97706] bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E] dark:border-[#D97706]/70 dark:bg-[#3B2611] dark:text-[#FDE68A]">
                      <span>
                        동일 URL이 이미{' '}
                        <strong>
                          {duplicateUrlMatches.map((m) => m.name).join(', ')}
                        </strong>
                        에 등록되어 있습니다.
                      </span>
                      <button
                        type="button"
                        onClick={() => startEditAsset(duplicateUrlMatches[0])}
                        className="underline font-bold"
                      >
                        기존 항목 열기
                      </button>
                    </div>
                  )}
                </div>

                <div
                  style={CHECKERBOARD_STYLE}
                  className="flex h-24 items-center justify-center rounded-sm border border-[#DCC3A3] p-2 sm:col-span-3 dark:border-[#4A3226]"
                >
                  {sanitizePixelImageUrl(editingItem.imageUrl) ? (
                    <img
                      src={sanitizePixelImageUrl(editingItem.imageUrl)}
                      alt="투명 배경 미리보기"
                      referrerPolicy="no-referrer"
                      className="pixel-art max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] opacity-65">투명 배경 미리보기</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold">설명 (선택)</label>
                  <textarea
                    rows={2}
                    value={editingItem.description}
                    onChange={(e) =>
                      setEditingItem({...editingItem, description: e.target.value})
                    }
                    placeholder="도트 포즈, 의상, 크기 특성 등"
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
                <div>
                  <label className="block font-semibold">
                    관리자 메모 (방문자 비공개 전용)
                  </label>
                  <textarea
                    rows={2}
                    value={editingItem.adminMemo}
                    onChange={(e) =>
                      setEditingItem({...editingItem, adminMemo: e.target.value})
                    }
                    placeholder="작업 출처, 라이선스, 향후 배치 계획 등"
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2 dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
              </div>
            </form>
          )}

          {/* Search, Category Filter, Status Filter & Group Mode */}
          <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 opacity-60" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="도트 이름, 분류, 연결 작품명, 캐릭터, URL 검색..."
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pr-8 pl-8 dark:border-[#4A3226] dark:bg-[#241711]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="검색어 지우기"
                    className="absolute top-2 right-2 opacity-60 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="md:col-span-3">
                <select
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as PixelCollectionCategory | 'all')
                  }
                  aria-label="도트 분류 필터"
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <option value="all">전체 분류 ({items.length})</option>
                  {PIXEL_COLLECTION_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={activeFilter}
                  onChange={(e) =>
                    setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')
                  }
                  aria-label="사용 여부 필터"
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <option value="all">사용 상태 전체</option>
                  <option value="active">사용 ON만</option>
                  <option value="inactive">사용 OFF만</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={groupMode}
                  onChange={(e) => setGroupMode(e.target.value as VaultGroupMode)}
                  aria-label="그룹화 기준"
                  className="w-full rounded-xs border border-[#713D16] bg-[#F3E6D0] px-2.5 py-1.5 font-bold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
                >
                  <option value="all">전체 그리드</option>
                  <option value="category">분류별 그룹</option>
                  <option value="work">작품별 그룹</option>
                  <option value="character">캐릭터별 그룹</option>
                </select>
              </div>
            </div>

            {groupMode !== 'all' && groupedVaultSections.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCC3A3]/70 pt-2.5 text-[11px] dark:border-[#4A3226]">
                <span className="opacity-75">
                  총 {groupedVaultSections.length}개 그룹 · {filteredVaultItems.length}개 도트 표시
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleExpandAllVaultGroups}
                    className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    전체 펼치기
                  </button>
                  <button
                    type="button"
                    onClick={handleCollapseAllVaultGroups}
                    className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    전체 접기
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Grouped Thumbnail Grids */}
          {filteredVaultItems.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-10 text-center text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
              <FolderOpen className="mx-auto mb-2 h-7 w-7 text-[#713D16] dark:text-[#AC7D55]" />
              <p className="font-bold">표시할 도트 이미지가 없습니다.</p>
              <p className="mt-1 opacity-75">
                &quot;새 도트 등록&quot; 버튼을 눌러 캐릭터 포즈, 전서조, 가구, 계절 장식 URL을 보관함에 저장하세요.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedVaultSections.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.key]);
                return (
                  <section
                    key={group.key}
                    className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]"
                  >
                    {groupMode !== 'all' && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [group.key]: !prev[group.key],
                          }))
                        }
                        className="flex w-full items-center justify-between gap-2 border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-2.5 text-left text-xs font-bold dark:border-[#4A3226] dark:bg-[#241711]"
                      >
                        <span className="flex items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
                          )}
                          <span>{group.label}</span>
                        </span>
                        <span className="font-mono-tabular text-[11px] opacity-75">
                          {group.items.length}개
                        </span>
                      </button>
                    )}

                    {!isCollapsed && (
                      <div className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {group.items.map((item) => {
                          const usage = usageByItemId.get(item.id);
                          const fmt = isSupportedPixelImageFormatHint(item.imageUrl);
                          const workTitle = item.workId
                            ? workTitleById.get(item.workId)
                            : undefined;
                          return (
                            <article
                              key={item.id}
                              className={`flex flex-col overflow-hidden rounded-sm border bg-[#FBF5EA] text-xs dark:bg-[#241711] ${
                                item.isActive
                                  ? 'border-[#DCC3A3] dark:border-[#4A3226]'
                                  : 'border-[#8C2B22]/50 opacity-75'
                              }`}
                            >
                              {/* Thumbnail with Transparent Checkerboard + Lightbox Zoom */}
                              <div
                                style={CHECKERBOARD_STYLE}
                                className="relative flex h-36 items-center justify-center border-b border-[#DCC3A3] p-3 dark:border-[#4A3226]"
                              >
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="pixel-art max-h-full max-w-full object-contain"
                                />
                                <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                                  <span className="rounded-xs bg-[#1A100C]/85 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#F5DFA4]">
                                    {fmt}
                                  </span>
                                  {!item.isActive && (
                                    <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD]">
                                      OFF
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewDims(null);
                                    setPreviewZoom('fit');
                                    setPreviewItem(item);
                                  }}
                                  title="원본 크기 확대 미리보기"
                                  className="absolute right-1.5 bottom-1.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA]/90 p-1 text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C]/90 dark:text-[#F8EEDD]"
                                >
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {/* Meta */}
                              <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                                <div className="space-y-1">
                                  <div className="flex items-start justify-between gap-1.5">
                                    <h4 className="line-clamp-1 font-bold text-[#302019] dark:text-[#F8EEDD]">
                                      {item.name}
                                    </h4>
                                    <span className="shrink-0 rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]">
                                      {PIXEL_CATEGORY_LABEL_MAP[item.category]}
                                    </span>
                                  </div>

                                  {(workTitle || item.characterName) && (
                                    <p className="truncate text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                                      {workTitle ?? ''}
                                      {workTitle && item.characterName ? ' · ' : ''}
                                      {item.characterName ?? ''}
                                    </p>
                                  )}

                                  {item.description && (
                                    <p className="line-clamp-2 text-[11px] opacity-80">
                                      {item.description}
                                    </p>
                                  )}

                                  {item.adminMemo && (
                                    <p className="line-clamp-1 rounded-xs bg-[#F3E6D0] px-1.5 py-0.5 text-[10px] opacity-85 dark:bg-[#1B110C]">
                                      메모: {item.adminMemo}
                                    </p>
                                  )}

                                  {/* Where Used Indicator */}
                                  <div className="pt-1 text-[10px]">
                                    {usage && usage.totalCount > 0 ? (
                                      <div className="space-y-0.5 rounded-xs border border-[#566B50]/40 bg-[#566B50]/10 px-2 py-1 text-[#3D5237] dark:text-[#96B78B]">
                                        <p className="font-bold">
                                          사용 중: 손님 {usage.guestNames.length} · 장식{' '}
                                          {usage.decorLocations.length} · 페어링{' '}
                                          {usage.pairingMenuNames.length +
                                            usage.workPairingTitles.length}
                                        </p>
                                        <p className="truncate opacity-85">
                                          {[
                                            ...usage.guestNames.map((n) => `손님:${n}`),
                                            ...usage.decorLocations.map(
                                              (d) =>
                                                `${d.scene === 'exterior' ? '실외' : '실내'}:${d.name}`
                                            ),
                                            ...usage.pairingMenuNames.map((n) => `메뉴:${n}`),
                                            ...usage.workPairingTitles.map((n) => `작품페어링:${n}`),
                                          ].join(', ')}
                                        </p>
                                      </div>
                                    ) : (
                                      <span className="opacity-55">사용 중인 위치 없음</span>
                                    )}
                                  </div>
                                </div>

                                {/* Actions */}
                                <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#DCC3A3]/70 pt-2 dark:border-[#4A3226]">
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyUrl(item.id, item.imageUrl)}
                                      className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] px-2 py-1 text-[10px] font-semibold hover:border-[#713D16] dark:border-[#4A3226]"
                                      title="이미지 URL 복사"
                                    >
                                      {copiedId === item.id ? (
                                        <Check className="h-3 w-3 text-[#566B50]" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>{copiedId === item.id ? '복사됨' : 'URL'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => void handleToggleAssetActive(item)}
                                      className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                                      title={item.isActive ? '사용 OFF' : '사용 ON'}
                                    >
                                      {item.isActive ? (
                                        <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                                      ) : (
                                        <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                                      )}
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateAsset(item)}
                                      className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                                      title="복제"
                                    >
                                      <Copy className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => startEditAsset(item)}
                                      className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2 py-1 text-[10px] font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      <span>수정</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteAsset(item)}
                                      className="rounded-xs border border-[#8C2B22]/50 p-1 text-[#8C2B22] dark:text-[#F4ACA4]"
                                      title="삭제"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 2: CAFÉ DECOR PLACEMENT STUDIO (INTERIOR & EXTERIOR)         */}
      {/* ==================================================================== */}
      {subTab === 'decor' && (
        <div className="space-y-5">
          <section className="space-y-4 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 dark:border-[#6A4835] dark:bg-[#1B110C]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                  <Move className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
                  <span>실시간 카페 장식 배치 편집기</span>
                  {hasDecorDraftChanges && (
                    <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] text-[#F8EEDD]">
                      미저장 변경 있음
                    </span>
                  )}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
                  실내/실외 배경을 전환하고 보관함 이미지를 원하는 만큼 배치·드래그하세요. 배치를 삭제해도 보관함 원본은 유지됩니다.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {/* Scene Switcher */}
                <div className="inline-flex rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-0.5 dark:border-[#4A3226] dark:bg-[#241711]">
                  {DECOR_SCENE_OPTIONS.map((sc) => (
                    <button
                      key={sc.value}
                      type="button"
                      onClick={() => setStudioScene(sc.value)}
                      className={`rounded-xs px-2.5 py-1 text-[11px] font-bold ${
                        studioScene === sc.value
                          ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {sc.shortLabel}
                    </button>
                  ))}
                </div>

                <select
                  value={studioPreset}
                  onChange={(e) =>
                    setStudioPreset(e.target.value as AdminDefaultTimePreset)
                  }
                  aria-label="장식 시간대 미리보기"
                  className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <option value="dawn">시간: 아침</option>
                  <option value="day">시간: 낮</option>
                  <option value="dusk">시간: 저녁</option>
                  <option value="night">시간: 밤</option>
                </select>

                <select
                  value={studioSeason}
                  onChange={(e) => setStudioSeason(e.target.value as SeasonType)}
                  aria-label="장식 계절 미리보기"
                  className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <option value="spring">계절: 봄</option>
                  <option value="summer">계절: 여름</option>
                  <option value="autumn">계절: 가을</option>
                  <option value="winter">계절: 겨울</option>
                </select>

                <input
                  type="text"
                  list="decor-event-preset-list"
                  value={studioEventTag}
                  onChange={(e) => setStudioEventTag(sanitizeDecorEventTag(e.target.value))}
                  aria-label="이벤트 태그 미리보기"
                  placeholder="이벤트 미리보기 (없음)"
                  className="w-32 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <datalist id="decor-event-preset-list">
                  {DECOR_EVENT_PRESETS.filter((p) => p.value).map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </datalist>

                <input
                  type="date"
                  value={studioDateIso}
                  onChange={(e) => setStudioDateIso(e.target.value)}
                  aria-label="기간 미리보기 기준 날짜"
                  className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1 text-[11px] font-mono-tabular dark:border-[#4A3226] dark:bg-[#241711]"
                />

                <label className="flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]">
                  <input
                    type="checkbox"
                    checked={showHiddenDecor}
                    onChange={(e) => setShowHiddenDecor(e.target.checked)}
                    className="accent-[#713D16]"
                  />
                  <span>숨김 포함</span>
                </label>

                {hasDecorDraftChanges && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setDecorDraft(decorPlacements);
                      setHasDecorDraftChanges(false);
                      onToast('info', '장식 배치 편집 내용을 마지막 저장 상태로 되돌렸습니다.');
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>취소</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={saving || !hasDecorDraftChanges}
                  onClick={() => void handleSaveDecorBatch()}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-3.5 py-1.5 text-xs font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? '저장 중...' : '배치 상태 저장'}</span>
                </button>
              </div>
            </div>

            {/* Admin Viewport Zoom Bar for Decor Studio */}
            <AdminStageZoomToolbar
              displayZoomPct={decorStageViewport.displayZoomPct}
              currentScale={decorStageViewport.transform.scale}
              minScale={decorStageViewport.minScale}
              maxScale={decorStageViewport.maxScale}
              selectedLabel={selectedDecor?.name}
              onZoomIn={decorStageViewport.zoomIn}
              onZoomOut={decorStageViewport.zoomOut}
              onResetView={() => decorStageViewport.resetView(1)}
            />

            {/* Live Café Stage */}
            <div
              ref={decorStageViewport.viewportRef}
              {...decorStageViewport.viewportEventHandlers}
              className={`cafe-stage-nodrag relative aspect-video w-full overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#241711] select-none dark:border-[#AC7D55] ${
                decorStageViewport.isPanning
                  ? 'cursor-grabbing [&_*]:!cursor-grabbing touch-none'
                  : decorStageViewport.canPan
                    ? 'cursor-grab touch-none'
                    : ''
              }`}
            >
              <div
                ref={stageRef}
                style={decorStageViewport.worldStyle}
                className="cafe-stage-nodrag relative overflow-hidden select-none"
              >
              <BackgroundLayer
                scene={studioScene}
                timeOfDay={previewTimeOfDay}
                season={studioSeason}
                brand={brand}
                assets={assets}
                weatherEffectsEnabled={false}
                animationsEnabled={false}
              />
              <div className="pointer-events-none absolute inset-0">
                <ObjectsLayer
                  scene={studioScene}
                  timeOfDay={previewTimeOfDay}
                  season={studioSeason}
                  brand={brand}
                  assets={assets}
                  spatialLayout={spatialDraft}
                  hideZones
                  isRadioPlaying={false}
                  animationsEnabled={false}
                  onEnterCafe={() => undefined}
                  onOpenModal={() => undefined}
                  onHoverTip={() => undefined}
                />
              </div>

              {stageDecorItems.map((decor) => {
                const isSelected = decor.id === selectedDecorId;
                const isDragging = draggingDecorId === decor.id;
                const widthPct = Math.round(6.8 * decor.scale * 100) / 100;
                return (
                  <button
                    key={decor.id}
                    type="button"
                    onPointerDown={(e) => {
                      if (e.button !== 0 && e.pointerType === 'mouse') return;
                      e.stopPropagation();
                      setSelectedDecorId(decor.id);
                      setDraggingDecorId(decor.id);
                      dragMetaRef.current = {
                        decorId: decor.id,
                        pointerId: e.pointerId,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        startX: decor.x,
                        startY: decor.y,
                      };
                    }}
                    style={{
                      left: `${decor.x}%`,
                      top: `${decor.y}%`,
                      width: `${widthPct}%`,
                      zIndex: 20 + Math.min(40, Math.max(1, decor.layerOrder)),
                    }}
                    className={`group absolute -translate-x-1/2 -translate-y-full touch-none select-none focus:outline-none ${
                      isDragging ? 'cursor-grabbing' : 'cursor-grab'
                    } ${!decor.isVisible ? 'opacity-45' : ''}`}
                  >
                    <div
                      className={`flex flex-col items-center rounded-xs p-0.5 ${
                        isSelected
                          ? 'ring-2 ring-[#F5DFA4] ring-offset-1 ring-offset-[#1A100C]'
                          : 'hover:ring-1 hover:ring-[#DCC3A3]/70'
                      }`}
                    >
                      <span className="mb-0.5 whitespace-nowrap rounded-xs bg-[#1A100C]/85 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#F8EEDD]">
                        {decor.name}
                        {!decor.isVisible ? ' (OFF)' : ''}
                      </span>
                      <img
                        src={decor.imageUrl}
                        alt={decor.name}
                        draggable={false}
                        referrerPolicy="no-referrer"
                        style={{
                          transform: decor.flipX ? 'scaleX(-1)' : undefined,
                        }}
                        className="pixel-art pointer-events-none h-auto w-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.45)]"
                      />
                    </div>
                  </button>
                );
              })}

              {stageDecorItems.length === 0 && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <p className="rounded-sm border border-[#AC7D55] bg-[#1A100C]/85 px-4 py-2 text-xs text-[#F5DFA4]">
                    현재 조건({studioScene === 'exterior' ? '실외' : '실내'} · {studioSeason})에 표시되는 장식이 없습니다. 상단 &quot;보관함에서 장식 추가&quot;를 눌러 보세요.
                  </p>
                </div>
              )}
              </div>
            </div>

            {/* Selected Decor Inspector */}
            {decorDraft.length > 0 && (
              <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs lg:grid-cols-12 dark:border-[#4A3226] dark:bg-[#241711]">
                <div className="space-y-1.5 lg:col-span-3">
                  <label className="block font-bold text-[#713D16] dark:text-[#AC7D55]">
                    선택된 장식 배치
                  </label>
                  <select
                    value={selectedDecorId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedDecorId(nextId);
                      const found = decorDraft.find((d) => d.id === nextId);
                      if (found && found.scene !== studioScene) {
                        setStudioScene(found.scene);
                      }
                    }}
                    className="w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-2 font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                  >
                    {decorDraft.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.scene === 'exterior' ? '실외' : '실내'}] {d.name} (
                        {d.isVisible ? 'ON' : 'OFF'})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedDecor && (
                  <>
                    <div className="grid grid-cols-2 gap-2 lg:col-span-3">
                      <div>
                        <label className="block font-semibold">장식 이름</label>
                        <input
                          type="text"
                          value={selectedDecor.name}
                          onChange={(e) =>
                            updateSelectedDecorDraft({name: e.target.value})
                          }
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">배치 공간</label>
                        <select
                          value={selectedDecor.scene}
                          onChange={(e) => {
                            const nextScene = e.target.value as DecorSceneType;
                            updateSelectedDecorDraft({scene: nextScene});
                            setStudioScene(nextScene);
                          }}
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                        >
                          <option value="interior">실내 (INTERIOR)</option>
                          <option value="exterior">실외 (EXTERIOR)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 lg:col-span-3">
                      <div>
                        <label className="block font-semibold">X (%)</label>
                        <input
                          type="number"
                          step={0.5}
                          min={DECOR_COORD_BOUNDS.minX}
                          max={DECOR_COORD_BOUNDS.maxX}
                          value={selectedDecor.x}
                          onChange={(e) => {
                            const c = clampDecorCoordinates(
                              Number(e.target.value),
                              selectedDecor.y
                            );
                            updateSelectedDecorDraft({x: c.x});
                          }}
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">Y (%)</label>
                        <input
                          type="number"
                          step={0.5}
                          min={DECOR_COORD_BOUNDS.minY}
                          max={DECOR_COORD_BOUNDS.maxY}
                          value={selectedDecor.y}
                          onChange={(e) => {
                            const c = clampDecorCoordinates(
                              selectedDecor.x,
                              Number(e.target.value)
                            );
                            updateSelectedDecorDraft({y: c.y});
                          }}
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 lg:col-span-3">
                      <div className="flex items-center justify-between font-semibold">
                        <span>크기 배율</span>
                        <span className="font-mono-tabular">
                          {selectedDecor.scale.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={DECOR_SCALE_BOUNDS.min}
                        max={DECOR_SCALE_BOUNDS.max}
                        step={0.05}
                        value={selectedDecor.scale}
                        onChange={(e) =>
                          updateSelectedDecorDraft({
                            scale: clampDecorScale(e.target.value),
                          })
                        }
                        className="w-full accent-[#713D16]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 lg:col-span-4">
                      <div>
                        <label className="block font-semibold">등장 시간대</label>
                        <select
                          value={selectedDecor.timeSlot}
                          onChange={(e) =>
                            updateSelectedDecorDraft({
                              timeSlot: e.target.value as GuestTimeSlot,
                            })
                          }
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
                        >
                          {GUEST_TIME_SLOT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold">계절 조건</label>
                        <select
                          value={selectedDecor.season}
                          onChange={(e) =>
                            updateSelectedDecorDraft({
                              season: e.target.value as DecorSeasonSlot,
                            })
                          }
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
                        >
                          {DECOR_SEASON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:col-span-12">
                      <div>
                        <label className="flex items-center gap-1 font-semibold">
                          <Calendar className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                          <span>이벤트 태그 (선택 · 설정 시 해당 이벤트 또는 기간에만 노출)</span>
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          list="decor-event-preset-list"
                          value={selectedDecor.eventTag ?? ''}
                          onChange={(e) =>
                            updateSelectedDecorDraft({
                              eventTag: sanitizeDecorEventTag(e.target.value),
                            })
                          }
                          placeholder="예: christmas, opening (비우면 상시)"
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">이벤트 시작일 (선택)</label>
                        <div className="mt-1 flex gap-1">
                          <input
                            type="date"
                            value={selectedDecor.eventStartDate ?? ''}
                            onChange={(e) =>
                              updateSelectedDecorDraft({
                                eventStartDate: sanitizeDecorEventDate(e.target.value),
                              })
                            }
                            className="w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                          {selectedDecor.eventStartDate && (
                            <button
                              type="button"
                              onClick={() => updateSelectedDecorDraft({eventStartDate: ''})}
                              className="rounded-xs border border-[#DCC3A3] px-2 text-[10px] dark:border-[#4A3226]"
                              title="시작일 지우기"
                            >
                              초기화
                            </button>
                          )}
                        </div>
                      </div>
                      <div>
                        <label className="block font-semibold">이벤트 종료일 (선택)</label>
                        <div className="mt-1 flex gap-1">
                          <input
                            type="date"
                            value={selectedDecor.eventEndDate ?? ''}
                            onChange={(e) =>
                              updateSelectedDecorDraft({
                                eventEndDate: sanitizeDecorEventDate(e.target.value),
                              })
                            }
                            className="w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                          {selectedDecor.eventEndDate && (
                            <button
                              type="button"
                              onClick={() => updateSelectedDecorDraft({eventEndDate: ''})}
                              className="rounded-xs border border-[#DCC3A3] px-2 text-[10px] dark:border-[#4A3226]"
                              title="종료일 지우기"
                            >
                              초기화
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-4">
                      <label className="flex items-center gap-1 font-semibold">
                        <Link2 className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                        <span>연결 작품 (클릭 시 작품 상세 버튼 표시)</span>
                      </label>
                      <select
                        value={selectedDecor.workId ?? ''}
                        onChange={(e) =>
                          updateSelectedDecorDraft({
                            workId: e.target.value || undefined,
                          })
                        }
                        className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
                      >
                        <option value="">연결 안 함 (단순 장식 · 클릭 비활성)</option>
                        {works.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.title}
                            {w.isPublic === false ? ' [비공개]' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-end gap-1.5 lg:col-span-8">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedDecorDraft({flipX: !selectedDecor.flipX})
                        }
                        className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                          selectedDecor.flipX
                            ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                            : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                        }`}
                      >
                        <FlipHorizontal2 className="h-3.5 w-3.5" />
                        <span>좌우 반전</span>
                      </button>

                      <div className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <Layers className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                        <span className="font-mono-tabular">L{selectedDecor.layerOrder}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedDecorDraft({
                              layerOrder: Math.max(1, selectedDecor.layerOrder - 1),
                            })
                          }
                          className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]"
                        >
                          뒤
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedDecorDraft({
                              layerOrder: Math.min(99, selectedDecor.layerOrder + 1),
                            })
                          }
                          className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]"
                        >
                          앞
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedDecorDraft({isVisible: !selectedDecor.isVisible})
                        }
                        className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                          selectedDecor.isVisible
                            ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                            : 'border-[#8C2B22]/60 bg-[#F8EEDD] text-[#8C2B22] dark:bg-[#1B110C] dark:text-[#F4ACA4]'
                        }`}
                      >
                        {selectedDecor.isVisible ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span>{selectedDecor.isVisible ? '표시 ON' : '숨김 OFF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteDecorPlacement(selectedDecor)}
                        className="inline-flex items-center gap-1 rounded-xs border border-[#8C2B22]/60 px-2.5 py-1.5 font-semibold text-[#8C2B22] dark:text-[#F4ACA4]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>배치 삭제</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Current Scene Placement List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <h3 className="font-bold text-[#713D16] dark:text-[#AC7D55]">
                {studioScene === 'exterior' ? '실외 (EXTERIOR)' : '실내 (INTERIOR)'} 배치 목록 (
                {currentSceneAllDecor.length}곳)
              </h3>
              <span className="opacity-75">
                같은 보관함 이미지를 여러 번 추가해 좌우 반전·크기·계절·이벤트 조건을 다르게 배치할 수 있습니다.
              </span>
            </div>

            {currentSceneAllDecor.length === 0 ? (
              <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-6 text-center text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                아직 이 공간에 배치된 장식이 없습니다. 상단 &quot;보관함에서 장식 추가&quot; 버튼을 눌러 배치하세요.
              </div>
            ) : (
              currentSceneAllDecor.map((decor) => {
                const seasonMeta =
                  DECOR_SEASON_OPTIONS.find((opt) => opt.value === decor.season) ??
                  DECOR_SEASON_OPTIONS[0];
                const slotMeta =
                  GUEST_TIME_SLOT_OPTIONS.find((opt) => opt.value === decor.timeSlot) ??
                  GUEST_TIME_SLOT_OPTIONS[0];
                return (
                  <div
                    key={decor.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border p-3 text-xs ${
                      selectedDecorId === decor.id
                        ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#241711]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDecorId(decor.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div
                        style={CHECKERBOARD_STYLE}
                        className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                      >
                        <img
                          src={decor.imageUrl}
                          alt={decor.name}
                          referrerPolicy="no-referrer"
                          style={{transform: decor.flipX ? 'scaleX(-1)' : undefined}}
                          className="pixel-art h-full w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-tabular font-bold text-[#713D16] dark:text-[#AC7D55]">
                            L{decor.layerOrder}
                          </span>
                          <span className="font-bold">{decor.name}</span>
                          {!decor.isVisible && (
                            <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD]">
                              OFF
                            </span>
                          )}
                          <span className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]">
                            {seasonMeta.shortLabel}
                          </span>
                          <span className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]">
                            {slotMeta.shortLabel}
                          </span>
                          {decor.eventTag && (
                            <span className="rounded-xs border border-[#B85627]/50 bg-[#B85627]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#9C3F16] dark:text-[#F5DFA4]">
                              이벤트: {decor.eventTag}
                            </span>
                          )}
                          {(decor.eventStartDate || decor.eventEndDate) && (
                            <span className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 font-mono-tabular text-[10px] dark:border-[#4A3226]">
                              {decor.eventStartDate || '...'} ~ {decor.eventEndDate || '...'}
                            </span>
                          )}
                          {decor.workId && (
                            <span className="inline-flex items-center gap-0.5 rounded-xs border border-[#566B50]/50 bg-[#566B50]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#3D5237] dark:text-[#96B78B]">
                              <Link2 className="h-2.5 w-2.5" />
                              <span>{workTitleById.get(decor.workId) ?? '작품 연결됨'}</span>
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] opacity-75">
                          좌표 ({decor.x}%, {decor.y}%) · 배율 {decor.scale.toFixed(2)}x
                          {decor.flipX ? ' · 좌우반전' : ''}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleDecorVisibility(decor)}
                        className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                        title={decor.isVisible ? '표시 OFF' : '표시 ON'}
                      >
                        {decor.isVisible ? (
                          <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDecorPlacement(decor)}
                        className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22] dark:text-[#F4ACA4]"
                        title="배치 삭제 (원본 도트 유지)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: BUILT-IN BACKGROUND · FURNITURE · MENU HITBOX STUDIO      */}
      {/* ==================================================================== */}
      {subTab === 'spatial' && (
        <div className="space-y-5">
          <section className="space-y-4 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 dark:border-[#6A4835] dark:bg-[#1B110C]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                  <LayoutGrid className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
                  <span>기본 배경 · 내장 가구 · 메뉴 간판/클릭 영역 배치 편집기</span>
                  {hasSpatialDraftChanges && (
                    <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] text-[#F8EEDD]">
                      미저장 변경 있음
                    </span>
                  )}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
                  실내 기본 가구 26종을 개별 숨김/이동/크기 조절하거나 빈 카페 배경으로 전환하고, 메뉴 간판·클릭 영역을 가구 위치와 연동해 편집합니다.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {hasSpatialDraftChanges && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setSpatialDraft(sanitizeSpatialLayout(siteSettings?.spatialLayout));
                      setHasSpatialDraftChanges(false);
                      onToast('info', '공간 배치 편집 내용을 마지막 저장 상태로 되돌렸습니다.');
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>취소</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={saving || !hasSpatialDraftChanges}
                  onClick={() => void handleSaveSpatialLayout()}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-3.5 py-1.5 text-xs font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? '저장 중...' : '공간·가구·메뉴 배치 저장'}</span>
                </button>
              </div>
            </div>

            {/* Mode & Quick Actions Bar */}
            <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3 text-xs lg:grid-cols-12 dark:border-[#4A3226] dark:bg-[#241711]">
              <div className="space-y-1.5 lg:col-span-4">
                <span className="block text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                  실내 기본 배경 모드
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSpatialDraft((prev) => ({
                        ...prev,
                        interiorBgMode: 'default',
                      }));
                      setHasSpatialDraftChanges(true);
                    }}
                    className={`rounded-xs border px-2.5 py-1.5 text-[11px] font-bold ${
                      spatialDraft.interiorBgMode === 'default'
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    기본 가구 포함 배경
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSpatialDraft((prev) => {
                        const hiddenOverrides: Record<string, BuiltInFurnitureOverride> = {};
                        Object.entries(prev.furnitureOverrides).forEach(([k, v]) => {
                          hiddenOverrides[k] = {...v, isVisible: false};
                        });
                        return {
                          ...prev,
                          interiorBgMode: 'empty',
                          furnitureOverrides: hiddenOverrides,
                        };
                      });
                      setHasSpatialDraftChanges(true);
                    }}
                    className={`rounded-xs border px-2.5 py-1.5 text-[11px] font-bold ${
                      spatialDraft.interiorBgMode === 'empty'
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    빈 카페 배경 모드 (가구 전체 숨김)
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-2 lg:col-span-4">
                <label className="flex items-center gap-2 text-[11px] font-bold">
                  <input
                    type="checkbox"
                    checked={spatialDraft.autoLinkZones !== false}
                    onChange={(e) => {
                      setSpatialDraft((prev) => ({
                        ...prev,
                        autoLinkZones: e.target.checked,
                      }));
                      setHasSpatialDraftChanges(true);
                    }}
                    className="accent-[#713D16]"
                  />
                  <Link2 className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                  <span>가구 이동/크기 변경 시 연결 메뉴 영역 자동 이동</span>
                </label>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSpatialDraft((prev) => {
                        const shownOverrides: Record<string, BuiltInFurnitureOverride> = {};
                        Object.entries(prev.furnitureOverrides).forEach(([k, v]) => {
                          shownOverrides[k] = {...v, isVisible: true};
                        });
                        return {
                          ...prev,
                          interiorBgMode: 'default',
                          furnitureOverrides: shownOverrides,
                        };
                      });
                      setHasSpatialDraftChanges(true);
                    }}
                    className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 text-[10px] font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                  >
                    모든 기본 가구 켜기
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSpatialDraft({...DEFAULT_SPATIAL_LAYOUT});
                      setHasSpatialDraftChanges(true);
                    }}
                    className="rounded-xs border border-[#8C2B22]/40 bg-[#F8EEDD] px-2 py-1 text-[10px] font-semibold text-[#8C2B22] dark:bg-[#1B110C] dark:text-[#F4ACA4]"
                  >
                    기본 배치 전체 초기화
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 lg:col-span-4">
                <span className="block text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                  편집 대상 선택
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSpatialEditTarget('furniture');
                      setSpatialScene('interior');
                    }}
                    className={`rounded-xs border px-2.5 py-1.5 text-[11px] font-bold ${
                      spatialEditTarget === 'furniture'
                        ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    내장 가구 · 소품 ({resolvedSpatialFurniture.length}종)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpatialEditTarget('zone')}
                    className={`rounded-xs border px-2.5 py-1.5 text-[11px] font-bold ${
                      spatialEditTarget === 'zone'
                        ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    메뉴 간판 · 클릭 영역
                  </button>
                  {spatialEditTarget === 'zone' && (
                    <div className="inline-flex rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-0.5 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <button
                        type="button"
                        onClick={() => {
                          setSpatialScene('interior');
                          setSelectedZoneId(DEFAULT_INTERIOR_ZONES[0]?.id ?? 'zone-roasting');
                        }}
                        className={`rounded-xs px-2 py-1 text-[10px] font-bold ${
                          spatialScene === 'interior'
                            ? 'bg-[#713D16] text-[#F8EEDD]'
                            : 'opacity-70'
                        }`}
                      >
                        실내
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSpatialScene('exterior');
                          setSelectedZoneId(DEFAULT_EXTERIOR_ZONES[0]?.id ?? 'zone-ext-door');
                        }}
                        className={`rounded-xs px-2 py-1 text-[10px] font-bold ${
                          spatialScene === 'exterior'
                            ? 'bg-[#713D16] text-[#F8EEDD]'
                            : 'opacity-70'
                        }`}
                      >
                        실외
                      </button>
                    </div>
                  )}
                </div>
                {spatialEditTarget === 'furniture' && (
                  <label className="flex items-center gap-1.5 text-[10px] opacity-80">
                    <input
                      type="checkbox"
                      checked={showZoneOverlayInFurnitureMode}
                      onChange={(e) => setShowZoneOverlayInFurnitureMode(e.target.checked)}
                      className="accent-[#713D16]"
                    />
                    <span>연동된 메뉴 클릭 영역 테두리 함께 보기</span>
                  </label>
                )}
              </div>
            </div>

            {/* Menu Label Opacity Controls (Background & Border) */}
            <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                    메뉴 이름표 투명도 (배경 · 테두리)
                  </span>
                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#302019]/80 dark:text-[#DCC3A3]/80">
                    <input
                      type="checkbox"
                      checked={linkLabelOpacity}
                      onChange={(e) => setLinkLabelOpacity(e.target.checked)}
                      className="accent-[#713D16]"
                    />
                    <span>배경·테두리 함께 조절</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateZoneLabelOpacity('both', 0)}
                    className={`rounded-xs border px-2 py-0.5 text-[10px] font-semibold ${
                      zoneLabelAlpha.bgOpacityPct === 0 && zoneLabelAlpha.borderOpacityPct === 0
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    완전 투명 (0%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSpatialDraft((prev) => ({
                        ...prev,
                        zoneLabelBgOpacity: DEFAULT_ZONE_LABEL_BG_OPACITY,
                        zoneLabelBorderOpacity: DEFAULT_ZONE_LABEL_BORDER_OPACITY,
                      }));
                      setHasSpatialDraftChanges(true);
                    }}
                    className={`rounded-xs border px-2 py-0.5 text-[10px] font-semibold ${
                      zoneLabelAlpha.bgOpacityPct === DEFAULT_ZONE_LABEL_BG_OPACITY &&
                      zoneLabelAlpha.borderOpacityPct === DEFAULT_ZONE_LABEL_BORDER_OPACITY
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    기본 반투명 ({DEFAULT_ZONE_LABEL_BG_OPACITY}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateZoneLabelOpacity('both', 95)}
                    className={`rounded-xs border px-2 py-0.5 text-[10px] font-semibold ${
                      zoneLabelAlpha.bgOpacityPct === 95 && zoneLabelAlpha.borderOpacityPct === 95
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                  >
                    선명하게 (95%)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-12">
                <div className="space-y-1 md:col-span-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span>배경 불투명도</span>
                    <span className="font-mono-tabular text-[#713D16] dark:text-[#F5DFA4]">
                      {zoneLabelAlpha.bgOpacityPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={zoneLabelAlpha.bgOpacityPct}
                    onChange={(e) => updateZoneLabelOpacity('bg', Number(e.target.value))}
                    className="w-full accent-[#713D16]"
                    aria-label="메뉴 이름표 배경 불투명도"
                  />
                </div>

                <div className="space-y-1 md:col-span-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span>테두리 불투명도</span>
                    <span className="font-mono-tabular text-[#713D16] dark:text-[#F5DFA4]">
                      {zoneLabelAlpha.borderOpacityPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={zoneLabelAlpha.borderOpacityPct}
                    onChange={(e) => updateZoneLabelOpacity('border', Number(e.target.value))}
                    className="w-full accent-[#713D16]"
                    aria-label="메뉴 이름표 테두리 불투명도"
                  />
                </div>

                <div className="flex items-center justify-center gap-2 rounded-xs border border-[#DCC3A3] bg-gradient-to-r from-[#5B3A26] via-[#7A5236] to-[#463022] px-3 py-2 md:col-span-4 dark:border-[#4A3226]">
                  <span
                    style={{
                      backgroundColor: `rgba(36, 22, 15, ${zoneLabelAlpha.bgAlpha})`,
                      borderColor: `rgba(212, 170, 86, ${zoneLabelAlpha.borderAlpha})`,
                    }}
                    className={`rounded-xs border-2 px-2.5 py-1 font-pixel text-[10px] font-bold leading-none text-[#F5DFA4] ${
                      zoneLabelAlpha.bgAlpha > 0.02 ? 'backdrop-blur-[2px]' : 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]'
                    }`}
                  >
                    MENU BOARD
                  </span>
                  <span
                    style={{
                      backgroundColor: `rgba(43, 27, 20, ${zoneLabelAlpha.bgAlpha})`,
                      borderColor: `rgba(172, 125, 85, ${zoneLabelAlpha.borderAlpha})`,
                    }}
                    className={`rounded-xs border px-2 py-1 font-pixel text-[9px] font-semibold leading-none text-[#F8EEDD] ${
                      zoneLabelAlpha.bgAlpha > 0.02 ? 'backdrop-blur-[2px]' : 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]'
                    }`}
                  >
                    ROASTING
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[10px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
                실내/실외 메뉴 간판과 모바일 점 표시(•)에 함께 적용됩니다. 0%로 낮춰도 글자 그림자가 유지되며 마우스를 올리면 선명하게 강조됩니다.
              </p>
            </div>

            {/* Admin Viewport Zoom Bar for Spatial Layout Studio */}
            <AdminStageZoomToolbar
              displayZoomPct={spatialStageViewport.displayZoomPct}
              currentScale={spatialStageViewport.transform.scale}
              minScale={spatialStageViewport.minScale}
              maxScale={spatialStageViewport.maxScale}
              selectedLabel={
                spatialEditTarget === 'furniture'
                  ? selectedFurniture?.label
                  : selectedZone?.label
              }
              onZoomIn={spatialStageViewport.zoomIn}
              onZoomOut={spatialStageViewport.zoomOut}
              onResetView={() => spatialStageViewport.resetView(1)}
            />

            {/* Interactive Spatial Stage */}
            <div
              ref={spatialStageViewport.viewportRef}
              {...spatialStageViewport.viewportEventHandlers}
              className={`cafe-stage-nodrag relative aspect-video w-full overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#241711] select-none dark:border-[#AC7D55] ${
                spatialStageViewport.isPanning
                  ? 'cursor-grabbing [&_*]:!cursor-grabbing touch-none'
                  : spatialStageViewport.canPan
                    ? 'cursor-grab touch-none'
                    : ''
              }`}
            >
              <div
                ref={spatialStageRef}
                style={spatialStageViewport.worldStyle}
                className="cafe-stage-nodrag relative overflow-hidden select-none"
              >
              <BackgroundLayer
                scene={spatialEditTarget === 'furniture' ? 'interior' : spatialScene}
                timeOfDay={previewTimeOfDay}
                season={studioSeason}
                brand={brand}
                assets={assets}
                weatherEffectsEnabled={false}
                animationsEnabled={false}
              />
              <div className="pointer-events-none absolute inset-0">
                <ObjectsLayer
                  scene={spatialEditTarget === 'furniture' ? 'interior' : spatialScene}
                  timeOfDay={previewTimeOfDay}
                  season={studioSeason}
                  brand={brand}
                  assets={assets}
                  spatialLayout={spatialDraft}
                  hideZones
                  isRadioPlaying={false}
                  animationsEnabled={false}
                  onEnterCafe={() => undefined}
                  onOpenModal={() => undefined}
                  onHoverTip={() => undefined}
                />
              </div>

              {/* Active Decor Preview Overlay (non-interactive) */}
              {spatialStageDecorPreview.map((decor) => {
                const widthPct = Math.round(6.8 * decor.scale * 100) / 100;
                return (
                  <div
                    key={decor.id}
                    aria-hidden="true"
                    style={{
                      left: `${decor.x}%`,
                      top: `${decor.y}%`,
                      width: `${widthPct}%`,
                      zIndex: 15 + decor.layerOrder,
                    }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-full opacity-90"
                  >
                    <img
                      src={decor.imageUrl}
                      alt=""
                      draggable={false}
                      style={{transform: decor.flipX ? 'scaleX(-1)' : undefined}}
                      className="pixel-art h-auto w-full object-contain"
                    />
                  </div>
                );
              })}

              {/* Linked Zone Ghost Outlines when editing furniture */}
              {spatialEditTarget === 'furniture' &&
                showZoneOverlayInFurnitureMode &&
                resolvedSpatialZones
                  .filter((z) => z.isVisible)
                  .map((z) => {
                    const isLinkedToSelected =
                      selectedFurniture &&
                      (selectedFurniture.linkedZoneId === z.id ||
                        z.primaryFurnitureId === selectedFurniture.id);
                    return (
                      <div
                        key={`ghost-${z.id}`}
                        style={{
                          left: `${z.leftPct}%`,
                          top: `${z.topPct}%`,
                          width: `${z.widthPct}%`,
                          height: `${z.heightPct}%`,
                        }}
                        className={`pointer-events-none absolute z-30 rounded-xs border border-dashed ${
                          isLinkedToSelected
                            ? 'border-[#F5DFA4] bg-[#F5DFA4]/15'
                            : 'border-[#DCC3A3]/35'
                        }`}
                      >
                        {isLinkedToSelected && (
                          <span className="bg-[#1A100C]/85 px-1 py-0.5 font-mono-tabular text-[9px] font-bold text-[#F5DFA4]">
                            연동영역: {z.label}
                          </span>
                        )}
                      </div>
                    );
                  })}

              {/* Furniture Drag Handles */}
              {spatialEditTarget === 'furniture' &&
                resolvedSpatialFurniture.map((furn) => {
                  const isSelected = furn.id === selectedFurnitureId;
                  if (!furn.isVisible && !isSelected) return null;
                  const isDragging = draggingSpatialId === furn.id;
                  return (
                    <button
                      key={`handle-${furn.id}`}
                      type="button"
                      onPointerDown={(e) => {
                        if (e.button !== 0 && e.pointerType === 'mouse') return;
                        e.stopPropagation();
                        setSelectedFurnitureId(furn.id);
                        setDraggingSpatialId(furn.id);
                        spatialDragMetaRef.current = {
                          kind: 'furniture',
                          id: furn.id,
                          pointerId: e.pointerId,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          startX: furn.x,
                          startY: furn.y,
                        };
                      }}
                      style={{
                        left: `${furn.x}%`,
                        top: `${furn.y}%`,
                        width: `${furn.widthPct}%`,
                        minHeight: '28px',
                        zIndex: isSelected ? 60 : 40,
                      }}
                      className={`group absolute touch-none rounded-xs border text-left transition-colors focus:outline-none ${
                        isDragging ? 'cursor-grabbing' : 'cursor-grab'
                      } ${
                        isSelected
                          ? 'border-2 border-[#F5DFA4] bg-[#F5DFA4]/15 shadow-[0_0_0_1px_rgba(26,16,12,0.8)]'
                          : 'border-transparent hover:border-[#DCC3A3]/70'
                      } ${!furn.isVisible ? 'opacity-50' : ''}`}
                    >
                      {isSelected && (
                        <span className="pointer-events-none inline-block -translate-y-full whitespace-nowrap rounded-xs bg-[#1A100C]/90 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#F5DFA4]">
                          {furn.label} ({furn.x}%, {furn.y}%)
                          {!furn.isVisible ? ' [숨김]' : ''}
                        </span>
                      )}
                    </button>
                  );
                })}

              {/* Menu Hitbox Zone Drag Handles + Live Floating Sign Badge Handles */}
              {spatialEditTarget === 'zone' &&
                resolvedSpatialZones.map((zone) => {
                  const isSelected = zone.id === selectedZoneId;
                  const isMenuBoard = zone.id === 'zone-menu' || zone.id === 'zone-ext-menu';
                  const isDragging = draggingSpatialId === zone.id;
                  const isDraggingLabel = draggingSpatialId === `label:${zone.id}`;
                  const labelPos = resolveZoneLabelCoords(zone);
                  return (
                    <React.Fragment key={`zone-handle-${zone.id}`}>
                      <div
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => {
                          if (e.button !== 0 && e.pointerType === 'mouse') return;
                          e.stopPropagation();
                          setSelectedZoneId(zone.id);
                          setDraggingSpatialId(zone.id);
                          spatialDragMetaRef.current = {
                            kind: 'zone',
                            id: zone.id,
                            pointerId: e.pointerId,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            startX: zone.leftPct,
                            startY: zone.topPct,
                          };
                        }}
                        style={{
                          left: `${zone.leftPct}%`,
                          top: `${zone.topPct}%`,
                          width: `${zone.widthPct}%`,
                          height: `${zone.heightPct}%`,
                          zIndex: isSelected ? 55 : 42,
                        }}
                        className={`absolute flex flex-col items-start justify-start rounded-xs border-2 border-dashed p-1 text-left touch-none focus:outline-none ${
                          isDragging ? 'cursor-grabbing' : 'cursor-grab'
                        } ${
                          isSelected
                            ? 'border-[#F5DFA4] bg-[#F5DFA4]/25'
                            : zone.isVisible
                              ? 'border-[#D97706]/80 bg-[#D97706]/10 hover:bg-[#D97706]/20'
                              : 'border-[#8C2B22]/70 bg-[#8C2B22]/15 opacity-60'
                        }`}
                        aria-label={`${zone.label} 클릭 영역 드래그 이동`}
                      >
                        <span className="pointer-events-none rounded-xs bg-[#1A100C]/85 px-1 py-0.5 font-mono-tabular text-[8px] font-bold text-[#DCC3A3]">
                          영역{!zone.isVisible ? ' OFF' : ''}
                        </span>
                        {isSelected && (
                          <div
                            role="slider"
                            aria-label={`${zone.label} 클릭 영역 크기 조절 핸들`}
                            aria-valuemin={2}
                            aria-valuemax={60}
                            aria-valuenow={zone.widthPct}
                            onPointerDown={(e) => {
                              if (e.button !== 0 && e.pointerType === 'mouse') return;
                              e.stopPropagation();
                              setSelectedZoneId(zone.id);
                              setDraggingSpatialId(`resize:${zone.id}`);
                              spatialDragMetaRef.current = {
                                kind: 'zone-resize',
                                id: zone.id,
                                pointerId: e.pointerId,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                startX: zone.leftPct,
                                startY: zone.topPct,
                                startW: zone.widthPct,
                                startH: zone.heightPct,
                              };
                            }}
                            className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-xs border border-[#1A100C] bg-[#F5DFA4] shadow"
                            title="드래그하여 클릭 영역 크기 조절"
                          />
                        )}
                      </div>

                      {/* Real-position Draggable Floating Sign / Menu Board Badge */}
                      {zone.showLabel !== false && (
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            if (e.button !== 0 && e.pointerType === 'mouse') return;
                            e.stopPropagation();
                            setSelectedZoneId(zone.id);
                            setDraggingSpatialId(`label:${zone.id}`);
                            spatialDragMetaRef.current = {
                              kind: 'zone-label',
                              id: zone.id,
                              pointerId: e.pointerId,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startX: zone.labelOffsetX,
                              startY: zone.labelOffsetY,
                            };
                          }}
                          style={{
                            left: `${labelPos.xPct}%`,
                            top: `${labelPos.yPct}%`,
                            transform: labelPos.transform,
                            zIndex: isSelected ? 65 : isMenuBoard ? 58 : 50,
                            backgroundColor: isMenuBoard
                              ? `rgba(36, 22, 15, ${zoneLabelAlpha.bgAlpha})`
                              : `rgba(43, 27, 20, ${zoneLabelAlpha.bgAlpha})`,
                            borderColor: isMenuBoard
                              ? `rgba(212, 170, 86, ${zoneLabelAlpha.borderAlpha})`
                              : `rgba(172, 125, 85, ${zoneLabelAlpha.borderAlpha})`,
                          }}
                          className={`absolute inline-flex w-max whitespace-nowrap rounded-xs font-pixel leading-none tracking-wide touch-none focus:outline-none ${
                            isDraggingLabel ? 'cursor-grabbing' : 'cursor-move'
                          } ${
                            zoneLabelAlpha.bgAlpha > 0.02 || zoneLabelAlpha.borderAlpha > 0.02
                              ? 'shadow-md '
                              : ''
                          }${
                            zoneLabelAlpha.bgAlpha > 0.02
                              ? 'backdrop-blur-[2px] '
                              : 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] '
                          }${
                            isMenuBoard
                              ? 'border-2 px-2.5 py-1 text-[10px] font-bold text-[#F5DFA4]'
                              : 'border px-2 py-0.5 text-[9px] font-semibold text-[#F8EEDD]'
                          } ${
                            isSelected ? 'ring-2 ring-[#F5DFA4] ring-offset-1 ring-offset-[#1A100C]' : ''
                          } ${!zone.isVisible ? 'opacity-50' : ''}`}
                          title="드래그하여 메뉴판·간판 이름표 위치 이동"
                        >
                          {zone.label}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Inspector + Quick Item List */}
            {spatialEditTarget === 'furniture' ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Selected Furniture Inspector */}
                {selectedFurniture && (
                  <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs lg:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex items-start justify-between gap-2 border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
                      <div>
                        <p className="font-pixel text-[10px] text-[#713D16] dark:text-[#AC7D55]">
                          SELECTED FURNITURE
                        </p>
                        <h4 className="font-bold">{selectedFurniture.label}</h4>
                        {selectedFurniture.linkedZoneId && (
                          <p className="mt-0.5 text-[10px] text-[#566B50] dark:text-[#96B78B]">
                            연동 메뉴 영역: {selectedFurniture.linkedZoneId} (
                            {spatialDraft.autoLinkZones !== false ? '자동 연동 ON' : '수동'}
                            )
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => resetSingleFurniture(selectedFurniture.id)}
                        className="rounded-xs border border-[#DCC3A3] px-2 py-1 text-[10px] font-semibold dark:border-[#4A3226]"
                      >
                        기본값 복원
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold">X (%)</label>
                        <input
                          type="number"
                          step={0.5}
                          min={0}
                          max={96}
                          value={selectedFurniture.x}
                          onChange={(e) =>
                            updateFurnitureOverride(selectedFurniture.id, {
                              x: Math.round(Math.max(0, Math.min(96, Number(e.target.value) || 0)) * 10) / 10,
                            })
                          }
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">Y (%)</label>
                        <input
                          type="number"
                          step={0.5}
                          min={0}
                          max={96}
                          value={selectedFurniture.y}
                          onChange={(e) =>
                            updateFurnitureOverride(selectedFurniture.id, {
                              y: Math.round(Math.max(0, Math.min(96, Number(e.target.value) || 0)) * 10) / 10,
                            })
                          }
                          className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between font-semibold">
                        <span>가로 너비 비율 (widthPct)</span>
                        <span className="font-mono-tabular">{selectedFurniture.widthPct}%</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={75}
                        step={0.5}
                        value={selectedFurniture.widthPct}
                        onChange={(e) =>
                          updateFurnitureOverride(selectedFurniture.id, {
                            widthPct: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-[#713D16]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateFurnitureOverride(selectedFurniture.id, {
                            isVisible: !selectedFurniture.isVisible,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                          selectedFurniture.isVisible
                            ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                            : 'border-[#8C2B22]/60 bg-[#F8EEDD] text-[#8C2B22] dark:bg-[#1B110C] dark:text-[#F4ACA4]'
                        }`}
                      >
                        {selectedFurniture.isVisible ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span>{selectedFurniture.isVisible ? '표시 ON' : '숨김 OFF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateFurnitureOverride(selectedFurniture.id, {
                            flipX: !selectedFurniture.flipX,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                          selectedFurniture.flipX
                            ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD]'
                            : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                        }`}
                      >
                        <FlipHorizontal2 className="h-3.5 w-3.5" />
                        <span>좌우 반전</span>
                      </button>

                      <div className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
                        <Layers className="h-3.5 w-3.5" />
                        <span className="font-mono-tabular">L{selectedFurniture.layerOrder}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateFurnitureOverride(selectedFurniture.id, {
                              layerOrder: Math.max(1, selectedFurniture.layerOrder - 1),
                            })
                          }
                          className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]"
                        >
                          뒤
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateFurnitureOverride(selectedFurniture.id, {
                              layerOrder: Math.min(99, selectedFurniture.layerOrder + 1),
                            })
                          }
                          className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]"
                        >
                          앞
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* All 26 Built-in Furniture Toggle Grid */}
                <div className="space-y-2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs lg:col-span-7 dark:border-[#4A3226] dark:bg-[#241711]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#713D16] dark:text-[#AC7D55]">
                      기본 실내 가구 · 소품 목록 ({resolvedSpatialFurniture.filter((f) => f.isVisible).length}/
                      {resolvedSpatialFurniture.length} 표시 중)
                    </span>
                    <span className="text-[10px] opacity-75">
                      빈 카페 모드에서도 원하는 가구만 개별 ON 가능
                    </span>
                  </div>
                  <div className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {resolvedSpatialFurniture.map((furn) => (
                      <div
                        key={furn.id}
                        className={`flex items-center justify-between gap-2 rounded-xs border px-2.5 py-1.5 ${
                          selectedFurnitureId === furn.id
                            ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#1B110C]'
                            : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFurnitureId(furn.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate font-semibold">{furn.label}</p>
                          <p className="font-mono-tabular text-[10px] opacity-70">
                            L{furn.layerOrder} · ({furn.x}%, {furn.y}%) · W{furn.widthPct}%
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateFurnitureOverride(furn.id, {isVisible: !furn.isVisible})
                          }
                          className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                          title={furn.isVisible ? '가구 숨김' : '가구 표시'}
                        >
                          {furn.isVisible ? (
                            <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {selectedZone && (
                  <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs lg:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex items-start justify-between gap-2 border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
                      <div>
                        <p className="font-pixel text-[10px] text-[#713D16] dark:text-[#AC7D55]">
                          SELECTED CLICKABLE ZONE
                        </p>
                        <h4 className="font-bold">
                          {selectedZone.label} ({selectedZone.subLabel})
                        </h4>
                        {selectedZone.primaryFurnitureId && (
                          <p className="mt-0.5 text-[10px] text-[#566B50] dark:text-[#96B78B]">
                            기준 연동 가구: {selectedZone.primaryFurnitureId}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => resetSingleZone(selectedZone.id)}
                        className="shrink-0 rounded-xs border border-[#DCC3A3] px-2 py-1 text-[10px] font-semibold dark:border-[#4A3226]"
                      >
                        전체 기본값 복원
                      </button>
                    </div>

                    <p className="rounded-xs border border-[#DCC3A3]/70 bg-[#F3E6D0]/70 px-2.5 py-1.5 text-[10px] leading-relaxed text-[#5C3A21] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
                      점선 박스를 드래그하면 클릭 영역이, 우측 하단 노란 핸들로 크기가, 이름표(간판)를 드래그하면 메뉴판 표시 위치가 따로 조절됩니다.
                    </p>

                    <div className="space-y-2">
                      <span className="block text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                        1. 클릭 영역 위치 · 크기 (%)
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-semibold">Left X (%)</label>
                          <input
                            type="number"
                            step={0.5}
                            min={0}
                            max={96}
                            value={selectedZone.leftPct}
                            onChange={(e) =>
                              updateZoneOverride(selectedZone.id, {
                                leftPct: Math.max(0, Math.min(96, Number(e.target.value) || 0)),
                              })
                            }
                            className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold">Top Y (%)</label>
                          <input
                            type="number"
                            step={0.5}
                            min={0}
                            max={96}
                            value={selectedZone.topPct}
                            onChange={(e) =>
                              updateZoneOverride(selectedZone.id, {
                                topPct: Math.max(0, Math.min(96, Number(e.target.value) || 0)),
                              })
                            }
                            className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold">Width (%)</label>
                          <input
                            type="number"
                            step={0.5}
                            min={2}
                            max={60}
                            value={selectedZone.widthPct}
                            onChange={(e) =>
                              updateZoneOverride(selectedZone.id, {
                                widthPct: Math.max(2, Math.min(60, Number(e.target.value) || 4)),
                              })
                            }
                            className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold">Height (%)</label>
                          <input
                            type="number"
                            step={0.5}
                            min={3}
                            max={60}
                            value={selectedZone.heightPct}
                            onChange={(e) =>
                              updateZoneOverride(selectedZone.id, {
                                heightPct: Math.max(3, Math.min(60, Number(e.target.value) || 6)),
                              })
                            }
                            className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-[#DCC3A3] pt-2.5 dark:border-[#4A3226]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                          2. 메뉴판 · 간판 이름표 위치
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateZoneOverride(selectedZone.id, {
                              labelAnchor: getDefaultZoneLabelAnchor(selectedZone.id),
                              labelOffsetX: 0,
                              labelOffsetY: 0,
                              showLabel: true,
                            })
                          }
                          className="rounded-xs border border-[#DCC3A3] px-2 py-0.5 text-[10px] font-semibold dark:border-[#4A3226]"
                        >
                          이름표 초기화
                        </button>
                      </div>

                      <div>
                        <label className="mb-1 block text-[10px] font-semibold opacity-80">
                          기준 방향
                        </label>
                        <div className="grid grid-cols-5 gap-1">
                          {(
                            [
                              {id: 'top', label: '위'},
                              {id: 'bottom', label: '아래'},
                              {id: 'left', label: '왼쪽'},
                              {id: 'right', label: '오른쪽'},
                              {id: 'center', label: '가운데'},
                            ] as Array<{id: MenuZoneLabelAnchor; label: string}>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateZoneOverride(selectedZone.id, {
                                  labelAnchor: opt.id,
                                  labelOffsetX: 0,
                                  labelOffsetY: 0,
                                })
                              }
                              className={`rounded-xs border px-1 py-1 text-[10px] font-bold transition-colors ${
                                selectedZone.labelAnchor === opt.id
                                  ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                  : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-semibold">이름표 X 오프셋 (%)</label>
                          <input
                            type="number"
                            step={0.5}
                            min={-80}
                            max={80}
                            value={selectedZone.labelOffsetX}
                            onChange={(e) =>
                              updateZoneOverride(selectedZone.id, {
                                labelOffsetX: Math.max(
                                  -80,
                                  Math.min(80, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold">이름표 Y 오프셋 (%)</label>
                          <input
                            type="number"
                            step={0.5}
                            min={-80}
                            max={80}
                            value={selectedZone.labelOffsetY}
                            onChange={(e) =>
                              updateZoneOverride(selectedZone.id, {
                                labelOffsetY: Math.max(
                                  -80,
                                  Math.min(80, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateZoneOverride(selectedZone.id, {
                            isVisible: !selectedZone.isVisible,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                          selectedZone.isVisible
                            ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                            : 'border-[#8C2B22]/60 bg-[#F8EEDD] text-[#8C2B22] dark:bg-[#1B110C] dark:text-[#F4ACA4]'
                        }`}
                      >
                        {selectedZone.isVisible ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span>{selectedZone.isVisible ? '클릭 영역 ON' : '클릭 영역 OFF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateZoneOverride(selectedZone.id, {
                            showLabel: selectedZone.showLabel === false,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                          selectedZone.showLabel !== false
                            ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                            : 'border-[#8C2B22]/60 bg-[#F8EEDD] text-[#8C2B22] dark:bg-[#1B110C] dark:text-[#F4ACA4]'
                        }`}
                      >
                        {selectedZone.showLabel !== false ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span>{selectedZone.showLabel !== false ? '이름표 ON' : '이름표 OFF'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs lg:col-span-7 dark:border-[#4A3226] dark:bg-[#241711]">
                  <span className="block font-bold text-[#713D16] dark:text-[#AC7D55]">
                    {spatialScene === 'exterior' ? '실외' : '실내'} 메뉴 간판 · 클릭 영역 목록 (
                    {resolvedSpatialZones.length}개)
                  </span>
                  <div className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {resolvedSpatialZones.map((zone) => {
                      const hasManualOverride = Boolean(spatialDraft.zoneOverrides[zone.id]);
                      const hasCustomLabel =
                        zone.labelAnchor !== getDefaultZoneLabelAnchor(zone.id) ||
                        zone.labelOffsetX !== 0 ||
                        zone.labelOffsetY !== 0 ||
                        zone.showLabel === false;
                      return (
                        <div
                          key={zone.id}
                          className={`flex items-center justify-between gap-2 rounded-xs border px-2.5 py-1.5 ${
                            selectedZoneId === zone.id
                              ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#1B110C]'
                              : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedZoneId(zone.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate font-bold">
                              {zone.label}
                              {hasManualOverride ? ' · 수동' : ''}
                            </p>
                            <p className="font-mono-tabular text-[10px] opacity-70">
                              영역 ({zone.leftPct}%, {zone.topPct}%) · {zone.widthPct}×{zone.heightPct}%
                              {hasCustomLabel ? ' · 이름표 조정됨' : ''}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateZoneOverride(zone.id, {isVisible: !zone.isVisible})
                            }
                            className="rounded-xs border border-[#DCC3A3] p-1 dark:border-[#4A3226]"
                            title={zone.isVisible ? '영역 끄기' : '영역 켜기'}
                          >
                            {zone.isVisible ? (
                              <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Lightbox Original Size / Zoom Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="도트 이미지 원본 확대 미리보기"
        >
          <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border-2 border-[#AC7D55] bg-[#FBF5EA] text-[#302019] shadow-2xl dark:bg-[#241711] dark:text-[#F8EEDD]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-3 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
              <div>
                <p className="font-bold text-sm">{previewItem.name}</p>
                <p className="font-mono-tabular text-[11px] opacity-75">
                  {PIXEL_CATEGORY_LABEL_MAP[previewItem.category]} ·{' '}
                  {isSupportedPixelImageFormatHint(previewItem.imageUrl)}
                  {previewDims ? ` · ${previewDims.w}×${previewDims.h}px` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['fit', 1, 2, 3] as const).map((z) => (
                  <button
                    key={String(z)}
                    type="button"
                    onClick={() => setPreviewZoom(z)}
                    className={`rounded-xs border px-2 py-1 font-mono-tabular text-[11px] font-bold ${
                      previewZoom === z
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]'
                    }`}
                  >
                    {z === 'fit' ? '맞춤' : `${z}x`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="ml-2 rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                  aria-label="미리보기 닫기"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              style={CHECKERBOARD_STYLE}
              className="flex min-h-[300px] flex-1 items-center justify-center overflow-auto p-6"
            >
              <img
                src={previewItem.imageUrl}
                alt={previewItem.name}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setPreviewDims({w: img.naturalWidth, h: img.naturalHeight});
                  }
                }}
                style={
                  previewZoom === 'fit'
                    ? undefined
                    : previewDims
                      ? {
                          width: `${previewDims.w * previewZoom}px`,
                          height: `${previewDims.h * previewZoom}px`,
                        }
                      : {transform: `scale(${previewZoom})`}
                }
                className={`pixel-art ${
                  previewZoom === 'fit' ? 'max-h-[60dvh] max-w-full object-contain' : ''
                }`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCC3A3] bg-[#F8EEDD] px-4 py-2.5 text-[11px] dark:border-[#4A3226] dark:bg-[#1B110C]">
              <span className="min-w-0 flex-1 truncate font-mono-tabular opacity-80">
                {previewItem.imageUrl}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUrl(previewItem.id, previewItem.imageUrl)}
                className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-2.5 py-1 font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                <Copy className="h-3 w-3" />
                <span>URL 복사</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Picker Modal for Adding Decor Placements */}
      <PixelCollectionPickerModal
        isOpen={decorVaultPickerOpen}
        items={items}
        works={works}
        title={`${studioScene === 'exterior' ? '실외' : '실내'} 무대에 추가할 도트 이미지 선택`}
        initialCategoryFilter="all"
        onSelect={(asset) => void handleAddAssetToDecorStage(asset)}
        onClose={() => setDecorVaultPickerOpen(false)}
      />

      {/* Pairing Menu Image Picker Modal for Decor Studio */}
      {decorMenuPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="페어링 메뉴에서 카페 장식 이미지 선택"
          onClick={() => setDecorMenuPickerOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#F8EEDD] text-[#302019] shadow-2xl dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-3 dark:border-[#4A3226] dark:bg-[#241711]">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#713D16] dark:text-[#F5DFA4]">
                  <Coffee className="h-4 w-4" />
                  <span>페어링 메뉴 이미지로 카페 장식 추가</span>
                </h3>
                <p className="mt-0.5 text-[11px] opacity-80">
                  메뉴에 등록된 이미지를 {studioScene === 'exterior' ? '실외' : '실내'} 무대에 배치합니다. 작품과 연결된 메뉴는 작품 링크가 자동으로 설정됩니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDecorMenuPickerOpen(false)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                aria-label="닫기"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#DCC3A3] p-3 dark:border-[#4A3226]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-60" />
                <input
                  type="text"
                  value={decorMenuSearch}
                  onChange={(e) => setDecorMenuSearch(e.target.value)}
                  placeholder="메뉴명, 분류, 연결 작품 검색..."
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pl-8 pr-3 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {filteredPairingMenusForDecor.length === 0 ? (
                <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#FBF5EA] p-8 text-center text-xs opacity-75 dark:border-[#4A3226] dark:bg-[#241711]">
                  {pairingMenusWithImages.length === 0
                    ? '이미지가 등록된 페어링 메뉴가 없습니다. 작품 관리 → 페어링 메뉴 탭에서 메뉴 이미지를 먼저 등록해 주세요.'
                    : '검색 조건에 맞는 페어링 메뉴가 없습니다.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {filteredPairingMenusForDecor.map((menu) => {
                    const linkedList = linkedWorksByPairingMenuId.get(menu.id) ?? [];
                    return (
                      <button
                        key={menu.id}
                        type="button"
                        onClick={() => void handleAddMenuToDecorStage(menu)}
                        className="flex items-center gap-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 text-left text-xs transition-colors hover:border-[#713D16] hover:bg-[#EFE0C6] dark:border-[#4A3226] dark:bg-[#241711] dark:hover:border-[#AC7D55] dark:hover:bg-[#332118]"
                      >
                        <div
                          style={CHECKERBOARD_STYLE}
                          className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] p-0.5 dark:border-[#4A3226]"
                        >
                          <img
                            src={menu.imageUrl}
                            alt={menu.name}
                            referrerPolicy="no-referrer"
                            className="pixel-art h-full w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                              {PAIRING_CATEGORY_LABELS[menu.category]}
                            </span>
                            <span className="truncate font-bold">{menu.name}</span>
                          </div>
                          {linkedList.length > 0 ? (
                            <p className="mt-0.5 truncate text-[10px] font-semibold text-[#3D5237] dark:text-[#96B78B]">
                              연결 작품: {linkedList.map((w) => w.title).join(', ')}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[10px] opacity-60">연결된 작품 없음 (배치 후 지정 가능)</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
