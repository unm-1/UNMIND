import React, {useMemo} from 'react';
import type {
  AdminDefaultTimePreset,
  CafeDecorPlacement,
  SeasonType,
  TimeOfDay,
  WorkItem,
} from '../../../types/cafe';
import {doesDecorMatchTimeAndSeason} from '../../../utils/pixelCollection';

interface CafeDecorLayerProps {
  scene: 'exterior' | 'interior';
  decors: CafeDecorPlacement[];
  works?: WorkItem[];
  timeOfDay: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  season: SeasonType;
  activeEventTag?: string;
  onSelectDecorWork?: (payload: {decor: CafeDecorPlacement; work: WorkItem}) => void;
  onHoverTip?: (tip: string | null) => void;
}

/**
 * Layer 2.2: Public Café Decor Placement Layer
 * - Renders only visible (`isVisible !== false`) decor placements matching active scene, timeSlot, season, and event rules.
 * - Unlinked decor stays strictly non-interactive (`pointer-events-none`) so café furniture hitboxes, doors, guests, and Mouse Barista stay clickable.
 * - Decor linked to a public work (directly via `workId` or via `pairingMenuId`) becomes clickable to open a compact work-detail card.
 */
export const CafeDecorLayer: React.FC<CafeDecorLayerProps> = ({
  scene,
  decors,
  works = [],
  timeOfDay,
  timePreset,
  season,
  activeEventTag,
  onSelectDecorWork,
  onHoverTip,
}) => {
  const publicWorksById = useMemo(() => {
    const map = new Map<string, WorkItem>();
    works.forEach((w) => {
      if (w.isPublic !== false) {
        map.set(w.id, w);
      }
    });
    return map;
  }, [works]);

  const firstPublicWorkByPairingId = useMemo(() => {
    const map = new Map<string, WorkItem>();
    works.forEach((w) => {
      if (w.isPublic === false) return;
      if (w.pairingDrinkMode === 'catalog' && w.pairingDrinkId && !map.has(w.pairingDrinkId)) {
        map.set(w.pairingDrinkId, w);
      }
      if (w.pairingDessertMode === 'catalog' && w.pairingDessertId && !map.has(w.pairingDessertId)) {
        map.set(w.pairingDessertId, w);
      }
    });
    return map;
  }, [works]);

  const activeDecors = useMemo(() => {
    return decors
      .filter((d) => {
        if (d.isVisible === false || !d.imageUrl) return false;
        if (d.scene !== scene) return false;
        return doesDecorMatchTimeAndSeason(
          d,
          timePreset,
          timeOfDay,
          season,
          activeEventTag
        );
      })
      .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);
  }, [decors, scene, timePreset, timeOfDay, season, activeEventTag]);

  if (activeDecors.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
      {activeDecors.map((decor) => {
        const widthPct = Math.round(6.8 * decor.scale * 100) / 100;
        const linkedWork =
          (decor.workId ? publicWorksById.get(decor.workId) : undefined) ??
          (decor.pairingMenuId ? firstPublicWorkByPairingId.get(decor.pairingMenuId) : undefined);
        const isInteractive = Boolean(linkedWork && onSelectDecorWork);

        if (!isInteractive || !linkedWork) {
          return (
            <div
              key={decor.id}
              aria-hidden="true"
              style={{
                left: `${decor.x}%`,
                top: `${decor.y}%`,
                width: `${widthPct}%`,
                zIndex: decor.layerOrder,
              }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full select-none"
            >
              <img
                src={decor.imageUrl}
                alt={decor.name}
                draggable={false}
                loading="lazy"
                referrerPolicy="no-referrer"
                style={{
                  transform: decor.flipX ? 'scaleX(-1)' : undefined,
                }}
                className="pixel-art pointer-events-none h-auto w-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.35)]"
              />
            </div>
          );
        }

        return (
          <div
            key={decor.id}
            style={{
              left: `${decor.x}%`,
              top: `${decor.y}%`,
              width: `${widthPct}%`,
              zIndex: decor.layerOrder,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full select-none"
          >
            <button
              type="button"
              onClick={() => onSelectDecorWork?.({decor, work: linkedWork})}
              onMouseEnter={() =>
                onHoverTip?.(`${decor.name} · 클릭해 "${linkedWork.title}" 작품 보기`)
              }
              onMouseLeave={() => onHoverTip?.(null)}
              aria-label={`${decor.name} — ${linkedWork.title} 작품 상세 열기`}
              className="group pointer-events-auto relative flex w-full cursor-pointer flex-col items-center border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5DFA4]"
            >
              <span className="mb-0.5 hidden w-max whitespace-nowrap rounded-xs border border-[#AC7D55]/85 bg-[#2B1B14]/90 px-1.5 py-0.5 font-pixel text-[10px] text-[#F5DFA4] opacity-0 shadow transition-opacity group-hover:opacity-100 md:inline-block">
                {decor.name}
              </span>
              <img
                src={decor.imageUrl}
                alt={decor.name}
                draggable={false}
                loading="lazy"
                referrerPolicy="no-referrer"
                style={{
                  transform: decor.flipX ? 'scaleX(-1)' : undefined,
                }}
                className="pixel-art pointer-events-none h-auto w-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.4)] transition-transform duration-150 group-hover:scale-105"
              />
            </button>
          </div>
        );
      })}
    </div>
  );
};
