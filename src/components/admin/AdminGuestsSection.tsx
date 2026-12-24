import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FlipHorizontal2,
  FolderOpen,
  Layers,
  MessageSquare,
  Move,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import type {
  AdminDefaultTimePreset,
  AssetSlot,
  CafeEnvironmentConfig,
  CafeGuestCharacter,
  GuestSceneType,
  GuestTimeSlot,
  PixelCollectionItem,
  SiteBrandConfig,
  SiteSettingsConfig,
  TimeOfDay,
  WorkItem,
} from '../../types/cafe';
import {
  clampGuestCoordinates,
  clampGuestScale,
  cloneGuestAsHiddenDuplicate,
  doesGuestMatchScene,
  doesGuestMatchTimeSlot,
  GUEST_COORD_BOUNDS,
  GUEST_DIALOGUE_MAX_LENGTH,
  GUEST_DIALOGUES_MAX_COUNT,
  GUEST_SCALE_BOUNDS,
  GUEST_SCENE_OPTIONS,
  GUEST_TIME_SLOT_OPTIONS,
  isDataOrBase64ImageUrl,
  normalizeGuestScene,
  parseGuestDialoguesBulk,
  sanitizeGuestDialogues,
  sanitizeGuestImageUrl,
} from '../../utils/cafeGuests';
import {usePanZoomViewport} from '../../hooks/usePanZoomViewport';
import {isWorkInSeries, resolveEffectiveSeriesCatalog} from '../../utils/workCatalog';
import {BackgroundLayer} from '../game/layers/BackgroundLayer';
import {ObjectsLayer} from '../game/layers/ObjectsLayer';
import {PixelCollectionPickerModal} from './AdminPixelCollectionSection';
import {AdminStageZoomToolbar} from './AdminStageZoomToolbar';
import {MediaUrlFieldActions} from './MediaUrlFieldActions';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';

