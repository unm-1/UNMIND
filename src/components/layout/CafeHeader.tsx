import React, {useMemo, useState} from 'react';
import {Menu, X} from 'lucide-react';
import type {AssetSlot, NavDirectoryItem, PageId, SiteBrandConfig} from '../../types/cafe';
import {BrandLogoEmblem} from '../common/BrandLogoEmblem';

interface CafeHeaderProps {
  brand: SiteBrandConfig;
  logoAsset?: AssetSlot;
  activeModalPage: PageId | null;
  directory: NavDirectoryItem[];
  onSelectPage: (page: PageId) => void;
  onOpenAdmin?: () => void;
}

const PRIMARY_NAV: Array<{id: PageId; label: string; matches: PageId[]}> = [
  {id: 'home', label: 'CAFÉ FLOOR', matches: ['home']},
  {id: 'menu', label: 'MENU BOARD', matches: ['menu', 'signature', 'seasonal']},
  {id: 'roasting', label: 'ROASTING', matches: ['roasting']},
  {id: 'note', label: 'NOTE · RECEIPT', matches: ['note', 'receipt']},
  {id: 'scrapbook', label: 'SCRAPBOOK', matches: ['scrapbook']},
  {id: 'notice', label: 'LOUNGE · ABOUT', matches: ['notice', 'letter', 'radio', 'about']},
];

export const CafeHeader: React.FC<CafeHeaderProps> = ({
  brand,
  logoAsset,
  activeModalPage,
  directory,
  onSelectPage,
  onOpenAdmin,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleDirectory = useMemo(
    () =>
      [...directory]
        .filter((item) => item.visible !== false)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [directory]
  );

  const visibleIds = useMemo(() => new Set(visibleDirectory.map((d) => d.id)), [visibleDirectory]);

  const orderById = useMemo(() => {
    const map = new Map<PageId, number>();
    directory.forEach((d, idx) => {
      map.set(d.id, Number.isFinite(Number(d.order)) ? Number(d.order) : idx + 1);
    });
    return map;
  }, [directory]);

  const orderedPrimaryNav = useMemo(() => {
    return PRIMARY_NAV.filter((nav) => nav.matches.some((m) => visibleIds.has(m))).sort(
      (a, b) => {
        const minA = Math.min(
          ...a.matches.filter((m) => visibleIds.has(m)).map((m) => orderById.get(m) ?? 999)
        );
        const minB = Math.min(
          ...b.matches.filter((m) => visibleIds.has(m)).map((m) => orderById.get(m) ?? 999)
        );
        return minA - minB;
      }
    );
  }, [visibleIds, orderById]);

  const handleSelect = (page: PageId) => {
    if (page === 'staff' && onOpenAdmin) {
      setMobileOpen(false);
      onOpenAdmin();
      return;
    }
    onSelectPage(page);
    setMobileOpen(false);
  };

  const currentPage: PageId = activeModalPage ?? 'home';

  return (
    <header className="relative z-30 shrink-0 border-b border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1E130E]">
      <div className="mx-auto flex max-w-[1260px] items-center justify-between gap-8 px-4 py-2.5 sm:px-6">
        {/* Zone 1: Circular Mouse Emblem + Two-line stacked brand wordmark (UNMIND / COFFEE) */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex shrink-0 items-center gap-2.5 text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[#713D16]"
          aria-label={`${brand.brandName} 메인 카페로 돌아가기`}
        >
          <BrandLogoEmblem src={logoAsset?.src} sizeClass="h-9 w-9" />
          <span className="flex flex-col items-start leading-[0.95]">
            <span className="whitespace-nowrap font-pixel text-base font-bold tracking-wider text-[#302019] dark:text-[#F8EEDD]">
              {brand.logoLineOne}
            </span>
            <span className="whitespace-nowrap font-pixel text-sm font-semibold tracking-[0.16em] text-[#713D16] dark:text-[#AC7D55]">
              {brand.logoLineTwo}
            </span>
          </span>
        </button>

        {/* Zone 2: Concise single-line text nav links respecting admin visibility & order */}
        <nav className="hidden items-center gap-4 xl:gap-6 lg:flex" aria-label="카페 빠른 이동">
          {orderedPrimaryNav.map((item) => {
            const isActive = item.matches.includes(currentPage);
            const firstVisibleTarget =
              item.id === 'home'
                ? 'home'
                : (item.matches.find((m) => visibleIds.has(m)) ?? item.id);
            const targetMenuTab =
              firstVisibleTarget === 'menu'
                ? visibleIds.has('menu')
                  ? 'menu'
                  : visibleIds.has('signature')
                    ? 'signature'
                    : 'seasonal'
                : firstVisibleTarget;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(targetMenuTab)}
                className={`shrink-0 border-b-2 py-1 font-pixel text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#713D16] ${
                  isActive
                    ? 'border-[#713D16] text-[#713D16] dark:border-[#AC7D55] dark:text-[#F8EEDD]'
                    : 'border-transparent text-[#302019]/75 hover:border-[#AC7D55] hover:text-[#302019] dark:text-[#DCC3A3]/80 dark:hover:text-[#F8EEDD]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action (STAFF ONLY -> /admin) + mobile drawer trigger */}
        <div className="flex shrink-0 items-center gap-3">
          {visibleIds.has('staff') && (
            <button
              type="button"
              onClick={() => handleSelect('staff')}
              className={`hidden shrink-0 rounded-sm px-3.5 py-2 font-pixel text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#713D16] sm:inline-flex ${
                currentPage === 'staff'
                  ? 'bg-[#302019] text-[#F8EEDD] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                  : 'bg-[#713D16] text-[#F8EEDD] hover:bg-[#5A2F10] dark:bg-[#4A3226] dark:text-[#F8EEDD] dark:hover:bg-[#5E4132]'
              }`}
            >
              STAFF ONLY
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#DCC3A3] text-[#302019] lg:hidden dark:border-[#4A3226] dark:text-[#F8EEDD]"
            aria-label={mobileOpen ? '메뉴 닫기' : '전체 카페 메뉴 열기'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Drawer: Respects Admin menu order and visibility */}
      {mobileOpen && (
        <div className="absolute inset-x-0 top-full z-40 border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-4 shadow-xl lg:hidden dark:border-[#4A3226] dark:bg-[#241711]">
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {visibleDirectory.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex items-center justify-between gap-2 rounded-sm border px-3.5 py-2.5 text-left transition-colors ${
                    isActive
                      ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                      : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#1E130E] dark:text-[#F8EEDD]'
                  }`}
                >
                  <span className="truncate font-pixel text-xs font-semibold">{item.enLabel}</span>
                  <span className="shrink-0 text-xs opacity-85">{item.koLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
