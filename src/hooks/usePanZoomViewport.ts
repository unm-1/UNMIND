import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CAFE_STAGE_ASPECT_RATIO,
  clampNumber,
  clampPanOffset,
  computeFitHeightScale,
  computeMinimapViewportRect,
  computeWorldBaseSize,
  createCenteredTransform,
  panToWorldCenter,
  zoomAroundPoint,
  type MinimapRectPct,
  type Size2D,
  type ViewportTransform,
} from '../utils/cafeViewport';

export interface UsePanZoomViewportOptions {
  /** Minimum zoom scale relative to the base contained 16:9 world. Default: 1 */
  minScale?: number;
  /** Maximum zoom scale relative to the base contained 16:9 world. Default: 3.5 */
  maxScale?: number;
  /** Step multiplier for +/- buttons. Default: 0.25 */
  zoomStep?: number;
  /** Enable mouse wheel zoom around cursor. */
  wheelZoomEnabled?: boolean;
  /** Enable 1-finger / left-button empty-space drag pan when world exceeds viewport. */
  dragPanEnabled?: boolean;
  /** Enable 2-finger touch pinch zoom. */
  pinchZoomEnabled?: boolean;
  /** Disable all pan/zoom gestures (e.g., while relocating mascot). */
  gesturesDisabled?: boolean;
  /** Optional external ref to attach as the transformed 16:9 world element (e.g., stageRef). */
  externalWorldRef?: React.MutableRefObject<HTMLDivElement | null>;
}

interface PointerPos {
  x: number;
  y: number;
}

interface PanSession {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startTx: number;
  startTy: number;
  moved: boolean;
}

interface PinchSession {
  startDist: number;
  startMidX: number;
  startMidY: number;
  startTransform: ViewportTransform;
}

const PAN_DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_MS = 260;

