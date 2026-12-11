import React, {useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Coffee,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Trash2,
} from 'lucide-react';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import type {
  PairingMenuCategory,
  PairingMenuItem,
  WorkItem,
} from '../../types/cafe';
import {
  PAIRING_CATEGORY_LABELS,
  sanitizePairingMenuCatalog,
} from '../../utils/roastingPairing';
import {sanitizeCatalogUrl} from '../../utils/workCatalog';
import {SafeImage} from '../common/SafeImage';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';

interface AdminPairingMenuTabProps {
  menuCatalog: PairingMenuItem[];
  works: WorkItem[];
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
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | PairingMenuCategory>('ALL');
  const [editing, setEditing] = useState<PairingMenuItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);

  const sortedCatalog = useMemo(
    () => sanitizePairingMenuCatalog(menuCatalog),
    [menuCatalog]
  );

  const filteredCatalog = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? sortedCatalog
        : sortedCatalog.filter((item) => item.category === categoryFilter),
    [sortedCatalog, categoryFilter]
  );

  const referenceCountByMenuId = useMemo(() => {
    const counts = new Map<string, number>();
    works.forEach((w) => {
      if (w.pairingDrinkMode === 'catalog' && w.pairingDrinkId) {
        counts.set(w.pairingDrinkId, (counts.get(w.pairingDrinkId) ?? 0) + 1);
      }
      if (w.pairingDessertMode === 'catalog' && w.pairingDessertId) {
        counts.set(w.pairingDessertId, (counts.get(w.pairingDessertId) ?? 0) + 1);
      }
    });
    return counts;
  }, [works]);

  const startNewItem = () => {
    setIsNew(true);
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

      onDirtyChange(false);
      setEditing(null);
      await onReload();
      onToast('success', `"${cleanName}" 메뉴가 저장되었습니다.`);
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
    const refCount = referenceCountByMenuId.get(item.id) ?? 0;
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
            <span>공통 페어링 메뉴 데이터베이스 ({sortedCatalog.length}종)</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#302019]/75 dark:text-[#DCC3A3]/75">
            등록한 커피·차·논커피·디저트는 각 작품 편집 화면에서 바로 선택할 수 있으며, 수정 시 연결된 작품에도 자동 반영됩니다.
          </p>
        </div>

        <button
          type="button"
          onClick={startNewItem}
          className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>새 페어링 메뉴 등록</span>
        </button>
      </div>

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
              <label className="block font-semibold">메뉴 이미지 URL (선택)</label>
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
            </div>
          </div>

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
              <span>방문자 화면 공개 (비공개 시 공통 메뉴판 및 연결 작품에서 숨김)</span>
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
            ? '아직 등록된 공통 페어링 메뉴가 없습니다. 위의 "새 페어링 메뉴 등록"으로 커피·차·디저트를 추가해 보세요.'
            : '선택한 분류에 해당하는 메뉴가 없습니다.'}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredCatalog.map((item, idx) => {
            const refCount = referenceCountByMenuId.get(item.id) ?? 0;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {item.imageUrl ? (
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.name}
                        fallbackTitle={item.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] text-[#713D16]/70 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#AC7D55]">
                      <Coffee className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0">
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
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setIsNew(false);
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
    </div>
  );
};
