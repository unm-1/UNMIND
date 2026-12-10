import React, {useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  Pin,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {firestoreService, makeSafeDocId} from '../../services/firestoreService';
import type {
  AssetSlot,
  BaristaNote,
  NoticeItem,
  ReceiptEntry,
  RoastingProject,
  SiteSettingsConfig,
  WorkItem,
} from '../../types/cafe';
import {SafeImage} from '../common/SafeImage';
import type {ConfirmDialogState, ToastKind} from './AdminHelpers';

interface AdminWorksSectionProps {
  works: WorkItem[];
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

export const AdminWorksSection: React.FC<AdminWorksSectionProps> = ({
  works,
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
  const [collapsedSeries, setCollapsedSeries] = useState<Record<string, boolean>>({});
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

  const seriesGroups = useMemo(() => {
    const map = new Map<string, WorkItem[]>();
    const sorted = [...works].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    sorted.forEach((w) => {
      const key = w.seriesName?.trim() || '단독 · 미분류 작품';
      const arr = map.get(key) || [];
      arr.push(w);
      map.set(key, arr);
    });
    return Array.from(map.entries());
  }, [works]);

  const startNewWork = () => {
    const nextOrder = works.length + 1;
    const blank: WorkItem = {
      id: makeSafeDocId('work'),
      code: `WRK-${String(nextOrder).padStart(2, '0')}`,
      title: '',
      koreanTitle: '',
      subtitle: '',
      seriesName: '',
      category: 'signature',
      genre: '스토리챗 · 로맨스',
      format: '스토리챗',
      roastLevel: 'Medium Roast',
      tastingNotes: ['서사 몰입'],
      tags: ['신규'],
      releasedAt: new Date().toISOString().slice(0, 7).replace('-', '.'),
      isNew: true,
      isFeatured: false,
      isPublic: true,
      sortOrder: nextOrder,
      coverAssetKey: 'coverLaTrinita',
      thumbnailUrl: '',
      summary: '',
      pairingDrink: '하우스 아메리카노',
      platformLabel: 'CRACK에서 플레이',
      externalUrl: 'https://crack.wrtn.ai',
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
    setEditingWork({...w});
    setTagsText((w.tags ?? []).join(', '));
    setTastingText(w.tastingNotes.join(', '));
    setShowPreview(false);
    onDirtyChange(false);
  };

  const handleSaveWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWork || !editingWork.title.trim()) {
      onToast('error', '작품 제목을 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      const normalized: WorkItem = {
        ...editingWork,
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        tastingNotes: tastingText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };
      await firestoreService.saveWork(normalized, isNewWork);
      onDirtyChange(false);
      setEditingWork(null);
      await onReload();
      onToast('success', `"${normalized.title}" 작품이 저장되었습니다.`);
    } catch (err) {
      onToast('error', `작품 저장 실패: ${err instanceof Error ? err.message : '오류'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleMoveWorkOrder = async (index: number, delta: -1 | 1) => {
    const sorted = [...works].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const current = sorted[index];
    const neighbor = sorted[targetIdx];
    const currOrder = current.sortOrder ?? index + 1;
    const neighborOrder = neighbor.sortOrder ?? targetIdx + 1;
    try {
      await firestoreService.saveWork({...current, sortOrder: neighborOrder}, false);
      await firestoreService.saveWork({...neighbor, sortOrder: currOrder}, false);
      await onReload();
      onToast('info', '작품 표시 순서를 변경했습니다.');
    } catch (err) {
      onToast('error', `순서 변경 실패: ${err instanceof Error ? err.message : '오류'}`);
    }
  };

  const handleToggleWorkFlag = async (
    work: WorkItem,
    field: 'isPublic' | 'isFeatured' | 'isNew'
  ) => {
    try {
      const next = {...work, [field]: !work[field]};
      await firestoreService.saveWork(next, false);
      await onReload();
      onToast('success', `"${work.title}" 상태가 업데이트되었습니다.`);
    } catch (err) {
      onToast('error', `변경 실패: ${err instanceof Error ? err.message : '오류'}`);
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
          onToast('error', `삭제 실패: ${err instanceof Error ? err.message : '오류'}`);
        }
      },
    });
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
            {id: 'works' as const, label: `작품 (${works.length})`},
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

      {/* WORKS TAB */}
      {subTab === 'works' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
              시리즈별 접기·펼치기, 공개/비공개, 추천/신작 배지, 표시 순서 변경, 변경 전 미리보기를 지원합니다.
            </p>
            <button
              type="button"
              onClick={startNewWork}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 작품 등록</span>
            </button>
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
                <div className={`space-y-3 ${showPreview ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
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

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold">시리즈 분류명</label>
                      <input
                        type="text"
                        value={editingWork.seriesName ?? ''}
                        onChange={(e) => {
                          setEditingWork({...editingWork, seriesName: e.target.value});
                          onDirtyChange(true);
                        }}
                        placeholder="예: LA TRINITÀ SERIES"
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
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
                      <label className="block text-xs font-semibold">썸네일 URL (직접 입력 시 우선 적용)</label>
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
                      <label className="block text-xs font-semibold">CRACK / 외부 링크 URL</label>
                      <input
                        type="url"
                        value={editingWork.externalUrl}
                        onChange={(e) => {
                          setEditingWork({...editingWork, externalUrl: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                    <div>
                      <label className="block text-xs font-semibold">출시일 표기</label>
                      <input
                        type="text"
                        value={editingWork.releasedAt}
                        onChange={(e) => {
                          setEditingWork({...editingWork, releasedAt: e.target.value});
                          onDirtyChange(true);
                        }}
                        className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold">작품 소개</label>
                    <textarea
                      rows={3}
                      value={editingWork.summary}
                      onChange={(e) => {
                        setEditingWork({...editingWork, summary: e.target.value});
                        onDirtyChange(true);
                      }}
                      className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                    />
                  </div>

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
                        checked={Boolean(editingWork.isFeatured)}
                        onChange={(e) => {
                          setEditingWork({...editingWork, isFeatured: e.target.checked});
                          onDirtyChange(true);
                        }}
                        className="accent-[#713D16]"
                      />
                      <span>추천 작품</span>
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
                      <span>신작(NEW) 배지</span>
                    </label>
                  </div>
                </div>

                {/* Live Preview Column */}
                {showPreview && (
                  <div className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-4 lg:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
                    <p className="font-pixel text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                      MENU CARD LIVE PREVIEW
                    </p>
                    <div className="mt-3 flex items-start gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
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
                        <div className="flex items-center gap-1.5 text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                          <span className="font-mono-tabular font-semibold">{editingWork.code}</span>
                          {editingWork.isFeatured && <span className="font-bold">[추천]</span>}
                          {editingWork.isNew && <span className="font-bold text-[#566B50]">NEW</span>}
                        </div>
                        <p className="mt-0.5 truncate font-pixel text-base font-bold">
                          {editingWork.title || '작품 제목'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#713D16] dark:text-[#DCC3A3]">
                          {editingWork.koreanTitle} · {editingWork.subtitle}
                        </p>
                        <p className="mt-2 line-clamp-3 text-xs opacity-85">
                          {editingWork.summary || '작품 소개 미리보기가 여기에 표시됩니다.'}
                        </p>
                      </div>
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

          {/* Collapsible Series List */}
          <div className="space-y-4">
            {seriesGroups.map(([seriesTitle, list]) => {
              const isCollapsed = Boolean(collapsedSeries[seriesTitle]);
              return (
                <div
                  key={seriesTitle}
                  className="rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1B110C]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSeries((prev) => ({...prev, [seriesTitle]: !isCollapsed}))
                    }
                    className="flex w-full items-center justify-between px-4 py-3 text-left"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-[#713D16]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#713D16]" />
                      )}
                      <span className="font-pixel text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                        {seriesTitle}
                      </span>
                      <span className="font-mono-tabular text-xs text-[#713D16] dark:text-[#AC7D55]">
                        ({list.length}편)
                      </span>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-[#DCC3A3]/70 border-t border-[#DCC3A3] dark:divide-[#4A3226] dark:border-[#4A3226]">
                      {list.map((w) => {
                        const globalIdx = works
                          .slice()
                          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                          .findIndex((item) => item.id === w.id);
                        return (
                          <div
                            key={w.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="h-12 w-10 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
                                <SafeImage
                                  src={w.thumbnailUrl || assets[w.coverAssetKey]?.src}
                                  alt={w.title}
                                  fallbackTitle={w.code}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                                    #{w.sortOrder ?? globalIdx + 1} {w.code}
                                  </span>
                                  <span className="font-bold text-[#302019] dark:text-[#F8EEDD]">
                                    {w.title}
                                  </span>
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
                                </div>
                                <p className="mt-0.5 truncate text-[#302019]/75 dark:text-[#DCC3A3]/75">
                                  {w.genre} · {w.releasedAt}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveWorkOrder(globalIdx, -1)}
                                title="위로"
                                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveWorkOrder(globalIdx, 1)}
                                title="아래로"
                                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleWorkFlag(w, 'isPublic')}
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
                                onClick={() => handleToggleWorkFlag(w, 'isFeatured')}
                                title="추천 작품 토글"
                                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                              >
                                <Star
                                  className={`h-3.5 w-3.5 ${
                                    w.isFeatured ? 'text-[#AC7D55]' : 'opacity-40'
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleWorkFlag(w, 'isNew')}
                                title="신작(NEW) 토글"
                                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                              >
                                <Sparkles
                                  className={`h-3.5 w-3.5 ${
                                    w.isNew ? 'text-[#566B50]' : 'opacity-40'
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
                </div>
              );
            })}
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
                  onToast('error', `저장 실패: ${err instanceof Error ? err.message : ''}`);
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
                        onToast('error', `변경 실패: ${err instanceof Error ? err.message : ''}`);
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
                  publishedAt: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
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
                  onToast('error', `저장 실패: ${err instanceof Error ? err.message : ''}`);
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
                        onToast('error', `변경 실패: ${err instanceof Error ? err.message : ''}`);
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
                  updatedAt: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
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
                  onToast('error', `저장 실패: ${err instanceof Error ? err.message : ''}`);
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
                        onToast('error', `변경 실패: ${err instanceof Error ? err.message : ''}`);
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

interface AdminNoticesSectionProps {
  notices: NoticeItem[];
  siteSettings: SiteSettingsConfig;
  onSaveSiteSettings: (next: SiteSettingsConfig) => Promise<void>;
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const AdminNoticesSection: React.FC<AdminNoticesSectionProps> = ({
  notices,
  siteSettings,
  onSaveSiteSettings,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [editing, setEditing] = useState<NoticeItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const sortedNotices = useMemo(() => {
    return [...notices].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    });
  }, [notices]);

  const startNewNotice = () => {
    setIsNew(true);
    setEditing({
      id: makeSafeDocId('notice'),
      pinCode: `PIN-${String(notices.length + 1).padStart(2, '0')}`,
      category: '운영 안내',
      title: '',
      publishedAt: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      isPinned: false,
      isPublic: true,
      sortOrder: notices.length + 1,
      content: '',
      authorName: 'UNMIND BARISTA',
      isVisitorPost: false,
    });
    onDirtyChange(true);
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim()) {
      onToast('error', '게시글 제목을 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      await firestoreService.saveNotice(editing, isNew);
      onDirtyChange(false);
      setEditing(null);
      await onReload();
      onToast('success', '공지/게시글이 저장되었습니다.');
    } catch (err) {
      onToast('error', `저장 실패: ${err instanceof Error ? err.message : ''}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBoardSwitch = async (field: 'boardEnabled' | 'visitorPostingEnabled') => {
    try {
      const next = {...siteSettings, [field]: !siteSettings[field]};
      await onSaveSiteSettings(next);
      onToast('success', '게시판 운영 설정이 변경되었습니다.');
    } catch (err) {
      onToast('error', `변경 실패: ${err instanceof Error ? err.message : ''}`);
    }
  };

  const handleMoveOrder = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sortedNotices.length) return;
    const curr = sortedNotices[index];
    const other = sortedNotices[targetIdx];
    const aOrder = curr.sortOrder ?? index + 1;
    const bOrder = other.sortOrder ?? targetIdx + 1;
    try {
      await firestoreService.saveNotice({...curr, sortOrder: bOrder}, false);
      await firestoreService.saveNotice({...other, sortOrder: aOrder}, false);
      await onReload();
      onToast('info', '게시글 정렬 순서를 변경했습니다.');
    } catch (err) {
      onToast('error', `순서 변경 실패: ${err instanceof Error ? err.message : ''}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            NOTICE &amp; BOARD MANAGER
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#302019] dark:text-[#F8EEDD]">
            공지사항 및 게시판 관리
          </h2>
        </div>

        <button
          type="button"
          onClick={startNewNotice}
          className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-2 text-xs font-semibold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>새 공지·게시글 작성</span>
        </button>
      </div>

      {/* Board Feature Toggles */}
      <div className="flex flex-wrap items-center gap-4 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={siteSettings.boardEnabled}
            onChange={() => handleToggleBoardSwitch('boardEnabled')}
            className="accent-[#713D16]"
          />
          <span>공지사항 게시판 공개 (ON/OFF)</span>
        </label>
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={siteSettings.visitorPostingEnabled}
            onChange={() => handleToggleBoardSwitch('visitorPostingEnabled')}
            className="accent-[#713D16]"
          />
          <span>방문자 방명록 안내 표시 (Turnstile 승인 연동)</span>
        </label>
      </div>

      {editing && (
        <form
          onSubmit={handleSaveNotice}
          className="space-y-3 rounded-sm border-2 border-[#713D16] bg-[#F3E6D0] p-5 dark:border-[#AC7D55] dark:bg-[#1B110C]"
        >
          <h3 className="text-sm font-bold">
            {isNew ? '새 공지사항 작성' : `공지 수정: ${editing.title}`}
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">제목 *</label>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => {
                  setEditing({...editing, title: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">카테고리</label>
              <select
                value={editing.category}
                onChange={(e) => {
                  setEditing({
                    ...editing,
                    category: e.target.value as NoticeItem['category'],
                  });
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="운영 안내">운영 안내</option>
                <option value="출시 공지">출시 공지</option>
                <option value="이벤트">이벤트</option>
                <option value="방문자 방명록">방문자 방명록</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">핀 코드 / 날짜</label>
              <input
                type="text"
                value={editing.publishedAt}
                onChange={(e) => {
                  setEditing({...editing, publishedAt: e.target.value});
                  onDirtyChange(true);
                }}
                className="mt-1 w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 font-mono-tabular text-xs dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
          </div>

          <textarea
            rows={4}
            required
            placeholder="공지사항 내용을 입력하세요"
            value={editing.content}
            onChange={(e) => {
              setEditing({...editing, content: e.target.value});
              onDirtyChange(true);
            }}
            className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(editing.isPinned)}
                  onChange={(e) => {
                    setEditing({...editing, isPinned: e.target.checked});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>상단 고정</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editing.isPublic !== false}
                  onChange={(e) => {
                    setEditing({...editing, isPublic: e.target.checked});
                    onDirtyChange(true);
                  }}
                  className="accent-[#713D16]"
                />
                <span>공개</span>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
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
                {saving ? '저장 중...' : '저장하기'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="space-y-2.5">
        {sortedNotices.map((not, idx) => (
          <div
            key={not.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {not.isPinned && (
                  <span className="rounded-xs bg-[#713D16] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]">
                    고정
                  </span>
                )}
                {not.isPublic === false && (
                  <span className="rounded-xs bg-[#8C2B22] px-1.5 py-0.5 text-[10px] font-bold text-[#F8EEDD]">
                    비공개
                  </span>
                )}
                <span className="text-[#713D16] dark:text-[#AC7D55]">
                  {not.category} · {not.publishedAt}
                </span>
              </div>
              <p className="mt-1 truncate text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                {not.title}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleMoveOrder(idx, -1)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="위로"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMoveOrder(idx, 1)}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="아래로"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await firestoreService.saveNotice({...not, isPinned: !not.isPinned}, false);
                  await onReload();
                  onToast('success', '고정 상태를 변경했습니다.');
                }}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="상단 고정 전환"
              >
                <Pin className={`h-3.5 w-3.5 ${not.isPinned ? 'text-[#713D16] dark:text-[#AC7D55]' : 'opacity-40'}`} />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await firestoreService.saveNotice({...not, isPublic: not.isPublic === false}, false);
                  await onReload();
                  onToast('success', '공개 여부를 변경했습니다.');
                }}
                className="rounded-xs border border-[#DCC3A3] p-1.5 dark:border-[#4A3226]"
                title="공개/비공개 전환"
              >
                {not.isPublic === false ? (
                  <EyeOff className="h-3.5 w-3.5 text-[#8C2B22]" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-[#566B50]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsNew(false);
                  setEditing({...not});
                }}
                className="rounded-xs border border-[#713D16] px-2.5 py-1 font-semibold text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]"
              >
                수정
              </button>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: '공지사항 삭제',
                    description: `"${not.title}" 게시글을 영구 삭제하시겠습니까?`,
                    confirmLabel: '삭제',
                    danger: true,
                    onConfirm: async () => {
                      await firestoreService.deleteNotice(not.id, not.title);
                      await onReload();
                      onToast('success', '공지사항이 삭제되었습니다.');
                    },
                  })
                }
                className="rounded-xs border border-[#8C2B22]/50 p-1.5 text-[#8C2B22]"
                title="삭제"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
