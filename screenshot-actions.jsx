import React, { useLayoutEffect, useRef } from "react";
import { ExternalLink, Download, Copy, ImagePlus, Plus } from "lucide-react";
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
    </div>
  );
}
