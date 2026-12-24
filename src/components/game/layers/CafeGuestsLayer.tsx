import React, {useEffect, useMemo, useRef, useState} from 'react';
import {X} from 'lucide-react';
import {playCuteStepPop} from '../../../services/soundEffects';
import type {
  AdminDefaultTimePreset,
  CafeGuestCharacter,
  TimeOfDay,
} from '../../../types/cafe';
import {
  clampGuestCoordinates,
  doesGuestMatchScene,
  doesGuestMatchTimeSlot,
  evaluateGuestRandomSpawn,
  GUEST_COORD_BOUNDS,
} from '../../../utils/cafeGuests';

function getVisitorPosKey(guestId: string, scene: 'exterior' | 'interior'): string {
  return scene === 'exterior' ? `ext:${guestId}` : guestId;
}

const VISITOR_GUEST_POS_STORAGE_KEY = 'unmind_visitor_guest_pos_v1';

interface VisitorGuestPosOverride {
  x: number;
  y: number;
  facing?: 'left' | 'right';
}

export interface GuestDialogueOverlayPayload {
  guest: CafeGuestCharacter;
  text: string;
  hasMultipleLines: boolean;
  onNext: () => void;
  onClose: () => void;
}

interface CafeGuestsLayerProps {
  scene: 'exterior' | 'interior';
  stageRef: React.RefObject<HTMLDivElement | null>;
  guests: CafeGuestCharacter[];
  guestDragEnabled: boolean;
  timeOfDay: TimeOfDay;
  timePreset?: AdminDefaultTimePreset;
  animationsEnabled?: boolean;
  renderInlineBubble?: boolean;
  onBubbleChange?: (payload: GuestDialogueOverlayPayload | null) => void;
  onHoverTip: (tip: string | null) => void;
}

interface ActiveBubbleState {
  guestId: string;
  text: string;
  lineIndex: number;
}

