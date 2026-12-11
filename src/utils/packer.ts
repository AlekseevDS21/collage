import { MAX_PAGES_LIMIT } from '../constants/presets';
import type { PackResult, PhotoAsset, PrintTile, SheetSettings } from '../types/collage';
import { resolveTileProps } from './cropMath';

const EPS = 1e-6;

interface PackItem {
  tile: PrintTile;
  widthMm: number;
  heightMm: number;
}

interface PlacedRect {
  item: PackItem;
  xMm: number;
  yMm: number;
  placedW: number;
  placedH: number;
  rotated: boolean;
}

interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type MaxRectsHeuristic = 'bssf' | 'baf' | 'bl';

function roundMm(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function resolveSheetDimensions(
  settings: SheetSettings,
  overrideOrientation?: 'portrait' | 'landscape'
): { widthMm: number; heightMm: number; orientation: 'portrait' | 'landscape' } {
  const minSide = Math.max(10, Math.min(settings.widthMm, settings.heightMm));
  const maxSide = Math.max(10, Math.max(settings.widthMm, settings.heightMm));
  const target =
    overrideOrientation ??
    (settings.orientation === 'landscape' ? 'landscape' : 'portrait');

  if (target === 'landscape') {
    return { widthMm: maxSide, heightMm: minSide, orientation: 'landscape' };
  }
  return { widthMm: minSide, heightMm: maxSide, orientation: 'portrait' };
}

function canFitSingleItem(
  itemW: number,
  itemH: number,
  usableW: number,
  usableH: number
): boolean {
  if (usableW <= 0 || usableH <= 0) return false;
  const fitsNormal = itemW <= usableW + EPS && itemH <= usableH + EPS;
  const fitsRotated = itemH <= usableW + EPS && itemW <= usableH + EPS;
  return fitsNormal || fitsRotated;
}

function countGrid(usable: number, item: number, gap: number): number {
  if (item > usable + EPS) return 0;
  return Math.max(0, Math.floor((usable + gap + EPS) / (item + gap)));
}

function buildUniformGridCandidate(
  items: PackItem[],
  usableW: number,
  usableH: number,
  marginMm: number,
  gapMm: number,
  rotated: boolean
): PlacedRect[] {
  if (items.length === 0) return [];
  const baseW = items[0].widthMm;
  const baseH = items[0].heightMm;
  const w = rotated ? baseH : baseW;
  const h = rotated ? baseW : baseH;

  const cols = countGrid(usableW, w, gapMm);
  const rows = countGrid(usableH, h, gapMm);
  const placed: PlacedRect[] = [];

  let idx = 0;
  for (let r = 0; r < rows && idx < items.length; r++) {
    for (let c = 0; c < cols && idx < items.length; c++) {
      const xMm = roundMm(marginMm + c * (w + gapMm));
      const yMm = roundMm(marginMm + r * (h + gapMm));
      placed.push({
        item: items[idx++],
        xMm,
        yMm,
        placedW: w,
        placedH: h,
        rotated,
      });
    }
  }
  return placed;
}

function buildUniformHybridXCandidate(
  items: PackItem[],
  usableW: number,
  usableH: number,
  marginMm: number,
  gapMm: number,
  firstRotated: boolean
): PlacedRect[] {
  if (items.length === 0) return [];
  const baseW = items[0].widthMm;
  const baseH = items[0].heightMm;

  const w1 = firstRotated ? baseH : baseW;
  const h1 = firstRotated ? baseW : baseH;
  const w2 = firstRotated ? baseW : baseH;
  const h2 = firstRotated ? baseH : baseW;

  const maxCols1 = countGrid(usableW, w1, gapMm);
  const rows1 = countGrid(usableH, h1, gapMm);
  const rows2 = countGrid(usableH, h2, gapMm);

  let best: PlacedRect[] = [];

  for (let cols1 = 0; cols1 <= maxCols1; cols1++) {
    const usedW1 = cols1 > 0 ? cols1 * w1 + (cols1 - 1) * gapMm : 0;
    const remStartX = cols1 > 0 ? usedW1 + gapMm : 0;
    const remW = usableW - remStartX;
    const cols2 = remW > 0 ? countGrid(remW, w2, gapMm) : 0;

    const totalCap = cols1 * rows1 + cols2 * rows2;
    if (totalCap <= best.length) continue;

    const candidate: PlacedRect[] = [];
    let idx = 0;

    for (let c = 0; c < cols1 && idx < items.length; c++) {
      for (let r = 0; r < rows1 && idx < items.length; r++) {
        candidate.push({
          item: items[idx++],
          xMm: roundMm(marginMm + c * (w1 + gapMm)),
          yMm: roundMm(marginMm + r * (h1 + gapMm)),
          placedW: w1,
          placedH: h1,
          rotated: firstRotated,
        });
      }
    }

    for (let c = 0; c < cols2 && idx < items.length; c++) {
      for (let r = 0; r < rows2 && idx < items.length; r++) {
        candidate.push({
          item: items[idx++],
          xMm: roundMm(marginMm + remStartX + c * (w2 + gapMm)),
          yMm: roundMm(marginMm + r * (h2 + gapMm)),
          placedW: w2,
          placedH: h2,
          rotated: !firstRotated,
        });
      }
    }

    if (candidate.length > best.length) {
      best = candidate;
    }
  }

  return best;
}

function buildUniformHybridYCandidate(
  items: PackItem[],
  usableW: number,
  usableH: number,
  marginMm: number,
  gapMm: number,
  firstRotated: boolean
): PlacedRect[] {
  if (items.length === 0) return [];
  const baseW = items[0].widthMm;
  const baseH = items[0].heightMm;

  const w1 = firstRotated ? baseH : baseW;
  const h1 = firstRotated ? baseW : baseH;
  const w2 = firstRotated ? baseW : baseH;
  const h2 = firstRotated ? baseH : baseW;

  const maxRows1 = countGrid(usableH, h1, gapMm);
  const cols1 = countGrid(usableW, w1, gapMm);
  const cols2 = countGrid(usableW, w2, gapMm);

  let best: PlacedRect[] = [];

  for (let rows1 = 0; rows1 <= maxRows1; rows1++) {
    const usedH1 = rows1 > 0 ? rows1 * h1 + (rows1 - 1) * gapMm : 0;
    const remStartY = rows1 > 0 ? usedH1 + gapMm : 0;
    const remH = usableH - remStartY;
    const rows2 = remH > 0 ? countGrid(remH, h2, gapMm) : 0;

    const totalCap = rows1 * cols1 + rows2 * cols2;
    if (totalCap <= best.length) continue;

    const candidate: PlacedRect[] = [];
    let idx = 0;

    for (let r = 0; r < rows1 && idx < items.length; r++) {
      for (let c = 0; c < cols1 && idx < items.length; c++) {
        candidate.push({
          item: items[idx++],
          xMm: roundMm(marginMm + c * (w1 + gapMm)),
          yMm: roundMm(marginMm + r * (h1 + gapMm)),
          placedW: w1,
          placedH: h1,
          rotated: firstRotated,
        });
      }
    }

    for (let r = 0; r < rows2 && idx < items.length; r++) {
      for (let c = 0; c < cols2 && idx < items.length; c++) {
        candidate.push({
          item: items[idx++],
          xMm: roundMm(marginMm + c * (w2 + gapMm)),
          yMm: roundMm(marginMm + remStartY + r * (h2 + gapMm)),
          placedW: w2,
          placedH: h2,
          rotated: !firstRotated,
        });
      }
    }

    if (candidate.length > best.length) {
      best = candidate;
    }
  }

  return best;
}

function rectsOverlap(a: FreeRect, b: FreeRect): boolean {
  return (
    a.x < b.x + b.w - EPS &&
    a.x + a.w > b.x + EPS &&
    a.y < b.y + b.h - EPS &&
    a.y + a.h > b.y + EPS
  );
}

function isContainedIn(a: FreeRect, b: FreeRect): boolean {
  return (
    a.x >= b.x - EPS &&
    a.y >= b.y - EPS &&
    a.x + a.w <= b.x + b.w + EPS &&
    a.y + a.h <= b.y + b.h + EPS
  );
}

function packSinglePageMaxRects(
  items: PackItem[],
  usableW: number,
  usableH: number,
  marginMm: number,
  gapMm: number,
  heuristic: MaxRectsHeuristic
): PlacedRect[] {
  // Expand bin and items by gapMm so edge items require 0 trailing gap while interior items maintain >= gapMm
  const binW = usableW + gapMm;
  const binH = usableH + gapMm;
  let freeRects: FreeRect[] = [{ x: 0, y: 0, w: binW, h: binH }];
  const placed: PlacedRect[] = [];

  for (const item of items) {
    const candidates: Array<{
      x: number;
      y: number;
      w: number;
      h: number;
      placedW: number;
      placedH: number;
      rotated: boolean;
      score1: number;
      score2: number;
    }> = [];

    const orientations: Array<{ pw: number; ph: number; rotated: boolean }> = [
      { pw: item.widthMm, ph: item.heightMm, rotated: false },
    ];
    if (Math.abs(item.widthMm - item.heightMm) > 1e-4) {
      orientations.push({ pw: item.heightMm, ph: item.widthMm, rotated: true });
    }

    for (const ori of orientations) {
      const boxW = ori.pw + gapMm;
      const boxH = ori.ph + gapMm;

      for (const fr of freeRects) {
        if (boxW <= fr.w + EPS && boxH <= fr.h + EPS) {
          let score1 = 0;
          let score2 = 0;

          if (heuristic === 'bssf') {
            const leftoverH = Math.abs(fr.w - boxW);
            const leftoverV = Math.abs(fr.h - boxH);
            score1 = Math.min(leftoverH, leftoverV);
            score2 = Math.max(leftoverH, leftoverV);
          } else if (heuristic === 'baf') {
            const areaFit = fr.w * fr.h - boxW * boxH;
            const shortSide = Math.min(Math.abs(fr.w - boxW), Math.abs(fr.h - boxH));
            score1 = areaFit;
            score2 = shortSide;
          } else {
            // Top-Left ('bl' in top-down screen coordinates)
            score1 = fr.y;
            score2 = fr.x;
          }

          candidates.push({
            x: fr.x,
            y: fr.y,
            w: boxW,
            h: boxH,
            placedW: ori.pw,
            placedH: ori.ph,
            rotated: ori.rotated,
            score1,
            score2,
          });
        }
      }
    }

    if (candidates.length === 0) {
      continue;
    }

    candidates.sort((a, b) => {
      if (Math.abs(a.score1 - b.score1) > EPS) return a.score1 - b.score1;
      if (Math.abs(a.score2 - b.score2) > EPS) return a.score2 - b.score2;
      // Prefer unrotated on exact ties
      if (a.rotated !== b.rotated) return a.rotated ? 1 : -1;
      if (Math.abs(a.y - b.y) > EPS) return a.y - b.y;
      return a.x - b.x;
    });

    const best = candidates[0];
    const usedRect: FreeRect = { x: best.x, y: best.y, w: best.w, h: best.h };

    // Clamp placed coordinates slightly if within floating epsilon of usable boundary
    const xPos = Math.min(usableW - best.placedW, best.x);
    const yPos = Math.min(usableH - best.placedH, best.y);

    placed.push({
      item,
      xMm: roundMm(marginMm + Math.max(0, xPos)),
      yMm: roundMm(marginMm + Math.max(0, yPos)),
      placedW: best.placedW,
      placedH: best.placedH,
      rotated: best.rotated,
    });

    // Split freeRects intersecting usedRect
    const nextFree: FreeRect[] = [];
    for (const fr of freeRects) {
      if (!rectsOverlap(fr, usedRect)) {
        nextFree.push(fr);
        continue;
      }

      if (usedRect.x > fr.x + EPS) {
        nextFree.push({
          x: fr.x,
          y: fr.y,
          w: usedRect.x - fr.x,
          h: fr.h,
        });
      }
      if (usedRect.x + usedRect.w < fr.x + fr.w - EPS) {
        nextFree.push({
          x: usedRect.x + usedRect.w,
          y: fr.y,
          w: fr.x + fr.w - (usedRect.x + usedRect.w),
          h: fr.h,
        });
      }
      if (usedRect.y > fr.y + EPS) {
        nextFree.push({
          x: fr.x,
          y: fr.y,
          w: fr.w,
          h: usedRect.y - fr.y,
        });
      }
      if (usedRect.y + usedRect.h < fr.y + fr.h - EPS) {
        nextFree.push({
          x: fr.x,
          y: usedRect.y + usedRect.h,
          w: fr.w,
          h: fr.y + fr.h - (usedRect.y + usedRect.h),
        });
      }
    }

    // Prune contained free rectangles
    const pruned: FreeRect[] = [];
    for (let i = 0; i < nextFree.length; i++) {
      let contained = false;
      for (let j = 0; j < nextFree.length; j++) {
        if (i !== j && isContainedIn(nextFree[i], nextFree[j])) {
          contained = true;
          break;
        }
      }
      if (!contained && nextFree[i].w > EPS && nextFree[i].h > EPS) {
        pruned.push(nextFree[i]);
      }
    }
    freeRects = pruned;
  }

  return placed;
}

function areAllSameSize(items: PackItem[]): boolean {
  if (items.length <= 1) return true;
  const w0 = items[0].widthMm;
  const h0 = items[0].heightMm;
  return items.every(
    (it) => Math.abs(it.widthMm - w0) < 1e-3 && Math.abs(it.heightMm - h0) < 1e-3
  );
}

function scorePagePlacement(placed: PlacedRect[]): {
  count: number;
  area: number;
  cutLineComplexity: number;
} {
  const count = placed.length;
  const area = placed.reduce((sum, p) => sum + p.placedW * p.placedH, 0);
  // Fewer distinct X and Y edges means straighter, cleaner guillotine cuts for scissors
  const xs = new Set(placed.map((p) => p.xMm.toFixed(2)));
  const ys = new Set(placed.map((p) => p.yMm.toFixed(2)));
  const cutLineComplexity = xs.size + ys.size;
  return { count, area, cutLineComplexity };
}

function isBetterSinglePage(a: PlacedRect[], b: PlacedRect[]): boolean {
  const sa = scorePagePlacement(a);
  const sb = scorePagePlacement(b);
  if (sa.count !== sb.count) return sa.count > sb.count;
  if (Math.abs(sa.area - sb.area) > 0.01) return sa.area > sb.area;
  return sa.cutLineComplexity < sb.cutLineComplexity;
}

function sortPackItems(items: PackItem[], mode: 'maxSide' | 'area' | 'height' | 'perim'): PackItem[] {
  return [...items].sort((a, b) => {
    if (mode === 'maxSide') {
      const da = Math.max(a.widthMm, a.heightMm);
      const db = Math.max(b.widthMm, b.heightMm);
      if (Math.abs(db - da) > 1e-4) return db - da;
      return b.widthMm * b.heightMm - a.widthMm * a.heightMm;
    }
    if (mode === 'area') {
      const da = a.widthMm * a.heightMm;
      const db = b.widthMm * b.heightMm;
      if (Math.abs(db - da) > 1e-4) return db - da;
      return Math.max(b.widthMm, b.heightMm) - Math.max(a.widthMm, a.heightMm);
    }
    if (mode === 'height') {
      if (Math.abs(b.heightMm - a.heightMm) > 1e-4) return b.heightMm - a.heightMm;
      return b.widthMm - a.widthMm;
    }
    const pa = a.widthMm + a.heightMm;
    const pb = b.widthMm + b.heightMm;
    if (Math.abs(pb - pa) > 1e-4) return pb - pa;
    return b.widthMm * b.heightMm - a.widthMm * a.heightMm;
  });
}

function packBestSinglePage(
  items: PackItem[],
  usableW: number,
  usableH: number,
  marginMm: number,
  gapMm: number
): PlacedRect[] {
  if (items.length === 0) return [];

  let best: PlacedRect[] = [];

  if (areAllSameSize(items)) {
    const candidates = [
      buildUniformGridCandidate(items, usableW, usableH, marginMm, gapMm, false),
      buildUniformGridCandidate(items, usableW, usableH, marginMm, gapMm, true),
      buildUniformHybridXCandidate(items, usableW, usableH, marginMm, gapMm, false),
      buildUniformHybridXCandidate(items, usableW, usableH, marginMm, gapMm, true),
      buildUniformHybridYCandidate(items, usableW, usableH, marginMm, gapMm, false),
      buildUniformHybridYCandidate(items, usableW, usableH, marginMm, gapMm, true),
    ];
    for (const c of candidates) {
      if (c.length > 0 && (best.length === 0 || isBetterSinglePage(c, best))) {
        best = c;
      }
    }
  }

  const sortModes: Array<'maxSide' | 'area' | 'height' | 'perim'> = [
    'maxSide',
    'area',
    'height',
    'perim',
  ];
  const heuristics: MaxRectsHeuristic[] = ['bssf', 'baf', 'bl'];

  for (const sm of sortModes) {
    const sorted = sortPackItems(items, sm);
    for (const h of heuristics) {
      const candidate = packSinglePageMaxRects(sorted, usableW, usableH, marginMm, gapMm, h);
      if (candidate.length > 0 && (best.length === 0 || isBetterSinglePage(candidate, best))) {
        best = candidate;
      }
    }
  }

  return best;
}

function runPackForOrientation(
  allItems: PackItem[],
  sheetW: number,
  sheetH: number,
  resolvedOrientation: 'portrait' | 'landscape',
  settings: SheetSettings
): PackResult {
  const marginMm = Math.max(0, settings.marginMm);
  const gapMm = Math.max(0, settings.gapMm);
  const usableW = sheetW - marginMm * 2;
  const usableH = sheetH - marginMm * 2;

  const oversizeTiles: PrintTile[] = [];
  let remaining: PackItem[] = [];

  for (const item of allItems) {
    if (canFitSingleItem(item.widthMm, item.heightMm, usableW, usableH)) {
      remaining.push(item);
    } else {
      oversizeTiles.push({
        ...item.tile,
        pageIndex: -1,
        xMm: 0,
        yMm: 0,
        rotated: false,
        unplacedReason: 'oversize',
        manualMoved: false,
      });
    }
  }

  const placedTiles: PrintTile[] = [];
  const maxPages = settings.placementMode === 'single' ? 1 : MAX_PAGES_LIMIT;
  let pageIndex = 0;

  while (remaining.length > 0 && pageIndex < maxPages) {
    const pagePlaced = packBestSinglePage(remaining, usableW, usableH, marginMm, gapMm);
    if (pagePlaced.length === 0) {
      break;
    }

    const placedIds = new Set(pagePlaced.map((p) => p.item.tile.id));
    for (const p of pagePlaced) {
      placedTiles.push({
        ...p.item.tile,
        pageIndex,
        xMm: p.xMm,
        yMm: p.yMm,
        rotated: p.rotated,
        unplacedReason: undefined,
        manualMoved: false,
      });
    }

    remaining = remaining.filter((it) => !placedIds.has(it.tile.id));
    pageIndex++;
  }

  const overflowTiles: PrintTile[] = remaining.map((it) => ({
    ...it.tile,
    pageIndex: -1,
    xMm: 0,
    yMm: 0,
    rotated: false,
    unplacedReason: 'overflow',
    manualMoved: false,
  }));

  const unplacedTiles = [...oversizeTiles, ...overflowTiles];
  const pageCount = Math.max(1, pageIndex);
  const totalSheetArea = sheetW * sheetH * pageCount;
  const placedArea = placedTiles.reduce((sum, t) => {
    const item = allItems.find((i) => i.tile.id === t.id);
    if (!item) return sum;
    return sum + item.widthMm * item.heightMm;
  }, 0);
  const fillPercent =
    totalSheetArea > 0 ? Math.min(100, Math.round((placedArea / totalSheetArea) * 100)) : 0;

  const firstPageCount = placedTiles.filter((t) => t.pageIndex === 0).length;

  return {
    placedTiles,
    unplacedTiles,
    pageCount,
    sheetWidthMm: sheetW,
    sheetHeightMm: sheetH,
    resolvedOrientation,
    fillPercent,
    maxSinglePageCapacity: firstPageCount,
  };
}

function isBetterPackResult(a: PackResult, b: PackResult): boolean {
  // 1) More tiles placed
  if (a.placedTiles.length !== b.placedTiles.length) {
    return a.placedTiles.length > b.placedTiles.length;
  }
  // 2) Fewer pages used
  if (a.pageCount !== b.pageCount) {
    return a.pageCount < b.pageCount;
  }
  // 3) Higher fill percentage
  if (a.fillPercent !== b.fillPercent) {
    return a.fillPercent > b.fillPercent;
  }
  // 4) More tiles on first page
  if (a.maxSinglePageCapacity !== b.maxSinglePageCapacity) {
    return a.maxSinglePageCapacity > b.maxSinglePageCapacity;
  }
  return false;
}

export function packTiles(
  tiles: PrintTile[],
  assetsById: Map<string, PhotoAsset>,
  settings: SheetSettings
): PackResult {
  const packItems: PackItem[] = [];
  for (const tile of tiles) {
    const asset = assetsById.get(tile.assetId);
    if (!asset) continue;
    const props = resolveTileProps(tile, asset);
    packItems.push({
      tile,
      widthMm: Math.max(1, props.widthMm),
      heightMm: Math.max(1, props.heightMm),
    });
  }

  if (settings.orientation === 'auto') {
    const portraitDims = resolveSheetDimensions(settings, 'portrait');
    const landscapeDims = resolveSheetDimensions(settings, 'landscape');

    const portraitResult = runPackForOrientation(
      packItems,
      portraitDims.widthMm,
      portraitDims.heightMm,
      'portrait',
      settings
    );

    if (Math.abs(portraitDims.widthMm - landscapeDims.widthMm) < 1e-4) {
      return portraitResult;
    }

    const landscapeResult = runPackForOrientation(
      packItems,
      landscapeDims.widthMm,
      landscapeDims.heightMm,
      'landscape',
      settings
    );

    return isBetterPackResult(landscapeResult, portraitResult)
      ? landscapeResult
      : portraitResult;
  }

  const dims = resolveSheetDimensions(settings);
  return runPackForOrientation(packItems, dims.widthMm, dims.heightMm, dims.orientation, settings);
}

/**
 * Generates synchronized PrintTile instances from PhotoAssets while preserving existing
 * per-copy unlink overrides & crop settings when copies count increases or decreases.
 */
export function syncTilesWithAssets(
  assets: PhotoAsset[],
  existingTiles: PrintTile[]
): PrintTile[] {
  const byAssetAndIndex = new Map<string, PrintTile>();
  for (const tile of existingTiles) {
    byAssetAndIndex.set(`${tile.assetId}::${tile.copyIndex}`, tile);
  }

  const nextTiles: PrintTile[] = [];
  for (const asset of assets) {
    const count = Math.max(0, Math.min(200, Math.round(asset.copies)));
    for (let i = 0; i < count; i++) {
      const prev = byAssetAndIndex.get(`${asset.id}::${i}`);
      if (prev) {
        nextTiles.push(prev);
      } else {
        nextTiles.push({
          id: `${asset.id}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          assetId: asset.id,
          copyIndex: i,
          unlinked: false,
          pageIndex: 0,
          xMm: 0,
          yMm: 0,
          rotated: false,
        });
      }
    }
  }
  return nextTiles;
}
