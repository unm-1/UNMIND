import React, {useEffect, useMemo, useState} from 'react';
import {ArrowLeft, ArrowUpDown, Maximize2, Pin, X} from 'lucide-react';
import {
  DEFAULT_SCRAPBOOK_CATEGORIES,
  sortScrapbookPosts,
} from '../../services/firestoreService';
import {recordPostView} from '../../services/viewCountService';
import type {ScrapbookCategoryItem, ScrapbookPost} from '../../types/cafe';
import {SafeImage} from '../common/SafeImage';
import {SafeMarkdown} from '../common/SafeMarkdown';

interface ScrapbookPageProps {
  posts: ScrapbookPost[];
  categories: ScrapbookCategoryItem[];
  scrapbookEnabled?: boolean;
}

function buildPlainExcerpt(markdown: string, maxLen = 110): string {
  const stripped = String(markdown ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#>*_`~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, maxLen).trim()}…`;
}

export const ScrapbookPage: React.FC<ScrapbookPageProps> = ({
  posts,
  categories,
  scrapbookEnabled = true,
}) => {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'latest' | 'oldest'>('latest');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [zoomCover, setZoomCover] = useState<{src: string; alt: string} | null>(null);

  useEffect(() => {
    if (!zoomCover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomCover(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomCover]);

  const visibleCategories = useMemo(() => {
    const base = categories.length > 0 ? categories : DEFAULT_SCRAPBOOK_CATEGORIES;
    return [...base]
      .filter((c) => c.isVisible !== false)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories]);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    DEFAULT_SCRAPBOOK_CATEGORIES.forEach((c) => map.set(c.id, c.label));
    categories.forEach((c) => map.set(c.id, c.label));
    return map;
  }, [categories]);

  // Visitor view strictly displays published posts only
  const publishedPosts = useMemo(
    () => posts.filter((p) => p.status === 'published'),
    [posts]
  );

  const filteredPosts = useMemo(() => {
    const base =
      activeCategoryId === 'all'
        ? publishedPosts
        : publishedPosts.filter((p) => p.categoryId === activeCategoryId);
    return sortScrapbookPosts(base, sortOrder);
  }, [publishedPosts, activeCategoryId, sortOrder]);

  const selectedPost = useMemo(
    () =>
      selectedPostId
        ? publishedPosts.find((p) => p.id === selectedPostId) ?? null
        : null,
    [publishedPosts, selectedPostId]
  );

  useEffect(() => {
    if (selectedPost?.id) {
      recordPostView('scrapbook', selectedPost.id);
    }
  }, [selectedPost?.id]);

  if (scrapbookEnabled === false) {
    return (
      <div className="rounded-sm border border-dashed border-[#CBB08D] bg-[#FBF5EA] px-6 py-14 text-center text-sm text-[#713D16] dark:border-[#5A3E2E] dark:bg-[#1E130E] dark:text-[#DCC3A3]">
        현재 스크랩북 메뉴가 잠시 닫혀 있습니다. 곧 새로운 기록으로 찾아오겠습니다.
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* DETAIL VIEW                                                              */
  /* ------------------------------------------------------------------------ */
  if (selectedPost) {
    const catLabel = categoryLabelMap.get(selectedPost.categoryId) || 'ETC';
    const hasUniqueCover =
      Boolean(selectedPost.thumbnailUrl?.trim()) &&
      !selectedPost.content.includes(selectedPost.thumbnailUrl!.trim());

    return (
      <article className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[#CBB08D] pb-3 dark:border-[#5A3E2E]">
          <button
            type="button"
            onClick={() => setSelectedPostId(null)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-1.5 text-xs font-semibold text-[#713D16] transition-colors hover:border-[#713D16] hover:bg-[#F3E6D0] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F5DFA4] dark:hover:border-[#AC7D55]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>목록으로</span>
          </button>

          {selectedPost.isPinned && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#713D16] dark:text-[#F5DFA4]">
              <Pin className="h-3 w-3" />
              <span>상단 고정</span>
            </span>
          )}
        </div>

        <div className="mx-auto max-w-3xl rounded-sm border border-[#CBB08D] bg-[#FBF5EA] p-5 shadow-sm sm:p-8 dark:border-[#4A3226] dark:bg-[#1E130E]">
          <header className="space-y-2 border-b border-[#DCC3A3] pb-5 dark:border-[#4A3226]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#713D16] dark:text-[#AC7D55]">
              <span className="font-pixel font-bold tracking-wider">{catLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{selectedPost.publishedAt || '-'}</span>
              {selectedPost.editedAt && selectedPost.editedAt !== selectedPost.publishedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular opacity-80">
                    수정 {selectedPost.editedAt}
                  </span>
                </>
              )}
              {selectedPost.credit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#302019]/85 dark:text-[#DCC3A3]">
                    {selectedPost.credit}
                  </span>
                </>
              )}
            </div>

            <h2 className="text-xl font-bold leading-snug text-[#302019] sm:text-2xl dark:text-[#F8EEDD]">
              {selectedPost.title}
            </h2>
          </header>

          {hasUniqueCover && selectedPost.thumbnailUrl && (
            <figure className="mt-6">
              <button
                type="button"
                onClick={() =>
                  setZoomCover({
                    src: selectedPost.thumbnailUrl!,
                    alt: selectedPost.title,
                  })
                }
                className="group relative block w-full cursor-zoom-in overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-2 transition-colors hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#140C09]"
                title="클릭하여 원본 크기로 확대"
              >
                <SafeImage
                  src={selectedPost.thumbnailUrl}
                  alt={selectedPost.title}
                  fallbackTitle={selectedPost.title}
                  className="mx-auto block max-h-[540px] w-auto max-w-full rounded-xs object-contain"
                />
                <span className="pointer-events-none absolute right-4 top-4 inline-flex items-center gap-1 rounded-xs bg-[#1A100C]/75 px-2 py-1 text-[10px] font-semibold text-[#F8EEDD] opacity-0 transition-opacity group-hover:opacity-100">
                  <Maximize2 className="h-3 w-3" />
                  <span>확대</span>
                </span>
              </button>
            </figure>
          )}

          <div className="mt-6 text-[15px] leading-relaxed text-[#302019] dark:text-[#F8EEDD]">
            {selectedPost.content.trim() ? (
              <SafeMarkdown content={selectedPost.content} allowImages enableImageZoom />
            ) : (
              <p className="text-sm opacity-60">등록된 본문 내용이 없습니다.</p>
            )}
          </div>

          <footer className="mt-8 flex items-center justify-between border-t border-dashed border-[#CBB08D] pt-4 text-xs text-[#713D16]/80 dark:border-[#4A3226] dark:text-[#DCC3A3]/75">
            <span>
              {selectedPost.credit ? `기록 · 출처: ${selectedPost.credit}` : 'UNMIND COFFEE SCRAPBOOK'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedPostId(null)}
              className="font-semibold text-[#713D16] hover:underline dark:text-[#F5DFA4]"
            >
              ← 목록으로
            </button>
          </footer>
        </div>

        {zoomCover && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-[#120A07]/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="이미지 확대 보기"
            onClick={() => setZoomCover(null)}
          >
            <div className="relative max-h-[92vh] max-w-[94vw]" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setZoomCover(null)}
                aria-label="확대 창 닫기"
                className="absolute -top-3 -right-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#AC7D55] bg-[#241711] text-[#F8EEDD] shadow-lg hover:bg-[#713D16]"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={zoomCover.src}
                alt={zoomCover.alt}
                className="block max-h-[86vh] max-w-[92vw] rounded-sm border border-[#AC7D55] bg-[#1A100C] object-contain shadow-2xl"
              />
            </div>
          </div>
        )}
      </article>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* LIST / ALBUM VIEW                                                        */
  /* ------------------------------------------------------------------------ */
  return (
    <div className="space-y-5">
      {/* Intro Line */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-dashed border-[#CBB08D] pb-4 dark:border-[#5A3E2E]">
        <div>
          <p className="font-pixel text-[11px] font-bold tracking-[0.14em] text-[#713D16] dark:text-[#AC7D55]">
            SCRAPBOOK ARCHIVE
          </p>
          <p className="mt-1 text-sm text-[#302019]/85 dark:text-[#DCC3A3]">
            팬아트 소개, 작업 비하인드, 일상 기록을 모아두는 작은 사진첩입니다.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSortOrder((prev) => (prev === 'latest' ? 'oldest' : 'latest'))}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-3 py-1.5 text-xs font-semibold text-[#302019] transition-colors hover:border-[#713D16] hover:text-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3] dark:hover:border-[#AC7D55]"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          <span>{sortOrder === 'latest' ? '최신순' : '오래된순'}</span>
        </button>
      </div>

      {/* Category Filter Tabs (interactive controls) */}
      <div
        role="tablist"
        aria-label="스크랩북 카테고리 필터"
        className="flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeCategoryId === 'all'}
          onClick={() => setActiveCategoryId('all')}
          className={`rounded-sm border px-3 py-1.5 font-pixel text-[11px] font-semibold transition-colors ${
            activeCategoryId === 'all'
              ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
              : 'border-[#DCC3A3] bg-[#FBF5EA] text-[#302019]/80 hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]'
          }`}
        >
          ALL
        </button>
        {visibleCategories.map((cat) => {
          const active = activeCategoryId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCategoryId(cat.id)}
              className={`rounded-sm border px-3 py-1.5 font-pixel text-[11px] font-semibold transition-colors ${
                active
                  ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'border-[#DCC3A3] bg-[#FBF5EA] text-[#302019]/80 hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#DCC3A3]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Scrapbook Cards Grid */}
      {filteredPosts.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[#CBB08D] bg-[#FBF5EA] px-6 py-14 text-center text-sm text-[#713D16]/85 dark:border-[#5A3E2E] dark:bg-[#1E130E] dark:text-[#DCC3A3]/80">
          아직 등록된 스크랩북 게시글이 없습니다.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredPosts.map((post) => {
            const catLabel = categoryLabelMap.get(post.categoryId) || 'ETC';
            const hasThumb = Boolean(post.thumbnailUrl?.trim());
            const excerpt = buildPlainExcerpt(post.content, hasThumb ? 68 : 130);

            return (
              <button
                key={post.id}
                type="button"
                onClick={() => setSelectedPostId(post.id)}
                className="group flex h-full flex-col overflow-hidden rounded-sm border border-[#CBB08D] bg-[#FBF5EA] text-left transition-colors hover:border-[#713D16] focus-visible:outline-2 focus-visible:outline-[#713D16] dark:border-[#4A3226] dark:bg-[#1E130E] dark:hover:border-[#AC7D55]"
              >
                {hasThumb ? (
                  <div className="border-b border-[#E5D4BC] bg-[#F3E6D0] p-2.5 dark:border-[#3A261C] dark:bg-[#140C09]">
                    <div className="aspect-[4/3] w-full overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#241711]">
                      <SafeImage
                        src={post.thumbnailUrl!}
                        alt={post.title}
                        fallbackTitle={post.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="h-2 border-b border-dashed border-[#CBB08D] bg-[#F3E6D0]/70 dark:border-[#5A3E2E] dark:bg-[#2A1B14]" />
                )}

                <div className="flex flex-1 flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                    {post.isPinned && (
                      <Pin
                        className="h-3 w-3 shrink-0 text-[#713D16] dark:text-[#F5DFA4]"
                        aria-label="상단 고정"
                      />
                    )}
                    <span className="font-pixel font-bold tracking-wider">{catLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{post.publishedAt || '-'}</span>
                  </div>

                  <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-[#302019] group-hover:text-[#713D16] dark:text-[#F8EEDD] dark:group-hover:text-[#F5DFA4]">
                    {post.title}
                  </h3>

                  {excerpt && (
                    <p
                      className={`text-xs leading-relaxed text-[#302019]/75 dark:text-[#DCC3A3]/80 ${
                        hasThumb ? 'line-clamp-2' : 'line-clamp-5'
                      }`}
                    >
                      {excerpt}
                    </p>
                  )}

                  {post.credit && (
                    <p className="mt-auto pt-2 text-[11px] text-[#713D16]/75 dark:text-[#AC7D55]">
                      {post.credit}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
