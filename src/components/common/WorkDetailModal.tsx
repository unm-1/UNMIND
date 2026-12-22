import React, {useEffect, useRef, useState} from 'react';
import {ChevronDown, ChevronUp, ExternalLink, MessageSquareQuote, X} from 'lucide-react';
import type {AssetSlot, PairingMenuItem, WorkItem} from '../../types/cafe';
import {
  ROAST_DISCLAIMER_TEXT,
  resolveWorkFlavorMetrics,
  resolveWorkPairing,
  resolveWorkRoast,
} from '../../utils/roastingPairing';
import {getVisibleWorkLinks} from '../../utils/workCatalog';
import {PixelDessertCase, PixelSteamingCup} from '../pixel/PixelSprites';
import {FlavorBeanDots, RoastBeanVisual} from './RoastingPairingVisuals';
import {SafeImage} from './SafeImage';
import {SafeMarkdown} from './SafeMarkdown';

interface WorkDetailModalProps {
  work: WorkItem | null;
  assets: Record<string, AssetSlot>;
  pairingMenuCatalog?: PairingMenuItem[];
  onClose: () => void;
  onNavigateReceipt?: () => void;
}

export const WorkDetailModal: React.FC<WorkDetailModalProps> = ({
  work,
  assets,
  pairingMenuCatalog = [],
  onClose,
  onNavigateReceipt,
}) => {
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [isSummaryOverflowing, setIsSummaryOverflowing] = useState(false);
  const summaryContentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsSummaryOpen(false);
    setIsSummaryOverflowing(false);
  }, [work?.id]);

  useEffect(() => {
    if (!work || !work.summary.trim()) {
      setIsSummaryOverflowing(false);
      return;
    }
    const el = summaryContentRef.current;
    if (!el) return;

    const checkOverflow = () => {
      // ~5 lines of text-[15px] leading-relaxed (~24.4px/line => ~122px)
      setIsSummaryOverflowing(el.scrollHeight > 138);
    };

    checkOverflow();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [work?.id, work?.summary]);

  useEffect(() => {
    if (!work) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [work, onClose]);

  if (!work) return null;

  const coverSlot = assets[work.coverAssetKey];
  const artworkSrc = work.thumbnailUrl || coverSlot?.src;
  const {crackLink, extraLinks} = getVisibleWorkLinks(work);
  const roastMeta = resolveWorkRoast(work);
  const flavorMetrics = resolveWorkFlavorMetrics(work);
  const pairing = resolveWorkPairing(work, pairingMenuCatalog, false);
  const tastingNotes = work.tastingNotes.filter((t) => Boolean(t?.trim()));
  const tags = (work.tags ?? []).filter((t) => Boolean(t?.trim()));
  const showRoastOrNotesBar = Boolean(
    work.genre.trim() || roastMeta || work.roastLevel.trim() || tastingNotes.length > 0
  );

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1A100C]/75 p-4 md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="work-modal-title"
    >
      <div
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-sm border border-[#AC7D55] bg-[#F8EEDD] text-[#302019] shadow-2xl dark:border-[#6A4835] dark:bg-[#241711] dark:text-[#F8EEDD]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[#DCC3A3] px-6 py-4 dark:border-[#4A3226]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#713D16] dark:text-[#DCC3A3]">
            <span className="font-mono-tabular font-semibold">{work.code}</span>
            <span aria-hidden="true">·</span>
            <span>{work.format}</span>
            {work.releasedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">출시 {work.releasedAt}</span>
              </>
            )}
            {work.workUpdatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[#566B50] dark:text-[#96B78B]">
                  작품 업데이트 {work.workUpdatedAt}
                </span>
              </>
            )}
            {work.siteEditedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular opacity-75">
                  정보 수정 {work.siteEditedAt}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-[#DCC3A3] text-[#302019] transition-colors hover:bg-[#EFE3CE] focus-visible:outline-2 focus-visible:outline-[#713D16] dark:border-[#4A3226] dark:text-[#F8EEDD] dark:hover:bg-[#302019]"
            aria-label="작품 상세 닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content grid */}
        <div className="grid grid-cols-1 gap-8 p-6 md:grid-cols-12 md:p-8">
          {/* Artwork column */}
          <div className="md:col-span-5">
            <div className="overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226] dark:bg-[#1B110D]">
              <SafeImage
                src={artworkSrc}
                alt={`${work.title} 작품 일러스트`}
                fallbackTitle={work.title}
                loading="lazy"
                className="aspect-[3/4] w-full object-cover"
              />
            </div>
            <p className="mt-2.5 text-xs text-[#713D16]/80 dark:text-[#DCC3A3]/80">
              실제 작품 썸네일은 도트 변환 없이 원본 일러스트로 표시됩니다.
            </p>
          </div>

          {/* Copy & Tasting notes */}
          <div className="flex flex-col justify-between md:col-span-7">
            <div>
              {work.seriesName && (
                <p className="font-pixel text-xs tracking-wider text-[#566B50] dark:text-[#8FB084]">
                  {work.seriesName}
                </p>
              )}
              <h2
                id="work-modal-title"
                className="mt-1 font-pixel text-2xl font-bold text-[#302019] md:text-3xl dark:text-[#F8EEDD]"
              >
                {work.title}
              </h2>
              <p className="mt-1 text-base font-medium text-[#713D16] dark:text-[#AC7D55]">
                {work.koreanTitle}
                {work.subtitle ? ` · ${work.subtitle}` : ''}
              </p>

              {showRoastOrNotesBar && (
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-y border-[#DCC3A3] py-3 text-xs text-[#302019]/85 dark:border-[#4A3226] dark:text-[#DCC3A3]">
                  {work.genre.trim() && <span>{work.genre}</span>}
                  {roastMeta ? (
                    <>
                      {work.genre.trim() && <span aria-hidden="true">/</span>}
                      <RoastBeanVisual roast={roastMeta} showScale compact />
                    </>
                  ) : work.roastLevel.trim() ? (
                    <>
                      {work.genre.trim() && <span aria-hidden="true">/</span>}
                      <span>{work.roastLevel}</span>
                    </>
                  ) : null}
                  {tastingNotes.length > 0 && (
                    <>
                      {(work.genre.trim() || roastMeta || work.roastLevel.trim()) && (
                        <span aria-hidden="true">/</span>
                      )}
                      <span>{tastingNotes.join(' · ')}</span>
                    </>
                  )}
                </div>
              )}

              {tags.length > 0 && (
                <p className="mt-2.5 text-xs text-[#713D16]/80 dark:text-[#DCC3A3]/75">
                  {tags.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).join('  ')}
                </p>
              )}

              {work.summary.trim() && (
                <div className="mt-5 overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] dark:border-[#4A3226] dark:bg-[#1D120E]">
                  <div className="px-4 pt-3 text-xs font-semibold text-[#713D16] dark:text-[#DCC3A3]">
                    작품 소개
                  </div>
                  <div className="relative px-4 pt-2 pb-3">
                    <div
                      id="work-summary-panel"
                      className={
                        !isSummaryOpen && isSummaryOverflowing
                          ? 'max-h-[126px] overflow-hidden'
                          : ''
                      }
                    >
                      <div
                        ref={summaryContentRef}
                        className="text-[15px] leading-relaxed text-[#302019] dark:text-[#F8EEDD]/90"
                      >
                        <SafeMarkdown content={work.summary} />
                      </div>
                    </div>
                    {!isSummaryOpen && isSummaryOverflowing && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#FBF5EA] via-[#FBF5EA]/85 to-transparent dark:from-[#1D120E] dark:via-[#1D120E]/85"
                      />
                    )}
                  </div>
                  {isSummaryOverflowing && (
                    <button
                      type="button"
                      onClick={() => setIsSummaryOpen((prev) => !prev)}
                      aria-expanded={isSummaryOpen}
                      aria-controls="work-summary-panel"
                      className="flex w-full items-center justify-center gap-1 border-t border-[#DCC3A3]/80 py-2.5 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#EFE3CE]/70 focus-visible:outline-2 focus-visible:outline-[#713D16] dark:border-[#4A3226] dark:text-[#AC7D55] dark:hover:bg-[#302019]/70"
                    >
                      <span>{isSummaryOpen ? '접기' : '펼쳐보기'}</span>
                      {isSummaryOpen ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Roast atmosphere note & explicit non-quality disclaimer (only when configured) */}
              {roastMeta && (
                <div className="mt-5 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] px-4 py-3 dark:border-[#4A3226] dark:bg-[#1D120E]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <RoastBeanVisual roast={roastMeta} />
                    <span className="text-xs font-medium text-[#713D16] dark:text-[#DCC3A3]">
                      {roastMeta.moodNote}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#302019]/70 dark:text-[#DCC3A3]/70">
                    {ROAST_DISCLAIMER_TEXT}
                  </p>
                </div>
              )}

              {/* Flavor intensity table (ONLY render configured axes; never invent default scores) */}
              {flavorMetrics.length > 0 && (
                <div className="mt-6 space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#713D16] dark:text-[#DCC3A3]">
                    FLAVOR PROFILE · 풍미 지표
                  </h3>
                  <div className="space-y-2 rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-4 dark:border-[#4A3226] dark:bg-[#1D120E]">
                    {flavorMetrics.map((axis) => (
                      <div
                        key={axis.key}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[#DCC3A3]/70 pb-2 last:border-b-0 last:pb-0 dark:border-[#4A3226]"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-tabular text-xs font-bold text-[#713D16] dark:text-[#AC7D55]">
                            {axis.enLabel}
                          </span>
                          <span className="ml-2 text-xs text-[#302019]/85 dark:text-[#DCC3A3]">
                            {axis.koLabel}
                          </span>
                        </div>
                        <FlavorBeanDots value={axis.value} size="sm" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cafe Pairing Card (ONLY when pairingPublished && hasAnyContent) */}
              {pairing.published && pairing.hasAnyContent && (
                <div className="mt-6 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 dark:border-[#4A3226] dark:bg-[#1D120E]">
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-[#AC7D55]/60 pb-2.5">
                    <div className="flex items-center gap-2">
                      <PixelSteamingCup className="h-6 w-6 shrink-0" />
                      {pairing.dessert && <PixelDessertCase className="h-6 w-6 shrink-0" />}
                      <p className="font-pixel text-xs font-bold text-[#713D16] dark:text-[#AC7D55]">
                        CAFÉ PAIRING · 추천 페어링
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
                    {pairing.pairingImageUrl && (
                      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226]">
                        <SafeImage
                          src={pairing.pairingImageUrl}
                          alt={`${work.title} 페어링 이미지`}
                          fallbackTitle={pairing.drink?.name || work.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-2.5 text-sm">
                      {pairing.drink && (
                        <div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-mono-tabular text-[11px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                              {pairing.drink.categoryLabel ? `${pairing.drink.categoryLabel}` : '음료'}
                            </span>
                            <span className="font-semibold text-[#302019] dark:text-[#F8EEDD]">
                              {pairing.drink.name}
                            </span>
                            {pairing.drink.englishName && (
                              <span className="text-xs text-[#713D16]/80 dark:text-[#DCC3A3]/80">
                                {pairing.drink.englishName}
                              </span>
                            )}
                          </div>
                          {pairing.drink.description && (
                            <p className="mt-0.5 text-xs leading-relaxed text-[#302019]/80 dark:text-[#DCC3A3]/85">
                              {pairing.drink.description}
                            </p>
                          )}
                        </div>
                      )}

                      {pairing.dessert && (
                        <div className={pairing.drink ? 'border-t border-dashed border-[#DCC3A3] pt-2 dark:border-[#4A3226]' : ''}>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-mono-tabular text-[11px] font-semibold text-[#566B50] dark:text-[#96B78B]">
                              디저트
                            </span>
                            <span className="font-semibold text-[#302019] dark:text-[#F8EEDD]">
                              {pairing.dessert.name}
                            </span>
                            {pairing.dessert.englishName && (
                              <span className="text-xs text-[#713D16]/80 dark:text-[#DCC3A3]/80">
                                {pairing.dessert.englishName}
                              </span>
                            )}
                          </div>
                          {pairing.dessert.description && (
                            <p className="mt-0.5 text-xs leading-relaxed text-[#302019]/80 dark:text-[#DCC3A3]/85">
                              {pairing.dessert.description}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {pairing.baristaComment && (
                    <div className="mt-3 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-3 text-xs dark:border-[#4A3226] dark:bg-[#241711]">
                      <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                        <MessageSquareQuote className="h-3.5 w-3.5" />
                        <span>BARISTA&apos;S COMMENT</span>
                      </div>
                      <p className="mt-1 whitespace-pre-line leading-relaxed text-[#302019]/90 dark:text-[#F8EEDD]/90">
                        {pairing.baristaComment}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCC3A3] pt-5 dark:border-[#4A3226]">
              {onNavigateReceipt ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateReceipt();
                  }}
                  className="rounded-sm border border-[#713D16] px-4 py-2.5 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#EFE3CE] dark:border-[#AC7D55] dark:text-[#DCC3A3] dark:hover:bg-[#302019]"
                >
                  업데이트 영수증 보기
                </button>
              ) : (
                <span />
              )}

              {(crackLink || extraLinks.length > 0) && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {extraLinks.map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#713D16] bg-[#F3E6D0] px-3.5 py-2.5 text-xs font-semibold text-[#713D16] transition-colors hover:bg-[#EFE3CE] dark:border-[#AC7D55] dark:bg-[#1B110C] dark:text-[#F5DFA4] dark:hover:bg-[#302019]"
                    >
                      <span>{link.label}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ))}
                  {crackLink && (
                    <a
                      href={crackLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-sm bg-[#713D16] px-5 py-2.5 text-xs font-semibold text-[#F8EEDD] transition-colors hover:bg-[#5B3010] dark:bg-[#AC7D55] dark:text-[#1A100C] dark:hover:bg-[#BE8F67]"
                    >
                      <span>{crackLink.label}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
