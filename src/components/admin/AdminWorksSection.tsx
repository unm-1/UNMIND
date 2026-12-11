import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  ChevronRight,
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
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import type {
  AssetSlot,
  BaristaNote,
  ReceiptEntry,
  RoastingProject,
  SiteSettingsConfig,
  WorkExternalLink,
  WorkExternalLinkKind,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../../types/cafe';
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
import {SafeImage} from '../common/SafeImage';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';

interface AdminWorksSectionProps {
  works: WorkItem[];
  siteSettings: SiteSettingsConfig;
  roasting: RoastingProject[];
  notes: BaristaNote[];
  receipts: ReceiptEntry[];
  assets: Record<string, AssetSlot>;
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

type WorksSubTab = 'works' | 'roasting' | 'notes' | 'receipts';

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

  // Filter, collapse, sort state
  const activeSortMode = normalizeWorkSortMode(siteSettings.menuSortMode);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeriesId, setFilterSeriesId] = useState<string>('ALL');
  const [filterVisibility, setFilterVisibility] = useState<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL');
  const [collapsedSeries, setCollapsedSeries] = useState<Record<string, boolean>>({});
  const [dragWorkState, setDragWorkState] = useState<{workId: string; groupKey: string} | null>(
    null
  );
  const [optimisticSeriesCatalog, setOptimisticSeriesCatalog] = useState<WorkSeriesItem[] | null>(
    null
  );
  const [optimisticWorks, setOptimisticWorks] = useState<WorkItem[] | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);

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

  // Secondary sub-editors
  const [editingRoast, setEditingRoast] = useState<RoastingProject | null>(null);
  const [isNewRoast, setIsNewRoast] = useState(false);
  const [editingNote, setEditingNote] = useState<BaristaNote | null>(null);
  const [isNewNote, setIsNewNote] = useState(false);
  const [noteBodyText, setNoteBodyText] = useState('');
  const [editingReceipt, setEditingReceipt] = useState<ReceiptEntry | null>(null);
  const [isNewReceipt, setIsNewReceipt] = useState(false);

  const currentWorks = optimisticWorks ?? works;
  const currentConfiguredSeries = optimisticSeriesCatalog ?? siteSettings.seriesCatalog;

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
    filterSeriesId === 'ALL' &&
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

  const handleDropSeriesOrder = async (targetSeriesId: string) => {
    if (orderBusy || !dragSeriesId || dragSeriesId === targetSeriesId) {
      setDragSeriesId(null);
      return;
    }
    const fromIdx = manualSeriesList.findIndex((s) => s.id === dragSeriesId);
    const toIdx = manualSeriesList.findIndex((s) => s.id === targetSeriesId);
    setDragSeriesId(null);
    if (fromIdx < 0 || toIdx < 0) return;

    const copy = [...manualSeriesList];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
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

  const handleDropWorkInGroup = async (
    groupKey: string,
    groupWorks: WorkItem[],
    targetWorkId: string
  ) => {
    if (!dragWorkState) return;
    const {workId: sourceWorkId, groupKey: sourceGroupKey} = dragWorkState;
    setDragWorkState(null);

    if (orderBusy) return;
    if (!isReorderAllowed) {
      onToast('info', '수동 정렬 모드 및 전체 보기 상태에서만 드래그 정렬이 가능합니다.');
      return;
    }
    if (sourceGroupKey !== groupKey || sourceWorkId === targetWorkId) {
      return;
    }

    const fromIdx = groupWorks.findIndex((w) => w.id === sourceWorkId);
    const toIdx = groupWorks.findIndex((w) => w.id === targetWorkId);
    if (fromIdx < 0 || toIdx < 0) return;

    const copy = [...groupWorks];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);

    const {updates, optimisticList} = buildGroupReindexResult(groupKey, copy);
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
      roastLevel: 'Medium Roast',
      tastingNotes: ['서사 몰입'],
      tags: ['신규'],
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
      pairingDrink: '하우스 아메리카노',
      platformLabel: 'CRACK에서 플레이',
      externalUrl: 'https://crack.wrtn.ai',
      crackUrl: 'https://crack.wrtn.ai',
      crackLabel: 'CRACK에서 플레이',
      crackEnabled: true,
      externalLinks: [],
      flavor: {sweetness: 3, tension: 3, darkness: 2, immersion: 4},
    };
    setIsNewWork(true);
    setEditingWork(blank);
    setTagsText((blank.tags ?? []).join(', '));
    setTastingText(blank.tastingNotes.join(', '));
    setShowPreview(true);
    onDirtyChange(true);
  };

  const startEditWork = (w: WorkItem) => {
    setIsNewWork(false);
    setEditingWork({
      ...w,
      seriesId: w.seriesId ?? '',
      workUpdatedAt: w.workUpdatedAt ?? '',
      siteEditedAt: w.siteEditedAt ?? '',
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

      const normalized: WorkItem = {
        ...editingWork,
        seriesId: matchedSeries ? matchedSeries.id : '',
        seriesName: matchedSeries ? matchedSeries.name : '',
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
    return (
      <div
        key={w.id}
        draggable={isReorderAllowed && !orderBusy}
        onDragStart={() => {
          if (isReorderAllowed && !orderBusy) {
            setDragWorkState({workId: w.id, groupKey});
          }
        }}
        onDragOver={(e) => {
          if (isReorderAllowed && !orderBusy && dragWorkState?.groupKey === groupKey) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          void handleDropWorkInGroup(groupKey, groupItems, w.id);
        }}
        onDragEnd={() => setDragWorkState(null)}
        className={`flex flex-col gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
          dragWorkState?.workId === w.id ? 'bg-[#F3E6D0] opacity-70 dark:bg-[#2A1B14]' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {isReorderAllowed && (
            <span
              className="hidden cursor-grab text-[#713D16]/60 sm:inline-flex dark:text-[#AC7D55]/60"
              title="드래그하여 순서 이동"
            >
              <GripVertical className="h-4 w-4" />
            </span>
          )}
          <div className="h-14 w-11 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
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
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
              <span>{w.genre}</span>
              <span>· 출시 {w.releasedAt || '-'}</span>
              {w.workUpdatedAt && <span>· 작품수정 {w.workUpdatedAt}</span>}
              {w.siteEditedAt && <span>· 웹편집 {w.siteEditedAt}</span>}
            </p>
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
            작품 · 시리즈 · 로스팅 · 노트 · 영수증 관리
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
          {[
            {id: 'works' as const, label: `작품·시리즈 (${works.length})`},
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
                      <label className="block font-semibold">대표 이미지 URL (선택)</label>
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
                      return (
                        <div
                          key={ser.id}
                          draggable={!orderBusy}
                          onDragStart={() => {
                            if (!orderBusy) setDragSeriesId(ser.id);
                          }}
                          onDragOver={(e) => {
                            if (!orderBusy) e.preventDefault();
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropSeriesOrder(ser.id);
                          }}
                          onDragEnd={() => setDragSeriesId(null)}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs dark:border-[#4A3226] dark:bg-[#241711] ${
                            dragSeriesId === ser.id ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <GripVertical className="hidden h-4 w-4 shrink-0 cursor-grab opacity-50 sm:block" />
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

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold">
                        썸네일 URL (직접 입력 시 우선 적용)
                      </label>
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
                    <div>
                      <label className="block text-xs font-semibold">추천 카페 페어링</label>
                      <input
                        type="text"
                        value={editingWork.pairingDrink}
                        onChange={(e) => {
                          setEditingWork({...editingWork, pairingDrink: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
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

                  {/* Summary with multi-line preservation */}
                  <div>
                    <label className="block text-xs font-semibold">
                      작품 소개 (줄바꿈 그대로 반영됨)
                    </label>
                    <textarea
                      rows={4}
                      value={editingWork.summary}
                      onChange={(e) => {
                        setEditingWork({...editingWork, summary: e.target.value});
                        onDirtyChange(true);
                      }}
                      className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                    />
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
                      MENU &amp; DETAIL LIVE PREVIEW
                    </p>
                    <div className="flex items-start gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <div className="h-24 w-18 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] dark:border-[#4A3226]">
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

                    <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
                      <p className="mb-1.5 font-semibold text-[#713D16] dark:text-[#AC7D55]">
                        소개글 줄바꿈 미리보기
                      </p>
                      <p className="whitespace-pre-line leading-relaxed opacity-90">
                        {editingWork.summary || '작품 소개 미리보기가 여기에 표시됩니다.'}
                      </p>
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
              return (
                <div
                  key={groupKey}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSeries((prev) => ({...prev, [groupKey]: !isCollapsed}))
                    }
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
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

            {groupedBuckets.showUncategorized && (
              <div className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedSeries((prev) => ({
                      ...prev,
                      UNASSIGNED: !prev.UNASSIGNED,
                    }))
                  }
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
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
            )}
          </div>
        </div>
      )}

      {/* ROASTING TAB */}
      {subTab === 'roasting' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setIsNewRoast(true);
                setEditingRoast({
                  id: makeSafeDocId('roast'),
                  code: `RST-${String(roasting.length + 1).padStart(2, '0')}`,
                  workingTitle: '',
                  genre: '스토리챗',
                  stage: '로스팅 중',
                  progress: 40,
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="작업 제목"
                  value={editingRoast.workingTitle}
                  onChange={(e) => {
                    setEditingRoast({...editingRoast, workingTitle: e.target.value});
                    onDirtyChange(true);
                  }}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <input
                  type="text"
                  placeholder="장르"
                  value={editingRoast.genre}
                  onChange={(e) => setEditingRoast({...editingRoast, genre: e.target.value})}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="진척도 %"
                  value={editingRoast.progress}
                  onChange={(e) =>
                    setEditingRoast({...editingRoast, progress: Number(e.target.value)})
                  }
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
              </div>
              <textarea
                rows={2}
                placeholder="티저 메모"
                value={editingRoast.previewNote}
                onChange={(e) => {
                  setEditingRoast({...editingRoast, previewNote: e.target.value});
                  onDirtyChange(true);
                }}
                className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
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
            {roasting.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular font-semibold text-[#713D16] dark:text-[#AC7D55]">
                      {r.code} · {r.progress}%
                    </span>
                    {r.isPublic === false && (
                      <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                        비공개
                      </span>
                    )}
                  </div>
                  <p className="font-bold">{r.workingTitle}</p>
                </div>
                <div className="flex items-center gap-1.5">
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
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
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
                  sortOrder: notes.length + 1,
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

          {editingNote && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  const paragraphs = noteBodyText
                    .split(/\n{2,}/)
                    .map((p) => p.trim())
                    .filter(Boolean);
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="노트 제목"
                  value={editingNote.title}
                  onChange={(e) => setEditingNote({...editingNote, title: e.target.value})}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
                <input
                  type="text"
                  placeholder="요약"
                  value={editingNote.excerpt}
                  onChange={(e) => setEditingNote({...editingNote, excerpt: e.target.value})}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                />
              </div>
              <textarea
                rows={4}
                placeholder="본문 (빈 줄로 문단 구분)"
                value={noteBodyText}
                onChange={(e) => {
                  setNoteBodyText(e.target.value);
                  onDirtyChange(true);
                }}
                className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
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
            {notes.map((n) => (
              <div
                key={n.id}
                className="flex items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                      {n.number} · {n.category}
                    </span>
                    {n.isPublic === false && (
                      <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                        비공개
                      </span>
                    )}
                  </div>
                  <p className="font-bold">{n.title}</p>
                </div>
                <div className="flex items-center gap-1.5">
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
    </div>
  );
};
