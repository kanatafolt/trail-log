import { useState, useRef, useEffect } from "react";
import { games } from "./shared";

export const hasContent = (d) => !!(d?.body || d?.images.length);
const key = "trail-log-destination";
const routeKey = () => location.pathname + location.search;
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
      const images = tx.objectStore("images").getAll();
      const keys = tx.objectStore("images").getAllKeys();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        const drafts = new Map();
        for (const row of rows.result) {
          const blobs = images.result[keys.result.indexOf(row.game)] || [];
          drafts.set(row.game, {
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

export function useDrafts(admin, defaultGame, defaultSection, warn) {
  const [ready, setReady] = useState(false);
  const [target, setTarget] = useState(null);
  const [, refresh] = useState(0);
  const store = useRef({
    drafts: new Map(),
    pending: new Set(),
    pictures: new Set(),
  }).current;
  const game = target ?? defaultGame;
  const inline = store.drafts.get(game) ?? {
    ...blank(game),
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
        const saved = localStorage.getItem(key);
        for (const g of ["", ...games])
          if (saved === JSON.stringify([routeKey(), g]) && drafts.has(g))
            setTarget(g);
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
  function save(d, immediate = false) {
    const old = store.drafts.get(d.game);
    store.drafts.set(d.game, d);
    store.pending.add(d.game);
    if (old?.images !== d.images) store.pictures.add(d.game);
    clearTimeout(store.timer);
    if (immediate || !hasContent(d)) flush();
    else store.timer = setTimeout(flush, 450);
    refresh((v) => v + 1);
  }
  function follow(g, s) {
    flush();
    setTarget(null);
    localStorage.removeItem(key);
    const previous = store.drafts.get(g);
    if (!hasContent(previous)) store.drafts.delete(g);
    else if (s !== undefined) save({ ...previous, section: s });
  }
  function change(patch) {
    const dest = patch.game;
    if (dest === undefined || dest === game) {
      save({ ...inline, ...patch }, !!patch.images);
      return;
    }
    const existing = store.drafts.get(dest);
    if (hasContent(inline)) {
      if (
        hasContent(existing) &&
        !confirm(
          (dest || "ゲームなし") +
            " に下書きがあります。現在の内容で上書きして移動しますか？",
        )
      )
        return;
      existing?.images.forEach((f) => URL.revokeObjectURL(f.url));
      save({ ...inline, ...patch });
      save(blank(game), true);
    } else if (!existing) save({ ...blank(dest), section: "" });
    setTarget(dest);
    localStorage.setItem(key, JSON.stringify([routeKey(), dest]));
  }
  return {
    inline,
    ready,
    follow,
    change,
    removeSection(id) {
      for (const row of store.drafts.values()) {
        if (row.section == id) save({ ...row, section: "" });
      }
    },
    clear: () => save({ ...blank(game), section: inline.section }, true),
  };
}
