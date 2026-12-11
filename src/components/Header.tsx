import React from 'react';
import {
  Crop,
  Download,
  Grid2x2,
  Move,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { InteractionMode, PackResult, SheetSettings } from '../types/collage';

interface HeaderProps {
  packResult: PackResult;
  settings: SheetSettings;
  interactionMode: InteractionMode;
  onChangeInteractionMode: (mode: InteractionMode) => void;
  onOptimize: () => void;
  onClearRequest: () => void;
  onOpenExport: () => void;
  hasAssets: boolean;
}

function pluralSheets(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'листе';
  return 'листах';
}

export const Header: React.FC<HeaderProps> = ({
  packResult,
  settings,
  interactionMode,
  onChangeInteractionMode,
  onOptimize,
  onClearRequest,
  onOpenExport,
  hasAssets,
}) => {
  const totalCount = packResult.placedTiles.length + packResult.unplacedTiles.length;
  const placedCount = packResult.placedTiles.length;
  const unplacedCount = packResult.unplacedTiles.length;

  let statusContent: React.ReactNode;
  if (totalCount === 0) {
    statusContent = (
      <span className="text-xs text-slate-500">
        Загрузите фото, чтобы начать вёрстку ({packResult.sheetWidthMm}×{packResult.sheetHeightMm} мм)
      </span>
    );
  } else if (settings.placementMode === 'single') {
    if (unplacedCount === 0) {
      statusContent = (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200">
          Помещается {placedCount} из {totalCount} (заполнено {packResult.fillPercent}%)
        </span>
      );
    } else {
      statusContent = (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 border border-amber-200">
          Не влезает: {unplacedCount} из {totalCount} (максимум на лист — {packResult.maxSinglePageCapacity})
        </span>
      );
    }
  } else {
    statusContent = (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200">
        Разложено {placedCount} фото на {packResult.pageCount} {pluralSheets(packResult.pageCount)} ({packResult.fillPercent}%)
        {unplacedCount > 0 ? ` · Не влезло: ${unplacedCount}` : ''}
      </span>
    );
  }

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Grid2x2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-slate-900">PrintGrid</span>
              <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                100% локально — без загрузки на сервер
              </span>
            </div>
          </div>
        </div>

        <div className="hidden xl:block pl-2 border-l border-slate-200">{statusContent}</div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Interaction Mode Toggle */}
        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
          role="group"
          aria-label="Режим работы с холстом"
        >
          <button
            type="button"
            onClick={() => onChangeInteractionMode('crop')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              interactionMode === 'crop'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Crop className="h-3.5 w-3.5" />
            Кроп фото
          </button>
          <button
            type="button"
            onClick={() => onChangeInteractionMode('move')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              interactionMode === 'move'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Move className="h-3.5 w-3.5" />
            Двигать по листу
          </button>
        </div>

        <button
          type="button"
          onClick={onOptimize}
          disabled={!hasAssets}
          title="Оптимизировать раскладку"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
        >
          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
          Оптимизировать
        </button>

        <button
          type="button"
          onClick={onClearRequest}
          disabled={!hasAssets}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 disabled:pointer-events-none transition"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Очистить</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          disabled={placedCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-40 disabled:pointer-events-none transition"
        >
          <Download className="h-3.5 w-3.5" />
          Скачать / Экспорт
        </button>
      </div>

      {/* Compact status bar on smaller screens */}
      <div className="w-full xl:hidden flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
        {statusContent}
        <span className="md:hidden inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
          <ShieldCheck className="h-3 w-3" />
          Локально
        </span>
      </div>
    </header>
  );
};
