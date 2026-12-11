import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  Link2,
  Link2Off,
  RotateCcw,
  RotateCw,
  ScanFace,
  Sliders,
  Sun,
} from 'lucide-react';
import type {
  Adjustments,
  CropParams,
  ExportDpi,
  PhotoAsset,
  PrintTile,
} from '../types/collage';
import {
  clampCrop,
  computeEffectiveDpi,
  computeSourceCropRect,
  mmToPx,
  resolveTileProps,
  shiftCropByMm,
} from '../utils/cropMath';
import { DpiBadge } from './DpiBadge';

interface RightInspectorProps {
  tile: PrintTile | null;
  asset: PhotoAsset | null;
  previewDpi: ExportDpi;
  onChangePreviewDpi: (dpi: ExportDpi) => void;
  showIdStencil: boolean;
  onToggleIdStencil: (show: boolean) => void;
  onUpdateTileCrop: (tileId: string, crop: CropParams) => void;
  onUpdateTileAdjustments: (tileId: string, adj: Adjustments) => void;
  onUpdateTileSize: (tileId: string, widthMm: number, heightMm: number) => void;
  onToggleTileRotation: (tileId: string) => void;
  onToggleTileUnlink: (tileId: string, unlinked: boolean) => void;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  tile,
  asset,
  previewDpi,
  onChangePreviewDpi,
  showIdStencil,
  onToggleIdStencil,
  onUpdateTileCrop,
  onUpdateTileAdjustments,
  onUpdateTileSize,
  onToggleTileRotation,
  onToggleTileUnlink,
}) => {
  if (!tile || !asset) {
    return (
      <aside className="flex h-full flex-col items-center justify-center border-l border-slate-200 bg-white p-6 text-center">
        <div className="rounded-full bg-slate-100 p-3 text-slate-400 mb-3">
          <Sliders className="h-6 w-6" />
        </div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Редактор выбранного фото
        </h3>
        <p className="mt-1.5 text-xs text-slate-500 max-w-[220px] leading-relaxed">
          Нажмите на любую фотографию на листе, чтобы настроить кроп, масштаб, поворот,
          яркость, контраст или развязать копию.
        </p>
      </aside>
    );
  }

  const props = resolveTileProps(tile, asset);
  const cropRect = computeSourceCropRect(
    asset.naturalWidth,
    asset.naturalHeight,
    props.widthMm,
    props.heightMm,
    props.crop
  );
  const effectiveDpi = computeEffectiveDpi(
    asset.naturalWidth,
    asset.naturalHeight,
    props.widthMm,
    props.heightMm,
    props.crop
  );
  const exportPxW = mmToPx(props.widthMm, previewDpi);
  const exportPxH = mmToPx(props.heightMm, previewDpi);

  const handleZoomChange = (newZoom: number) => {
    const next = clampCrop(
      asset.naturalWidth,
      asset.naturalHeight,
      props.widthMm,
      props.heightMm,
      {
        cx: props.crop.cx,
        cy: props.crop.cy,
        zoom: newZoom,
      }
    );
    onUpdateTileCrop(tile.id, next);
  };

  const handleNudge = (dxMm: number, dyMm: number) => {
    const next = shiftCropByMm(
      asset.naturalWidth,
      asset.naturalHeight,
      props.widthMm,
      props.heightMm,
      props.crop,
      dxMm,
      dyMm,
      tile.rotated
    );
    onUpdateTileCrop(tile.id, next);
  };

  const handleResetCrop = () => {
    const next = clampCrop(
      asset.naturalWidth,
      asset.naturalHeight,
      props.widthMm,
      props.heightMm,
      { cx: 0.5, cy: 0.5, zoom: 1 }
    );
    onUpdateTileCrop(tile.id, next);
  };

  return (
    <aside className="flex h-full flex-col overflow-y-auto border-l border-slate-200 bg-white p-3.5 space-y-4">
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="min-w-0">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Редактор фото
          </h2>
          <div className="mt-0.5 truncate text-xs font-semibold text-slate-800" title={asset.name}>
            {asset.name} · копия #{tile.copyIndex + 1}
          </div>
        </div>
        <DpiBadge dpi={effectiveDpi} compact />
      </div>

      {/* Связь с другими копиями */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            {tile.unlinked ? (
              <>
                <Link2Off className="h-3.5 w-3.5 text-amber-600" />
                Редактируется отдельно
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5 text-blue-600" />
                Связано со всеми копиями
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => onToggleTileUnlink(tile.id, !tile.unlinked)}
            className={`rounded-md px-2 py-1 text-[11px] font-semibold transition border ${
              tile.unlinked
                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {tile.unlinked ? 'Связать обратно' : 'Развязать эту копию'}
          </button>
        </div>

        {tile.unlinked && (
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                Ширина копии (мм)
              </label>
              <input
                type="number"
                min={5}
                max={1000}
                step={1}
                value={props.widthMm}
                onChange={(e) =>
                  onUpdateTileSize(
                    tile.id,
                    Math.max(5, Number(e.target.value) || 5),
                    props.heightMm
                  )
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                Высота копии (мм)
              </label>
              <input
                type="number"
                min={5}
                max={1000}
                step={1}
                value={props.heightMm}
                onChange={(e) =>
                  onUpdateTileSize(
                    tile.id,
                    props.widthMm,
                    Math.max(5, Number(e.target.value) || 5)
                  )
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Масштаб и точный сдвиг */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-700">Масштаб кропа</label>
          <span className="text-xs font-bold text-blue-600">
            {Math.round(props.crop.zoom * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={4}
          step={0.02}
          value={props.crop.zoom}
          onChange={(e) => handleZoomChange(Number(e.target.value))}
          className="w-full accent-blue-600 h-1.5 cursor-pointer"
        />

        <div className="pt-1">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-medium text-slate-600">
              Точный сдвиг (0.5 мм)
            </span>
            <button
              type="button"
              onClick={handleResetCrop}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
            >
              <Crosshair className="h-3 w-3" />
              По центру / Сброс
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 w-32 mx-auto">
            <div />
            <button
              type="button"
              onClick={() => handleNudge(0, -0.5)}
              title="Сдвинуть вверх на 0.5 мм"
              className="flex items-center justify-center rounded border border-slate-200 bg-slate-50 py-1.5 text-slate-700 hover:bg-slate-100"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <div />
            <button
              type="button"
              onClick={() => handleNudge(-0.5, 0)}
              title="Сдвинуть влево на 0.5 мм"
              className="flex items-center justify-center rounded border border-slate-200 bg-slate-50 py-1.5 text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetCrop}
              title="Центрировать"
              className="flex items-center justify-center rounded border border-slate-200 bg-white py-1.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-50"
            >
              0.5
            </button>
            <button
              type="button"
              onClick={() => handleNudge(0.5, 0)}
              title="Сдвинуть вправо на 0.5 мм"
              className="flex items-center justify-center rounded border border-slate-200 bg-slate-50 py-1.5 text-slate-700 hover:bg-slate-100"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <div />
            <button
              type="button"
              onClick={() => handleNudge(0, 0.5)}
              title="Сдвинуть вниз на 0.5 мм"
              className="flex items-center justify-center rounded border border-slate-200 bg-slate-50 py-1.5 text-slate-700 hover:bg-slate-100"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <div />
          </div>
          <p className="mt-1 text-center text-[10px] text-slate-400">
            Стрелки клавиатуры: 0.5 мм (с Shift — 2 мм)
          </p>
        </div>
      </div>

      {/* Поворот на листе и трафарет */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => onToggleTileRotation(tile.id)}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition"
        >
          <span className="inline-flex items-center gap-1.5">
            <RotateCw className="h-3.5 w-3.5 text-blue-600" />
            Повернуть на 90°
          </span>
          <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
            {tile.rotated ? '90° (повёрнуто)' : '0° (обычно)'}
          </span>
        </button>

        <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 cursor-pointer hover:bg-slate-100 transition">
          <span className="inline-flex items-center gap-1.5">
            <ScanFace className="h-3.5 w-3.5 text-cyan-600" />
            Трафарет для фото на документы
          </span>
          <input
            type="checkbox"
            checked={showIdStencil}
            onChange={(e) => onToggleIdStencil(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>
      </div>

      {/* Светокоррекция */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Sun className="h-3.5 w-3.5 text-amber-500" />
            Светокоррекция
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateTileAdjustments(tile.id, { brightness: 0, contrast: 0 })
            }
            disabled={
              props.adjustments.brightness === 0 && props.adjustments.contrast === 0
            }
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Сбросить цвет
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-0.5">
            <span className="text-slate-600">Яркость</span>
            <span className="font-semibold text-slate-800">
              {props.adjustments.brightness > 0
                ? `+${props.adjustments.brightness}%`
                : `${props.adjustments.brightness}%`}
            </span>
          </div>
          <input
            type="range"
            min={-25}
            max={35}
            step={1}
            value={props.adjustments.brightness}
            onChange={(e) =>
              onUpdateTileAdjustments(tile.id, {
                ...props.adjustments,
                brightness: Number(e.target.value),
              })
            }
            className="w-full accent-blue-600 h-1.5 cursor-pointer"
          />
          <p className="text-[10px] text-slate-400 mt-0.5">
            Для печати часто стоит добавить +5…+10%
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-0.5">
            <span className="text-slate-600">Контраст</span>
            <span className="font-semibold text-slate-800">
              {props.adjustments.contrast > 0
                ? `+${props.adjustments.contrast}%`
                : `${props.adjustments.contrast}%`}
            </span>
          </div>
          <input
            type="range"
            min={-25}
            max={35}
            step={1}
            value={props.adjustments.contrast}
            onChange={(e) =>
              onUpdateTileAdjustments(tile.id, {
                ...props.adjustments,
                contrast: Number(e.target.value),
              })
            }
            className="w-full accent-blue-600 h-1.5 cursor-pointer"
          />
        </div>
      </div>

      {/* Сводка по плитке */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-700">Сводка по плитке</span>
          <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 text-[10px]">
            {([300, 600] as ExportDpi[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangePreviewDpi(d)}
                className={`rounded px-1.5 py-0.5 font-medium ${
                  previewDpi === d ? 'bg-blue-600 text-white' : 'text-slate-600'
                }`}
              >
                {d} DPI
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1 text-[11px] text-slate-600">
          <div className="flex justify-between">
            <span>Размер отпечатка:</span>
            <span className="font-semibold text-slate-800">
              {props.widthMm} × {props.heightMm} мм
            </span>
          </div>
          <div className="flex justify-between">
            <span>Итог при {previewDpi} DPI:</span>
            <span className="font-semibold text-slate-800">
              {exportPxW} × {exportPxH} px
            </span>
          </div>
          <div className="flex justify-between">
            <span>Фрагмент оригинала:</span>
            <span className="font-semibold text-slate-800">
              {Math.round(cropRect.sw)} × {Math.round(cropRect.sh)} px
            </span>
          </div>
        </div>

        <div className="pt-1 border-t border-slate-200">
          <DpiBadge dpi={effectiveDpi} />
        </div>
      </div>
    </aside>
  );
};
