import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Layers,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import type {
  CropParams,
  InteractionMode,
  PhotoAsset,
  PrintTile,
  SheetSettings,
} from '../types/collage';
import {
  clampCrop,
  clampZoom,
  computeSourceCropRect,
  resolveTileProps,
  shiftCropByMm,
} from '../utils/cropMath';
import { computeSafeCornerTicks } from '../utils/exporter';

interface SheetCanvasProps {
  sheetWidthMm: number;
  sheetHeightMm: number;
  pageCount: number;
  currentPageIndex: number;
  onChangePage: (pageIndex: number) => void;
  placedTiles: PrintTile[];
  unplacedTiles: PrintTile[];
  assetsById: Map<string, PhotoAsset>;
  settings: SheetSettings;
  interactionMode: InteractionMode;
  selectedTileId: string | null;
  onSelectTile: (tileId: string | null) => void;
  onUpdateTileCrop: (tileId: string, crop: CropParams) => void;
  onMoveTile: (tileId: string, xMm: number, yMm: number) => void;
  showIdStencil: boolean;
  onSwitchToMultiPage: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
}

const SNAP_THRESHOLD_MM = 1.8;

function findOverlappingIds(
  boxes: Array<{ id: string; x: number; y: number; w: number; h: number }>
): Set<string> {
  const overlapping = new Set<string>();
  const eps = 0.08;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const intersects =
        a.x < b.x + b.w - eps &&
        a.x + a.w > b.x + eps &&
        a.y < b.y + b.h - eps &&
        a.y + a.h > b.y + eps;
      if (intersects) {
        overlapping.add(a.id);
        overlapping.add(b.id);
      }
    }
  }
  return overlapping;
}

