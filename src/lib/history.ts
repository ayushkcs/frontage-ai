/**
 * The last few delivered results, kept in the browser.
 *
 * IndexedDB rather than localStorage: a result carries its before, after and
 * every attempt as JPEG data URLs, and three of them comfortably exceed
 * localStorage's ~5 MB. Nothing here leaves the device.
 */
import type { VenueResult } from '@/domain/types';

export interface SavedResult {
  readonly result: VenueResult;
  readonly savedAt: number;
}

export const HISTORY_LIMIT = 3;

const DB_NAME = 'frontage-ai';
const STORE = 'results';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'result.venue.placeId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function readAll(db: IDBDatabase): Promise<SavedResult[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as SavedResult[]);
    request.onerror = () => reject(request.error);
  });
}

/** Most recent first, at most HISTORY_LIMIT. */
export async function loadHistory(): Promise<SavedResult[]> {
  const db = await open();
  try {
    const all = await readAll(db);
    return all.sort((a, b) => b.savedAt - a.savedAt).slice(0, HISTORY_LIMIT);
  } finally {
    db.close();
  }
}

/**
 * Saves (or replaces, keyed by venue) a result and prunes to the newest
 * HISTORY_LIMIT. Returns the history after the write.
 */
export async function saveToHistory(result: VenueResult): Promise<SavedResult[]> {
  const db = await open();
  try {
    // Strictly increasing, so two saves in the same millisecond still order correctly.
    const latest = Math.max(0, ...(await readAll(db)).map((entry) => entry.savedAt));
    const write = db.transaction(STORE, 'readwrite');
    write.objectStore(STORE).put({ result, savedAt: Math.max(Date.now(), latest + 1) } satisfies SavedResult);
    await done(write);

    const all = (await readAll(db)).sort((a, b) => b.savedAt - a.savedAt);
    const stale = all.slice(HISTORY_LIMIT);
    if (stale.length > 0) {
      const prune = db.transaction(STORE, 'readwrite');
      for (const entry of stale) prune.objectStore(STORE).delete(entry.result.venue.placeId);
      await done(prune);
    }
    return all.slice(0, HISTORY_LIMIT);
  } finally {
    db.close();
  }
}

/** Replaces a saved result in place, without moving it to the front. */
export async function updateInHistory(result: VenueResult): Promise<SavedResult[]> {
  const db = await open();
  try {
    const existing = (await readAll(db)).find(
      (entry) => entry.result.venue.placeId === result.venue.placeId,
    );
    const write = db.transaction(STORE, 'readwrite');
    write.objectStore(STORE).put({ result, savedAt: existing?.savedAt ?? Date.now() } satisfies SavedResult);
    await done(write);
    return (await readAll(db)).sort((a, b) => b.savedAt - a.savedAt).slice(0, HISTORY_LIMIT);
  } finally {
    db.close();
  }
}
