export interface CropParams {
  /** Normalized center X (0..1) relative to original naturalWidth */
  cx: number;
  /** Normalized center Y (0..1) relative to original naturalHeight */
  cy: number;
  /** Zoom factor >= 1 (1 = cover mode with no blank margins) */
  zoom: number;
}

export interface Adjustments {
  /** Brightness percentage: -25 to +35 */
  brightness: number;
  /** Contrast percentage: -25 to +35 */
  contrast: number;
}

export interface PhotoAsset {
  id: string;
  name: string;
  originalBlob: Blob;
  proxyUrl?: string;
  naturalWidth: number;
  naturalHeight: number;
  widthMm: number;
  heightMm: number;
  copies: number;
  sharedCrop: CropParams;
  sharedAdjustments: Adjustments;
}

export interface PrintTile {
  id: string;
  assetId: string;
  copyIndex: number;
  unlinked: boolean;
  widthMm?: number;
  heightMm?: number;
  crop?: CropParams;
  adjustments?: Adjustments;
  /** Zero-based page index, or -1 if unplaced */
  pageIndex: number;
  /** X coordinate on sheet in mm */
  xMm: number;
  /** Y coordinate on sheet in mm */
  yMm: number;
  /** Strictly 0° (false) or 90° CW (true) */
  rotated: boolean;
  /** Reason if tile could not be placed */
  unplacedReason?: 'overflow' | 'oversize';
  /** True if user manually moved this tile on the sheet */
  manualMoved?: boolean;
}

export type SheetOrientationMode = 'auto' | 'portrait' | 'landscape';
export type PlacementMode = 'single' | 'multi';
export type CutLinesMode = 'none' | 'corners' | 'grid';
export type InteractionMode = 'crop' | 'move';

export interface SheetSettings {
  presetId: string;
  widthMm: number;
  heightMm: number;
  orientation: SheetOrientationMode;
  placementMode: PlacementMode;
  marginMm: number;
  gapMm: number;
  safeZoneEnabled: boolean;
  safeZoneMm: number;
  cutLines: CutLinesMode;
}

export interface SheetPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
}

export interface PhotoSizePreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}

export interface ResolvedTileProps {
  widthMm: number;
  heightMm: number;
  crop: CropParams;
  adjustments: Adjustments;
}

export interface PackResult {
  placedTiles: PrintTile[];
  unplacedTiles: PrintTile[];
  pageCount: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  resolvedOrientation: 'portrait' | 'landscape';
  fillPercent: number;
  maxSinglePageCapacity: number;
}

export type ExportFormat = 'png' | 'jpeg' | 'pdf';
export type ExportDpi = 300 | 600;

export interface ExportOptions {
  format: ExportFormat;
  dpi: ExportDpi;
  jpegQuality: number;
  scope: 'all' | 'current';
  currentPageIndex: number;
}

export interface PersistedProject {
  id: string;
  assets: Array<Omit<PhotoAsset, 'proxyUrl'>>;
  tiles: PrintTile[];
  settings: SheetSettings;
  showIdStencil: boolean;
  updatedAt: number;
}
