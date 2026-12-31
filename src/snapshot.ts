import type { Book } from "./book";

// Do not initialize Dexie or upgrade a missing/older database while reading.
export function snapshot(owner: string) {
  return new Promise<(Book & { owner: string })[]>((resolve, reject) => {
    const request = indexedDB.open("KitapSore");
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (db.version !== 30) throw Error("expected KitapSore v3");
        const tx = db.transaction("books", "readonly");
        const rows = tx.objectStore("books").index("owner").getAll(owner);
        tx.oncomplete = () => resolve(rows.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
