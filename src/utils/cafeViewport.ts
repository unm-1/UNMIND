export interface ViewportTransform {
  scale: number;
  tx: number;
  ty: number;
}

export interface Size2D {
  width: number;
  height: number;
}

export interface MinimapRectPct {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const CAFE_STAGE_ASPECT_RATIO = 16 / 9;

/**
 * Computes the largest 16:9 world box that fits inside a given viewport (contain fit).
 * Preserves the exact 16:9 ratio without stretching or distortion.
 */
export function computeWorldBaseSize(
  viewportW: number,
  viewportH: number,
  aspectRatio: number = CAFE_STAGE_ASPECT_RATIO
): Size2D {
  if (viewportW <= 0 || viewportH <= 0) {
    return {width: 0, height: 0};
  }
  const viewportRatio = viewportW / viewportH;
  if (viewportRatio >= aspectRatio) {
    const height = viewportH;
    const width = height * aspectRatio;
    return {width, height};
  }
  const width = viewportW;
  const height = width / aspectRatio;
  return {width, height};
}

/**
 * Computes the scale factor needed so the 16:9 world fills the full viewport height
 * (used when entering mobile exploration mode so the visitor can pan smoothly across the café).
 */
export function computeFitHeightScale(
  viewportW: number,
  viewportH: number,
  worldBaseW: number,
  worldBaseH: number,
  minScale: number = 1,
  maxScale: number = 3.5
): number {
  if (viewportW <= 0 || viewportH <= 0 || worldBaseW <= 0 || worldBaseH <= 0) {
    return minScale;
  }
  const rawScale = viewportH / worldBaseH;
  return clampNumber(rawScale, minScale, maxScale);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Clamps pan offsets (tx, ty) so the café stage can never be dragged off-screen.
 * - If scaled world is smaller than or equal to the viewport on an axis, centers it cleanly.
 * - If scaled world exceeds the viewport on an axis, clamps within [viewport - scaledWorld, 0].
 */
export function clampPanOffset(params: {
  tx: number;
  ty: number;
  scale: number;
  viewportW: number;
  viewportH: number;
  worldBaseW: number;
  worldBaseH: number;
}): ViewportTransform {
  const {scale, viewportW, viewportH, worldBaseW, worldBaseH} = params;
  const scaledW = worldBaseW * scale;
  const scaledH = worldBaseH * scale;

  let nextTx: number;
  if (scaledW <= viewportW + 0.5) {
    nextTx = (viewportW - scaledW) / 2;
  } else {
    const minTx = viewportW - scaledW;
    nextTx = clampNumber(params.tx, minTx, 0);
  }

  let nextTy: number;
  if (scaledH <= viewportH + 0.5) {
    nextTy = (viewportH - scaledH) / 2;
  } else {
    const minTy = viewportH - scaledH;
    nextTy = clampNumber(params.ty, minTy, 0);
  }

  return {
    scale,
    tx: Math.round(nextTx * 100) / 100,
    ty: Math.round(nextTy * 100) / 100,
  };
}

/**
 * Returns a centered transform for a given scale.
 */
export function createCenteredTransform(params: {
  scale: number;
  viewportW: number;
  viewportH: number;
  worldBaseW: number;
  worldBaseH: number;
}): ViewportTransform {
  const {scale, viewportW, viewportH, worldBaseW, worldBaseH} = params;
  return clampPanOffset({
    scale,
    tx: (viewportW - worldBaseW * scale) / 2,
    ty: (viewportH - worldBaseH * scale) / 2,
    viewportW,
    viewportH,
    worldBaseW,
    worldBaseH,
  });
}

/**
 * Zooms toward or away from a focal point (e.g., mouse cursor or two-finger pinch midpoint)
 * in viewport-local pixel coordinates, keeping the world coordinate beneath the focal point fixed.
 */
export function zoomAroundPoint(params: {
  current: ViewportTransform;
  nextScale: number;
  focalX: number;
  focalY: number;
  viewportW: number;
  viewportH: number;
  worldBaseW: number;
  worldBaseH: number;
  minScale: number;
  maxScale: number;
}): ViewportTransform {
  const {
    current,
    focalX,
    focalY,
    viewportW,
    viewportH,
    worldBaseW,
    worldBaseH,
    minScale,
    maxScale,
  } = params;
  const clampedScale = clampNumber(params.nextScale, minScale, maxScale);
  if (current.scale <= 0 || worldBaseW <= 0 || worldBaseH <= 0) {
    return createCenteredTransform({
      scale: clampedScale,
      viewportW,
      viewportH,
      worldBaseW,
      worldBaseH,
    });
  }

  // World pixel coordinates currently under the focal point
  const worldPointX = (focalX - current.tx) / current.scale;
  const worldPointY = (focalY - current.ty) / current.scale;

  const rawTx = focalX - worldPointX * clampedScale;
  const rawTy = focalY - worldPointY * clampedScale;

  return clampPanOffset({
    scale: clampedScale,
    tx: rawTx,
    ty: rawTy,
    viewportW,
    viewportH,
    worldBaseW,
    worldBaseH,
  });
}

/**
 * Computes the visible portion of the world in 0..100% coordinates for the minimap rectangle.
 */
export function computeMinimapViewportRect(params: {
  transform: ViewportTransform;
  viewportW: number;
  viewportH: number;
  worldBaseW: number;
  worldBaseH: number;
}): MinimapRectPct {
  const {transform, viewportW, viewportH, worldBaseW, worldBaseH} = params;
  const scaledW = worldBaseW * transform.scale;
  const scaledH = worldBaseH * transform.scale;

  if (scaledW <= 0 || scaledH <= 0 || viewportW <= 0 || viewportH <= 0) {
    return {left: 0, top: 0, width: 100, height: 100};
  }

  const leftRatio = clampNumber(-transform.tx / scaledW, 0, 1);
  const topRatio = clampNumber(-transform.ty / scaledH, 0, 1);
  const widthRatio = clampNumber(viewportW / scaledW, 0.05, 1);
  const heightRatio = clampNumber(viewportH / scaledH, 0.05, 1);

  return {
    left: Math.round(clampNumber(leftRatio, 0, 1 - widthRatio) * 1000) / 10,
    top: Math.round(clampNumber(topRatio, 0, 1 - heightRatio) * 1000) / 10,
    width: Math.round(widthRatio * 1000) / 10,
    height: Math.round(heightRatio * 1000) / 10,
  };
}

/**
 * Centers the camera on a normalized percentage coordinate (0..100%) clicked/dragged on the minimap.
 */
export function panToWorldCenter(params: {
  targetPctX: number;
  targetPctY: number;
  scale: number;
  viewportW: number;
  viewportH: number;
  worldBaseW: number;
  worldBaseH: number;
}): ViewportTransform {
  const {targetPctX, targetPctY, scale, viewportW, viewportH, worldBaseW, worldBaseH} = params;
  const clampedPctX = clampNumber(targetPctX, 0, 100) / 100;
  const clampedPctY = clampNumber(targetPctY, 0, 100) / 100;

  const targetWorldX = clampedPctX * worldBaseW * scale;
  const targetWorldY = clampedPctY * worldBaseH * scale;

  return clampPanOffset({
    scale,
    tx: viewportW / 2 - targetWorldX,
    ty: viewportH / 2 - targetWorldY,
    viewportW,
    viewportH,
    worldBaseW,
    worldBaseH,
  });
}

/**
 * Safely checks whether the current browser supports the native Fullscreen API.
 * Returns false on iOS Safari and restricted iframes without throwing.
 */
export function supportsNativeFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenEnabled?: boolean;
  };
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const hasRequest =
    typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
  if (!hasRequest) return false;
  if (typeof doc.fullscreenEnabled === 'boolean') {
    return doc.fullscreenEnabled;
  }
  if (typeof doc.webkitFullscreenEnabled === 'boolean') {
    return doc.webkitFullscreenEnabled;
  }
  return true;
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function requestElementFullscreen(element: HTMLElement | null): Promise<boolean> {
  if (!element || !supportsNativeFullscreen()) return false;
  const target = element as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  try {
    if (typeof target.requestFullscreen === 'function') {
      await target.requestFullscreen();
      return true;
    }
    if (typeof target.webkitRequestFullscreen === 'function') {
      await target.webkitRequestFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function exitDocumentFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !isDocumentFullscreen()) return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore errors when fullscreen was already dismissed by browser UI
  }
}
