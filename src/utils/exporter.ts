import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { MAX_CANVAS_PIXELS_SAFE, MM_PER_INCH } from '../constants/presets';
import type {
  CutLinesMode,
  ExportOptions,
  PhotoAsset,
  PrintTile,
  SheetSettings,
} from '../types/collage';
import { mmToPx, resolveTileProps } from './cropMath';
import { setJpegDpi, setPngDpi } from './dpiMetadata';
import { renderTileFromMaster, rotateCanvas90CW } from './imageProcessing';

export interface ExportProgress {
  percent: number;
  message: string;
}

interface PlacedTileBox {
  tile: PrintTile;
  asset: PhotoAsset;
  unrotatedW: number;
  unrotatedH: number;
  placedW: number;
  placedH: number;
}

function getPlacedBoxesForPage(
  placedTiles: PrintTile[],
  assetsById: Map<string, PhotoAsset>,
  pageIndex: number
): PlacedTileBox[] {
  const boxes: PlacedTileBox[] = [];
  for (const tile of placedTiles) {
    if (tile.pageIndex !== pageIndex) continue;
    const asset = assetsById.get(tile.assetId);
    if (!asset) continue;
    const props = resolveTileProps(tile, asset);
    const placedW = tile.rotated ? props.heightMm : props.widthMm;
    const placedH = tile.rotated ? props.widthMm : props.heightMm;
    boxes.push({
      tile,
      asset,
      unrotatedW: props.widthMm,
      unrotatedH: props.heightMm,
      placedW,
      placedH,
    });
  }
  return boxes;
}

/**
 * Computes outward corner tick segments in mm that never cross inside any photograph on the page.
 */
