import type {FileTransferItem} from '../types';

const DB_NAME = 'meshdrop_transfer_db';
const DB_VERSION = 1;
const STORE_NAME = 'transfers';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {keyPath: 'id'});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function persistTransferRecord(item: FileTransferItem): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    // Do not store ephemeral blob URLs across sessions
    const clean: FileTransferItem = {
      ...item,
      downloadUrl: undefined,
    };
    tx.objectStore(STORE_NAME).put(clean);
  } catch {
    // Graceful no-op in private mode
  }
}

export async function loadPersistedTransfers(): Promise<FileTransferItem[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as FileTransferItem[]) || [];
        resolve(items.sort((a, b) => b.startedAt - a.startedAt).slice(0, 40));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearPersistedTransfers(): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
  } catch {
    // Graceful no-op
  }
}
