import React, {useEffect, useMemo, useState} from 'react';
import {Coffee, MessageSquareQuote} from 'lucide-react';
import {recordPostView} from '../../services/viewCountService';
import type {
  AssetSlot,
  BaristaNote,
  PairingMenuCategory,
  PairingMenuItem,
  ReceiptEntry,
  RoastLevelCode,
  RoastingProject,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../../types/cafe';
import {
  PAIRING_CATEGORY_LABELS,
  ROAST_DISCLAIMER_TEXT,
  ROAST_LEVEL_OPTIONS,
  resolveWorkFlavorMetrics,
  resolveWorkPairing,
  resolveWorkRoast,
} from '../../utils/roastingPairing';
import {
  isWorkInSeries,
  resolveEffectiveSeriesCatalog,
  sortReceiptsByWorkUpdate,
  sortWorksByMode,
} from '../../utils/workCatalog';
import {CollapsibleMarkdownPreview} from '../common/CollapsibleMarkdownPreview';
import {SafeMarkdown} from '../common/SafeMarkdown';
import {BrandLogoEmblem} from '../common/BrandLogoEmblem';
import {FlavorBeanDots, RoastBeanVisual} from '../common/RoastingPairingVisuals';
import {SafeImage} from '../common/SafeImage';
import {
  PixelCoffeeBeans,
  PixelReceiptIcon,
  PixelSteamingCup,
} from '../pixel/PixelSprites';

interface RoastingPageProps {
  roasting: RoastingProject[];
  assets: Record<string, AssetSlot>;
  works?: WorkItem[];
  seriesCatalog?: WorkSeriesItem[];
  menuSortMode?: WorkSortMode;
  pairingMenuCatalog?: PairingMenuItem[];
  onSelectWork?: (work: WorkItem) => void;
}

type RoastingSubTab = 'tasting' | 'menu' | 'upcoming';

export const RoastingRoomPage: React.FC<RoastingPageProps> = ({
  roasting,
  assets,
  works = [],
  seriesCatalog,
  menuSortMode = 'manual',
  pairingMenuCatalog = [],
  onSelectWork,
}) => {
  const publicWorks = useMemo(
    () =>
      sortWorksByMode(
        works.filter((w) => w.isPublic !== false),
        menuSortMode
      ),
    [works, menuSortMode]
  );

  const publicPairingMenu = useMemo(
    () => pairingMenuCatalog.filter((item) => item.isPublic !== false),
    [pairingMenuCatalog]
  );

  const publicSeries = useMemo(
    () =>
      resolveEffectiveSeriesCatalog(publicWorks, seriesCatalog).filter(
        (s) => s.isPublic !== false
      ),
    [publicWorks, seriesCatalog]
  );

  const [subTab, setSubTab] = useState<RoastingSubTab>(() =>
    publicWorks.length > 0 ? 'tasting' : 'upcoming'
  );
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('ALL');
  const [selectedRoast, setSelectedRoast] = useState<RoastLevelCode | 'ALL'>('ALL');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState<PairingMenuCategory | 'ALL'>('ALL');

  useEffect(() => {
    if (subTab !== 'upcoming') return;
    roasting.slice(0, 15).forEach((item) => recordPostView('roasting', item.id));
  }, [subTab, roasting]);

  const filteredTastingWorks = useMemo(() => {
    return publicWorks.filter((work) => {
      if (selectedSeriesId !== 'ALL') {
        const series = publicSeries.find((s) => s.id === selectedSeriesId);
        if (series) {
          if (!isWorkInSeries(work, series)) return false;
        } else if (work.seriesId !== selectedSeriesId) {
          return false;
        }
      }
      if (selectedRoast !== 'ALL') {
        if (work.roastLevelCode !== selectedRoast) return false;
      }
      return true;
    });
  }, [publicWorks, publicSeries, selectedSeriesId, selectedRoast]);

  const filteredMenuCatalog = useMemo(() => {
    return publicPairingMenu.filter((item) =>
      menuCategoryFilter === 'ALL' ? true : item.category === menuCategoryFilter
    );
  }, [publicPairingMenu, menuCategoryFilter]);

  const workReferencesByMenuId = useMemo(() => {
    const map = new Map<string, WorkItem[]>();
    publicWorks.forEach((work) => {
      if (work.pairingPublished === false) return;
      if (work.pairingDrinkMode === 'catalog' && work.pairingDrinkId) {
        const arr = map.get(work.pairingDrinkId) ?? [];
        arr.push(work);
        map.set(work.pairingDrinkId, arr);
      }
      if (work.pairingDessertMode === 'catalog' && work.pairingDessertId) {
        const arr = map.get(work.pairingDessertId) ?? [];
        if (!arr.some((existing) => existing.id === work.id)) {
          arr.push(work);
        }
        map.set(work.pairingDessertId, arr);
      }
    });
    return map;
  }, [publicWorks]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header + 16:9 Pixel Roasting Room Banner */}
      <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 sm:p-8 lg:col-span-5 dark:border-[#4A3226] dark:bg-[#241711]">
          <div>
            <div className="flex items-center gap-3">
              <PixelCoffeeBeans className="h-10 w-10 shrink-0" />
              <p className="font-pixel text-xs font-semibold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
                ROASTING &amp; PAIRING · TASTING ROOM
              </p>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              작품 테이스팅 · 페어링 &amp; 예정작
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
              작품별 로스팅 분위기와 풍미 지표, 어울리는 카페 음료·디저트 페어링부터 로스팅 실에서 볶아지는 차기 예정작까지 한곳에서 살펴보실 수 있습니다.
            </p>
          </div>
          <div className="mt-6 border-t border-[#DCC3A3] pt-4 text-xs text-[#566B50] dark:border-[#4A3226] dark:text-[#96B78B]">
            {ROAST_DISCLAIMER_TEXT}
          </div>
        </div>

        <div className="overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#302019] lg:col-span-7 dark:border-[#4A3226]">
          <SafeImage
            src={assets.roastingBanner?.src}
            alt="로스팅 룸 픽셀 아트 작업실"
            fallbackTitle="ROASTING ROOM"
            pixelArt
            className="aspect-[16/9] h-full w-full object-cover"
          />
        </div>
      </div>

      {/* Section Switcher */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-[#DCC3A3] pb-4 dark:border-[#4A3226]">
        <div className="flex flex-wrap items-center gap-1.5 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#1B110C]">
          {publicWorks.length > 0 && (
            <button
              type="button"
              onClick={() => setSubTab('tasting')}
              className={`rounded-xs px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                subTab === 'tasting'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 hover:text-[#302019] dark:text-[#DCC3A3]'
              }`}
            >
              작품 테이스팅 &amp; 페어링 ({publicWorks.length})
            </button>
          )}
          {publicPairingMenu.length > 0 && (
            <button
              type="button"
              onClick={() => setSubTab('menu')}
              className={`rounded-xs px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                subTab === 'menu'
                  ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 hover:text-[#302019] dark:text-[#DCC3A3]'
              }`}
            >
              카페 페어링 메뉴판 ({publicPairingMenu.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('upcoming')}
            className={`rounded-xs px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === 'upcoming'
                ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'text-[#302019]/80 hover:text-[#302019] dark:text-[#DCC3A3]'
            }`}
          >
            로스팅 예정작 ({roasting.length})
          </button>
        </div>

        {/* Contextual Filters */}
        {subTab === 'tasting' && publicWorks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {publicSeries.length > 0 && (
              <select
                value={selectedSeriesId}
                onChange={(e) => setSelectedSeriesId(e.target.value)}
                aria-label="시리즈 필터"
                className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-xs text-[#302019] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
              >
                <option value="ALL">전체 시리즈</option>
                {publicSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <select
              value={selectedRoast}
              onChange={(e) => setSelectedRoast(e.target.value as RoastLevelCode | 'ALL')}
              aria-label="로스팅 단계 필터"
              className="rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] px-2.5 py-1.5 text-xs text-[#302019] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
            >
              <option value="ALL">전체 로스팅 단계</option>
              {ROAST_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {subTab === 'menu' && publicPairingMenu.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 rounded-xs border border-[#DCC3A3] bg-[#FBF5EA] p-1 text-xs dark:border-[#4A3226] dark:bg-[#1B110C]">
            {(
              [
                ['ALL', '전체'],
                ['coffee', PAIRING_CATEGORY_LABELS.coffee],
                ['tea', PAIRING_CATEGORY_LABELS.tea],
                ['non_coffee', PAIRING_CATEGORY_LABELS.non_coffee],
                ['dessert', PAIRING_CATEGORY_LABELS.dessert],
              ] as const
            ).map(([catKey, label]) => (
              <button
                key={catKey}
                type="button"
                onClick={() => setMenuCategoryFilter(catKey)}
                className={`rounded-xs px-2.5 py-1 font-medium ${
                  menuCategoryFilter === catKey
                    ? 'bg-[#713D16] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                    : 'text-[#302019]/80 dark:text-[#DCC3A3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: WORK TASTING & PAIRING CARDS */}
      {subTab === 'tasting' && (
        <div className="mt-8">
          {filteredTastingWorks.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#FBF5EA] p-8 text-center text-sm text-[#302019]/75 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]">
              선택한 조건에 해당하는 작품이 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredTastingWorks.map((work) => {
                const coverSlot = assets[work.coverAssetKey];
                const thumbSrc = work.thumbnailUrl || coverSlot?.src;
                const roastMeta = resolveWorkRoast(work);
                const flavorMetrics = resolveWorkFlavorMetrics(work);
                const pairing = resolveWorkPairing(work, pairingMenuCatalog, false);
                const tastingNotes = work.tastingNotes.filter((t) => Boolean(t?.trim()));

                return (
                  <article
                    key={work.id}
                    className="flex flex-col justify-between rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-5 transition-colors hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#241711] dark:hover:border-[#AC7D55]"
                  >
                    <div>
                      {/* Top: Thumb + Title */}
                      <div className="flex items-start gap-3.5">
                        <div className="aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226]">
                          <SafeImage
                            src={thumbSrc}
                            alt={`${work.title} 썸네일`}
                            fallbackTitle={work.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                            <span className="font-semibold">{work.code}</span>
                            {work.seriesName && (
                              <span className="truncate text-[#566B50] dark:text-[#96B78B]">
                                · {work.seriesName}
                              </span>
                            )}
                          </div>
                          <h2 className="mt-0.5 truncate font-pixel text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                            {work.title}
                          </h2>
                          <p className="truncate text-xs text-[#713D16] dark:text-[#DCC3A3]">
                            {work.koreanTitle}
                            {work.genre ? ` · ${work.genre}` : ''}
                          </p>
                          {roastMeta && (
                            <div className="mt-1.5">
                              <RoastBeanVisual roast={roastMeta} compact />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Tasting Notes (only if non-empty) */}
                      {tastingNotes.length > 0 && (
                        <p className="mt-3 border-t border-dashed border-[#DCC3A3] pt-2.5 text-xs text-[#302019]/80 dark:border-[#4A3226] dark:text-[#DCC3A3]">
                          {tastingNotes.join(' · ')}
                        </p>
                      )}

                      {/* Flavor Profile (ONLY configured axes) */}
                      {flavorMetrics.length > 0 && (
                        <div className="mt-3 space-y-1.5 rounded-xs border border-[#DCC3A3]/80 bg-[#F8EEDD] p-3 dark:border-[#4A3226] dark:bg-[#1B110C]">
                          {flavorMetrics.map((axis) => (
                            <div
                              key={axis.key}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate font-medium text-[#302019]/85 dark:text-[#DCC3A3]">
                                <span className="font-mono-tabular font-bold text-[#713D16] dark:text-[#AC7D55]">
                                  {axis.enLabel}
                                </span>{' '}
                                · {axis.koLabel}
                              </span>
                              <FlavorBeanDots value={axis.value} size="sm" />
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Pairing Card (ONLY when pairingPublished && hasAnyContent) */}
                      {pairing.published && pairing.hasAnyContent && (
                        <div className="mt-3 rounded-xs border border-[#DCC3A3] bg-[#F3E6D0] p-3 text-xs dark:border-[#4A3226] dark:bg-[#1D120E]">
                          <div className="flex items-start gap-2.5">
                            {pairing.pairingImageUrl && (
                              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226]">
                                <SafeImage
                                  src={pairing.pairingImageUrl}
                                  alt={`${work.title} 페어링`}
                                  fallbackTitle={pairing.drink?.name || work.title}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              {pairing.drink && (
                                <p className="truncate font-semibold text-[#302019] dark:text-[#F8EEDD]">
                                  <span className="mr-1.5 font-mono-tabular text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                                    DRINK
                                  </span>
                                  {pairing.drink.name}
                                </p>
                              )}
                              {pairing.dessert && (
                                <p className="truncate font-semibold text-[#302019] dark:text-[#F8EEDD]">
                                  <span className="mr-1.5 font-mono-tabular text-[11px] text-[#566B50] dark:text-[#96B78B]">
                                    DESSERT
                                  </span>
                                  {pairing.dessert.name}
                                </p>
                              )}
                            </div>
                          </div>
                          {pairing.baristaComment && (
                            <p className="mt-2 line-clamp-2 border-t border-dashed border-[#AC7D55]/50 pt-1.5 text-[11px] leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
                              <MessageSquareQuote className="mr-1 inline h-3 w-3 text-[#713D16] dark:text-[#AC7D55]" />
                              {pairing.baristaComment}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {onSelectWork && (
                      <div className="mt-4 flex justify-end border-t border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
                        <button
                          type="button"
                          onClick={() => onSelectWork(work)}
                          className="text-xs font-semibold text-[#713D16] hover:underline dark:text-[#AC7D55]"
                        >
                          작품 상세 · 링크 보기 →
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PUBLIC CAFÉ PAIRING MENU CATALOG */}
      {subTab === 'menu' && (
        <div className="mt-8">
          {filteredMenuCatalog.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[#DCC3A3] bg-[#FBF5EA] p-8 text-center text-sm text-[#302019]/75 dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#DCC3A3]">
              등록된 공개 페어링 메뉴가 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredMenuCatalog.map((item) => {
                const linkedWorks = workReferencesByMenuId.get(item.id) ?? [];
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-5 dark:border-[#4A3226] dark:bg-[#241711]"
                  >
                    <div className="flex items-start gap-3.5">
                      {item.imageUrl ? (
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226]">
                          <SafeImage
                            src={item.imageUrl}
                            alt={item.name}
                            fallbackTitle={item.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] text-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#AC7D55]">
                          <Coffee className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-mono-tabular text-[11px] font-semibold text-[#713D16] dark:text-[#AC7D55]">
                          {PAIRING_CATEGORY_LABELS[item.category]}
                        </p>
                        <h2 className="mt-0.5 text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                          {item.name}
                        </h2>
                        {item.englishName && (
                          <p className="text-xs text-[#713D16]/80 dark:text-[#DCC3A3]/80">
                            {item.englishName}
                          </p>
                        )}
                      </div>
                    </div>

                    {item.description && (
                      <p className="mt-3 text-xs leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]">
                        {item.description}
                      </p>
                    )}

                    {linkedWorks.length > 0 && (
                      <div className="mt-4 border-t border-dashed border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
                        <p className="text-[11px] font-semibold text-[#566B50] dark:text-[#96B78B]">
                          이 메뉴와 페어링된 작품
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {linkedWorks.map((w) => (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => onSelectWork?.(w)}
                              className="rounded-xs border border-[#DCC3A3] bg-[#F3E6D0] px-2 py-1 text-[11px] font-semibold text-[#302019] hover:border-[#713D16] dark:border-[#4A3226] dark:bg-[#1B110C] dark:text-[#F8EEDD]"
                            >
                              {w.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ROASTING QUEUE CARDS (UPCOMING) */}
      {subTab === 'upcoming' && (
        <div className="mt-6 grid grid-cols-1 items-start gap-5 sm:mt-8 sm:gap-6 md:grid-cols-2">
          {roasting.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-5 sm:p-6 lg:p-7 dark:border-[#4A3226] dark:bg-[#241711]"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#713D16] dark:text-[#AC7D55]">
                  <span className="font-mono-tabular font-semibold">{item.code}</span>
                  <span>{item.stage}</span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-[#302019] dark:text-[#F8EEDD]">
                  {item.workingTitle}
                </h2>
                {(item.genre.trim() || item.beanOrigin.trim()) && (
                  <p className="mt-1 text-xs font-medium text-[#566B50] dark:text-[#96B78B]">
                    {[item.genre.trim(), item.beanOrigin.trim()].filter(Boolean).join(' · ')}
                  </p>
                )}
                <div className="mt-4">
                  <CollapsibleMarkdownPreview
                    content={item.previewNote}
                    controlsId={`roasting-note-${item.id}`}
                    className="text-sm leading-relaxed text-[#302019]/85 dark:text-[#DCC3A3]"
                    fadeClassName="from-[#FBF5EA] via-[#FBF5EA]/85 dark:from-[#241711] dark:via-[#241711]/85"
                    collapsedMaxHeightClassName="max-h-[120px]"
                    overflowThresholdPx={132}
                  />
                </div>
              </div>

              <div className="mt-6 border-t border-[#DCC3A3] pt-4 dark:border-[#4A3226]">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#302019]/75 dark:text-[#DCC3A3]/75">로스팅 진척도</span>
                  <span className="font-mono-tabular font-bold text-[#713D16] dark:text-[#F8EEDD]">
                    {item.progress}%
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-xs bg-[#DCC3A3]/60 dark:bg-[#3B261C]">
                  <div
                    className="h-full bg-[#713D16] dark:bg-[#AC7D55]"
                    style={{width: `${item.progress}%`}}
                  />
                </div>
                <p className="mt-2.5 font-mono-tabular text-xs text-[#713D16] dark:text-[#AC7D55]">
                  목표 오픈: {item.targetRelease}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

interface BaristaNotePageProps {
  notes: BaristaNote[];
}

export const BaristaNotePage: React.FC<BaristaNotePageProps> = ({notes}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('전체');
  const [activeNoteId, setActiveNoteId] = useState<string>(notes[0]?.id ?? '');

  const filteredNotes = notes.filter((n) =>
    selectedCategory === '전체' ? true : n.category === selectedCategory
  );
  const activeNote =
    filteredNotes.find((n) => n.id === activeNoteId) || filteredNotes[0] || notes[0];

  useEffect(() => {
    if (activeNote?.id) {
      recordPostView('note', activeNote.id);
    }
  }, [activeNote?.id]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCC3A3] pb-6 md:flex-row md:items-end dark:border-[#4A3226]">
        <div className="flex items-start gap-4">
          <PixelSteamingCup className="h-11 w-11 shrink-0" />
          <div>
            <p className="font-pixel text-xs font-semibold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
              BARISTA&apos;S NOTE · DEVLOG
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              제작 일지 및 비하인드
            </h1>
            <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
              작품의 분위기 설계와 대사 톤, 카페 운영 기록을 담은 바리스타의 작업 수첩입니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#241711]">
          {['전체', '제작 일지', '캐릭터 비하인드', '카페 운영기'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#713D16] text-[#F8EEDD]'
                  : 'text-[#302019]/80 hover:text-[#302019] dark:text-[#DCC3A3]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left List */}
        <div className="space-y-3 lg:col-span-5">
          {filteredNotes.map((note) => {
            const isSelected = activeNote?.id === note.id;
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => setActiveNoteId(note.id)}
                className={`w-full rounded-sm border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-[#713D16] bg-[#F3E6D0] dark:border-[#AC7D55] dark:bg-[#2F1E16]'
                    : 'border-[#DCC3A3] bg-[#FBF5EA] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#241711]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-[#713D16] dark:text-[#AC7D55]">
                  <span className="font-mono-tabular font-semibold">{note.number}</span>
                  <span aria-hidden="true">·</span>
                  <span>{note.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{note.publishedAt}</span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-[#302019] dark:text-[#F8EEDD]">
                  {note.title}
                </h2>
                <p className="mt-1 line-clamp-2 text-xs text-[#302019]/80 dark:text-[#DCC3A3]/80">
                  {note.excerpt}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right Reader Pane */}
        {activeNote && (
          <article className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-6 sm:p-8 lg:col-span-7 dark:border-[#4A3226] dark:bg-[#241711]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[#DCC3A3] pb-4 text-xs text-[#713D16] dark:border-[#4A3226] dark:text-[#AC7D55]">
              <span className="font-mono-tabular font-semibold">{activeNote.number}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNote.category}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNote.publishedAt}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNote.readTime}</span>
              {activeNote.relatedWork && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#566B50] dark:text-[#96B78B]">
                    연관 작품: {activeNote.relatedWork}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-5 text-2xl font-bold leading-snug text-[#302019] dark:text-[#F8EEDD]">
              {activeNote.title}
            </h2>
            <div className="mt-6 text-[15px] leading-relaxed text-[#302019]/90 dark:text-[#F8EEDD]/90">
              <SafeMarkdown content={activeNote.paragraphs.join('\n\n')} />
            </div>
          </article>
        )}
      </div>
    </div>
  );
};

interface ReceiptPageProps {
  receipts: ReceiptEntry[];
  works?: WorkItem[];
}

export const ReceiptPage: React.FC<ReceiptPageProps> = ({receipts, works = []}) => {
  const [selectedWork, setSelectedWork] = useState<string>('ALL');
  const sortedReceipts = useMemo(
    () => sortReceiptsByWorkUpdate(receipts, works),
    [receipts, works]
  );
  const workTitles = Array.from(new Set(sortedReceipts.map((r) => r.workTitle)));
  const visibleReceipts = sortedReceipts.filter((r) =>
    selectedWork === 'ALL' ? true : r.workTitle === selectedWork
  );

  useEffect(() => {
    visibleReceipts.slice(0, 15).forEach((rcpt) => recordPostView('receipt', rcpt.id));
  }, [visibleReceipts]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCC3A3] pb-6 md:flex-row md:items-end dark:border-[#4A3226]">
        <div className="flex items-start gap-4">
          <PixelReceiptIcon className="h-11 w-11 shrink-0" />
          <div>
            <p className="font-pixel text-xs font-semibold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
              RECEIPT · UPDATE CHANGELOG
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#302019] sm:text-3xl dark:text-[#F8EEDD]">
              작품별 업데이트 영수증
            </h1>
            <p className="mt-2 text-sm text-[#302019]/80 dark:text-[#DCC3A3]">
              대사 다듬기, 신규 분기 추가, 오탈자 교정 등 작품별 업데이트 내역을 영수증 형식으로 발행합니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-[#DCC3A3] bg-[#F3E6D0] p-1 dark:border-[#4A3226] dark:bg-[#241711]">
          <button
            type="button"
            onClick={() => setSelectedWork('ALL')}
            className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              selectedWork === 'ALL'
                ? 'bg-[#302019] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                : 'text-[#302019]/80 dark:text-[#DCC3A3]'
            }`}
          >
            전체 영수증
          </button>
          {workTitles.map((title) => (
            <button
              key={title}
              type="button"
              onClick={() => setSelectedWork(title)}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                selectedWork === title
                  ? 'bg-[#302019] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'text-[#302019]/80 dark:text-[#DCC3A3]'
              }`}
            >
              {title}
            </button>
          ))}
        </div>
      </div>

      {/* Serrated Thermal Paper Receipts */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        {visibleReceipts.map((rcpt) => (
          <article
            key={rcpt.id}
            className="receipt-serrated-bottom border border-[#DCC3A3] bg-[#FBF5EA] px-6 pb-9 pt-6 text-[#302019] dark:border-[#4A3226] dark:bg-[#241711] dark:text-[#F8EEDD]"
          >
            <div className="border-b border-dashed border-[#AC7D55] pb-4 text-center">
              <div className="mb-2 flex justify-center">
                <BrandLogoEmblem sizeClass="h-9 w-9" />
              </div>
              <p className="font-pixel text-sm font-bold tracking-widest text-[#713D16] dark:text-[#AC7D55]">
                UNMIND COFFEE · STORY ROASTERS
              </p>
              <h2 className="mt-1 font-pixel text-xl font-bold">{rcpt.workTitle}</h2>
              <div className="mt-2 flex items-center justify-center gap-3 font-mono-tabular text-xs text-[#302019]/75 dark:text-[#DCC3A3]">
                <span>{rcpt.receiptNo}</span>
                <span>·</span>
                <span>{rcpt.version}</span>
                <span>·</span>
                <span>{rcpt.updatedAt}</span>
              </div>
            </div>

            <div className="mt-4 space-y-3 border-b border-dashed border-[#AC7D55] pb-4">
              {rcpt.items.map((item) => (
                <div key={item.itemCode} className="text-xs">
                  <div className="flex items-baseline justify-between gap-2 font-semibold">
                    <span>{item.description}</span>
                    <span className="shrink-0 font-mono-tabular text-[#713D16] dark:text-[#AC7D55]">
                      {item.itemCode}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#302019]/75 dark:text-[#DCC3A3]/80">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between font-mono-tabular text-[11px] text-[#713D16] dark:text-[#DCC3A3]">
              <span>ISSUED BY: {rcpt.barista}</span>
              <span>ITEMS: {rcpt.items.length}</span>
            </div>
            <p className="mt-3 text-center font-pixel text-xs tracking-wider text-[#566B50] dark:text-[#96B78B]">
              {rcpt.footerNote}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
};
