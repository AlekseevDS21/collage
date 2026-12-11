import React, { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ImagePlus,
  Minus,
  Plus,
  Scissors,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { PHOTO_SIZE_PRESETS, SHEET_PRESETS } from '../constants/presets';
import type {
  CutLinesMode,
  PhotoAsset,
  PlacementMode,
  SheetOrientationMode,
  SheetSettings,
} from '../types/collage';
import { computeEffectiveDpi } from '../utils/cropMath';
import { DpiBadge } from './DpiBadge';

interface LeftSidebarProps {
  settings: SheetSettings;
  onUpdateSettings: (patch: Partial<SheetSettings>) => void;
  assets: PhotoAsset[];
  onFilesSelected: (files: FileList | File[]) => void;
  isUploading: boolean;
  onUpdateAsset: (assetId: string, patch: Partial<PhotoAsset>) => void;
  onRemoveAsset: (assetId: string) => void;
  onOptimize: () => void;
  onSelectAssetTile: (assetId: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  settings,
  onUpdateSettings,
  assets,
  onFilesSelected,
  isUploading,
  onUpdateAsset,
  onRemoveAsset,
  onOptimize,
  onSelectAssetTile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const handlePresetChange = (presetId: string) => {
    const preset = SHEET_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'custom') {
      onUpdateSettings({ presetId: 'custom' });
    } else {
      onUpdateSettings({
        presetId: preset.id,
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
      });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <aside className="flex h-full flex-col overflow-y-auto bg-white border-r border-slate-200">
      {/* Секция 1: Лист печати */}
      <section className="p-3.5 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Лист печати
          </h2>
          <button
            type="button"
            onClick={onOptimize}
            disabled={assets.length === 0}
            className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <Sparkles className="h-3 w-3" />
            Оптимизировать раскладку
          </button>
        </div>

        {/* Формат бумаги */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Формат бумаги
          </label>
          <select
            value={settings.presetId}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
          >
            {SHEET_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {settings.presetId === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Ширина (мм)</label>
              <input
                type="number"
                min={20}
                max={1000}
                step={1}
                value={settings.widthMm}
                onChange={(e) =>
                  onUpdateSettings({ widthMm: Math.max(20, Number(e.target.value) || 20) })
                }
                className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Высота (мм)</label>
              <input
                type="number"
                min={20}
                max={1000}
                step={1}
                value={settings.heightMm}
                onChange={(e) =>
                  onUpdateSettings({ heightMm: Math.max(20, Number(e.target.value) || 20) })
                }
                className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
          </div>
        )}

        {/* Ориентация и размещение */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Ориентация
            </label>
            <div className="grid grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: 'auto', label: 'Авто' },
                  { id: 'portrait', label: 'Книж.' },
                  { id: 'landscape', label: 'Альб.' },
                ] as Array<{ id: SheetOrientationMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ orientation: opt.id })}
                  className={`rounded-md py-1 text-[11px] font-medium transition ${
                    settings.orientation === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Размещение
            </label>
            <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: 'single', label: '1 лист' },
                  { id: 'multi', label: 'Неск.' },
                ] as Array<{ id: PlacementMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ placementMode: opt.id })}
                  className={`rounded-md py-1 text-[11px] font-medium transition ${
                    settings.placementMode === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Поля и зазор */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Поля от края (мм)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={settings.marginMm}
              onChange={(e) =>
                onUpdateSettings({ marginMm: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Зазор между фото (мм)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={settings.gapMm}
              onChange={(e) =>
                onUpdateSettings({ gapMm: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Безопасная зона фотосалона */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.safeZoneEnabled}
                onChange={(e) => onUpdateSettings({ safeZoneEnabled: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
              Безопасная зона фотосалона
            </label>
            <span className="text-[11px] font-semibold text-slate-600">
              {settings.safeZoneMm} мм
            </span>
          </div>
          {settings.safeZoneEnabled && (
            <div className="space-y-1.5">
              <input
                type="range"
                min={2}
                max={5}
                step={0.5}
                value={settings.safeZoneMm}
                onChange={(e) => onUpdateSettings({ safeZoneMm: Number(e.target.value) })}
                className="w-full accent-rose-500 h-1.5 cursor-pointer"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500 leading-tight">
                  Красная рамка не печатается
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ marginMm: settings.safeZoneMm })}
                  className="shrink-0 rounded border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-50 transition"
                >
                  Задать в поля ({settings.safeZoneMm} мм)
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Линии реза */}
        <div>
          <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 mb-1">
            <Scissors className="h-3.5 w-3.5 text-slate-500" />
            Линии реза при экспорте
          </label>
          <div className="grid grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                { id: 'none', label: 'Нет' },
                { id: 'corners', label: 'Уголки' },
                { id: 'grid', label: 'Сетка' },
              ] as Array<{ id: CutLinesMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ cutLines: opt.id })}
                className={`rounded-md py-1 text-[11px] font-medium transition ${
                  settings.cutLines === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Секция 2: Фотографии */}
      <section className="p-3.5 space-y-3 flex-1">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Фотографии ({assets.length})
          </h2>
        </div>

        {/* Drag & Drop зона */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-3.5 text-center cursor-pointer transition ${
            isDraggingOver
              ? 'border-blue-500 bg-blue-50'
              : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onFilesSelected(e.target.files);
                e.target.value = '';
              }
            }}
          />
          {isUploading ? (
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 py-1">
              <Upload className="h-4 w-4 animate-bounce" />
              Обработка фотографий...
            </div>
          ) : (
            <>
              <ImagePlus className="h-6 w-6 text-blue-600 mb-1" />
              <div className="text-xs font-semibold text-slate-800">
                Добавить фотографии
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Перетащите файлы или нажмите (JPG, PNG, WebP, HEIC)
              </div>
            </>
          )}
        </div>

        {/* Список загруженных фото */}
        <div className="space-y-2.5">
          {assets.map((asset) => {
            const effectiveDpi = computeEffectiveDpi(
              asset.naturalWidth,
              asset.naturalHeight,
              asset.widthMm,
              asset.heightMm,
              asset.sharedCrop
            );

            return (
              <div
                key={asset.id}
                className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs space-y-2 hover:border-slate-300 transition"
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectAssetTile(asset.id)}
                    title="Выбрать на листе"
                    className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                  >
                    {asset.proxyUrl && (
                      <img
                        src={asset.proxyUrl}
                        alt={asset.name}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectAssetTile(asset.id)}
                        className="truncate text-left text-xs font-semibold text-slate-800 hover:text-blue-600"
                        title={asset.name}
                      >
                        {asset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveAsset(asset.id)}
                        title="Удалить фото"
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <DpiBadge dpi={effectiveDpi} compact />
                      <span className="text-[10px] text-slate-400">
                        {asset.naturalWidth}×{asset.naturalHeight} px
                      </span>
                    </div>
                  </div>
                </div>

                {/* Размеры Ш x В и кнопка переворота */}
                <div className="flex items-center gap-1.5">
                  <div className="flex-1">
                    <label className="block text-[10px] text-slate-400">Ш (мм)</label>
                    <input
                      type="number"
                      min={5}
                      max={1000}
                      step={1}
                      value={asset.widthMm}
                      onChange={(e) =>
                        onUpdateAsset(asset.id, {
                          widthMm: Math.max(5, Number(e.target.value) || 5),
                        })
                      }
                      className="w-full rounded border border-slate-300 px-1.5 py-1 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAsset(asset.id, {
                        widthMm: asset.heightMm,
                        heightMm: asset.widthMm,
                      })
                    }
                    title="Поменять ширину и высоту местами"
                    className="mt-3.5 rounded border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:bg-slate-100"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </button>
                  <div className="flex-1">
                    <label className="block text-[10px] text-slate-400">В (мм)</label>
                    <input
                      type="number"
                      min={5}
                      max={1000}
                      step={1}
                      value={asset.heightMm}
                      onChange={(e) =>
                        onUpdateAsset(asset.id, {
                          heightMm: Math.max(5, Number(e.target.value) || 5),
                        })
                      }
                      className="w-full rounded border border-slate-300 px-1.5 py-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400">Копии</label>
                    <div className="flex items-center rounded border border-slate-300 bg-white">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAsset(asset.id, {
                            copies: Math.max(0, asset.copies - 1),
                          })
                        }
                        className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
                        aria-label="Уменьшить число копий"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-semibold text-slate-800">
                        {asset.copies}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAsset(asset.id, {
                            copies: Math.min(100, asset.copies + 1),
                          })
                        }
                        className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
                        aria-label="Увеличить число копий"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Быстрые пресеты размеров фото */}
                <div className="flex flex-wrap gap-1">
                  {PHOTO_SIZE_PRESETS.map((preset) => {
                    const active =
                      Math.abs(asset.widthMm - preset.widthMm) < 0.1 &&
                      Math.abs(asset.heightMm - preset.heightMm) < 0.1;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateAsset(asset.id, {
                            widthMm: preset.widthMm,
                            heightMm: preset.heightMm,
                          })
                        }
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium border transition ${
                          active
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </aside>
  );
};
