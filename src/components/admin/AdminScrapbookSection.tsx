import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Eye,
  EyeOff,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_SCRAPBOOK_CATEGORIES,
  firestoreService,
  sortScrapbookPosts,
} from '../../services/firestoreService';
import {uploadImageToR2} from '../../services/imageUploadService';
import {getViewCount} from '../../services/viewCountService';
import type {
  ScrapbookCategoryItem,
  ScrapbookImportDraft,
  ScrapbookPost,
  ScrapbookStatus,
} from '../../types/cafe';
import {SafeImage} from '../common/SafeImage';
import {
  formatSafeErrorMessage,
  type ConfirmDialogState,
  type ToastKind,
} from './AdminHelpers';
import {MarkdownEditorField} from './MarkdownEditorField';
import {R2MediaPickerModal} from './R2MediaPickerModal';

interface AdminScrapbookSectionProps {
  posts: ScrapbookPost[];
  categories: ScrapbookCategoryItem[];
  scrapbookEnabled: boolean;
  rulesReady: boolean;
  postViews?: Record<string, number>;
  pendingImport?: ScrapbookImportDraft | null;
  onConsumePendingImport?: () => void;
  onToggleScrapbookEnabled: (enabled: boolean) => Promise<void>;
  onReload: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onDirtyChange: (dirty: boolean) => void;
}

type AdminSubTab = 'posts' | 'categories';

const STATUS_LABELS: Record<ScrapbookStatus, string> = {
  draft: '임시저장',
  published: '공개',
  private: '비공개',
};

