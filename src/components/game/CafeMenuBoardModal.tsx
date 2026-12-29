import React, {useEffect, useMemo, useState} from 'react';
import {ArrowRight, ArrowUpDown, ChevronDown, ChevronRight, Sparkles, Star} from 'lucide-react';
import type {
  AssetSlot,
  PageId,
  RoastingProject,
  SiteBrandConfig,
  WorkItem,
  WorkSeriesItem,
  WorkSortMode,
} from '../../types/cafe';
import {
  getBaristaPickWorks,
  getSeasonalWorks,
  isWorkInSeries,
  resolveEffectiveSeriesCatalog,
  sortSeriesByMode,
  sortWorksByMode,
  WORK_SORT_MODE_LABELS,
} from '../../utils/workCatalog';
import {resolveWorkRoast} from '../../utils/roastingPairing';
import {RoastBeanVisual} from '../common/RoastingPairingVisuals';
import {SafeImage} from '../common/SafeImage';
import {CollapsibleMarkdownPreview} from '../common/CollapsibleMarkdownPreview';
import {PixelCoffeeBeans, PixelMenuBoard, PixelSteamingCup} from '../pixel/PixelSprites';

export type MenuBoardTab = 'all' | 'signature' | 'seasonal' | 'barista_pick' | 'upcoming';

interface CafeMenuBoardModalProps {
  brand: SiteBrandConfig;
  initialTab?: MenuBoardTab;
  works: WorkItem[];
  seriesCatalog?: WorkSeriesItem[];
  menuSortMode?: WorkSortMode;
  roasting: RoastingProject[];
  assets: Record<string, AssetSlot>;
  visiblePageIds?: Set<PageId>;
  onSelectWork: (work: WorkItem) => void;
  onOpenRoastingRoom: () => void;
}

const VISITOR_SORT_OPTIONS: WorkSortMode[] = [
  'manual',
  'latest_release',
  'oldest_release',
  'work_updated',
  'title_asc',
];

