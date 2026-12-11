import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Layers, Sliders, Settings2, X } from 'lucide-react';
import { ExportModal } from './components/ExportModal';
import { Header } from './components/Header';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { SheetCanvas } from './components/SheetCanvas';
import { DEFAULT_SHEET_SETTINGS } from './constants/presets';
import type {
  Adjustments,
  CropParams,
  ExportDpi,
  InteractionMode,
  PackResult,
  PhotoAsset,
  PrintTile,
  SheetSettings,
} from './types/collage';
import { clampCrop, resolveTileProps } from './utils/cropMath';
import { createProxyUrlFromBlob, loadFileAsPhotoAsset } from './utils/imageProcessing';
import {
  packTiles,
  resolveSheetDimensions,
  syncTilesWithAssets,
} from './utils/packer';
import { clearProject, loadProject, saveProject } from './utils/storage';

type MobileTab = 'settings' | 'canvas' | 'inspector';

export function App() {
  const [assets, setAssets] = useState<PhotoAsset[]>([]);
  const [tiles, setTiles] = useState<PrintTile[]>([]);
  const [settings, setSettings] = useState<SheetSettings>(DEFAULT_SHEET_SETTINGS);
  const [resolvedDims, setResolvedDims] = useState<{
    widthMm: number;
    heightMm: number;
    orientation: 'portrait' | 'landscape';
    maxSinglePageCapacity: number;
  }>(() => {
    const d = resolveSheetDimensions(DEFAULT_SHEET_SETTINGS, 'portrait');
    return {
      widthMm: d.widthMm,
      heightMm: d.heightMm,
      orientation: d.orientation,
      maxSinglePageCapacity: 0,
    };
  });

  const [interactionMode, setInteractionMode] = useState<InteractionMode>('crop');
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [showIdStencil, setShowIdStencil] = useState(false);
  const [previewDpi, setPreviewDpi] = useState<ExportDpi>(300);

  const [isUploading, setIsUploading] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'warning' | 'error' | 'info'; text: string } | null>(
    null
  );
  const [hydrated, setHydrated] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('canvas');

  const assetsRef = useRef<PhotoAsset[]>(assets);
  assetsRef.current = assets;

  // Revoke all proxy URLs on unmount
  useEffect(() => {
    return () => {
      for (const a of assetsRef.current) {
        if (a.proxyUrl) URL.revokeObjectURL(a.proxyUrl);
      }
    };
  }, []);

  const assetsById = useMemo(() => {
    const map = new Map<string, PhotoAsset>();
    for (const a of assets) map.set(a.id, a);
    return map;
  }, [assets]);

  const runRepack = useCallback(
    (nextAssets: PhotoAsset[], nextTiles: PrintTile[], nextSettings: SheetSettings) => {
      const map = new Map<string, PhotoAsset>();
      for (const a of nextAssets) map.set(a.id, a);

      const result = packTiles(nextTiles, map, nextSettings);
      const allPacked = [...result.placedTiles, ...result.unplacedTiles];
      setTiles(allPacked);
      setResolvedDims({
        widthMm: result.sheetWidthMm,
        heightMm: result.sheetHeightMm,
        orientation: result.resolvedOrientation,
        maxSinglePageCapacity: result.maxSinglePageCapacity,
      });
      setCurrentPageIndex((prev) => Math.max(0, Math.min(result.pageCount - 1, prev)));
      return result;
    },
    []
  );

  // Hydrate from IndexedDB on initial mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadProject();
      if (cancelled) return;

      if (saved && saved.assets.length > 0) {
        const restoredAssets: PhotoAsset[] = [];
        for (const a of saved.assets) {
          try {
            const proxyUrl = await createProxyUrlFromBlob(a.originalBlob);
            restoredAssets.push({ ...a, proxyUrl });
          } catch {
            // Skip corrupted blob
          }
        }
        if (cancelled) {
          for (const a of restoredAssets) {
            if (a.proxyUrl) URL.revokeObjectURL(a.proxyUrl);
          }
          return;
        }
        setAssets(restoredAssets);
        setSettings(saved.settings);
        setShowIdStencil(saved.showIdStencil);
        const synced = syncTilesWithAssets(restoredAssets, saved.tiles);
        const map = new Map(restoredAssets.map((a) => [a.id, a]));
        // Preserve manual placements if present, otherwise pack
        const hasManual = synced.some((t) => t.manualMoved);
        if (hasManual) {
          const dims = resolveSheetDimensions(saved.settings);
          setTiles(synced);
          setResolvedDims({
            widthMm: dims.widthMm,
            heightMm: dims.heightMm,
            orientation: dims.orientation,
            maxSinglePageCapacity: synced.filter((t) => t.pageIndex === 0).length,
          });
        } else {
          const res = packTiles(synced, map, saved.settings);
          setTiles([...res.placedTiles, ...res.unplacedTiles]);
          setResolvedDims({
            widthMm: res.sheetWidthMm,
            heightMm: res.sheetHeightMm,
            orientation: res.resolvedOrientation,
            maxSinglePageCapacity: res.maxSinglePageCapacity,
          });
        }
      } else if (saved) {
        setSettings(saved.settings);
        setShowIdStencil(saved.showIdStencil);
        const dims = resolveSheetDimensions(saved.settings);
        setResolvedDims({
          widthMm: dims.widthMm,
          heightMm: dims.heightMm,
          orientation: dims.orientation,
          maxSinglePageCapacity: 0,
        });
      }
      setHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced IndexedDB autosave (500ms)
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(async () => {
      const res = await saveProject({
        assets: assets.map(({ proxyUrl: _omit, ...rest }) => rest),
        tiles,
        settings,
        showIdStencil,
      });
      if (!res.ok && res.errorMessage) {
        setNotice({ type: 'warning', text: res.errorMessage });
      }
    }, 500);

    return () => window.clearTimeout(timer);
  }, [hydrated, assets, tiles, settings, showIdStencil]);

  // Derived PackResult for Header and Canvas
  const packResult: PackResult = useMemo(() => {
    const placedTiles = tiles.filter((t) => t.pageIndex >= 0);
    const unplacedTiles = tiles.filter((t) => t.pageIndex < 0);
    const maxPage = placedTiles.reduce((m, t) => Math.max(m, t.pageIndex), 0);
    const pageCount = placedTiles.length > 0 ? maxPage + 1 : 1;

    const totalSheetArea = resolvedDims.widthMm * resolvedDims.heightMm * pageCount;
    const placedArea = placedTiles.reduce((sum, t) => {
      const asset = assetsById.get(t.assetId);
      if (!asset) return sum;
      const props = resolveTileProps(t, asset);
      return sum + props.widthMm * props.heightMm;
    }, 0);
    const fillPercent =
      totalSheetArea > 0 ? Math.min(100, Math.round((placedArea / totalSheetArea) * 100)) : 0;

    return {
      placedTiles,
      unplacedTiles,
      pageCount,
      sheetWidthMm: resolvedDims.widthMm,
      sheetHeightMm: resolvedDims.heightMm,
      resolvedOrientation: resolvedDims.orientation,
      fillPercent,
      maxSinglePageCapacity: resolvedDims.maxSinglePageCapacity,
    };
  }, [tiles, resolvedDims, assetsById]);

  const selectedTile = useMemo(
    () => tiles.find((t) => t.id === selectedTileId) ?? null,
    [tiles, selectedTileId]
  );
  const selectedAsset = useMemo(
    () => (selectedTile ? assetsById.get(selectedTile.assetId) ?? null : null),
    [selectedTile, assetsById]
  );

  // Handlers
  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsUploading(true);
      setNotice(null);

      const loaded: PhotoAsset[] = [];
      const errors: string[] = [];

      // Inherit default photo size from last uploaded asset if any, else 35x45
      const lastAsset = assetsRef.current[assetsRef.current.length - 1];
      const defW = lastAsset ? lastAsset.widthMm : 35;
      const defH = lastAsset ? lastAsset.heightMm : 45;

      for (const file of files) {
        try {
          const asset = await loadFileAsPhotoAsset(file, defW, defH);
          loaded.push(asset);
        } catch (err) {
          errors.push(`${file.name}: ${err instanceof Error ? err.message : 'неподдерживаемый формат'}`);
        }
      }

      if (loaded.length > 0) {
        const nextAssets = [...assetsRef.current, ...loaded];
        const nextTiles = syncTilesWithAssets(nextAssets, tiles);
        setAssets(nextAssets);
        const res = runRepack(nextAssets, nextTiles, settings);
        if (res.placedTiles.length > 0 && !selectedTileId) {
          const firstNew = res.placedTiles.find((t) => t.assetId === loaded[0].id);
          if (firstNew) setSelectedTileId(firstNew.id);
        }
      }

      if (errors.length > 0) {
        setNotice({
          type: 'error',
          text: `Не удалось загрузить файлы: ${errors.join('; ')}`,
        });
      }

      setIsUploading(false);
    },
    [tiles, settings, runRepack, selectedTileId]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<SheetSettings>) => {
      const nextSettings = { ...settings, ...patch };
      setSettings(nextSettings);
      runRepack(assets, tiles, nextSettings);
    },
    [settings, assets, tiles, runRepack]
  );

  const handleUpdateAsset = useCallback(
    (assetId: string, patch: Partial<PhotoAsset>) => {
      const nextAssets = assets.map((a) => {
        if (a.id !== assetId) return a;
        const updated = { ...a, ...patch };
        updated.sharedCrop = clampCrop(
          updated.naturalWidth,
          updated.naturalHeight,
          updated.widthMm,
          updated.heightMm,
          updated.sharedCrop
        );
        return updated;
      });
      const nextTiles = syncTilesWithAssets(nextAssets, tiles);
      setAssets(nextAssets);
      runRepack(nextAssets, nextTiles, settings);
    },
    [assets, tiles, settings, runRepack]
  );

  const handleRemoveAsset = useCallback(
    (assetId: string) => {
      const target = assets.find((a) => a.id === assetId);
      if (target?.proxyUrl) {
        URL.revokeObjectURL(target.proxyUrl);
      }
      const nextAssets = assets.filter((a) => a.id !== assetId);
      const nextTiles = tiles.filter((t) => t.assetId !== assetId);
      if (selectedTile && selectedTile.assetId === assetId) {
        setSelectedTileId(null);
      }
      setAssets(nextAssets);
      runRepack(nextAssets, nextTiles, settings);
    },
    [assets, tiles, selectedTile, settings, runRepack]
  );

  const handleOptimize = useCallback(() => {
    runRepack(assets, tiles, settings);
  }, [assets, tiles, settings, runRepack]);

  const handleSelectAssetTile = useCallback(
    (assetId: string) => {
      const match = tiles.find((t) => t.assetId === assetId && t.pageIndex >= 0);
      if (match) {
        setSelectedTileId(match.id);
        setCurrentPageIndex(match.pageIndex);
        setMobileTab('canvas');
      }
    },
    [tiles]
  );

  const handleUpdateTileCrop = useCallback(
    (tileId: string, crop: CropParams) => {
      const target = tiles.find((t) => t.id === tileId);
      if (!target) return;

      if (target.unlinked) {
        setTiles((prev) =>
          prev.map((t) => (t.id === tileId ? { ...t, crop } : t))
        );
      } else {
        setAssets((prev) =>
          prev.map((a) => (a.id === target.assetId ? { ...a, sharedCrop: crop } : a))
        );
      }
    },
    [tiles]
  );

  const handleUpdateTileAdjustments = useCallback(
    (tileId: string, adjustments: Adjustments) => {
      const target = tiles.find((t) => t.id === tileId);
      if (!target) return;

      if (target.unlinked) {
        setTiles((prev) =>
          prev.map((t) => (t.id === tileId ? { ...t, adjustments } : t))
        );
      } else {
        setAssets((prev) =>
          prev.map((a) =>
            a.id === target.assetId ? { ...a, sharedAdjustments: adjustments } : a
          )
        );
      }
    },
    [tiles]
  );

  const handleUpdateTileSize = useCallback(
    (tileId: string, widthMm: number, heightMm: number) => {
      const nextTiles = tiles.map((t) => {
        if (t.id !== tileId) return t;
        const asset = assetsById.get(t.assetId);
        const clampedCrop =
          asset && t.crop
            ? clampCrop(asset.naturalWidth, asset.naturalHeight, widthMm, heightMm, t.crop)
            : t.crop;
        return {
          ...t,
          widthMm,
          heightMm,
          crop: clampedCrop,
        };
      });
      runRepack(assets, nextTiles, settings);
    },
    [tiles, assetsById, assets, settings, runRepack]
  );

  const handleToggleTileRotation = useCallback(
    (tileId: string) => {
      setTiles((prev) =>
        prev.map((t) => {
          if (t.id !== tileId) return t;
          const asset = assetsById.get(t.assetId);
          if (!asset) return t;
          const props = resolveTileProps(t, asset);
          const nextRotated = !t.rotated;
          const nextW = nextRotated ? props.heightMm : props.widthMm;
          const nextH = nextRotated ? props.widthMm : props.heightMm;

          const clampedX = Math.max(0, Math.min(resolvedDims.widthMm - nextW, t.xMm));
          const clampedY = Math.max(0, Math.min(resolvedDims.heightMm - nextH, t.yMm));

          return {
            ...t,
            rotated: nextRotated,
            xMm: Math.round(clampedX * 100) / 100,
            yMm: Math.round(clampedY * 100) / 100,
            manualMoved: true,
          };
        })
      );
    },
    [assetsById, resolvedDims]
  );

  const handleToggleTileUnlink = useCallback(
    (tileId: string, unlinked: boolean) => {
      const target = tiles.find((t) => t.id === tileId);
      if (!target) return;
      const asset = assetsById.get(target.assetId);
      if (!asset) return;

      if (unlinked) {
        // Snapshot shared properties into this tile
        setTiles((prev) =>
          prev.map((t) =>
            t.id === tileId
              ? {
                  ...t,
                  unlinked: true,
                  widthMm: asset.widthMm,
                  heightMm: asset.heightMm,
                  crop: { ...asset.sharedCrop },
                  adjustments: { ...asset.sharedAdjustments },
                }
              : t
          )
        );
      } else {
        // Relink back to asset shared properties and re-pack if size differed
        const sizeChanged =
          (target.widthMm !== undefined && Math.abs(target.widthMm - asset.widthMm) > 0.01) ||
          (target.heightMm !== undefined && Math.abs(target.heightMm - asset.heightMm) > 0.01);

        const nextTiles = tiles.map((t) =>
          t.id === tileId
            ? {
                ...t,
                unlinked: false,
                widthMm: undefined,
                heightMm: undefined,
                crop: undefined,
                adjustments: undefined,
              }
            : t
        );

        if (sizeChanged) {
          runRepack(assets, nextTiles, settings);
        } else {
          setTiles(nextTiles);
        }
      }
    },
    [tiles, assetsById, assets, settings, runRepack]
  );

  const handleMoveTile = useCallback((tileId: string, xMm: number, yMm: number) => {
    setTiles((prev) =>
      prev.map((t) =>
        t.id === tileId ? { ...t, xMm, yMm, manualMoved: true } : t
      )
    );
  }, []);

  const handleConfirmClear = async () => {
    for (const a of assets) {
      if (a.proxyUrl) URL.revokeObjectURL(a.proxyUrl);
    }
    setAssets([]);
    setTiles([]);
    setSelectedTileId(null);
    setCurrentPageIndex(0);
    setIsClearConfirmOpen(false);
    await clearProject();
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-100 text-slate-900">
      <Header
        packResult={packResult}
        settings={settings}
        interactionMode={interactionMode}
        onChangeInteractionMode={setInteractionMode}
        onOptimize={handleOptimize}
        onClearRequest={() => setIsClearConfirmOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        hasAssets={assets.length > 0}
      />

      {/* Notice / Quota Warning Banner */}
      {notice && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2 text-xs border-b ${
            notice.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : notice.type === 'warning'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-blue-50 text-blue-800 border-blue-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'info' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Mobile / Tablet View Switcher */}
      <div className="flex lg:hidden border-b border-slate-200 bg-white px-2 py-1 gap-1">
        {(
          [
            { id: 'settings' as MobileTab, label: 'Лист и фото', icon: Settings2 },
            { id: 'canvas' as MobileTab, label: 'Макет листа', icon: Layers },
            { id: 'inspector' as MobileTab, label: 'Редактор', icon: Sliders },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                mobileTab === tab.id
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 3-Zone Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)_300px] xl:grid-cols-[330px_minmax(0,1fr)_310px]">
        <div
          className={`min-h-0 ${
            mobileTab === 'settings' ? 'block h-full' : 'hidden lg:block'
          }`}
        >
          <LeftSidebar
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            assets={assets}
            onFilesSelected={handleFilesSelected}
            isUploading={isUploading}
            onUpdateAsset={handleUpdateAsset}
            onRemoveAsset={handleRemoveAsset}
            onOptimize={handleOptimize}
            onSelectAssetTile={handleSelectAssetTile}
          />
        </div>

        <div
          className={`min-h-0 ${
            mobileTab === 'canvas' ? 'block h-full' : 'hidden lg:block'
          }`}
        >
          <SheetCanvas
            sheetWidthMm={packResult.sheetWidthMm}
            sheetHeightMm={packResult.sheetHeightMm}
            pageCount={packResult.pageCount}
            currentPageIndex={currentPageIndex}
            onChangePage={setCurrentPageIndex}
            placedTiles={packResult.placedTiles}
            unplacedTiles={packResult.unplacedTiles}
            assetsById={assetsById}
            settings={settings}
            interactionMode={interactionMode}
            selectedTileId={selectedTileId}
            onSelectTile={setSelectedTileId}
            onUpdateTileCrop={handleUpdateTileCrop}
            onMoveTile={handleMoveTile}
            showIdStencil={showIdStencil}
            onSwitchToMultiPage={() => handleUpdateSettings({ placementMode: 'multi' })}
            onFilesSelected={handleFilesSelected}
          />
        </div>

        <div
          className={`min-h-0 ${
            mobileTab === 'inspector' ? 'block h-full' : 'hidden lg:block'
          }`}
        >
          <RightInspector
            tile={selectedTile}
            asset={selectedAsset}
            previewDpi={previewDpi}
            onChangePreviewDpi={setPreviewDpi}
            showIdStencil={showIdStencil}
            onToggleIdStencil={setShowIdStencil}
            onUpdateTileCrop={handleUpdateTileCrop}
            onUpdateTileAdjustments={handleUpdateTileAdjustments}
            onUpdateTileSize={handleUpdateTileSize}
            onToggleTileRotation={handleToggleTileRotation}
            onToggleTileUnlink={handleToggleTileUnlink}
          />
        </div>
      </div>

      {/* Clear Confirmation Modal */}
      {isClearConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setIsClearConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-slate-900">Очистить проект?</h3>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Все загруженные фотографии и настройки текущей раскладки будут удалены с
              листа и из локального хранилища браузера.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsClearConfirmOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Да, очистить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        placedTiles={packResult.placedTiles}
        assetsById={assetsById}
        pageCount={packResult.pageCount}
        currentPageIndex={currentPageIndex}
        sheetWidthMm={packResult.sheetWidthMm}
        sheetHeightMm={packResult.sheetHeightMm}
        settings={settings}
        defaultDpi={previewDpi}
        onChangeDefaultDpi={setPreviewDpi}
      />
    </div>
  );
}

export default App;
