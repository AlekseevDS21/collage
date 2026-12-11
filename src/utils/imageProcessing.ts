import Pica from 'pica';
import { PROXY_MAX_SIDE_PX } from '../constants/presets';
import type { Adjustments, CropParams, PhotoAsset } from '../types/collage';
import { computeSourceCropRect } from './cropMath';

let picaInstance: ReturnType<typeof Pica> | null = null;
let picaDisabled = false;

function getPica(): ReturnType<typeof Pica> | null {
  if (picaDisabled) return null;
  if (!picaInstance) {
    try {
      picaInstance = Pica();
    } catch {
      picaDisabled = true;
      return null;
    }
  }
  return picaInstance;
}

export function isHeicFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return (
    name.endsWith('.heic') ||
    name.endsWith('.heif') ||
    type === 'image/heic' ||
    type === 'image/heif'
  );
}

/**
 * Decodes a Blob into an ImageBitmap respecting EXIF orientation ('from-image').
 */
export async function decodeOrientedBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return await createImageBitmap(blob);
  }
}

/**
 * Converts a HEIC/HEIF file lazily via dynamic import('heic2any') with quality 1.0.
 */
async function convertHeicIfNeeded(file: File): Promise<Blob> {
  if (!isHeicFile(file)) {
    return file;
  }
  const mod = await import('heic2any');
  const heic2any = mod.default;
  const converted = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: 1.0,
  });
  return Array.isArray(converted) ? converted[0] : converted;
}

/**
 * Generates an oriented proxy object URL (max 1200 px on the longest side) from an ImageBitmap.
 */
export async function createProxyUrlFromBitmap(bitmap: ImageBitmap): Promise<string> {
  const maxDim = Math.max(bitmap.width, bitmap.height);
  const scale = maxDim > PROXY_MAX_SIDE_PX ? PROXY_MAX_SIDE_PX / maxDim : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Не удалось создать 2D-контекст для генерации превью');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);

  const proxyBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Ошибка кодирования превью'));
      },
      'image/jpeg',
      0.88
    );
  });

  return URL.createObjectURL(proxyBlob);
}

export async function createProxyUrlFromBlob(blob: Blob): Promise<string> {
  const bitmap = await decodeOrientedBitmap(blob);
  try {
    return await createProxyUrlFromBitmap(bitmap);
  } finally {
    bitmap.close();
  }
}

/**
 * Loads a user-selected File into a PhotoAsset (keeps untouched originalBlob + generates proxyUrl).
 */