export function computeSafeCornerTicks(
  boxes: PlacedTileBox[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  desiredTickMm = 2.5
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const eps = 0.02;

  function maxClearDistance(
    ox: number,
    oy: number,
    dx: -1 | 0 | 1,
    dy: -1 | 0 | 1
  ): number {
    let limit = desiredTickMm;

    if (dx < 0) limit = Math.min(limit, ox);
    if (dx > 0) limit = Math.min(limit, sheetWidthMm - ox);
    if (dy < 0) limit = Math.min(limit, oy);
    if (dy > 0) limit = Math.min(limit, sheetHeightMm - oy);

    for (const b of boxes) {
      const bx1 = b.tile.xMm;
      const by1 = b.tile.yMm;
      const bx2 = bx1 + b.placedW;
      const by2 = by1 + b.placedH;

      // Check if segment starting at (ox, oy) in direction (dx, dy) would enter interior of box b
      if (dx !== 0) {
        if (oy > by1 + eps && oy < by2 - eps) {
          if (dx < 0 && bx2 <= ox + eps) {
            limit = Math.min(limit, Math.max(0, ox - bx2 - 0.1));
          } else if (dx > 0 && bx1 >= ox - eps) {
            limit = Math.min(limit, Math.max(0, bx1 - ox - 0.1));
          }
        }
      }
      if (dy !== 0) {
        if (ox > bx1 + eps && ox < bx2 - eps) {
          if (dy < 0 && by2 <= oy + eps) {
            limit = Math.min(limit, Math.max(0, oy - by2 - 0.1));
          } else if (dy > 0 && by1 >= oy - eps) {
            limit = Math.min(limit, Math.max(0, by1 - oy - 0.1));
          }
        }
      }
    }
    return limit;
  }

  for (const b of boxes) {
    const x1 = b.tile.xMm;
    const y1 = b.tile.yMm;
    const x2 = x1 + b.placedW;
    const y2 = y1 + b.placedH;

    const corners: Array<{ x: number; y: number; dx: -1 | 1; dy: -1 | 1 }> = [
      { x: x1, y: y1, dx: -1, dy: -1 },
      { x: x2, y: y1, dx: 1, dy: -1 },
      { x: x1, y: y2, dx: -1, dy: 1 },
      { x: x2, y: y2, dx: 1, dy: 1 },
    ];

    for (const c of corners) {
      const lenX = maxClearDistance(c.x, c.y, c.dx, 0);
      if (lenX > 0.3) {
        lines.push({ x1: c.x, y1: c.y, x2: c.x + c.dx * lenX, y2: c.y });
      }
      const lenY = maxClearDistance(c.x, c.y, 0, c.dy);
      if (lenY > 0.3) {
        lines.push({ x1: c.x, y1: c.y, x2: c.x, y2: c.y + c.dy * lenY });
      }
    }
  }

  return lines;
}

function drawCutLinesOnCanvas(
  ctx: CanvasRenderingContext2D,
  mode: CutLinesMode,
  boxes: PlacedTileBox[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  dpi: number
): void {
  if (mode === 'none' || boxes.length === 0) return;

  const pxPerMm = dpi / MM_PER_INCH;
  ctx.save();

  if (mode === 'grid') {
    ctx.strokeStyle = '#CCCCCC';
    ctx.lineWidth = Math.max(1, 0.15 * pxPerMm);
    for (const b of boxes) {
      const x = Math.round(b.tile.xMm * pxPerMm);
      const y = Math.round(b.tile.yMm * pxPerMm);
      const w = Math.round(b.placedW * pxPerMm);
      const h = Math.round(b.placedH * pxPerMm);
      ctx.strokeRect(x, y, w, h);
    }
  } else if (mode === 'corners') {
    ctx.strokeStyle = '#666666';
    ctx.lineWidth = Math.max(1, 0.1 * pxPerMm);
    const ticks = computeSafeCornerTicks(boxes, sheetWidthMm, sheetHeightMm, 2.5);
    ctx.beginPath();
    for (const t of ticks) {
      ctx.moveTo(t.x1 * pxPerMm, t.y1 * pxPerMm);
      ctx.lineTo(t.x2 * pxPerMm, t.y2 * pxPerMm);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawCutLinesOnPdf(
  doc: jsPDF,
  mode: CutLinesMode,
  boxes: PlacedTileBox[],
  sheetWidthMm: number,
  sheetHeightMm: number
): void {
  if (mode === 'none' || boxes.length === 0) return;

  if (mode === 'grid') {
    doc.setDrawColor(204, 204, 204);
    doc.setLineWidth(0.15);
    for (const b of boxes) {
      doc.rect(b.tile.xMm, b.tile.yMm, b.placedW, b.placedH, 'S');
    }
  } else if (mode === 'corners') {
    doc.setDrawColor(102, 102, 102);
    doc.setLineWidth(0.12);
    const ticks = computeSafeCornerTicks(boxes, sheetWidthMm, sheetHeightMm, 2.5);
    for (const t of ticks) {
      doc.line(t.x1, t.y1, t.x2, t.y2);
    }
  }
}

async function renderRasterPageBlob(
  boxes: PlacedTileBox[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  settings: SheetSettings,
  options: ExportOptions,
  onTileProgress: () => void
): Promise<Blob> {
  const sheetWpx = mmToPx(sheetWidthMm, options.dpi);
  const sheetHpx = mmToPx(sheetHeightMm, options.dpi);

  if (sheetWpx * sheetHpx > MAX_CANVAS_PIXELS_SAFE * 2.5) {
    throw new Error(
      'Размер растрового листа слишком велик для памяти браузера. Выберите 300 DPI или формат PDF.'
    );
  }

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = sheetWpx;
  sheetCanvas.height = sheetHpx;
  const ctx = sheetCanvas.getContext('2d');
  if (!ctx) {
    throw new Error(
      'Браузер не смог выделить память под холст такого размера. Попробуйте 300 DPI или PDF.'
    );
  }

  // Always fill clean white paper background (protects JPEG from black regions)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, sheetWpx, sheetHpx);

  for (const b of boxes) {
    const props = resolveTileProps(b.tile, b.asset);
    const tileWpx = mmToPx(b.unrotatedW, options.dpi);
    const tileHpx = mmToPx(b.unrotatedH, options.dpi);

    const tileCanvas = await renderTileFromMaster(
      b.asset,
      b.unrotatedW,
      b.unrotatedH,
      props.crop,
      props.adjustments,
      tileWpx,
      tileHpx
    );

    const destX = Math.round((b.tile.xMm / MM_PER_INCH) * options.dpi);
    const destY = Math.round((b.tile.yMm / MM_PER_INCH) * options.dpi);

    if (b.tile.rotated) {
      ctx.save();
      ctx.translate(destX + tileHpx, destY);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(tileCanvas, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(tileCanvas, destX, destY);
    }

    tileCanvas.width = 0;
    tileCanvas.height = 0;
    onTileProgress();
    await new Promise((r) => setTimeout(r, 0));
  }

  drawCutLinesOnCanvas(ctx, settings.cutLines, boxes, sheetWidthMm, sheetHeightMm, options.dpi);

  const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = options.format === 'jpeg' ? options.jpegQuality : undefined;

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    sheetCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Не удалось закодировать итоговое изображение'));
      },
      mime,
      quality
    );
  });

  sheetCanvas.width = 0;
  sheetCanvas.height = 0;

  const buffer = await rawBlob.arrayBuffer();
  const patchedBuffer =
    options.format === 'png'
      ? setPngDpi(buffer, options.dpi)
      : setJpegDpi(buffer, options.dpi);

  return new Blob([patchedBuffer], { type: mime });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportCollage(
  placedTiles: PrintTile[],
  assetsById: Map<string, PhotoAsset>,
  pageCount: number,
  sheetWidthMm: number,
  sheetHeightMm: number,
  settings: SheetSettings,
  options: ExportOptions,
  onProgress: (p: ExportProgress) => void
): Promise<void> {
  const pagesToExport =
    options.scope === 'current' || pageCount <= 1
      ? [Math.max(0, Math.min(pageCount - 1, options.currentPageIndex))]
      : Array.from({ length: pageCount }, (_, i) => i);

  const totalTiles = pagesToExport.reduce(
    (sum, pIdx) => sum + placedTiles.filter((t) => t.pageIndex === pIdx).length,
    0
  );
  const totalSteps = Math.max(1, totalTiles);
  let doneSteps = 0;

  const advance = (msg: string) => {
    doneSteps++;
    onProgress({
      percent: Math.min(98, Math.round((doneSteps / totalSteps) * 100)),
      message: msg,
    });
  };

  const sizeTag = `${Math.round(sheetWidthMm)}x${Math.round(sheetHeightMm)}mm_${options.dpi}dpi`;

  if (options.format === 'pdf') {
    onProgress({ percent: 2, message: 'Подготовка PDF-документа...' });

    const orientation = sheetWidthMm > sheetHeightMm ? 'landscape' : 'portrait';
    const doc = new jsPDF({
      orientation,
      unit: 'mm',
      format: [sheetWidthMm, sheetHeightMm],
      compress: true,
    });

    for (let i = 0; i < pagesToExport.length; i++) {
      const pageIdx = pagesToExport[i];
      if (i > 0) {
        doc.addPage([sheetWidthMm, sheetHeightMm], orientation);
      }

      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, sheetWidthMm, sheetHeightMm, 'F');

      const boxes = getPlacedBoxesForPage(placedTiles, assetsById, pageIdx);

      for (const b of boxes) {
        const props = resolveTileProps(b.tile, b.asset);
        const tileWpx = mmToPx(b.unrotatedW, options.dpi);
        const tileHpx = mmToPx(b.unrotatedH, options.dpi);

        const rendered = await renderTileFromMaster(
          b.asset,
          b.unrotatedW,
          b.unrotatedH,
          props.crop,
          props.adjustments,
          tileWpx,
          tileHpx
        );

        const orientedCanvas = b.tile.rotated ? rotateCanvas90CW(rendered) : rendered;
        if (orientedCanvas !== rendered) {
          rendered.width = 0;
          rendered.height = 0;
        }

        const dataUrl = orientedCanvas.toDataURL('image/png');
        orientedCanvas.width = 0;
        orientedCanvas.height = 0;

        doc.addImage(
          dataUrl,
          'PNG',
          b.tile.xMm,
          b.tile.yMm,
          b.placedW,
          b.placedH,
          undefined,
          'FAST'
        );

        advance(`Обработка фото (лист ${pageIdx + 1} из ${pagesToExport.length})...`);
        await new Promise((r) => setTimeout(r, 0));
      }

      drawCutLinesOnPdf(doc, settings.cutLines, boxes, sheetWidthMm, sheetHeightMm);
    }

    onProgress({ percent: 99, message: 'Формирование PDF...' });
    const pdfBlob = doc.output('blob');
    triggerDownload(pdfBlob, `PrintGrid_${sizeTag}.pdf`);
    onProgress({ percent: 100, message: 'Готово!' });
    return;
  }

  // PNG or JPEG
  const ext = options.format === 'png' ? 'png' : 'jpg';
  if (pagesToExport.length === 1) {
    const pageIdx = pagesToExport[0];
    const boxes = getPlacedBoxesForPage(placedTiles, assetsById, pageIdx);
    onProgress({ percent: 5, message: `Рендеринг листа ${pageIdx + 1}...` });

    const blob = await renderRasterPageBlob(
      boxes,
      sheetWidthMm,
      sheetHeightMm,
      settings,
      options,
      () => advance(`Обработка фото...`)
    );

    const suffix = pageCount > 1 ? `_list${pageIdx + 1}` : '';
    triggerDownload(blob, `PrintGrid_${sizeTag}${suffix}.${ext}`);
    onProgress({ percent: 100, message: 'Готово!' });
    return;
  }

  // Multiple sheets -> ZIP archive
  const zip = new JSZip();
  for (const pageIdx of pagesToExport) {
    const boxes = getPlacedBoxesForPage(placedTiles, assetsById, pageIdx);
    const blob = await renderRasterPageBlob(
      boxes,
      sheetWidthMm,
      sheetHeightMm,
      settings,
      options,
      () => advance(`Обработка листа ${pageIdx + 1} из ${pagesToExport.length}...`)
    );
    zip.file(`PrintGrid_list_${pageIdx + 1}_${sizeTag}.${ext}`, blob);
  }

  onProgress({ percent: 99, message: 'Упаковка ZIP-архива...' });
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(zipBlob, `PrintGrid_${sizeTag}_${pagesToExport.length}lists.zip`);
  onProgress({ percent: 100, message: 'Готово!' });
}
