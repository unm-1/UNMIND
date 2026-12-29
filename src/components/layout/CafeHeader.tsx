import React, {useMemo, useState} from 'react';
import {Menu, X} from 'lucide-react';
import {findNavGroupByPage, getVisibleNavGroups} from '../../data/navGroups';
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

export const CafeHeader: React.FC<CafeHeaderProps> = ({
  brand,
  logoAsset,
  activeModalPage,
  directory,
  onSelectPage,
  onOpenAdmin,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navGroups = useMemo(() => getVisibleNavGroups(directory), [directory]);

  const staffItem = useMemo(
    () => directory.find((item) => item.id === 'staff' && item.visible !== false),
    [directory]
  );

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
  const activeGroupId = findNavGroupByPage(activeModalPage)?.id;

  return (
    <header className="relative z-30 shrink-0 border-b border-[#DCC3A3] bg-[#F8EEDD] dark:border-[#4A3226] dark:bg-[#1E130E]">
      <div className="mx-auto flex max-w-[1260px] items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:gap-6">
        {/* Zone 1: Circular Mouse Emblem + Two-line stacked brand wordmark (UNMIND / COFFEE) */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex shrink-0 items-center gap-2.5 text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[#713D16] lg:gap-3"
          aria-label={`${brand.brandName} 메인 카페로 돌아가기`}
        >
          <BrandLogoEmblem src={logoAsset?.src} sizeClass="h-11 w-11 lg:h-12 lg:w-12" />
          <span className="flex flex-col items-start leading-[0.95]">
            <span className="whitespace-nowrap font-pixel text-base font-bold tracking-wider text-[#302019] dark:text-[#F8EEDD]">
              {brand.logoLineOne}
            </span>
            <span className="whitespace-nowrap font-pixel text-sm font-semibold tracking-[0.16em] text-[#713D16] dark:text-[#AC7D55]">
              {brand.logoLineTwo}
            </span>
          </span>
        </button>

        {/* Zone 2: 4 fixed visitor navigation groups (empty groups hidden) */}
        <nav className="hidden items-center gap-5 lg:flex xl:gap-7" aria-label="카페 빠른 이동">
          {navGroups.map((group) => {
            const isActive = activeGroupId === group.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => handleSelect(group.firstVisiblePage)}
                className={`shrink-0 border-b-2 py-1 font-pixel text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#713D16] ${
                  isActive
                    ? 'border-[#713D16] text-[#713D16] dark:border-[#AC7D55] dark:text-[#F8EEDD]'
                    : 'border-transparent text-[#302019]/75 hover:border-[#AC7D55] hover:text-[#302019] dark:text-[#DCC3A3]/80 dark:hover:text-[#F8EEDD]'
                }`}
              >
                {group.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action (STAFF ONLY -> /admin) + mobile drawer trigger */}
        <div className="flex shrink-0 items-center gap-3">
          {staffItem && (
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

      {/* Mobile / Tablet Drawer: Grouped headings + visible sub-pages in admin order */}
      {mobileOpen && (
        <div className="absolute inset-x-0 top-full z-40 max-h-[75dvh] overflow-y-auto border-b border-[#DCC3A3] bg-[#F3E6D0] px-4 py-4 shadow-xl lg:hidden dark:border-[#4A3226] dark:bg-[#241711]">
          <div className="space-y-4">
            {navGroups.map((group) => (
              <div key={group.id}>
                <p className="mb-1.5 px-1 font-pixel text-[11px] font-bold tracking-wider text-[#713D16] dark:text-[#AC7D55]">
                  {group.label}
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {group.visibleItems.map((item) => {
                    const isActive = currentPage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-sm border px-3.5 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                            : 'border-[#DCC3A3] bg-[#F8EEDD] text-[#302019] hover:border-[#AC7D55] dark:border-[#4A3226] dark:bg-[#1E130E] dark:text-[#F8EEDD]'
                        }`}
                      >
                        <span className="truncate font-pixel text-xs font-semibold">
                          {item.enLabel}
                        </span>
                        <span className="shrink-0 text-xs opacity-85">{item.koLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {staffItem && (
              <div className="border-t border-[#DCC3A3] pt-3 dark:border-[#4A3226]">
                <button
                  type="button"
                  onClick={() => handleSelect('staff')}
                  className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-sm border px-3.5 py-2 text-left transition-colors ${
                    currentPage === 'staff'
                      ? 'border-[#302019] bg-[#302019] text-[#F8EEDD] dark:border-[#AC7D55] dark:bg-[#AC7D55] dark:text-[#1A100C]'
                      : 'border-[#713D16] bg-[#713D16] text-[#F8EEDD] hover:bg-[#5A2F10] dark:border-[#4A3226] dark:bg-[#4A3226] dark:text-[#F8EEDD]'
                  }`}
                >
                  <span className="truncate font-pixel text-xs font-semibold">
                    {staffItem.enLabel}
                  </span>
                  <span className="shrink-0 text-xs opacity-90">{staffItem.koLabel}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
