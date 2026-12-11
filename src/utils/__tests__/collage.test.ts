import { describe, expect, it } from 'vitest';
import type { PhotoAsset, PrintTile, SheetSettings } from '../../types/collage';
import {
  computeEffectiveDpi,
  computeSourceCropRect,
  resolveTileProps,
  shiftCropByMm,
} from '../cropMath';
import { crc32, setJpegDpi, setPngDpi } from '../dpiMetadata';
import { packTiles } from '../packer';

function makeAsset(
  id: string,
  widthMm: number,
  heightMm: number,
  copies: number,
  natW = 3000,
  natH = 4000
): PhotoAsset {
  return {
    id,
    name: `${id}.jpg`,
    originalBlob: new Blob(['test'], { type: 'image/jpeg' }),
    naturalWidth: natW,
    naturalHeight: natH,
    widthMm,
    heightMm,
    copies,
    sharedCrop: { cx: 0.5, cy: 0.5, zoom: 1 },
    sharedAdjustments: { brightness: 0, contrast: 0 },
  };
}

function makeTiles(assets: PhotoAsset[]): PrintTile[] {
  const tiles: PrintTile[] = [];
  for (const a of assets) {
    for (let i = 0; i < a.copies; i++) {
      tiles.push({
        id: `${a.id}-${i}`,
        assetId: a.id,
        copyIndex: i,
        unlinked: false,
        pageIndex: 0,
        xMm: 0,
        yMm: 0,
        rotated: false,
      });
    }
  }
  return tiles;
}

function assertValidPacking(
  placed: PrintTile[],
  assetsById: Map<string, PhotoAsset>,
  sheetW: number,
  sheetH: number,
  margin: number,
  gap: number
) {
  const eps = 1e-4;
  const byPage = new Map<number, Array<{ x1: number; y1: number; x2: number; y2: number }>>();

  for (const t of placed) {
    const asset = assetsById.get(t.assetId)!;
    const props = resolveTileProps(t, asset);
    const pw = t.rotated ? props.heightMm : props.widthMm;
    const ph = t.rotated ? props.widthMm : props.heightMm;

    expect(t.xMm).toBeGreaterThanOrEqual(margin - eps);
    expect(t.yMm).toBeGreaterThanOrEqual(margin - eps);
    expect(t.xMm + pw).toBeLessThanOrEqual(sheetW - margin + eps);
    expect(t.yMm + ph).toBeLessThanOrEqual(sheetH - margin + eps);

    const list = byPage.get(t.pageIndex) ?? [];
    list.push({ x1: t.xMm, y1: t.yMm, x2: t.xMm + pw, y2: t.yMm + ph });
    byPage.set(t.pageIndex, list);
  }

  for (const boxes of byPage.values()) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        const overlapY = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
        const overlaps = overlapX > eps && overlapY > eps;
        expect(overlaps).toBe(false);

        // Also ensure gap is respected when projections overlap
        if (overlapX > -gap + eps && overlapY > -gap + eps) {
          // If one axis overlaps, the other axis separation must be >= gap
          if (overlapX > eps) {
            const sepY = Math.max(b.y1 - a.y2, a.y1 - b.y2);
            expect(sepY).toBeGreaterThanOrEqual(gap - eps);
          }
          if (overlapY > eps) {
            const sepX = Math.max(b.x1 - a.x2, a.x1 - b.x2);
            expect(sepX).toBeGreaterThanOrEqual(gap - eps);
          }
        }
      }
    }
  }
}

