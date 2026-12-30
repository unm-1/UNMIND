import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  ChevronRight,
  Coffee,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  GripVertical,
  Link2,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {
  compareNotesRecentFirst,
  firestoreService,
  makeSafeDocId,
} from '../../services/firestoreService';
import {getViewCount} from '../../services/viewCountService';
import type {
  AssetSlot,
  BaristaNote,
  DessertSelectionMode,
  P2FlavorProfile,
  PairingMenuCategory,
  PairingMenuItem,
  PairingSelectionMode,
  PixelCollectionItem,
  ReceiptEntry,
  RoastLevelCode,
  RoastStage,
  RoastingProject,
  SiteSettingsConfig,
  WorkExternalLink,
  WorkExternalLinkKind,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../../types/cafe';
import {
  createEmptyFlavorProfile,
  FLAVOR_AXIS_META,
  makePairingLookupKey,
  normalizeFlavorProfile,
  PAIRING_CATEGORY_LABELS,
  PAIRING_MENU_MAX_ITEMS,
  resolveWorkFlavorMetrics,
  resolveWorkPairing,
  resolveWorkRoast,
  ROAST_DISCLAIMER_TEXT,
  ROAST_LEVEL_MAP,
  ROAST_LEVEL_OPTIONS,
  sanitizePairingMenuCatalog,
} from '../../utils/roastingPairing';
import {
  EXTERNAL_LINK_KIND_LABELS,
  getKstTodayDotDate,
  isWorkInSeries,
  normalizeWorkSortMode,
  resolveEffectiveSeriesCatalog,
  sanitizeCatalogUrl,
  sortSeriesByMode,
  sortWorksByMode,
  WORK_SORT_MODE_LABELS,
} from '../../utils/workCatalog';
import {getRoastStageForProgress, ROAST_STAGE_OPTIONS} from '../../utils/roastingStage';
import {
  makePixelCollectionId,
  normalizeUrlForDuplicateCheck,
  sanitizePixelCollectionItem,
} from '../../utils/pixelCollection';
import {
  CoffeeBeanSvg,
  FlavorBeanDots,
  RoastBeanVisual,
} from '../common/RoastingPairingVisuals';
import {SafeImage} from '../common/SafeImage';
import {SafeMarkdown, splitMarkdownIntoParagraphs} from '../common/SafeMarkdown';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';
import {AdminPairingMenuTab} from './AdminPairingMenuTab';
import {PixelCollectionPickerModal} from './AdminPixelCollectionSection';
import {MarkdownEditorField} from './MarkdownEditorField';
import {MediaUrlFieldActions} from './MediaUrlFieldActions';

interface AdminWorksSectionProps {
  works: WorkItem[];
  siteSettings: SiteSettingsConfig;
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  assets: Record<string, AssetSlot>;
  pixelCollection?: PixelCollectionItem[];
  postViews?: Record<string, number>;
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

type WorksSubTab = 'works' | 'pairing' | 'roasting' | 'notes' | 'receipts';

const SORT_OPTIONS: WorkSortMode[] = [
  'manual',
  'latest_release',
  'oldest_release',
  'work_updated',
  'title_asc',
];

const LINK_PRESETS: Array<{kind: WorkExternalLinkKind; label: string}> = [
  {kind: 'intro', label: '작품 소개 사이트'},
  {kind: 'ost', label: '작품 OST 듣기'},
  {kind: 'archive', label: '설정 아카이브'},
];

export const AdminWorksSection: React.FC<AdminWorksSectionProps> = ({
  works,
  siteSettings,
  roasting,
  notes,
  receipts,
  assets,
  pixelCollection = [],
  postViews,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [subTab, setSubTab] = useState<WorksSubTab>('works');

  // Series management state
  const [showSeriesPanel, setShowSeriesPanel] = useState(false);
  const [editingSeries, setEditingSeries] = useState<WorkSeriesItem | null>(null);
  const [isNewSeries, setIsNewSeries] = useState(false);
  const [dragSeriesId, setDragSeriesId] = useState<string | null>(null);
  const [dragOverSeriesTarget, setDragOverSeriesTarget] = useState<{
    seriesId: string;
    position: 'before' | 'after';
  } | null>(null);

  // Filter, collapse, sort state
  const activeSortMode = normalizeWorkSortMode(siteSettings.menuSortMode);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeriesId, setFilterSeriesId] = useState<string>('ALL');
  const [filterVisibility, setFilterVisibility] = useState<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL');
  const [collapsedSeries, setCollapsedSeries] = useState<Record<string, boolean>>({});
  const [dragWorkState, setDragWorkState] = useState<{workId: string; groupKey: string} | null>(
    null
  );
  const [dragOverWorkTarget, setDragOverWorkTarget] = useState<{
    workId?: string;
    groupKey: string;
    position: 'before' | 'after' | 'header';
  } | null>(null);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);
  const [optimisticSeriesCatalog, setOptimisticSeriesCatalog] = useState<WorkSeriesItem[] | null>(
    null
  );
  const [optimisticWorks, setOptimisticWorks] = useState<WorkItem[] | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!orderBusy) {
      setOptimisticSeriesCatalog(null);
    }
  }, [siteSettings.seriesCatalog, orderBusy]);

  useEffect(() => {
    if (!orderBusy) {
      setOptimisticWorks(null);
    }
  }, [works, orderBusy]);

  // Work editor state
  const [editingWork, setEditingWork] = useState<WorkItem | null>(null);
  const [isNewWork, setIsNewWork] = useState(false);
  const [tagsText, setTagsText] = useState('');
  const [tastingText, setTastingText] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [convertDrinkCategory, setConvertDrinkCategory] = useState<'coffee' | 'tea' | 'non_coffee'>(
    'coffee'
  );
  const [pairingConvertBusy, setPairingConvertBusy] = useState(false);
  const [pairingPixelPickerOpen, setPairingPixelPickerOpen] = useState(false);

  // Secondary sub-editors
  const [editingRoast, setEditingRoast] = useState<RoastingProject | null>(null);
  const [isNewRoast, setIsNewRoast] = useState(false);
  const [roastStageManual, setRoastStageManual] = useState(false);
  const [editingNote, setEditingNote] = useState<BaristaNote | null>(null);
  const [isNewNote, setIsNewNote] = useState(false);
  const [noteBodyText, setNoteBodyText] = useState('');
  const [editingReceipt, setEditingReceipt] = useState<ReceiptEntry | null>(null);
  const [isNewReceipt, setIsNewReceipt] = useState(false);

  const currentWorks = optimisticWorks ?? works;
  const currentConfiguredSeries = optimisticSeriesCatalog ?? siteSettings.seriesCatalog;
  const pairingMenuCatalog = useMemo(
    () => sanitizePairingMenuCatalog(siteSettings.pairingMenuCatalog),
    [siteSettings.pairingMenuCatalog]
  );
  const beverageMenus = useMemo(
    () => pairingMenuCatalog.filter((m) => m.category !== 'dessert'),
    [pairingMenuCatalog]
  );
  const dessertMenus = useMemo(
    () => pairingMenuCatalog.filter((m) => m.category === 'dessert'),
    [pairingMenuCatalog]
  );

  const effectiveSeries = useMemo(
    () => resolveEffectiveSeriesCatalog(currentWorks, currentConfiguredSeries),
    [currentWorks, currentConfiguredSeries]
  );

  const manualSeriesList = useMemo(
    () =>
      [...effectiveSeries].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko')
      ),
    [effectiveSeries]
  );

  const orderedSeries = useMemo(
    () => sortSeriesByMode(effectiveSeries, currentWorks, activeSortMode, false),
    [effectiveSeries, currentWorks, activeSortMode]
  );

  const groupedBuckets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchesFilters = (w: WorkItem) => {
      if (filterVisibility === 'PUBLIC' && w.isPublic === false) return false;
      if (filterVisibility === 'PRIVATE' && w.isPublic !== false) return false;
      if (q) {
        const hay = [w.title, w.koreanTitle, w.code, w.genre, w.seriesName ?? '', w.subtitle]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const assignedIds = new Set<string>();
    const seriesBuckets: Array<{
      groupKey: string;
      series: WorkSeriesItem;
      allItems: WorkItem[];
      visibleItems: WorkItem[];
    }> = [];

    orderedSeries.forEach((series) => {
      const members = currentWorks.filter((w) => isWorkInSeries(w, series));
      members.forEach((m) => assignedIds.add(m.id));
      const sortedMembers = sortWorksByMode(members, activeSortMode);
      const visible = sortedMembers.filter(matchesFilters);

      if (filterSeriesId !== 'ALL' && filterSeriesId !== series.id) {
        return;
      }
      if ((q || filterVisibility !== 'ALL') && visible.length === 0) {
        return;
      }
      seriesBuckets.push({
        groupKey: series.id,
        series,
        allItems: sortedMembers,
        visibleItems: visible,
      });
    });

    const uncategorizedAll = sortWorksByMode(
      currentWorks.filter((w) => !assignedIds.has(w.id)),
      activeSortMode
    );
    const uncategorizedVisible = uncategorizedAll.filter(matchesFilters);

    const showUncategorized =
      (filterSeriesId === 'ALL' || filterSeriesId === 'UNASSIGNED') &&
      (!q && filterVisibility === 'ALL' ? true : uncategorizedVisible.length > 0);

    return {
      seriesBuckets,
      uncategorizedAll,
      uncategorizedVisible,
      showUncategorized,
    };
  }, [currentWorks, orderedSeries, activeSortMode, searchQuery, filterSeriesId, filterVisibility]);

  const isReorderAllowed =
    activeSortMode === 'manual' &&
    !searchQuery.trim() &&
    filterVisibility === 'ALL';

  /* ------------------------------------------------------------------------ */
  /* SERIES CRUD & REORDER                                                    */
  /* ------------------------------------------------------------------------ */

  const startNewSeries = () => {
    setIsNewSeries(true);
    setEditingSeries({
      id: makeSafeDocId('ser'),
      name: '',
      description: '',
      coverUrl: '',
      sortOrder: effectiveSeries.length + 1,
      isPublic: true,
    });
    setShowSeriesPanel(true);
    onDirtyChange(true);
  };

  const handleSaveSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeries || !editingSeries.name.trim()) {
      onToast('error', '시리즈명을 입력해 주세요.');
      return;
    }
    const rawCover = (editingSeries.coverUrl ?? '').trim();
    if (rawCover && !sanitizeCatalogUrl(rawCover)) {
      onToast('error', '시리즈 대표 이미지 URL은 https:// 또는 / 경로만 허용됩니다.');
      return;
    }

    setSaving(true);
    try {
      const cleanName = editingSeries.name.trim();
      const cleanCover = rawCover ? sanitizeCatalogUrl(rawCover) : '';
      const updatedItem: WorkSeriesItem = {
        id: editingSeries.id,
        name: cleanName,
        description: editingSeries.description.trim(),
        ...(cleanCover ? {coverUrl: cleanCover} : {}),
        sortOrder: Number.isFinite(editingSeries.sortOrder)
          ? editingSeries.sortOrder
          : effectiveSeries.length + 1,
        isPublic: editingSeries.isPublic !== false,
      };

      const nextSeriesList = isNewSeries
        ? [...effectiveSeries, updatedItem]
        : effectiveSeries.map((s) => (s.id === updatedItem.id ? updatedItem : s));

      const affectedWorks = works
        .filter((w) => isWorkInSeries(w, updatedItem))
        .map((w) => ({
          ...w,
          seriesId: updatedItem.id,
          seriesName: cleanName,
        }));

      await firestoreService.saveMenuAndSeriesState({
        seriesCatalog: nextSeriesList.map((s, idx) => ({
          ...s,
          sortOrder: Number.isFinite(s.sortOrder) ? s.sortOrder : idx + 1,
        })),
        workUpdates: affectedWorks,
        auditLabel: isNewSeries ? `시리즈 생성: ${cleanName}` : `시리즈 수정: ${cleanName}`,
      });

      onDirtyChange(false);
      setEditingSeries(null);
      await onReload();
      onToast('success', `"${cleanName}" 시리즈가 저장되었습니다.`);
    } catch (err) {
      onToast('error', `시리즈 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleMoveSeriesOrder = async (index: number, delta: -1 | 1) => {
    if (orderBusy) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= manualSeriesList.length) return;
    const copy = [...manualSeriesList];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const reindexed = copy.map((s, idx) => ({...s, sortOrder: idx + 1}));

    const prevOptimistic = optimisticSeriesCatalog;
    setOptimisticSeriesCatalog(reindexed);
    setOrderBusy(true);
    try {
      await firestoreService.saveMenuAndSeriesState({
        seriesCatalog: reindexed,
        auditLabel: `시리즈 순서 변경: ${moved.name}`,
      });
      await onReload();
      setOptimisticSeriesCatalog(null);
      onToast(
        'info',
        activeSortMode === 'manual'
          ? '시리즈 노출 순서를 변경했습니다.'
          : '시리즈 수동 노출 순서를 저장했습니다. (수동 정렬 모드 전환 시 메뉴판에 반영됩니다.)'
      );
    } catch (err) {
      setOptimisticSeriesCatalog(prevOptimistic);
      onToast('error', `시리즈 순서 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setOrderBusy(false);
    }
  };

  const handleDropSeriesOrder = async (
    sourceSeriesId: string,
    targetSeriesId: string,
    position: 'before' | 'after' = 'before'
  ) => {
    if (orderBusy || !sourceSeriesId || sourceSeriesId === targetSeriesId) {
      setDragSeriesId(null);
      setDragOverSeriesTarget(null);
      return;
    }
    const fromIdx = manualSeriesList.findIndex((s) => s.id === sourceSeriesId);
    const rawToIdx = manualSeriesList.findIndex((s) => s.id === targetSeriesId);
    setDragSeriesId(null);
    setDragOverSeriesTarget(null);
    if (fromIdx < 0 || rawToIdx < 0) return;

    const copy = [...manualSeriesList];
    const [moved] = copy.splice(fromIdx, 1);
    const adjustedBaseIdx = rawToIdx > fromIdx ? rawToIdx - 1 : rawToIdx;
    const insertIdx = position === 'after' ? adjustedBaseIdx + 1 : adjustedBaseIdx;
    copy.splice(Math.max(0, Math.min(copy.length, insertIdx)), 0, moved);
    const reindexed = copy.map((s, idx) => ({...s, sortOrder: idx + 1}));

    const prevOptimistic = optimisticSeriesCatalog;
    setOptimisticSeriesCatalog(reindexed);
    setOrderBusy(true);
    try {
      await firestoreService.saveMenuAndSeriesState({
        seriesCatalog: reindexed,
        auditLabel: `시리즈 드래그 정렬: ${moved.name}`,
      });
      await onReload();
      setOptimisticSeriesCatalog(null);
      onToast(
        'info',
        activeSortMode === 'manual'
          ? `"${moved.name}" 시리즈 순서를 변경했습니다.`
          : `"${moved.name}" 시리즈 수동 순서를 저장했습니다. (수동 정렬 모드 전환 시 반영됩니다.)`
      );
    } catch (err) {
      setOptimisticSeriesCatalog(prevOptimistic);
      onToast('error', `시리즈 순서 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setOrderBusy(false);
    }
  };

  const handleStartSeriesPointerDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    sourceSeriesId: string
  ) => {
    if (orderBusy) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    activeDragCleanupRef.current?.();
    setDragSeriesId(sourceSeriesId);
    setDragOverSeriesTarget(null);

    let lastTarget: {seriesId: string; position: 'before' | 'after'} | null = null;

    const handleMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const row = el?.closest('[data-series-drop-id]') as HTMLElement | null;
      if (!row) {
        lastTarget = null;
        setDragOverSeriesTarget(null);
        return;
      }
      const targetId = row.dataset.seriesDropId || '';
      if (!targetId || targetId === sourceSeriesId) {
        lastTarget = null;
        setDragOverSeriesTarget(null);
        return;
      }
      const rect = row.getBoundingClientRect();
      const position: 'before' | 'after' =
        ev.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      lastTarget = {seriesId: targetId, position};
      setDragOverSeriesTarget(lastTarget);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      activeDragCleanupRef.current = null;
    };

    const handleUp = () => {
      cleanup();
      if (lastTarget) {
        void handleDropSeriesOrder(sourceSeriesId, lastTarget.seriesId, lastTarget.position);
      } else {
        setDragSeriesId(null);
        setDragOverSeriesTarget(null);
      }
    };

    const handleCancel = () => {
      cleanup();
      setDragSeriesId(null);
      setDragOverSeriesTarget(null);
    };

    activeDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
  };

  const handleDeleteSeries = (series: WorkSeriesItem) => {
    const members = works.filter((w) => isWorkInSeries(w, series));
    onRequestConfirm({
      title: '시리즈 삭제 확인',
      description: `"${series.name}" 시리즈를 삭제하시겠습니까? 소속된 작품 ${members.length}편은 삭제되지 않고 '미분류' 상태로 안전하게 이동됩니다.`,
      confirmLabel: '시리즈 삭제 (작품 유지)',
      danger: true,
      onConfirm: async () => {
        try {
          const nextSeriesList = effectiveSeries
            .filter((s) => s.id !== series.id)
            .map((s, idx) => ({...s, sortOrder: idx + 1}));

          const unassignedWorks = members.map((w) => ({
            ...w,
            seriesId: '',
            seriesName: '',
          }));

          await firestoreService.saveMenuAndSeriesState({
            seriesCatalog: nextSeriesList,
            workUpdates: unassignedWorks,
            auditLabel: `시리즈 삭제(작품 미분류 이동): ${series.name}`,
          });
          await onReload();
          onToast(
            'success',
            `"${series.name}" 시리즈를 삭제하고 작품 ${members.length}편을 미분류로 이동했습니다.`
          );
        } catch (err) {
          onToast('error', `시리즈 삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  /* ------------------------------------------------------------------------ */
  /* SORT MODE & WORK ORDERING                                                */
  /* ------------------------------------------------------------------------ */

  const handleChangeSortMode = async (nextMode: WorkSortMode) => {
    if (orderBusy) return;
    setOrderBusy(true);
    try {
      await firestoreService.saveMenuAndSeriesState({
        menuSortMode: nextMode,
        auditLabel: `작품 메뉴 정렬 변경: ${WORK_SORT_MODE_LABELS[nextMode]}`,
      });
      await onReload();
      onToast(
        'success',
        `메뉴 정렬을 "${WORK_SORT_MODE_LABELS[nextMode]}"으로 저장했습니다. (기존 수동 정렬값 보존)`
      );
    } catch (err) {
      onToast('error', `정렬 설정 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setOrderBusy(false);
    }
  };

  const buildGroupReindexResult = (
    groupKey: string,
    reorderedGroupWorks: WorkItem[]
  ) => {
    const assignedIds = new Set<string>();
    const combinedOrder: WorkItem[] = [];

    manualSeriesList.forEach((ser) => {
      const members =
        ser.id === groupKey
          ? reorderedGroupWorks
          : sortWorksByMode(
              currentWorks.filter((w) => isWorkInSeries(w, ser)),
              'manual'
            );
      members.forEach((m) => {
        assignedIds.add(m.id);
        combinedOrder.push(m);
      });
    });

    const uncategorized =
      groupKey === 'UNASSIGNED'
        ? reorderedGroupWorks
        : sortWorksByMode(
            currentWorks.filter((w) => !assignedIds.has(w.id)),
            'manual'
          );
    uncategorized.forEach((m) => combinedOrder.push(m));

    const sortOrderById = new Map<string, number>();
    const updates = combinedOrder.map((w, idx) => {
      const nextSortOrder = idx + 1;
      sortOrderById.set(w.id, nextSortOrder);
      return {
        id: w.id,
        sortOrder: nextSortOrder,
      };
    });

    const optimisticList = currentWorks.map((w) =>
      sortOrderById.has(w.id) ? {...w, sortOrder: sortOrderById.get(w.id)!} : w
    );

    return {updates, optimisticList};
  };

  const handleMoveWorkInGroup = async (
    groupKey: string,
    groupWorks: WorkItem[],
    index: number,
    delta: -1 | 1
  ) => {
    if (orderBusy) return;
    if (!isReorderAllowed) {
      onToast('info', '수동 정렬 모드 및 전체 보기 상태에서만 순서를 변경할 수 있습니다.');
      return;
    }
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= groupWorks.length) return;

    const copy = [...groupWorks];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);

    const {updates, optimisticList} = buildGroupReindexResult(groupKey, copy);
    const prevOptimisticWorks = optimisticWorks;
    setOptimisticWorks(optimisticList);
    setOrderBusy(true);
    try {
      await firestoreService.reorderWorksManualBatch(updates, `작품 순서 이동: ${moved.title}`);
      await onReload();
      setOptimisticWorks(null);
      onToast('info', `"${moved.title}" 표시 순서를 변경했습니다.`);
    } catch (err) {
      setOptimisticWorks(prevOptimisticWorks);
      onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setOrderBusy(false);
    }
  };

  const handleDropWorkTarget = async (
    sourceWorkId: string,
    sourceGroupKey: string,
    target: {workId?: string; groupKey: string; position: 'before' | 'after' | 'header'}
  ) => {
    setDragWorkState(null);
    setDragOverWorkTarget(null);

    if (orderBusy) return;
    if (!isReorderAllowed) {
      onToast('info', '수동 정렬 모드 및 전체 보기(검색 해제) 상태에서만 드래그 정렬이 가능합니다.');
      return;
    }

    const sourceWork = currentWorks.find((w) => w.id === sourceWorkId);
    if (!sourceWork) return;

    const getGroupMembers = (gKey: string): WorkItem[] => {
      if (gKey === 'UNASSIGNED') {
        const assigned = new Set<string>();
        manualSeriesList.forEach((ser) => {
          currentWorks.filter((w) => isWorkInSeries(w, ser)).forEach((w) => assigned.add(w.id));
        });
        return sortWorksByMode(
          currentWorks.filter((w) => !assigned.has(w.id)),
          'manual'
        );
      }
      const ser = manualSeriesList.find((s) => s.id === gKey);
      if (!ser) return [];
      return sortWorksByMode(
        currentWorks.filter((w) => isWorkInSeries(w, ser)),
        'manual'
      );
    };

    // Case 1: Reorder within same group
    if (sourceGroupKey === target.groupKey) {
      if (target.position === 'header' || !target.workId || target.workId === sourceWorkId) {
        return;
      }
      const groupWorks = getGroupMembers(sourceGroupKey);
      const fromIdx = groupWorks.findIndex((w) => w.id === sourceWorkId);
      const rawToIdx = groupWorks.findIndex((w) => w.id === target.workId);
      if (fromIdx < 0 || rawToIdx < 0) return;

      const copy = [...groupWorks];
      const [moved] = copy.splice(fromIdx, 1);
      const adjustedBaseIdx = rawToIdx > fromIdx ? rawToIdx - 1 : rawToIdx;
      const insertIdx = target.position === 'after' ? adjustedBaseIdx + 1 : adjustedBaseIdx;
      copy.splice(Math.max(0, Math.min(copy.length, insertIdx)), 0, moved);

      const {updates, optimisticList} = buildGroupReindexResult(sourceGroupKey, copy);
      const prevOptimisticWorks = optimisticWorks;
      setOptimisticWorks(optimisticList);
      setOrderBusy(true);
      try {
        await firestoreService.reorderWorksManualBatch(updates, `작품 드래그 정렬: ${moved.title}`);
        await onReload();
        setOptimisticWorks(null);
        onToast('info', `"${moved.title}" 순서를 변경했습니다.`);
      } catch (err) {
        setOptimisticWorks(prevOptimisticWorks);
        onToast('error', `드래그 정렬 실패: ${formatSafeErrorMessage(err)}`);
      } finally {
        setOrderBusy(false);
      }
      return;
    }

    // Case 2: Move across series (or into UNASSIGNED) and place at target position
    const targetSeries =
      target.groupKey === 'UNASSIGNED'
        ? undefined
        : manualSeriesList.find((s) => s.id === target.groupKey);
    const updatedSource: WorkItem = {
      ...sourceWork,
      seriesId: targetSeries ? targetSeries.id : '',
      seriesName: targetSeries ? targetSeries.name : '',
    };

    const destGroup = getGroupMembers(target.groupKey).filter((w) => w.id !== sourceWorkId);
    let insertIdx = 0;
    if (target.position !== 'header' && target.workId) {
      const idx = destGroup.findIndex((w) => w.id === target.workId);
      if (idx >= 0) {
        insertIdx = target.position === 'after' ? idx + 1 : idx;
      } else {
        insertIdx = destGroup.length;
      }
    }
    destGroup.splice(Math.max(0, Math.min(destGroup.length, insertIdx)), 0, updatedSource);

    const assignedIds = new Set<string>();
    const combined: WorkItem[] = [];
    manualSeriesList.forEach((ser) => {
      const members =
        ser.id === target.groupKey
          ? destGroup
          : sortWorksByMode(
              currentWorks.filter((w) => w.id !== sourceWorkId && isWorkInSeries(w, ser)),
              'manual'
            );
      members.forEach((m) => {
        assignedIds.add(m.id);
        combined.push(m);
      });
    });
    const uncategorized =
      target.groupKey === 'UNASSIGNED'
        ? destGroup
        : sortWorksByMode(
            currentWorks.filter((w) => w.id !== sourceWorkId && !assignedIds.has(w.id)),
            'manual'
          );
    uncategorized.forEach((m) => combined.push(m));

    const orderUpdates = combined.map((w, idx) => ({id: w.id, sortOrder: idx + 1}));
    const orderById = new Map(orderUpdates.map((u) => [u.id, u.sortOrder]));
    const optimisticList = currentWorks.map((w) =>
      w.id === sourceWorkId
        ? {...updatedSource, sortOrder: orderById.get(w.id) ?? w.sortOrder}
        : orderById.has(w.id)
          ? {...w, sortOrder: orderById.get(w.id)!}
          : w
    );

    const prevOptimisticWorks = optimisticWorks;
    setOptimisticWorks(optimisticList);
    setOrderBusy(true);
    try {
      await firestoreService.saveWorkWithMeta(
        {...updatedSource, sortOrder: orderById.get(sourceWorkId) ?? updatedSource.sortOrder},
        false,
        {stampSiteEdited: false}
      );
      await firestoreService.reorderWorksManualBatch(
        orderUpdates,
        `작품 시리즈 드래그 이동: ${sourceWork.title}`
      );
      await onReload();
      setOptimisticWorks(null);
      onToast(
        'success',
        targetSeries
          ? `"${sourceWork.title}" 작품을 "${targetSeries.name}" 시리즈로 이동했습니다.`
          : `"${sourceWork.title}" 작품을 단독·미분류로 이동했습니다.`
      );
    } catch (err) {
      setOptimisticWorks(prevOptimisticWorks);
      onToast('error', `드래그 이동 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setOrderBusy(false);
    }
  };

  const handleStartWorkPointerDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    workId: string,
    groupKey: string
  ) => {
    if (orderBusy) return;
    if (!isReorderAllowed) {
      onToast('info', '수동 정렬 모드 및 검색 해제 상태에서만 드래그 정렬이 가능합니다.');
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    activeDragCleanupRef.current?.();
    setDragWorkState({workId, groupKey});
    setDragOverWorkTarget(null);

    let lastTarget: {
      workId?: string;
      groupKey: string;
      position: 'before' | 'after' | 'header';
    } | null = null;

    const handleMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const workRow = el?.closest('[data-work-drop-id]') as HTMLElement | null;
      if (workRow) {
        const targetWorkId = workRow.dataset.workDropId || '';
        const targetGroupKey = workRow.dataset.workGroupKey || '';
        if (!targetWorkId || !targetGroupKey || targetWorkId === workId) {
          lastTarget = null;
          setDragOverWorkTarget(null);
          return;
        }
        const rect = workRow.getBoundingClientRect();
        const position: 'before' | 'after' =
          ev.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        lastTarget = {workId: targetWorkId, groupKey: targetGroupKey, position};
        setDragOverWorkTarget(lastTarget);
        return;
      }
      const headerEl = el?.closest('[data-series-bucket-key]') as HTMLElement | null;
      if (headerEl) {
        const targetGroupKey = headerEl.dataset.seriesBucketKey || '';
        if (targetGroupKey && targetGroupKey !== groupKey) {
          lastTarget = {groupKey: targetGroupKey, position: 'header'};
          setDragOverWorkTarget(lastTarget);
          return;
        }
      }
      lastTarget = null;
      setDragOverWorkTarget(null);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      activeDragCleanupRef.current = null;
    };

    const handleUp = () => {
      cleanup();
      if (lastTarget) {
        void handleDropWorkTarget(workId, groupKey, lastTarget);
      } else {
        setDragWorkState(null);
        setDragOverWorkTarget(null);
      }
    };

    const handleCancel = () => {
      cleanup();
      setDragWorkState(null);
      setDragOverWorkTarget(null);
    };

    activeDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
  };

  const handleMoveWorkToSeries = async (work: WorkItem, nextSeriesId: string) => {
    if (orderBusy) return;
    const matchedSeries = effectiveSeries.find((s) => s.id === nextSeriesId);
    const nextWork: WorkItem = {
      ...work,
      seriesId: matchedSeries ? matchedSeries.id : '',
      seriesName: matchedSeries ? matchedSeries.name : '',
    };
    setOrderBusy(true);
    try {
      await firestoreService.saveWorkWithMeta(nextWork, false, {stampSiteEdited: false});
      await onReload();
      onToast(
        'success',
        matchedSeries
          ? `"${work.title}" 작품을 "${matchedSeries.name}" 시리즈로 이동했습니다.`
          : `"${work.title}" 작품을 미분류로 이동했습니다.`
      );
    } catch (err) {
      onToast('error', `시리즈 이동 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setOrderBusy(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /* WORK EDITOR HANDLERS                                                     */
  /* ------------------------------------------------------------------------ */

  const startNewWork = () => {
    const nextOrder = works.length + 1;
    const blank: WorkItem = {
      id: makeSafeDocId('work'),
      code: `WRK-${String(nextOrder).padStart(2, '0')}`,
      title: '',
      koreanTitle: '',
      subtitle: '',
      seriesId: '',
      seriesName: '',
      category: 'signature',
      genre: '스토리챗 · 로맨스',
      format: '스토리챗',
      roastLevel: '',
      roastLevelCode: undefined,
      tastingNotes: [],
      tags: [],
      releasedAt: getKstTodayDotDate(),
      workUpdatedAt: '',
      siteEditedAt: '',
      isNew: true,
      isFeatured: false,
      isSeasonal: false,
      isPublic: true,
      showExternalLinks: true,
      sortOrder: nextOrder,
      coverAssetKey: 'coverLaTrinita',
      thumbnailUrl: '',
      summary: '',
      pairingDrink: '',
      pairingDrinkMode: 'unset',
      pairingDrinkId: '',
      pairingDrinkCustom: '',
      pairingDrinkName: '',
      pairingDessertMode: 'unset',
      pairingDessertId: '',
      pairingDessertCustom: '',
      pairingDessertName: '',
      pairingImageUrl: '',
      baristaComment: '',
      pairingPublished: true,
      platformLabel: 'CRACK에서 플레이',
      externalUrl: 'https://crack.wrtn.ai',
      crackUrl: 'https://crack.wrtn.ai',
      crackLabel: 'CRACK에서 플레이',
      crackEnabled: true,
      externalLinks: [],
      flavor: {sweetness: 1, tension: 1, darkness: 1, immersion: 1},
      flavorProfile: createEmptyFlavorProfile(),
    };
    setIsNewWork(true);
    setEditingWork(blank);
    setTagsText('');
    setTastingText('');
    setShowPreview(true);
    onDirtyChange(true);
  };

  const startEditWork = (w: WorkItem) => {
    const resolvedDrinkMode: PairingSelectionMode =
      w.pairingDrinkMode ?? (w.pairingDrink?.trim() ? 'custom' : 'unset');
    const resolvedDrinkCustom =
      w.pairingDrinkMode === 'custom'
        ? w.pairingDrinkCustom ?? ''
        : !w.pairingDrinkMode && w.pairingDrink?.trim()
          ? w.pairingDrink.trim()
          : w.pairingDrinkCustom ?? '';

    setIsNewWork(false);
    setEditingWork({
      ...w,
      seriesId: w.seriesId ?? '',
      workUpdatedAt: w.workUpdatedAt ?? '',
      siteEditedAt: w.siteEditedAt ?? '',
      roastLevelCode: w.roastLevelCode,
      flavorProfile: normalizeFlavorProfile(w.flavorProfile),
      pairingDrinkMode: resolvedDrinkMode,
      pairingDrinkId: w.pairingDrinkId ?? '',
      pairingDrinkCustom: resolvedDrinkCustom,
      pairingDrinkName: w.pairingDrinkName ?? '',
      pairingDessertMode: w.pairingDessertMode ?? 'unset',
      pairingDessertId: w.pairingDessertId ?? '',
      pairingDessertCustom: w.pairingDessertCustom ?? '',
      pairingDessertName: w.pairingDessertName ?? '',
      pairingImageUrl: w.pairingImageUrl ?? '',
      baristaComment: w.baristaComment ?? '',
      pairingPublished: w.pairingPublished !== false,
      isSeasonal: w.isSeasonal ?? w.category === 'seasonal',
      showExternalLinks: w.showExternalLinks !== false,
      crackUrl: w.crackUrl ?? w.externalUrl,
      crackLabel: w.crackLabel ?? w.platformLabel,
      crackEnabled: w.crackEnabled !== false,
      externalLinks: (w.externalLinks ?? []).map((l) => ({...l})),
    });
    setTagsText((w.tags ?? []).join(', '));
    setTastingText(w.tastingNotes.join(', '));
    setShowPreview(false);
    onDirtyChange(false);
  };

  const handleAddExternalLink = (preset?: {kind: WorkExternalLinkKind; label: string}) => {
    if (!editingWork) return;
    const nextItem: WorkExternalLink = {
      id: makeSafeDocId('ext'),
      kind: preset?.kind ?? 'other',
      label: preset?.label ?? '',
      url: '',
      enabled: true,
    };
    setEditingWork({
      ...editingWork,
      externalLinks: [...(editingWork.externalLinks ?? []), nextItem],
    });
    onDirtyChange(true);
  };

  const handleUpdateExternalLink = (id: string, patch: Partial<WorkExternalLink>) => {
    if (!editingWork) return;
    setEditingWork({
      ...editingWork,
      externalLinks: (editingWork.externalLinks ?? []).map((item) =>
        item.id === id ? {...item, ...patch} : item
      ),
    });
    onDirtyChange(true);
  };

  const handleRemoveExternalLink = (id: string) => {
    if (!editingWork) return;
    setEditingWork({
      ...editingWork,
      externalLinks: (editingWork.externalLinks ?? []).filter((item) => item.id !== id),
    });
    onDirtyChange(true);
  };

  const handleConvertCustomPairingToCatalog = async (
    target: 'drink' | 'dessert',
    category: PairingMenuCategory
  ) => {
    if (!editingWork || pairingConvertBusy) return;
    const rawName = (
      target === 'drink' ? editingWork.pairingDrinkCustom : editingWork.pairingDessertCustom
    )?.trim();
    if (!rawName) {
      onToast('error', '공통 메뉴로 전환할 메뉴명을 입력해 주세요.');
      return;
    }

    const existingSameName = pairingMenuCatalog.find(
      (m) =>
        (target === 'drink' ? m.category !== 'dessert' : m.category === 'dessert') &&
        m.name.trim().toLowerCase() === rawName.toLowerCase()
    );

    if (existingSameName) {
      setEditingWork({
        ...editingWork,
        ...(target === 'drink'
          ? {
              pairingDrinkMode: 'catalog',
              pairingDrinkId: existingSameName.id,
              pairingDrinkName: existingSameName.name,
            }
          : {
              pairingDessertMode: 'catalog',
              pairingDessertId: existingSameName.id,
              pairingDessertName: existingSameName.name,
            }),
      });
      onDirtyChange(true);
      onToast('info', `기존 공통 메뉴 "${existingSameName.name}"에 연결했습니다.`);
      return;
    }

    if (pairingMenuCatalog.length >= PAIRING_MENU_MAX_ITEMS) {
      onToast(
        'error',
        `공통 페어링 메뉴는 최대 ${PAIRING_MENU_MAX_ITEMS}종까지 등록할 수 있습니다.`
      );
      return;
    }

    setPairingConvertBusy(true);
    try {
      const nextSortOrder =
        pairingMenuCatalog.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1;
      const newMenu: PairingMenuItem = {
        id: makeSafeDocId('pmenu'),
        name: rawName,
        category,
        isPublic: true,
        sortOrder: nextSortOrder,
      };
      const duplicateKey = makePairingLookupKey(rawName, category);
      const exactMatch = pairingMenuCatalog.find(
        (m) => makePairingLookupKey(m.name, m.category) === duplicateKey
      );
      if (exactMatch) {
        setEditingWork({
          ...editingWork,
          ...(target === 'drink'
            ? {
                pairingDrinkMode: 'catalog',
                pairingDrinkId: exactMatch.id,
                pairingDrinkName: exactMatch.name,
              }
            : {
                pairingDessertMode: 'catalog',
                pairingDessertId: exactMatch.id,
                pairingDessertName: exactMatch.name,
              }),
        });
        onDirtyChange(true);
        onToast('info', `기존 공통 메뉴 "${exactMatch.name}"에 연결했습니다.`);
        return;
      }

      const nextCatalog = [...pairingMenuCatalog, newMenu];
      await firestoreService.savePairingMenuState({
        pairingMenuCatalog: nextCatalog,
        auditLabel: `작품 페어링 → 공통 메뉴 전환 등록: ${rawName}`,
      });
      await onReload();
      setEditingWork((prev) =>
        prev
          ? {
              ...prev,
              ...(target === 'drink'
                ? {
                    pairingDrinkMode: 'catalog',
                    pairingDrinkId: newMenu.id,
                    pairingDrinkName: newMenu.name,
                  }
                : {
                    pairingDessertMode: 'catalog',
                    pairingDessertId: newMenu.id,
                    pairingDessertName: newMenu.name,
                  }),
            }
          : prev
      );
      onDirtyChange(true);
      onToast(
        'success',
        `"${newMenu.name}"을(를) 공통 페어링 메뉴로 등록하고 연결했습니다. (아래 "작품 저장"으로 작품 변경사항도 저장하세요)`
      );
    } catch (err) {
      onToast('error', `공통 메뉴 전환 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setPairingConvertBusy(false);
    }
  };

  const handleSaveWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWork || !editingWork.title.trim()) {
      onToast('error', '작품 제목을 입력해 주세요.');
      return;
    }

    const rawThumb = (editingWork.thumbnailUrl ?? '').trim();
    if (rawThumb && !sanitizeCatalogUrl(rawThumb)) {
      onToast('error', '썸네일 URL은 https:// 또는 / 경로만 허용됩니다.');
      return;
    }

    const rawCrack = (editingWork.crackUrl ?? '').trim();
    if (rawCrack && !sanitizeCatalogUrl(rawCrack)) {
      onToast('error', 'CRACK 링크 URL은 https:// 또는 / 경로만 허용됩니다.');
      return;
    }

    const rawPairingImg = (editingWork.pairingImageUrl ?? '').trim();
    if (rawPairingImg && !sanitizeCatalogUrl(rawPairingImg)) {
      onToast('error', '페어링 이미지 URL은 https:// 또는 / 경로만 허용됩니다.');
      return;
    }

    const extraLinks = editingWork.externalLinks ?? [];
    for (const link of extraLinks) {
      const trimmedUrl = link.url.trim();
      if (trimmedUrl && !sanitizeCatalogUrl(trimmedUrl)) {
        onToast(
          'error',
          `외부 링크 "${link.label || '이름 없음'}"의 URL 형식이 올바르지 않습니다. (https:// 또는 / 만 허용)`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const matchedSeries = editingWork.seriesId
        ? effectiveSeries.find((s) => s.id === editingWork.seriesId)
        : undefined;

      const drinkMode: PairingSelectionMode = editingWork.pairingDrinkMode ?? 'unset';
      const matchedDrink =
        drinkMode === 'catalog' && editingWork.pairingDrinkId
          ? pairingMenuCatalog.find((m) => m.id === editingWork.pairingDrinkId)
          : undefined;
      const cleanDrinkCustom =
        drinkMode === 'custom' ? (editingWork.pairingDrinkCustom ?? '').trim() : '';
      const resolvedDrinkSummary =
        drinkMode === 'catalog'
          ? matchedDrink?.name ?? editingWork.pairingDrinkName ?? ''
          : drinkMode === 'custom'
            ? cleanDrinkCustom
            : '';

      const dessertMode: DessertSelectionMode = editingWork.pairingDessertMode ?? 'unset';
      const matchedDessert =
        dessertMode === 'catalog' && editingWork.pairingDessertId
          ? pairingMenuCatalog.find((m) => m.id === editingWork.pairingDessertId)
          : undefined;
      const cleanDessertCustom =
        dessertMode === 'custom' ? (editingWork.pairingDessertCustom ?? '').trim() : '';

      const cleanFlavorProfile = normalizeFlavorProfile(editingWork.flavorProfile);
      const nextRoastCode = editingWork.roastLevelCode;
      const nextRoastLabel = nextRoastCode ? ROAST_LEVEL_MAP[nextRoastCode].label : '';

      const normalized: WorkItem = {
        ...editingWork,
        seriesId: matchedSeries ? matchedSeries.id : '',
        seriesName: matchedSeries ? matchedSeries.name : '',
        roastLevelCode: nextRoastCode,
        roastLevel: nextRoastLabel,
        flavorProfile: cleanFlavorProfile,
        pairingDrink: resolvedDrinkSummary,
        pairingDrinkMode: drinkMode,
        pairingDrinkId: drinkMode === 'catalog' ? editingWork.pairingDrinkId ?? '' : '',
        pairingDrinkCustom: cleanDrinkCustom,
        pairingDrinkName:
          drinkMode === 'catalog'
            ? matchedDrink?.name ?? editingWork.pairingDrinkName ?? ''
            : '',
        pairingDessertMode: dessertMode,
        pairingDessertId: dessertMode === 'catalog' ? editingWork.pairingDessertId ?? '' : '',
        pairingDessertCustom: cleanDessertCustom,
        pairingDessertName:
          dessertMode === 'catalog'
            ? matchedDessert?.name ?? editingWork.pairingDessertName ?? ''
            : '',
        pairingImageUrl: rawPairingImg ? sanitizeCatalogUrl(rawPairingImg) : '',
        baristaComment: (editingWork.baristaComment ?? '').trim(),
        pairingPublished: editingWork.pairingPublished !== false,
        thumbnailUrl: rawThumb ? sanitizeCatalogUrl(rawThumb) : '',
        crackUrl: rawCrack ? sanitizeCatalogUrl(rawCrack) : '',
        crackLabel: (editingWork.crackLabel ?? '').trim() || 'CRACK에서 플레이',
        externalUrl: rawCrack ? sanitizeCatalogUrl(rawCrack) : 'https://crack.wrtn.ai',
        platformLabel: (editingWork.crackLabel ?? '').trim() || 'CRACK에서 플레이',
        externalLinks: extraLinks
          .map((l) => ({
            ...l,
            label: l.label.trim() || EXTERNAL_LINK_KIND_LABELS[l.kind ?? 'other'],
            url: sanitizeCatalogUrl(l.url),
          }))
          .filter((l) => Boolean(l.url) || Boolean(l.label)),
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        tastingNotes: tastingText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };

      await firestoreService.saveWorkWithMeta(normalized, isNewWork, {stampSiteEdited: true});
      onDirtyChange(false);
      setEditingWork(null);
      await onReload();
      onToast('success', `"${normalized.title}" 작품이 저장되었습니다.`);
    } catch (err) {
      onToast('error', `작품 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleWorkFlag = async (
    work: WorkItem,
    field: 'isPublic' | 'isFeatured' | 'isNew' | 'isSeasonal' | 'showExternalLinks'
  ) => {
    try {
      const currentVal =
        field === 'isPublic'
          ? work.isPublic !== false
          : field === 'showExternalLinks'
            ? work.showExternalLinks !== false
            : field === 'isSeasonal'
              ? work.isSeasonal ?? work.category === 'seasonal'
              : Boolean(work[field]);
      const next = {...work, [field]: !currentVal};
      // Toggling flags NEVER overwrites workUpdatedAt or releasedAt
      await firestoreService.saveWorkWithMeta(next, false, {stampSiteEdited: false});
      await onReload();
      onToast('success', `"${work.title}" 설정이 업데이트되었습니다.`);
    } catch (err) {
      onToast('error', `변경 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  const handleDeleteWork = (work: WorkItem) => {
    onRequestConfirm({
      title: '작품 삭제 확인',
      description: `"${work.title}" 작품을 데이터베이스에서 영구 삭제하시겠습니까?`,
      confirmLabel: '작품 삭제',
      danger: true,
      onConfirm: async () => {
        try {
          await firestoreService.deleteWork(work.id, work.title);
          if (editingWork?.id === work.id) {
            setEditingWork(null);
            onDirtyChange(false);
          }
          await onReload();
          onToast('success', `"${work.title}" 작품을 삭제했습니다.`);
        } catch (err) {
          onToast('error', `삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  const toggleAllSeriesCollapse = (collapse: boolean) => {
    const next: Record<string, boolean> = {UNASSIGNED: collapse};
    effectiveSeries.forEach((s) => {
      next[s.id] = collapse;
    });
    setCollapsedSeries(next);
  };

  /* ------------------------------------------------------------------------ */
  /* RENDER WORK ROW                                                          */
  /* ------------------------------------------------------------------------ */

  const renderAdminWorkRow = (
    w: WorkItem,
    groupKey: string,
    groupItems: WorkItem[],
    idxInGroup: number
  ) => {
    const seasonalOn = w.isSeasonal ?? w.category === 'seasonal';
    const externalLinksOn = w.showExternalLinks !== false;
    const isDraggingThis = dragWorkState?.workId === w.id;
    const dropPos =
      dragOverWorkTarget?.workId === w.id && dragOverWorkTarget?.groupKey === groupKey
        ? dragOverWorkTarget.position
        : null;
    return (
      <div
        key={w.id}
        data-work-drop-id={w.id}
        data-work-group-key={groupKey}
        className={`relative flex flex-col gap-3 px-4 py-3 text-xs transition-colors sm:flex-row sm:items-center sm:justify-between ${
          isDraggingThis
            ? 'bg-[#EAD7BA] opacity-70 ring-1 ring-inset ring-[#713D16] dark:bg-[#2A1B14] dark:ring-[#F5DFA4]'
            : ''
        } ${
          dropPos === 'before'
            ? 'border-t-2 border-t-[#713D16] dark:border-t-[#F5DFA4]'
            : dropPos === 'after'
              ? 'border-b-2 border-b-[#713D16] dark:border-b-[#F5DFA4]'
              : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            disabled={!isReorderAllowed || orderBusy}
            onPointerDown={(e) => handleStartWorkPointerDrag(e, w.id, groupKey)}
            aria-label={`${w.title} 드래그하여 순서 이동`}
            title={
              isReorderAllowed
                ? '잡고 위아래로 드래그해 순서 변경 (다른 시리즈로도 이동 가능)'
                : '수동 정렬 모드에서 활성화'
            }
            className="inline-flex h-7 w-6 shrink-0 touch-none items-center justify-center rounded-xs text-[#713D16]/70 transition-colors hover:bg-[#E5D2B5] hover:text-[#713D16] active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30 sm:cursor-grab dark:text-[#AC7D55]/75 dark:hover:bg-[#332219] dark:hover:text-[#F5DFA4]"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
            <SafeImage
              src={w.thumbnailUrl || assets[w.coverAssetKey]?.src}
              alt={w.title}
              fallbackTitle={w.code}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                #{idxInGroup + 1} · {w.code}
              </span>
              <span className="font-bold text-[#302019] dark:text-[#F8EEDD]">{w.title}</span>
              {w.isPublic === false && (
                <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                  비공개
                </span>
              )}
              {w.isFeatured && (
                <span className="rounded-xs bg-[#AC7D55] px-1.5 py-0.5 text-[10px] font-semibold text-[#1A100C]">
                  추천
                </span>
              )}
              {w.isNew && (
                <span className="rounded-xs bg-[#566B50] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                  NEW
                </span>
              )}
              {seasonalOn && (
                <span className="rounded-xs border border-[#566B50]/60 px-1.5 py-0.5 text-[10px] font-semibold text-[#566B50] dark:text-[#96B78B]">
                  시즌
                </span>
              )}
              {!externalLinksOn && (
                <span className="rounded-xs border border-[#8C2B22]/50 px-1.5 py-0.5 text-[10px] text-[#8C2B22] dark:text-[#F4ACA4]">
                  링크 숨김
                </span>
              )}
              <span
                className="inline-flex items-center gap-0.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]"
                title="관리자 전용 조회수"
              >
                <Eye className="h-2.5 w-2.5" />
                {getViewCount(postViews, 'work', w.id).toLocaleString('ko-KR')}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
              <span>{w.genre}</span>
              {resolveWorkRoast(w) && (
                <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#713D16] dark:text-[#AC7D55]">
                  · <RoastBeanVisual roast={resolveWorkRoast(w)!} compact />
                </span>
              )}
              <span>· 출시 {w.releasedAt || '-'}</span>
              {w.workUpdatedAt && <span>· 작품수정 {w.workUpdatedAt}</span>}
              {w.siteEditedAt && <span>· 웹편집 {w.siteEditedAt}</span>}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {/* Quick move between series / unassign */}
          <select
            disabled={orderBusy}
            value={w.seriesId || ''}
            onChange={(e) => void handleMoveWorkToSeries(w, e.target.value)}
            aria-label={`${w.title} 시리즈 이동`}
            className="max-w-[140px] rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1 text-[11px] disabled:opacity-50 dark:border-[#4A3226] dark:bg-[#241711]"
          >
            <option value="">미분류 (그룹 해제)</option>
            {effectiveSeries.map((ser) => (
              <option key={ser.id} value={ser.id}>
                {ser.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={orderBusy || !isReorderAllowed || idxInGroup === 0}
            onClick={() => void handleMoveWorkInGroup(groupKey, groupItems, idxInGroup, -1)}
            title={isReorderAllowed ? '위로 이동' : '수동 정렬 모드에서 활성화'}
            className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={orderBusy || !isReorderAllowed || idxInGroup === groupItems.length - 1}
            onClick={() => void handleMoveWorkInGroup(groupKey, groupItems, idxInGroup, 1)}
            title={isReorderAllowed ? '아래로 이동' : '수동 정렬 모드에서 활성화'}
            className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>

          {/* 5 Independent Toggles */}
          <button
            type="button"
            onClick={() => void handleToggleWorkFlag(w, 'isPublic')}
            title={w.isPublic === false ? '공개로 전환' : '비공개로 전환'}
            className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
          >
            {w.isPublic === false ? (
              <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-[#566B50]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleToggleWorkFlag(w, 'isFeatured')}
            title="추천 작품(BARISTA PICK) 토글"
            className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
          >
            <Star className={`h-3.5 w-3.5 ${w.isFeatured ? 'text-[#AC7D55]' : 'opacity-35'}`} />
          </button>
          <button
            type="button"
            onClick={() => void handleToggleWorkFlag(w, 'isNew')}
            title="NEW 배지 토글"
            className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
          >
            <Sparkles className={`h-3.5 w-3.5 ${w.isNew ? 'text-[#566B50]' : 'opacity-35'}`} />
          </button>
          <button
            type="button"
            onClick={() => void handleToggleWorkFlag(w, 'isSeasonal')}
            title="시즌 메뉴(SEASONAL) 노출 토글"
            className={`rounded-xs border border-[#DCC3A3] px-1.5 py-1 text-[10px] font-bold dark:border-[#4A3226] ${
              seasonalOn
                ? 'text-[#566B50] dark:text-[#96B78B]'
                : 'opacity-40'
            }`}
          >
            시즌
          </button>
          <button
            type="button"
            onClick={() => void handleToggleWorkFlag(w, 'showExternalLinks')}
            title="외부 링크 표시 ON/OFF"
            className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
          >
            <Link2
              className={`h-3.5 w-3.5 ${
                externalLinksOn ? 'text-[#713D16] dark:text-[#AC7D55]' : 'text-[#8C2B22] opacity-55'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => startEditWork(w)}
            className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
          >
            <Edit3 className="h-3 w-3" />
            <span>수정</span>
          </button>
          <button
            type="button"
            onClick={() => handleDeleteWork(w)}
            className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22] dark:text-[#F4ACA4]"
            title="작품 삭제"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tab Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            CATALOG &amp; SERIES · WORKS MANAGER
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            작품 · 시리즈 · 페어링 메뉴 · 로스팅 · 노트 · 영수증
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
          {[
            {id: 'works' as const, label: `작품·시리즈 (${works.length})`},
            {id: 'pairing' as const, label: `페어링 메뉴 (${pairingMenuCatalog.length})`},
            {id: 'roasting' as const, label: `로스팅 (${roasting.length})`},
            {id: 'notes' as const, label: `노트 (${notes.length})`},
            {id: 'receipts' as const, label: `영수증 (${receipts.length})`},
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-xs px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* WORKS & SERIES TAB */}
      {subTab === 'works' && (
        <div className="space-y-5">
          {/* Top Action & Series/Sort Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSeriesPanel((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#F3E6D0] px-3.5 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>시리즈 관리 ({effectiveSeries.length})</span>
                {showSeriesPanel ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={startNewSeries}
                className="inline-flex items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>새 시리즈</span>
              </button>
            </div>

            <button
              type="button"
              onClick={startNewWork}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 작품 등록</span>
            </button>
          </div>

          {/* Collapsible Series Manager Panel */}
          {showSeriesPanel && (
            <div className="space-y-4 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 dark:border-[#6A4835] dark:bg-[#1B110C]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-2.5 dark:border-[#4A3226]">
                <div>
                  <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                    시리즈 관리 · 순서 및 대표 정보 설정
                  </h3>
                  <p className="text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
                    시리즈를 삭제해도 소속 작품은 삭제되지 않고 미분류로 전환됩니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startNewSeries}
                  className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-3 py-1.5 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>시리즈 추가</span>
                </button>
              </div>

              {activeSortMode !== 'manual' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[#AC7D55] bg-[#FFF4DC] px-3 py-2 text-[11px] text-[#5C3010] dark:border-[#8C6440] dark:bg-[#2A1B10] dark:text-[#F5DFA4]">
                  <span>
                    현재 메뉴 정렬이 <strong>{WORK_SORT_MODE_LABELS[activeSortMode]}</strong>이라 시리즈 수동 순서가 반영되지 않습니다.
                  </span>
                  <button
                    type="button"
                    disabled={orderBusy}
                    onClick={() => void handleChangeSortMode('manual')}
                    className="rounded-xs bg-[#713D16] px-2.5 py-1 font-semibold text-[#F8EEDD] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                  >
                    수동 정렬로 전환
                  </button>
                </div>
              )}

              {editingSeries && (
                <form
                  onSubmit={handleSaveSeries}
                  className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#FBF5EA] p-4 text-xs dark:border-[#AC7D55] dark:bg-[#241711]"
                >
                  <p className="font-bold text-[#713D16] dark:text-[#AC7D55]">
                    {isNewSeries ? '새 시리즈 등록' : `시리즈 수정: ${editingSeries.name}`}
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block font-semibold">시리즈명 *</label>
                      <input
                        type="text"
                        required
                        value={editingSeries.name}
                        onChange={(e) => {
                          setEditingSeries({...editingSeries, name: e.target.value});
                          onDirtyChange(true);
                        }}
                        placeholder="예: LA TRINITÀ SAGA"
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#1B110C]"
                      />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <label className="block font-semibold">대표 이미지 URL (선택)</label>
                        <MediaUrlFieldActions
                          compact
                          category="images"
                          hint={editingSeries.name || 'series'}
                          onToast={onToast}
                          onSelect={(item) => {
                            setEditingSeries((prev) =>
                              prev ? {...prev, coverUrl: item.url} : prev
                            );
                            onDirtyChange(true);
                          }}
                        />
                      </div>
                      <input
                        type="url"
                        value={editingSeries.coverUrl ?? ''}
                        onChange={(e) => {
                          setEditingSeries({...editingSeries, coverUrl: e.target.value});
                          onDirtyChange(true);
                        }}
                        placeholder="https://..."
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#1B110C]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold">시리즈 설명</label>
                    <input
                      type="text"
                      value={editingSeries.description}
                      onChange={(e) => {
                        setEditingSeries({...editingSeries, description: e.target.value});
                        onDirtyChange(true);
                      }}
                      placeholder="메뉴판 시리즈 헤더에 함께 표시되는 한 줄 설명"
                      className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#1B110C]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={editingSeries.isPublic !== false}
                        onChange={(e) => {
                          setEditingSeries({...editingSeries, isPublic: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>메뉴판에 시리즈 그룹 공개</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSeries(null);
                          onDirtyChange(false);
                        }}
                        className="rounded-xs border border-[#DCC3A3] px-3 py-1.5"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-sm bg-[#713D16] px-4 py-1.5 font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                      >
                        {saving ? '저장 중...' : '시리즈 저장'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {manualSeriesList.length === 0 ? (
                <p className="py-4 text-center text-xs opacity-70">
                  등록된 시리즈가 없습니다. &quot;시리즈 추가&quot;로 첫 시리즈를 만들어 보세요.
                </p>
              ) : (
                <div className="space-y-2">
                  {manualSeriesList.map((ser, idx, arr) => {
                      const memberCount = currentWorks.filter((w) => isWorkInSeries(w, ser)).length;
                      const seriesDropPos =
                        dragOverSeriesTarget?.seriesId === ser.id
                          ? dragOverSeriesTarget.position
                          : null;
                      return (
                        <div
                          key={ser.id}
                          data-series-drop-id={ser.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs transition-colors dark:border-[#4A3226] dark:bg-[#241711] ${
                            dragSeriesId === ser.id
                              ? 'opacity-65 ring-1 ring-inset ring-[#713D16] dark:ring-[#F5DFA4]'
                              : ''
                          } ${
                            seriesDropPos === 'before'
                              ? 'border-t-2 border-t-[#713D16] dark:border-t-[#F5DFA4]'
                              : seriesDropPos === 'after'
                                ? 'border-b-2 border-b-[#713D16] dark:border-b-[#F5DFA4]'
                                : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <button
                              type="button"
                              disabled={orderBusy}
                              onPointerDown={(e) => handleStartSeriesPointerDrag(e, ser.id)}
                              aria-label={`${ser.name} 드래그하여 시리즈 순서 이동`}
                              title="잡고 위아래로 드래그해 시리즈 순서 변경"
                              className="inline-flex h-7 w-6 shrink-0 touch-none items-center justify-center rounded-xs text-[#713D16]/70 hover:bg-[#E5D2B5] active:cursor-grabbing disabled:opacity-35 sm:cursor-grab dark:text-[#AC7D55]/75 dark:hover:bg-[#332219]"
                            >
                              <GripVertical className="h-4 w-4" />
                            </button>
                            {ser.coverUrl && (
                              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
                                <SafeImage
                                  src={ser.coverUrl}
                                  alt={ser.name}
                                  fallbackTitle={ser.name}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-tabular font-bold text-[#713D16] dark:text-[#AC7D55]">
                                  #{idx + 1}
                                </span>
                                <span className="truncate font-bold">{ser.name}</span>
                                <span className="font-mono-tabular text-[11px] opacity-75">
                                  ({memberCount}편)
                                </span>
                                {ser.isPublic === false && (
                                  <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] text-[#F8EEDD]">
                                    비공개
                                  </span>
                                )}
                              </div>
                              {ser.description && (
                                <p className="mt-0.5 truncate text-[11px] opacity-75">
                                  {ser.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={orderBusy || idx === 0}
                              onClick={() => void handleMoveSeriesOrder(idx, -1)}
                              title="시리즈 위로"
                              className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={orderBusy || idx === arr.length - 1}
                              onClick={() => void handleMoveSeriesOrder(idx, 1)}
                              title="시리즈 아래로"
                              className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={orderBusy}
                              onClick={() => {
                                setIsNewSeries(false);
                                setEditingSeries({...ser});
                                onDirtyChange(false);
                              }}
                              className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] disabled:opacity-45 dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              disabled={orderBusy}
                              onClick={() => handleDeleteSeries(ser)}
                              title="시리즈 삭제 (작품 유지)"
                              className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22] disabled:opacity-45 dark:text-[#F4ACA4]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Sort Mode & Search / Filter Toolbar */}
          <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-4">
                <label className="block font-semibold text-[#713D16] dark:text-[#AC7D55]">
                  메뉴판 / 관리자 기본 정렬 방식
                </label>
                <select
                  disabled={orderBusy}
                  value={activeSortMode}
                  onChange={(e) => void handleChangeSortMode(e.target.value as WorkSortMode)}
                  className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-semibold disabled:opacity-50 dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  {SORT_OPTIONS.map((mode) => (
                    <option key={mode} value={mode}>
                      {WORK_SORT_MODE_LABELS[mode]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block font-semibold">시리즈 필터</label>
                <select
                  value={filterSeriesId}
                  onChange={(e) => setFilterSeriesId(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <option value="ALL">전체 시리즈 + 미분류</option>
                  {effectiveSeries.map((ser) => (
                    <option key={ser.id} value={ser.id}>
                      {ser.name}
                    </option>
                  ))}
                  <option value="UNASSIGNED">미분류 작품만</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block font-semibold">공개 필터</label>
                <select
                  value={filterVisibility}
                  onChange={(e) =>
                    setFilterVisibility(e.target.value as 'ALL' | 'PUBLIC' | 'PRIVATE')
                  }
                  className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <option value="ALL">전체</option>
                  <option value="PUBLIC">공개만</option>
                  <option value="PRIVATE">비공개만</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block font-semibold">작품 검색</label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 opacity-55" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="작품명, 코드, 장르 검색"
                    className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] py-2 pl-8 pr-3 dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#DCC3A3] pt-2.5 text-[11px] dark:border-[#4A3226]">
              <p className="text-[#302019]/80 dark:text-[#DCC3A3]/80">
                {isReorderAllowed
                  ? '수동 정렬 활성 중: 드래그 앤 드롭 또는 모바일 ↑/↓ 버튼으로 그룹 내부 순서를 즉시 바꿀 수 있습니다.'
                  : '자동 정렬·검색 필터 상태입니다. 기존 수동 정렬값은 그대로 보존되며, 순서 편집 시 수동 정렬 + 전체 보기로 전환하세요.'}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleAllSeriesCollapse(false)}
                  className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  모두 펼치기
                </button>
                <button
                  type="button"
                  onClick={() => toggleAllSeriesCollapse(true)}
                  className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  모두 접기
                </button>
              </div>
            </div>
          </div>

          {/* Work Editor Form + Live Preview */}
          {editingWork && (
            <form
              onSubmit={handleSaveWork}
              className="rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-5 dark:border-[#AC7D55] dark:bg-[#1B110C]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
                <h3 className="text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                  {isNewWork ? '새 작품 등록' : `작품 수정: ${editingWork.title}`}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPreview((p) => !p)}
                    className="rounded-xs border border-[#713D16] px-2.5 py-1 text-xs font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                  >
                    {showPreview ? '미리보기 숨기기' : '변경 내용 미리보기'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWork(null);
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#DCC3A3] px-2.5 py-1 text-xs dark:border-[#4A3226]"
                  >
                    닫기
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className={`space-y-4 ${showPreview ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
                  {/* Basic Identity */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold">제목 *</label>
                      <input
                        type="text"
                        required
                        value={editingWork.title}
                        onChange={(e) => {
                          setEditingWork({...editingWork, title: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold">한국어 부제/표기</label>
                      <input
                        type="text"
                        value={editingWork.koreanTitle}
                        onChange={(e) => {
                          setEditingWork({...editingWork, koreanTitle: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold">코드</label>
                      <input
                        type="text"
                        value={editingWork.code}
                        onChange={(e) => {
                          setEditingWork({...editingWork, code: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                  </div>

                  {/* Series / Category / Format */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold">소속 시리즈</label>
                      <select
                        value={editingWork.seriesId ?? ''}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const ser = effectiveSeries.find((s) => s.id === nextId);
                          setEditingWork({
                            ...editingWork,
                            seriesId: ser ? ser.id : '',
                            seriesName: ser ? ser.name : '',
                          });
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      >
                        <option value="">미분류 (단독/미지정)</option>
                        {effectiveSeries.map((ser) => (
                          <option key={ser.id} value={ser.id}>
                            {ser.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold">메뉴 구분</label>
                      <select
                        value={editingWork.category}
                        onChange={(e) => {
                          setEditingWork({
                            ...editingWork,
                            category: e.target.value as WorkItem['category'],
                          });
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      >
                        <option value="signature">Signature (대표 시리즈)</option>
                        <option value="seasonal">Seasonal (신작/시즌)</option>
                        <option value="single">Single Origin (단독)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold">형식</label>
                      <select
                        value={editingWork.format}
                        onChange={(e) => {
                          setEditingWork({
                            ...editingWork,
                            format: e.target.value as WorkItem['format'],
                          });
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      >
                        <option value="스토리챗">스토리챗</option>
                        <option value="시리즈 스토리챗">시리즈 스토리챗</option>
                        <option value="단독 캐릭터챗">단독 캐릭터챗</option>
                      </select>
                    </div>
                  </div>

                  {/* Subtitle / Genre / Thumbnail / Pairing */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold">한 줄 설명</label>
                      <input
                        type="text"
                        value={editingWork.subtitle}
                        onChange={(e) => {
                          setEditingWork({...editingWork, subtitle: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold">장르</label>
                      <input
                        type="text"
                        value={editingWork.genre}
                        onChange={(e) => {
                          setEditingWork({...editingWork, genre: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label className="block text-xs font-semibold">
                        작품 썸네일 URL (직접 입력 시 우선 적용)
                      </label>
                      <MediaUrlFieldActions
                        compact
                        category="images"
                        hint={editingWork.code || editingWork.title || 'work'}
                        onToast={onToast}
                        onSelect={(item) => {
                          setEditingWork((prev) =>
                            prev ? {...prev, thumbnailUrl: item.url} : prev
                          );
                          onDirtyChange(true);
                        }}
                      />
                    </div>
                    <input
                      type="url"
                      value={editingWork.thumbnailUrl ?? ''}
                      onChange={(e) => {
                        setEditingWork({...editingWork, thumbnailUrl: e.target.value});
                        onDirtyChange(true);
                      }}
                      placeholder="https://..."
                      className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                    />
                  </div>

                  {/* Separated Dates Block */}
                  <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="mb-2 flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#AC7D55]">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>날짜 데이터 분리 관리</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block font-semibold">RELEASE DATE (실제 출시일)</label>
                        <input
                          type="text"
                          value={editingWork.releasedAt}
                          onChange={(e) => {
                            setEditingWork({...editingWork, releasedAt: e.target.value});
                            onDirtyChange(true);
                          }}
                          placeholder="2026.08 또는 2026.08.15"
                          className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="font-semibold">WORK UPDATED AT (작품 업데이트)</label>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWork({
                                ...editingWork,
                                workUpdatedAt: getKstTodayDotDate(),
                              });
                              onDirtyChange(true);
                            }}
                            className="text-[10px] font-semibold text-[#713D16] underline dark:text-[#AC7D55]"
                          >
                            오늘 입력
                          </button>
                        </div>
                        <input
                          type="text"
                          value={editingWork.workUpdatedAt ?? ''}
                          onChange={(e) => {
                            setEditingWork({...editingWork, workUpdatedAt: e.target.value});
                            onDirtyChange(true);
                          }}
                          placeholder="미입력 시 출시일 기준"
                          className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">SITE EDITED AT (웹 수정일)</label>
                        <input
                          type="text"
                          readOnly
                          value={editingWork.siteEditedAt || '저장 시 자동 기록'}
                          className="mt-1 w-full rounded-sm border border-[#DCC3A3]/70 bg-[#EFE3CE]/60 px-3 py-2 font-mono-tabular opacity-80 dark:border-[#4A3226] dark:bg-[#170E0A]"
                        />
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
                      홈페이지 오타 수정·이미지·링크·페어링 변경만으로는 WORK UPDATED AT이 자동 변경되지 않습니다.
                    </p>
                  </div>

                  {/* Tags & Tasting Notes */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold">태그 (쉼표 구분)</label>
                      <input
                        type="text"
                        value={tagsText}
                        onChange={(e) => {
                          setTagsText(e.target.value);
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold">테이스팅 노트 (쉼표 구분)</label>
                      <input
                        type="text"
                        value={tastingText}
                        onChange={(e) => {
                          setTastingText(e.target.value);
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                  </div>

                  {/* Summary with Markdown editor & preview */}
                  <MarkdownEditorField
                    label="작품 소개 (마크다운 지원 · 줄바꿈 유지)"
                    value={editingWork.summary}
                    onChange={(nextVal) => {
                      setEditingWork({...editingWork, summary: nextVal});
                      onDirtyChange(true);
                    }}
                    rows={6}
                    maxLength={2000}
                    placeholder="예: # 작품 소제목&#10;*기울인 대사*와 **강조 문장**, ![](https://이미지주소), ```코드블록```을 사용할 수 있습니다."
                    helperText="지원: # 제목(크기 조절), **굵게**, *기울기*, ~~취소선~~, `코드`, ```블록코드```, - 목록, [링크](주소), ![](이미지주소)"
                  />

                  {/* P2: ROAST LEVEL */}
                  <div className="space-y-2.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#713D16] dark:text-[#AC7D55]">
                        ROAST LEVEL · 작품 분위기 로스팅 단계
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWork({
                            ...editingWork,
                            roastLevelCode: undefined,
                            roastLevel: '',
                          });
                          onDirtyChange(true);
                        }}
                        className={`rounded-xs border px-2.5 py-1 text-[11px] font-semibold ${
                          !editingWork.roastLevelCode
                            ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                            : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                        }`}
                      >
                        미설정
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {ROAST_LEVEL_OPTIONS.map((opt) => {
                        const selected = editingWork.roastLevelCode === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => {
                              setEditingWork({
                                ...editingWork,
                                roastLevelCode: opt.code as RoastLevelCode,
                                roastLevel: opt.label,
                              });
                              onDirtyChange(true);
                            }}
                            className={`flex items-center gap-2 rounded-xs border px-2.5 py-2 text-left transition-colors ${
                              selected
                                ? 'border-[#713D16] bg-[#F3E6D0] font-bold dark:border-[#AC7D55] dark:bg-[#2F1E16]'
                                : 'border-[#DCC3A3] bg-[#F8EEDD] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#1B110C]'
                            }`}
                          >
                            <CoffeeBeanSvg
                              fillColor={opt.beanColor}
                              creaseColor={opt.beanCreaseColor}
                              borderColor={opt.beanBorderColor}
                              className="h-4 w-4 shrink-0"
                            />
                            <span className="truncate font-mono-tabular text-[11px]">
                              {opt.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
                      {ROAST_DISCLAIMER_TEXT}
                    </p>
                  </div>

                  {/* P2: FLAVOR PROFILE (Manual 4-axis 1..5 or unset) */}
                  <div className="space-y-2.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
                    <div>
                      <p className="font-bold text-[#713D16] dark:text-[#AC7D55]">
                        FLAVOR PROFILE · 작품 풍미 지표 (수동 설정 · 미설정 시 숨김)
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
                        각 지표는 1~5단계 또는 미설정으로 둘 수 있으며, 미설정 지표에는 임의 점수를 표시하지 않습니다.
                      </p>
                    </div>

                    <div className="space-y-2">
                      {FLAVOR_AXIS_META.map((axis) => {
                        const profile = editingWork.flavorProfile ?? createEmptyFlavorProfile();
                        const currentVal = profile[axis.key];
                        const updateAxis = (nextVal: number | null) => {
                          const nextProfile: P2FlavorProfile = {
                            ...profile,
                            [axis.key]: nextVal,
                          };
                          setEditingWork({
                            ...editingWork,
                            flavorProfile: nextProfile,
                          });
                          onDirtyChange(true);
                        };
                        return (
                          <div
                            key={axis.key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[#DCC3A3]/80 bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#1B110C]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono-tabular font-bold text-[#302019] dark:text-[#F8EEDD]">
                                {axis.enLabel}
                              </span>
                              <span className="ml-1.5 text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                                ({axis.koLabel})
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() => updateAxis(null)}
                                className={`rounded-xs border px-2 py-1 text-[11px] font-semibold ${
                                  currentVal === null
                                    ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                    : 'border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]'
                                }`}
                              >
                                미설정
                              </button>
                              {[1, 2, 3, 4, 5].map((step) => (
                                <button
                                  key={step}
                                  type="button"
                                  onClick={() => updateAxis(step)}
                                  className={`h-7 w-7 rounded-xs border font-mono-tabular text-[11px] font-bold ${
                                    currentVal === step
                                      ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                      : 'border-[#DCC3A3] bg-[#FBF5EA] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711]'
                                  }`}
                                >
                                  {step}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* P2: WORK PAIRING & BARISTA'S COMMENT */}
                  <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#AC7D55]">
                        <Coffee className="h-3.5 w-3.5" />
                        <span>작품별 페어링 &amp; BARISTA&apos;S COMMENT</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSubTab('pairing')}
                          className="text-[11px] font-semibold text-[#713D16] underline dark:text-[#AC7D55]"
                        >
                          공통 페어링 메뉴 관리 →
                        </button>
                        <label className="flex items-center gap-1.5 font-semibold">
                          <input
                            type="checkbox"
                            checked={editingWork.pairingPublished !== false}
                            onChange={(e) => {
                              setEditingWork({
                                ...editingWork,
                                pairingPublished: e.target.checked,
                              });
                              onDirtyChange(true);
                            }}
                            className="accent-[#713D16]"
                          />
                          <span>페어링 공개 (OFF 시 데이터 보존)</span>
                        </label>
                      </div>
                    </div>

                    {/* Drink Selector */}
                    <div className="space-y-2 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">추천 커피 또는 음료 (선택)</span>
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              {mode: 'unset', label: '미설정'},
                              {mode: 'catalog', label: '공통 메뉴 선택'},
                              {mode: 'custom', label: '직접 입력'},
                            ] as Array<{mode: PairingSelectionMode; label: string}>
                          ).map((opt) => (
                            <button
                              key={opt.mode}
                              type="button"
                              onClick={() => {
                                if (opt.mode === 'custom' && editingWork.pairingDrinkMode === 'catalog') {
                                  const matchedDrink = editingWork.pairingDrinkId
                                    ? beverageMenus.find((m) => m.id === editingWork.pairingDrinkId)
                                    : undefined;
                                  const preservedName =
                                    matchedDrink?.name ??
                                    editingWork.pairingDrinkName ??
                                    editingWork.pairingDrinkCustom ??
                                    '';
                                  setEditingWork({
                                    ...editingWork,
                                    pairingDrinkMode: 'custom',
                                    pairingDrinkId: '',
                                    pairingDrinkCustom: preservedName,
                                    pairingDrinkName: preservedName,
                                  });
                                } else {
                                  setEditingWork({
                                    ...editingWork,
                                    pairingDrinkMode: opt.mode,
                                    ...(opt.mode === 'unset'
                                      ? {pairingDrinkId: '', pairingDrinkCustom: '', pairingDrinkName: ''}
                                      : {}),
                                  });
                                }
                                onDirtyChange(true);
                              }}
                              className={`rounded-xs border px-2 py-1 text-[11px] font-semibold ${
                                (editingWork.pairingDrinkMode ?? 'unset') === opt.mode
                                  ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                  : 'border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {editingWork.pairingDrinkMode === 'catalog' && (() => {
                        const selectedDrink = editingWork.pairingDrinkId
                          ? beverageMenus.find((m) => m.id === editingWork.pairingDrinkId)
                          : undefined;
                        return (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={editingWork.pairingDrinkId ?? ''}
                                onChange={(e) => {
                                  const chosen = beverageMenus.find((m) => m.id === e.target.value);
                                  setEditingWork({
                                    ...editingWork,
                                    pairingDrinkId: chosen ? chosen.id : '',
                                    pairingDrinkName: chosen ? chosen.name : '',
                                  });
                                  onDirtyChange(true);
                                }}
                                className="min-w-0 flex-1 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                              >
                                <option value="">
                                  {beverageMenus.length === 0
                                    ? '등록된 커피/차/음료 메뉴가 없습니다 (페어링 메뉴 탭에서 추가)'
                                    : '공통 음료 메뉴를 선택하세요'}
                                </option>
                                {beverageMenus.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    [{PAIRING_CATEGORY_LABELS[m.category]}] {m.name}
                                    {m.isPublic === false ? ' (비공개)' : ''}
                                  </option>
                                ))}
                              </select>
                              {selectedDrink && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWork({
                                      ...editingWork,
                                      pairingDrinkMode: 'custom',
                                      pairingDrinkId: '',
                                      pairingDrinkCustom: selectedDrink.name,
                                      pairingDrinkName: selectedDrink.name,
                                    });
                                    onDirtyChange(true);
                                    onToast(
                                      'info',
                                      `공통 메뉴 연결을 해제하고 "${selectedDrink.name}" 직접 입력으로 전환했습니다. 추천 문구·테이스팅 노트는 그대로 유지됩니다.`
                                    );
                                  }}
                                  className="shrink-0 rounded-xs border border-[#713D16] bg-[#FBF5EA] px-2.5 py-2 text-[11px] font-semibold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
                                >
                                  연결 해제 → 직접 입력 전환
                                </button>
                              )}
                            </div>
                            {selectedDrink && selectedDrink.isPublic === false && (
                              <p className="text-[11px] font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                                안내: 선택된 공통 메뉴는 현재 &quot;비공개&quot; 상태입니다. 작품 연결은 유지되며 방문자 화면에서만 숨겨집니다.
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      {editingWork.pairingDrinkMode === 'custom' && (() => {
                        const customTrim = (editingWork.pairingDrinkCustom ?? '').trim();
                        const exactMatch = customTrim
                          ? beverageMenus.find(
                              (m) => m.name.trim().toLowerCase() === customTrim.toLowerCase()
                            )
                          : undefined;
                        return (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editingWork.pairingDrinkCustom ?? ''}
                              onChange={(e) => {
                                setEditingWork({
                                  ...editingWork,
                                  pairingDrinkCustom: e.target.value,
                                });
                                onDirtyChange(true);
                              }}
                              placeholder="예: 더블 리스트레토"
                              className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                            />
                            {customTrim && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] dark:border-[#4A3226] dark:bg-[#241711]">
                                <span className="opacity-80">
                                  {exactMatch
                                    ? `동일한 공통 메뉴("${exactMatch.name}")가 이미 있습니다.`
                                    : '현재 직접 입력 문구를 공통 페어링 메뉴로 전환하면 여러 작품에서 재사용할 수 있습니다.'}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {exactMatch ? (
                                    <button
                                      type="button"
                                      disabled={pairingConvertBusy}
                                      onClick={() =>
                                        void handleConvertCustomPairingToCatalog('drink', exactMatch.category)
                                      }
                                      className="rounded-xs bg-[#713D16] px-2.5 py-1 font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                                    >
                                      기존 공통 메뉴 연결
                                    </button>
                                  ) : (
                                    <>
                                      <select
                                        value={convertDrinkCategory}
                                        onChange={(e) =>
                                          setConvertDrinkCategory(
                                            e.target.value as 'coffee' | 'tea' | 'non_coffee'
                                          )
                                        }
                                        aria-label="전환할 음료 분류"
                                        className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                                      >
                                        <option value="coffee">커피</option>
                                        <option value="tea">차 (TEA)</option>
                                        <option value="non_coffee">논커피 음료</option>
                                      </select>
                                      <button
                                        type="button"
                                        disabled={pairingConvertBusy}
                                        onClick={() =>
                                          void handleConvertCustomPairingToCatalog(
                                            'drink',
                                            convertDrinkCategory
                                          )
                                        }
                                        className="rounded-xs bg-[#713D16] px-2.5 py-1 font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                                      >
                                        {pairingConvertBusy ? '전환 중...' : '새 공통 메뉴 등록 후 연결'}
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Dessert Selector */}
                    <div className="space-y-2 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">추천 디저트 (선택)</span>
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              {mode: 'unset', label: '미설정'},
                              {mode: 'catalog', label: '공통 디저트 선택'},
                              {mode: 'custom', label: '직접 입력'},
                              {mode: 'none', label: '디저트 없음'},
                            ] as Array<{mode: DessertSelectionMode; label: string}>
                          ).map((opt) => (
                            <button
                              key={opt.mode}
                              type="button"
                              onClick={() => {
                                if (opt.mode === 'custom' && editingWork.pairingDessertMode === 'catalog') {
                                  const matchedDessert = editingWork.pairingDessertId
                                    ? dessertMenus.find((m) => m.id === editingWork.pairingDessertId)
                                    : undefined;
                                  const preservedName =
                                    matchedDessert?.name ??
                                    editingWork.pairingDessertName ??
                                    editingWork.pairingDessertCustom ??
                                    '';
                                  setEditingWork({
                                    ...editingWork,
                                    pairingDessertMode: 'custom',
                                    pairingDessertId: '',
                                    pairingDessertCustom: preservedName,
                                    pairingDessertName: preservedName,
                                  });
                                } else {
                                  setEditingWork({
                                    ...editingWork,
                                    pairingDessertMode: opt.mode,
                                    ...(opt.mode === 'unset' || opt.mode === 'none'
                                      ? {
                                          pairingDessertId: '',
                                          pairingDessertCustom: '',
                                          pairingDessertName: '',
                                        }
                                      : {}),
                                  });
                                }
                                onDirtyChange(true);
                              }}
                              className={`rounded-xs border px-2 py-1 text-[11px] font-semibold ${
                                (editingWork.pairingDessertMode ?? 'unset') === opt.mode
                                  ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                                  : 'border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {editingWork.pairingDessertMode === 'catalog' && (() => {
                        const selectedDessert = editingWork.pairingDessertId
                          ? dessertMenus.find((m) => m.id === editingWork.pairingDessertId)
                          : undefined;
                        return (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={editingWork.pairingDessertId ?? ''}
                                onChange={(e) => {
                                  const chosen = dessertMenus.find((m) => m.id === e.target.value);
                                  setEditingWork({
                                    ...editingWork,
                                    pairingDessertId: chosen ? chosen.id : '',
                                    pairingDessertName: chosen ? chosen.name : '',
                                  });
                                  onDirtyChange(true);
                                }}
                                className="min-w-0 flex-1 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                              >
                                <option value="">
                                  {dessertMenus.length === 0
                                    ? '등록된 디저트 메뉴가 없습니다 (페어링 메뉴 탭에서 추가)'
                                    : '공통 디저트 메뉴를 선택하세요'}
                                </option>
                                {dessertMenus.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name}
                                    {m.isPublic === false ? ' (비공개)' : ''}
                                  </option>
                                ))}
                              </select>
                              {selectedDessert && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWork({
                                      ...editingWork,
                                      pairingDessertMode: 'custom',
                                      pairingDessertId: '',
                                      pairingDessertCustom: selectedDessert.name,
                                      pairingDessertName: selectedDessert.name,
                                    });
                                    onDirtyChange(true);
                                    onToast(
                                      'info',
                                      `공통 디저트 연결을 해제하고 "${selectedDessert.name}" 직접 입력으로 전환했습니다. 추천 문구·테이스팅 노트는 그대로 유지됩니다.`
                                    );
                                  }}
                                  className="shrink-0 rounded-xs border border-[#713D16] bg-[#FBF5EA] px-2.5 py-2 text-[11px] font-semibold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
                                >
                                  연결 해제 → 직접 입력 전환
                                </button>
                              )}
                            </div>
                            {selectedDessert && selectedDessert.isPublic === false && (
                              <p className="text-[11px] font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                                안내: 선택된 공통 디저트는 현재 &quot;비공개&quot; 상태입니다. 작품 연결은 유지되며 방문자 화면에서만 숨겨집니다.
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      {editingWork.pairingDessertMode === 'custom' && (() => {
                        const customTrim = (editingWork.pairingDessertCustom ?? '').trim();
                        const exactMatch = customTrim
                          ? dessertMenus.find(
                              (m) => m.name.trim().toLowerCase() === customTrim.toLowerCase()
                            )
                          : undefined;
                        return (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editingWork.pairingDessertCustom ?? ''}
                              onChange={(e) => {
                                setEditingWork({
                                  ...editingWork,
                                  pairingDessertCustom: e.target.value,
                                });
                                onDirtyChange(true);
                              }}
                              placeholder="예: 다크 초콜릿 칸놀리"
                              className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
                            />
                            {customTrim && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] dark:border-[#4A3226] dark:bg-[#241711]">
                                <span className="opacity-80">
                                  {exactMatch
                                    ? `동일한 공통 디저트("${exactMatch.name}")가 이미 있습니다.`
                                    : '현재 직접 입력 디저트를 공통 페어링 메뉴(디저트)로 전환할 수 있습니다.'}
                                </span>
                                <button
                                  type="button"
                                  disabled={pairingConvertBusy}
                                  onClick={() =>
                                    void handleConvertCustomPairingToCatalog('dessert', 'dessert')
                                  }
                                  className="rounded-xs bg-[#713D16] px-2.5 py-1 font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                                >
                                  {pairingConvertBusy
                                    ? '전환 중...'
                                    : exactMatch
                                      ? '기존 공통 디저트 연결'
                                      : '공통 디저트로 등록 후 연결'}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Pairing Image & Barista Comment */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <label className="block font-semibold">
                          작품별 페어링 이미지 URL (선택 · 미입력 시 공통 메뉴 이미지 또는 이미지 없이 표시)
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPairingPixelPickerOpen(true)}
                            className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] bg-[#F8EEDD] px-2 py-1 text-[11px] font-semibold text-[#713D16] hover:bg-[#EFE0C6] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4] dark:hover:bg-[#332118]"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>도트 보관함</span>
                          </button>
                          <MediaUrlFieldActions
                            compact
                            category="dots"
                            allowedCategories={['dots', 'images']}
                            hint={editingWork.code ? `${editingWork.code}-pairing` : 'pairing'}
                            onToast={onToast}
                            onSelect={(item) => {
                              setEditingWork((prev) =>
                                prev ? {...prev, pairingImageUrl: item.url} : prev
                              );
                              onDirtyChange(true);
                            }}
                          />
                        </div>
                      </div>
                      <input
                        type="url"
                        value={editingWork.pairingImageUrl ?? ''}
                        onChange={(e) => {
                          setEditingWork({...editingWork, pairingImageUrl: e.target.value});
                          onDirtyChange(true);
                        }}
                        placeholder="https://..."
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#1B110C]"
                      />
                      {editingWork.pairingImageUrl?.trim() && (() => {
                        const pairingNorm = normalizeUrlForDuplicateCheck(
                          editingWork.pairingImageUrl
                        );
                        const inPixelVault = Boolean(
                          pairingNorm &&
                            pixelCollection.some(
                              (p) => normalizeUrlForDuplicateCheck(p.imageUrl) === pairingNorm
                            )
                        );
                        return (
                          <div className="mt-2 flex flex-wrap items-center gap-2.5">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-0.5 dark:border-[#4A3226] dark:bg-[#241711]">
                              <SafeImage
                                src={editingWork.pairingImageUrl}
                                alt="페어링 이미지 미리보기"
                                fallbackTitle={editingWork.title || '페어링'}
                                className={
                                  inPixelVault
                                    ? 'pixel-art h-full w-full object-contain'
                                    : 'h-full w-full object-cover'
                                }
                              />
                            </div>
                            <span className="text-[11px] opacity-75">
                              {inPixelVault
                                ? '도트 보관함에 등록된 이미지입니다.'
                                : '아직 도트 보관함(카페 메뉴)에 없는 이미지입니다.'}
                            </span>
                            {!inPixelVault && pairingNorm && (
                              <button
                                type="button"
                                onClick={() => {
                                  void (async () => {
                                    try {
                                      const cleanImg = sanitizeCatalogUrl(
                                        editingWork.pairingImageUrl ?? ''
                                      );
                                      if (!cleanImg) {
                                        onToast(
                                          'error',
                                          '유효한 이미지 URL(https:// 또는 / 경로)만 등록할 수 있습니다.'
                                        );
                                        return;
                                      }
                                      const pixelItem = sanitizePixelCollectionItem(
                                        {
                                          id: makePixelCollectionId(),
                                          name:
                                            `${editingWork.title || '작품'} 페어링`.slice(0, 100),
                                          imageUrl: cleanImg,
                                          category: 'cafe_menu',
                                          workId: editingWork.id,
                                          description: '',
                                          adminMemo: '작품 페어링 이미지에서 등록',
                                          isActive: true,
                                          sortOrder: pixelCollection.length + 1,
                                        },
                                        pixelCollection.length + 1
                                      );
                                      await firestoreService.savePixelCollectionItem(
                                        pixelItem,
                                        true
                                      );
                                      await onReload();
                                      onToast(
                                        'success',
                                        `"${pixelItem.name}" 이미지를 도트 보관함(카페 메뉴)에 등록했습니다.`
                                      );
                                    } catch (err) {
                                      onToast(
                                        'error',
                                        `도트 보관함 등록 실패: ${formatSafeErrorMessage(err)}`
                                      );
                                    }
                                  })();
                                }}
                                className="inline-flex items-center gap-1 rounded-xs border border-[#713D16]/60 bg-[#EFE0C6] px-2 py-1 text-[11px] font-semibold text-[#713D16] dark:border-[#AC7D55]/60 dark:bg-[#332118] dark:text-[#F5DFA4]"
                              >
                                <Sparkles className="h-3 w-3" />
                                <span>보관함에 등록</span>
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <div>
                      <label className="block font-semibold">
                        BARISTA&apos;S COMMENT · 추천 이유 한 마디 (선택)
                      </label>
                      <textarea
                        rows={2}
                        value={editingWork.baristaComment ?? ''}
                        onChange={(e) => {
                          setEditingWork({...editingWork, baristaComment: e.target.value});
                          onDirtyChange(true);
                        }}
                        placeholder="이 작품과 페어링이 어울리는 이유나 감상 포인트를 짧게 적어 주세요."
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                  </div>

                  {/* Separated Work Links Manager */}
                  <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#AC7D55]">
                        <Link2 className="h-3.5 w-3.5" />
                        <span>작품 링크 관리 (비활성화 시 URL 유지)</span>
                      </span>
                      <label className="flex items-center gap-1.5 font-semibold">
                        <input
                          type="checkbox"
                          checked={editingWork.showExternalLinks !== false}
                          onChange={(e) => {
                            setEditingWork({...editingWork, showExternalLinks: e.target.checked});
                            onDirtyChange(true);
                          }}
                          className="accent-[#713D16]"
                        />
                        <span>전체 외부 링크 표시</span>
                      </label>
                    </div>

                    {/* Primary CRACK Link */}
                    <div className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">CRACK 작품 링크</span>
                        <label className="flex items-center gap-1.5 font-semibold">
                          <input
                            type="checkbox"
                            checked={editingWork.crackEnabled !== false}
                            onChange={(e) => {
                              setEditingWork({...editingWork, crackEnabled: e.target.checked});
                              onDirtyChange(true);
                            }}
                            className="accent-[#713D16]"
                          />
                          <span>CRACK 버튼 노출</span>
                        </label>
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          placeholder="버튼명 (예: CRACK에서 플레이)"
                          value={editingWork.crackLabel ?? ''}
                          onChange={(e) => {
                            setEditingWork({...editingWork, crackLabel: e.target.value});
                            onDirtyChange(true);
                          }}
                          className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
                        />
                        <input
                          type="url"
                          placeholder="https://crack.wrtn.ai/..."
                          value={editingWork.crackUrl ?? ''}
                          onChange={(e) => {
                            setEditingWork({...editingWork, crackUrl: e.target.value});
                            onDirtyChange(true);
                          }}
                          className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
                        />
                      </div>
                    </div>

                    {/* Additional External Links */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">기타 외부 링크 (소개·OST·자료 등)</span>
                        <div className="flex flex-wrap items-center gap-1">
                          {LINK_PRESETS.map((preset) => (
                            <button
                              key={preset.kind}
                              type="button"
                              onClick={() => handleAddExternalLink(preset)}
                              className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                            >
                              +{preset.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleAddExternalLink()}
                            className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-2.5 py-1 text-[11px] font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                          >
                            <Plus className="h-3 w-3" />
                            <span>직접 추가</span>
                          </button>
                        </div>
                      </div>

                      {(editingWork.externalLinks ?? []).map((link) => (
                        <div
                          key={link.id}
                          className="grid grid-cols-1 items-center gap-2 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 sm:grid-cols-12 dark:border-[#4A3226] dark:bg-[#1B110C]"
                        >
                          <select
                            value={link.kind ?? 'other'}
                            onChange={(e) =>
                              handleUpdateExternalLink(link.id, {
                                kind: e.target.value as WorkExternalLinkKind,
                              })
                            }
                            className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 sm:col-span-3 dark:border-[#4A3226] dark:bg-[#241711]"
                          >
                            <option value="intro">소개 사이트</option>
                            <option value="ost">작품 OST</option>
                            <option value="archive">아카이브</option>
                            <option value="other">기타 링크</option>
                          </select>
                          <input
                            type="text"
                            placeholder="버튼 라벨"
                            value={link.label}
                            onChange={(e) =>
                              handleUpdateExternalLink(link.id, {label: e.target.value})
                            }
                            className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 sm:col-span-3 dark:border-[#4A3226] dark:bg-[#241711]"
                          />
                          <input
                            type="url"
                            placeholder="https://..."
                            value={link.url}
                            onChange={(e) =>
                              handleUpdateExternalLink(link.id, {url: e.target.value})
                            }
                            className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 sm:col-span-4 dark:border-[#4A3226] dark:bg-[#241711]"
                          />
                          <div className="flex items-center justify-end gap-2 sm:col-span-2">
                            <label className="flex items-center gap-1 font-semibold">
                              <input
                                type="checkbox"
                                checked={link.enabled}
                                onChange={(e) =>
                                  handleUpdateExternalLink(link.id, {enabled: e.target.checked})
                                }
                                className="accent-[#713D16]"
                              />
                              <span>ON</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemoveExternalLink(link.id)}
                              className="rounded-xs border border-[#8C2B22]/50 p-1 text-[#8C2B22]"
                              title="링크 삭제"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 5 Independent Flag Checkboxes */}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={editingWork.isPublic !== false}
                        onChange={(e) => {
                          setEditingWork({...editingWork, isPublic: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>공개 표시</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(editingWork.isNew)}
                        onChange={(e) => {
                          setEditingWork({...editingWork, isNew: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>NEW 표시</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(editingWork.isFeatured)}
                        onChange={(e) => {
                          setEditingWork({...editingWork, isFeatured: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>추천 작품 (BARISTA PICK)</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={editingWork.isSeasonal ?? editingWork.category === 'seasonal'}
                        onChange={(e) => {
                          setEditingWork({...editingWork, isSeasonal: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>시즌 메뉴 노출 (SEASONAL)</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={editingWork.showExternalLinks !== false}
                        onChange={(e) => {
                          setEditingWork({...editingWork, showExternalLinks: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>외부 링크 표시</span>
                    </label>
                  </div>
                </div>

                {/* Live Preview Column */}
                {showPreview && (
                  <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-4 lg:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
                    <p className="font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                      MENU &amp; TASTING LIVE PREVIEW
                    </p>
                    <div className="flex items-start gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <div className="aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] dark:border-[#4A3226]">
                        <SafeImage
                          src={editingWork.thumbnailUrl || assets[editingWork.coverAssetKey]?.src}
                          alt={editingWork.title || '미리보기'}
                          fallbackTitle={editingWork.title || 'PREVIEW'}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                          <span className="font-mono-tabular font-semibold">{editingWork.code}</span>
                          {editingWork.isFeatured && <span className="font-bold">[추천]</span>}
                          {editingWork.isNew && <span className="font-bold text-[#566B50]">NEW</span>}
                          {(editingWork.isSeasonal ?? editingWork.category === 'seasonal') && (
                            <span className="font-bold text-[#566B50]">[SEASONAL]</span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-pixel text-base font-bold">
                          {editingWork.title || '작품 제목'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#713D16] dark:text-[#DCC3A3]">
                          {editingWork.koreanTitle} · {editingWork.subtitle}
                        </p>
                        <p className="mt-1 font-mono-tabular text-[11px] opacity-75">
                          출시 {editingWork.releasedAt || '-'}
                          {editingWork.workUpdatedAt ? ` · 작품수정 ${editingWork.workUpdatedAt}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* P2 Live Roast & Flavor & Pairing Preview */}
                    {(() => {
                      const previewRoast = resolveWorkRoast(editingWork);
                      const previewFlavors = resolveWorkFlavorMetrics(editingWork);
                      const previewPairing = resolveWorkPairing(
                        editingWork,
                        pairingMenuCatalog,
                        true
                      );
                      return (
                        <div className="space-y-2.5 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                          <p className="font-semibold text-[#713D16] dark:text-[#AC7D55]">
                            로스팅 &amp; 풍미 &amp; 페어링 미리보기
                          </p>
                          {previewRoast ? (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <RoastBeanVisual roast={previewRoast} showScale />
                            </div>
                          ) : (
                            <p className="text-[11px] opacity-65">로스팅 단계: 미설정 (방문자 화면 숨김)</p>
                          )}

                          {previewFlavors.length > 0 ? (
                            <div className="space-y-1.5 border-t border-dashed border-[#DCC3A3] pt-2 dark:border-[#4A3226]">
                              {previewFlavors.map((m) => (
                                <div key={m.key} className="flex items-center justify-between gap-2">
                                  <span className="font-mono-tabular text-[11px]">
                                    {m.enLabel} ({m.koLabel})
                                  </span>
                                  <FlavorBeanDots value={m.value} size="sm" />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="border-t border-dashed border-[#DCC3A3] pt-2 text-[11px] opacity-65 dark:border-[#4A3226]">
                              풍미 지표: 모두 미설정 (방문자 화면 숨김)
                            </p>
                          )}

                          {!previewPairing.published ? (
                            <p className="border-t border-dashed border-[#DCC3A3] pt-2 text-[11px] text-[#8C2B22] dark:border-[#4A3226] dark:text-[#F4ACA4]">
                              페어링 공개 OFF (입력 데이터는 보존되며 방문자 화면에는 숨겨집니다.)
                            </p>
                          ) : previewPairing.hasAnyContent ? (
                            <div className="space-y-1 border-t border-dashed border-[#DCC3A3] pt-2 text-[11px] dark:border-[#4A3226]">
                              {previewPairing.drink && (
                                <p>
                                  <span className="font-semibold">음료:</span> {previewPairing.drink.name}
                                </p>
                              )}
                              {previewPairing.dessert && (
                                <p>
                                  <span className="font-semibold">디저트:</span> {previewPairing.dessert.name}
                                </p>
                              )}
                              {previewPairing.baristaComment && (
                                <p className="italic opacity-85">
                                  &ldquo;{previewPairing.baristaComment}&rdquo;
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="border-t border-dashed border-[#DCC3A3] pt-2 text-[11px] opacity-65 dark:border-[#4A3226]">
                              페어링: 미설정 (방문자 화면 숨김)
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <p className="mb-1.5 font-semibold text-[#713D16] dark:text-[#AC7D55]">
                        소개글 마크다운 미리보기
                      </p>
                      {editingWork.summary.trim() ? (
                        <div className="text-[13px] leading-relaxed opacity-95">
                          <SafeMarkdown content={editingWork.summary} />
                        </div>
                      ) : (
                        <p className="leading-relaxed opacity-65">
                          작품 소개 미리보기가 여기에 표시됩니다.
                        </p>
                      )}
                      {editingWork.showExternalLinks !== false && (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-dashed border-[#DCC3A3] pt-2.5 dark:border-[#4A3226]">
                          {(editingWork.externalLinks ?? [])
                            .filter((l) => l.enabled && sanitizeCatalogUrl(l.url))
                            .map((l) => (
                              <span
                                key={l.id}
                                className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2 py-1 text-[11px]"
                              >
                                {l.label || EXTERNAL_LINK_KIND_LABELS[l.kind ?? 'other']}
                                <ExternalLink className="h-3 w-3" />
                              </span>
                            ))}
                          {editingWork.crackEnabled !== false &&
                            sanitizeCatalogUrl(editingWork.crackUrl ?? '') && (
                              <span className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-2 py-1 text-[11px] text-[#F8EEDD]">
                                {editingWork.crackLabel || 'CRACK에서 플레이'}
                                <ExternalLink className="h-3 w-3" />
                              </span>
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-sm bg-[#713D16] px-5 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  {saving ? '저장 중...' : isNewWork ? '작품 등록 저장' : '작품 수정 저장'}
                </button>
              </div>
            </form>
          )}

          {/* Collapsible Series & Uncategorized Works List */}
          <div className="space-y-4">
            {groupedBuckets.seriesBuckets.map(({groupKey, series, allItems, visibleItems}) => {
              const isCollapsed = Boolean(collapsedSeries[groupKey]);
              const isHeaderDropTarget =
                dragOverWorkTarget?.position === 'header' &&
                dragOverWorkTarget?.groupKey === groupKey;
              return (
                <div
                  key={groupKey}
                  className={`rounded-sm border bg-[#F8EEDD] dark:bg-[#1B110C] ${
                    isHeaderDropTarget
                      ? 'border-2 border-[#713D16] dark:border-[#F5DFA4]'
                      : 'border-[#DCC3A3] dark:border-[#4A3226]'
                  }`}
                >
                  <button
                    type="button"
                    data-series-bucket-key={groupKey}
                    onClick={() =>
                      setCollapsedSeries((prev) => ({...prev, [groupKey]: !isCollapsed}))
                    }
                    className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors ${
                      isHeaderDropTarget ? 'bg-[#EAD7BA] dark:bg-[#2A1B14]' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#713D16]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#713D16]" />
                      )}
                      {series.coverUrl && (
                        <div className="h-7 w-7 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
                          <SafeImage
                            src={series.coverUrl}
                            alt={series.name}
                            fallbackTitle={series.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <span className="truncate font-pixel text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                        {series.name}
                      </span>
                      <span className="shrink-0 font-mono-tabular text-xs text-[#713D16] dark:text-[#AC7D55]">
                        ({visibleItems.length}편)
                      </span>
                      {series.isPublic === false && (
                        <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                          비공개 시리즈
                        </span>
                      )}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-[#DCC3A3]/70 border-t border-[#DCC3A3] dark:divide-[#4A3226] dark:border-[#4A3226]">
                      {visibleItems.length === 0 ? (
                        <p className="px-4 py-4 text-center text-xs opacity-65">
                          이 시리즈에 소속된 작품이 없습니다. 아래 작품들의 시리즈 선택에서 이동할 수 있습니다.
                        </p>
                      ) : (
                        visibleItems.map((w, idx) =>
                          renderAdminWorkRow(w, groupKey, allItems, idx)
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {groupedBuckets.showUncategorized && (() => {
              const isUnassignedDropTarget =
                dragOverWorkTarget?.position === 'header' &&
                dragOverWorkTarget?.groupKey === 'UNASSIGNED';
              return (
              <div
                className={`rounded-sm border bg-[#F8EEDD] dark:bg-[#1B110C] ${
                  isUnassignedDropTarget
                    ? 'border-2 border-[#713D16] dark:border-[#F5DFA4]'
                    : 'border-[#DCC3A3] dark:border-[#4A3226]'
                }`}
              >
                <button
                  type="button"
                  data-series-bucket-key="UNASSIGNED"
                  onClick={() =>
                    setCollapsedSeries((prev) => ({
                      ...prev,
                      UNASSIGNED: !prev.UNASSIGNED,
                    }))
                  }
                  className={`flex w-full items-center justify-between px-4 py-3 text-left transition-colors ${
                    isUnassignedDropTarget ? 'bg-[#EAD7BA] dark:bg-[#2A1B14]' : ''
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {collapsedSeries.UNASSIGNED ? (
                      <ChevronRight className="h-4 w-4 text-[#713D16]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#713D16]" />
                    )}
                    <span className="font-pixel text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                      단독 · 미분류 작품
                    </span>
                    <span className="font-mono-tabular text-xs text-[#713D16] dark:text-[#AC7D55]">
                      ({groupedBuckets.uncategorizedVisible.length}편)
                    </span>
                  </div>
                </button>

                {!collapsedSeries.UNASSIGNED && (
                  <div className="divide-y divide-[#DCC3A3]/70 border-t border-[#DCC3A3] dark:divide-[#4A3226] dark:border-[#4A3226]">
                    {groupedBuckets.uncategorizedVisible.length === 0 ? (
                      <p className="px-4 py-4 text-center text-xs opacity-65">
                        미분류 작품이 없습니다.
                      </p>
                    ) : (
                      groupedBuckets.uncategorizedVisible.map((w, idx) =>
                        renderAdminWorkRow(w, 'UNASSIGNED', groupedBuckets.uncategorizedAll, idx)
                      )
                    )}
                  </div>
                )}
              </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* PAIRING MENU DATABASE TAB */}
      {subTab === 'pairing' && (
        <AdminPairingMenuTab
          menuCatalog={pairingMenuCatalog}
          works={works}
          pixelCollection={pixelCollection}
          onReload={onReload}
          onToast={onToast}
          onRequestConfirm={onRequestConfirm}
          onDirtyChange={onDirtyChange}
        />
      )}

      {/* ROASTING TAB */}
      {subTab === 'roasting' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const defaultProgress = 40;
                setIsNewRoast(true);
                setRoastStageManual(false);
                setEditingRoast({
                  id: makeSafeDocId('roast'),
                  code: `RST-${String(roasting.length + 1).padStart(2, '0')}`,
                  workingTitle: '',
                  genre: '스토리챗',
                  stage: getRoastStageForProgress(defaultProgress),
                  progress: defaultProgress,
                  targetRelease: '2026 예정',
                  beanOrigin: '하우스 블렌드',
                  previewNote: '',
                  isPublic: true,
                  sortOrder: roasting.length + 1,
                });
                onDirtyChange(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 예정작 등록</span>
            </button>
          </div>

          {editingRoast && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  await firestoreService.saveRoasting(editingRoast, isNewRoast);
                  onDirtyChange(false);
                  setEditingRoast(null);
                  setRoastStageManual(false);
                  await onReload();
                  onToast('success', '로스팅 예정작이 저장되었습니다.');
                } catch (err) {
                  onToast('error', `저장 실패: ${formatSafeErrorMessage(err)}`);
                } finally {
                  setSaving(false);
                }
              }}
              className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-4 dark:border-[#AC7D55] dark:bg-[#1B110C]"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                    작업 제목 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    placeholder="작업 제목"
                    value={editingRoast.workingTitle}
                    onChange={(e) => {
                      setEditingRoast({...editingRoast, workingTitle: e.target.value});
                      onDirtyChange(true);
                    }}
                    className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                    진척도 (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="진척도 %"
                    value={editingRoast.progress}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const nextProgress = Math.max(
                        0,
                        Math.min(100, Number.isFinite(raw) ? raw : 0)
                      );
                      setEditingRoast({
                        ...editingRoast,
                        progress: nextProgress,
                        stage: roastStageManual
                          ? editingRoast.stage
                          : getRoastStageForProgress(nextProgress),
                      });
                      onDirtyChange(true);
                    }}
                    className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                    장르 / 포맷 표기
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="예: 스토리챗 · 이탈리아 마피아 느와르"
                    value={editingRoast.genre}
                    onChange={(e) => {
                      setEditingRoast({...editingRoast, genre: e.target.value});
                      onDirtyChange(true);
                    }}
                    className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                    원두 / 블렌드 표기
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="예: 하우스 블렌드, 에스프레소 다크 블렌드 100%"
                    value={editingRoast.beanOrigin}
                    onChange={(e) => {
                      setEditingRoast({...editingRoast, beanOrigin: e.target.value});
                      onDirtyChange(true);
                    }}
                    className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
              </div>
              {(editingRoast.genre.trim() || editingRoast.beanOrigin.trim()) && (
                <p className="rounded-xs border border-[#DCC3A3]/80 bg-[#FBF5EA] px-3 py-1.5 text-[11px] text-[#566B50] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#96B78B]">
                  표시 미리보기:{' '}
                  {[editingRoast.genre.trim(), editingRoast.beanOrigin.trim()]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}

              {/* Stage selector: auto by percentage (default) or manual override */}
              <div className="space-y-1.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3 dark:border-[#4A3226] dark:bg-[#241711]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="roast-stage-select"
                    className="text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]"
                  >
                    진행 단계 (기본: 진척도 % 자동 연동 · 직접 선택 가능)
                  </label>
                  <span className="rounded-xs bg-[#EFE3CE] px-1.5 py-0.5 text-[10px] font-semibold text-[#713D16] dark:bg-[#302019] dark:text-[#DCC3A3]">
                    {roastStageManual ? '수동 지정 중' : '자동 연동 중'}
                  </span>
                </div>
                <select
                  id="roast-stage-select"
                  value={roastStageManual ? editingRoast.stage : '__auto__'}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (nextVal === '__auto__') {
                      setRoastStageManual(false);
                      setEditingRoast({
                        ...editingRoast,
                        stage: getRoastStageForProgress(editingRoast.progress),
                      });
                    } else {
                      setRoastStageManual(true);
                      setEditingRoast({
                        ...editingRoast,
                        stage: nextVal as RoastStage,
                      });
                    }
                    onDirtyChange(true);
                  }}
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-medium dark:border-[#4A3226] dark:bg-[#1B110C]"
                >
                  <option value="__auto__">
                    자동 (현재 {editingRoast.progress}% →{' '}
                    {getRoastStageForProgress(editingRoast.progress)})
                  </option>
                  {ROAST_STAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      직접 선택: {opt.value} ({opt.rangeLabel})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
                  기본 기준: 0~24% 생두 선별 · 25~49% 1차 크랙 · 50~74% 로스팅 중 · 75~100% 테이스팅 점검
                </p>
              </div>

              {/* Target Open Date: Free-text input + Calendar Date Picker */}
              <div className="space-y-1.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3 dark:border-[#4A3226] dark:bg-[#241711]">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span>목표 오픈 날짜 (직접 입력 또는 달력 선택)</span>
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input
                    type="text"
                    maxLength={64}
                    aria-label="목표 오픈 날짜 직접 입력"
                    placeholder="예: 2027.01.15 또는 2027년 상반기 예정"
                    value={editingRoast.targetRelease}
                    onChange={(e) => {
                      setEditingRoast({...editingRoast, targetRelease: e.target.value});
                      onDirtyChange(true);
                    }}
                    className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                  />
                  <input
                    type="date"
                    aria-label="목표 오픈 날짜 달력 선택"
                    value={(() => {
                      const raw = editingRoast.targetRelease || '';
                      const dotMatch = raw.match(/(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/);
                      if (dotMatch) {
                        const [, y, m, d] = dotMatch;
                        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
                      }
                      const koMatch = raw.match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/);
                      if (koMatch) {
                        const [, y, m, d] = koMatch;
                        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
                      }
                      return '';
                    })()}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setEditingRoast({
                        ...editingRoast,
                        targetRelease: nextDate ? nextDate.replace(/-/g, '.') : '',
                      });
                      onDirtyChange(true);
                    }}
                    className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                  />
                  {editingRoast.targetRelease && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoast({...editingRoast, targetRelease: ''});
                        onDirtyChange(true);
                      }}
                      className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-2 text-[11px] font-semibold text-[#713D16] hover:bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]"
                    >
                      지우기
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-[#302019]/70 dark:text-[#DCC3A3]/70">
                  달력에서 날짜를 고르면 &quot;YYYY.MM.DD&quot; 형식으로 자동 입력되며, &quot;2027년 상반기 예정&quot;처럼 문구로 직접 적을 수도 있습니다. (최대 64자)
                </p>
              </div>
              <MarkdownEditorField
                label="티저 메모 (마크다운 지원)"
                value={editingRoast.previewNote}
                onChange={(nextVal) => {
                  setEditingRoast({...editingRoast, previewNote: nextVal});
                  onDirtyChange(true);
                }}
                rows={4}
                maxLength={1500}
                placeholder="티저 메모를 입력하세요. # 제목, *기울기*, ![](이미지주소), ```블록코드``` 사용 가능"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={editingRoast.isPublic !== false}
                    onChange={(e) => {
                      setEditingRoast({...editingRoast, isPublic: e.target.checked});
                      onDirtyChange(true);
                    }}
                    className="accent-[#713D16]"
                  />
                  <span>일반 방문자에게 공개</span>
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRoast(null);
                      setRoastStageManual(false);
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 text-xs"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm bg-[#713D16] px-4 py-1.5 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                  >
                    저장
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {roasting.map((r, idx) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-[10px] font-semibold text-[#302019]/60 dark:text-[#DCC3A3]/60">
                      #{idx + 1}
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#713D16] dark:text-[#AC7D55]">
                      {r.code} · {r.progress}%
                    </span>
                    <span className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]">
                      {r.stage}
                    </span>
                    {r.isPublic === false && (
                      <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                        비공개
                      </span>
                    )}
                    <span
                      className="inline-flex items-center gap-0.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]"
                      title="관리자 전용 조회수"
                    >
                      <Eye className="h-2.5 w-2.5" />
                      {getViewCount(postViews, 'roasting', r.id).toLocaleString('ko-KR')}
                    </span>
                  </div>
                  <p className="font-bold">{r.workingTitle}</p>
                  {(r.genre.trim() || r.beanOrigin.trim()) && (
                    <p className="mt-0.5 text-[11px] font-medium text-[#566B50] dark:text-[#96B78B]">
                      {[r.genre.trim(), r.beanOrigin.trim()].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {r.targetRelease && (
                    <p className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[#713D16]/85 dark:text-[#DCC3A3]/80">
                      <Calendar className="h-3 w-3 shrink-0" />
                      <span>목표 오픈: {r.targetRelease}</span>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving || idx === 0}
                    onClick={async () => {
                      const reordered = [...roasting];
                      const [moved] = reordered.splice(idx, 1);
                      reordered.splice(idx - 1, 0, moved);
                      setSaving(true);
                      try {
                        await firestoreService.reorderRoasting(
                          reordered,
                          `예정작 위로 이동: ${moved.workingTitle}`
                        );
                        await onReload();
                        onToast('success', `"${moved.workingTitle}" 순서를 위로 올렸습니다.`);
                      } catch (err) {
                        onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    title="위로 이동"
                    aria-label={`${r.workingTitle} 위로 이동`}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={saving || idx === roasting.length - 1}
                    onClick={async () => {
                      const reordered = [...roasting];
                      const [moved] = reordered.splice(idx, 1);
                      reordered.splice(idx + 1, 0, moved);
                      setSaving(true);
                      try {
                        await firestoreService.reorderRoasting(
                          reordered,
                          `예정작 아래로 이동: ${moved.workingTitle}`
                        );
                        await onReload();
                        onToast('success', `"${moved.workingTitle}" 순서를 아래로 내렸습니다.`);
                      } catch (err) {
                        onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    title="아래로 이동"
                    aria-label={`${r.workingTitle} 아래로 이동`}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await firestoreService.saveRoasting(
                          {...r, isPublic: r.isPublic === false},
                          false
                        );
                        await onReload();
                        onToast('success', `"${r.workingTitle}" 공개 상태를 변경했습니다.`);
                      } catch (err) {
                        onToast('error', `변경 실패: ${formatSafeErrorMessage(err)}`);
                      }
                    }}
                    title={r.isPublic === false ? '공개로 전환' : '비공개로 전환'}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                  >
                    {r.isPublic === false ? (
                      <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewRoast(false);
                      setRoastStageManual(r.stage !== getRoastStageForProgress(r.progress));
                      setEditingRoast({...r});
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestConfirm({
                        title: '예정작 삭제',
                        description: `"${r.workingTitle}" 항목을 삭제하시겠습니까?`,
                        confirmLabel: '삭제',
                        danger: true,
                        onConfirm: async () => {
                          await firestoreService.deleteRoasting(r.id, r.workingTitle);
                          await onReload();
                          onToast('success', '삭제되었습니다.');
                        },
                      })
                    }
                    className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BARISTA NOTES TAB */}
      {subTab === 'notes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
              새 노트는 기본으로 맨 위에 추가됩니다. 화살표(↑/↓)로 순서를 직접 바꾸거나 &quot;최신순 정렬&quot;로 날짜 기준 정렬할 수 있습니다.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {notes.length > 1 && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      const sorted = [...notes].sort(compareNotesRecentFirst);
                      await firestoreService.reorderNotes(sorted, '노트 최신순 정렬');
                      await onReload();
                      onToast('success', '최근 작성한 노트가 맨 위로 오도록 정렬했습니다.');
                    } catch (err) {
                      onToast('error', `정렬 실패: ${formatSafeErrorMessage(err)}`);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#F8EEDD] px-3 py-2 text-xs font-semibold text-[#713D16] hover:bg-[#EFE3CE] disabled:opacity-45 dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4]"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>최신순 정렬</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const minSort =
                    notes.length > 0
                      ? Math.min(
                          ...notes.map((item) =>
                            typeof item.sortOrder === 'number' ? item.sortOrder : 0
                          )
                        )
                      : 1;
                  setIsNewNote(true);
                  setEditingNote({
                    id: makeSafeDocId('note'),
                    number: `NOTE #${String(notes.length + 1).padStart(2, '0')}`,
                    title: '',
                    category: '제작 일지',
                    publishedAt: getKstTodayDotDate(),
                    readTime: '3 min',
                    excerpt: '',
                    paragraphs: [],
                    isPublic: true,
                    sortOrder: minSort - 1,
                  });
                  setNoteBodyText('');
                  onDirtyChange(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>새 바리스타 노트</span>
              </button>
            </div>
          </div>

          {editingNote && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  const paragraphs = splitMarkdownIntoParagraphs(noteBodyText);
                  await firestoreService.saveNote({...editingNote, paragraphs}, isNewNote);
                  onDirtyChange(false);
                  setEditingNote(null);
                  await onReload();
                  onToast('success', '바리스타 노트가 저장되었습니다.');
                } catch (err) {
                  onToast('error', `저장 실패: ${formatSafeErrorMessage(err)}`);
                } finally {
                  setSaving(false);
                }
              }}
              className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-4 dark:border-[#AC7D55] dark:bg-[#1B110C]"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold">노트 번호</label>
                  <input
                    type="text"
                    placeholder="예: NOTE #04"
                    value={editingNote.number}
                    onChange={(e) => {
                      setEditingNote({...editingNote, number: e.target.value});
                      onDirtyChange(true);
                    }}
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold">분류</label>
                  <select
                    value={editingNote.category}
                    onChange={(e) => {
                      setEditingNote({
                        ...editingNote,
                        category: e.target.value as BaristaNote['category'],
                      });
                      onDirtyChange(true);
                    }}
                    className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    <option value="제작 일지">제작 일지</option>
                    <option value="캐릭터 비하인드">캐릭터 비하인드</option>
                    <option value="카페 운영기">카페 운영기</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold">작성 날짜</label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      placeholder="YYYY.MM.DD"
                      value={editingNote.publishedAt}
                      onChange={(e) => {
                        setEditingNote({...editingNote, publishedAt: e.target.value});
                        onDirtyChange(true);
                      }}
                      className="min-w-0 flex-1 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                    />
                    <input
                      type="date"
                      aria-label="노트 작성 날짜 달력 선택"
                      value={
                        /^\d{4}[.\-/]\d{2}[.\-/]\d{2}$/.test(editingNote.publishedAt.trim())
                          ? editingNote.publishedAt.trim().replace(/[./]/g, '-')
                          : ''
                      }
                      onChange={(e) => {
                        if (!e.target.value) return;
                        setEditingNote({
                          ...editingNote,
                          publishedAt: e.target.value.replace(/-/g, '.'),
                        });
                        onDirtyChange(true);
                      }}
                      className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-2 text-[11px] dark:border-[#4A3226] dark:bg-[#241711]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="노트 제목"
                  value={editingNote.title}
                  onChange={(e) => {
                    setEditingNote({...editingNote, title: e.target.value});
                    onDirtyChange(true);
                  }}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <input
                  type="text"
                  placeholder="요약"
                  value={editingNote.excerpt}
                  onChange={(e) => {
                    setEditingNote({...editingNote, excerpt: e.target.value});
                    onDirtyChange(true);
                  }}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
              </div>
              <MarkdownEditorField
                label="노트 본문 (마크다운 지원 · 빈 줄로 문단 구분, 코드 블록 내 빈 줄 유지)"
                value={noteBodyText}
                onChange={(nextVal) => {
                  setNoteBodyText(nextVal);
                  onDirtyChange(true);
                }}
                rows={9}
                defaultMode="split"
                allowBlockquote
                placeholder="본문을 입력하세요.&#10;&#10;# 큰 제목&#10;*기울인 말* / **굵은 말**&#10;![](https://이미지주소)&#10;```&#10;블록코드&#10;```"
                helperText="지원: # ~ #### 제목, **굵게**, *기울기*, ~~취소선~~, `인라인 코드`, ```블록코드```, > 인용, - 목록, [링크](주소), ![](이미지주소) · 문단당 최대 3000자 / 최대 40문단"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={editingNote.isPublic !== false}
                    onChange={(e) => {
                      setEditingNote({...editingNote, isPublic: e.target.checked});
                      onDirtyChange(true);
                    }}
                    className="accent-[#713D16]"
                  />
                  <span>일반 방문자에게 공개</span>
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNote(null);
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 text-xs"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm bg-[#713D16] px-4 py-1.5 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                  >
                    저장
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {notes.map((n, idx) => (
              <div
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular font-semibold text-[#713D16] dark:text-[#AC7D55]">
                      #{idx + 1} · {n.number} · {n.category}
                    </span>
                    {n.publishedAt && (
                      <span className="font-mono-tabular text-[11px] opacity-70">
                        · {n.publishedAt}
                      </span>
                    )}
                    {n.isPublic === false && (
                      <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                        비공개
                      </span>
                    )}
                    <span
                      className="inline-flex items-center gap-0.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]"
                      title="관리자 전용 조회수"
                    >
                      <Eye className="h-2.5 w-2.5" />
                      {getViewCount(postViews, 'note', n.id).toLocaleString('ko-KR')}
                    </span>
                  </div>
                  <p className="mt-0.5 font-bold">{n.title}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving || idx === 0}
                    onClick={async () => {
                      const reordered = [...notes];
                      const [moved] = reordered.splice(idx, 1);
                      reordered.splice(idx - 1, 0, moved);
                      setSaving(true);
                      try {
                        await firestoreService.reorderNotes(reordered, `노트 위로 이동: ${moved.title}`);
                        await onReload();
                        onToast('success', `"${moved.title}" 순서를 위로 올렸습니다.`);
                      } catch (err) {
                        onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    title="위로 이동"
                    aria-label={`${n.title} 위로 이동`}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={saving || idx === notes.length - 1}
                    onClick={async () => {
                      const reordered = [...notes];
                      const [moved] = reordered.splice(idx, 1);
                      reordered.splice(idx + 1, 0, moved);
                      setSaving(true);
                      try {
                        await firestoreService.reorderNotes(reordered, `노트 아래로 이동: ${moved.title}`);
                        await onReload();
                        onToast('success', `"${moved.title}" 순서를 아래로 내렸습니다.`);
                      } catch (err) {
                        onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    title="아래로 이동"
                    aria-label={`${n.title} 아래로 이동`}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await firestoreService.saveNote(
                          {...n, isPublic: n.isPublic === false},
                          false
                        );
                        await onReload();
                        onToast('success', `"${n.title}" 공개 상태를 변경했습니다.`);
                      } catch (err) {
                        onToast('error', `변경 실패: ${formatSafeErrorMessage(err)}`);
                      }
                    }}
                    title={n.isPublic === false ? '공개로 전환' : '비공개로 전환'}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                  >
                    {n.isPublic === false ? (
                      <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewNote(false);
                      setEditingNote({...n});
                      setNoteBodyText(n.paragraphs.join('\n\n'));
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestConfirm({
                        title: '노트 삭제',
                        description: `"${n.title}" 노트를 삭제하시겠습니까?`,
                        confirmLabel: '삭제',
                        danger: true,
                        onConfirm: async () => {
                          await firestoreService.deleteNote(n.id, n.title);
                          await onReload();
                          onToast('success', '삭제되었습니다.');
                        },
                      })
                    }
                    className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RECEIPTS TAB */}
      {subTab === 'receipts' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setIsNewReceipt(true);
                setEditingReceipt({
                  id: makeSafeDocId('rcpt'),
                  receiptNo: `RCPT-${String(receipts.length + 1).padStart(3, '0')}`,
                  workId: works[0]?.id ?? 'la-trinita',
                  workTitle: works[0]?.title ?? 'UNMIND COFFEE',
                  version: 'v1.1',
                  updatedAt: getKstTodayDotDate(),
                  barista: 'HEAD BARISTA',
                  items: [{itemCode: 'UPD-01', description: '업데이트 내역', detail: ''}],
                  footerNote: 'THANK YOU FOR VISITING UNMIND COFFEE',
                  isPublic: true,
                  sortOrder: receipts.length + 1,
                });
                onDirtyChange(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 업데이트 영수증</span>
            </button>
          </div>

          {editingReceipt && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  await firestoreService.saveReceipt(editingReceipt, isNewReceipt);
                  onDirtyChange(false);
                  setEditingReceipt(null);
                  await onReload();
                  onToast('success', '업데이트 영수증이 저장되었습니다.');
                } catch (err) {
                  onToast('error', `저장 실패: ${formatSafeErrorMessage(err)}`);
                } finally {
                  setSaving(false);
                }
              }}
              className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-4 dark:border-[#AC7D55] dark:bg-[#1B110C]"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <select
                  value={editingReceipt.workId}
                  onChange={(e) => {
                    const matched = works.find((w) => w.id === e.target.value);
                    setEditingReceipt({
                      ...editingReceipt,
                      workId: e.target.value,
                      workTitle: matched ? matched.title : editingReceipt.workTitle,
                    });
                    onDirtyChange(true);
                  }}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  {works.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title} ({w.code})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="작품명"
                  value={editingReceipt.workTitle}
                  onChange={(e) =>
                    setEditingReceipt({...editingReceipt, workTitle: e.target.value})
                  }
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <input
                  type="text"
                  placeholder="버전 (예: v1.2)"
                  value={editingReceipt.version}
                  onChange={(e) =>
                    setEditingReceipt({...editingReceipt, version: e.target.value})
                  }
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <input
                  type="text"
                  placeholder="업데이트 날짜"
                  value={editingReceipt.updatedAt}
                  onChange={(e) =>
                    setEditingReceipt({...editingReceipt, updatedAt: e.target.value})
                  }
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
              </div>
              <input
                type="text"
                placeholder="주요 패치 설명"
                value={editingReceipt.items[0]?.detail ?? ''}
                onChange={(e) => {
                  setEditingReceipt({
                    ...editingReceipt,
                    items: [
                      {
                        itemCode: editingReceipt.items[0]?.itemCode || 'UPD-01',
                        description: editingReceipt.items[0]?.description || '패치 내역',
                        detail: e.target.value,
                      },
                    ],
                  });
                  onDirtyChange(true);
                }}
                className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={editingReceipt.isPublic !== false}
                    onChange={(e) => {
                      setEditingReceipt({...editingReceipt, isPublic: e.target.checked});
                      onDirtyChange(true);
                    }}
                    className="accent-[#713D16]"
                  />
                  <span>일반 방문자에게 공개</span>
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReceipt(null);
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 text-xs"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-sm bg-[#713D16] px-4 py-1.5 text-xs font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
                  >
                    저장
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {receipts.map((rcpt) => (
              <div
                key={rcpt.id}
                className="flex items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                      {rcpt.receiptNo} · {rcpt.version} · {rcpt.updatedAt}
                    </span>
                    {rcpt.isPublic === false && (
                      <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                        비공개
                      </span>
                    )}
                    <span
                      className="inline-flex items-center gap-0.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F5DFA4]"
                      title="관리자 전용 조회수"
                    >
                      <Eye className="h-2.5 w-2.5" />
                      {getViewCount(postViews, 'receipt', rcpt.id).toLocaleString('ko-KR')}
                    </span>
                  </div>
                  <p className="font-bold">{rcpt.workTitle}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await firestoreService.saveReceipt(
                          {...rcpt, isPublic: rcpt.isPublic === false},
                          false
                        );
                        await onReload();
                        onToast('success', `"${rcpt.workTitle}" 공개 상태를 변경했습니다.`);
                      } catch (err) {
                        onToast('error', `변경 실패: ${formatSafeErrorMessage(err)}`);
                      }
                    }}
                    title={rcpt.isPublic === false ? '공개로 전환' : '비공개로 전환'}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                  >
                    {rcpt.isPublic === false ? (
                      <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewReceipt(false);
                      setEditingReceipt({...rcpt});
                      onDirtyChange(false);
                    }}
                    className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestConfirm({
                        title: '영수증 삭제',
                        description: `"${rcpt.workTitle} (${rcpt.version})" 영수증을 삭제하시겠습니까?`,
                        confirmLabel: '삭제',
                        danger: true,
                        onConfirm: async () => {
                          await firestoreService.deleteReceipt(rcpt.id, rcpt.workTitle);
                          await onReload();
                          onToast('success', '삭제되었습니다.');
                        },
                      })
                    }
                    className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <PixelCollectionPickerModal
        isOpen={pairingPixelPickerOpen}
        items={pixelCollection}
        works={works}
        title="도트 보관함에서 작품 페어링 이미지 선택"
        initialCategoryFilter="cafe_menu"
        onSelect={(picked) => {
          setEditingWork((prev) => (prev ? {...prev, pairingImageUrl: picked.imageUrl} : prev));
          onDirtyChange(true);
          setPairingPixelPickerOpen(false);
          onToast('success', `"${picked.name}" 도트 이미지를 작품 페어링 이미지로 연결했습니다.`);
        }}
        onClose={() => setPairingPixelPickerOpen(false)}
      />
    </div>
  );
};
