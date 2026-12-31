import type { Preference } from "@/domain/preferences";

// No raw games, client session IDs, avatars or account names are written here.
function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open("riftfolio-notebook", 1);
    db.onupgradeneeded = () => {
      const store = db.result.createObjectStore("preferences", {
        keyPath: ["owner", "champion", "lane", "opponent"],
      });
      store.createIndex("owner", "owner");
    };
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const connection = db.result;
      try {
        const tx = connection.transaction("preferences", mode);
        const request = run(tx.objectStore("preferences"));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (err) {
        reject(err);
      } finally {
        connection.close();
      }
    };
  });
}
export async function readPreferences(owner: string): Promise<Preference[]> {
  const rows = await transaction<Preference[]>("readonly", (store) =>
    store.index("owner").getAll(owner),
  );
  return rows.sort((a, b) => b.updated - a.updated);
}
export function writePreference(owner: string, note: Preference) {
  return transaction("readwrite", (store) => store.put({ ...note, owner }));
}
export function removePreference(owner: string, note: Preference) {
  return transaction("readwrite", (store) =>
    store.delete([owner, note.champion, note.lane, note.opponent]),
  );
}