interface AdminGuestsSectionProps {
  siteSettings: SiteSettingsConfig;
  brand: SiteBrandConfig;
  environment: CafeEnvironmentConfig;
  works: WorkItem[];
  assets: Record<string, AssetSlot>;
  pixelCollection?: PixelCollectionItem[];
  rulesStatus?: {
    cafeGuestsReady: boolean;
  };
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

function presetToTimeOfDay(preset: AdminDefaultTimePreset): TimeOfDay {
  return preset === 'dusk' || preset === 'night' ? 'evening' : 'morning';
}

function createBlankGuest(
  nextIndex: number,
  defaultScene: 'interior' | 'exterior' = 'interior'
): CafeGuestCharacter {
  return {
    id: makeSafeDocId('guest'),
    name: '',
    workId: '',
    imageUrl: '',
    scale: 1,
    flipX: false,
    layerOrder: nextIndex,
    defaultX: Math.min(82, 22 + ((nextIndex - 1) % 5) * 14),
    defaultY: 84,
    isVisible: true,
    scene: defaultScene,
    timeSlot: 'all',
    isRandomSpawn: false,
    spawnProbability: 100,
    movementEnabled: false,
    moveRange: 8,
    dialogueEnabled: true,
    dialogues: [],
    sortOrder: nextIndex,
  };
}

export const AdminGuestsSection: React.FC<AdminGuestsSectionProps> = ({
  siteSettings,
  brand,
  environment,
  works,
  assets,
  pixelCollection = [],
  rulesStatus,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const savedGuests = useMemo(
    () => siteSettings.cafeGuests ?? [],
    [siteSettings.cafeGuests]
  );
  const savedDragEnabled = siteSettings.guestDragEnabled !== false;

  const [guestsDraft, setGuestsDraft] = useState<CafeGuestCharacter[]>(savedGuests);
  const [guestDragEnabled, setGuestDragEnabled] = useState<boolean>(savedDragEnabled);
  const [selectedGuestId, setSelectedGuestId] = useState<string>(
    () => savedGuests[0]?.id ?? ''
  );
  const [hasStageDraftChanges, setHasStageDraftChanges] = useState(false);

  // Preview scene & time filter in Placement Editor
  const [previewScene, setPreviewScene] = useState<'interior' | 'exterior'>('interior');
  const [previewPreset, setPreviewPreset] = useState<AdminDefaultTimePreset>(
    environment.defaultTimePreset ?? 'day'
  );
  const [showHiddenInEditor, setShowHiddenInEditor] = useState(true);

  // Character CRUD modal / form state
  const [editingGuest, setEditingGuest] = useState<CafeGuestCharacter | null>(null);
  const [isNewGuest, setIsNewGuest] = useState(false);
  const [newDialogueText, setNewDialogueText] = useState('');
  const [bulkDialogueOpen, setBulkDialogueOpen] = useState(false);
  const [bulkDialogueRaw, setBulkDialogueRaw] = useState('');
  const [bulkDialogueMode, setBulkDialogueMode] = useState<'append' | 'replace'>('append');
  const [bulkDialogueSkipDup, setBulkDialogueSkipDup] = useState(true);
  const [pixelPickerOpen, setPixelPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Guest list search, visibility/scene filter & grouping
  const [guestSearchQuery, setGuestSearchQuery] = useState('');
  const [guestVisibilityFilter, setGuestVisibilityFilter] = useState<'all' | 'visible' | 'hidden'>(
    'all'
  );
  const [guestSceneFilter, setGuestSceneFilter] = useState<'all' | GuestSceneType>('all');
  const [guestGroupMode, setGuestGroupMode] = useState<'all' | 'work' | 'series'>('all');
  const [collapsedGuestGroups, setCollapsedGuestGroups] = useState<Record<string, boolean>>({});

  // Stage pointer drag state
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [draggingGuestId, setDraggingGuestId] = useState<string | null>(null);
  const dragMetaRef = useRef<{
    guestId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    setGuestsDraft(savedGuests);
    setGuestDragEnabled(savedDragEnabled);
    setHasStageDraftChanges(false);
    setSelectedGuestId((prev) =>
      prev && savedGuests.some((g) => g.id === prev) ? prev : savedGuests[0]?.id ?? ''
    );
  }, [savedGuests, savedDragEnabled]);

  useEffect(() => {
    onDirtyChange(hasStageDraftChanges || editingGuest !== null);
  }, [hasStageDraftChanges, editingGuest, onDirtyChange]);

  const selectedGuest = useMemo(
    () => guestsDraft.find((g) => g.id === selectedGuestId) ?? null,
    [guestsDraft, selectedGuestId]
  );

  // Viewport zoom & pan for precision placement (local view state only; never alters saved coordinates)
  const guestStageViewport = usePanZoomViewport({
    minScale: 1,
    maxScale: 3.5,
    zoomStep: 0.25,
    wheelZoomEnabled: true,
    dragPanEnabled: true,
    pinchZoomEnabled: true,
    externalWorldRef: stageRef,
  });

  // Global drag listeners for the Placement Editor stage
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      const stageEl = stageRef.current;
      if (!meta || e.pointerId !== meta.pointerId || !stageEl) return;

      const rect = stageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dxPct = ((e.clientX - meta.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - meta.startClientY) / rect.height) * 100;
      const next = clampGuestCoordinates(meta.startX + dxPct, meta.startY + dyPct);

      setGuestsDraft((prev) =>
        prev.map((g) =>
          g.id === meta.guestId ? {...g, defaultX: next.x, defaultY: next.y} : g
        )
      );
      setHasStageDraftChanges(true);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta || e.pointerId !== meta.pointerId) return;
      dragMetaRef.current = null;
      setDraggingGuestId(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const persistGuestsList = async (
    nextList: CafeGuestCharacter[],
    nextDragEnabled: boolean,
    auditLabel: string,
    rollbackList: CafeGuestCharacter[] = guestsDraft,
    rollbackDrag: boolean = guestDragEnabled,
    successToastText = 'CAFÉ GUESTS 설정이 저장되었습니다.'
  ) => {
    setSaving(true);
    try {
      await firestoreService.saveCafeGuestsState({
        cafeGuests: nextList,
        guestDragEnabled: nextDragEnabled,
        auditLabel,
      });
      setHasStageDraftChanges(false);
      await onReload();
      onToast('success', successToastText);
      return true;
    } catch (err) {
      // Restore previous valid state cleanly on save failure
      setGuestsDraft(rollbackList);
      setGuestDragEnabled(rollbackDrag);
      onToast('error', `손님 캐릭터 저장 실패: ${formatSafeErrorMessage(err)}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSavePlacementEditor = async () => {
    await persistGuestsList(
      guestsDraft,
      guestDragEnabled,
      `손님 캐릭터 배치 편집 (${guestsDraft.length}명)`,
      savedGuests,
      savedDragEnabled
    );
  };

  const handleResetAllUnsavedPlacement = () => {
    setGuestsDraft(savedGuests);
    setGuestDragEnabled(savedDragEnabled);
    setHasStageDraftChanges(false);
    onToast('info', '배치 편집 내용을 마지막 저장 상태로 되돌렸습니다.');
  };

  const handleResetSelectedGuestPosition = () => {
    if (!selectedGuest) return;
    const savedMatch = savedGuests.find((g) => g.id === selectedGuest.id);
    const targetCoords = savedMatch
      ? {x: savedMatch.defaultX, y: savedMatch.defaultY}
      : {x: 50, y: 84};
    setGuestsDraft((prev) =>
      prev.map((g) =>
        g.id === selectedGuest.id
          ? {...g, defaultX: targetCoords.x, defaultY: targetCoords.y}
          : g
      )
    );
    setHasStageDraftChanges(true);
  };

  const updateSelectedGuestDraft = (patch: Partial<CafeGuestCharacter>) => {
    if (!selectedGuestId) return;
    setGuestsDraft((prev) =>
      prev.map((g) => (g.id === selectedGuestId ? {...g, ...patch} : g))
    );
    setHasStageDraftChanges(true);
  };

  const handleToggleGuestDragGlobal = async (nextVal: boolean) => {
    const prevDrag = guestDragEnabled;
    setGuestDragEnabled(nextVal);
    await persistGuestsList(
      guestsDraft,
      nextVal,
      `방문자 손님 드래그 ${nextVal ? '허용' : '비활성화'}`,
      guestsDraft,
      prevDrag
    );
  };

  const handleToggleGuestVisibility = async (guest: CafeGuestCharacter) => {
    const prevList = guestsDraft;
    const nextList = prevList.map((g) =>
      g.id === guest.id ? {...g, isVisible: !g.isVisible} : g
    );
    setGuestsDraft(nextList);
    await persistGuestsList(
      nextList,
      guestDragEnabled,
      `손님 캐릭터 노출 변경: ${guest.name} (${!guest.isVisible ? 'ON' : 'OFF'})`,
      prevList,
      guestDragEnabled
    );
  };

  const canReorderGuests =
    guestGroupMode === 'all' &&
    !guestSearchQuery.trim() &&
    guestVisibilityFilter === 'all' &&
    guestSceneFilter === 'all';

  const handleMoveSortOrderById = async (guestId: string, delta: -1 | 1) => {
    if (!canReorderGuests) return;
    const index = guestsDraft.findIndex((g) => g.id === guestId);
    if (index < 0) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= guestsDraft.length) return;
    const prevList = guestsDraft;
    const copy = [...prevList];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const reindexed = copy.map((g, idx) => ({...g, sortOrder: idx + 1}));
    setGuestsDraft(reindexed);
    await persistGuestsList(
      reindexed,
      guestDragEnabled,
      `손님 목록 순서 변경: ${moved.name}`,
      prevList,
      guestDragEnabled
    );
  };

  const resetBulkDialogueForm = () => {
    setBulkDialogueOpen(false);
    setBulkDialogueRaw('');
    setBulkDialogueMode('append');
    setBulkDialogueSkipDup(true);
  };

  const startNewGuest = () => {
    setIsNewGuest(true);
    setEditingGuest(createBlankGuest(guestsDraft.length + 1, previewScene));
    setNewDialogueText('');
    resetBulkDialogueForm();
  };

  const startEditGuest = (guest: CafeGuestCharacter) => {
    setIsNewGuest(false);
    setEditingGuest({
      ...guest,
      scene: normalizeGuestScene(guest.scene),
      dialogues: [...guest.dialogues],
    });
    setNewDialogueText('');
    resetBulkDialogueForm();
  };

  const focusGuestOnStage = (guest: CafeGuestCharacter) => {
    setSelectedGuestId(guest.id);
    const guestScene = normalizeGuestScene(guest.scene);
    if (!doesGuestMatchScene(guestScene, previewScene)) {
      setPreviewScene(guestScene === 'exterior' ? 'exterior' : 'interior');
    }
  };

  const handleDuplicateGuest = async (guest: CafeGuestCharacter) => {
    if (saving) return;
    const prevList = guestsDraft;
    const nextId = makeSafeDocId('guest');
    const cloned = cloneGuestAsHiddenDuplicate(guest, nextId, prevList.length + 1);
    const nextList = [...prevList, cloned];
    setGuestsDraft(nextList);

    const ok = await persistGuestsList(
      nextList,
      guestDragEnabled,
      `손님 캐릭터 복제(기본 비공개): ${guest.name} -> ${cloned.name}`,
      prevList,
      guestDragEnabled,
      `"${guest.name}" 설정을 유지한 채 기본 비공개 상태로 복제 저장했습니다.`
    );
    if (ok) {
      setSelectedGuestId(cloned.id);
      if (guestVisibilityFilter === 'visible') {
        setGuestVisibilityFilter('all');
      }
      if (guestGroupMode === 'work') {
        const gKey = cloned.workId ? `work:${cloned.workId}` : 'work:__none__';
        setCollapsedGuestGroups((prev) => ({...prev, [gKey]: false}));
      } else if (guestGroupMode === 'series') {
        const linkedWork = cloned.workId ? workById.get(cloned.workId) : undefined;
        const matchedSeries = linkedWork
          ? effectiveSeries.find((s) => isWorkInSeries(linkedWork, s))
          : undefined;
        const sKey = matchedSeries
          ? `series:${matchedSeries.id}`
          : linkedWork?.seriesName?.trim()
            ? `series:name:${linkedWork.seriesName.trim().toLowerCase()}`
            : 'series:__none__';
        setCollapsedGuestGroups((prev) => ({...prev, [sKey]: false}));
      }
    }
  };

  const handleDeleteGuest = (guest: CafeGuestCharacter) => {
    onRequestConfirm({
      title: '손님 캐릭터 삭제 확인',
      description: `"${guest.name}" 손님 캐릭터와 등록된 대사·배치 설정을 삭제하시겠습니까?`,
      confirmLabel: '캐릭터 삭제',
      danger: true,
      onConfirm: async () => {
        const prevList = guestsDraft;
        const nextList = prevList
          .filter((g) => g.id !== guest.id)
          .map((g, idx) => ({...g, sortOrder: idx + 1}));
        setGuestsDraft(nextList);
        if (editingGuest?.id === guest.id) {
          setEditingGuest(null);
        }
        await persistGuestsList(
          nextList,
          guestDragEnabled,
          `손님 캐릭터 삭제: ${guest.name}`,
          prevList,
          guestDragEnabled
        );
      },
    });
  };

  const handleSaveGuestForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGuest) return;
    const cleanName = editingGuest.name.trim();
    if (!cleanName) {
      onToast('error', '캐릭터 이름을 입력해 주세요.');
      return;
    }

    const rawUrl = editingGuest.imageUrl.trim();
    if (!rawUrl) {
      onToast('error', '도트 이미지 URL을 입력해 주세요. (PNG 또는 GIF URL)');
      return;
    }
    if (isDataOrBase64ImageUrl(rawUrl)) {
      onToast(
        'error',
        'Base64(data:) 이미지는 Firestore에 직접 저장할 수 없습니다. 외부 URL(https://) 또는 / 경로를 사용해 주세요.'
      );
      return;
    }
    const safeUrl = sanitizeGuestImageUrl(rawUrl);
    if (!safeUrl) {
      onToast('error', '도트 이미지 URL은 https://, http:// 또는 / 경로만 허용됩니다.');
      return;
    }

    const coords = clampGuestCoordinates(editingGuest.defaultX, editingGuest.defaultY);
    const cleanedGuest: CafeGuestCharacter = {
      ...editingGuest,
      name: cleanName,
      workId: editingGuest.workId || '',
      imageUrl: safeUrl,
      scale: clampGuestScale(editingGuest.scale),
      layerOrder: Math.max(1, Math.min(99, Math.round(editingGuest.layerOrder || 1))),
      defaultX: coords.x,
      defaultY: coords.y,
      scene: normalizeGuestScene(editingGuest.scene),
      spawnProbability: Math.max(
        0,
        Math.min(100, Math.round(Number(editingGuest.spawnProbability) || 0))
      ),
      moveRange: Math.max(
        0,
        Math.min(35, Math.round((Number(editingGuest.moveRange) || 0) * 10) / 10)
      ),
      dialogues: sanitizeGuestDialogues(editingGuest.dialogues),
    };

    const prevList = guestsDraft;
    const nextList = isNewGuest
      ? [...prevList, cleanedGuest]
      : prevList.map((g) => (g.id === cleanedGuest.id ? cleanedGuest : g));

    const ok = await persistGuestsList(
      nextList,
      guestDragEnabled,
      isNewGuest ? `손님 캐릭터 등록: ${cleanName}` : `손님 캐릭터 수정: ${cleanName}`,
      prevList,
      guestDragEnabled
    );
    if (ok) {
      setSelectedGuestId(cleanedGuest.id);
      if (!doesGuestMatchScene(cleanedGuest.scene, previewScene)) {
        setPreviewScene(cleanedGuest.scene === 'exterior' ? 'exterior' : 'interior');
      }
      setEditingGuest(null);
    }
  };

  const addDialogueToEditing = () => {
    if (!editingGuest) return;
    const line = newDialogueText.trim();
    if (!line) return;
    if (line.length > GUEST_DIALOGUE_MAX_LENGTH) {
      onToast(
        'error',
        `대사는 한 줄당 최대 ${GUEST_DIALOGUE_MAX_LENGTH}자까지 입력할 수 있습니다.`
      );
      return;
    }
    if (editingGuest.dialogues.length >= GUEST_DIALOGUES_MAX_COUNT) {
      onToast('error', '캐릭터별 대사는 최대 20개까지 등록할 수 있습니다.');
      return;
    }
    setEditingGuest({
      ...editingGuest,
      dialogues: [...editingGuest.dialogues, line],
    });
    setNewDialogueText('');
  };

  const bulkDialoguePreview = useMemo(() => {
    if (!editingGuest) return null;
    return parseGuestDialoguesBulk({
      rawText: bulkDialogueRaw,
      existingDialogues: editingGuest.dialogues,
      mode: bulkDialogueMode,
      skipDuplicates: bulkDialogueSkipDup,
    });
  }, [editingGuest, bulkDialogueRaw, bulkDialogueMode, bulkDialogueSkipDup]);

  const handleApplyBulkDialogues = () => {
    if (!editingGuest || !bulkDialoguePreview) return;
    if (bulkDialoguePreview.hasErrors) {
      onToast('error', bulkDialoguePreview.errors[0] ?? '대사 제한을 확인해 주세요.');
      return;
    }
    if (bulkDialoguePreview.keptCount === 0) {
      onToast('info', '추가할 유효 대사가 없습니다.');
      return;
    }
    setEditingGuest({
      ...editingGuest,
      dialogues: bulkDialoguePreview.resultingDialogues,
    });
    setBulkDialogueRaw('');
    setBulkDialogueOpen(false);
    onToast(
      'info',
      `대사 ${bulkDialoguePreview.keptCount}개를 반영했습니다 (총 ${bulkDialoguePreview.resultingCount}/20개). "캐릭터 저장"을 누르면 DB에 저장됩니다.`
    );
  };

  const previewTimeOfDay = presetToTimeOfDay(previewPreset);
  const previewVisibleGuests = useMemo(() => {
    return [...guestsDraft]
      .filter((g) => {
        if (!showHiddenInEditor && !g.isVisible) return false;
        if (!doesGuestMatchScene(g.scene, previewScene)) return false;
        return doesGuestMatchTimeSlot(g.timeSlot, previewPreset, previewTimeOfDay);
      })
      .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);
  }, [guestsDraft, showHiddenInEditor, previewScene, previewPreset, previewTimeOfDay]);

  const workById = useMemo(() => {
    const map = new Map<string, WorkItem>();
    works.forEach((w) => map.set(w.id, w));
    return map;
  }, [works]);

  const workTitleById = useMemo(() => {
    const map = new Map<string, string>();
    works.forEach((w) => map.set(w.id, w.title));
    return map;
  }, [works]);

  const effectiveSeries = useMemo(
    () => resolveEffectiveSeriesCatalog(works, siteSettings.seriesCatalog),
    [works, siteSettings.seriesCatalog]
  );

  const filteredGuests = useMemo(() => {
    const q = guestSearchQuery.trim().toLowerCase();
    return guestsDraft.filter((g) => {
      if (guestVisibilityFilter === 'visible' && !g.isVisible) return false;
      if (guestVisibilityFilter === 'hidden' && g.isVisible) return false;
      if (guestSceneFilter !== 'all' && normalizeGuestScene(g.scene) !== guestSceneFilter) {
        return false;
      }
      if (q && !g.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [guestsDraft, guestVisibilityFilter, guestSceneFilter, guestSearchQuery]);

  const groupedGuestSections = useMemo(() => {
    if (guestGroupMode === 'all') {
      return [
        {
          key: '__all__',
          label: '전체 캐릭터 목록',
          sortWeight: 0,
          guests: filteredGuests,
        },
      ];
    }

    const groups = new Map<
      string,
      {key: string; label: string; sortWeight: number; guests: CafeGuestCharacter[]}
    >();

    filteredGuests.forEach((g) => {
      let key = '';
      let label = '';
      let sortWeight = 0;

      if (guestGroupMode === 'work') {
        const linkedWork = g.workId ? workById.get(g.workId) : undefined;
        key = linkedWork ? `work:${linkedWork.id}` : g.workId ? `work:${g.workId}` : 'work:__none__';
        label = linkedWork
          ? linkedWork.title
          : g.workId
            ? `작품 (${g.workId})`
            : '연결 작품 미지정';
        sortWeight = linkedWork ? (linkedWork.sortOrder ?? 0) : g.workId ? 9998 : 9999;
      } else {
        const linkedWork = g.workId ? workById.get(g.workId) : undefined;
        const matchedSeries = linkedWork
          ? effectiveSeries.find((s) => isWorkInSeries(linkedWork, s))
          : undefined;
        if (matchedSeries) {
          key = `series:${matchedSeries.id}`;
          label = matchedSeries.name;
          sortWeight = matchedSeries.sortOrder ?? 0;
        } else if (linkedWork?.seriesName?.trim()) {
          const sName = linkedWork.seriesName.trim();
          key = `series:name:${sName.toLowerCase()}`;
          label = sName;
          sortWeight = 9000;
        } else {
          key = 'series:__none__';
          label = '시리즈 미연결 / 단독·미지정';
          sortWeight = 9999;
        }
      }

      if (!groups.has(key)) {
        groups.set(key, {key, label, sortWeight, guests: []});
      }
      groups.get(key)!.guests.push(g);
    });

    return Array.from(groups.values()).sort((a, b) => {
      if (a.key.endsWith('__none__')) return 1;
      if (b.key.endsWith('__none__')) return -1;
      return a.sortWeight - b.sortWeight || a.label.localeCompare(b.label, 'ko');
    });
  }, [filteredGuests, guestGroupMode, workById, effectiveSeries]);

  const handleCollapseAllGuestGroups = () => {
    const next: Record<string, boolean> = {};
    groupedGuestSections.forEach((sec) => {
      if (sec.key !== '__all__') next[sec.key] = true;
    });
    setCollapsedGuestGroups(next);
  };

  const handleExpandAllGuestGroups = () => {
    setCollapsedGuestGroups({});
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            P3 CAFÉ GUESTS · INTERACTIVE STAGE PLACEMENT
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            카페 손님 캐릭터 관리 및 배치 편집기 ({guestsDraft.length}명)
          </h2>
          <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
            이미지 URL 참조 방식만 사용합니다(Base64 저장 차단). 배치 편집기에서 실제 카페 배경을 보며 드래그·배율·반전·레이어를 조절하세요.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]">
            <input
              type="checkbox"
              disabled={saving}
              checked={guestDragEnabled}
              onChange={(e) => void handleToggleGuestDragGlobal(e.target.checked)}
              className="accent-[#713D16]"
            />
            <span>방문자 손님 드래그 허용</span>
          </label>
          <button
            type="button"
            onClick={startNewGuest}
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>새 손님 등록</span>
          </button>
        </div>
      </div>

      {rulesStatus && !rulesStatus.cafeGuestsReady && (
        <div className="rounded-sm border-2 border-[#B4463C] bg-[#B4463C]/10 p-4 text-xs leading-relaxed text-[#7A1F18] dark:text-[#F4ACA4]">
          <p className="font-bold">Firestore <code>cafe_guests</code> 보안 규칙 반영 필요</p>
          <p className="mt-1">
            현재 Firestore 규칙에 분리된 <code>cafe_guests</code> 컬렉션 규칙이 반영되지 않았습니다. 최신 <code>firestore.rules</code> 배포 후 캐릭터 마이그레이션 및 비공개 캐릭터 격리를 완료해 주세요.
          </p>
        </div>
      )}

      {/* Interactive Stage Placement Editor */}
      <section className="space-y-4 rounded-sm border border-[#AC7D55] bg-[#F3E6D0] p-4 dark:border-[#6A4835] dark:bg-[#1B110C]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
              <Move className="h-4 w-4 text-[#713D16] dark:text-[#AC7D55]" />
              <span>실시간 카페 배경 배치 편집기</span>
              {hasStageDraftChanges && (
                <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] text-[#F8EEDD]">
                  미저장 배치 있음
                </span>
              )}
            </h3>
            <p className="mt-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
              캐릭터를 클릭해 선택한 뒤 스테이지 위에서 직접 드래그하거나 아래 수치로 미세 조정하세요.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div
              role="group"
              aria-label="배치 편집기 공간 선택"
              className="inline-flex overflow-hidden rounded-xs border border-[#713D16] dark:border-[#AC7D55]"
            >
              <button
                type="button"
                onClick={() => setPreviewScene('interior')}
                className={`px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  previewScene === 'interior'
                    ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'bg-[#FBF5EA] text-[#302019] hover:bg-[#F3E6D0] dark:bg-[#241711] dark:text-[#F8EEDD]'
                }`}
              >
                실내
              </button>
              <button
                type="button"
                onClick={() => setPreviewScene('exterior')}
                className={`border-l border-[#713D16] px-2.5 py-1.5 text-[11px] font-bold transition-colors dark:border-[#AC7D55] ${
                  previewScene === 'exterior'
                    ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'bg-[#FBF5EA] text-[#302019] hover:bg-[#F3E6D0] dark:bg-[#241711] dark:text-[#F8EEDD]'
                }`}
              >
                실외
              </button>
            </div>

            <select
              value={previewPreset}
              onChange={(e) => setPreviewPreset(e.target.value as AdminDefaultTimePreset)}
              aria-label="배치 편집기 시간대 미리보기"
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-xs font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <option value="dawn">미리보기: 아침</option>
              <option value="day">미리보기: 낮</option>
              <option value="dusk">미리보기: 저녁</option>
              <option value="night">미리보기: 밤</option>
            </select>

            <label className="flex items-center gap-1.5 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]">
              <input
                type="checkbox"
                checked={showHiddenInEditor}
                onChange={(e) => setShowHiddenInEditor(e.target.checked)}
                className="accent-[#713D16]"
              />
              <span>숨김 캐릭터 포함</span>
            </label>

            {hasStageDraftChanges && (
              <button
                type="button"
                disabled={saving}
                onClick={handleResetAllUnsavedPlacement}
                className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>변경 취소</span>
              </button>
            )}

            <button
              type="button"
              disabled={saving || !hasStageDraftChanges}
              onClick={() => void handleSavePlacementEditor()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-3.5 py-1.5 text-xs font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? '저장 중...' : '배치 상태 저장'}</span>
            </button>
          </div>
        </div>

        {/* Admin Viewport Zoom Bar (Viewing Zoom Only — Separate from Character Scale) */}
        <AdminStageZoomToolbar
          displayZoomPct={guestStageViewport.displayZoomPct}
          currentScale={guestStageViewport.transform.scale}
          minScale={guestStageViewport.minScale}
          maxScale={guestStageViewport.maxScale}
          selectedLabel={selectedGuest?.name}
          onZoomIn={guestStageViewport.zoomIn}
          onZoomOut={guestStageViewport.zoomOut}
          onResetView={() => guestStageViewport.resetView(1)}
        />

        {/* Live Café Stage Canvas */}
        <div
          ref={guestStageViewport.viewportRef}
          {...guestStageViewport.viewportEventHandlers}
          className={`cafe-stage-nodrag relative aspect-video w-full overflow-hidden rounded-sm border-2 border-[#713D16] bg-[#241711] select-none dark:border-[#AC7D55] ${
            guestStageViewport.isPanning
              ? 'cursor-grabbing [&_*]:!cursor-grabbing touch-none'
              : guestStageViewport.canPan
                ? 'cursor-grab touch-none'
                : ''
          }`}
        >
          <div
            ref={stageRef}
            style={guestStageViewport.worldStyle}
            className="cafe-stage-nodrag relative overflow-hidden select-none"
          >
          <BackgroundLayer
            scene={previewScene}
            timeOfDay={previewTimeOfDay}
            season={environment.defaultSeason}
            brand={brand}
            assets={assets}
            weatherEffectsEnabled={false}
            animationsEnabled={false}
          />
          <div className="pointer-events-none absolute inset-0">
            <ObjectsLayer
              scene={previewScene}
              timeOfDay={previewTimeOfDay}
              season={environment.defaultSeason}
              brand={brand}
              assets={assets}
              isRadioPlaying={false}
              animationsEnabled={false}
              onEnterCafe={() => undefined}
              onOpenModal={() => undefined}
              onHoverTip={() => undefined}
            />
          </div>

          {/* Reference Mouse Barista marker so admin avoids overlap */}
          {previewScene === 'interior' && assets.mascotSmile?.src && (
            <div
              style={{left: '38%', top: '84.5%', width: '7.6%'}}
              className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full opacity-55"
              title="오너 쥐 바리스타 기본 위치(참고용)"
            >
              <img
                src={assets.mascotSmile.src}
                alt="바리스타 기본 위치 참고"
                draggable={false}
                referrerPolicy="no-referrer"
                className="pixel-art h-auto w-full object-contain"
              />
            </div>
          )}

          {/* Guest Sprites on Stage */}
          {previewVisibleGuests.map((guest) => {
            const isSelected = guest.id === selectedGuestId;
            const isDragging = draggingGuestId === guest.id;
            const widthPct = Math.round(7.4 * guest.scale * 100) / 100;
            return (
              <React.Fragment key={guest.id}>
                {/* Movement range preview band when selected & movementEnabled */}
                {isSelected && guest.movementEnabled && guest.moveRange > 0 && (
                  <div
                    aria-hidden="true"
                    style={{
                      left: `${Math.max(
                        GUEST_COORD_BOUNDS.minX,
                        guest.defaultX - guest.moveRange
                      )}%`,
                      width: `${
                        Math.min(
                          GUEST_COORD_BOUNDS.maxX,
                          guest.defaultX + guest.moveRange
                        ) -
                        Math.max(GUEST_COORD_BOUNDS.minX, guest.defaultX - guest.moveRange)
                      }%`,
                      top: `${Math.max(GUEST_COORD_BOUNDS.minY, guest.defaultY - 4)}%`,
                      height: '6%',
                      zIndex: 18,
                    }}
                    className="pointer-events-none absolute rounded-xs border border-dashed border-[#96B78B] bg-[#566B50]/20"
                  />
                )}

                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === 'mouse') return;
                    e.stopPropagation();
                    setSelectedGuestId(guest.id);
                    setDraggingGuestId(guest.id);
                    dragMetaRef.current = {
                      guestId: guest.id,
                      pointerId: e.pointerId,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startX: guest.defaultX,
                      startY: guest.defaultY,
                    };
                  }}
                  style={{
                    left: `${guest.defaultX}%`,
                    top: `${guest.defaultY}%`,
                    width: `${widthPct}%`,
                    zIndex: 20 + Math.min(20, Math.max(1, guest.layerOrder)),
                  }}
                  className={`group absolute -translate-x-1/2 -translate-y-full touch-none select-none focus:outline-none ${
                    isDragging ? 'cursor-grabbing' : 'cursor-grab'
                  } ${!guest.isVisible ? 'opacity-45' : ''}`}
                >
                  <div
                    className={`flex flex-col items-center rounded-xs p-0.5 ${
                      isSelected
                        ? 'ring-2 ring-[#F5DFA4] ring-offset-1 ring-offset-[#1A100C]'
                        : 'hover:ring-1 hover:ring-[#DCC3A3]/70'
                    }`}
                  >
                    <span className="mb-0.5 whitespace-nowrap rounded-xs bg-[#1A100C]/85 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#F8EEDD]">
                      {guest.name}
                      {!guest.isVisible ? ' (OFF)' : ''}
                    </span>
                    {guest.imageUrl ? (
                      <img
                        src={guest.imageUrl}
                        alt={guest.name}
                        draggable={false}
                        referrerPolicy="no-referrer"
                        style={{
                          transform: guest.flipX ? 'scaleX(-1)' : undefined,
                        }}
                        className="pixel-art pointer-events-none h-auto w-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.45)]"
                      />
                    ) : (
                      <div className="flex h-12 w-10 items-center justify-center rounded-xs border border-dashed border-[#AC7D55] bg-[#302019]/85 text-[9px] text-[#F5DFA4]">
                        NO IMG
                      </div>
                    )}
                  </div>
                </button>
              </React.Fragment>
            );
          })}

          {previewVisibleGuests.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
              <p className="rounded-sm border border-[#AC7D55] bg-[#1A100C]/85 px-4 py-2 text-xs text-[#F5DFA4]">
                현재 공간({previewScene === 'exterior' ? '실외' : '실내'})·시간대에 등장하는 손님 캐릭터가 없습니다.
              </p>
            </div>
          )}
          </div>
        </div>

        {/* Selected Guest Fine-Tuning Inspector */}
        {guestsDraft.length > 0 && (
          <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 text-xs lg:grid-cols-12 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="space-y-1.5 lg:col-span-3">
              <label className="block font-bold text-[#713D16] dark:text-[#AC7D55]">
                편집 대상 캐릭터
              </label>
              <select
                value={selectedGuestId}
                onChange={(e) => {
                  const target = guestsDraft.find((g) => g.id === e.target.value);
                  if (target) focusGuestOnStage(target);
                  else setSelectedGuestId(e.target.value);
                }}
                className="w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-2 font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                {guestsDraft.map((g) => {
                  const scLabel =
                    GUEST_SCENE_OPTIONS.find((opt) => opt.value === normalizeGuestScene(g.scene))
                      ?.shortLabel ?? '실내';
                  return (
                    <option key={g.id} value={g.id}>
                      {g.name} [{scLabel}] ({g.isVisible ? 'ON' : 'OFF'})
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedGuest && (
              <div className="space-y-1.5 lg:col-span-2">
                <label className="block font-bold text-[#713D16] dark:text-[#AC7D55]">
                  배치 공간
                </label>
                <select
                  value={normalizeGuestScene(selectedGuest.scene)}
                  onChange={(e) => {
                    const nextScene = e.target.value as GuestSceneType;
                    updateSelectedGuestDraft({scene: nextScene});
                    if (nextScene === 'interior' || nextScene === 'exterior') {
                      setPreviewScene(nextScene);
                    }
                  }}
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-2 font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                >
                  {GUEST_SCENE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedGuest && (
              <>
                <div className="grid grid-cols-2 gap-2 lg:col-span-2">
                  <div>
                    <label className="block font-semibold">X 좌표 (%)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={GUEST_COORD_BOUNDS.minX}
                      max={GUEST_COORD_BOUNDS.maxX}
                      value={selectedGuest.defaultX}
                      onChange={(e) => {
                        const c = clampGuestCoordinates(
                          Number(e.target.value),
                          selectedGuest.defaultY
                        );
                        updateSelectedGuestDraft({defaultX: c.x});
                      }}
                      className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold">Y 좌표 (%)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={GUEST_COORD_BOUNDS.minY}
                      max={GUEST_COORD_BOUNDS.maxY}
                      value={selectedGuest.defaultY}
                      onChange={(e) => {
                        const c = clampGuestCoordinates(
                          selectedGuest.defaultX,
                          Number(e.target.value)
                        );
                        updateSelectedGuestDraft({defaultY: c.y});
                      }}
                      className="mt-1 w-full rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#1B110C]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 lg:col-span-2">
                  <div className="flex items-center justify-between font-semibold">
                    <span>크기 배율</span>
                    <span className="font-mono-tabular">{selectedGuest.scale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={GUEST_SCALE_BOUNDS.min}
                    max={GUEST_SCALE_BOUNDS.max}
                    step={0.05}
                    value={selectedGuest.scale}
                    onChange={(e) =>
                      updateSelectedGuestDraft({scale: clampGuestScale(e.target.value)})
                    }
                    className="w-full accent-[#713D16]"
                  />
                </div>

                <div className="flex flex-wrap items-end gap-1.5 lg:col-span-3">
                  <button
                    type="button"
                    onClick={() => updateSelectedGuestDraft({flipX: !selectedGuest.flipX})}
                    className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                      selectedGuest.flipX
                        ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                        : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                    }`}
                    title="좌우 방향 반전"
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    <span>반전</span>
                  </button>

                  <div className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
                    <Layers className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                    <span className="font-mono-tabular">L{selectedGuest.layerOrder}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedGuestDraft({
                          layerOrder: Math.max(1, selectedGuest.layerOrder - 1),
                        })
                      }
                      title="뒤로(레이어 감소)"
                      className="rounded-xs border border-[#DCC3A3] px-1 py-0.5 text-[10px] dark:border-[#4A3226]"
                    >
                      뒤
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedGuestDraft({
                          layerOrder: Math.min(99, selectedGuest.layerOrder + 1),
                        })
                      }
                      title="앞으로(레이어 증가)"
                      className="rounded-xs border border-[#DCC3A3] px-1 py-0.5 text-[10px] dark:border-[#4A3226]"
                    >
                      앞
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedGuestDraft({isVisible: !selectedGuest.isVisible})
                    }
                    className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1.5 font-semibold ${
                      selectedGuest.isVisible
                        ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                        : 'border-[#8C2B22]/60 bg-[#F8EEDD] text-[#8C2B22] dark:bg-[#1B110C] dark:text-[#F4ACA4]'
                    }`}
                  >
                    {selectedGuest.isVisible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                    <span>{selectedGuest.isVisible ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetSelectedGuestPosition}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#1B110C]"
                    title="선택 캐릭터 위치 초기화"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>초기화</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Character Create / Edit Form */}
      {editingGuest && (
        <form
          onSubmit={handleSaveGuestForm}
          className="space-y-4 rounded-sm border-2 border-[#713D16] bg-[#F8EEDD] p-5 text-xs dark:border-[#AC7D55] dark:bg-[#1B110C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
            <h3 className="text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
              {isNewGuest
                ? '새 손님 캐릭터 등록'
                : `손님 캐릭터 수정: ${editingGuest.name}`}
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingGuest(null)}
                className="rounded-sm border border-[#DCC3A3] px-3 py-1.5 dark:border-[#4A3226]"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-sm bg-[#713D16] px-4 py-1.5 font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                {saving ? '저장 중...' : '캐릭터 저장'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block font-semibold">캐릭터 이름 *</label>
              <input
                type="text"
                required
                value={editingGuest.name}
                onChange={(e) =>
                  setEditingGuest({...editingGuest, name: e.target.value})
                }
                placeholder="예: 루카스 / 로렌조"
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>

            <div>
              <label className="block font-semibold">연결 작품 (선택)</label>
              <select
                value={editingGuest.workId ?? ''}
                onChange={(e) =>
                  setEditingGuest({...editingGuest, workId: e.target.value})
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
              <label className="block font-semibold">배치 공간</label>
              <select
                value={normalizeGuestScene(editingGuest.scene)}
                onChange={(e) =>
                  setEditingGuest({
                    ...editingGuest,
                    scene: e.target.value as GuestSceneType,
                  })
                }
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              >
                {GUEST_SCENE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {normalizeGuestScene(editingGuest.scene) === 'both' && (
                <p className="mt-1 text-[10px] text-[#713D16] dark:text-[#F5DFA4]">
                  실내·실외에서 같은 X/Y 좌표와 배율을 공유합니다.
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold">등장 시간대</label>
              <select
                value={editingGuest.timeSlot}
                onChange={(e) =>
                  setEditingGuest({
                    ...editingGuest,
                    timeSlot: e.target.value as GuestTimeSlot,
                  })
                }
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              >
                {GUEST_TIME_SLOT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Image URL + Pixel Collection Picker + Preview */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-9">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block font-semibold">
                  도트 이미지 URL * (PNG / GIF / WebP URL 또는 /assets/... 경로 · Base64 금지)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <MediaUrlFieldActions
                    compact
                    category="dots"
                    hint={editingGuest.name || 'guest'}
                    onToast={onToast}
                    onSelect={(item) => {
                      setEditingGuest((prev) =>
                        prev ? {...prev, imageUrl: item.url} : prev
                      );
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setPixelPickerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] bg-[#F3E6D0] px-2.5 py-1 text-[11px] font-bold text-[#713D16] hover:bg-[#713D16] hover:text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4] dark:hover:bg-[#AC7D55] dark:hover:text-[#1A100C]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>PIXEL COLLECTION에서 이미지 불러오기</span>
                  </button>
                </div>
              </div>
              <input
                type="text"
                required
                value={editingGuest.imageUrl}
                onChange={(e) =>
                  setEditingGuest({...editingGuest, imageUrl: e.target.value})
                }
                placeholder="https://... 또는 /assets/guests/char.png"
                className="mt-1.5 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              />
              {isDataOrBase64ImageUrl(editingGuest.imageUrl) && (
                <p className="mt-1 font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                  Base64(`data:`) 이미지는 Firestore에 저장할 수 없습니다. URL만 입력해 주세요.
                </p>
              )}
            </div>

            <div className="flex items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2 sm:col-span-3 dark:border-[#4A3226] dark:bg-[#241711]">
              {sanitizeGuestImageUrl(editingGuest.imageUrl) ? (
                <img
                  src={sanitizeGuestImageUrl(editingGuest.imageUrl)}
                  alt="미리보기"
                  referrerPolicy="no-referrer"
                  style={{
                    transform: editingGuest.flipX ? 'scaleX(-1)' : undefined,
                  }}
                  className="pixel-art h-16 w-16 object-contain"
                />
              ) : (
                <span className="text-[11px] opacity-60">도트 미리보기</span>
              )}
            </div>
          </div>

          {/* Placement / Visual Params */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="block font-semibold">기본 X (%)</label>
              <input
                type="number"
                step={0.5}
                min={GUEST_COORD_BOUNDS.minX}
                max={GUEST_COORD_BOUNDS.maxX}
                value={editingGuest.defaultX}
                onChange={(e) =>
                  setEditingGuest({
                    ...editingGuest,
                    defaultX: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block font-semibold">기본 Y (%)</label>
              <input
                type="number"
                step={0.5}
                min={GUEST_COORD_BOUNDS.minY}
                max={GUEST_COORD_BOUNDS.maxY}
                value={editingGuest.defaultY}
                onChange={(e) =>
                  setEditingGuest({
                    ...editingGuest,
                    defaultY: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block font-semibold">배율 (0.4~2.5)</label>
              <input
                type="number"
                step={0.05}
                min={GUEST_SCALE_BOUNDS.min}
                max={GUEST_SCALE_BOUNDS.max}
                value={editingGuest.scale}
                onChange={(e) =>
                  setEditingGuest({...editingGuest, scale: Number(e.target.value)})
                }
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block font-semibold">레이어 순서 (1~99)</label>
              <input
                type="number"
                min={1}
                max={99}
                value={editingGuest.layerOrder}
                onChange={(e) =>
                  setEditingGuest({
                    ...editingGuest,
                    layerOrder: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-mono-tabular dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div className="flex flex-col justify-end gap-1.5">
              <label className="flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={editingGuest.flipX}
                  onChange={(e) =>
                    setEditingGuest({...editingGuest, flipX: e.target.checked})
                  }
                  className="accent-[#713D16]"
                />
                <span>좌우 반전</span>
              </label>
              <label className="flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={editingGuest.isVisible}
                  onChange={(e) =>
                    setEditingGuest({...editingGuest, isVisible: e.target.checked})
                  }
                  className="accent-[#713D16]"
                />
                <span>방문자 화면 등장</span>
              </label>
            </div>
          </div>

          {/* Spawn & Movement Settings */}
          <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 sm:grid-cols-2 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="space-y-2">
              <label className="flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={editingGuest.isRandomSpawn}
                  onChange={(e) =>
                    setEditingGuest({
                      ...editingGuest,
                      isRandomSpawn: e.target.checked,
                    })
                  }
                  className="accent-[#713D16]"
                />
                <Sparkles className="h-3.5 w-3.5 text-[#AC7D55]" />
                <span>랜덤 등장 사용 (확률에 따라 카페 방문)</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="w-24 text-[11px] opacity-80">등장 확률 (%):</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!editingGuest.isRandomSpawn}
                  value={editingGuest.spawnProbability}
                  onChange={(e) =>
                    setEditingGuest({
                      ...editingGuest,
                      spawnProbability: Number(e.target.value),
                    })
                  }
                  className="w-24 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 font-mono-tabular disabled:opacity-45 dark:border-[#4A3226] dark:bg-[#1B110C]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={editingGuest.movementEnabled}
                  onChange={(e) =>
                    setEditingGuest({
                      ...editingGuest,
                      movementEnabled: e.target.checked,
                    })
                  }
                  className="accent-[#713D16]"
                />
                <Move className="h-3.5 w-3.5 text-[#566B50]" />
                <span>자동 산책/움직임 ON (기본 위치 기준 왕복)</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="w-24 text-[11px] opacity-80">이동 범위 (%):</span>
                <input
                  type="number"
                  min={0}
                  max={35}
                  step={1}
                  disabled={!editingGuest.movementEnabled}
                  value={editingGuest.moveRange}
                  onChange={(e) =>
                    setEditingGuest({
                      ...editingGuest,
                      moveRange: Number(e.target.value),
                    })
                  }
                  className="w-24 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 font-mono-tabular disabled:opacity-45 dark:border-[#4A3226] dark:bg-[#1B110C]"
                />
              </div>
            </div>
          </div>

          {/* Click Random Dialogues Manager */}
          <div className="space-y-3 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#AC7D55]">
                <MessageSquare className="h-3.5 w-3.5" />
                <span>클릭 랜덤 대사 ({editingGuest.dialogues.length}/20)</span>
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setBulkDialogueOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-xs border px-2.5 py-1 text-[11px] font-semibold ${
                    bulkDialogueOpen
                      ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                      : 'border-[#713D16] bg-[#F8EEDD] text-[#713D16] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4]'
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  <span>{bulkDialogueOpen ? '일괄 등록 닫기' : '여러 줄 일괄 등록'}</span>
                </button>
                <label className="flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={editingGuest.dialogueEnabled}
                    onChange={(e) =>
                      setEditingGuest({
                        ...editingGuest,
                        dialogueEnabled: e.target.checked,
                      })
                    }
                    className="accent-[#713D16]"
                  />
                  <span>클릭 대사 말풍선 사용</span>
                </label>
              </div>
            </div>

            {bulkDialogueOpen && bulkDialoguePreview && (
              <div className="space-y-3 rounded-xs border border-[#AC7D55] bg-[#F3E6D0] p-3 text-xs dark:border-[#6A4835] dark:bg-[#1B110C]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#713D16] dark:text-[#F5DFA4]">
                      여러 줄 대사 일괄 등록 (줄바꿈 기준 자동 분리)
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-80">
                      예: <code>❝Benvenuta, bimba.❞(어서 와, 아가.)</code> 처럼 외국어 원문과 번역을 한 줄에 함께 붙여넣으세요. 최대 20개 · 줄당 180자 제한을 초과하면 임의로 잘라내지 않고 오류를 안내합니다.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-0.5 dark:border-[#4A3226] dark:bg-[#241711]">
                    <button
                      type="button"
                      onClick={() => setBulkDialogueMode('append')}
                      className={`rounded-xs px-2.5 py-1 text-[11px] font-semibold ${
                        bulkDialogueMode === 'append'
                          ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                          : 'opacity-80'
                      }`}
                    >
                      기존 대사에 추가
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkDialogueMode('replace')}
                      className={`rounded-xs px-2.5 py-1 text-[11px] font-semibold ${
                        bulkDialogueMode === 'replace'
                          ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                          : 'opacity-80'
                      }`}
                    >
                      기존 대사 전체 교체
                    </button>
                  </div>

                  <label className="flex items-center gap-1.5 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      checked={bulkDialogueSkipDup}
                      onChange={(e) => setBulkDialogueSkipDup(e.target.checked)}
                      className="accent-[#713D16]"
                    />
                    <span>중복 대사 자동 제외</span>
                  </label>
                </div>

                <textarea
                  rows={5}
                  value={bulkDialogueRaw}
                  onChange={(e) => setBulkDialogueRaw(e.target.value)}
                  placeholder={`❝Benvenuta, bimba.❞(어서 와, 아가.)\n❝Che piacere vederti.❞(널 보니 반갑군.)\n❝왔어, 애기야?❞`}
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 text-xs leading-relaxed dark:border-[#4A3226] dark:bg-[#241711]"
                />

                {/* Preview & Validation Summary */}
                <div className="space-y-2 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 dark:border-[#4A3226] dark:bg-[#241711]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-tabular font-semibold">
                      입력 {bulkDialoguePreview.items.length}줄
                      {bulkDialoguePreview.emptyLineCount > 0 &&
                        ` · 빈 줄 ${bulkDialoguePreview.emptyLineCount}개 제거`}
                      {bulkDialoguePreview.duplicateCount > 0 &&
                        ` · 중복 ${bulkDialoguePreview.duplicateCount}개 감지`}
                    </span>
                    <span
                      className={`font-mono-tabular font-bold ${
                        bulkDialoguePreview.exceedsMaxCount
                          ? 'text-[#8C2B22] dark:text-[#F4ACA4]'
                          : 'text-[#566B50] dark:text-[#96B78B]'
                      }`}
                    >
                      현재 {editingGuest.dialogues.length}개 → 적용 후{' '}
                      {bulkDialoguePreview.resultingCount}/{GUEST_DIALOGUES_MAX_COUNT}개
                    </span>
                  </div>

                  {bulkDialoguePreview.errors.length > 0 && (
                    <div className="space-y-1 rounded-xs border border-[#8C2B22] bg-[#8C2B22]/10 p-2 text-[11px] font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                      {bulkDialoguePreview.errors.map((errText, errIdx) => (
                        <p key={errIdx} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{errText}</span>
                        </p>
                      ))}
                    </div>
                  )}

                  {bulkDialoguePreview.items.length > 0 && (
                    <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                      {bulkDialoguePreview.items.map((item) => (
                        <div
                          key={`${item.lineNumber}-${item.text.slice(0, 12)}`}
                          className={`flex items-center justify-between gap-2 rounded-xs border px-2 py-1 text-[11px] ${
                            item.exceedsMaxLength && !item.willSkip
                              ? 'border-[#8C2B22] bg-[#8C2B22]/10'
                              : item.willSkip
                                ? 'border-[#DCC3A3]/70 bg-[#F3E6D0]/50 opacity-60 dark:border-[#4A3226] dark:bg-[#1B110C]/50'
                                : 'border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#1B110C]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            <span className="shrink-0 font-mono-tabular opacity-60">
                              L{item.lineNumber}
                            </span>
                            <span className="truncate">{item.text}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.duplicateSource === 'existing' && (
                              <span className="rounded-xs bg-[#AC7D55]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                                기존 중복{item.willSkip ? '(제외)' : ''}
                              </span>
                            )}
                            {item.duplicateSource === 'batch' && (
                              <span className="rounded-xs bg-[#AC7D55]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                                입력 내 중복{item.willSkip ? '(제외)' : ''}
                              </span>
                            )}
                            <span
                              className={`font-mono-tabular text-[10px] ${
                                item.exceedsMaxLength
                                  ? 'font-bold text-[#8C2B22] dark:text-[#F4ACA4]'
                                  : 'opacity-70'
                              }`}
                            >
                              {item.length}/{GUEST_DIALOGUE_MAX_LENGTH}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBulkDialogueRaw('');
                        setBulkDialogueOpen(false);
                      }}
                      className="rounded-xs border border-[#DCC3A3] px-2.5 py-1 text-[11px] dark:border-[#4A3226]"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={
                        bulkDialoguePreview.hasErrors || bulkDialoguePreview.keptCount === 0
                      }
                      onClick={handleApplyBulkDialogues}
                      className="rounded-xs bg-[#713D16] px-3 py-1 text-[11px] font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                    >
                      미리보기 대사 {bulkDialoguePreview.keptCount}개 적용
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={180}
                value={newDialogueText}
                onChange={(e) => setNewDialogueText(e.target.value.slice(0, 180))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addDialogueToEditing();
                  }
                }}
                placeholder="손님을 클릭했을 때 출력할 랜덤 대사를 입력하고 추가를 누르세요. (최대 180자)"
                className="flex-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-1.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
              />
              <button
                type="button"
                onClick={addDialogueToEditing}
                className="inline-flex items-center gap-1 rounded-xs bg-[#713D16] px-3 py-1.5 font-semibold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>대사 추가</span>
              </button>
            </div>

            {editingGuest.dialogues.length === 0 ? (
              <p className="text-[11px] opacity-70">
                등록된 대사가 없습니다. 대사가 0개이거나 클릭 대사가 OFF인 경우 말풍선이 뜨지 않습니다.
              </p>
            ) : (
              <div className="space-y-1.5">
                {editingGuest.dialogues.map((line, dIdx) => (
                  <div key={`${editingGuest.id}-dlg-${dIdx}`} className="flex items-center gap-2">
                    <span className="w-6 shrink-0 font-mono-tabular text-[11px] opacity-65">
                      #{dIdx + 1}
                    </span>
                    <input
                      type="text"
                      maxLength={180}
                      value={line}
                      onChange={(e) => {
                        const next = [...editingGuest.dialogues];
                        next[dIdx] = e.target.value.slice(0, 180);
                        setEditingGuest({...editingGuest, dialogues: next});
                      }}
                      className="flex-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 dark:border-[#4A3226] dark:bg-[#1B110C]"
                    />
                    <span className="hidden w-12 shrink-0 text-right font-mono-tabular text-[10px] opacity-60 sm:inline">
                      {line.length}/180
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingGuest({
                          ...editingGuest,
                          dialogues: editingGuest.dialogues.filter((_, i) => i !== dIdx),
                        })
                      }
                      className="rounded-xs border border-[#8C2B22]/50 p-1 text-[#8C2B22]"
                      title="대사 삭제"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      )}

      {/* Search, Visibility Filter, Grouping Toolbar */}
      {guestsDraft.length > 0 && (
        <div className="space-y-2.5 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 opacity-60" />
              <input
                type="text"
                value={guestSearchQuery}
                onChange={(e) => setGuestSearchQuery(e.target.value)}
                placeholder="캐릭터 이름 검색..."
                className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pr-8 pl-8 dark:border-[#4A3226] dark:bg-[#241711]"
              />
              {guestSearchQuery && (
                <button
                  type="button"
                  onClick={() => setGuestSearchQuery('')}
                  aria-label="검색어 지우기"
                  className="absolute top-2 right-2 opacity-60 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="md:col-span-2">
              <select
                value={guestSceneFilter}
                onChange={(e) =>
                  setGuestSceneFilter(e.target.value as 'all' | GuestSceneType)
                }
                aria-label="캐릭터 배치 공간 필터"
                className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="all">공간 전체</option>
                <option value="interior">실내만</option>
                <option value="exterior">실외만</option>
                <option value="both">실내·외 모두</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={guestVisibilityFilter}
                onChange={(e) =>
                  setGuestVisibilityFilter(e.target.value as 'all' | 'visible' | 'hidden')
                }
                aria-label="캐릭터 공개 상태 필터"
                className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="all">공개 전체 ({guestsDraft.length})</option>
                <option value="visible">
                  공개 ({guestsDraft.filter((g) => g.isVisible).length})
                </option>
                <option value="hidden">
                  비공개 ({guestsDraft.filter((g) => !g.isVisible).length})
                </option>
              </select>
            </div>

            <div className="md:col-span-4">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={guestGroupMode}
                  onChange={(e) =>
                    setGuestGroupMode(e.target.value as 'all' | 'work' | 'series')
                  }
                  aria-label="캐릭터 목록 그룹화 기준"
                  className="min-w-0 flex-1 rounded-xs border border-[#713D16] bg-[#F3E6D0] px-2.5 py-1.5 font-bold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
                >
                  <option value="all">전체 목록 (순서 편집)</option>
                  <option value="work">작품별 그룹 보기</option>
                  <option value="series">시리즈별 그룹 보기</option>
                </select>
                {guestGroupMode !== 'all' && groupedGuestSections.length > 0 && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={handleExpandAllGuestGroups}
                      className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                    >
                      전체 펼치기
                    </button>
                    <button
                      type="button"
                      onClick={handleCollapseAllGuestGroups}
                      className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-1.5 text-[11px] font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
                    >
                      전체 접기
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {!canReorderGuests && (
            <p className="text-[11px] opacity-70">
              필터링 또는 그룹 보기 상태입니다. 목록 순서(↑/↓) 변경은 &quot;전체 목록&quot; 및 필터 해제 상태에서 사용할 수 있습니다. (현재 표시 {filteredGuests.length}/{guestsDraft.length}명)
            </p>
          )}
        </div>
      )}

      {/* Registered Guest List */}
      <div className="space-y-3">
        {guestsDraft.length === 0 ? (
          <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-8 text-center text-xs text-[#302019]/75 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]/75">
            <Users className="mx-auto mb-2 h-6 w-6 text-[#713D16] dark:text-[#AC7D55]" />
            <p className="font-semibold">등록된 카페 손님 캐릭터가 없습니다.</p>
            <p className="mt-1">상단의 &quot;새 손님 등록&quot; 버튼을 눌러 첫 캐릭터를 배치해 보세요.</p>
          </div>
        ) : filteredGuests.length === 0 ? (
          <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-8 text-center text-xs text-[#302019]/75 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]/75">
            <Search className="mx-auto mb-2 h-6 w-6 text-[#713D16] dark:text-[#AC7D55]" />
            <p className="font-semibold">검색·필터 조건에 일치하는 캐릭터가 없습니다.</p>
            <button
              type="button"
              onClick={() => {
                setGuestSearchQuery('');
                setGuestVisibilityFilter('all');
                setGuestSceneFilter('all');
              }}
              className="mt-2 rounded-xs border border-[#713D16] px-3 py-1 text-[11px] font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
            >
              필터 초기화
            </button>
          </div>
        ) : (
          groupedGuestSections.map((group) => {
            const isCollapsed = guestGroupMode !== 'all' && Boolean(collapsedGuestGroups[group.key]);
            const publicCount = group.guests.filter((item) => item.isVisible).length;
            const privateCount = group.guests.length - publicCount;
            return (
              <section key={group.key} className="space-y-2">
                {guestGroupMode !== 'all' && (
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGuestGroups((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] px-3.5 py-2 text-left text-xs font-bold dark:border-[#4A3226] dark:bg-[#241711]"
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
                      {group.guests.length}명 (공개 {publicCount} · 비공개 {privateCount})
                    </span>
                  </button>
                )}

                {!isCollapsed && (
                  <div className="space-y-2">
                    {group.guests.map((g, idx) => {
                      const linkedWorkTitle = g.workId ? workTitleById.get(g.workId) : undefined;
                      const slotMeta =
                        GUEST_TIME_SLOT_OPTIONS.find((opt) => opt.value === g.timeSlot) ??
                        GUEST_TIME_SLOT_OPTIONS[0];
                      const normalizedScene = normalizeGuestScene(g.scene);
                      const sceneMeta =
                        GUEST_SCENE_OPTIONS.find((opt) => opt.value === normalizedScene) ??
                        GUEST_SCENE_OPTIONS[0];
                      return (
                        <div
                          key={g.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border p-3 text-xs ${
                            selectedGuestId === g.id
                              ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#241711]'
                              : 'border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => focusGuestOnStage(g)}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#1B110C]">
                              {g.imageUrl ? (
                                <img
                                  src={g.imageUrl}
                                  alt={g.name}
                                  referrerPolicy="no-referrer"
                                  style={{transform: g.flipX ? 'scaleX(-1)' : undefined}}
                                  className="pixel-art h-full w-full object-contain"
                                />
                              ) : (
                                <span className="text-[10px] opacity-50">NO IMG</span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono-tabular font-bold text-[#713D16] dark:text-[#AC7D55]">
                                  #{g.sortOrder || idx + 1} · L{g.layerOrder}
                                </span>
                                <span className="font-bold text-[#302019] dark:text-[#F8EEDD]">
                                  {g.name}
                                </span>
                                {!g.isVisible && (
                                  <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                                    비공개
                                  </span>
                                )}
                                <span
                                  className={`rounded-xs border px-1.5 py-0.5 text-[10px] font-semibold ${
                                    normalizedScene === 'exterior'
                                      ? 'border-[#3D6B8E]/70 bg-[#3D6B8E]/12 text-[#274B68] dark:border-[#7BB0D6]/60 dark:text-[#A8D1EE]'
                                      : normalizedScene === 'both'
                                        ? 'border-[#713D16]/70 bg-[#713D16]/12 text-[#713D16] dark:border-[#AC7D55]/70 dark:text-[#F5DFA4]'
                                        : 'border-[#DCC3A3] dark:border-[#4A3226]'
                                  }`}
                                >
                                  {sceneMeta.shortLabel}
                                </span>
                                <span className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226]">
                                  {slotMeta.shortLabel}
                                </span>
                                {g.isRandomSpawn && (
                                  <span className="rounded-xs border border-[#AC7D55] px-1.5 py-0.5 text-[10px] text-[#713D16] dark:text-[#F5DFA4]">
                                    랜덤 {g.spawnProbability}%
                                  </span>
                                )}
                                {g.movementEnabled && (
                                  <span className="rounded-xs border border-[#566B50] px-1.5 py-0.5 text-[10px] text-[#566B50] dark:text-[#96B78B]">
                                    이동 ±{g.moveRange}%
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-[11px] opacity-75">
                                위치 ({g.defaultX}%, {g.defaultY}%) · 배율 {g.scale.toFixed(2)}x · 대사{' '}
                                {g.dialogueEnabled ? `${g.dialogues.length}개` : 'OFF'}
                                {linkedWorkTitle ? ` · 작품: ${linkedWorkTitle}` : ''}
                              </p>
                            </div>
                          </button>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {canReorderGuests && (
                              <>
                                <button
                                  type="button"
                                  disabled={saving || idx === 0}
                                  onClick={() => void handleMoveSortOrderById(g.id, -1)}
                                  className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                                  title="위로"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving || idx === guestsDraft.length - 1}
                                  onClick={() => void handleMoveSortOrderById(g.id, 1)}
                                  className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                                  title="아래로"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleToggleGuestVisibility(g)}
                              className={`inline-flex items-center gap-1 rounded-xs border px-2 py-1 text-[11px] font-semibold ${
                                g.isVisible
                                  ? 'border-[#566B50]/60 text-[#566B50] dark:text-[#96B78B]'
                                  : 'border-[#8C2B22]/60 text-[#8C2B22] dark:text-[#F4ACA4]'
                              }`}
                              title={g.isVisible ? '클릭하여 비공개로 전환' : '클릭하여 공개로 전환'}
                            >
                              {g.isVisible ? (
                                <>
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>공개</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" />
                                  <span>비공개</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDuplicateGuest(g)}
                              className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] px-2 py-1 text-[11px] font-semibold disabled:opacity-45 dark:border-[#4A3226]"
                              title="설정 그대로 비공개 상태로 복제 저장"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              <span>복제</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditGuest(g)}
                              className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>수정</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGuest(g)}
                              className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22] dark:text-[#F4ACA4]"
                              title="삭제"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>

      <PixelCollectionPickerModal
        isOpen={pixelPickerOpen && editingGuest !== null}
        items={pixelCollection}
        works={works}
        title="PIXEL COLLECTION에서 손님 캐릭터 이미지 선택"
        initialCharacterFilter={
          editingGuest?.name &&
          pixelCollection.some(
            (it) => (it.characterName ?? '').trim() === editingGuest.name.trim()
          )
            ? editingGuest.name.trim()
            : ''
        }
        initialWorkFilter={editingGuest?.workId || 'all'}
        initialCategoryFilter="all"
        onSelect={(picked) => {
          setEditingGuest((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              imageUrl: picked.imageUrl,
              name: prev.name.trim() ? prev.name : picked.characterName || picked.name,
              workId: prev.workId ? prev.workId : picked.workId || '',
            };
          });
          setPixelPickerOpen(false);
          onToast('info', `"${picked.name}" 이미지를 선택했습니다.`);
        }}
        onClose={() => setPixelPickerOpen(false)}
      />
    </div>
  );
};
