import { MM_PER_INCH } from '../constants/presets';
import type { CropParams, PhotoAsset, PrintTile, ResolvedTileProps } from '../types/collage';

export interface CropRectPx {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  cx: number;
  cy: number;
  zoom: number;
}

export type DpiQualityLevel = 'good' | 'acceptable' | 'low';

export interface DpiStatus {
  dpi: number;
  level: DpiQualityLevel;
  label: string;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(1, Math.min(4, zoom));
}

/**
 * Computes the unrotated source crop rectangle in original image pixels.
 * Note: crop is always computed against the unrotated tile dimensions (widthMm x heightMm),
 * so rotating a tile by 90° on the sheet rotates the whole cropped photograph together with its frame.
 */
export function computeSourceCropRect(
  naturalWidth: number,
  naturalHeight: number,
  targetWidthMm: number,
  targetHeightMm: number,
  crop: CropParams
): CropRectPx {
  const safeNatW = Math.max(1, naturalWidth);
  const safeNatH = Math.max(1, naturalHeight);
  const safeTargetW = Math.max(0.1, targetWidthMm);
  const safeTargetH = Math.max(0.1, targetHeightMm);
  const zoom = clampZoom(crop.zoom);

  const targetAspect = safeTargetW / safeTargetH;
  const srcAspect = safeNatW / safeNatH;

  let baseCropW: number;
  let baseCropH: number;

  if (srcAspect > targetAspect) {
    // Source is wider than target frame: height fills completely at zoom = 1
    baseCropH = safeNatH;
    baseCropW = safeNatH * targetAspect;
  } else {
    // Source is taller or equal: width fills completely at zoom = 1
    baseCropW = safeNatW;
    baseCropH = safeNatW / targetAspect;
  }

  const sw = Math.min(safeNatW, baseCropW / zoom);
  const sh = Math.min(safeNatH, baseCropH / zoom);

  const halfW = sw / 2 / safeNatW;
  const halfH = sh / 2 / safeNatH;

  const minCx = halfW;
  const maxCx = Math.max(halfW, 1 - halfW);
  const minCy = halfH;
  const maxCy = Math.max(halfH, 1 - halfH);

  const cx = Math.max(minCx, Math.min(maxCx, Number.isFinite(crop.cx) ? crop.cx : 0.5));
  const cy = Math.max(minCy, Math.min(maxCy, Number.isFinite(crop.cy) ? crop.cy : 0.5));

  const sx = Math.max(0, Math.min(safeNatW - sw, (cx - halfW) * safeNatW));
  const sy = Math.max(0, Math.min(safeNatH - sh, (cy - halfH) * safeNatH));

  return { sx, sy, sw, sh, cx, cy, zoom };
}

/**
 * Clamps cx/cy for a given zoom and target dimensions so white edges never appear.
 */
export function clampCrop(
  naturalWidth: number,
  naturalHeight: number,
  targetWidthMm: number,
  targetHeightMm: number,
  crop: CropParams
): CropParams {
  const rect = computeSourceCropRect(
    naturalWidth,
    naturalHeight,
    targetWidthMm,
    targetHeightMm,
    crop
  );
  return {
    cx: rect.cx,
    cy: rect.cy,
    zoom: rect.zoom,
  };
}

/**
 * Shifts the photo inside its frame by a physical delta (dxSheetMm, dySheetMm) on screen,
 * respecting whether the tile is rotated 90° CW on the sheet, and clamping strictly inside bounds.
 */
export function shiftCropByMm(
  naturalWidth: number,
  naturalHeight: number,
  targetWidthMm: number,
  targetHeightMm: number,
  crop: CropParams,
  dxSheetMm: number,
  dySheetMm: number,
  rotated: boolean
): CropParams {
  const rect = computeSourceCropRect(
    naturalWidth,
    naturalHeight,
    targetWidthMm,
    targetHeightMm,
    crop
  );

  // Moving the image right on screen (+dxSheetMm) reveals earlier X (if unrotated) or later Y (if rotated 90° CW).
  let dcx = 0;
  let dcy = 0;

  if (!rotated) {
    dcx = -(dxSheetMm / targetWidthMm) * (rect.sw / naturalWidth);
    dcy = -(dySheetMm / targetHeightMm) * (rect.sh / naturalHeight);
  } else {
    dcx = -(dySheetMm / targetWidthMm) * (rect.sw / naturalWidth);
    dcy = +(dxSheetMm / targetHeightMm) * (rect.sh / naturalHeight);
  }

  return clampCrop(naturalWidth, naturalHeight, targetWidthMm, targetHeightMm, {
    cx: rect.cx + dcx,
    cy: rect.cy + dcy,
    zoom: rect.zoom,
  });
}

/**
 * Computes effective DPI from the cropped region of the original image and print dimensions in mm.
 */
export function computeEffectiveDpi(
  naturalWidth: number,
  naturalHeight: number,
  targetWidthMm: number,
  targetHeightMm: number,
  crop: CropParams
): number {
  const rect = computeSourceCropRect(
    naturalWidth,
    naturalHeight,
    targetWidthMm,
    targetHeightMm,
    crop
  );
  const dpiX = rect.sw / (targetWidthMm / MM_PER_INCH);
  const dpiY = rect.sh / (targetHeightMm / MM_PER_INCH);
  return Math.round(Math.min(dpiX, dpiY));
}

export function getDpiStatus(dpi: number): DpiStatus {
  if (dpi >= 280) {
    return { dpi, level: 'good', label: 'Отлично' };
  }
  if (dpi >= 200) {
    return { dpi, level: 'acceptable', label: 'Допустимо' };
  }
  return { dpi, level: 'low', label: 'Низкое разрешение, может быть мыльно' };
}

export function resolveTileProps(tile: PrintTile, asset: PhotoAsset): ResolvedTileProps {
  const widthMm = tile.unlinked && tile.widthMm !== undefined ? tile.widthMm : asset.widthMm;
  const heightMm = tile.unlinked && tile.heightMm !== undefined ? tile.heightMm : asset.heightMm;
  const rawCrop = tile.unlinked && tile.crop ? tile.crop : asset.sharedCrop;
  const crop = clampCrop(asset.naturalWidth, asset.naturalHeight, widthMm, heightMm, rawCrop);
  const adjustments =
    tile.unlinked && tile.adjustments ? tile.adjustments : asset.sharedAdjustments;
  return { widthMm, heightMm, crop, adjustments };
}

export function mmToPx(mm: number, dpi: number): number {
  return Math.max(1, Math.round((mm / MM_PER_INCH) * dpi));
}
