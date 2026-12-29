// Only small WebP previews and read-only folder handles go to IndexedDB.
// A folder change invalidates even files with identical names and timestamps.
let connection;
function database() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const open = indexedDB.open("trail-log-screenshots", 2);
      open.onupgradeneeded = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains("folders"))
          db.createObjectStore("folders");
        db.createObjectStore("thumbnails");
      };
      open.onsuccess = () => {
        const db = open.result;
        db.onversionchange = () => {
          db.close();
          connection = null;
        };
        resolve(db);
      };
      open.onerror = () => reject(open.error);
    }).catch((error) => {
      connection = null;
      throw error;
    });
  return connection;
}
async function transaction(mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["folders", "thumbnails"], mode);
    tx.onabort = () => reject(tx.error);
    const result = operation(
      tx.objectStore("folders"),
      tx.objectStore("thumbnails"),
    );
    tx.oncomplete = () => resolve(result?.result);
  });
}
const range = (game) => IDBKeyRange.bound([game], [game, []]);
export const signature = (file) =>
  JSON.stringify([file.name, file.lastModified, file.size]);
export async function loadFolder(game) {
  const record = await transaction("readonly", (folders) => folders.get(game));
  // v1 stored the handle directly.
  return record?.kind === "directory"
    ? { handle: record, revision: "legacy" }
    : record;
}
export function saveFolder(game, record) {
  return transaction("readwrite", (folders, thumbs) => {
    thumbs.delete(range(game));
    if (record) folders.put(record, game);
    else folders.delete(game);
  });
}
function withFolder(game, revision, operation) {
  return transaction("readwrite", (folders, thumbs) => {
    const read = folders.get(game);
    read.onsuccess = () => {
      const record = read.result;
      if (record && (record.revision ?? "legacy") === revision)
        operation(thumbs);
    };
  });
}
export async function cachedPreviews(game, revision, files) {
  const valid = new Set(files.map(signature));
  const found = new Map();
  await withFolder(game, revision, (thumbs) => {
    const cursor = thumbs.openCursor(range(game));
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      const key = row.key[1];
      if (valid.has(key)) found.set(key, row.value);
      else row.delete();
      row.continue();
    };
  });
  return found;
}
export function savePreview(game, revision, file, blob) {
  return withFolder(game, revision, (thumbs) =>
    thumbs.put(blob, [game, signature(file)]),
  );
}
