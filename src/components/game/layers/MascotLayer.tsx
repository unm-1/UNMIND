import React, {useEffect, useRef, useState} from 'react';
import {resolveMouseExpressionSlot} from '../../../data/assets';
import {playCuteMouseSqueak, playCuteStepPop} from '../../../services/soundEffects';
import type {AssetSlot, MouseExpressionKey} from '../../../types/cafe';

export interface MouseStagePosition {
  x: number;
  y: number;
}

interface MascotLayerProps {
  scene: 'exterior' | 'interior';
  stageRef: React.RefObject<HTMLDivElement | null>;
  assets: Record<string, AssetSlot>;
  expression: MouseExpressionKey;
  speechPopupOpen: boolean;
  position: MouseStagePosition;
  facing: 'left' | 'right';
  hasManualPos: boolean;
  isRelocating: boolean;
  animationsEnabled?: boolean;
  onMovePosition: (pos: MouseStagePosition, facing: 'left' | 'right', isManual: boolean) => void;
  onBaristaTap: () => void;
  onHoverTip: (tip: string | null) => void;
}

interface BaristaStation {
  x: number;
  y: number;
  facing: 'left' | 'right';
  taskLabel: string;
}

const BARISTA_STATIONS: BaristaStation[] = [
  {x: 33, y: 84.5, facing: 'right', taskLabel: '주문 대기 중'},
  {x: 38.5, y: 84.5, facing: 'left', taskLabel: '라떼 아트 준비 중'},
  {x: 43, y: 84.5, facing: 'left', taskLabel: '신작 메뉴 안내 중'},
  {x: 36, y: 85, facing: 'right', taskLabel: '테이블 살피는 중'},
];

function clampPosition(x: number, y: number): MouseStagePosition {
  return {
    x: Math.max(6, Math.min(94, Math.round(x * 10) / 10)),
    y: Math.max(50, Math.min(94.5, Math.round(y * 10) / 10)),
  };
}

/**
 * Layer 3: Mouse Barista Character Layer
 * - Supports direct touch / pointer dragging to relocate anywhere on the café floor
 * - Plays cute retro squeak SFX on tap and soft footstep pop on relocation
 * - Gentle idle bob & automatic patrol when not manually placed
 */