export function usePanZoomViewport(options: UsePanZoomViewportOptions = {}) {
  const {
    minScale = 1,
    maxScale = 3.5,
    zoomStep = 0.25,
    wheelZoomEnabled = true,
    dragPanEnabled = true,
    pinchZoomEnabled = true,
    gesturesDisabled = false,
    externalWorldRef,
  } = options;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const internalWorldRef = useRef<HTMLDivElement | null>(null);
  const worldRef = externalWorldRef ?? internalWorldRef;

  const setViewportRef = useCallback((node: HTMLDivElement | null) => {
    viewportRef.current = node;
    setViewportEl(node);
  }, []);

  const [viewportSize, setViewportSize] = useState<Size2D>({width: 0, height: 0});
  const [transform, setTransform] = useState<ViewportTransform>({scale: minScale, tx: 0, ty: 0});
  const [isPanning, setIsPanning] = useState(false);
  const [isPinching, setIsPinching] = useState(false);

  const worldBaseSize = useMemo(
    () => computeWorldBaseSize(viewportSize.width, viewportSize.height, CAFE_STAGE_ASPECT_RATIO),
    [viewportSize.width, viewportSize.height]
  );

  // Keep latest values in refs for smooth high-frequency pointer/wheel listeners
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const sizeRef = useRef({viewportSize, worldBaseSize});
  sizeRef.current = {viewportSize, worldBaseSize};

  const activePointersRef = useRef<Map<number, PointerPos>>(new Map());
  const panSessionRef = useRef<PanSession | null>(null);
  const pinchSessionRef = useRef<PinchSession | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  // Measure viewport & re-clamp transform on resize or mobile orientation change
  useEffect(() => {
    const el = viewportEl;
    if (!el) return;

    const updateMeasurement = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.round(rect.width * 10) / 10;
      const height = Math.round(rect.height * 10) / 10;
      if (width <= 0 || height <= 0) return;

      setViewportSize((prev) => {
        if (Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5) {
          return prev;
        }
        return {width, height};
      });

      const nextBase = computeWorldBaseSize(width, height, CAFE_STAGE_ASPECT_RATIO);
      setTransform((curr) =>
        clampPanOffset({
          scale: clampNumber(curr.scale, minScale, maxScale),
          tx: curr.tx,
          ty: curr.ty,
          viewportW: width,
          viewportH: height,
          worldBaseW: nextBase.width,
          worldBaseH: nextBase.height,
        })
      );
    };

    updateMeasurement();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateMeasurement);
      ro.observe(el);
    }

    const handleOrientation = () => {
      window.setTimeout(updateMeasurement, 80);
      window.setTimeout(updateMeasurement, 240);
    };

    window.addEventListener('resize', updateMeasurement);
    window.addEventListener('orientationchange', handleOrientation);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateMeasurement);
      window.removeEventListener('orientationchange', handleOrientation);
    };
  }, [viewportEl, minScale, maxScale]);

  const canPan = useMemo(() => {
    const scaledW = worldBaseSize.width * transform.scale;
    const scaledH = worldBaseSize.height * transform.scale;
    return scaledW > viewportSize.width + 1 || scaledH > viewportSize.height + 1;
  }, [worldBaseSize, viewportSize, transform.scale]);

  const setZoomScale = useCallback(
    (nextScale: number, focalPoint?: {x: number; y: number}) => {
      const {viewportSize: vp, worldBaseSize: wb} = sizeRef.current;
      if (vp.width <= 0 || vp.height <= 0 || wb.width <= 0 || wb.height <= 0) {
        setTransform((curr) => ({
          ...curr,
          scale: clampNumber(nextScale, minScale, maxScale),
        }));
        return;
      }

      const fx = focalPoint ? focalPoint.x : vp.width / 2;
      const fy = focalPoint ? focalPoint.y : vp.height / 2;

      setTransform((curr) =>
        zoomAroundPoint({
          current: curr,
          nextScale,
          focalX: fx,
          focalY: fy,
          viewportW: vp.width,
          viewportH: vp.height,
          worldBaseW: wb.width,
          worldBaseH: wb.height,
          minScale,
          maxScale,
        })
      );
    },
    [minScale, maxScale]
  );

  const zoomIn = useCallback(() => {
    const curr = transformRef.current.scale;
    const next = Math.round((curr + zoomStep) * 100) / 100;
    setZoomScale(next);
  }, [zoomStep, setZoomScale]);

  const zoomOut = useCallback(() => {
    const curr = transformRef.current.scale;
    const next = Math.round((curr - zoomStep) * 100) / 100;
    setZoomScale(next);
  }, [zoomStep, setZoomScale]);

  const resetView = useCallback(
    (targetScale: number = minScale) => {
      const {viewportSize: vp, worldBaseSize: wb} = sizeRef.current;
      const clampedScale = clampNumber(targetScale, minScale, maxScale);
      if (vp.width <= 0 || vp.height <= 0 || wb.width <= 0 || wb.height <= 0) {
        setTransform({scale: clampedScale, tx: 0, ty: 0});
        return;
      }
      setTransform(
        createCenteredTransform({
          scale: clampedScale,
          viewportW: vp.width,
          viewportH: vp.height,
          worldBaseW: wb.width,
          worldBaseH: wb.height,
        })
      );
    },
    [minScale, maxScale]
  );

  const fitToViewportHeight = useCallback(() => {
    const el = viewportRef.current;
    const rect = el?.getBoundingClientRect();
    const vpW = rect && rect.width > 0 ? rect.width : sizeRef.current.viewportSize.width;
    const vpH = rect && rect.height > 0 ? rect.height : sizeRef.current.viewportSize.height;
    if (vpW <= 0 || vpH <= 0) return;

    const wb = computeWorldBaseSize(vpW, vpH, CAFE_STAGE_ASPECT_RATIO);
    const fitScale = computeFitHeightScale(vpW, vpH, wb.width, wb.height, minScale, maxScale);
    setViewportSize({width: vpW, height: vpH});
    setTransform(
      createCenteredTransform({
        scale: fitScale,
        viewportW: vpW,
        viewportH: vpH,
        worldBaseW: wb.width,
        worldBaseH: wb.height,
      })
    );
  }, [minScale, maxScale]);

  const jumpToWorldPct = useCallback((pctX: number, pctY: number) => {
    const {viewportSize: vp, worldBaseSize: wb} = sizeRef.current;
    if (vp.width <= 0 || vp.height <= 0 || wb.width <= 0 || wb.height <= 0) return;
    setTransform((curr) =>
      panToWorldCenter({
        targetPctX: pctX,
        targetPctY: pctY,
        scale: curr.scale,
        viewportW: vp.width,
        viewportH: vp.height,
        worldBaseW: wb.width,
        worldBaseH: wb.height,
      })
    );
  }, []);

  // Mouse wheel zoom centered on cursor (non-passive only when enabled)
  useEffect(() => {
    const el = viewportEl;
    if (!el || !wheelZoomEnabled || gesturesDisabled) return;

    const handleWheel = (e: WheelEvent) => {
      // Allow browser zoom shortcut if ctrlKey? Actually trackpad pinch sends ctrlKey+wheel;
      // handling it smoothly inside the viewport gives natural trackpad zoom too!
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const focalX = e.clientX - rect.left;
      const focalY = e.clientY - rect.top;

      // Normalize delta across mouse wheel & trackpad
      const intensity = e.ctrlKey ? 0.008 : 0.0018;
      const factor = Math.exp(-e.deltaY * intensity);
      const curr = transformRef.current;
      const nextScale = clampNumber(curr.scale * factor, minScale, maxScale);
      const {viewportSize: vp, worldBaseSize: wb} = sizeRef.current;

      setTransform(
        zoomAroundPoint({
          current: curr,
          nextScale,
          focalX,
          focalY,
          viewportW: vp.width || rect.width,
          viewportH: vp.height || rect.height,
          worldBaseW: wb.width || computeWorldBaseSize(rect.width, rect.height).width,
          worldBaseH: wb.height || computeWorldBaseSize(rect.width, rect.height).height,
          minScale,
          maxScale,
        })
      );
    };

    el.addEventListener('wheel', handleWheel, {passive: false});
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [viewportEl, wheelZoomEnabled, gesturesDisabled, minScale, maxScale]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gesturesDisabled) return;
      // Ignore right-click
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;

      activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});

      // Two-finger pinch start
      if (pinchZoomEnabled && activePointersRef.current.size === 2) {
        panSessionRef.current = null;
        setIsPanning(false);

        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;

        pinchSessionRef.current = {
          startDist: Math.max(12, dist),
          startMidX: midX,
          startMidY: midY,
          startTransform: transformRef.current,
        };
        setIsPinching(true);
        return;
      }

      // Single-pointer pan candidate
      if (
        dragPanEnabled &&
        activePointersRef.current.size === 1 &&
        (canPan || transformRef.current.scale > minScale + 0.01)
      ) {
        panSessionRef.current = {
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startTx: transformRef.current.tx,
          startTy: transformRef.current.ty,
          moved: false,
        };
      }
    },
    [gesturesDisabled, pinchZoomEnabled, dragPanEnabled, canPan, minScale]
  );

  // Global move/up listeners so panning/pinching continues smoothly even if pointer leaves viewport
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!activePointersRef.current.has(e.pointerId)) return;
      activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});

      const el = viewportRef.current;
      const {viewportSize: vp, worldBaseSize: wb} = sizeRef.current;
      if (!el || vp.width <= 0 || vp.height <= 0 || wb.width <= 0 || wb.height <= 0) return;

      // Active 2-finger pinch zoom + pan
      const pinch = pinchSessionRef.current;
      if (pinch && activePointersRef.current.size >= 2) {
        const pts = Array.from(activePointersRef.current.values());
        const currDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const currMidX = (pts[0].x + pts[1].x) / 2;
        const currMidY = (pts[0].y + pts[1].y) / 2;

        const rect = el.getBoundingClientRect();
        const startFocalX = pinch.startMidX - rect.left;
        const startFocalY = pinch.startMidY - rect.top;
        const currFocalX = currMidX - rect.left;
        const currFocalY = currMidY - rect.top;

        const ratio = currDist / pinch.startDist;
        const nextScale = clampNumber(pinch.startTransform.scale * ratio, minScale, maxScale);

        // Keep the world point under the initial midpoint anchored to the current midpoint
        const worldPointX = (startFocalX - pinch.startTransform.tx) / pinch.startTransform.scale;
        const worldPointY = (startFocalY - pinch.startTransform.ty) / pinch.startTransform.scale;

        const nextTx = currFocalX - worldPointX * nextScale;
        const nextTy = currFocalY - worldPointY * nextScale;

        setTransform(
          clampPanOffset({
            scale: nextScale,
            tx: nextTx,
            ty: nextTy,
            viewportW: vp.width,
            viewportH: vp.height,
            worldBaseW: wb.width,
            worldBaseH: wb.height,
          })
        );
        suppressClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS;
        return;
      }

      // Single-pointer pan
      const pan = panSessionRef.current;
      if (pan && pan.pointerId === e.pointerId) {
        const dx = e.clientX - pan.startClientX;
        const dy = e.clientY - pan.startClientY;
        if (!pan.moved && Math.hypot(dx, dy) > PAN_DRAG_THRESHOLD_PX) {
          pan.moved = true;
          setIsPanning(true);
        }
        if (pan.moved) {
          setTransform((curr) =>
            clampPanOffset({
              scale: curr.scale,
              tx: pan.startTx + dx,
              ty: pan.startTy + dy,
              viewportW: vp.width,
              viewportH: vp.height,
              worldBaseW: wb.width,
              worldBaseH: wb.height,
            })
          );
          suppressClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS;
        }
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      if (!activePointersRef.current.has(e.pointerId)) return;
      activePointersRef.current.delete(e.pointerId);

      if (pinchSessionRef.current && activePointersRef.current.size < 2) {
        pinchSessionRef.current = null;
        setIsPinching(false);
        suppressClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS;
      }

      const pan = panSessionRef.current;
      if (pan && pan.pointerId === e.pointerId) {
        if (pan.moved) {
          suppressClickUntilRef.current = performance.now() + CLICK_SUPPRESS_MS;
        }
        panSessionRef.current = null;
        setIsPanning(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [minScale, maxScale]);

  // Prevent accidental page text selection if pointer crosses outside the stage while actively panning
  useEffect(() => {
    if (!isPanning) return;
    if (typeof window !== 'undefined') {
      window.getSelection?.()?.removeAllRanges();
    }
    const prevUserSelect = document.body.style.userSelect;
    const prevWebkitUserSelect = (
      document.body.style as CSSStyleDeclaration & {webkitUserSelect?: string}
    ).webkitUserSelect;
    document.body.style.userSelect = 'none';
    (
      document.body.style as CSSStyleDeclaration & {webkitUserSelect?: string}
    ).webkitUserSelect = 'none';
    return () => {
      document.body.style.userSelect = prevUserSelect;
      (
        document.body.style as CSSStyleDeclaration & {webkitUserSelect?: string}
      ).webkitUserSelect = prevWebkitUserSelect ?? '';
    };
  }, [isPanning]);

  const handleDragStart = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  const handleClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  const minimapRect: MinimapRectPct = useMemo(
    () =>
      computeMinimapViewportRect({
        transform,
        viewportW: viewportSize.width,
        viewportH: viewportSize.height,
        worldBaseW: worldBaseSize.width,
        worldBaseH: worldBaseSize.height,
      }),
    [transform, viewportSize, worldBaseSize]
  );

  const displayZoomPct = Math.round(transform.scale * 100);
  const isZoomed = transform.scale > minScale + 0.01;

  const worldStyle: React.CSSProperties = useMemo(() => {
    if (worldBaseSize.width <= 0 || worldBaseSize.height <= 0) {
      return {
        width: '100%',
        height: '100%',
      };
    }
    return {
      width: `${worldBaseSize.width}px`,
      height: `${worldBaseSize.height}px`,
      transform: `translate3d(${transform.tx}px, ${transform.ty}px, 0) scale(${transform.scale})`,
      transformOrigin: '0 0',
      willChange: isPanning || isPinching ? 'transform' : undefined,
    };
  }, [worldBaseSize, transform, isPanning, isPinching]);

  return {
    viewportRef: setViewportRef,
    viewportElementRef: viewportRef,
    worldRef,
    viewportSize,
    worldBaseSize,
    transform,
    worldStyle,
    displayZoomPct,
    isZoomed,
    canPan,
    isPanning,
    isPinching,
    minScale,
    maxScale,
    minimapRect,
    zoomIn,
    zoomOut,
    setZoomScale,
    resetView,
    fitToViewportHeight,
    jumpToWorldPct,
    viewportEventHandlers: {
      onPointerDown: handlePointerDown,
      onDragStart: handleDragStart,
      onClickCapture: handleClickCapture,
    },
  };
}
