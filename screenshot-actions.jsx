import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ExternalLink,
  Download,
  Copy,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { signature } from "./screenshot-cache";

export const binName = "Trail Log ごみ箱";
async function writable(folder) {
  if ((await folder.requestPermission({ mode: "readwrite" })) !== "granted")
    throw Error("フォルダの書き込み許可が必要です。");
}

async function identical(a, b) {
  if (a.size !== b.size) return false;
  for (let i = 0; i < a.size; i += 1048576) {
    const bytes = async (f) =>
      new Uint8Array(await f.slice(i, i + 1048576).arrayBuffer());
    const [x, y] = await Promise.all([bytes(a), bytes(b)]);
    if (!x.every((v, j) => v === y[j])) return false;
  }
  return true;
}

// Native moves are limited to some file systems. For local disks, verify the
// closed copy and recheck the source before removing the original entry.
async function transfer(from, to, file) {
  const source = await from.getFileHandle(file.name);
  const original = await source.getFile();
  if (
    signature(original) !== signature(file) ||
    !file.size ||
    !(await identical(original, file))
  )
    throw Error("画像が変更されています。再読み込みしてください。");
  try {
    await to.getFileHandle(file.name);
    throw Error("同名のファイルがあるため移動できません。");
  } catch (e) {
    if (e.name !== "NotFoundError") throw e;
  }
  if (source.move) {
    try {
      await source.move(to);
      return;
    } catch (e) {
      if (e.name !== "NotSupportedError") throw e;
    }
  }
  const destination = await to.getFileHandle(file.name, { create: true });
  const stream = await destination.createWritable();
  await original.stream().pipeTo(stream);
  const saved = await destination.getFile();
  if (
    !(await identical(original, saved)) ||
    signature(await source.getFile()) !== signature(original) ||
    signature(await destination.getFile()) !== signature(saved)
  )
    throw Error("コピーを検証できないため元画像を残しました。");
  await from.removeEntry(file.name);
}
export async function trash(folder, file) {
  await writable(folder);
  const bin = await folder.getDirectoryHandle(binName, { create: true });
  const dir = await bin.getDirectoryHandle(crypto.randomUUID(), {
    create: true,
  });
  await transfer(folder, dir, file);
}
export function Bin({ folder, close, refresh }) {
  const ref = useRef();
  const [items, set] = useState(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  useLayoutEffect(() => {
    ref.current.showModal();
    async function list() {
      let bin;
      try {
        bin = await folder.getDirectoryHandle(binName);
      } catch (e) {
        if (e.name === "NotFoundError") return set([]);
        throw e;
      }
      const rows = [];
      for await (const dir of bin.values()) {
        if (dir.kind !== "directory" || !/^[-0-9a-f]{36}$/.test(dir.name))
          continue;
        for await (const entry of dir.values()) {
          if (
            entry.kind === "file" &&
            /\.(png|jpe?g|webp|avif|gif|bmp)$/i.test(entry.name)
          )
            rows.push({ dir, file: await entry.getFile() });
        }
      }
      set(rows.sort((a, b) => b.file.lastModified - a.file.lastModified));
    }
    list().catch((e) => warn(e.message));
  }, []);
  async function restore(item) {
    wait(true);
    warn("");
    try {
      await writable(folder);
      await transfer(item.dir, folder, item.file);
      set((old) => old.filter((row) => row !== item));
      refresh();
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="panel">
        <div className="line">
          <h2>{binName}</h2>
          <button onClick={close} aria-label="閉じる">
            <X />
          </button>
        </div>
        <small>
          {folder.name} 内の「{binName}」から元のフォルダに戻します。
        </small>
        {error && <p role="alert">{error}</p>}
        {!items?.length && !error && (items ? "ごみ箱は空です" : "読み込み中…")}
        {items?.map((item) => (
          <div className="line" key={item.dir.name + item.file.name}>
            <span>
              {item.file.name}
              <br />
              <small>{new Date(item.file.lastModified).toLocaleString()}</small>
            </span>
            <button disabled={busy} onClick={() => restore(item)}>
              元に戻す
            </button>
          </div>
        ))}
      </div>
    </dialog>
  );
}

async function png(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("コピーできませんでした"))),
      "image/png",
    ),
  );
}
async function download(file, url) {
  if (window.showSaveFilePicker) {
    const handle = await window.showSaveFilePicker({
      suggestedName: file.name,
    });
    if (
      (await handle.getFile()).size &&
      !confirm("選択したファイルを上書きしますか？")
    )
      return;
    await file.stream().pipeTo(await handle.createWritable());
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
  }
}

export function ImageMenu({ point, close, item: { file, url }, actions }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current,
      box = el.closest("dialog").getBoundingClientRect();
    el.style.left =
      Math.max(0, Math.min(point.x - box.left, box.width - el.offsetWidth)) +
      "px";
    el.style.top =
      Math.max(0, Math.min(point.y - box.top, box.height - el.offsetHeight)) +
      "px";
    el.querySelector("button").focus({ preventScroll: true });
  }, [point]);
  const button = (Icon, label, fn, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={async () => {
        close();
        try {
          await fn();
        } catch (e) {
          if (e.name !== "AbortError") alert(e.message);
        }
      }}
    >
      <Icon />
      {label}
    </button>
  );
  return (
    <div
      ref={ref}
      className="actions image-menu"
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
    >
      {button(ExternalLink, "新しいタブで開く", () =>
        window.open(url, "_blank", "noopener"),
      )}
      {button(Download, "名前を付けて保存", () => download(file, url))}
      {button(
        Copy,
        "画像をコピー",
        () =>
          navigator.clipboard.write([
            new ClipboardItem({ "image/png": png(file) }),
          ]),
        !navigator.clipboard?.write || !window.ClipboardItem,
      )}
      {button(
        Plus,
        "投稿に追加",
        () => actions.attach([file]),
        actions.disabled,
      )}
      {button(
        ImagePlus,
        "ヘッダーに追加",
        () => actions.addHeader([file]),
        actions.busy,
      )}
      <small>追加先　{actions.headerGame || "すべての投稿"}</small>
      {button(
        Trash2,
        "ごみ箱に移動",
        () => actions.remove(file),
        actions.busy || !actions.remove,
      )}
      <small>
        {actions.remove
          ? "フォルダ内の「" + binName + "」へ移動"
          : "書き込み可能なフォルダが必要です"}
      </small>
    </div>
  );
}