export const CafeMenuBoardModal: React.FC<CafeMenuBoardModalProps> = ({
  brand,
  initialTab = 'all',
  works,
  seriesCatalog,
  menuSortMode = 'manual',
  roasting,
  assets,
  visiblePageIds,
  onSelectWork,
  onOpenRoastingRoom,
}) => {
  const canShowMenu = !visiblePageIds || visiblePageIds.has('menu');
  const canShowSignature = !visiblePageIds || visiblePageIds.has('signature');
  const canShowSeasonal = !visiblePageIds || visiblePageIds.has('seasonal');
  const canShowRoasting = !visiblePageIds || visiblePageIds.has('roasting');

  const availableTabs = useMemo(() => {
    const list: Array<{id: MenuBoardTab; label: string}> = [];
    if (canShowMenu) {
      list.push({id: 'all', label: 'ALL MENU'});
    }
    if (canShowSignature) {
      list.push({id: 'signature', label: 'SIGNATURE'});
    }
    if (canShowSeasonal) {
      list.push({id: 'seasonal', label: 'SEASONAL'});
    }
    if (canShowMenu) {
      list.push({id: 'barista_pick', label: 'BARISTA PICK'});
    }
    if (canShowRoasting) {
      list.push({id: 'upcoming', label: '예정작 · COMING SOON'});
    }
    return list;
  }, [canShowMenu, canShowSignature, canShowSeasonal, canShowRoasting]);

  const [tab, setTab] = useState<MenuBoardTab>(() =>
    availableTabs.some((t) => t.id === initialTab)
      ? initialTab
      : availableTabs[0]?.id ?? 'all'
  );
  const [sortMode, setSortMode] = useState<WorkSortMode>(menuSortMode);
  const [collapsedSeries, setCollapsedSeries] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((t) => t.id === tab)) {
      setTab(availableTabs[0].id);
    }
  }, [availableTabs, tab]);

  useEffect(() => {
    setSortMode(menuSortMode);
  }, [menuSortMode]);

  const publicWorks = useMemo(() => {
    const seen = new Set<string>();
    return works.filter((w) => {
      if (w.isPublic === false || seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    });
  }, [works]);

  const effectiveSeries = useMemo(
    () =>
      resolveEffectiveSeriesCatalog(publicWorks, seriesCatalog).filter(
        (s) => s.isPublic !== false
      ),
    [publicWorks, seriesCatalog]
  );

  const signatureGroups = useMemo(() => {
    const orderedSeries = sortSeriesByMode(effectiveSeries, publicWorks, sortMode, true);
    const assignedWorkIds = new Set<string>();
    const seriesBuckets: Array<{series: WorkSeriesItem; items: WorkItem[]}> = [];

    orderedSeries.forEach((series) => {
      const members = publicWorks.filter((w) => isWorkInSeries(w, series));
      if (members.length === 0) return;
      members.forEach((m) => assignedWorkIds.add(m.id));
      seriesBuckets.push({
        series,
        items: sortWorksByMode(members, sortMode),
      });
    });

    const uncategorized = sortWorksByMode(
      publicWorks.filter((w) => w.category === 'signature' && !assignedWorkIds.has(w.id)),
      sortMode
    );

    const sectionTotalCount =
      seriesBuckets.reduce((sum, bucket) => sum + bucket.items.length, 0) +
      uncategorized.length;

    return {seriesBuckets, uncategorized, assignedWorkIds, sectionTotalCount};
  }, [effectiveSeries, publicWorks, sortMode]);

  const seasonalWorks = useMemo(() => getSeasonalWorks(publicWorks), [publicWorks]);
  const baristaPickWorks = useMemo(() => getBaristaPickWorks(publicWorks), [publicWorks]);
  const singleWorks = useMemo(
    () =>
      sortWorksByMode(
        publicWorks.filter(
          (w) => w.category === 'single' && !signatureGroups.assignedWorkIds.has(w.id)
        ),
        sortMode
      ),
    [publicWorks, sortMode, signatureGroups.assignedWorkIds]
  );

  const renderMenuRow = (work: WorkItem, showUpdatedBadge = false) => {
    const cover = assets[work.coverAssetKey];
    const thumbSrc = work.thumbnailUrl || cover?.src;
    const roastMeta = resolveWorkRoast(work);
    const legacyRoastText = !roastMeta ? work.roastLevel.trim() : '';
    return (
      <button
        key={work.id}
        type="button"
        onClick={() => onSelectWork(work)}
        className="group flex w-full items-start gap-4 rounded-sm border border-[#DCC3A3] bg-[#F8EEDD] p-3.5 text-left transition-colors hover:border-[#713D16] hover:bg-[#F3E6D0] dark:border-[#4A3226] dark:bg-[#1B110C] dark:hover:border-[#AC7D55] dark:hover:bg-[#2A1B14]"
      >
        <div className="aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-sm border border-[#DCC3A3] bg-[#EFE3CE] dark:border-[#4A3226]">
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
            <div className="flex min-w-0 items-baseline gap-2">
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
              {work.isFeatured && (
                <span className="font-pixel text-[10px] font-bold text-[#AC7D55]">
                  PICK
                </span>
              )}
            </div>
            <span className="font-mono-tabular text-[11px] text-[#713D16] dark:text-[#DCC3A3]">
              {showUpdatedBadge && work.workUpdatedAt
                ? `UPD ${work.workUpdatedAt}`
                : work.releasedAt}
            </span>
          </div>

          <p className="mt-0.5 text-xs font-medium text-[#713D16] dark:text-[#DCC3A3]">
            {work.koreanTitle} · {work.subtitle}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#DCC3A3] pt-2 text-[11px] dark:border-[#4A3226]">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[#302019]/75 dark:text-[#DCC3A3]/80">
              {work.genre && <span className="truncate">{work.genre}</span>}
              {roastMeta && (
                <>
                  {work.genre && <span aria-hidden="true">·</span>}
                  <RoastBeanVisual roast={roastMeta} compact />
                </>
              )}
              {!roastMeta && legacyRoastText && (
                <>
                  {work.genre && <span aria-hidden="true">·</span>}
                  <span className="truncate">{legacyRoastText}</span>
                </>
              )}
            </div>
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
              시그니처 · 시즌 신작 · 바리스타 추천 · 단독 메뉴부터 로스팅 중인 예정작까지 한눈에 고르실 수 있습니다.
            </p>
          </div>
        </div>

        {/* Menu Board Category Tabs + Sort Selector */}
        <div className="flex shrink-0 flex-col items-stretch gap-2 lg:items-end">
          <div className="flex flex-wrap items-center gap-1.5 rounded-sm border border-[#5E4132] bg-[#221510] p-1.5">
            {availableTabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-xs px-2.5 py-1.5 font-pixel text-xs whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? 'bg-[#AC7D55] font-bold text-[#1A100C]'
                    : 'text-[#DCC3A3] hover:text-[#F8EEDD]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center justify-end gap-2 text-[11px] text-[#DCC3A3]">
            <ArrowUpDown className="h-3.5 w-3.5 text-[#AC7D55]" />
            <span>정렬:</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as WorkSortMode)}
              aria-label="작품 메뉴 정렬 방식"
              className="rounded-xs border border-[#5E4132] bg-[#221510] px-2 py-1 text-[11px] font-semibold text-[#F8EEDD]"
            >
              {VISITOR_SORT_OPTIONS.map((mode) => (
                <option key={mode} value={mode}>
                  {WORK_SORT_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* 01. SIGNATURE HOUSE BLENDS (Series Grouped) */}
      {canShowSignature && (tab === 'all' || tab === 'signature') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <PixelSteamingCup src={assets.objCoffeeSteam?.src} className="h-6 w-6" />
              <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                01. SIGNATURE HOUSE BLENDS · 대표 시리즈
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {signatureGroups.sectionTotalCount}종
            </span>
          </div>

          <div className="space-y-4">
            {signatureGroups.seriesBuckets.map(({series, items}) => {
              const isCollapsed = Boolean(collapsedSeries[series.id]);
              return (
                <div
                  key={series.id}
                  className="rounded-sm border border-[#DCC3A3] bg-[#FBF5EA] p-3.5 dark:border-[#4A3226] dark:bg-[#221510]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSeries((prev) => ({
                        ...prev,
                        [series.id]: !isCollapsed,
                      }))
                    }
                    className="flex w-full items-center justify-between gap-3 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {series.coverUrl && (
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xs border border-[#DCC3A3] dark:border-[#4A3226]">
                          <SafeImage
                            src={series.coverUrl}
                            alt={series.name}
                            fallbackTitle={series.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="h-4 w-4 shrink-0 text-[#713D16] dark:text-[#AC7D55]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-[#713D16] dark:text-[#AC7D55]" />
                          )}
                          <h4 className="truncate font-pixel text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                            {series.name}
                          </h4>
                          <span className="shrink-0 font-mono-tabular text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                            ({items.length})
                          </span>
                        </div>
                        {series.description && (
                          <p className="mt-0.5 truncate pl-5 text-xs text-[#302019]/75 dark:text-[#DCC3A3]/75">
                            {series.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="mt-3 grid grid-cols-1 gap-3 border-t border-dashed border-[#DCC3A3] pt-3 md:grid-cols-2 dark:border-[#4A3226]">
                      {items.map((w) => renderMenuRow(w, sortMode === 'work_updated'))}
                    </div>
                  )}
                </div>
              );
            })}

            {signatureGroups.uncategorized.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {signatureGroups.uncategorized.map((w) =>
                  renderMenuRow(w, sortMode === 'work_updated')
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 02. NEW & SEASONAL MENU (Sorted by Release Date Desc) */}
      {canShowSeasonal && (tab === 'all' || tab === 'seasonal') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#566B50] dark:text-[#96B78B]" />
              <h3 className="font-pixel text-sm font-bold text-[#566B50] dark:text-[#96B78B]">
                02. SEASONAL MENU · 신작 및 시즌 블렌드 (최신 출시순)
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {seasonalWorks.length}종
            </span>
          </div>
          {seasonalWorks.length === 0 ? (
            <p className="rounded-sm border border-dashed border-[#DCC3A3] p-4 text-center text-xs text-[#302019]/70 dark:border-[#4A3226] dark:text-[#DCC3A3]/70">
              현재 시즌 메뉴로 노출 중인 작품이 없습니다.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {seasonalWorks.map((w) => renderMenuRow(w, false))}
            </div>
          )}
        </section>
      )}

      {/* 03. BARISTA PICK (Featured Works Sorted by Work Updated At Desc) */}
      {canShowMenu && (tab === 'all' || tab === 'barista_pick') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 text-[#AC7D55]" />
              <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                03. BARISTA PICK · 오너 추천 작품 (작품 업데이트순)
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {baristaPickWorks.length}종
            </span>
          </div>
          {baristaPickWorks.length === 0 ? (
            <p className="rounded-sm border border-dashed border-[#DCC3A3] p-4 text-center text-xs text-[#302019]/70 dark:border-[#4A3226] dark:text-[#DCC3A3]/70">
              현재 바리스타 추천으로 등록된 작품이 없습니다.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {baristaPickWorks.map((w) => renderMenuRow(w, true))}
            </div>
          )}
        </section>
      )}

      {/* 04. SINGLE ORIGIN */}
      {canShowMenu && tab === 'all' && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
              04. SINGLE ORIGIN · 단독 캐릭터 및 단편
            </h3>
            <span className="font-mono-tabular text-xs text-[#302019]/70 dark:text-[#DCC3A3]/70">
              {singleWorks.length}종
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {singleWorks.map((w) => renderMenuRow(w, sortMode === 'work_updated'))}
          </div>
        </section>
      )}

      {/* 05. COMING SOON */}
      {canShowRoasting && (tab === 'all' || tab === 'upcoming') && (
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCC3A3] pb-2 dark:border-[#4A3226]">
            <div className="flex items-center gap-2">
              <PixelCoffeeBeans src={assets.objRoaster?.src} className="h-6 w-6" />
              <h3 className="font-pixel text-sm font-bold text-[#713D16] dark:text-[#AC7D55]">
                05. COMING SOON · 로스팅 중인 예정작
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
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            {roasting.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-sm border border-dashed border-[#AC7D55] bg-[#F3E6D0] p-4 sm:p-5 dark:border-[#6A4835] dark:bg-[#1B110C]"
              >
                <div>
                  <div className="flex items-center justify-between font-mono-tabular text-[11px] text-[#713D16] dark:text-[#AC7D55]">
                    <span>{item.code}</span>
                    <span>{item.stage}</span>
                  </div>
                  <h4 className="mt-1 text-sm font-bold text-[#302019] dark:text-[#F8EEDD]">
                    {item.workingTitle}
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#566B50] dark:text-[#96B78B]">
                    {item.genre}
                  </p>
                  <div className="mt-2.5">
                    <CollapsibleMarkdownPreview
                      content={item.previewNote}
                      controlsId={`menu-roasting-note-${item.id}`}
                      className="text-xs leading-relaxed text-[#302019]/80 dark:text-[#DCC3A3]/80"
                      fadeClassName="from-[#F3E6D0] via-[#F3E6D0]/85 dark:from-[#1B110C] dark:via-[#1B110C]/85"
                      collapsedMaxHeightClassName="max-h-[104px]"
                      overflowThresholdPx={116}
                    />
                  </div>
                </div>
                <div className="mt-3 border-t border-[#DCC3A3] pt-2 dark:border-[#4A3226]">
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
