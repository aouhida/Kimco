/** Pure pan, zoom, rotate, and clamp math for the 4:5 badge photo cropper. */

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;

export type RotationDeg = 0 | 90 | 180 | 270;

export interface CropState {
  zoom: number;
  panX: number;
  panY: number;
  rotation?: RotationDeg;
}

export interface DrawRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Effective image dimensions after 90/270-degree rotation. */
export function effectiveSize(imgW: number, imgH: number, rotation: RotationDeg = 0): { width: number; height: number } {
  return rotation === 90 || rotation === 270
    ? { width: imgH, height: imgW }
    : { width: imgW, height: imgH };
}

/** Scale factor that fits the entire image inside the stage (contain fit). */
export function computeFitScale(imgW: number, imgH: number, stageW: number, stageH: number): number {
  if (imgW <= 0 || imgH <= 0 || stageW <= 0 || stageH <= 0) return 1;
  return Math.min(stageW / imgW, stageH / imgH);
}

/** Scale factor that fills the entire stage edge-to-edge (cover fit). */
export function computeCoverScale(imgW: number, imgH: number, stageW: number, stageH: number): number {
  if (imgW <= 0 || imgH <= 0 || stageW <= 0 || stageH <= 0) return 1;
  return Math.max(stageW / imgW, stageH / imgH);
}

/** Base scale (1x zoom) shows the entire photo cleanly inside the frame. */
export function computeBaseScale(imgW: number, imgH: number, stageW: number, stageH: number): number {
  return computeFitScale(imgW, imgH, stageW, stageH);
}

/** Zoom multiplier relative to Fit scale that fills the stage edge-to-edge. */
export function computeFillZoom(
  imgW: number,
  imgH: number,
  stageW: number,
  stageH: number,
  rotation: RotationDeg = 0
): number {
  const eff = effectiveSize(imgW, imgH, rotation);
  const fit = computeFitScale(eff.width, eff.height, stageW, stageH);
  const cover = computeCoverScale(eff.width, eff.height, stageW, stageH);
  return clampZoom(fit > 0 ? cover / fit : 1);
}

/** Clamp zoom to [MIN_ZOOM, MAX_ZOOM] (0.5x to 4x). */
export function clampZoom(zoom: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(max, Math.max(min, zoom));
}

/**
 * Clamp pan offsets generously so the user can freely position the face anywhere in the oval,
 * while preventing the image from ever being dragged completely off-stage.
 */
export function clampPan(
  panX: number,
  panY: number,
  imgW: number,
  imgH: number,
  stageW: number,
  stageH: number,
  zoom: number,
  rotation: RotationDeg = 0
): { panX: number; panY: number } {
  const eff = effectiveSize(imgW, imgH, rotation);
  const safeZoom = clampZoom(zoom);
  const scale = computeBaseScale(eff.width, eff.height, stageW, stageH) * safeZoom;
  const drawW = eff.width * scale;
  const drawH = eff.height * scale;

  // Keep at least a visible portion of the photo inside the frame
  const keepMarginX = Math.min(drawW * 0.35, stageW * 0.35, 64);
  const keepMarginY = Math.min(drawH * 0.35, stageH * 0.35, 64);
  const maxOffsetX = Math.max(0, (drawW + stageW) / 2 - keepMarginX);
  const maxOffsetY = Math.max(0, (drawH + stageH) / 2 - keepMarginY);

  const clampedX = Math.min(maxOffsetX, Math.max(-maxOffsetX, Number.isFinite(panX) ? panX : 0)) || 0;
  const clampedY = Math.min(maxOffsetY, Math.max(-maxOffsetY, Number.isFinite(panY) ? panY : 0)) || 0;
  return { panX: clampedX, panY: clampedY };
}

/** Zoom around a focal point in stage coordinates (origin at stage center) and clamp pan. */
export function zoomAroundCenterOffset(
  state: CropState,
  nextZoomRaw: number,
  focalOffsetX: number,
  focalOffsetY: number,
  imgW: number,
  imgH: number,
  stageW: number,
  stageH: number
): CropState {
  const rotation = state.rotation ?? 0;
  const nextZoom = clampZoom(nextZoomRaw);
  const ratio = state.zoom > 0 ? nextZoom / state.zoom : 1;
  const rawPanX = focalOffsetX - (focalOffsetX - state.panX) * ratio;
  const rawPanY = focalOffsetY - (focalOffsetY - state.panY) * ratio;
  const clamped = clampPan(rawPanX, rawPanY, imgW, imgH, stageW, stageH, nextZoom, rotation);
  return { ...state, zoom: nextZoom, panX: clamped.panX, panY: clamped.panY, rotation };
}

/**
 * Compute exact draw rectangle (in unrotated image coordinates centered at (cx, cy))
 * for either the on-screen stage or the 480x600 output canvas.
 */
export function computeDrawRect(
  imgW: number,
  imgH: number,
  targetW: number,
  targetH: number,
  stageW: number,
  stageH: number,
  state: CropState
): DrawRect {
  const rotation = state.rotation ?? 0;
  const eff = effectiveSize(imgW, imgH, rotation);
  const zoom = clampZoom(state.zoom);
  const clamped = clampPan(state.panX, state.panY, imgW, imgH, stageW, stageH, zoom, rotation);
  const targetRatio = stageW > 0 ? targetW / stageW : 1;
  const scale = computeBaseScale(eff.width, eff.height, stageW, stageH) * zoom * targetRatio;
  const width = imgW * scale;
  const height = imgH * scale;
  const x = (targetW - width) / 2 + clamped.panX * targetRatio;
  const y = (targetH - height) / 2 + clamped.panY * targetRatio;
  return { x, y, width, height };
}
