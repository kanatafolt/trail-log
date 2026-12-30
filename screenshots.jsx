import { trash, Bin, binName } from "./screenshot-actions";
import React, { useEffect, useState, useRef } from "react";
import { FolderOpen, RefreshCw, Plus, X, FolderX, Images } from "lucide-react";

import { createPortal } from "react-dom";
import { Viewer } from "./media";
import { optimizeImage } from "./vendor/image";
const limit = 50;
const imageName = /\.(?:png|jpe?g|webp|avif|gif|bmp)$/i;
const canPick = typeof window.showDirectoryPicker === "function";
const folders = new Map();
const events = new EventTarget();

import {
  signature,
  loadFolder,
  saveFolder,
  cachedPreviews,
  savePreview,
} from "./screenshot-cache";
import placeholder from "./loading.svg";
const snapshots = new Map();
const memory = new WeakMap();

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

// Collect visibility callbacks before starting the newest pending preview.
// The sorted reel order is the priority even when observers fire out of order.
const queue = new Set();
let processing = false;
function enqueue(task) {
  queue.add(task);
  if (processing) return;
  processing = true;
  requestAnimationFrame(async () => {
    while (queue.size) {
      const next = [...queue].sort((a, b) => a.rank - b.rank)[0];
      queue.delete(next);
      await next.run();
    }
    processing = false;
  });
}
function Thumbnail({ item, rank }) {
  const ref = useRef();
  useEffect(() => {
    const img = ref.current;
    let active = true,
      url;
    const { file } = item;
    const record = memory.get(file);
    function display(blob) {
      if (!active) return;
      url = URL.createObjectURL(blob);
      img.src = url;
    }
    const task = {
      rank,
      async run() {
        try {
          if (!record.blob) {
            const { blob } = await optimizeImage(file, {
              maxEdge: 480,
              quality: 0.78,
              targetBytes: 0,
            });
            record.blob = blob;
            if (record.revision && snapshots.get(record.game)?.includes(file)) {
              savePreview(record.game, record.revision, file, blob).catch(
                () => {},
              );
            }
          }
          display(record.blob);
        } catch {
          if (active) img.src = item.url;
        }
      },
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        enqueue(task);
      },
      { rootMargin: "250px" },
    );
    if (record.blob) display(record.blob);
    else observer.observe(img);
    return () => {
      active = false;
      observer.disconnect();
      queue.delete(task);
      if (url) URL.revokeObjectURL(url);
    };
  }, [item, rank]);
  return (
    <img
      ref={ref}
      src={placeholder}
      alt={item.file.name}
      draggable={false}
      onError={(e) => {
        if (e.currentTarget.src !== placeholder)
          e.currentTarget.src = placeholder;
      }}
    />
  );
}

