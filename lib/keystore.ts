// "Keep this device unlocked": the data key is stored in this browser's
// IndexedDB as a non-extractable CryptoKey. Page scripts can use it to
// encrypt and decrypt, but the raw key bytes can't be read out or copied.

const DB_NAME = "journal-keeper";
const STORE = "device-keys";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      }),
  );
}

export async function saveDeviceKey(userId: string, key: CryptoKey): Promise<void> {
  await run("readwrite", (s) => s.put(key, userId));
}

export async function loadDeviceKey(userId: string): Promise<CryptoKey | null> {
  try {
    const key = await run<CryptoKey | undefined>("readonly", (s) => s.get(userId));
    return key ?? null;
  } catch {
    return null;
  }
}

export async function clearDeviceKeys(): Promise<void> {
  try {
    await run("readwrite", (s) => s.clear());
  } catch {
    /* nothing stored */
  }
}
