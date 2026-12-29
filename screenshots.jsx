import React, { useEffect, useState, useRef } from "react";
import { FolderOpen, RefreshCw, Plus, X } from "lucide-react";

const limit = 16;
const imageName = /\.(?:png|jpe?g|webp|avif|gif|bmp)$/i;
const canPick = typeof window.showDirectoryPicker === "function";
const folders = new Map();
const events = new EventTarget();

// Only directory handles are persisted. Files and thumbnails stay in this tab.
async function stored(game, handle) {
  const db = await new Promise((resolve, reject) => {
    const opening = indexedDB.open("trail-log-screenshots", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("folders");
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        "folders",
        handle === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("folders");
      const req =
        handle === undefined
          ? store.get(game)
          : handle
            ? store.put(handle, game)
            : store.delete(game);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function newest(files) {
  return files
    .filter(
      (f) =>
        f && imageName.test(f.name) && (!f.type || f.type.startsWith("image/")),
    )
    .sort(
      (a, b) =>
        b.lastModified - a.lastModified ||
        b.name.localeCompare(a.name, undefined, { numeric: true }),
    )
    .slice(0, limit);
}

async function readFolder(handle, cancelled) {
  let files = [],
    batch = [];
  async function collect() {
    const results = await Promise.all(
      batch.map(async (entry) => {
        try {
          return await entry.getFile();
        } catch (e) {
          if (e.name !== "NotFoundError") throw e;
        }
      }),
    );
    files = newest([...files, ...results]);
    batch = [];
  }
  for await (const entry of handle.values()) {
    if (cancelled()) return [];
    if (entry.kind === "file" && imageName.test(entry.name)) batch.push(entry);
    if (batch.length === 16) await collect();
  }
  await collect();
  return files;
}

export function Screenshots({ game, attach, full, preview }) {
  const [folder, setFolder] = useState(null),
    [files, setFiles] = useState([]),
    [loading, load] = useState(false);
  const [message, status] = useState(""),
    [warning, warn] = useState("");
  const input = useRef(),
    ticket = useRef(0);
  const [items, setItems] = useState([]);
  useEffect(() => {
    const entries = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
    }));
    setItems(entries);
    return () => entries.forEach((item) => URL.revokeObjectURL(item.url));
  }, [files]);

  async function refresh(current, ask = false) {
    const id = ++ticket.current;
    const stale = () => ticket.current !== id;
    load(true);
    status("");
    try {
      if (current === undefined) {
        current = folders.has(game)
          ? folders.get(game)
          : canPick
            ? await stored(game)
            : null;
        if (stale()) return;
      }
      setFolder(current);
      if (!current) {
        setFiles([]);
        return;
      }
      let list = current.files;
      if (!list) {
        const perm = ask
          ? await current.requestPermission({ mode: "read" })
          : await current.queryPermission({ mode: "read" });
        if (stale()) return;
        if (perm !== "granted") {
          setFiles([]);
          status("更新ボタンからフォルダの読み取りを許可してください。");
          return;
        }
        list = await readFolder(current, stale);
      }
      if (!stale()) {
        setFiles(list);
        if (!list.length) status("フォルダ直下に画像がありません。");
      }
    } catch {
      if (!stale()) {
        setFiles([]);
        status("フォルダを読み込めません。再選択してください。");
      }
    } finally {
      if (!stale()) load(false);
    }
  }
  useEffect(() => {
    const sync = (e) => {
      if (e.detail === game) refresh();
    };
    events.addEventListener("change", sync);
    refresh();
    return () => {
      ++ticket.current;
      events.removeEventListener("change", sync);
    };
  }, [game]);

  async function remember(current) {
    folders.set(game, current);
    warn("");
    events.dispatchEvent(new CustomEvent("change", { detail: game }));
    if (canPick)
      try {
        await stored(game, current);
      } catch {
        warn("フォルダ設定を端末に保存できませんでした。");
      }
  }
  async function pick() {
    if (!canPick) {
      input.current.click();
      return;
    }
    try {
      const dir = await window.showDirectoryPicker({
        mode: "read",
        id: "trail-log",
      });
      await remember(dir);
    } catch (e) {
      if (e.name !== "AbortError") status("フォルダを選択できませんでした。");
    }
  }
  const name = game || "ゲームなし";
  return (
    <div className="screenshots">
      <div className="tools">
        <button
          type="button"
          onClick={pick}
          disabled={loading}
          title={name + "のスクリーンショットフォルダを選択"}
        >
          <FolderOpen />
          <span>
            {folder ? folder.name : "スクリーンショットフォルダを選択"}
          </span>
        </button>
        {folder && (
          <>
            <button
              type="button"
              aria-label="スクリーンショットを更新"
              title="更新"
              disabled={loading}
              onClick={() => (canPick ? refresh(folder, true) : pick())}
            >
              <RefreshCw />
            </button>
            <button
              type="button"
              aria-label="フォルダ設定を解除"
              title="フォルダ設定を解除"
              onClick={() => remember(null)}
            >
              <X />
            </button>
          </>
        )}
        {!canPick && (
          <input
            ref={input}
            type="file"
            webkitdirectory=""
            hidden
            multiple
            onChange={(e) => {
              const all = [...e.target.files];
              e.target.value = "";
              if (all.length)
                remember({
                  name: all[0].webkitRelativePath.split("/")[0],
                  files: newest(
                    all.filter(
                      (f) => f.webkitRelativePath.split("/").length === 2,
                    ),
                  ),
                });
            }}
          />
        )}
      </div>
      {loading ? (
        <small>読み込み中…</small>
      ) : (
        message && <small>{message}</small>
      )}
      {warning && <small>{warning}</small>}
      {!canPick && folder && (
        <small>このブラウザでは更新時にフォルダを再選択してください。</small>
      )}
      {items.length > 0 && (
        <div className="reel" key={items[0].url}>
          {items.map(({ file, url }, i) => (
            <div className="shot" key={url}>
              <button
                type="button"
                title={file.name}
                onClick={() => preview(items, i)}
              >
                <img
                  src={url}
                  loading="lazy"
                  decoding="async"
                  alt={file.name}
                />
              </button>
              <button
                type="button"
                className="pin"
                disabled={full}
                title="投稿に添付"
                aria-label={file.name + "を添付"}
                onClick={() => attach([file])}
              >
                <Plus />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
