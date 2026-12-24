import React, {useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Coffee,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Link2,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import type {
  PairingMenuCategory,
  PairingMenuItem,
  PixelCollectionItem,
  WorkItem,
} from '../../types/cafe';
import {
  applyPairingBulkRows,
  exportPairingMenuJsonPayload,
  PAIRING_CATEGORY_LABELS,
  PAIRING_MENU_MAX_ITEMS,
  parsePairingMenuBulkInput,
  sanitizePairingMenuCatalog,
} from '../../utils/roastingPairing';
import {
  makePixelCollectionId,
  normalizeUrlForDuplicateCheck,
  sanitizePixelCollectionItem,
} from '../../utils/pixelCollection';
import {sanitizeCatalogUrl} from '../../utils/workCatalog';
import {SafeImage} from '../common/SafeImage';
import {
  downloadJsonFile,
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';
import {PixelCollectionPickerModal} from './AdminPixelCollectionSection';
import {MediaUrlFieldActions} from './MediaUrlFieldActions';

interface AdminPairingMenuTabProps {
  menuCatalog: PairingMenuItem[];
  works: WorkItem[];
  pixelCollection?: PixelCollectionItem[];
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const CATEGORY_ORDER: PairingMenuCategory[] = [
  'coffee',
  'tea',
  'non_coffee',
  'dessert',
];

export const AdminPairingMenuTab: React.FC<AdminPairingMenuTabProps> = ({
  menuCatalog,
  works,
  pixelCollection = [],
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | PairingMenuCategory>('ALL');
  const [editing, setEditing] = useState<PairingMenuItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pixelPickerOpen, setPixelPickerOpen] = useState(false);
  const [saveToPixelVault, setSaveToPixelVault] = useState(true);
  const [syncingVault, setSyncingVault] = useState(false);

  // Bulk import / export state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRawText, setBulkRawText] = useState('');
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update'>('skip');
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(() => new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pixelUrlSet = useMemo(() => {
    const set = new Set<string>();
    pixelCollection.forEach((p) => {
      const norm = normalizeUrlForDuplicateCheck(p.imageUrl);
      if (norm) set.add(norm);
    });
    return set;
  }, [pixelCollection]);

  const sortedCatalog = useMemo(
    () => sanitizePairingMenuCatalog(menuCatalog),
    [menuCatalog]
  );

  const unregisteredMenuItems = useMemo(() => {
    const seenUrls = new Set<string>();
    const list: PairingMenuItem[] = [];
    sortedCatalog.forEach((item) => {
      const norm = normalizeUrlForDuplicateCheck(item.imageUrl ?? '');
      if (!norm || pixelUrlSet.has(norm) || seenUrls.has(norm)) return;
      seenUrls.add(norm);
      list.push(item);
    });
    return list;
  }, [sortedCatalog, pixelUrlSet]);

  const filteredCatalog = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? sortedCatalog
        : sortedCatalog.filter((item) => item.category === categoryFilter),
    [sortedCatalog, categoryFilter]
  );

  const linkedWorksByMenuId = useMemo(() => {
    const map = new Map<
      string,
      Array<{workId: string; title: string; role: '음료' | '디저트'; isPublic: boolean}>
    >();
    works.forEach((w) => {
      if (w.pairingDrinkMode === 'catalog' && w.pairingDrinkId) {
        const list = map.get(w.pairingDrinkId) ?? [];
        list.push({
          workId: w.id,
          title: w.title,
          role: '음료',
          isPublic: w.isPublic !== false,
        });
        map.set(w.pairingDrinkId, list);
      }
      if (w.pairingDessertMode === 'catalog' && w.pairingDessertId) {
        const list = map.get(w.pairingDessertId) ?? [];
        list.push({
          workId: w.id,
          title: w.title,
          role: '디저트',
          isPublic: w.isPublic !== false,
        });
        map.set(w.pairingDessertId, list);
      }
    });
    return map;
  }, [works]);

  const bulkParseResult = useMemo(
    () => parsePairingMenuBulkInput(bulkRawText, sortedCatalog),
    [bulkRawText, sortedCatalog]
  );

  const updateBulkTextAndDefaultSelection = (
    nextText: string,
    nextStrategy: 'skip' | 'update' = duplicateStrategy
  ) => {
    setBulkRawText(nextText);
    const parsed = parsePairingMenuBulkInput(nextText, sortedCatalog);
    const nextSelected = new Set<string>();
    parsed.rows.forEach((row) => {
      if (row.status === 'new') {
        nextSelected.add(row.rowKey);
      } else if (row.status === 'duplicate_existing' && nextStrategy === 'update') {
        nextSelected.add(row.rowKey);
      }
    });
    setSelectedRowKeys(nextSelected);
  };

  const handleDuplicateStrategyChange = (nextStrategy: 'skip' | 'update') => {
    setDuplicateStrategy(nextStrategy);
    const nextSelected = new Set<string>();
    bulkParseResult.rows.forEach((row) => {
      if (row.status === 'new') {
        nextSelected.add(row.rowKey);
      } else if (row.status === 'duplicate_existing' && nextStrategy === 'update') {
        nextSelected.add(row.rowKey);
      }
    });
    setSelectedRowKeys(nextSelected);
  };

  const handleBulkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      updateBulkTextAndDefaultSelection(content, duplicateStrategy);
      setBulkOpen(true);
      onToast('info', `"${file.name}" 파일을 불러왔습니다. 미리보기에서 항목을 확인하세요.`);
    } catch (err) {
      onToast('error', `파일 읽기 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  const handleExportJson = () => {
    const payload = exportPairingMenuJsonPayload(sortedCatalog);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`unmind-pairing-menu-${dateStamp}.json`, payload);
    onToast('success', `공통 페어링 메뉴 ${payload.count}종을 JSON으로 내보냈습니다.`);
  };

  const bulkSimulation = useMemo(() => {
    return applyPairingBulkRows({
      existingCatalog: sortedCatalog,
      rows: bulkParseResult.rows,
      selectedRowKeys,
      duplicateStrategy,
      generateId: () => makeSafeDocId('pmenu'),
    });
  }, [sortedCatalog, bulkParseResult.rows, selectedRowKeys, duplicateStrategy]);

  const handleApplyBulkImport = async () => {
    if (busy) return;
    if (bulkParseResult.parseError) {
      onToast('error', bulkParseResult.parseError);
      return;
    }
    const result = applyPairingBulkRows({
      existingCatalog: sortedCatalog,
      rows: bulkParseResult.rows,
      selectedRowKeys,
      duplicateStrategy,
      generateId: () => makeSafeDocId('pmenu'),
    });
    if (result.error) {
      onToast('error', result.error);
      return;
    }
    if (result.addedCount === 0 && result.updatedCount === 0) {
      onToast('info', '신규 추가 또는 업데이트할 선택 항목이 없습니다.');
      return;
    }

    setBusy(true);
    try {
      await firestoreService.savePairingMenuState({
        pairingMenuCatalog: result.nextCatalog,
        auditLabel: `공통 페어링 일괄 등록 (신규 ${result.addedCount}건 · 수정 ${result.updatedCount}건)`,
      });
      await onReload();
      setBulkRawText('');
      setSelectedRowKeys(new Set());
      setBulkOpen(false);
      onToast(
        'success',
        `페어링 메뉴 일괄 등록 완료: 신규 ${result.addedCount}건, 업데이트 ${result.updatedCount}건 (건너뜀 ${result.skippedCount}건).`
      );
    } catch (err) {
      onToast('error', `일괄 등록 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const startNewItem = () => {
    setIsNew(true);
    setSaveToPixelVault(true);
    setEditing({
      id: makeSafeDocId('pmenu'),
      name: '',
      englishName: '',
      category: 'coffee',
      description: '',
      imageUrl: '',
      isPublic: true,
      sortOrder: sortedCatalog.length + 1,
    });
    onDirtyChange(true);
  };

  const buildCafeMenuPixelItem = (menu: PairingMenuItem, sortOrder: number) =>
    sanitizePixelCollectionItem(
      {
        id: makePixelCollectionId(),
        name: menu.name.trim() || '카페 메뉴',
        imageUrl: sanitizeCatalogUrl(menu.imageUrl ?? ''),
        category: 'cafe_menu',
        description: (menu.description ?? '').trim(),
        adminMemo: '페어링 메뉴에서 등록',
        isActive: true,
        sortOrder,
      },
      sortOrder
    );

  const handleRegisterItemToVault = async (item: PairingMenuItem) => {
    if (syncingVault || busy) return;
    const norm = normalizeUrlForDuplicateCheck(item.imageUrl ?? '');
    if (!norm) {
      onToast('error', '등록 가능한 이미지 URL이 없습니다.');
      return;
    }
    if (pixelUrlSet.has(norm)) {
      onToast('info', '이미 도트 보관함에 등록된 이미지입니다.');
      return;
    }
    setSyncingVault(true);
    try {
      const pixelItem = buildCafeMenuPixelItem(item, pixelCollection.length + 1);
      await firestoreService.savePixelCollectionItem(pixelItem, true);
      await onReload();
      onToast('success', `"${item.name}" 이미지를 도트 보관함(카페 메뉴)에 등록했습니다.`);
    } catch (err) {
      onToast('error', `도트 보관함 등록 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSyncingVault(false);
    }
  };

  const handleBulkRegisterToVault = async () => {
    if (syncingVault || busy || unregisteredMenuItems.length === 0) return;
    setSyncingVault(true);
    let successCount = 0;
    let failCount = 0;
    try {
      let nextOrder = pixelCollection.length + 1;
      for (const item of unregisteredMenuItems) {
        try {
          const pixelItem = buildCafeMenuPixelItem(item, nextOrder++);
          await firestoreService.savePixelCollectionItem(pixelItem, true);
          successCount += 1;
        } catch {
          failCount += 1;
        }
      }
      await onReload();
      if (failCount === 0) {
        onToast(
          'success',
          `기존 페어링 메뉴 이미지 ${successCount}건을 도트 보관함(카페 메뉴)에 등록했습니다.`
        );
      } else {
        onToast(
          'error',
          `도트 보관함 등록 결과: 성공 ${successCount}건, 실패 ${failCount}건.`
        );
      }
    } finally {
      setSyncingVault(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) {
      onToast('error', '메뉴명을 입력해 주세요.');
      return;
    }
    const rawImg = (editing.imageUrl ?? '').trim();
    if (rawImg && !sanitizeCatalogUrl(rawImg)) {
      onToast('error', '이미지 URL은 https:// 또는 / 경로만 허용됩니다.');
      return;
    }

    setBusy(true);
    try {
      const cleanName = editing.name.trim();
      const nextItem: PairingMenuItem = {
        id: editing.id,
        name: cleanName,
        category: editing.category,
        ...(editing.englishName?.trim() ? {englishName: editing.englishName.trim()} : {}),
        ...(editing.description?.trim() ? {description: editing.description.trim()} : {}),
        ...(rawImg ? {imageUrl: sanitizeCatalogUrl(rawImg)} : {}),
        isPublic: editing.isPublic !== false,
        sortOrder: Number.isFinite(editing.sortOrder)
          ? editing.sortOrder
          : sortedCatalog.length + 1,
      };

      const nextList = isNew
        ? [...sortedCatalog, nextItem]
        : sortedCatalog.map((item) => (item.id === nextItem.id ? nextItem : item));

      await firestoreService.savePairingMenuState({
        pairingMenuCatalog: nextList,
        auditLabel: isNew ? `페어링 메뉴 등록: ${cleanName}` : `페어링 메뉴 수정: ${cleanName}`,
      });

      let registeredToVault = false;
      let vaultSyncError: unknown = null;
      const savedImgNorm = normalizeUrlForDuplicateCheck(nextItem.imageUrl ?? '');
      if (saveToPixelVault && savedImgNorm && !pixelUrlSet.has(savedImgNorm)) {
        try {
          const pixelItem = buildCafeMenuPixelItem(nextItem, pixelCollection.length + 1);
          await firestoreService.savePixelCollectionItem(pixelItem, true);
          registeredToVault = true;
        } catch (vaultErr) {
          vaultSyncError = vaultErr;
        }
      }

      onDirtyChange(false);
      setEditing(null);
      await onReload();
      if (vaultSyncError) {
        onToast(
          'error',
          `"${cleanName}" 메뉴는 저장되었지만 도트 보관함 등록에 실패했습니다: ${formatSafeErrorMessage(vaultSyncError)}`
        );
      } else {
        onToast(
          'success',
          registeredToVault
            ? `"${cleanName}" 메뉴가 저장되고 도트 보관함(카페 메뉴)에도 등록되었습니다.`
            : `"${cleanName}" 메뉴가 저장되었습니다.`
        );
      }
    } catch (err) {
      onToast('error', `메뉴 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    if (busy || categoryFilter !== 'ALL') return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sortedCatalog.length) return;
    const copy = [...sortedCatalog];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const reindexed = copy.map((item, idx) => ({...item, sortOrder: idx + 1}));

    setBusy(true);
    try {
      await firestoreService.savePairingMenuState({
        pairingMenuCatalog: reindexed,
        auditLabel: `페어링 메뉴 순서 이동: ${moved.name}`,
      });
      await onReload();
      onToast('info', `"${moved.name}" 순서를 변경했습니다.`);
    } catch (err) {
      onToast('error', `순서 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePublic = async (item: PairingMenuItem) => {
    if (busy) return;
    setBusy(true);
    try {
      const nextList = sortedCatalog.map((m) =>
        m.id === item.id ? {...m, isPublic: item.isPublic === false} : m
      );
      await firestoreService.savePairingMenuState({
        pairingMenuCatalog: nextList,
        auditLabel: `페어링 메뉴 공개 변경: ${item.name}`,
      });
      await onReload();
      onToast(
        'success',
        `"${item.name}" 메뉴를 ${item.isPublic === false ? '공개' : '비공개'}로 전환했습니다.`
      );
    } catch (err) {
      onToast('error', `상태 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = (item: PairingMenuItem) => {
    const refCount = linkedWorksByMenuId.get(item.id)?.length ?? 0;
    onRequestConfirm({
      title: '페어링 메뉴 삭제 확인',
      description:
        refCount > 0
          ? `"${item.name}" 메뉴를 삭제하시겠습니까? 현재 이 메뉴를 참조 중인 작품 ${refCount}건은 데이터가 삭제되지 않고 직접 입력 텍스트("${item.name}")로 안전하게 보존됩니다.`
          : `"${item.name}" 메뉴를 삭제하시겠습니까?`,
      confirmLabel: '메뉴 삭제',
      danger: true,
      onConfirm: async () => {
        setBusy(true);
        try {
          const nextList = sortedCatalog
            .filter((m) => m.id !== item.id)
            .map((m, idx) => ({...m, sortOrder: idx + 1}));
          await firestoreService.savePairingMenuState({
            pairingMenuCatalog: nextList,
            auditLabel: `페어링 메뉴 삭제(작품 데이터 보존): ${item.name}`,
          });
          if (editing?.id === item.id) {
            setEditing(null);
            onDirtyChange(false);
          }
          await onReload();
          onToast(
            'success',
            refCount > 0
              ? `"${item.name}" 메뉴를 삭제하고 참조 작품 ${refCount}건의 페어링 문구를 안전하게 보존했습니다.`
              : `"${item.name}" 메뉴를 삭제했습니다.`
          );
        } catch (err) {
          onToast('error', `삭제 실패: ${formatSafeErrorMessage(err)}`);
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
        <div>
          <p className="flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#AC7D55]">
            <Coffee className="h-4 w-4" />
            <span>공통 페어링 메뉴 데이터베이스 ({sortedCatalog.length}/{PAIRING_MENU_MAX_ITEMS}종)</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
            등록한 커피·차·논커피·디저트는 각 작품 편집 화면에서 바로 선택할 수 있으며, 수정 시 연결된 작품에도 자동 반영됩니다. 비공개 전환 시 연결 링크는 유지되고 방문자 화면에서만 숨겨집니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unregisteredMenuItems.length > 0 && (
            <button
              type="button"
              disabled={busy || syncingVault}
              onClick={() => void handleBulkRegisterToVault()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#EFE0C6] px-3 py-2 text-xs font-semibold text-[#713D16] disabled:opacity-45 dark:border-[#AC7D55] dark:bg-[#332118] dark:text-[#F5DFA4]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {syncingVault
                  ? '보관함 등록 중...'
                  : `미등록 이미지 ${unregisteredMenuItems.length}건 보관함 등록`}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={busy || sortedCatalog.length === 0}
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#F8EEDD] px-3 py-2 text-xs font-semibold text-[#713D16] disabled:opacity-45 dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>JSON 내보내기</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setBulkOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-2 text-xs font-semibold ${
              bulkOpen
                ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'border-[#713D16] bg-[#F8EEDD] text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>{bulkOpen ? '일괄 등록 닫기' : 'JSON·TSV 일괄 등록'}</span>
          </button>
          <button
            type="button"
            onClick={startNewItem}
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>새 페어링 메뉴 등록</span>
          </button>
        </div>
      </div>

      {/* Bulk JSON/TSV Import Panel */}
      {bulkOpen && (
        <section className="space-y-3 rounded-sm border-2 border-[#AC7D55] bg-[#F3E6D0] p-4 text-xs dark:border-[#6A4835] dark:bg-[#1B110C]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 font-bold text-[#713D16] dark:text-[#F5DFA4]">
                <FileSpreadsheet className="h-4 w-4" />
                <span>공통 페어링 메뉴 일괄 등록 (JSON · TSV 지원)</span>
              </p>
              <p className="mt-0.5 text-[11px] opacity-80">
                TSV(엑셀/스프레드시트 복사) 순서: <code>메뉴명[TAB]영문명[TAB]분류[TAB]설명[TAB]이미지URL(선택)[TAB]공개여부(선택)</code> · 분류: 커피/차/논커피/디저트
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.tsv,.txt,application/json,text/tab-separated-values,text/plain"
                onChange={(e) => void handleBulkFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xs border border-[#713D16] bg-[#F8EEDD] px-3 py-1.5 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>파일 업로드 (.json / .tsv)</span>
              </button>
            </div>
          </div>

          <textarea
            rows={5}
            value={bulkRawText}
            onChange={(e) => updateBulkTextAndDefaultSelection(e.target.value, duplicateStrategy)}
            placeholder={`예시 (TSV):\n메뉴명\t영문명\t분류\t설명\t이미지 URL\t공개 여부\n다크 에스프레소\tDark Espresso\t커피\t묵직한 스모키 바디\t\t공개\n레몬 마들렌\tLemon Madeleines\t디저트\t상큼한 레몬 글레이즈\t\t공개`}
            className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 font-mono-tabular text-[11px] leading-relaxed dark:border-[#4A3226] dark:bg-[#241711]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">중복 메뉴(메뉴명+분류) 처리:</span>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="pairing-dup-strategy"
                  checked={duplicateStrategy === 'skip'}
                  onChange={() => handleDuplicateStrategyChange('skip')}
                  className="accent-[#713D16]"
                />
                <span>기존 메뉴 유지 (건너뛰기)</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="pairing-dup-strategy"
                  checked={duplicateStrategy === 'update'}
                  onChange={() => handleDuplicateStrategyChange('update')}
                  className="accent-[#713D16]"
                />
                <span>기존 메뉴 정보 업데이트 (ID·작품 연결 보존)</span>
              </label>
            </div>

            {bulkParseResult.rows.length > 0 && (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    const next = new Set<string>();
                    bulkParseResult.rows.forEach((row) => {
                      if (
                        row.status === 'new' ||
                        (row.status === 'duplicate_existing' && duplicateStrategy === 'update')
                      ) {
                        next.add(row.rowKey);
                      }
                    });
                    setSelectedRowKeys(next);
                  }}
                  className="rounded-xs border border-[#DCC3A3] px-2 py-1 font-semibold dark:border-[#4A3226]"
                >
                  등록 가능 전체 선택
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRowKeys(new Set())}
                  className="rounded-xs border border-[#DCC3A3] px-2 py-1 font-semibold dark:border-[#4A3226]"
                >
                  선택 해제
                </button>
              </div>
            )}
          </div>

          {bulkParseResult.parseError && (
            <div className="flex items-start gap-1.5 rounded-xs border border-[#8C2B22] bg-[#8C2B22]/10 p-2.5 text-[11px] font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{bulkParseResult.parseError}</span>
            </div>
          )}

          {bulkSimulation.error && (
            <div className="flex items-start gap-1.5 rounded-xs border border-[#8C2B22] bg-[#8C2B22]/10 p-2.5 text-[11px] font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{bulkSimulation.error}</span>
            </div>
          )}

          {bulkParseResult.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono-tabular font-semibold">
                  감지 형식: {bulkParseResult.format?.toUpperCase()} · 총 {bulkParseResult.rows.length}건
                </span>
                <span className="font-mono-tabular font-bold text-[#566B50] dark:text-[#96B78B]">
                  예정 반영: 신규 {bulkSimulation.addedCount}건 · 업데이트{' '}
                  {bulkSimulation.updatedCount}건 (적용 후 {bulkSimulation.nextCatalog.length}/
                  {PAIRING_MENU_MAX_ITEMS}종)
                </span>
              </div>

              <div className="max-h-64 overflow-auto rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#241711]">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="sticky top-0 border-b border-[#DCC3A3] bg-[#F3E6D0] dark:border-[#4A3226] dark:bg-[#1B110C]">
                    <tr>
                      <th className="w-8 px-2 py-1.5 text-center">선택</th>
                      <th className="px-2 py-1.5">상태</th>
                      <th className="px-2 py-1.5">분류</th>
                      <th className="px-2 py-1.5">메뉴명 / 영문명</th>
                      <th className="px-2 py-1.5">설명 · 이미지</th>
                      <th className="px-2 py-1.5 text-center">공개</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCC3A3]/60 dark:divide-[#4A3226]">
                    {bulkParseResult.rows.map((row) => {
                      const canSelect =
                        row.status === 'new' ||
                        (row.status === 'duplicate_existing' && duplicateStrategy === 'update');
                      const isChecked = canSelect && selectedRowKeys.has(row.rowKey);
                      return (
                        <tr
                          key={row.rowKey}
                          className={
                            row.status === 'error'
                              ? 'bg-[#8C2B22]/10'
                              : row.status === 'duplicate_batch'
                                ? 'opacity-55'
                                : undefined
                          }
                        >
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              disabled={!canSelect}
                              onClick={() => {
                                setSelectedRowKeys((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(row.rowKey)) next.delete(row.rowKey);
                                  else next.add(row.rowKey);
                                  return next;
                                });
                              }}
                              className="inline-flex items-center justify-center disabled:opacity-35"
                              aria-label={`${row.name || `줄 ${row.rowNumber}`} 선택`}
                            >
                              {isChecked ? (
                                <CheckSquare className="h-3.5 w-3.5 text-[#713D16] dark:text-[#AC7D55]" />
                              ) : (
                                <Square className="h-3.5 w-3.5 opacity-60" />
                              )}
                            </button>
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            {row.status === 'new' && (
                              <span className="rounded-xs bg-[#566B50]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#566B50] dark:text-[#96B78B]">
                                신규
                              </span>
                            )}
                            {row.status === 'duplicate_existing' && (
                              <span className="rounded-xs bg-[#AC7D55]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#713D16] dark:text-[#F5DFA4]">
                                {duplicateStrategy === 'update' ? '기존 업데이트' : '기존 중복'}
                              </span>
                            )}
                            {row.status === 'duplicate_batch' && (
                              <span className="rounded-xs border border-[#DCC3A3] px-1.5 py-0.5 text-[10px] opacity-75 dark:border-[#4A3226]">
                                입력 내 중복
                              </span>
                            )}
                            {row.status === 'error' && (
                              <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD]">
                                오류
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap font-semibold">
                            {row.category ? PAIRING_CATEGORY_LABELS[row.category] : row.rawCategory || '-'}
                          </td>
                          <td className="px-2 py-1.5">
                            <p className="font-bold">{row.name || '(비어 있음)'}</p>
                            {row.englishName && <p className="opacity-75">{row.englishName}</p>}
                            {row.errors.length > 0 && (
                              <p className="mt-0.5 font-semibold text-[#8C2B22] dark:text-[#F4ACA4]">
                                {row.errors.join(' ')}
                              </p>
                            )}
                          </td>
                          <td className="max-w-[220px] px-2 py-1.5">
                            {row.description && <p className="truncate">{row.description}</p>}
                            {row.imageUrl && (
                              <p className="truncate font-mono-tabular text-[10px] opacity-70">
                                IMG: {row.imageUrl}
                              </p>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-center whitespace-nowrap">
                            {row.isPublic ? '공개' : '비공개'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setBulkRawText('');
                    setSelectedRowKeys(new Set());
                    setBulkOpen(false);
                  }}
                  className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 dark:border-[#4A3226]"
                >
                  닫기
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    Boolean(bulkParseResult.parseError) ||
                    Boolean(bulkSimulation.error) ||
                    (bulkSimulation.addedCount === 0 && bulkSimulation.updatedCount === 0)
                  }
                  onClick={() => void handleApplyBulkImport()}
                  className="rounded-sm bg-[#713D16] px-4 py-1.5 font-semibold text-[#F8EEDD] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  {busy
                    ? '저장 중...'
                    : `선택 항목 저장 (신규 ${bulkSimulation.addedCount} · 수정 ${bulkSimulation.updatedCount})`}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
        <button
          type="button"
          onClick={() => setCategoryFilter('ALL')}
          className={`rounded-xs px-3 py-1.5 font-semibold ${
            categoryFilter === 'ALL'
              ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
              : 'text-[#302019]/80 dark:text-[#DCC3A3]'
          }`}
        >
          전체 ({sortedCatalog.length})
        </button>
        {CATEGORY_ORDER.map((cat) => {
          const cnt = sortedCatalog.filter((m) => m.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-xs px-3 py-1.5 font-semibold ${
                categoryFilter === cat
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              {PAIRING_CATEGORY_LABELS[cat]} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Add / Edit Form */}
      {editing && (
        <form
          onSubmit={handleSave}
          className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-5 text-xs dark:border-[#AC7D55] dark:bg-[#1B110C]"
        >
          <p className="font-bold text-[#713D16] dark:text-[#AC7D55]">
            {isNew ? '새 페어링 메뉴 등록' : `페어링 메뉴 수정: ${editing.name}`}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-semibold">메뉴명 *</label>
              <input
                type="text"
                required
                value={editing.name}
                onChange={(e) => {
                  setEditing({...editing, name: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="예: 다크 에스프레소 칸놀리"
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block font-semibold">영문명 (선택)</label>
              <input
                type="text"
                value={editing.englishName ?? ''}
                onChange={(e) => {
                  setEditing({...editing, englishName: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="예: Dark Espresso Cannoli"
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block font-semibold">분류</label>
              <select
                value={editing.category}
                onChange={(e) => {
                  setEditing({...editing, category: e.target.value as PairingMenuCategory});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              >
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {PAIRING_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold">메뉴 설명 (선택)</label>
              <input
                type="text"
                value={editing.description ?? ''}
                onChange={(e) => {
                  setEditing({...editing, description: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="향미, 어우러지는 분위기 등 짧은 소개"
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="block font-semibold">메뉴 이미지 URL (선택)</label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPixelPickerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] bg-[#F8EEDD] px-2 py-1 text-[11px] font-semibold text-[#713D16] hover:bg-[#EFE0C6] dark:border-[#AC7D55] dark:bg-[#241711] dark:text-[#F5DFA4] dark:hover:bg-[#332118]"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>도트 보관함</span>
                  </button>
                  <MediaUrlFieldActions
                    compact
                    category="dots"
                    allowedCategories={['dots', 'images']}
                    hint={editing.name || 'cafe-menu'}
                    onToast={onToast}
                    onSelect={(item) => {
                      setEditing((prev) => (prev ? {...prev, imageUrl: item.url} : prev));
                      onDirtyChange(true);
                    }}
                  />
                </div>
              </div>
              <input
                type="url"
                value={editing.imageUrl ?? ''}
                onChange={(e) => {
                  setEditing({...editing, imageUrl: e.target.value});
                  onDirtyChange(true);
                }}
                placeholder="https://... (비워두면 이미지 없이 표시)"
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 dark:border-[#4A3226] dark:bg-[#241711]"
              />
              {editing.imageUrl?.trim() && (() => {
                const isPixel = pixelUrlSet.has(normalizeUrlForDuplicateCheck(editing.imageUrl));
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-0.5 dark:border-[#4A3226] dark:bg-[#241711]">
                      <SafeImage
                        src={editing.imageUrl}
                        alt={editing.name || '메뉴 이미지 미리보기'}
                        fallbackTitle={editing.name || '메뉴'}
                        className={
                          isPixel
                            ? 'pixel-art h-full w-full object-contain'
                            : 'h-full w-full object-cover'
                        }
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <span className="block text-[11px] opacity-75">
                        {isPixel
                          ? '도트 보관함에 등록된 이미지입니다.'
                          : '아직 도트 보관함(카페 메뉴)에 없는 이미지입니다.'}
                      </span>
                      {!isPixel && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                          <input
                            type="checkbox"
                            checked={saveToPixelVault}
                            onChange={(e) => setSaveToPixelVault(e.target.checked)}
                            className="accent-[#713D16]"
                          />
                          <span>메뉴 저장 시 도트 보관함(카페 메뉴)에도 자동 등록</span>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {!isNew && (linkedWorksByMenuId.get(editing.id)?.length ?? 0) > 0 && (
            <div className="rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 text-[11px] dark:border-[#4A3226] dark:bg-[#241711]">
              <p className="flex items-center gap-1 font-bold text-[#566B50] dark:text-[#96B78B]">
                <Link2 className="h-3 w-3" />
                <span>
                  이 메뉴에 연결된 작품 ({linkedWorksByMenuId.get(editing.id)!.length}편 · 저장 시 자동 반영):
                </span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {linkedWorksByMenuId.get(editing.id)!.map((lw, idx) => (
                  <span
                    key={`${lw.workId}-${lw.role}-${idx}`}
                    className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2 py-0.5 dark:border-[#4A3226] dark:bg-[#1B110C]"
                  >
                    {lw.title} ({lw.role})
                    {!lw.isPublic ? ' · 비공개 작품' : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={editing.isPublic !== false}
                onChange={(e) => {
                  setEditing({...editing, isPublic: e.target.checked});
                  onDirtyChange(true);
                }}
                className="accent-[#713D16]"
              />
              <span>방문자 화면 공개 (비공개 시 연결 링크는 유지되고 방문자 화면에서만 숨김)</span>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  onDirtyChange(false);
                }}
                className="rounded-xs border border-[#DCC3A3] px-3 py-1.5 dark:border-[#4A3226]"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-sm bg-[#713D16] px-4 py-1.5 font-semibold text-[#F8EEDD] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                {busy ? '저장 중...' : '메뉴 저장'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* List */}
      {filteredCatalog.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-8 text-center text-xs text-[#302019]/75 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]/75">
          {sortedCatalog.length === 0
            ? '아직 등록된 공통 페어링 메뉴가 없습니다. 위의 "새 페어링 메뉴 등록" 또는 "JSON·TSV 일괄 등록"으로 커피·차·디저트를 추가해 보세요.'
            : '선택한 분류에 해당하는 메뉴가 없습니다.'}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredCatalog.map((item, idx) => {
            const linkedWorks = linkedWorksByMenuId.get(item.id) ?? [];
            const refCount = linkedWorks.length;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {item.imageUrl ? (
                    (() => {
                      const isPixel = pixelUrlSet.has(normalizeUrlForDuplicateCheck(item.imageUrl));
                      return (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-0.5 dark:border-[#4A3226] dark:bg-[#241711]">
                          <SafeImage
                            src={item.imageUrl}
                            alt={item.name}
                            fallbackTitle={item.name}
                            loading="lazy"
                            className={
                              isPixel
                                ? 'pixel-art h-full w-full object-contain'
                                : 'h-full w-full object-cover'
                            }
                          />
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] text-[#713D16]/70 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#AC7D55]">
                      <Coffee className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-tabular text-[11px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                        {PAIRING_CATEGORY_LABELS[item.category]}
                      </span>
                      <span className="font-bold text-[#302019] dark:text-[#F8EEDD]">
                        {item.name}
                      </span>
                      {item.englishName && (
                        <span className="text-[11px] opacity-75">· {item.englishName}</span>
                      )}
                      {item.isPublic === false && (
                        <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8EEDD]">
                          비공개
                        </span>
                      )}
                      {refCount > 0 && (
                        <span className="font-mono-tabular text-[11px] text-[#566B50] dark:text-[#96B78B]">
                          · 연결 작품 {refCount}편
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="mt-0.5 truncate text-[11px] opacity-75">{item.description}</p>
                    )}
                    {refCount > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-[#566B50] dark:text-[#96B78B]">
                          연결 작품:
                        </span>
                        {linkedWorks.map((lw, lwIdx) => (
                          <span
                            key={`${lw.workId}-${lw.role}-${lwIdx}`}
                            className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-1.5 py-0.5 text-[10px] dark:border-[#4A3226] dark:bg-[#241711]"
                          >
                            {lw.title} ({lw.role})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {categoryFilter === 'ALL' && (
                    <>
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() => void handleMove(idx, -1)}
                        title="위로 이동"
                        className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === filteredCatalog.length - 1}
                        onClick={() => void handleMove(idx, 1)}
                        title="아래로 이동"
                        className="rounded-xs border border-[#DCC3A3] p-1.5 disabled:opacity-35 dark:border-[#4A3226]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTogglePublic(item)}
                    title={item.isPublic === false ? '공개로 전환' : '비공개로 전환'}
                    className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                  >
                    {item.isPublic === false ? (
                      <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                    )}
                  </button>
                  {item.imageUrl &&
                    !pixelUrlSet.has(normalizeUrlForDuplicateCheck(item.imageUrl)) && (
                      <button
                        type="button"
                        disabled={busy || syncingVault}
                        onClick={() => void handleRegisterItemToVault(item)}
                        title="이 이미지를 도트 보관함(카페 메뉴)에 등록"
                        className="inline-flex items-center gap-1 rounded-xs border border-[#713D16]/60 bg-[#EFE0C6] px-2 py-1 text-[11px] font-semibold text-[#713D16] disabled:opacity-45 dark:border-[#AC7D55]/60 dark:bg-[#332118] dark:text-[#F5DFA4]"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>보관함에 등록</span>
                      </button>
                    )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setIsNew(false);
                      setSaveToPixelVault(true);
                      setEditing({...item});
                      onDirtyChange(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>수정</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelete(item)}
                    title="메뉴 삭제"
                    className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22] dark:text-[#F4ACA4]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PixelCollectionPickerModal
        isOpen={pixelPickerOpen}
        items={pixelCollection}
        works={works}
        title="도트 보관함에서 카페 메뉴 이미지 선택"
        initialCategoryFilter="cafe_menu"
        onSelect={(picked) => {
          setEditing((prev) => (prev ? {...prev, imageUrl: picked.imageUrl} : prev));
          onDirtyChange(true);
          setPixelPickerOpen(false);
          onToast('success', `"${picked.name}" 도트 이미지를 메뉴 이미지로 연결했습니다.`);
        }}
        onClose={() => setPixelPickerOpen(false)}
      />
    </div>
  );
};
