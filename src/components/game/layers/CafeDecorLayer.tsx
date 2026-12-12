import React, {useMemo} from 'react';
import type {
  AdminDefaultTimePreset,
  CafeDecorPlacement,
  SeasonType,
  TimeOfDay,
} from '../../../types/cafe';
import {doesDecorMatchTimeAndSeason} from '../../../utils/pixelCollection';

interface CafeDecorLayerProps {
  scene: 'exterior' | 'interior';
  decors: CafeDecorPlacement[];
  timeOfDay: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  season: SeasonType;
  activeEventTag?: string;
}

/**
 * Layer 2.2: Public Café Decor Placement Layer
 * - Renders only visible (`isVisible !== false`) decor placements matching active scene, timeSlot, season, and event rules.
 * - Strictly non-interactive (`pointer-events-none`) so café furniture hitboxes, doors, guests, and Mouse Barista stay clickable.
 * - Supports transparent PNG, animated GIF, and WebP with crisp pixel-art rendering and zero Firestore writes.
 */
export const CafeDecorLayer: React.FC<CafeDecorLayerProps> = ({
  scene,
  decors,
  timeOfDay,
  timePreset,
  season,
  activeEventTag,
}) => {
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
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden"
    >
      {activeDecors.map((decor) => {
        const widthPct = Math.round(6.8 * decor.scale * 100) / 100;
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
      })}
    </div>
  );
};