export const MascotLayer: React.FC<MascotLayerProps> = ({
  scene,
  stageRef,
  assets,
  expression,
  speechPopupOpen,
  position,
  facing,
  hasManualPos,
  isRelocating,
  animationsEnabled = true,
  onMovePosition,
  onBaristaTap,
  onHoverTip,
}) => {
  const [stationIndex, setStationIndex] = useState(0);
  const stationIndexRef = useRef(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const dragMetaRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPosX: number;
    startPosY: number;
    lastPosX: number;
    moved: boolean;
  } | null>(null);

  const activeSlot = resolveMouseExpressionSlot(assets, expression);

  // Automatic gentle counter patrol (pauses once user places/moves the mouse, opens chat, or tab is hidden)
  useEffect(() => {
    if (
      scene !== 'interior' ||
      !animationsEnabled ||
      speechPopupOpen ||
      isHovered ||
      isDragging ||
      isRelocating ||
      hasManualPos
    ) {
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const moveTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const nextIdx = (stationIndexRef.current + 1) % BARISTA_STATIONS.length;
      const nextStation = BARISTA_STATIONS[nextIdx];
      stationIndexRef.current = nextIdx;
      setStationIndex(nextIdx);
      onMovePosition({x: nextStation.x, y: nextStation.y}, nextStation.facing, false);
    }, 3600);

    return () => {
      window.clearInterval(moveTimer);
    };
  }, [
    scene,
    animationsEnabled,
    speechPopupOpen,
    isHovered,
    isDragging,
    isRelocating,
    hasManualPos,
    onMovePosition,
  ]);

  // Global pointer drag listeners for smooth mouse / touch dragging across the stage
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      const stageEl = stageRef.current;
      if (!meta || !meta.active || e.pointerId !== meta.pointerId || !stageEl) return;

      const dxPx = e.clientX - meta.startClientX;
      const dyPx = e.clientY - meta.startClientY;
      const dist = Math.hypot(dxPx, dyPx);

      if (dist > 6) {
        if (!meta.moved) {
          meta.moved = true;
          setIsDragging(true);
          playCuteMouseSqueak();
        }

        const rect = stageEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const nextX = meta.startPosX + (dxPx / rect.width) * 100;
        const nextY = meta.startPosY + (dyPx / rect.height) * 100;
        const clamped = clampPosition(nextX, nextY);
        const stepDelta = clamped.x - meta.lastPosX;
        const nextFacing: 'left' | 'right' =
          Math.abs(stepDelta) > 0.25 ? (stepDelta < 0 ? 'left' : 'right') : facing;
        meta.lastPosX = clamped.x;

        onMovePosition(clamped, nextFacing, true);
      }
    };

    const finishDrag = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta || !meta.active || e.pointerId !== meta.pointerId) return;

      const wasDragged = meta.moved;
      dragMetaRef.current = null;
      setIsDragging(false);

      if (wasDragged) {
        playCuteStepPop();
        onHoverTip('찍찍! 바리스타 자리를 옮겼어요. 언제든 다시 터치·드래그할 수 있어요!');
      } else {
        playCuteMouseSqueak();
        onBaristaTap();
      }
    };

    const handleMultiTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2 && dragMetaRef.current?.active) {
        dragMetaRef.current = null;
        setIsDragging(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('touchstart', handleMultiTouchStart, {passive: true});

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('touchstart', handleMultiTouchStart);
    };
  }, [stageRef, facing, onMovePosition, onBaristaTap, onHoverTip]);

  if (scene !== 'interior') return null;

  const badgeText = isDragging
    ? '찍찍! 이동 중'
    : isRelocating
      ? '이동할 곳 터치'
      : hasManualPos
        ? '드래그 이동 가능'
        : BARISTA_STATIONS[stationIndex]?.taskLabel || '바리스타';

  return (
    <div className="pointer-events-none absolute inset-0 z-25 overflow-hidden">
      <button
        type="button"
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          e.stopPropagation();
          dragMetaRef.current = {
            active: true,
            pointerId: e.pointerId,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPosX: position.x,
            startPosY: position.y,
            lastPosX: position.x,
            moved: false,
          };
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            playCuteMouseSqueak();
            onBaristaTap();
          }
        }}
        onMouseEnter={() => {
          setIsHovered(true);
          onHoverTip('쥐 바리스타: 터치·클릭으로 대화하거나 드래그해서 위치를 옮겨 보세요!');
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          onHoverTip(null);
        }}
        style={{
          left: `${position.x}%`,
          top: `${position.y}%`,
          width: '7.6%',
        }}
        className={`pointer-events-auto group absolute -translate-x-1/2 -translate-y-full touch-none select-none focus-visible:outline-none ${
          isDragging
            ? 'z-35 scale-110 cursor-grabbing transition-transform duration-75'
            : 'z-25 cursor-grab transition-all duration-700 ease-out'
        }`}
        aria-label="쥐 바리스타 터치하여 대화하거나 드래그하여 위치 이동"
      >
        <div className="flex flex-col items-center">
          <span className="mb-1 hidden w-max whitespace-nowrap rounded-xs border border-[#AC7D55] bg-[#2B1B14]/94 px-2 py-0.5 font-pixel text-[10px] text-[#F8EEDD] shadow transition-transform group-hover:-translate-y-0.5 md:inline-block">
            {badgeText}
          </span>
          <div className={isDragging ? 'w-full' : 'animate-mascot-bob w-full'}>
            <div className="animate-mascot-blink w-full">
              {activeSlot?.src ? (
                <img
                  src={activeSlot.src}
                  alt={activeSlot.label || '오너 쥐 바리스타'}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    transform: facing === 'left' ? 'scaleX(-1)' : undefined,
                  }}
                  className="pixel-art pointer-events-none h-auto w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.48)]"
                />
              ) : (
                <div className="flex h-14 w-12 items-center justify-center rounded-xs border border-[#AC7D55] bg-[#302019]/90 font-pixel text-[9px] text-[#F8EEDD]">
                  BARISTA
                </div>
              )}
            </div>
          </div>
        </div>
      </button>
    </div>
  );
};
