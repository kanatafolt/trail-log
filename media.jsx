import { ImageMenu } from "./screenshot-actions";
import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Trash2, X } from "lucide-react";
export function fileDrop(add) {
  return {
    onDragOver(e) {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        e.currentTarget.classList.add("dragging");
      }
    },
    onDragLeave(e) {
      if (!e.currentTarget.contains(e.relatedTarget))
        e.currentTarget.classList.remove("dragging");
    },
    onDrop(e) {
      e.preventDefault();
      e.currentTarget.classList.remove("dragging");
      add([...e.dataTransfer.files]);
    },
  };
}
export const media = (k) =>
  (import.meta.env.VITE_API || "/api") + "/media/" + k;

export function HeaderManager({
  game,
  headers,
  setHeaders,
  request,
  run,
  busy,
  add,
  preview,
}) {
  const rows = headers.filter((h) => h.game === game);
  return (
    <>
      <strong>{game || "すべての投稿"}</strong>
      <small>
        有効な画像からページを開くたびに1枚を選びます。すべて無効にすると標準のヘッダーに戻ります。
      </small>
      <label className="primary upload">
        <ImagePlus />
        {busy ? "処理中…" : "画像を選択、またはドロップ"}
        <input
          hidden
          type="file"
          multiple
          accept="image/*"
          disabled={busy}
          onChange={(e) => {
            add([...e.target.files]);
            e.target.value = "";
          }}
        />
      </label>
      {rows.map((row, index) => (
        <div className="line header-row" key={row.id}>
          <button
            type="button"
            className="header-thumb"
            aria-label={"ヘッダー画像 " + (index + 1) + " を拡大"}
            onClick={() =>
              preview(
                rows.map((h) => h.image),
                index,
              )
            }
          >
            <img src={media(row.image)} alt="登録済みヘッダー" />
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={!!row.enabled}
              disabled={busy}
              onChange={(e) => {
                const enabled = e.target.checked;
                run(async () => {
                  const changed = await request("/headers/" + row.id, "PUT", {
                    enabled,
                  });
                  setHeaders((prev) =>
                    prev.map((h) => (h.id === row.id ? changed : h)),
                  );
                });
              }}
            />
            有効
          </label>
          <button
            title="ヘッダー画像を削除"
            disabled={busy}
            onClick={() => {
              if (confirm("このヘッダー画像を削除しますか？"))
                run(async () => {
                  await request("/headers/" + row.id, "DELETE");
                  setHeaders((prev) => prev.filter((h) => h.id !== row.id));
                });
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  );
}

export function Viewer({
  items,
  start,
  onClose,
  renderPost,
  renderReel,
  actions,
}) {
  const [index, select] = useState(start);
  const [point, setPoint] = useState(null);
  useEffect(() => setPoint(null), [index]);

  const ref = useRef(),
    lastWheel = useRef(0);
  const { post, src, url } = items[index];
  const wheelStep = React.useEffectEvent(step);
  function step(n) {
    select((i) => Math.max(0, Math.min(items.length - 1, i + n)));
  }
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    const wheel = (e) => {
      if (
        dialog.querySelector(".image-menu") ||
        e.target.closest(".caption, .filmstrip") ||
        e.ctrlKey
      )
        return;
      e.preventDefault();
      const delta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 2) return;
      const now = Date.now();
      if (now - lastWheel.current > 220) wheelStep(Math.sign(delta));
      lastWheel.current = now;
    };
    dialog.addEventListener("wheel", wheel, { passive: false });
    return () => dialog.removeEventListener("wheel", wheel);
  }, []);
  return (
    <dialog
      className={
        post
          ? "viewer"
          : renderReel
            ? "viewer image-only has-reel"
            : "viewer image-only"
      }
      aria-label="画像プレビュー"
      ref={ref}
      onCancel={(e) => {
        if (point) {
          e.preventDefault();
          setPoint(null);
        } else onClose();
      }}
      onClickCapture={(e) => {
        if (point && !e.target.closest(".image-menu")) {
          e.stopPropagation();
          setPoint(null);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          step(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div
        className="stage"
        onMouseDown={(e) => {
          if (e.detail > 1) e.preventDefault();
        }}
        onClick={(e) => {
          const el = e.target;
          if (el === e.currentTarget) {
            onClose();
            return;
          }
          if (el.tagName !== "IMG" || !el.naturalWidth) return;
          // object-fit: contain leaves letterboxing inside the image element.
          const rect = el.getBoundingClientRect();
          const scale = Math.min(
            rect.width / el.naturalWidth,
            rect.height / el.naturalHeight,
          );
          const dx = Math.abs(e.clientX - rect.left - rect.width / 2);
          const dy = Math.abs(e.clientY - rect.top - rect.height / 2);
          if (
            dx > (scale * el.naturalWidth) / 2 ||
            dy > (scale * el.naturalHeight) / 2
          )
            onClose();
        }}
      >
        <img
          onContextMenu={
            actions
              ? (e) => {
                  e.preventDefault();
                  setPoint({ x: e.clientX, y: e.clientY });
                }
              : undefined
          }
          draggable={false}
          key={url || src}
          src={url || media(src)}
          alt={"画像 " + (index + 1)}
        />
        {items.length > 1 && (
          <>
            <button
              aria-label="前の画像"
              disabled={!index}
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="次の画像"
              disabled={index === items.length - 1}
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
            <span>
              {index + 1} / {items.length}
            </span>
          </>
        )}
      </div>
      {point && (
        <ImageMenu
          point={point}
          close={() => setPoint(null)}
          item={items[index]}
          actions={actions}
        />
      )}
      {renderReel?.(index, select)}
      {post && (
        <div className="caption" key={post.id}>
          {renderPost(post, true)}
        </div>
      )}
      <button className="dismiss" aria-label="閉じる" onClick={onClose}>
        <X />
      </button>
    </dialog>
  );
}