export const SheetCanvas: React.FC<SheetCanvasProps> = ({
  sheetWidthMm,
  sheetHeightMm,
  pageCount,
  currentPageIndex,
  onChangePage,
  placedTiles,
  unplacedTiles,
  assetsById,
  settings,
  interactionMode,
  selectedTileId,
  onSelectTile,
  onUpdateTileCrop,
  onMoveTile,
  showIdStencil,
  onSwitchToMultiPage,
  onFilesSelected,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [fitScale, setFitScale] = useState(3.2); // px per mm for "100% fit"
  const [zoomFactor, setZoomFactor] = useState(1); // relative to fitScale

  const pxPerMm = fitScale * zoomFactor;

  const computeFitScale = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const availW = Math.max(200, rect.width - 72);
    const availH = Math.max(200, rect.height - 90);
    const scale = Math.min(availW / sheetWidthMm, availH / sheetHeightMm);
    setFitScale(Math.max(1.2, Math.min(8, scale)));
  }, [sheetWidthMm, sheetHeightMm]);

  useEffect(() => {
    computeFitScale();
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => computeFitScale());
    ro.observe(el);
    return () => ro.disconnect();
  }, [computeFitScale]);

  const pageTiles = useMemo(
    () => placedTiles.filter((t) => t.pageIndex === currentPageIndex),
    [placedTiles, currentPageIndex]
  );

  const tileBoxes = useMemo(() => {
    return pageTiles
      .map((tile) => {
        const asset = assetsById.get(tile.assetId);
        if (!asset) return null;
        const props = resolveTileProps(tile, asset);
        const placedW = tile.rotated ? props.heightMm : props.widthMm;
        const placedH = tile.rotated ? props.widthMm : props.heightMm;
        return {
          tile,
          asset,
          props,
          unrotatedW: props.widthMm,
          unrotatedH: props.heightMm,
          placedW,
          placedH,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [pageTiles, assetsById]);

  const overlappingIds = useMemo(() => {
    return findOverlappingIds(
      tileBoxes.map((b) => ({
        id: b.tile.id,
        x: b.tile.xMm,
        y: b.tile.yMm,
        w: b.placedW,
        h: b.placedH,
      }))
    );
  }, [tileBoxes]);

  const cornerTicks = useMemo(() => {
    if (settings.cutLines !== 'corners') return [];
    return computeSafeCornerTicks(tileBoxes, sheetWidthMm, sheetHeightMm, 2.5);
  }, [settings.cutLines, tileBoxes, sheetWidthMm, sheetHeightMm]);

  // Keyboard arrows to nudge crop of selected tile by 0.5mm (2mm with Shift)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (interactionMode !== 'crop' || !selectedTileId) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      let dx = 0;
      let dy = 0;
      const step = e.shiftKey ? 2 : 0.5;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      const box = tileBoxes.find((b) => b.tile.id === selectedTileId);
      if (!box) return;

      e.preventDefault();
      const nextCrop = shiftCropByMm(
        box.asset.naturalWidth,
        box.asset.naturalHeight,
        box.unrotatedW,
        box.unrotatedH,
        box.props.crop,
        dx,
        dy,
        box.tile.rotated
      );
      onUpdateTileCrop(box.tile.id, nextCrop);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interactionMode, selectedTileId, tileBoxes, onUpdateTileCrop]);

  // Non-passive wheel listener on sheet for smooth crop zooming without scrolling outer container
  const tileBoxesRef = useRef(tileBoxes);
  tileBoxesRef.current = tileBoxes;
  const selectedTileIdRef = useRef(selectedTileId);
  selectedTileIdRef.current = selectedTileId;
  const interactionModeRef = useRef(interactionMode);
  interactionModeRef.current = interactionMode;

  useEffect(() => {
    const sheetEl = sheetRef.current;
    if (!sheetEl) return;

    const handleWheel = (e: WheelEvent) => {
      if (interactionModeRef.current !== 'crop') return;
      const tileEl = (e.target as HTMLElement | null)?.closest('[data-tile-id]') as
        | HTMLElement
        | null;
      const tileId = tileEl?.dataset.tileId;
      if (!tileId) return;
      if (tileId !== selectedTileIdRef.current) return;

      const box = tileBoxesRef.current.find((b) => b.tile.id === tileId);
      if (!box) return;

      e.preventDefault();
      const delta = -e.deltaY * 0.0018;
      const nextZoom = clampZoom(box.props.crop.zoom + delta);
      const clamped = clampCrop(
        box.asset.naturalWidth,
        box.asset.naturalHeight,
        box.unrotatedW,
        box.unrotatedH,
        {
          cx: box.props.crop.cx,
          cy: box.props.crop.cy,
          zoom: nextZoom,
        }
      );
      onUpdateTileCrop(box.tile.id, clamped);
    };

    sheetEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => sheetEl.removeEventListener('wheel', handleWheel);
  }, [onUpdateTileCrop]);

  // Pointer drag state (both crop and move modes)
  const dragRef = useRef<{
    tileId: string;
    mode: InteractionMode;
    startClientX: number;
    startClientY: number;
    startCrop: CropParams;
    startXMm: number;
    startYMm: number;
  } | null>(null);

  const handleTilePointerDown = (
    e: React.PointerEvent,
    box: (typeof tileBoxes)[number]
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectTile(box.tile.id);

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      tileId: box.tile.id,
      mode: interactionMode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: box.props.crop,
      startXMm: box.tile.xMm,
      startYMm: box.tile.yMm,
    };
  };

  const handleTilePointerMove = (
    e: React.PointerEvent,
    box: (typeof tileBoxes)[number]
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.tileId !== box.tile.id) return;

    const dxMm = (e.clientX - drag.startClientX) / pxPerMm;
    const dyMm = (e.clientY - drag.startClientY) / pxPerMm;

    if (drag.mode === 'crop') {
      const nextCrop = shiftCropByMm(
        box.asset.naturalWidth,
        box.asset.naturalHeight,
        box.unrotatedW,
        box.unrotatedH,
        drag.startCrop,
        dxMm,
        dyMm,
        box.tile.rotated
      );
      onUpdateTileCrop(box.tile.id, nextCrop);
    } else {
      let nextX = drag.startXMm + dxMm;
      let nextY = drag.startYMm + dyMm;

      // Magnetic snap candidates along X and Y
      const margin = settings.marginMm;
      const gap = settings.gapMm;
      const xCandidates = [
        0,
        margin,
        sheetWidthMm - box.placedW,
        sheetWidthMm - margin - box.placedW,
      ];
      const yCandidates = [
        0,
        margin,
        sheetHeightMm - box.placedH,
        sheetHeightMm - margin - box.placedH,
      ];

      for (const other of tileBoxes) {
        if (other.tile.id === box.tile.id) continue;
        xCandidates.push(
          other.tile.xMm,
          other.tile.xMm + other.placedW - box.placedW,
          other.tile.xMm + other.placedW + gap,
          other.tile.xMm - gap - box.placedW
        );
        yCandidates.push(
          other.tile.yMm,
          other.tile.yMm + other.placedH - box.placedH,
          other.tile.yMm + other.placedH + gap,
          other.tile.yMm - gap - box.placedH
        );
      }

      let bestXDist = SNAP_THRESHOLD_MM;
      for (const cx of xCandidates) {
        const d = Math.abs(nextX - cx);
        if (d < bestXDist) {
          bestXDist = d;
          nextX = cx;
        }
      }

      let bestYDist = SNAP_THRESHOLD_MM;
      for (const cy of yCandidates) {
        const d = Math.abs(nextY - cy);
        if (d < bestYDist) {
          bestYDist = d;
          nextY = cy;
        }
      }

      // Clamp to sheet bounds
      nextX = Math.max(0, Math.min(sheetWidthMm - box.placedW, nextX));
      nextY = Math.max(0, Math.min(sheetHeightMm - box.placedH, nextY));

      onMoveTile(box.tile.id, Math.round(nextX * 100) / 100, Math.round(nextY * 100) / 100);
    }
  };

  const handleTilePointerUp = (e: React.PointerEvent) => {
    if (dragRef.current) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragRef.current = null;
    }
  };

  const sheetWidthPx = sheetWidthMm * pxPerMm;
  const sheetHeightPx = sheetHeightMm * pxPerMm;

  // Rulers tick step
  const majorStepMm = pxPerMm >= 3 ? 10 : 20;
  const minorStepMm = 5;

  const xTicks = useMemo(() => {
    const arr: number[] = [];
    for (let m = 0; m <= sheetWidthMm + 0.01; m += minorStepMm) {
      arr.push(m);
    }
    return arr;
  }, [sheetWidthMm]);

  const yTicks = useMemo(() => {
    const arr: number[] = [];
    for (let m = 0; m <= sheetHeightMm + 0.01; m += minorStepMm) {
      arr.push(m);
    }
    return arr;
  }, [sheetHeightMm]);

  const hasOverflowOnly =
    settings.placementMode === 'single' &&
    unplacedTiles.some((t) => t.unplacedReason === 'overflow');

  return (
    <main className="flex h-full flex-col overflow-hidden bg-slate-200/75">
      {/* Top Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-3 py-1.5 backdrop-blur-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {Array.from({ length: pageCount }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onChangePage(i)}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition ${
                i === currentPageIndex
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Layers className="h-3 w-3" />
              Лист {i + 1}
            </button>
          ))}
          <span className="text-[11px] text-slate-500 pl-1 whitespace-nowrap">
            {sheetWidthMm} × {sheetHeightMm} мм
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {overlappingIds.size > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700">
              <AlertTriangle className="h-3 w-3" />
              Наложение фото
            </span>
          )}

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setZoomFactor((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100))}
              className="p-1 text-slate-600 hover:bg-slate-100 rounded-l-lg"
              title="Уменьшить масштаб"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center text-[11px] font-medium text-slate-700">
              {Math.round(zoomFactor * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomFactor((z) => Math.min(3, Math.round((z + 0.15) * 100) / 100))}
              className="p-1 text-slate-600 hover:bg-slate-100"
              title="Увеличить масштаб"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomFactor(1)}
              className="inline-flex items-center gap-1 border-l border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded-r-lg"
              title="Подогнать лист по экрану"
            >
              <Maximize2 className="h-3 w-3" />
              По экрану
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Sheet Area */}
      <div
        ref={viewportRef}
        onClick={() => onSelectTile(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onFilesSelected(e.dataTransfer.files);
          }
        }}
        className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center"
      >
        <div className="relative my-auto" style={{ paddingLeft: 24, paddingTop: 22 }}>
          {/* Top Millimeter Ruler */}
          <div
            className="absolute top-0 select-none pointer-events-none border-b border-slate-300 bg-slate-100/90 text-[9px] text-slate-500"
            style={{ left: 24, width: sheetWidthPx, height: 20 }}
          >
            {xTicks.map((m) => {
              const isMajor = m % majorStepMm === 0;
              return (
                <div
                  key={m}
                  className="absolute bottom-0 border-l border-slate-400"
                  style={{
                    left: m * pxPerMm,
                    height: isMajor ? 10 : 5,
                  }}
                >
                  {isMajor && m < sheetWidthMm - 4 && (
                    <span className="absolute -top-2.5 left-0.5 leading-none">{m}</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Left Millimeter Ruler */}
          <div
            className="absolute left-0 select-none pointer-events-none border-r border-slate-300 bg-slate-100/90 text-[9px] text-slate-500"
            style={{ top: 22, width: 22, height: sheetHeightPx }}
          >
            {yTicks.map((m) => {
              const isMajor = m % majorStepMm === 0;
              return (
                <div
                  key={m}
                  className="absolute right-0 border-t border-slate-400"
                  style={{
                    top: m * pxPerMm,
                    width: isMajor ? 10 : 5,
                  }}
                >
                  {isMajor && m < sheetHeightMm - 4 && (
                    <span className="absolute -left-2.5 top-0.5 leading-none">{m}</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Actual Paper Sheet */}
          <div
            ref={sheetRef}
            onClick={(e) => {
              e.stopPropagation();
              onSelectTile(null);
            }}
            className="relative bg-white shadow-[0_12px_36px_rgba(15,23,42,0.16)] ring-1 ring-slate-300 select-none"
            style={{
              width: sheetWidthPx,
              height: sheetHeightPx,
            }}
          >
            {/* Empty State Hint */}
            {tileBoxes.length === 0 && unplacedTiles.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-4 max-w-xs">
                  <div className="text-xs font-semibold text-slate-700">
                    Лист {sheetWidthMm}×{sheetHeightMm} мм пуст
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Перетащите фотографии прямо сюда или добавьте их в левой панели
                  </div>
                </div>
              </div>
            )}

            {/* Usable Margin Subtle Guide */}
            {settings.marginMm > 0 && (
              <div
                className="absolute pointer-events-none border border-dashed border-slate-200"
                style={{
                  left: settings.marginMm * pxPerMm,
                  top: settings.marginMm * pxPerMm,
                  width: Math.max(0, (sheetWidthMm - settings.marginMm * 2) * pxPerMm),
                  height: Math.max(0, (sheetHeightMm - settings.marginMm * 2) * pxPerMm),
                }}
              />
            )}

            {/* Rendered Tiles */}
            {tileBoxes.map((box) => {
              const isSelected = box.tile.id === selectedTileId;
              const isOverlapping = overlappingIds.has(box.tile.id);

              const outerW = box.placedW * pxPerMm;
              const outerH = box.placedH * pxPerMm;
              const innerW = box.unrotatedW * pxPerMm;
              const innerH = box.unrotatedH * pxPerMm;

              const rect = computeSourceCropRect(
                box.asset.naturalWidth,
                box.asset.naturalHeight,
                box.unrotatedW,
                box.unrotatedH,
                box.props.crop
              );

              const scale = innerW / rect.sw;
              const imgW = box.asset.naturalWidth * scale;
              const imgH = box.asset.naturalHeight * scale;
              const imgLeft = -rect.sx * scale;
              const imgTop = -rect.sy * scale;

              const brightness = 1 + box.props.adjustments.brightness / 100;
              const contrast = 1 + box.props.adjustments.contrast / 100;

              return (
                <div
                  key={box.tile.id}
                  data-tile-id={box.tile.id}
                  onPointerDown={(e) => handleTilePointerDown(e, box)}
                  onPointerMove={(e) => handleTilePointerMove(e, box)}
                  onPointerUp={handleTilePointerUp}
                  onPointerCancel={handleTilePointerUp}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute overflow-hidden touch-none ${
                    interactionMode === 'crop' ? 'cursor-grab active:cursor-grabbing' : 'cursor-move'
                  }`}
                  style={{
                    left: box.tile.xMm * pxPerMm,
                    top: box.tile.yMm * pxPerMm,
                    width: outerW,
                    height: outerH,
                    outline: isOverlapping
                      ? '2px solid #e11d48'
                      : isSelected
                        ? '2px solid #2563eb'
                        : settings.cutLines === 'grid'
                          ? '1px solid #cccccc'
                          : 'none',
                    outlineOffset: isSelected || isOverlapping ? '-1px' : '0px',
                    zIndex: isSelected ? 20 : 10,
                  }}
                >
                  {/* Unrotated inner photo container (rotated 90° CW as a whole if tile.rotated) */}
                  <div
                    className="relative overflow-hidden"
                    style={{
                      width: innerW,
                      height: innerH,
                      transformOrigin: 'top left',
                      transform: box.tile.rotated
                        ? `translate(${innerH}px, 0px) rotate(90deg)`
                        : undefined,
                    }}
                  >
                    {box.asset.proxyUrl && (
                      <img
                        src={box.asset.proxyUrl}
                        alt={box.asset.name}
                        draggable={false}
                        style={{
                          position: 'absolute',
                          left: imgLeft,
                          top: imgTop,
                          width: imgW,
                          height: imgH,
                          maxWidth: 'none',
                          maxHeight: 'none',
                          filter: `brightness(${brightness}) contrast(${contrast})`,
                          pointerEvents: 'none',
                        }}
                      />
                    )}

                    {/* ID Photo Stencil Overlay (screen-only, only on selected tile) */}
                    {isSelected && showIdStencil && (
                      <svg
                        viewBox="0 0 100 130"
                        preserveAspectRatio="none"
                        className="absolute inset-0 h-full w-full pointer-events-none"
                      >
                        {/* Crown line */}
                        <line
                          x1="0"
                          y1="14"
                          x2="100"
                          y2="14"
                          stroke="#22d3ee"
                          strokeWidth="1"
                          strokeDasharray="3 2"
                        />
                        {/* Eyes line */}
                        <line
                          x1="0"
                          y1="54"
                          x2="100"
                          y2="54"
                          stroke="#38bdf8"
                          strokeWidth="1"
                          strokeDasharray="3 2"
                        />
                        {/* Chin line */}
                        <line
                          x1="0"
                          y1="96"
                          x2="100"
                          y2="96"
                          stroke="#22d3ee"
                          strokeWidth="1"
                          strokeDasharray="3 2"
                        />
                        {/* Face oval */}
                        <ellipse
                          cx="50"
                          cy="55"
                          rx="27"
                          ry="41"
                          fill="rgba(56, 189, 248, 0.08)"
                          stroke="rgba(56, 189, 248, 0.85)"
                          strokeWidth="1.2"
                          strokeDasharray="3 2"
                        />
                      </svg>
                    )}
                  </div>

                  {/* Overlap red tint */}
                  {isOverlapping && (
                    <div className="absolute inset-0 bg-rose-500/20 pointer-events-none" />
                  )}

                  {/* Selected badge */}
                  {isSelected && (
                    <div className="pointer-events-none absolute bottom-1 left-1 rounded bg-blue-600/85 px-1.5 py-0.5 text-[9px] font-semibold text-white shadow-xs">
                      {box.unrotatedW}×{box.unrotatedH}
                      {box.tile.rotated ? ' ↻90°' : ''}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Cut Lines Preview SVG (Corners) */}
            {settings.cutLines === 'corners' && cornerTicks.length > 0 && (
              <svg
                width={sheetWidthPx}
                height={sheetHeightPx}
                viewBox={`0 0 ${sheetWidthMm} ${sheetHeightMm}`}
                className="absolute inset-0 pointer-events-none z-25"
              >
                {cornerTicks.map((t, idx) => (
                  <line
                    key={idx}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke="#666666"
                    strokeWidth={0.22}
                  />
                ))}
              </svg>
            )}

            {/* Safe Zone Red Dashed Frame (never exported) */}
            {settings.safeZoneEnabled && (
              <div
                className="absolute pointer-events-none z-30 border-2 border-dashed border-rose-500/75"
                style={{
                  left: settings.safeZoneMm * pxPerMm,
                  top: settings.safeZoneMm * pxPerMm,
                  width: Math.max(0, (sheetWidthMm - settings.safeZoneMm * 2) * pxPerMm),
                  height: Math.max(0, (sheetHeightMm - settings.safeZoneMm * 2) * pxPerMm),
                }}
              />
            )}
          </div>
        </div>

        {/* Unplaced Photos Section below Sheet */}
        {unplacedTiles.length > 0 && (
          <div className="mt-5 w-full max-w-2xl rounded-xl border border-amber-200 bg-amber-50/95 p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                Непоместившиеся фотографии ({unplacedTiles.length})
              </div>
              {hasOverflowOnly && (
                <button
                  type="button"
                  onClick={onSwitchToMultiPage}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs"
                >
                  Разложить на несколько листов
                </button>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {unplacedTiles.map((tile) => {
                const asset = assetsById.get(tile.assetId);
                if (!asset) return null;
                const props = resolveTileProps(tile, asset);
                const isOversize = tile.unplacedReason === 'oversize';

                return (
                  <div
                    key={tile.id}
                    className="flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {asset.proxyUrl && (
                      <img
                        src={asset.proxyUrl}
                        alt={asset.name}
                        className="h-8 w-8 rounded object-cover shrink-0 border border-slate-200"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-800">
                        {asset.name} (копия #{tile.copyIndex + 1})
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {props.widthMm}×{props.heightMm} мм ·{' '}
                        {isOversize ? (
                          <span className="text-rose-600 font-medium">
                            Размер фото превышает лист
                          </span>
                        ) : (
                          <span>Не хватило места на 1 листе</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
