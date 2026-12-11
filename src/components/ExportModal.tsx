import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  FileImage,
  FileText,
  X,
} from 'lucide-react';
import { MAX_CANVAS_PIXELS_SAFE } from '../constants/presets';
import type {
  ExportDpi,
  ExportFormat,
  ExportOptions,
  PhotoAsset,
  PrintTile,
  SheetSettings,
} from '../types/collage';
import { mmToPx } from '../utils/cropMath';
import { exportCollage, type ExportProgress } from '../utils/exporter';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  placedTiles: PrintTile[];
  assetsById: Map<string, PhotoAsset>;
  pageCount: number;
  currentPageIndex: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  settings: SheetSettings;
  defaultDpi: ExportDpi;
  onChangeDefaultDpi: (dpi: ExportDpi) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  placedTiles,
  assetsById,
  pageCount,
  currentPageIndex,
  sheetWidthMm,
  sheetHeightMm,
  settings,
  defaultDpi,
  onChangeDefaultDpi,
}) => {
  const [format, setFormat] = useState<ExportFormat>('jpeg');
  const [jpegQuality, setJpegQuality] = useState(0.98);
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const dpi = defaultDpi;
  const pxW = mmToPx(sheetWidthMm, dpi);
  const pxH = mmToPx(sheetHeightMm, dpi);
  const totalPixels = pxW * pxH;
  const megapixels = (totalPixels / 1_000_000).toFixed(1);
  const exceedsCanvasLimit = format !== 'pdf' && totalPixels > MAX_CANVAS_PIXELS_SAFE;

  const handleStartExport = async () => {
    setErrorMsg(null);
    setIsExporting(true);
    setProgress({ percent: 0, message: 'Подготовка...' });

    const options: ExportOptions = {
      format,
      dpi,
      jpegQuality,
      scope: format === 'pdf' ? 'all' : scope,
      currentPageIndex,
    };

    try {
      await exportCollage(
        placedTiles,
        assetsById,
        pageCount,
        sheetWidthMm,
        sheetHeightMm,
        settings,
        options,
        (p) => setProgress(p)
      );
      setTimeout(() => {
        setIsExporting(false);
        setProgress(null);
        onClose();
      }, 450);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Произошла ошибка при экспорте файла'
      );
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={() => !isExporting && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Экспорт к печати</h2>
            <p className="text-xs text-slate-500">
              Рендер выполняется локально из оригинальных фотографий без потери качества
            </p>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Разрешение DPI */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Разрешение печати (DPI)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    dpi: 300 as ExportDpi,
                    title: '300 DPI',
                    sub: 'Стандарт фотосалонов (рекомендуется)',
                  },
                  {
                    dpi: 600 as ExportDpi,
                    title: '600 DPI',
                    sub: 'Макс. детализация для мелких фото',
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.dpi}
                  type="button"
                  disabled={isExporting}
                  onClick={() => onChangeDefaultDpi(item.dpi)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    dpi === item.dpi
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{item.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Формат файла */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Формат файла
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setFormat('jpeg')}
                className={`rounded-xl border p-2.5 text-left transition ${
                  format === 'jpeg'
                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <FileImage className="h-4 w-4 text-blue-600 mb-1" />
                <div className="text-xs font-bold text-slate-900">JPEG</div>
                <div className="text-[10px] text-slate-500">Фотолаб + DPI в JFIF</div>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => setFormat('png')}
                className={`rounded-xl border p-2.5 text-left transition ${
                  format === 'png'
                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <FileImage className="h-4 w-4 text-emerald-600 mb-1" />
                <div className="text-xs font-bold text-slate-900">PNG</div>
                <div className="text-[10px] text-slate-500">Без потерь + pHYs DPI</div>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => setFormat('pdf')}
                className={`rounded-xl border p-2.5 text-left transition ${
                  format === 'pdf'
                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <FileText className="h-4 w-4 text-rose-600 mb-1" />
                <div className="text-xs font-bold text-slate-900">PDF</div>
                <div className="text-[10px] text-slate-500">Точно в мм, все листы</div>
              </button>
            </div>
          </div>

          {/* Настройка качества JPEG */}
          {format === 'jpeg' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-slate-700">Качество JPEG</span>
                <span className="font-bold text-slate-900">
                  {Math.round(jpegQuality * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.85}
                max={1.0}
                step={0.01}
                disabled={isExporting}
                value={jpegQuality}
                onChange={(e) => setJpegQuality(Number(e.target.value))}
                className="w-full accent-blue-600 h-1.5 cursor-pointer"
              />
            </div>
          )}

          {/* Многостраничный выбор для PNG/JPEG */}
          {pageCount > 1 && format !== 'pdf' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <FileArchive className="h-3.5 w-3.5 text-blue-600" />
                Найдено листов: {pageCount}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setScope('all')}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    scope === 'all'
                      ? 'border-blue-600 bg-white text-blue-700 shadow-2xs'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Все листы (ZIP-архив)
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setScope('current')}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    scope === 'current'
                      ? 'border-blue-600 bg-white text-blue-700 shadow-2xs'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Только лист {currentPageIndex + 1}
                </button>
              </div>
            </div>
          )}

          {/* Размеры выходного файла */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1">
            <div className="flex justify-between text-slate-600">
              <span>Физический размер листа:</span>
              <span className="font-semibold text-slate-900">
                {sheetWidthMm} × {sheetHeightMm} мм
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Размер при {dpi} DPI:</span>
              <span className="font-semibold text-slate-900">
                {pxW} × {pxH} px ({megapixels} МП)
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Листов к сохранению:</span>
              <span className="font-semibold text-slate-900">
                {format === 'pdf' || scope === 'all' ? pageCount : 1}
              </span>
            </div>
          </div>

          {/* Предупреждение о лимите 16 МП для iOS Safari / растра */}
          {exceedsCanvasLimit && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Превышен безопасный лимит холста ({megapixels} МП &gt; 16 МП)
                </div>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  На мобильных браузерах (особенно iOS Safari) экспорт PNG/JPEG такого размера
                  может завершиться ошибкой памяти. Рекомендуем переключиться на{' '}
                  <strong>300 DPI</strong> или выбрать формат <strong>PDF</strong> (он рендерит
                  плитки по одной и не ограничен лимитом холста).
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          {progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1.5">
                  {progress.percent === 100 && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  {progress.message}
                </span>
                <span className="font-bold text-blue-600">{progress.percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isExporting || placedTiles.length === 0}
            onClick={handleStartExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-40 transition"
          >
            <Download className="h-3.5 w-3.5" />
            {isExporting ? 'Генерация...' : `Скачать ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
};