describe('Packer 2D layout', () => {
  it('fits 8 photos of 35x50 mm on 100x150 mm sheet with 0 margin & 0 gap via 90° rotation', () => {
    const asset = makeAsset('id-photo', 35, 50, 8);
    const assetsById = new Map([[asset.id, asset]]);
    const tiles = makeTiles([asset]);
    const settings: SheetSettings = {
      presetId: '10x15',
      widthMm: 100,
      heightMm: 150,
      orientation: 'portrait',
      placementMode: 'single',
      marginMm: 0,
      gapMm: 0,
      safeZoneEnabled: false,
      safeZoneMm: 3,
      cutLines: 'none',
    };

    const result = packTiles(tiles, assetsById, settings);
    expect(result.placedTiles.length).toBe(8);
    expect(result.unplacedTiles.length).toBe(0);
    expect(result.placedTiles.every((t) => t.rotated)).toBe(true);
    assertValidPacking(result.placedTiles, assetsById, 100, 150, 0, 0);
  });

  it('packs mixed sizes with margin and gap cleanly across multiple pages without overlaps or out-of-bounds', () => {
    const a1 = makeAsset('p1', 35, 45, 5);
    const a2 = makeAsset('p2', 50, 50, 3);
    const a3 = makeAsset('p3', 40, 60, 4);
    const assets = [a1, a2, a3];
    const assetsById = new Map(assets.map((a) => [a.id, a]));
    const tiles = makeTiles(assets);

    const settings: SheetSettings = {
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

    const result = packTiles(tiles, assetsById, settings);
    expect(result.placedTiles.length).toBe(12);
    expect(result.unplacedTiles.length).toBe(0);
    expect(result.pageCount).toBeGreaterThanOrEqual(2);
    assertValidPacking(
      result.placedTiles,
      assetsById,
      result.sheetWidthMm,
      result.sheetHeightMm,
      3,
      1.5
    );
  });

  it('marks oversize 200x200 mm photo on 100x150 mm sheet as oversize without hanging', () => {
    const giant = makeAsset('giant', 200, 200, 2);
    const normal = makeAsset('small', 35, 45, 2);
    const assetsById = new Map([
      [giant.id, giant],
      [normal.id, normal],
    ]);
    const tiles = makeTiles([giant, normal]);

    const settings: SheetSettings = {
      presetId: '10x15',
      widthMm: 100,
      heightMm: 150,
      orientation: 'auto',
      placementMode: 'multi',
      marginMm: 3,
      gapMm: 1.5,
      safeZoneEnabled: false,
      safeZoneMm: 3,
      cutLines: 'none',
    };

    const result = packTiles(tiles, assetsById, settings);
    expect(result.placedTiles.length).toBe(2);
    expect(result.unplacedTiles.length).toBe(2);
    expect(result.unplacedTiles.every((t) => t.unplacedReason === 'oversize')).toBe(true);
  });
});

describe('Binary DPI Metadata Patching', () => {
  it('writes 300 DPI into existing JFIF APP0 segment', () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xe0, 0x00, 0x10, // APP0 len=16
      0x4a, 0x46, 0x49, 0x46, 0x00, // JFIF\0
      0x01, 0x01, // version
      0x00, // units = 0 (aspect)
      0x00, 0x01, // Xdensity = 1
      0x00, 0x01, // Ydensity = 1
      0x00, 0x00, // thumb
      0xff, 0xd9, // EOI
    ]);

    const patched = new Uint8Array(setJpegDpi(jpeg.buffer, 300));
    expect(patched.length).toBe(jpeg.length);
    expect(patched[2]).toBe(0xff);
    expect(patched[3]).toBe(0xe0);
    expect(patched[13]).toBe(0x01); // offset + 11 (2 + 11 = 13)
    expect((patched[14] << 8) | patched[15]).toBe(300);
    expect((patched[16] << 8) | patched[17]).toBe(300);
  });

  it('inserts JFIF APP0 segment with 300 DPI when APP0 is missing', () => {
    const jpegNoApp0 = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xdb, 0x00, 0x04, 0x00, 0x00, // DQT
      0xff, 0xd9, // EOI
    ]);

    const patched = new Uint8Array(setJpegDpi(jpegNoApp0.buffer, 300));
    expect(patched.length).toBe(jpegNoApp0.length + 18);
    expect(patched[0]).toBe(0xff);
    expect(patched[1]).toBe(0xd8);
    expect(patched[2]).toBe(0xff);
    expect(patched[3]).toBe(0xe0);
    expect(String.fromCharCode(...patched.subarray(6, 10))).toBe('JFIF');
    expect(patched[13]).toBe(0x01);
    expect((patched[14] << 8) | patched[15]).toBe(300);
    expect((patched[16] << 8) | patched[17]).toBe(300);
  });

  it('inserts PNG pHYs chunk with 11811 px/m (300 DPI) and valid CRC-32', () => {
    // Minimal valid PNG prefix: signature + 13-byte IHDR + IEND
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      // IHDR
      0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x02, 0x00, 0x00, 0x00,
      0x90, 0x77, 0x53, 0xde,
      // IEND
      0x00, 0x00, 0x00, 0x00,
      0x49, 0x45, 0x4e, 0x44,
      0xae, 0x42, 0x60, 0x82,
    ]);

    const patched = new Uint8Array(setPngDpi(png.buffer, 300));
    expect(patched.length).toBe(png.length + 21);

    // pHYs chunk starts immediately after IHDR (8 + 25 = 33)
    const physOffset = 33;
    const view = new DataView(patched.buffer);
    expect(view.getUint32(physOffset, false)).toBe(9);
    expect(
      String.fromCharCode(
        patched[physOffset + 4],
        patched[physOffset + 5],
        patched[physOffset + 6],
        patched[physOffset + 7]
      )
    ).toBe('pHYs');
    expect(view.getUint32(physOffset + 8, false)).toBe(11811);
    expect(view.getUint32(physOffset + 12, false)).toBe(11811);
    expect(patched[physOffset + 16]).toBe(1);

    const expectedCrc = crc32(patched.subarray(physOffset + 4, physOffset + 17));
    expect(view.getUint32(physOffset + 17, false)).toBe(expectedCrc);
  });
});

describe('Crop math and Effective DPI', () => {
  it('never leaves blank margins even under extreme shifts', () => {
    const shifted = shiftCropByMm(
      4000,
      3000,
      35,
      50,
      { cx: 0.5, cy: 0.5, zoom: 1.5 },
      500,
      -500,
      false
    );
    const rect = computeSourceCropRect(4000, 3000, 35, 50, shifted);
    expect(rect.sx).toBeGreaterThanOrEqual(0);
    expect(rect.sy).toBeGreaterThanOrEqual(0);
    expect(rect.sx + rect.sw).toBeLessThanOrEqual(4000 + 1e-6);
    expect(rect.sy + rect.sh).toBeLessThanOrEqual(3000 + 1e-6);
  });

  it('computes accurate effective DPI with zoom', () => {
    // 35x50 mm at 300 DPI needs ~413x591 px.
    // Source 1400x2000 at zoom=1 -> sw=1400, sh=2000 -> 1400 / (35/25.4) = 1016 DPI
    const dpi1 = computeEffectiveDpi(1400, 2000, 35, 50, { cx: 0.5, cy: 0.5, zoom: 1 });
    expect(dpi1).toBe(1016);

    // At zoom=4 -> 254 DPI
    const dpi4 = computeEffectiveDpi(1400, 2000, 35, 50, { cx: 0.5, cy: 0.5, zoom: 4 });
    expect(dpi4).toBe(254);
  });
});