function makeId(prefix: string): string {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${stamp}_${rand}`;
}

function makeSlugCategoryId(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (slug.length >= 2) return slug;
  return `cat_${Date.now().toString(36)}`;
}

function buildEmptyPost(defaultCatId: string): ScrapbookPost {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: makeId('scrap'),
    title: '',
    categoryId: defaultCatId,
    content: '',
    thumbnailUrl: '',
    credit: '',
    status: 'draft',
    isPinned: false,
    sortOrder: 0,
    consentConfirmed: false,
    sourceKind: 'original',
    publishedAt: today,
    editedAt: '',
  };
}

export const AdminScrapbookSection: React.FC<AdminScrapbookSectionProps> = ({
  posts,
  categories,
  scrapbookEnabled,
  rulesReady,
  postViews,
  pendingImport,
  onConsumePendingImport,
  onToggleScrapbookEnabled,
  onReload,
  onToast,
  onRequestConfirm,
  onDirtyChange,
}) => {
  const [subTab, setSubTab] = useState<AdminSubTab>('posts');
  const [statusFilter, setStatusFilter] = useState<'all' | ScrapbookStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'latest' | 'oldest'>('latest');
  const [searchQuery, setSearchQuery] = useState('');

  const [togglingEnabled, setTogglingEnabled] = useState(false);

  // Post editor state
  const [editingPost, setEditingPost] = useState<ScrapbookPost | null>(null);
  const [isNewPost, setIsNewPost] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [thumbPickerOpen, setThumbPickerOpen] = useState(false);
  const thumbFileRef = useRef<HTMLInputElement | null>(null);

  // Category manager state
  const [catDrafts, setCatDrafts] = useState<ScrapbookCategoryItem[]>(() =>
    categories.length > 0 ? categories : DEFAULT_SCRAPBOOK_CATEGORIES
  );
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [savingCats, setSavingCats] = useState(false);
  const [catsDirty, setCatsDirty] = useState(false);

  useEffect(() => {
    if (!catsDirty) {
      setCatDrafts(categories.length > 0 ? categories : DEFAULT_SCRAPBOOK_CATEGORIES);
    }
  }, [categories, catsDirty]);

  // Handle fanart import from AdminInboxSection
  const lastImportTokenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingImport || pendingImport.token === lastImportTokenRef.current) return;
    lastImportTokenRef.current = pendingImport.token;

    const baseCats = categories.length > 0 ? categories : DEFAULT_SCRAPBOOK_CATEGORIES;
    const fanartCat =
      baseCats.find((c) => c.id === 'fan_art' || c.label.toUpperCase().includes('FAN')) ??
      baseCats[0];
    const safeAlt =
      pendingImport.imageAlt
        .replace(/\.[^.]+$/, '')
        .replace(/[[\]()]/g, '')
        .trim()
        .slice(0, 40) || '팬아트';
    const draft = buildEmptyPost(fanartCat?.id ?? 'fan_art');
    draft.thumbnailUrl = pendingImport.setAsThumbnail ? pendingImport.imageUrl : '';
    draft.content = `![${safeAlt}](${pendingImport.imageUrl})\n\n`;
    draft.sourceKind = 'fanart-import';
    draft.consentConfirmed = true;
    draft.status = 'draft';

    setSubTab('posts');
    setEditingPost(draft);
    setIsNewPost(true);
    onDirtyChange(true);
    onConsumePendingImport?.();
  }, [pendingImport, categories, onDirtyChange, onConsumePendingImport]);

  const effectiveCategories = useMemo(
    () =>
      (categories.length > 0 ? categories : DEFAULT_SCRAPBOOK_CATEGORIES)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    DEFAULT_SCRAPBOOK_CATEGORIES.forEach((c) => map.set(c.id, c.label));
    effectiveCategories.forEach((c) => map.set(c.id, c.label));
    return map;
  }, [effectiveCategories]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = posts.filter((post) => {
      if (statusFilter !== 'all' && post.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && post.categoryId !== categoryFilter) return false;
      if (q) {
        const hay = `${post.title} ${post.credit ?? ''} ${post.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortScrapbookPosts(list, sortOrder);
  }, [posts, statusFilter, categoryFilter, searchQuery, sortOrder]);

  const counts = useMemo(() => {
    const published = posts.filter((p) => p.status === 'published').length;
    const draft = posts.filter((p) => p.status === 'draft').length;
    const priv = posts.filter((p) => p.status === 'private').length;
    return {all: posts.length, published, draft, private: priv};
  }, [posts]);

  const handleToggleEnabled = async () => {
    if (togglingEnabled) return;
    setTogglingEnabled(true);
    try {
      await onToggleScrapbookEnabled(!scrapbookEnabled);
      onToast(
        'success',
        !scrapbookEnabled
          ? 'SCRAPBOOK 메뉴를 공개(ON)했습니다.'
          : 'SCRAPBOOK 메뉴를 비공개(OFF)로 숨겼습니다.'
      );
    } catch (err) {
      onToast('error', `메뉴 ON/OFF 변경 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setTogglingEnabled(false);
    }
  };

  const handleOpenNew = () => {
    const defaultCat = effectiveCategories[0]?.id ?? 'fan_art';
    setEditingPost(buildEmptyPost(defaultCat));
    setIsNewPost(true);
    onDirtyChange(true);
  };

  const handleOpenEdit = (post: ScrapbookPost) => {
    setEditingPost({...post});
    setIsNewPost(false);
    onDirtyChange(true);
  };

  const handleCancelEdit = () => {
    setEditingPost(null);
    setIsNewPost(false);
    onDirtyChange(catsDirty);
  };

  const handleUploadThumb = async (file: File) => {
    if (!editingPost || uploadingThumb) return;
    setUploadingThumb(true);
    try {
      const res = await uploadImageToR2(file, {hint: file.name, category: 'images'});
      setEditingPost((prev) => (prev ? {...prev, thumbnailUrl: res.url} : prev));
      onDirtyChange(true);
      onToast('success', '대표 썸네일 이미지가 업로드되었습니다.');
    } catch (err) {
      onToast('error', formatSafeErrorMessage(err, '썸네일 업로드에 실패했습니다.'));
    } finally {
      setUploadingThumb(false);
      if (thumbFileRef.current) thumbFileRef.current.value = '';
    }
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || savingPost) return;
    const trimmedTitle = editingPost.title.trim();
    if (!trimmedTitle) {
      onToast('error', '게시글 제목을 입력해 주세요.');
      return;
    }
    if (editingPost.sourceKind === 'fanart-import' && !editingPost.consentConfirmed) {
      onToast('error', '공개 게시 동의를 받은 팬아트임을 확인 체크해 주세요.');
      return;
    }
    setSavingPost(true);
    try {
      await firestoreService.saveScrapbookPost(
        {
          ...editingPost,
          title: trimmedTitle,
        },
        isNewPost
      );
      onToast(
        'success',
        `SCRAPBOOK 게시글이 ${STATUS_LABELS[editingPost.status]} 상태로 저장되었습니다.`
      );
      setEditingPost(null);
      setIsNewPost(false);
      onDirtyChange(catsDirty);
      await onReload();
    } catch (err) {
      onToast('error', `게시글 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSavingPost(false);
    }
  };

  const handleQuickTogglePin = async (post: ScrapbookPost) => {
    try {
      await firestoreService.saveScrapbookPost({...post, isPinned: !post.isPinned}, false);
      onToast('success', !post.isPinned ? '상단 고정되었습니다.' : '상단 고정이 해제되었습니다.');
      await onReload();
    } catch (err) {
      onToast('error', `고정 상태 변경 실패: ${formatSafeErrorMessage(err)}`);
    }
  };

  const handleDeletePost = (post: ScrapbookPost) => {
    onRequestConfirm({
      title: 'SCRAPBOOK 게시글 삭제',
      description: `"${post.title}" 게시글을 삭제하시겠습니까? (업로드된 이미지는 미디어 보관함에서 유지되므로 다른 곳에 사용 중인 이미지는 안전합니다.)`,
      confirmLabel: '삭제하기',
      danger: true,
      onConfirm: async () => {
        try {
          await firestoreService.deleteScrapbookPost(post.id, post.title);
          onToast('success', 'SCRAPBOOK 게시글을 삭제했습니다.');
          if (editingPost?.id === post.id) {
            setEditingPost(null);
            setIsNewPost(false);
            onDirtyChange(catsDirty);
          }
          await onReload();
        } catch (err) {
          onToast('error', `게시글 삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  // Category actions
  const handleAddCategory = () => {
    const label = newCatLabel.trim();
    if (!label) {
      onToast('error', '카테고리 이름을 입력해 주세요.');
      return;
    }
    let id = makeSlugCategoryId(label);
    const existingIds = new Set(catDrafts.map((c) => c.id));
    if (existingIds.has(id)) {
      id = `${id}_${Date.now().toString(36).slice(-4)}`;
    }
    setCatDrafts((prev) => [
      ...prev,
      {
        id,
        label: label.slice(0, 48),
        description: newCatDesc.trim().slice(0, 160),
        sortOrder: prev.length + 1,
        isVisible: true,
      },
    ]);
    setNewCatLabel('');
    setNewCatDesc('');
    setCatsDirty(true);
    onDirtyChange(true);
  };

  const handleMoveCategory = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= catDrafts.length) return;
    setCatDrafts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((c, i) => ({...c, sortOrder: i + 1}));
    });
    setCatsDirty(true);
    onDirtyChange(true);
  };

  const handleDeleteCategory = (cat: ScrapbookCategoryItem) => {
    if (catDrafts.length <= 1) {
      onToast('error', '최소 1개 이상의 카테고리가 필요합니다.');
      return;
    }
    const usedCount = posts.filter((p) => p.categoryId === cat.id).length;
    onRequestConfirm({
      title: '카테고리 삭제',
      description:
        usedCount > 0
          ? `"${cat.label}" 카테고리를 삭제하면 연결된 게시글 ${usedCount}건이 ETC로 표시됩니다. 계속하시겠습니까?`
          : `"${cat.label}" 카테고리를 삭제하시겠습니까?`,
      confirmLabel: '삭제하기',
      danger: true,
      onConfirm: async () => {
        try {
          if (categories.some((c) => c.id === cat.id)) {
            await firestoreService.deleteScrapbookCategory(cat.id, cat.label);
          }
          setCatDrafts((prev) =>
            prev.filter((c) => c.id !== cat.id).map((c, i) => ({...c, sortOrder: i + 1}))
          );
          setCatsDirty(false);
          onDirtyChange(Boolean(editingPost));
          onToast('success', '카테고리를 삭제했습니다.');
          await onReload();
        } catch (err) {
          onToast('error', `카테고리 삭제 실패: ${formatSafeErrorMessage(err)}`);
        }
      },
    });
  };

  const handleSaveCategories = async () => {
    if (savingCats || catDrafts.length === 0) return;
    setSavingCats(true);
    try {
      await firestoreService.saveScrapbookCategoriesBatch(catDrafts);
      setCatsDirty(false);
      onDirtyChange(Boolean(editingPost));
      onToast('success', 'SCRAPBOOK 카테고리 설정이 저장되었습니다.');
      await onReload();
    } catch (err) {
      onToast('error', `카테고리 저장 실패: ${formatSafeErrorMessage(err)}`);
    } finally {
      setSavingCats(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Menu ON/OFF Switch */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div>
          <p className="font-pixel text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
            CREATOR ARCHIVE
          </p>
          <h2 className="mt-1 text-xl font-bold">SCRAPBOOK 관리</h2>
          <p className="mt-1 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/80">
            팬아트 소개·작업 비하인드·일상 기록을 작성하고 카테고리·공개 상태를 관리합니다. (익명 쪽지함 1,000자 제한과 별도 운영)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={togglingEnabled}
            onClick={handleToggleEnabled}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-2 text-xs font-bold transition-colors ${
              scrapbookEnabled
                ? 'border-[#566B50] bg-[#566B50]/15 text-[#2F3F2B] hover:bg-[#566B50]/25 dark:text-[#DCEBD7]'
                : 'border-[#B4463C] bg-[#B4463C]/12 text-[#8C2B22] hover:bg-[#B4463C]/20 dark:text-[#F4ACA4]'
            }`}
          >
            {scrapbookEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>메뉴 {scrapbookEnabled ? 'ON (노출 중)' : 'OFF (숨김)'}</span>
          </button>

          {!editingPost && subTab === 'posts' && (
            <button
              type="button"
              onClick={handleOpenNew}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-3.5 py-2 text-xs font-bold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 게시글 작성</span>
            </button>
          )}
        </div>
      </div>

      {!rulesReady && (
        <div className="rounded-sm border border-[#B4463C] bg-[#B4463C]/10 p-3 text-xs text-[#7A1F18] dark:text-[#F4ACA4]">
          Firestore에 <code>scrapbook_posts</code> / <code>scrapbook_categories</code> 보안 규칙이 아직 반영되지 않았습니다. 규칙 배포 후 새로고침해 주세요.
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
          <button
            type="button"
            onClick={() => setSubTab('posts')}
            className={`inline-flex items-center gap-1.5 rounded-xs px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'posts'
                ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'text-[#302019] hover:bg-[#FBF5EA] dark:text-[#DCC3A3]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>게시글 관리 ({counts.all})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`rounded-xs px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'categories'
                ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'text-[#302019] hover:bg-[#FBF5EA] dark:text-[#DCC3A3]'
            }`}
          >
            카테고리 관리 ({catDrafts.length})
          </button>
        </div>

        <p className="text-[11px] text-[#713D16]/80 dark:text-[#DCC3A3]/75">
          공개 {counts.published} · 임시저장 {counts.draft} · 비공개 {counts.private}
        </p>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* SUB-TAB 1: POSTS                                                   */}
      {/* ------------------------------------------------------------------ */}
      {subTab === 'posts' && (
        editingPost ? (
          <form
            onSubmit={handleSavePost}
            className="space-y-4 rounded-sm border-2 border-[#713D16]/70 bg-[#F8EEDD] p-4 sm:p-5 dark:border-[#AC7D55]/70 dark:bg-[#1B110C]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-3 dark:border-[#4A3226]">
              <h3 className="text-sm font-bold text-[#713D16] dark:text-[#F5DFA4]">
                {isNewPost ? '새 SCRAPBOOK 게시글 작성' : 'SCRAPBOOK 게시글 수정'}
              </h3>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] px-2.5 py-1 text-xs font-semibold hover:border-[#713D16] dark:border-[#4A3226]"
              >
                <X className="h-3.5 w-3.5" />
                <span>닫기</span>
              </button>
            </div>

            {editingPost.sourceKind === 'fanart-import' && (
              <div className="rounded-sm border border-[#566B50]/60 bg-[#566B50]/12 p-3 text-xs leading-relaxed text-[#2F3F2B] dark:text-[#DCEBD7]">
                <p className="font-bold">익명 쪽지함 팬아트 가져오기 완료</p>
                <p className="mt-0.5">
                  선택한 이미지만 공개 저장소(<code>unmind-uploads</code>)로 별도 복사해 삽입했습니다. 익명 쪽지 원문·닉네임·수신 정보는 포함되지 않으며, 원본 쪽지를 삭제해도 이 게시글 이미지는 유지됩니다.
                </p>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPost.consentConfirmed)}
                    onChange={(e) =>
                      setEditingPost((prev) =>
                        prev ? {...prev, consentConfirmed: e.target.checked} : prev
                      )
                    }
                    className="h-4 w-4 accent-[#566B50]"
                  />
                  <span>제작자로부터 공개 게시 동의를 받았음을 확인했습니다. (필수)</span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold">제목 *</label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={editingPost.title}
                  onChange={(e) => {
                    setEditingPost((prev) => (prev ? {...prev, title: e.target.value} : prev));
                    onDirtyChange(true);
                  }}
                  placeholder="예: 12월 팬아트 감사 기록"
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs text-[#302019] focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">카테고리</label>
                <select
                  value={editingPost.categoryId}
                  onChange={(e) => {
                    setEditingPost((prev) =>
                      prev ? {...prev, categoryId: e.target.value} : prev
                    );
                    onDirtyChange(true);
                  }}
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs text-[#302019] focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
                >
                  {effectiveCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                      {cat.isVisible === false ? ' (숨김)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">작성일</label>
                <input
                  type="date"
                  value={editingPost.publishedAt}
                  onChange={(e) => {
                    setEditingPost((prev) =>
                      prev ? {...prev, publishedAt: e.target.value} : prev
                    );
                    onDirtyChange(true);
                  }}
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs text-[#302019] focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">
                  작성자 / 팬아트 출처 표기 (선택)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={editingPost.credit ?? ''}
                  onChange={(e) => {
                    setEditingPost((prev) => (prev ? {...prev, credit: e.target.value} : prev));
                    onDirtyChange(true);
                  }}
                  placeholder="예: Art by OOO 님"
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-2 text-xs text-[#302019] focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">공개 상태</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['draft', 'published', 'private'] as ScrapbookStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setEditingPost((prev) => (prev ? {...prev, status: st} : prev));
                        onDirtyChange(true);
                      }}
                      className={`rounded-sm border py-2 text-xs font-semibold transition-colors ${
                        editingPost.status === st
                          ? st === 'published'
                            ? 'border-[#566B50] bg-[#566B50] text-[#F8EEDD]'
                            : st === 'private'
                              ? 'border-[#8C2B22] bg-[#8C2B22] text-[#F8EEDD]'
                              : 'border-[#713D16] bg-[#713D16] text-[#F8EEDD]'
                          : 'border-[#DCC3A3] bg-[#FBF5EA] text-[#302019]/80 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]'
                      }`}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Thumbnail URL + Upload / Library Picker */}
            <div className="space-y-2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 dark:border-[#4A3226] dark:bg-[#241711]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold">대표 썸네일 이미지 (선택)</label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={thumbFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadThumb(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingThumb}
                    onClick={() => thumbFileRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#713D16]/60 bg-[#F8EEDD] px-2.5 py-1 text-[11px] font-semibold text-[#713D16] hover:bg-[#713D16] hover:text-[#F8EEDD] disabled:opacity-50 dark:border-[#AC7D55]/60 dark:bg-[#1B110C] dark:text-[#F5DFA4]"
                  >
                    {uploadingThumb ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    <span>{uploadingThumb ? '업로드 중...' : '업로드'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThumbPickerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2.5 py-1 text-[11px] font-semibold text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]"
                  >
                    <FolderOpen className="h-3 w-3" />
                    <span>보관함</span>
                  </button>
                  {editingPost.thumbnailUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPost((prev) => (prev ? {...prev, thumbnailUrl: ''} : prev));
                        onDirtyChange(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-xs border border-[#B4463C]/50 px-2 py-1 text-[11px] font-semibold text-[#8C2B22] dark:text-[#F4ACA4]"
                    >
                      <X className="h-3 w-3" />
                      <span>제거</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {editingPost.thumbnailUrl ? (
                  <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#140C09]">
                    <SafeImage
                      src={editingPost.thumbnailUrl}
                      alt="대표 썸네일 미리보기"
                      fallbackTitle={editingPost.title || 'THUMBNAIL'}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-xs border border-dashed border-[#CBB08D] bg-[#F3E6D0]/60 text-[10px] text-[#713D16]/70 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]/60">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                )}
                <input
                  type="text"
                  value={editingPost.thumbnailUrl ?? ''}
                  onChange={(e) => {
                    setEditingPost((prev) =>
                      prev ? {...prev, thumbnailUrl: e.target.value} : prev
                    );
                    onDirtyChange(true);
                  }}
                  placeholder="https://... 또는 /uploads/images/... (비워두면 텍스트 카드로 표시)"
                  className="w-full rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] px-3 py-2 text-xs text-[#302019] focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
                />
              </div>
            </div>

            {/* Markdown Body (reuses existing MarkdownEditorField with R2 upload + library picker; no 1,000-char cap) */}
            <MarkdownEditorField
              label="본문 (마크다운 · 여러 장 이미지 삽입 가능)"
              value={editingPost.content}
              onChange={(next) => {
                setEditingPost((prev) => (prev ? {...prev, content: next} : prev));
                onDirtyChange(true);
              }}
              rows={12}
              defaultMode="split"
              allowBlockquote
              allowImages
              placeholder="마크다운 문법과 이미지 업로드·보관함·주소 삽입으로 스크랩북 글을 작성하세요..."
              helperText={`현재 ${editingPost.content.length.toLocaleString()}자 (익명 쪽지함 1,000자 제한과 별도로 최대 50,000자까지 작성 가능)`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={editingPost.isPinned}
                  onChange={(e) => {
                    setEditingPost((prev) =>
                      prev ? {...prev, isPinned: e.target.checked} : prev
                    );
                    onDirtyChange(true);
                  }}
                  className="h-4 w-4 accent-[#713D16]"
                />
                <Pin className="h-3.5 w-3.5 text-[#713D16] dark:text-[#F5DFA4]" />
                <span>목록 상단 고정</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="rounded-sm border border-[#DCC3A3] px-4 py-2 text-xs font-semibold hover:border-[#713D16] dark:border-[#4A3226]"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={savingPost}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-5 py-2 text-xs font-bold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-50 dark:bg-[#AC7D55] dark:text-[#1A100C]"
                >
                  {savingPost && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {savingPost
                      ? '저장 중...'
                      : `${STATUS_LABELS[editingPost.status]}으로 저장`}
                  </span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-3 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ScrapbookStatus)}
                className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="all">전체 상태 ({counts.all})</option>
                <option value="published">공개 ({counts.published})</option>
                <option value="draft">임시저장 ({counts.draft})</option>
                <option value="private">비공개 ({counts.private})</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-semibold dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <option value="all">전체 카테고리</option>
                {effectiveCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSortOrder((p) => (p === 'latest' ? 'oldest' : 'latest'))}
                className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 font-semibold hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{sortOrder === 'latest' ? '최신순' : '오래된순'}</span>
              </button>

              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-60" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="제목 · 출처 · 본문 검색"
                  className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] py-1.5 pl-8 pr-2.5 text-xs focus:border-[#713D16] focus:outline-none dark:border-[#4A3226] dark:bg-[#241711]"
                />
              </div>
            </div>

            {/* Post List */}
            {filteredPosts.length === 0 ? (
              <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#F8EEDD] p-10 text-center text-xs text-[#713D16]/80 dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]">
                조건에 맞는 SCRAPBOOK 게시글이 없습니다.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredPosts.map((post) => {
                  const catLabel = categoryLabelMap.get(post.categoryId) || 'ETC';
                  return (
                    <article
                      key={post.id}
                      className="flex flex-wrap items-center gap-3 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3 transition-colors hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#1B110C]"
                    >
                      {post.thumbnailUrl ? (
                        <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#140C09]">
                          <SafeImage
                            src={post.thumbnailUrl}
                            alt={post.title}
                            fallbackTitle={post.title || 'SCRAP'}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xs border border-dashed border-[#CBB08D] bg-[#F3E6D0]/60 text-[10px] text-[#713D16]/65 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]/55">
                          TEXT
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                          <span
                            className={`font-bold ${
                              post.status === 'published'
                                ? 'text-[#3F5739] dark:text-[#96B78B]'
                                : post.status === 'private'
                                  ? 'text-[#8C2B22] dark:text-[#F4ACA4]'
                                  : 'text-[#713D16] dark:text-[#F5DFA4]'
                            }`}
                          >
                            {STATUS_LABELS[post.status]}
                          </span>
                          <span aria-hidden="true" className="opacity-40">·</span>
                          <span className="font-pixel font-semibold text-[#713D16] dark:text-[#AC7D55]">
                            {catLabel}
                          </span>
                          <span aria-hidden="true" className="opacity-40">·</span>
                          <span className="font-mono-tabular opacity-75">
                            {post.publishedAt || '-'}
                          </span>
                          {post.isPinned && (
                            <>
                              <span aria-hidden="true" className="opacity-40">·</span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-[#713D16] dark:text-[#F5DFA4]">
                                <Pin className="h-3 w-3" />
                                고정
                              </span>
                            </>
                          )}
                          {post.sourceKind === 'fanart-import' && (
                            <>
                              <span aria-hidden="true" className="opacity-40">·</span>
                              <span className="opacity-75">팬아트 가져옴</span>
                            </>
                          )}
                          <span aria-hidden="true" className="opacity-40">·</span>
                          <span
                            className="inline-flex items-center gap-0.5 font-mono-tabular font-semibold text-[#713D16] dark:text-[#F5DFA4]"
                            title="관리자 전용 조회수"
                          >
                            <Eye className="h-3 w-3" />
                            {getViewCount(postViews, 'scrapbook', post.id).toLocaleString('ko-KR')}
                          </span>
                        </div>

                        <h3 className="mt-0.5 truncate text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                          {post.title}
                        </h3>
                        {post.credit && (
                          <p className="truncate text-[11px] opacity-70">{post.credit}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleQuickTogglePin(post)}
                          title={post.isPinned ? '고정 해제' : '상단 고정'}
                          className={`rounded-xs border p-1.5 ${
                            post.isPinned
                              ? 'border-[#713D16] bg-[#713D16]/15 text-[#713D16] dark:border-[#AC7D55] dark:text-[#F5DFA4]'
                              : 'border-[#DCC3A3] text-[#302019]/70 hover:border-[#713D16] dark:border-[#4A3226] dark:text-[#DCC3A3]'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(post)}
                          title="수정"
                          className="inline-flex items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711]"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>수정</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post)}
                          title="삭제"
                          className="rounded-xs border border-[#DCC3A3] p-1.5 text-[#8C2B22] hover:border-[#8C2B22] dark:border-[#4A3226] dark:text-[#F4ACA4]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}

      {/* ------------------------------------------------------------------ */}
      {/* SUB-TAB 2: CATEGORIES                                              */}
      {/* ------------------------------------------------------------------ */}
      {subTab === 'categories' && (
        <div className="space-y-4">
          <div className="space-y-2 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-4 dark:border-[#4A3226] dark:bg-[#1B110C]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
              <h3 className="text-sm font-bold">카테고리 목록 및 순서</h3>
              <button
                type="button"
                disabled={savingCats || !catsDirty}
                onClick={() => void handleSaveCategories()}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#713D16] px-4 py-1.5 text-xs font-bold text-[#F8EEDD] hover:bg-[#5B3010] disabled:opacity-45 dark:bg-[#AC7D55] dark:text-[#1A100C]"
              >
                {savingCats && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>변경사항 저장</span>
              </button>
            </div>

            <div className="space-y-2 pt-1">
              {catDrafts.map((cat, idx) => (
                <div
                  key={cat.id}
                  className="flex flex-wrap items-center gap-2 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-2.5 text-xs dark:border-[#4A3226] dark:bg-[#241711]"
                >
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveCategory(idx, -1)}
                      aria-label="위로 이동"
                      className="rounded-xs border border-[#DCC3A3] p-1 disabled:opacity-35 dark:border-[#4A3226]"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === catDrafts.length - 1}
                      onClick={() => handleMoveCategory(idx, 1)}
                      aria-label="아래로 이동"
                      className="rounded-xs border border-[#DCC3A3] p-1 disabled:opacity-35 dark:border-[#4A3226]"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>

                  <input
                    type="text"
                    maxLength={48}
                    value={cat.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCatDrafts((prev) =>
                        prev.map((c) => (c.id === cat.id ? {...c, label: val} : c))
                      );
                      setCatsDirty(true);
                      onDirtyChange(true);
                    }}
                    className="w-36 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 font-pixel text-xs font-bold dark:border-[#4A3226] dark:bg-[#1B110C]"
                  />

                  <input
                    type="text"
                    maxLength={160}
                    value={cat.description ?? ''}
                    placeholder="설명 (선택)"
                    onChange={(e) => {
                      const val = e.target.value;
                      setCatDrafts((prev) =>
                        prev.map((c) => (c.id === cat.id ? {...c, description: val} : c))
                      );
                      setCatsDirty(true);
                      onDirtyChange(true);
                    }}
                    className="min-w-[140px] flex-1 rounded-xs border border-[#DCC3A3] bg-[#F8EEDD] px-2 py-1 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]"
                  />

                  <button
                    type="button"
                    onClick={() => {
                      setCatDrafts((prev) =>
                        prev.map((c) =>
                          c.id === cat.id ? {...c, isVisible: !c.isVisible} : c
                        )
                      );
                      setCatsDirty(true);
                      onDirtyChange(true);
                    }}
                    className={`rounded-xs border px-2 py-1 text-[11px] font-semibold ${
                      cat.isVisible !== false
                        ? 'border-[#566B50]/60 text-[#3F5739] dark:text-[#96B78B]'
                        : 'border-[#B4463C]/50 text-[#8C2B22] dark:text-[#F4ACA4]'
                    }`}
                  >
                    {cat.isVisible !== false ? '표시' : '숨김'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat)}
                    aria-label={`${cat.label} 삭제`}
                    className="rounded-xs border border-[#DCC3A3] p-1 text-[#8C2B22] hover:border-[#8C2B22] dark:border-[#4A3226] dark:text-[#F4ACA4]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
            <div>
              <label className="mb-1 block text-[11px] font-semibold">새 카테고리명</label>
              <input
                type="text"
                maxLength={48}
                value={newCatLabel}
                onChange={(e) => setNewCatLabel(e.target.value)}
                placeholder="예: SKETCH"
                className="w-40 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-[11px] font-semibold">설명 (선택)</label>
              <input
                type="text"
                maxLength={160}
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="간단한 카테고리 설명"
                className="w-full rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 dark:border-[#4A3226] dark:bg-[#241711]"
              />
            </div>
            <button
              type="button"
              onClick={handleAddCategory}
              className="inline-flex items-center gap-1 rounded-sm bg-[#713D16] px-3.5 py-1.5 font-bold text-[#F8EEDD] hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>추가</span>
            </button>
          </div>
        </div>
      )}

      {/* Thumbnail R2 Library Picker */}
      <R2MediaPickerModal
        open={thumbPickerOpen}
        onClose={() => setThumbPickerOpen(false)}
        defaultCategory="images"
        allowedCategories={['images', 'dots']}
        title="대표 썸네일 선택 (R2 이미지 보관함)"
        onSelect={(item) => {
          setEditingPost((prev) => (prev ? {...prev, thumbnailUrl: item.url} : prev));
          onDirtyChange(true);
          setThumbPickerOpen(false);
        }}
      />
    </div>
  );
};
