import React, { useState, useEffect, useRef } from "react";

export function ThreadContext({
  post,
  request,
  visibility,
  renderPost,
  reply = false,
}) {
  const [rows, setRows] = useState([post]);
  const [expanded, expand] = useState(false);
  const [error, warn] = useState("");
  const ref = useRef();
  useEffect(() => {
    if (!post.thread && !post.replies) return;
    let live = true;
    async function load() {
      const params = new URLSearchParams({ thread: post.id });
      if (visibility !== null) params.set("visible", visibility);
      const result = [];
      while (live) {
        const page = await request("/posts?" + params);
        if (!live) return;
        result.push(...page.posts);
        if (!page.more || !page.posts.length) break;
        params.set("after", page.posts.at(-1).id);
      }
      if (result.some((r) => r.id === post.id)) setRows(result);
    }
    load().catch((e) => warn(e.message));
    return () => {
      live = false;
    };
  }, [post.id, visibility]);
  React.useLayoutEffect(() => {
    if (reply) return;
    const current = ref.current.querySelector(".current");
    if (current)
      ref.current.parentElement.scrollTop = Math.max(0, current.offsetTop - 80);
  }, [rows, reply]);
  const list = reply && !expanded ? rows.slice(-1) : rows;
  return (
    <div className={"conversation " + (reply ? "history" : "")} ref={ref}>
      {error && <small role="alert">{error}</small>}
      {reply && rows.length > 1 && (
        <button className="fold" onClick={() => expand(!expanded)}>
          {expanded
            ? "以前の投稿を折りたたむ"
            : "以前の" + (rows.length - 1) + "件を表示"}
        </button>
      )}
      {list.map((row) => (
        <div
          key={row.id}
          className={
            "segment " +
            (!reply && post.id === row.id && rows.length > 1 ? "current" : "")
          }
          onClick={(e) => {
            if (
              reply &&
              !e.target.closest("a,button") &&
              window.getSelection().isCollapsed
            )
              expand(true);
          }}
        >
          {!reply && post.id === row.id && rows.length > 1 && (
            <small>表示中の画像</small>
          )}
          {row.hidden ? (
            <small>ネタバレ防止のため非表示</small>
          ) : (
            renderPost(
              row,
              !reply && post.id === row.id,
              reply ? "history" : "caption",
            )
          )}
        </div>
      ))}
    </div>
  );
}

export function SectionHandle({ section, move, busy }) {
  const start = useRef();
  function target(e) {
    return document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-section]");
  }
  return (
    <button
      type="button"
      className="grip"
      title="ドラッグして並べ替え"
      disabled={busy}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = e.currentTarget.closest("[data-section]");
        start.current.classList.add("moving");
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const dialog = e.currentTarget.closest("dialog"),
          rect = dialog.getBoundingClientRect();
        if (e.clientY < rect.top + 44) dialog.scrollTop -= 12;
        if (e.clientY > rect.bottom - 44) dialog.scrollTop += 12;
        dialog.querySelector(".destination")?.classList.remove("destination");
        const row = target(e);
        if (row && row !== start.current) row.classList.add("destination");
      }}
      onLostPointerCapture={(e) => {
        start.current?.classList.remove("moving");
        start.current = null;
        e.currentTarget
          .closest("dialog")
          ?.querySelector(".destination")
          ?.classList.remove("destination");
      }}
      onPointerUp={(e) => {
        const row = target(e);
        if (start.current && row && row !== start.current)
          move(section.id, Number(row.dataset.section));
      }}
      onKeyDown={(e) => {
        if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        const row = e.currentTarget.closest("[data-section]");
        const to = (
          e.key === "ArrowUp"
            ? row.previousElementSibling
            : row.nextElementSibling
        )?.dataset.section;
        if (to) move(section.id, Number(to));
      }}
    >
      ⠿
    </button>
  );
}
