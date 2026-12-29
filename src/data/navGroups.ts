import type {NavDirectoryItem, PageId} from '../types/cafe';

export type NavGroupId = 'menu' | 'note' | 'lounge' | 'about';

export interface NavGroupDefinition {
  id: NavGroupId;
  enLabel: string;
  koLabel: string;
  label: string;
  pages: readonly PageId[];
  shortPageLabels: Partial<Record<PageId, string>>;
  modalTabLabels: Partial<Record<PageId, string>>;
}

/**
 * Single source of truth for visitor-facing café navigation groups.
 * Group order is intentionally fixed; order inside each group follows admin `order`.
 */
export const NAV_GROUPS: readonly NavGroupDefinition[] = [
  {
    id: 'menu',
    enLabel: 'MENU',
    koLabel: '작품',
    label: 'MENU · 작품',
    pages: ['menu', 'signature', 'seasonal', 'roasting'],
    shortPageLabels: {
      menu: '메뉴판',
      signature: '대표작',
      seasonal: '신작',
      roasting: '예정작',
    },
    modalTabLabels: {
      menu: '작품 메뉴판',
      signature: '작품 메뉴판',
      seasonal: '작품 메뉴판',
      roasting: '예정작',
    },
  },
  {
    id: 'note',
    enLabel: 'NOTE',
    koLabel: '기록',
    label: 'NOTE · 기록',
    pages: ['note', 'receipt', 'scrapbook'],
    shortPageLabels: {
      note: '제작 일지',
      receipt: '업데이트',
      scrapbook: '스크랩북',
    },
    modalTabLabels: {
      note: '제작 일지',
      receipt: '업데이트 영수증',
      scrapbook: '스크랩북',
    },
  },
  {
    id: 'lounge',
    enLabel: 'LOUNGE',
    koLabel: '소통',
    label: 'LOUNGE · 소통',
    pages: ['notice', 'letter', 'radio'],
    shortPageLabels: {
      notice: '공지',
      letter: '우편함',
      radio: '라디오',
    },
    modalTabLabels: {
      notice: '공지 게시판',
      letter: '익명 우편함',
      radio: '카페 라디오',
    },
  },
  {
    id: 'about',
    enLabel: 'ABOUT',
    koLabel: '소개',
    label: 'ABOUT · 소개',
    pages: ['about'],
    shortPageLabels: {
      about: '소개 · FAQ',
    },
    modalTabLabels: {
      about: '소개 · FAQ',
    },
  },
] as const;

export interface ResolvedNavGroup {
  id: NavGroupId;
  enLabel: string;
  koLabel: string;
  label: string;
  pages: readonly PageId[];
  visibleItems: NavDirectoryItem[];
  firstVisiblePage: PageId;
  summaryLine: string;
}

export interface ModalGroupTab {
  id: string;
  label: string;
  targetPage: PageId;
  active: boolean;
}

const MENU_BOARD_PAGE_IDS: readonly PageId[] = ['menu', 'signature', 'seasonal'];

function getItemOrder(item: NavDirectoryItem | undefined, fallback: number): number {
  if (!item) return fallback;
  const num = Number(item.order);
  return Number.isFinite(num) ? num : fallback;
}

export function findNavGroupByPage(
  page: PageId | null | undefined
): NavGroupDefinition | undefined {
  if (!page) return undefined;
  return NAV_GROUPS.find((group) => group.pages.includes(page));
}

/**
 * Resolves visible navigation groups in fixed NAV_GROUPS order.
 * Items inside each group are sorted by admin `order`, and empty groups are omitted.
 */
export function getVisibleNavGroups(directory: NavDirectoryItem[]): ResolvedNavGroup[] {
  const byId = new Map<PageId, {item: NavDirectoryItem; index: number}>();
  directory.forEach((item, index) => {
    byId.set(item.id, {item, index});
  });

  const resolved: ResolvedNavGroup[] = [];

  for (const group of NAV_GROUPS) {
    const visibleItems = group.pages
      .map((pageId, defaultIdx) => ({entry: byId.get(pageId), defaultIdx}))
      .filter(
        (row): row is {entry: {item: NavDirectoryItem; index: number}; defaultIdx: number} =>
          Boolean(row.entry && row.entry.item.visible !== false)
      )
      .sort((a, b) => {
        const orderA = getItemOrder(a.entry.item, a.entry.index + 1);
        const orderB = getItemOrder(b.entry.item, b.entry.index + 1);
        return orderA - orderB || a.defaultIdx - b.defaultIdx;
      })
      .map((row) => row.entry.item);

    if (visibleItems.length === 0) continue;

    const summaryLine = visibleItems
      .map((item) => group.shortPageLabels[item.id] ?? item.koLabel)
      .join(' · ');

    resolved.push({
      id: group.id,
      enLabel: group.enLabel,
      koLabel: group.koLabel,
      label: group.label,
      pages: group.pages,
      visibleItems,
      firstVisiblePage: visibleItems[0].id,
      summaryLine,
    });
  }

  return resolved;
}

/**
 * Builds popup header tabs for the group containing `activePage`.
 * - MENU group collapses `menu` / `signature` / `seasonal` into a single "작품 메뉴판" tab
 *   plus "예정작" (`roasting`), respecting admin `order` between the two.
 * - Returns an empty array when fewer than 2 tabs are visible so the tab bar hides automatically.
 */
export function getModalTabsForPage(
  activePage: PageId | null,
  directory: NavDirectoryItem[]
): ModalGroupTab[] {
  if (!activePage) return [];
  const groupDef = findNavGroupByPage(activePage);
  if (!groupDef) return [];

  const resolvedGroup = getVisibleNavGroups(directory).find((g) => g.id === groupDef.id);
  if (!resolvedGroup) return [];

  if (groupDef.id === 'menu') {
    const orderById = new Map<PageId, number>();
    directory.forEach((item, index) => {
      orderById.set(item.id, getItemOrder(item, index + 1));
    });

    const visibleMenuBoardPages = resolvedGroup.visibleItems.filter((item) =>
      MENU_BOARD_PAGE_IDS.includes(item.id)
    );
    const roastingItem = resolvedGroup.visibleItems.find((item) => item.id === 'roasting');

    const menuTabs: Array<{order: number; defaultIdx: number; tab: ModalGroupTab}> = [];

    if (visibleMenuBoardPages.length > 0) {
      const targetMenuPage = visibleMenuBoardPages[0].id;
      const minMenuOrder = Math.min(
        ...visibleMenuBoardPages.map((item) => orderById.get(item.id) ?? 999)
      );
      menuTabs.push({
        order: minMenuOrder,
        defaultIdx: 0,
        tab: {
          id: 'menu-board',
          label: '작품 메뉴판',
          targetPage: targetMenuPage,
          active: MENU_BOARD_PAGE_IDS.includes(activePage),
        },
      });
    }

    if (roastingItem) {
      menuTabs.push({
        order: orderById.get('roasting') ?? 999,
        defaultIdx: 1,
        tab: {
          id: 'roasting',
          label: '예정작',
          targetPage: 'roasting',
          active: activePage === 'roasting',
        },
      });
    }

    if (menuTabs.length <= 1) return [];
    return menuTabs
      .sort((a, b) => a.order - b.order || a.defaultIdx - b.defaultIdx)
      .map((entry) => entry.tab);
  }

  if (resolvedGroup.visibleItems.length <= 1) return [];

  return resolvedGroup.visibleItems.map((item) => ({
    id: item.id,
    label: groupDef.modalTabLabels[item.id] ?? item.koLabel,
    targetPage: item.id,
    active: activePage === item.id,
  }));
}
