import type { BusinessWorkspaceSummary, LedgerData, UserAccount } from '../types/ledger';

const DB_NAME = 'accounts_ez_offline_v1';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

export interface OfflineSessionEnvelope {
  user: UserAccount;
  ledger: LedgerData;
  deletedIds: Record<string, string>;
  activeBusinessId?: string;
  businesses?: BusinessWorkspaceSummary[];
  ledgersByBusiness?: Record<string, LedgerData>;
  deletedIdsByBusiness?: Record<string, Record<string, string>>;
  hasPendingSync: boolean;
  lastSyncedAt: string | null;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Graceful no-op if storage unavailable
  }
}

export async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

const ACTIVE_KEY = 'active_envelope';

export async function saveOfflineEnvelope(envelope: OfflineSessionEnvelope): Promise<void> {
  await idbSet(ACTIVE_KEY, envelope);
}

export async function loadOfflineEnvelope(): Promise<OfflineSessionEnvelope | null> {
  return idbGet<OfflineSessionEnvelope>(ACTIVE_KEY);
}

export async function clearOfflineEnvelope(): Promise<void> {
  await idbDelete(ACTIVE_KEY);
}
