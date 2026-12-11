import type { PhotoSizePreset, SheetPreset, SheetSettings } from '../types/collage';

export const SHEET_PRESETS: SheetPreset[] = [
  { id: '10x15', name: '10×15 см (100×150 мм)', widthMm: 100, heightMm: 150 },
  { id: '10x15-lab', name: '10×15 фотолаб (102×152 мм)', widthMm: 102, heightMm: 152 },
  { id: '13x18', name: '13×18 см (130×180 мм)', widthMm: 130, heightMm: 180 },
  { id: '15x20', name: '15×20 см (150×200 мм)', widthMm: 150, heightMm: 200 },
  { id: 'a5', name: 'A5 (148×210 мм)', widthMm: 148, heightMm: 210 },
  { id: 'a4', name: 'A4 (210×297 мм)', widthMm: 210, heightMm: 297 },
  { id: 'custom', name: 'Свой размер', widthMm: 100, heightMm: 150 },
];

export const PHOTO_SIZE_PRESETS: PhotoSizePreset[] = [
  { id: '30x40', label: '30×40', widthMm: 30, heightMm: 40 },
  { id: '35x45', label: '35×45', widthMm: 35, heightMm: 45 },
  { id: '35x50', label: '35×50', widthMm: 35, heightMm: 50 },
  { id: '40x60', label: '40×60', widthMm: 40, heightMm: 60 },
  { id: '50x50', label: '50×50', widthMm: 50, heightMm: 50 },
  { id: '90x130', label: '90×130', widthMm: 90, heightMm: 130 },
];

export const DEFAULT_SHEET_SETTINGS: SheetSettings = {
  presetId: '10x15',
  widthMm: 100,
  heightMm: 150,
  orientation: 'auto',
  placementMode: 'multi',
  marginMm: 3,
  gapMm: 1.5,
  safeZoneEnabled: true,
  safeZoneMm: 3,
  cutLines: 'corners',
};

export const MAX_PAGES_LIMIT = 50;
export const MAX_CANVAS_PIXELS_SAFE = 16_000_000;
export const PROXY_MAX_SIDE_PX = 1200;
export const MM_PER_INCH = 25.4;