function readVisitorGuestOverrides(): Record<string, VisitorGuestPosOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VISITOR_GUEST_POS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, VisitorGuestPosOverride> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const obj = val as Record<string, unknown>;
      const x = Number(obj.x);
      const y = Number(obj.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const clamped = clampGuestCoordinates(x, y);
      clean[id] = {
        x: clamped.x,
        y: clamped.y,
        facing: obj.facing === 'left' || obj.facing === 'right' ? obj.facing : undefined,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

function writeVisitorGuestOverrides(next: Record<string, VisitorGuestPosOverride>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VISITOR_GUEST_POS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota / private mode errors
  }
}

/**
 * Layer 2.5: Interactive Café Guests Layer
 * - Renders only visible guests matching active café time-of-day & random spawn roll
 * - Supports click/tap random dialogue speech bubbles with auto-close timer
 * - Supports visitor-local dragging (stored in React state + localStorage only; never writes Firestore)
 * - Supports gentle bounded autonomous movement when movementEnabled is true
 */
export const CafeGuestsLayer: React.FC<CafeGuestsLayerProps> = ({
  scene,
  stageRef,
  guests,
  guestDragEnabled,
  timeOfDay,
  timePreset,
  animationsEnabled = true,
  renderInlineBubble = true,
  onBubbleChange,
  onHoverTip,
}) => {
  // Stable per-visit random rolls for isRandomSpawn guests
  const [sessionRolls] = useState<Record<string, number>>(() => {
    const rolls: Record<string, number> = {};
    guests.forEach((g) => {
      rolls[g.id] = Math.random();
    });
    return rolls;
  });

  // Dynamically seed roll if a newly created guest ID appears
  const resolvedRolls = useMemo(() => {
    const map = {...sessionRolls};
    guests.forEach((g) => {
      if (map[g.id] === undefined) {
        map[g.id] = Math.random();
      }
    });
    return map;
  }, [guests, sessionRolls]);

  // Visitor local-only position overrides (never persisted to Firestore)
  const [visitorPositions, setVisitorPositions] = useState<
    Record<string, VisitorGuestPosOverride>
  >(() => readVisitorGuestOverrides());

  // Autonomous patrol offsets per guestId
  const [patrolPositions, setPatrolPositions] = useState<
    Record<string, {x: number; y: number; facing: 'left' | 'right'}>
  >({});

  const [hoveredGuestId, setHoveredGuestId] = useState<string | null>(null);
  const [draggingGuestId, setDraggingGuestId] = useState<string | null>(null);
  const [activeBubble, setActiveBubble] = useState<ActiveBubbleState | null>(null);

  const dragMetaRef = useRef<{
    active: boolean;
    guest: CafeGuestCharacter;
    posKey: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPosX: number;
    startPosY: number;
    lastPosX: number;
    facing: 'left' | 'right';
    moved: boolean;
  } | null>(null);

  const visibleGuests = useMemo(() => {
    return guests
      .filter((g) => {
        if (g.isVisible === false || !g.imageUrl) return false;
        if (!doesGuestMatchScene(g.scene, scene)) return false;
        if (!doesGuestMatchTimeSlot(g.timeSlot, timePreset, timeOfDay)) return false;
        return evaluateGuestRandomSpawn(g, resolvedRolls);
      })
      .sort((a, b) => a.layerOrder - b.layerOrder || a.sortOrder - b.sortOrder);
  }, [guests, scene, timePreset, timeOfDay, resolvedRolls]);

  // Close speech bubble if active guest disappears (e.g. time slot changed)
  useEffect(() => {
    if (!activeBubble) return;
    if (!visibleGuests.some((g) => g.id === activeBubble.guestId)) {
      setActiveBubble(null);
    }
  }, [visibleGuests, activeBubble]);

  // Auto-close speech bubble after 6s (longer so mobile users can read comfortably)
  useEffect(() => {
    if (!activeBubble) return;
    const timer = window.setTimeout(() => {
      setActiveBubble(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [activeBubble]);

  // Notify parent container so zoomed/mobile/explore views render an unclipped 1x overlay
  useEffect(() => {
    if (!onBubbleChange) return;
    if (!activeBubble) {
      onBubbleChange(null);
      return;
    }
    const guest = visibleGuests.find((g) => g.id === activeBubble.guestId);
    if (!guest) {
      onBubbleChange(null);
      return;
    }
    onBubbleChange({
      guest,
      text: activeBubble.text,
      hasMultipleLines: guest.dialogues.length >= 2,
      onNext: () => {
        const pool = guest.dialogues;
        if (!Array.isArray(pool) || pool.length === 0) return;
        setActiveBubble((prev) => {
          const curIdx = prev?.guestId === guest.id ? prev.lineIndex : -1;
          const nextIdx =
            pool.length >= 2 ? (curIdx + 1) % pool.length : 0;
          return {
            guestId: guest.id,
            text: pool[nextIdx],
            lineIndex: nextIdx,
          };
        });
      },
      onClose: () => setActiveBubble(null),
    });
  }, [activeBubble, visibleGuests, onBubbleChange]);

  useEffect(() => {
    return () => {
      onBubbleChange?.(null);
    };
  }, [onBubbleChange]);

  // Gentle bounded autonomous patrol for movementEnabled guests
  useEffect(() => {
    if (!animationsEnabled) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const movingGuests = visibleGuests.filter((g) => g.movementEnabled && g.moveRange > 0);
    if (movingGuests.length === 0) return;

    const timer = window.setInterval(() => {
      setPatrolPositions((prev) => {
        const next = {...prev};
        let changed = false;

        for (const g of movingGuests) {
          const posKey = getVisitorPosKey(g.id, scene);
          // Pause patrol for guest currently hovered, dragged, spoken to, or manually relocated
          if (
            hoveredGuestId === g.id ||
            draggingGuestId === g.id ||
            activeBubble?.guestId === g.id ||
            visitorPositions[posKey]
          ) {
            continue;
          }

          const current = prev[posKey] ?? {
            x: g.defaultX,
            y: g.defaultY,
            facing: g.flipX ? 'left' : 'right',
          };
          const rangeX = Math.max(1, Math.min(35, g.moveRange));
          const rangeY = Math.min(6, rangeX * 0.35);

          const offsetX = (Math.random() * 2 - 1) * rangeX;
          const offsetY = (Math.random() * 2 - 1) * rangeY;
          const minX = Math.max(GUEST_COORD_BOUNDS.minX, g.defaultX - rangeX);
          const maxX = Math.min(GUEST_COORD_BOUNDS.maxX, g.defaultX + rangeX);
          const minY = Math.max(GUEST_COORD_BOUNDS.minY, g.defaultY - rangeY);
          const maxY = Math.min(GUEST_COORD_BOUNDS.maxY, g.defaultY + rangeY);

          const targetX = Math.max(
            minX,
            Math.min(maxX, Math.round((g.defaultX + offsetX) * 10) / 10)
          );
          const targetY = Math.max(
            minY,
            Math.min(maxY, Math.round((g.defaultY + offsetY) * 10) / 10)
          );

          const dx = targetX - current.x;
          const facing: 'left' | 'right' =
            Math.abs(dx) > 0.4 ? (dx < 0 ? 'left' : 'right') : current.facing;

          next[posKey] = {x: targetX, y: targetY, facing};
          changed = true;
        }

        return changed ? next : prev;
      });
    }, 3400);

    return () => window.clearInterval(timer);
  }, [
    scene,
    animationsEnabled,
    visibleGuests,
    hoveredGuestId,
    draggingGuestId,
    activeBubble?.guestId,
    visitorPositions,
  ]);

  const triggerGuestDialogue = (guest: CafeGuestCharacter) => {
    if (!guest.dialogueEnabled || !Array.isArray(guest.dialogues) || guest.dialogues.length === 0) {
      return;
    }
    const pool = guest.dialogues;
    let nextIdx = Math.floor(Math.random() * pool.length);
    if (pool.length >= 2 && activeBubble?.guestId === guest.id && nextIdx === activeBubble.lineIndex) {
      nextIdx = (nextIdx + 1) % pool.length;
    }
    setActiveBubble({
      guestId: guest.id,
      text: pool[nextIdx],
      lineIndex: nextIdx,
    });
  };

  // Global pointer drag & click-threshold (> 6px) listeners
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      const stageEl = stageRef.current;
      if (!meta || !meta.active || e.pointerId !== meta.pointerId || !stageEl) return;

      const dxPx = e.clientX - meta.startClientX;
      const dyPx = e.clientY - meta.startClientY;
      const dist = Math.hypot(dxPx, dyPx);

      if (guestDragEnabled && dist > 6) {
        if (!meta.moved) {
          meta.moved = true;
          setDraggingGuestId(meta.guest.id);
          setActiveBubble((prev) => (prev?.guestId === meta.guest.id ? null : prev));
        }

        const rect = stageEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const nextRawX = meta.startPosX + (dxPx / rect.width) * 100;
        const nextRawY = meta.startPosY + (dyPx / rect.height) * 100;
        const clamped = clampGuestCoordinates(nextRawX, nextRawY);
        const stepDelta = clamped.x - meta.lastPosX;
        const nextFacing: 'left' | 'right' =
          Math.abs(stepDelta) > 0.25 ? (stepDelta < 0 ? 'left' : 'right') : meta.facing;
        meta.lastPosX = clamped.x;
        meta.facing = nextFacing;

        setVisitorPositions((prev) => ({
          ...prev,
          [meta.posKey]: {
            x: clamped.x,
            y: clamped.y,
            facing: nextFacing,
          },
        }));
      }
    };

    const finishPointer = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta || !meta.active || e.pointerId !== meta.pointerId) return;
      const wasMoved = meta.moved;
      const guest = meta.guest;
      dragMetaRef.current = null;
      setDraggingGuestId(null);

      if (wasMoved) {
        playCuteStepPop();
        setVisitorPositions((curr) => {
          writeVisitorGuestOverrides(curr);
          return curr;
        });
        onHoverTip(`${guest.name}의 자리를 옮겼어요. (방문자 화면에만 임시 적용)`);
      } else {
        triggerGuestDialogue(guest);
      }
    };

    const handleMultiTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2 && dragMetaRef.current?.active) {
        dragMetaRef.current = null;
        setDraggingGuestId(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', finishPointer);
    window.addEventListener('touchstart', handleMultiTouchStart, {passive: true});
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishPointer);
      window.removeEventListener('pointercancel', finishPointer);
      window.removeEventListener('touchstart', handleMultiTouchStart);
    };
  });

  if (visibleGuests.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-23 overflow-hidden">
      {visibleGuests.map((guest) => {
        const posKey = getVisitorPosKey(guest.id, scene);
        const visitorPos = visitorPositions[posKey];
        const patrolPos = patrolPositions[posKey];
        const activeX = visitorPos?.x ?? patrolPos?.x ?? guest.defaultX;
        const activeY = visitorPos?.y ?? patrolPos?.y ?? guest.defaultY;
        const baseFacing: 'left' | 'right' = guest.flipX ? 'left' : 'right';
        const effectiveFacing = visitorPos?.facing ?? patrolPos?.facing ?? baseFacing;
        const shouldFlipImage = effectiveFacing === 'left';
        const isDragging = draggingGuestId === guest.id;
        const isBubbleOpen = activeBubble?.guestId === guest.id;
        const widthPct = Math.round(7.4 * guest.scale * 100) / 100;
        const canSpeak = guest.dialogueEnabled && guest.dialogues.length > 0;

        // Keep bubble inside horizontal bounds
        const bubbleAlignClass =
          activeX < 22
            ? 'left-0 translate-x-0'
            : activeX > 78
              ? 'right-0 translate-x-0'
              : 'left-1/2 -translate-x-1/2';

        return (
          <div
            key={guest.id}
            style={{
              left: `${activeX}%`,
              top: `${activeY}%`,
              width: `${widthPct}%`,
              zIndex: isDragging || isBubbleOpen ? 90 : guest.layerOrder,
            }}
            className={`absolute -translate-x-1/2 -translate-y-full ${
              isDragging
                ? 'transition-none'
                : animationsEnabled
                  ? 'transition-all duration-[2200ms] ease-in-out'
                  : ''
            }`}
          >
            {/* Speech Bubble (hidden inline on mobile or when zoomed/explore so unclipped 1x overlay is used instead) */}
            {renderInlineBubble && isBubbleOpen && activeBubble && (
              <div
                role="status"
                className={`pointer-events-auto absolute bottom-full mb-2 hidden w-max max-w-[240px] rounded-sm border-2 border-[#713D16] bg-[#FBF5EA]/96 px-2.5 py-2 text-left text-[#302019] shadow-lg md:block dark:border-[#AC7D55] dark:bg-[#241711]/96 dark:text-[#F8EEDD] ${bubbleAlignClass}`}
              >
                <div className="mb-0.5 flex items-center justify-between gap-2 border-b border-dashed border-[#DCC3A3] pb-0.5 dark:border-[#4A3226]">
                  <span className="truncate font-pixel text-[10px] font-bold text-[#713D16] dark:text-[#AC7D55]">
                    {guest.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveBubble(null);
                    }}
                    aria-label="말풍선 닫기"
                    className="rounded-xs p-0.5 opacity-70 hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <p className="text-[11px] leading-snug break-keep">{activeBubble.text}</p>
              </div>
            )}

            <button
              type="button"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                e.stopPropagation();
                dragMetaRef.current = {
                  active: true,
                  guest,
                  posKey,
                  pointerId: e.pointerId,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startPosX: activeX,
                  startPosY: activeY,
                  lastPosX: activeX,
                  facing: effectiveFacing,
                  moved: false,
                };
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  triggerGuestDialogue(guest);
                } else if (e.key === 'Escape' && isBubbleOpen) {
                  setActiveBubble(null);
                }
              }}
              onMouseEnter={() => {
                setHoveredGuestId(guest.id);
                const hint = canSpeak
                  ? guestDragEnabled
                    ? `${guest.name}: 클릭해 대화하거나 드래그해서 자리를 옮겨 보세요!`
                    : `${guest.name}: 클릭하면 랜덤 대사를 들을 수 있어요!`
                  : guestDragEnabled
                    ? `${guest.name}: 드래그해서 자리를 옮길 수 있어요.`
                    : guest.name;
                onHoverTip(hint);
              }}
              onMouseLeave={() => {
                setHoveredGuestId((prev) => (prev === guest.id ? null : prev));
                onHoverTip(null);
              }}
              className={`pointer-events-auto group flex w-full flex-col items-center touch-none select-none focus-visible:outline-none ${
                guestDragEnabled
                  ? isDragging
                    ? 'scale-105 cursor-grabbing'
                    : 'cursor-grab'
                  : canSpeak
                    ? 'cursor-pointer'
                    : 'cursor-default'
              }`}
              aria-label={
                canSpeak
                  ? `${guest.name} 캐릭터 — 클릭해 대사 보기`
                  : `${guest.name} 캐릭터`
              }
            >
              <span className="mb-0.5 hidden w-max whitespace-nowrap rounded-xs border border-[#AC7D55]/80 bg-[#2B1B14]/90 px-1.5 py-0.5 font-pixel text-[10px] text-[#F8EEDD] opacity-0 shadow transition-opacity group-hover:opacity-100 md:inline-block">
                {guest.name}
              </span>
              <div
                className={
                  animationsEnabled && !isDragging
                    ? 'animate-mascot-bob w-full'
                    : 'w-full'
                }
              >
                <img
                  src={guest.imageUrl}
                  alt={guest.name}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    transform: shouldFlipImage ? 'scaleX(-1)' : undefined,
                  }}
                  className="pixel-art pointer-events-none h-auto w-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.45)]"
                />
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
};
