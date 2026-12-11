import { openDB, type IDBPDatabase } from 'idb';
import type { PersistedProject } from '../types/collage';

const DB_NAME = 'printgrid-db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const PROJECT_KEY = 'current';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export interface SaveProjectResult {
  ok: boolean;
  quotaExceeded?: boolean;
  errorMessage?: string;
}

export async function saveProject(
  project: Omit<PersistedProject, 'id' | 'updatedAt'>
): Promise<SaveProjectResult> {
  try {
    const db = await getDb();
    const record: PersistedProject = {
      id: PROJECT_KEY,
      assets: project.assets.map((a) => ({
        id: a.id,
        name: a.name,
        originalBlob: a.originalBlob,
        naturalWidth: a.naturalWidth,
        naturalHeight: a.naturalHeight,
        widthMm: a.widthMm,
        heightMm: a.heightMm,
        copies: a.copies,
        sharedCrop: a.sharedCrop,
        sharedAdjustments: a.sharedAdjustments,
      })),
      tiles: project.tiles,
      settings: project.settings,
      showIdStencil: project.showIdStencil,
      updatedAt: Date.now(),
    };
    await db.put(STORE_NAME, record);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' ||
        err.code === 22 ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED');

    if (isQuota) {
      return {
        ok: false,
        quotaExceeded: true,
        errorMessage:
          'Недостаточно места в локальном хранилище браузера (IndexedDB) для автосохранения. Ваши текущие фото остаются в памяти вкладки, но не сохранятся после перезагрузки.',
      };
    }

    return {
      ok: false,
      errorMessage:
        err instanceof Error ? err.message : 'Ошибка автосохранения проекта в IndexedDB',
    };
  }
}

export async function loadProject(): Promise<PersistedProject | null> {
  try {
    const db = await getDb();
    const record = (await db.get(STORE_NAME, PROJECT_KEY)) as PersistedProject | undefined;
    return record ?? null;
  } catch {
    return null;
  }
}

export async function clearProject(): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_NAME, PROJECT_KEY);
  } catch {
    // Ignore cleanup errors
  }
}
