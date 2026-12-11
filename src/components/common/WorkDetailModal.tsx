import React, {useEffect} from 'react';
import {ExternalLink, X} from 'lucide-react';
import type {AssetSlot, WorkItem} from '../../types/cafe';
import {getVisibleWorkLinks} from '../../utils/workCatalog';
import {PixelDessertCase, PixelSteamingCup} from '../pixel/PixelSprites';
import {SafeImage} from './SafeImage';

interface WorkDetailModalProps {
  work: WorkItem | null;
  assets: Record<string, AssetSlot>;
  onClose: () => void;
  onNavigateReceipt: () => void;
}

const FLAVOR_LABELS: Array<{key: keyof WorkItem['flavor']; label: string}> = [
  {key: 'sweetness', label: '달콤함 · 로맨스 밀도'},
  {key: 'tension', label: '긴장감 · 서스펜스'},
  {key: 'darkness', label: '묵직함 · 느와르/다크'},
  {key: 'immersion', label: '몰입도 · 세계관 깊이'},
];

export const WorkDetailModal: React.FC<WorkDetailModalProps> = ({
  work,
  assets,
  onClose,
  onNavigateReceipt,
}) => {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A100C]/75 p-4 md:p-6"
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
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">출시 {work.releasedAt}</span>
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
            className="flex h-10 w-10 items-center justify-center rounded-sm border border-[#DCC3A3] text-[#302019] transition-colors hover:bg-[#EFE3CE] focus-visible:outline-2 focus-visible:outline-[#713D16] dark:border-[#4A3226] dark:text-[#F8EEDD] dark:hover:bg-[#302019]"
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
                {work.koreanTitle} · {work.subtitle}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[#DCC3A3] py-3 text-xs text-[#302019]/80 dark:border-[#4A3226] dark:text-[#DCC3A3]">
                <span>{work.genre}</span>
                <span aria-hidden="true">/</span>
                <span>{work.roastLevel}</span>
                <span aria-hidden="true">/</span>
                <span>{work.tastingNotes.join(' · ')}</span>
              </div>

              <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-[#302019] dark:text-[#F8EEDD]/90">
                {work.summary}
              </p>

              {/* Pairing */}
              <div className="mt-6 flex items-center gap-4 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-4 dark:border-[#4A3226] dark:bg-[#1D120E]">
                <div className="flex shrink-0 items-center gap-1">
                  <PixelSteamingCup className="h-9 w-9" />
                  <PixelDessertCase className="h-9 w-9" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#713D16] dark:text-[#AC7D55]">
                    추천 카페 페어링
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-[#302019] dark:text-[#F8EEDD]">
                    {work.pairingDrink}
                  </p>
                </div>
              </div>

              {/* Flavor intensity table */}
              <div className="mt-6 space-y-2.5">
                <h3 className="text-xs font-semibold text-[#713D16] dark:text-[#DCC3A3]">
                  테이스팅 노트 균형
                </h3>
                {FLAVOR_LABELS.map(({key, label}) => {
                  const val = work.flavor[key];
                  return (
                    <div key={key} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <span className="col-span-5 text-[#302019]/85 dark:text-[#DCC3A3]">
                        {label}
                      </span>
                      <div className="col-span-5 flex gap-1">
                        {[1, 2, 3, 4, 5].map((step) => (
                          <span
                            key={step}
                            className={`h-2 flex-1 rounded-xs ${
                              step <= val
                                ? 'bg-[#713D16] dark:bg-[#AC7D55]'
                                : 'bg-[#DCC3A3]/60 dark:bg-[#3B261C]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="col-span-2 text-right font-mono-tabular text-[#713D16] dark:text-[#DCC3A3]">
                        {val}/5
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer actions */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCC3A3] pt-5 dark:border-[#4A3226]">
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