function Shots({ items, open, attach, disabled, grid = false, index }) {
  const list = useRef();
  useEffect(() => {
    if (grid) return;
    const node = list.current;
    function wheel(e) {
      if (e.ctrlKey || node.scrollWidth <= node.clientWidth) return;
      const delta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const unit =
        e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? node.clientWidth : 1;
      e.preventDefault();
      node.scrollLeft += delta * unit;
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [grid]);
  useEffect(() => {
    if (index === undefined) return;
    const node = list.current,
      shot = node.children[index];
    if (shot)
      node.scrollLeft =
        shot.offsetLeft - (node.clientWidth - shot.offsetWidth) / 2;
  }, [index]);
  return (
    <div className={grid ? "shot-grid" : "reel"} ref={list}>
      {items.map((item, i) => (
        <div className="shot" key={item.url}>
          <button
            type="button"
            title={item.file.name}
            aria-current={index === i ? "true" : undefined}
            onClick={() => open(i)}
          >
            <Thumbnail item={item} rank={i} />
          </button>
          {attach && (
            <button
              type="button"
              className="pin"
              disabled={disabled}
              title="投稿に添付"
              aria-label={item.file.name + "を添付"}
              onClick={() => attach([item.file])}
            >
              <Plus />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
function Overview({ folder, close, items, count, error, ...props }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="スクリーンショット一覧"
      className="overview"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="overview-title">
        <Images />
        <h2>{folder.name}</h2>
        <small>
          {items.length}枚 · 添付 {count}/4
        </small>
        <button type="button" aria-label="閉じる" onClick={close}>
          <X />
        </button>
      </div>
      {error && <small role="alert">{error}</small>}
      <Shots grid items={items} {...props} />
    </dialog>
  );
}

export function Screenshots({
  game,
  attach,
  count,
  busy,
  error,
  addHeader,
  headerGame,
}) {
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
        if (!folders.has(game) && canPick) {
          const saved = await loadFolder(game);
          if (stale()) return;
          if (!folders.has(game)) folders.set(game, saved || null);
        }
        current = folders.get(game)?.handle;
      }
      setFolder(current);
      if (!current) {
        setFiles([]);
        return;
      }
      const revision = folders.get(game)?.revision;
      let list = current.files;
      if (!list) {
        const perm = ask
          ? await current.requestPermission({ mode: "read" })
          : await current.queryPermission({ mode: "read" });
        if (stale()) return;
        if (perm !== "granted") {
          snapshots.delete(game);
          setFiles([]);
          status("更新ボタンからフォルダの読み取りを許可してください。");
          return;
        }
        list =
          (!ask && snapshots.get(game)) || (await readFolder(current, stale));
      }
      if (stale()) return;
      const previous = snapshots.get(game);
      if (previous !== list) {
        const known = new Map(previous?.map((file) => [signature(file), file]));
        const saved = revision
          ? await cachedPreviews(game, revision, list).catch(() => new Map())
          : new Map();
        if (stale()) return;
        list = list.map((file) => {
          const key = signature(file);
          const old = known.get(key);
          if (old) return old;
          memory.set(file, { game, revision, blob: saved.get(key) });
          return file;
        });
        if (
          previous &&
          previous.length === list.length &&
          list.every((file, i) => file === previous[i])
        )
          list = previous;
        snapshots.set(game, list);
      }
      setFiles(list);
      if (!list.length) status("フォルダ直下に画像がありません。");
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
    const record = current
      ? { handle: current, revision: canPick ? crypto.randomUUID() : null }
      : null;
    folders.set(game, record);
    snapshots.delete(game);
    setFiles([]);
    warn("");
    events.dispatchEvent(new CustomEvent("change", { detail: game }));
    if (canPick)
      try {
        await saveFolder(game, record);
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
  const [menu, setMenu] = useState(false);
  const [result, setResult] = useState("");
  useEffect(() => {
    if (result) {
      const timer = setTimeout(() => setResult(""), 3000);
      return () => clearTimeout(timer);
    }
  }, [result]);
  const [bin, showBin] = useState(false),
    [moving, setMoving] = useState(false);
  const canTrash = !!folder?.getDirectoryHandle;
  async function rescan() {
    snapshots.delete(game);
    events.dispatchEvent(new CustomEvent("change", { detail: game }));
  }
  async function remove(file) {
    if (moving) return;
    setMoving(true);
    try {
      await trash(folder, file);
      preview(null);
      rescan();
    } finally {
      setMoving(false);
    }
  }
  const [overview, showOverview] = useState(false);
  const [start, preview] = useState(null);
  const controls = useRef();
  const disabled = busy || count >= 4;
  useEffect(() => {
    if (!menu) return;
    function outside(e) {
      if (!controls.current.contains(e.target)) setMenu(false);
    }
    function escape(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        setMenu(false);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  const props = { items, open: preview, attach, disabled };
  return (
    <div className="screenshots">
      <div className="tools">
        {folder ? (
          <>
            <div className="folder-actions" ref={controls}>
              <button
                type="button"
                aria-label="フォルダメニュー"
                title="フォルダメニュー"
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                <FolderOpen />
              </button>
              {menu && (
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false);
                      pick();
                    }}
                  >
                    <FolderOpen />
                    フォルダを再選択
                  </button>
                  {canTrash && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        showBin(true);
                      }}
                    >
                      {binName}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false);
                      remember(null);
                    }}
                  >
                    <FolderX />
                    フォルダ設定を解除
                  </button>
                </div>
              )}
            </div>
            <button
              className="folder-name"
              type="button"
              disabled={!items.length || loading}
              title="スクリーンショット一覧"
              onClick={() => showOverview(true)}
            >
              <span>{folder.name}</span>
              <Images />
            </button>
            <button
              type="button"
              aria-label="スクリーンショットを更新"
              title="更新"
              disabled={loading}
              onClick={() => (canPick ? refresh(folder, true) : pick())}
            >
              <RefreshCw />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={pick}
            disabled={loading}
            title={game + "のスクリーンショットフォルダを選択"}
          >
            <FolderOpen />
            <span>スクリーンショットフォルダを選択</span>
          </button>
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
      {loading
        ? folder &&
          !items.length && (
            <div
              className="reel loading-reel"
              role="status"
              aria-label="読み込み中"
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <div className="skeleton" key={i}>
                  <img alt="" src={placeholder} />
                </div>
              ))}
            </div>
          )
        : message && <small>{message}</small>}
      {warning && <small>{warning}</small>}
      {!canPick && folder && (
        <small>このブラウザでは更新時にフォルダを再選択してください。</small>
      )}
      {items.length > 0 && <Shots key={items[0].url} {...props} />}
      {overview &&
        folder &&
        createPortal(
          <Overview
            {...props}
            folder={folder}
            count={count}
            error={error || message}
            close={() => showOverview(false)}
          />,
          document.body,
        )}
      {bin &&
        folder &&
        createPortal(
          <Bin folder={folder} close={() => showBin(false)} refresh={rescan} />,
          document.body,
        )}
      {start !== null &&
        items[start] &&
        createPortal(
          <Viewer
            items={items}
            start={start}
            actions={{
              attach,
              addHeader: async (files) => {
                if (await addHeader(files))
                  setResult(
                    (headerGame || "すべての投稿") +
                      " のヘッダーに追加しました",
                  );
              },
              headerGame,
              disabled: disabled || moving,
              busy: busy || moving,
              remove: canTrash ? remove : null,
            }}
            onClose={() => preview(null)}
            renderReel={(index, select) => (
              <div className="filmstrip">
                <div className="film-actions">
                  <small>
                    {error ||
                      result ||
                      (moving ? "移動中…" : "添付 " + count + "/4")}
                  </small>
                  <button
                    type="button"
                    className="primary"
                    disabled={disabled}
                    onClick={() => attach([items[index].file])}
                  >
                    <Plus />
                    {busy ? "添付中…" : "投稿に追加"}
                  </button>
                </div>
                <Shots items={items} index={index} open={select} />
              </div>
            )}
          />,
          document.body,
        )}
    </div>
  );
}