export async function loadFileAsPhotoAsset(
  file: File,
  defaultWidthMm = 35,
  defaultHeightMm = 45
): Promise<PhotoAsset> {
  const originalBlob = await convertHeicIfNeeded(file);
  const bitmap = await decodeOrientedBitmap(originalBlob);

  try {
    const naturalWidth = bitmap.width;
    const naturalHeight = bitmap.height;
    const proxyUrl = await createProxyUrlFromBitmap(bitmap);

    const baseName = file.name.replace(/\.(heic|heif)$/i, '.jpg');

    return {
      id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: baseName,
      originalBlob,
      proxyUrl,
      naturalWidth,
      naturalHeight,
      widthMm: defaultWidthMm,
      heightMm: defaultHeightMm,
      copies: 1,
      sharedCrop: { cx: 0.5, cy: 0.5, zoom: 1 },
      sharedAdjustments: { brightness: 0, contrast: 0 },
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Safe 2x iterative downscale fallback when Pica WebWorker/WASM is unavailable.
 */
export function stepDownscaleCanvas(
  source: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number
): HTMLCanvasElement {
  let current: HTMLCanvasElement = source;
  let curW = source.width;
  let curH = source.height;

  while (curW * 0.5 > targetWidth && curH * 0.5 > targetHeight) {
    const nextW = Math.max(targetWidth, Math.floor(curW * 0.5));
    const nextH = Math.max(targetHeight, Math.floor(curH * 0.5));
    const nextCanvas = document.createElement('canvas');
    nextCanvas.width = nextW;
    nextCanvas.height = nextH;
    const nctx = nextCanvas.getContext('2d');
    if (!nctx) break;
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(current, 0, 0, curW, curH, 0, 0, nextW, nextH);
    if (current !== source) {
      current.width = 0;
      current.height = 0;
    }
    current = nextCanvas;
    curW = nextW;
    curH = nextH;
  }

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = targetWidth;
  finalCanvas.height = targetHeight;
  const fctx = finalCanvas.getContext('2d');
  if (!fctx) {
    throw new Error('Не удалось создать 2D-контекст для масштабирования');
  }
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(current, 0, 0, curW, curH, 0, 0, targetWidth, targetHeight);

  if (current !== source) {
    current.width = 0;
    current.height = 0;
  }
  return finalCanvas;
}

/**
 * High-quality Lanczos resize via Pica with automatic fallback to 2x step-downscale.
 */
export async function resizeCanvasHighQuality(
  source: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number
): Promise<HTMLCanvasElement> {
  if (source.width === targetWidth && source.height === targetHeight) {
    return source;
  }

  const pica = getPica();
  if (pica) {
    const dest = document.createElement('canvas');
    dest.width = targetWidth;
    dest.height = targetHeight;
    try {
      await pica.resize(source, dest, { quality: 3 });
      return dest;
    } catch {
      picaDisabled = true;
      dest.width = 0;
      dest.height = 0;
    }
  }

  return stepDownscaleCanvas(source, targetWidth, targetHeight);
}

/**
 * Applies brightness (-25..+35%) and contrast (-25..+35%) directly to pixel data via LUT,
 * matching CSS filter brightness(1 + b/100) contrast(1 + c/100) without ctx.filter Safari quirks.
 */
export function applyAdjustmentsToCanvas(
  canvas: HTMLCanvasElement,
  adjustments: Adjustments
): void {
  if (adjustments.brightness === 0 && adjustments.contrast === 0) {
    return;
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const bFactor = 1 + adjustments.brightness / 100;
  const cFactor = 1 + adjustments.contrast / 100;

  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const brightened = i * bFactor;
    const contrasted = (brightened - 127.5) * cFactor + 127.5;
    lut[i] = contrasted;
  }

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Renders a single unrotated tile directly from untouched originalBlob at exact target pixel size.
 */
export async function renderTileFromMaster(
  asset: PhotoAsset,
  targetWidthMm: number,
  targetHeightMm: number,
  crop: CropParams,
  adjustments: Adjustments,
  targetWidthPx: number,
  targetHeightPx: number
): Promise<HTMLCanvasElement> {
  const bitmap = await decodeOrientedBitmap(asset.originalBlob);
  const srcCanvas = document.createElement('canvas');

  try {
    const rect = computeSourceCropRect(
      bitmap.width,
      bitmap.height,
      targetWidthMm,
      targetHeightMm,
      crop
    );

    const cropW = Math.max(1, Math.round(rect.sw));
    const cropH = Math.max(1, Math.round(rect.sh));
    srcCanvas.width = cropW;
    srcCanvas.height = cropH;

    const sctx = srcCanvas.getContext('2d');
    if (!sctx) {
      throw new Error('Не удалось создать 2D-контекст для вырезки фрагмента');
    }
    sctx.drawImage(
      bitmap,
      rect.sx,
      rect.sy,
      rect.sw,
      rect.sh,
      0,
      0,
      cropW,
      cropH
    );
  } finally {
    bitmap.close();
  }

  const resized = await resizeCanvasHighQuality(srcCanvas, targetWidthPx, targetHeightPx);
  if (resized !== srcCanvas) {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
  }

  applyAdjustmentsToCanvas(resized, adjustments);
  return resized;
}

/**
 * Rotates a canvas 90° clockwise into a new canvas of size (src.height x src.width).
 */
export function rotateCanvas90CW(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.height;
  out.height = src.width;
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('Не удалось создать 2D-контекст для поворота');
  }
  ctx.translate(out.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return out;
}
