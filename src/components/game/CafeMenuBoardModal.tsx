import React, {useState} from 'react';
import {ArrowRight, Sparkles} from 'lucide-react';
import type {AssetSlot, RoastingProject, SiteBrandConfig, WorkItem} from '../../types/cafe';
import {SafeImage} from '../common/SafeImage';
import {PixelCoffeeBeans, PixelMenuBoard, PixelSteamingCup} from '../pixel/PixelSprites';

export type MenuBoardTab = 'all' | 'signature' | 'seasonal' | 'upcoming';

interface CafeMenuBoardModalProps {
  brand: SiteBrandConfig;
  initialTab?: MenuBoardTab;
  works: WorkItem[];
  roasting: RoastingProject[];
  assets: Record<string, AssetSlot>;
  onSelectWork: (work: WorkItem) => void;
  onOpenRoastingRoom: () => void;
}

export const CafeMenuBoardModal: React.FC<CafeMenuBoardModalProps> = ({
  brand,
  initialTab = 'all',
  works,
  roasting,
  assets,
  onSelectWork,
  onOpenRoastingRoom,
}) => {
  const [tab, setTab] = useState<MenuBoardTab>(initialTab);

  const signatureWorks = works.filter((w) => w.category === 'signature');
  const seasonalWorks = works.filter((w) => w.category === 'seasonal');
  const singleWorks = works.filter((w) => w.category === 'single');

  const renderMenuRow = (work: WorkItem) => {
    const cover = assets[work.coverAssetKey];
    const thumbSrc = work.thumbnailUrl || cover?.src;
    return (
      <button
        key={work.id}
        type="button"
        onClick={() => onSelectWork(work)}
        className="group flex w-full items-start gap-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-left transition-colors hover:border-[#713D16] hover:bg-[#F3E6D0] dark:border-[#4A3226] dark:bg-[#1B110C] dark:hover:border-[#AC7D55] dark:hover:bg-[#2A1B14]"
      >
        <div className="h-20 w-16 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226]">
          <SafeImage
            src={thumbSrc}
            alt={`${work.title} 썸네일`}
            fallbackTitle={work.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono-tabular text-[11px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                {work.code}
              </span>
              <h3 className="truncate font-pixel text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                {work.title}
              </h3>
              {work.isNew && (
                <span className="font-pixel text-[11px] font-bold text-[#566B50] dark:text-[#96B78B]">
                  NEW
                </span>
              )}
            </div>
            <span className="font-mono-tabular text-[11px] text-[#713D16] dark:text-[#DCC3A3]">
              {work.releasedAt}
            </span>
          </div>

          <p className="mt-0.5 text-xs font-medium text-[#713D16] dark:text-[#DCC3A3]">
            {work.koreanTitle} · {work.subtitle}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#DCC3A3] pt-2 text-[11px] dark:border-[#4A3226]">
            <span className="truncate text-[#302019]/75 dark:text-[#DCC3A3]/80">
              {work.genre} · {work.roastLevel}
            </span>
            <span className="shrink-0 font-semibold text-[#713D16] group-hover:underline dark:text-[#AC7D55]">
              주문/상세 →
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      {/* Chalkboard / Flagship Menu Header */}
      <div className="flex flex-col justify-between gap-4 rounded-sm border-2 border-[#713D16] bg-[#302019] p-5 text-[#F8EEDD] shadow-md sm:p-6 lg:flex-row lg:items-center dark:border-[#AC7D55] dark:bg-[#170E0A]">
        <div className="flex min-w-0 items-center gap-4">
          <PixelMenuBoard src={assets.objMenuBoard?.src} className="h-12 w-12 shrink-0 sm:h-14 sm:w-14" />
          <div className="min-w-0 flex-1">
            <p className="font-mono-tabular text-[11px] tracking-widest text-[#AC7D55]">
              {brand.brandName} · {brand.subBrand}
            </p>
            <h2 className="mt-0.5 font-pixel text-xl font-bold leading-snug sm:text-2xl">
              CAFÉ MENU BOARD — 작품 메뉴판
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#DCC3A3]">
              시그니처 · 신작 · 단독 메뉴부터 로스팅 중인 예정작까지 한눈에 고르실 수 있습니다.
            </p>
          </div>
        </div>

        {/* Menu Board Category Tabs */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-sm border border-[#5E4132] bg-[#221510] p-1.5">
          {[
            {id: 'all' as const, label: 'ALL MENU'},
            {id: 'signature' as const, label: 'SIGNATURE'},
            {id: 'seasonal' as const, label: 'NEW · SEASONAL'},
            {id: 'upcoming' as const, label: '예정작 · COMING SOON'},
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xs px-3 py-1.5 font-pixel text-xs whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-[#AC7D55] font-bold text-[#1A100C]'
                  : 'text-[#DCC3A3] hover:text-[#F8EEDD]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Menu Columns */}
      {(tab === 'all' || tab === 'signature') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <PixelSteamingCup src={assets.objCoffeeSteam?.src} className="h-6 w-6" />
              <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                01. SIGNATURE HOUSE BLENDS · 대표 시리즈
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {signatureWorks.length}종
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {signatureWorks.map(renderMenuRow)}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'seasonal') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#566B50] dark:text-[#96B78B]" />
              <h3 className="font-pixel text-sm font-bold text-[#566B50] dark:text-[#96B78B]">
                02. NEW &amp; SEASONAL MENU · 신작 및 시즌 블렌드
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {seasonalWorks.length}종
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {seasonalWorks.map(renderMenuRow)}
          </div>
        </section>
      )}

      {tab === 'all' && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
              03. SINGLE ORIGIN · 단독 캐릭터 및 단편
            </h3>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {singleWorks.length}종
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {singleWorks.map(renderMenuRow)}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'upcoming') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <PixelCoffeeBeans src={assets.objRoaster?.src} className="h-6 w-6" />
              <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                04. COMING SOON · 로스팅 중인 예정작
              </h3>
            </div>
            <button
              type="button"
              onClick={onOpenRoastingRoom}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#713D16] hover:underline dark:text-[#AC7D55]"
            >
              <span>로스팅 룸 자세히 보기</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {roasting.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-sm border border-dashed border-[#AC7D55] bg-[#F3E6D0] p-4 dark:border-[#6A4835] dark:bg-[#1B110C]"
              >
                <div>
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                    <span>{item.code}</span>
                    <span>{item.stage}</span>
                  </div>
                  <h4 className="mt-1 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                    {item.workingTitle}
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#566B50] dark:text-[#96B78B]">
                    {item.genre}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#302019]/80 dark:text-[#DCC3A3]/80">
                    {item.previewNote}
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-[#DCC3A3] dark:border-[#4A3226]">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono-tabular font-semibold text-[#713D16] dark:text-[#AC7D55]">
                      {item.targetRelease}
                    </span>
                    <span className="font-mono-tabular font-bold">{item.progress}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-xs bg-[#DCC3A3] dark:bg-[#3B261C]">
                    <div
                      className="h-full bg-[#713D16] dark:bg-[#AC7D55]"
                      style={{width: `${item.progress}%`}}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
