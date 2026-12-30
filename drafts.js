import { useState, useRef, useEffect } from "react";

export const hasContent = (d) => !!(d?.body || d?.images.length);
const blank = (game) => ({ game, images: [], body: "" });
function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("trail-log-drafts", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("text");
      request.result.createObjectStore("images");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["text", "images"]);
      const rows = tx.objectStore("text").getAll();
      const pages = tx.objectStore("text").getAllKeys();
      const images = tx.objectStore("images").getAll();
      const keys = tx.objectStore("images").getAllKeys();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        const drafts = new Map();
        for (const [i, row] of rows.result.entries()) {
          const page = pages.result[i];
          const blobs = images.result[keys.result.indexOf(page)] || [];
          drafts.set(page, {
            ...row,
            images: blobs.map((blob) => ({
              blob,
              url: URL.createObjectURL(blob),
            })),
          });
        }
        resolve({ db, drafts });
      };
    };
  });
}

export function useDrafts(admin, pageGame, defaultGame, defaultSection, warn) {
  const [ready, setReady] = useState(false);
  const [, refresh] = useState(0);
  const store = useRef({
    drafts: new Map(),
    pending: new Set(),
    pictures: new Set(),
  }).current;
  // The storage key is the browsed page. The destination is part of its draft.
  const inline = store.drafts.get(pageGame) ?? {
    ...blank(defaultGame),
    section: defaultSection,
  };
  const failed = () =>
    warn(
      "下書きをブラウザに保存できません。ページを閉じる前に内容を控えてください。",
    );
  function flush() {
    clearTimeout(store.timer);
    if (!store.db || !store.pending.size) return;
    try {
      const tx = store.db.transaction(["text", "images"], "readwrite");
      tx.onabort = failed;
      const text = tx.objectStore("text"),
        images = tx.objectStore("images");
      for (const g of store.pending) {
        const { images: files, ...row } = store.drafts.get(g);
        if (!hasContent(store.drafts.get(g))) {
          text.delete(g);
          images.delete(g);
          continue;
        }
        text.put(row, g);
        if (store.pictures.has(g))
          images.put(
            files.map((f) => f.blob),
            g,
          );
      }
      store.pending.clear();
      store.pictures.clear();
    } catch {
      failed();
    }
  }
  useEffect(() => {
    if (!admin || ready) return;
    let live = true;
    openStore()
      .then(({ db, drafts }) => {
        if (!live) {
          db.close();
          return;
        }
        store.db = db;
        store.drafts = drafts;
      })
      .catch(failed)
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [admin, ready]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  function save(d, immediate = false, page = pageGame) {
    const old = store.drafts.get(page);
    store.drafts.set(page, d);
    store.pending.add(page);
    if (old?.images !== d.images) store.pictures.add(page);
    clearTimeout(store.timer);
    if (immediate || !hasContent(d)) flush();
    else store.timer = setTimeout(flush, 450);
    refresh((v) => v + 1);
  }
  function follow(page, section, destination = page) {
    flush();
    const previous = store.drafts.get(page);
    if (!hasContent(previous)) store.drafts.delete(page);
    else if (section !== undefined)
      save({ ...previous, game: destination, section }, false, page);
  }
  function change(patch) {
    save({ ...inline, ...patch }, !("body" in patch));
  }
  return {
    inline,
    ready,
    follow,
    change,
    removeSection(id) {
      for (const [page, row] of store.drafts) {
        if (row.section == id) save({ ...row, section: "" }, false, page);
      }
    },
    clear: () => save({ ...blank(inline.game), section: inline.section }, true),
  };
}
