import { useDrafts, hasContent } from "./drafts";
import { ThreadContext, SectionHandle } from "./threads";
import {
  Banner,
  GrowingInput,
  Preferences,
  Spoiler,
  useSpoilers,
} from "./feed";
import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  EyeOff,
  MountainSnow,
  Moon,
  Sun,
  LogIn,
  LogOut,
  Search,
  SlidersHorizontal,
  Gamepad2,
  BookOpen,
  Images,
  List,
  X,
  Plus,
  PenLine,
  Trash2,
  MessagesSquare,
  ChevronLeft,
  Menu,
  Ellipsis,
  Feather,
  ImagePlus,
  Send,
  TentTree,
} from "lucide-react";
import { optimizeImage } from "./vendor/image";
import { games, measure, longLength } from "./shared";
import { landscape } from "./landscape";
import "./style.css";
const base = import.meta.env.VITE_API || "/api";
const storage = "trail-log-session";
import { Screenshots } from "./screenshots";
import { HeaderManager, Viewer, media, fileDrop } from "./media";
import { readRoute, route, themeFor, dateLabel } from "./journal";
const fresh = () => ({ game: "", section: "", images: [], body: "" });
function Badge({ game }) {
  const t = themeFor(game);
  return t ? (
    <img className="badge" src={t.icon} alt="" referrerPolicy="no-referrer" />
  ) : (
    <MountainSnow className="trail-mark" />
  );
}
async function request(path, method = "GET", data) {
  const headers = {};
  if (method !== "GET" && localStorage[storage])
    headers.Authorization = "Bearer " + localStorage[storage];
  let body = data;
  if (data && !(data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(data);
  }
  const res = await fetch(base + path, { method, headers, body });
  if (res.status === 401 && path != "/login") {
    localStorage.removeItem(storage);
    window.dispatchEvent(new Event("signout"));
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json)
    throw Error(json?.error || "サーバーに接続できませんでした");
  return json;
}
function Modal({ title, close, children, drop }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      {...(drop ? fileDrop(drop) : {})}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="panel">
        <div className="line">
          <h2>{title}</h2>
          <button aria-label="閉じる" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
// Keep the single toolbar in normal flow. Track actual scroll offsets so touch,
// keyboard and wheel navigation all reveal it in the same direction.
function usePageHeader() {
  const header = useRef(null);
  const last = useRef(0);
  function reveal() {
    document.documentElement.classList.remove("bar-hidden");
  }
  function hideForJump() {
    last.current = window.scrollY;
    if (last.current > header.current.offsetHeight)
      document.documentElement.classList.add("bar-hidden");
  }
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    const el = header.current;
    let height = 0;
    function measure() {
      height = el.offsetHeight;
      root.style.setProperty("--bar-height", height + "px");
      if (window.scrollY <= height) reveal();
    }
    function scroll() {
      const y = Math.max(
        0,
        Math.min(window.scrollY, root.scrollHeight - window.innerHeight),
      );
      if (y <= height) reveal();
      else if (Math.abs(y - last.current) < 5) return;
      else root.classList.toggle("bar-hidden", y > last.current);
      last.current = y;
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", scroll);
      root.style.removeProperty("--bar-height");
      reveal();
    };
  }, []);
  return { header, reveal, hideForJump };
}
function App() {
  const [dark, theme] = state(
    localStorage.trailTheme
      ? localStorage.trailTheme === "dark"
      : matchMedia("(prefers-color-scheme:dark)").matches,
  );
  const [admin, auth] = state(false),
    [modal, show] = state(""),
    [busy, setBusy] = state(false),
    [error, warn] = state("");
  const [sections, setSections] = state([]),
    [special, editSpecial] = state(fresh),
    [activity, setActivity] = state([]),
    [now, tick] = state(Date.now),
    [notice, notify] = state(""),
    [actions, menuFor] = state(null),
    [gallery, grid] = state(false),
    [zoom, view] = state(null);
  const [filter, setFilter] = state(readRoute),
    [input, type] = state(""),
    [menu, toggle] = state(false);
  const [thread, open] = state(location.hash.slice(1)),
    [posts, setPosts] = state([]),
    [more, next] = state(false),
    [loading, load] = state(true),
    [problem, issue] = state("");
  const [version, refresh] = state(0);
  const game = filter.game || "",
    section = filter.section || "";
  const separate = modal === "post";
  const [management, setManagement] = state(null);
  const latest = (g) => activity.find((a) => a.game === g);
  const currentSection = sections.find((s) => s.id == section);
  const [follow, setFollow] = state("game");
  const drafts = useDrafts(
    admin,
    game,
    game || currentSection?.game || "",
    section || (follow === "game" && game ? latest(game)?.section : "") || "",
    warn,
  );
  const inline = drafts.inline;
  const draft = separate ? special : inline;
  const dirtyReply = separate && !!special.thread && hasContent(special);
  useEffect(() => {
    if (!dirtyReply) return;
    const guard = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirtyReply]);
  const visual = themeFor(game);
  const [headers, setHeaders] = state([]);
  const banners = React.useMemo(() => {
    const pool = headers
      .filter((h) => h.game === game && h.enabled !== 0)
      .map((h) => media(h.image));
    return pool.length ? pool : visual ? [visual.banner] : [];
  }, [headers, game, visual]);
  const [visible, setVisible] = useSpoilers();
  const visibility = admin ? null : visible.join(",");
  const toolbar = usePageHeader();
  const focusAfter = useRef(false);

  const tail = useRef();
  const layout = useRef();
  function keepHeight(y = window.scrollY) {
    const container = layout.current;
    const top = container.getBoundingClientRect().top + window.scrollY;
    container.style.minHeight =
      Math.max(0, y + window.innerHeight - top + 1) + "px";
  }
  // Release space reserved for a short feed as the reader scrolls back up.
  useEffect(() => {
    let last = window.scrollY;
    const release = () => {
      if (window.scrollY < last && layout.current.style.minHeight) keepHeight();
      last = window.scrollY;
    };
    window.addEventListener("scroll", release);
    return () => window.removeEventListener("scroll", release);
  }, []);
  function focusComposer(scroll) {
    const composer = document.querySelector(".composer");
    if (!composer) return;
    if (scroll) {
      const y = composer.getBoundingClientRect().top + window.scrollY - 12;
      keepHeight(y);
      window.scrollTo(0, y);
      toolbar.hideForJump();
    }
    const input = composer.querySelector("textarea");
    const rect = input.getBoundingClientRect();
    input.focus({ preventScroll: true });
    if (!scroll && (rect.bottom < 0 || rect.top > window.innerHeight))
      input.scrollIntoView({ block: "nearest" });
  }
  React.useLayoutEffect(() => {
    if (!admin || busy || modal || !focusAfter.current) return;
    focusComposer(focusAfter.current === "jump");
    focusAfter.current = false;
  });
  function setPreference(id, value) {
    keepHeight();
    view(null);
    setVisible(id, value);
  }
  useEffect(() => {
    let live = true;
    request(admin ? "/headers/list" : "/headers", admin ? "POST" : "GET")
      .then((rows) => {
        if (live) setHeaders(rows);
      })
      .catch((e) => warn(e.message));
    return () => {
      live = false;
    };
  }, [admin]);

  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    const hide = () => menuFor(null);
    const escape = (e) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("click", hide);
    document.addEventListener("keydown", escape);
    return () => {
      clearInterval(timer);
      document.removeEventListener("click", hide);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (visual) root.style.setProperty("--game", visual.color);
    else root.style.removeProperty("--game");
    root.classList.toggle("themed", !!visual);
  }, [visual]);
  const close = () => {
    if (!busy) {
      if (
        dirtyReply &&
        !confirm("スレッドへの追記内容は失われます。閉じますか？")
      )
        return;
      if (modal === "post")
        special.images.forEach((img) => {
          if (img.url) URL.revokeObjectURL(img.url);
        });
      show("");
      warn("");
    }
  };
  const update = () => refresh((v) => v + 1);
  async function run(fn) {
    setBusy(true);
    warn("");
    try {
      await fn();
      return true;
    } catch (e) {
      warn(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.trailTheme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    history.scrollRestoration = "manual";
    window.onpopstate = () => {
      keepHeight();
      const f = readRoute();
      if (location.search !== lastQuery.current) {
        setFollow("game");
        drafts.follow(f.game, f.section || undefined);
        lastQuery.current = location.search;
      }
      setFilter((prev) => {
        if (route(prev) === route(f)) return prev;
        return { ...f, q: prev.q };
      });
      grid(false);
    };
    window.onhashchange = () => {
      grid(false);
      targeted.current = "";
      open(location.hash.slice(1));
      layout.current.style.minHeight = "";
      window.scrollTo(0, 0);
    };
    window.addEventListener("signout", () => {
      view(null);
      auth(false);
    });
    if (localStorage[storage])
      request("/session", "POST")
        .then(() => auth(true))
        .catch((e) => warn(e.message));
  }, []);
  useEffect(() => {
    let live = true;
    request("/activity")
      .then((rows) => {
        if (live) setActivity(rows);
      })
      .catch((e) => warn(e.message));
    request("/sections")
      .then((rows) => {
        if (live) setSections(rows);
      })
      .catch((e) => warn(e.message));
    return () => {
      live = false;
    };
  }, [version]);
  const targeted = useRef("");
  useEffect(() => {
    if (
      !thread ||
      targeted.current === thread ||
      gallery ||
      loading ||
      problem ||
      !posts.length
    )
      return;
    const entry = document.getElementById("entry-" + thread);
    if (!entry && more && posts.at(-1).id < Number(thread)) fetchPosts(true);
    else {
      targeted.current = thread;
      entry?.scrollIntoView({ block: "nearest" });
    }
  }, [thread, gallery, loading, problem, posts, more]);
  const lastQuery = useRef(location.search);
  const lastFeed = useRef("");
  const paramsKey = JSON.stringify([thread, filter, gallery, visibility]);
  const generation = useRef(0);
  async function fetchPosts(append = false) {
    const seq = ++generation.current;
    load(true);
    issue("");
    if (!append) {
      if (lastFeed.current !== paramsKey) setPosts([]);
      lastFeed.current = paramsKey;
      next(false);
    }
    const params = new URLSearchParams(thread ? { thread } : filter);
    if (visibility !== null) params.set("visible", visibility);
    if (gallery) params.set("media", "1");
    else if (!thread) params.set("group", "1");
    if (append) params.set(thread ? "after" : "before", posts.at(-1).id);
    try {
      const result = await request("/posts?" + params);
      if (seq === generation.current) {
        setPosts(append ? [...posts, ...result.posts] : result.posts);
        next(result.more);
      }
    } catch (e) {
      if (seq === generation.current) issue(e.message);
    } finally {
      if (seq === generation.current) load(false);
    }
  }
  React.useLayoutEffect(() => {
    fetchPosts();
  }, [paramsKey, version]);
  useEffect(() => {
    const button = tail.current;
    if (!button || loading || !more || problem) return;
    let active = true;
    const check = () => {
      if (
        active &&
        button.getBoundingClientRect().top <= window.innerHeight + 100
      ) {
        active = false;
        fetchPosts(true);
      }
    };
    const observer = new IntersectionObserver(check, { rootMargin: "100px" });
    observer.observe(button);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [loading, more, problem, posts, paramsKey]);
  function switchView(value) {
    keepHeight();
    grid(value);
  }
  function choose(f, sync = false) {
    keepHeight();
    if (sync || game !== (f.game || "") || section !== (f.section || "")) {
      const mode = sync === "section" ? "section" : "game";
      setFollow(mode);
      const g = f.game || sections.find((s) => s.id == f.section)?.game || "";
      drafts.follow(
        f.game || "",
        mode === "section" || f.section ? f.section || "" : undefined,
        g,
      );
    }
    view(null);
    const url = route(f);
    if (location.pathname + location.search + location.hash !== url)
      history.pushState(null, "", url);
    lastQuery.current = location.search;
    open("");
    grid(false);
    notify("");
    setFilter(f);
    type(f.q || "");
    toggle(false);
  }
  function compose(post = {}, reply = false) {
    if (reply && post.hasNext) return;
    view(null);
    editSpecial({
      locked: reply || !!post.thread || post.replies > 0,
      game: post.game || "",
      section: post.section || "",
      long: !!post.long,
      body: reply ? "" : post.body || "",
      images: reply ? [] : post.images || [],
      id: reply ? null : post.id,
      thread: reply ? post.thread || post.id : null,
      parent: reply ? post : null,
    });
    warn("");
    show("post");
  }
  function change(patch) {
    if (separate) editSpecial((prev) => ({ ...prev, ...patch }));
    else drafts.change(patch);
  }
  function moveSection(id, to) {
    const sorted = [...sections];
    const index = sorted.findIndex((s) => s.id === to);
    sorted.splice(
      index,
      0,
      ...sorted.splice(
        sorted.findIndex((s) => s.id === id),
        1,
      ),
    );
    run(async () => {
      await request("/sections/order", "PUT", { ids: sorted.map((s) => s.id) });
      setSections(sorted);
    });
  }
  function submit() {
    if (
      busy ||
      size(draft) > limit(draft) ||
      (!draft.body.trim() && !draft.images.length)
    )
      return;
    if (
      !draft.id &&
      !draft.game &&
      !draft.section &&
      !confirm("ゲームとセクションがどちらも未設定です。このまま投稿しますか？")
    )
      return;
    run(async () => {
      const data = new FormData();
      if (draft.parent) data.set("parent", draft.parent.id);
      data.set("long", draft.long ? "1" : "0");
      for (const key of ["body", "game", "section", "thread"])
        data.set(key, draft[key] || "");
      for (const image of draft.images)
        data.append("images", image.blob || image);
      await request(
        "/posts" + (draft.id ? "/" + draft.id : ""),
        draft.id ? "PUT" : "POST",
        data,
      );
      if (!separate) {
        focusAfter.current = true;
        keepHeight();
        drafts.clear();
        notify("投稿しました");
      } else if (!draft.id && !draft.thread) {
        notify("投稿しました");
      } else if (draft.thread) {
        grid(false);
        location.hash = draft.thread;
      }
      draft.images.forEach((img) => {
        if (img.url) URL.revokeObjectURL(img.url);
      });
      show("");
      update();
    });
  }
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => notify(""), 3000);
    return () => clearTimeout(id);
  }, [notice, version]);
  const size = (d) =>
    d.long ? longLength(d.body) : measure(d.body || "").weightedLength;
  const limit = (d) => (d.long ? 2000 : 280);
  function preview(images, start) {
    view({
      items: images.map((image) => ({ url: image.url || media(image) })),
      start,
    });
  }
  function uploadHeaders(files) {
    if (busy || !files.length) return;
    return run(async () => {
      for (const file of files) {
        const { blob } = await optimizeImage(file);
        const data = new FormData();
        data.append("image", blob);
        data.append("game", game);
        const row = await request("/headers", "POST", data);
        setHeaders((prev) => [row, ...prev]);
      }
    });
  }
  function attach(files) {
    if (busy || !files.length) return;
    run(async () => {
      if (files.length + draft.images.length > 4)
        throw Error("画像は4枚までです");
      const added = [];
      for (const file of files) {
        if (!file.type.startsWith("image/"))
          throw Error("画像ファイルを選択してください");
        const { blob } = await optimizeImage(file);
        added.push(blob);
      }
      change({
        images: [
          ...draft.images,
          ...added.map((blob) => ({ blob, url: URL.createObjectURL(blob) })),
        ],
      });
    });
  }

  const available = (g) => sections.filter((s) => !s.game || s.game === g);
  const quick = game
    ? available(game)
    : games.flatMap((g) => {
        const id = latest(g)?.recentSection;
        const row = sections.find((s) => s.id === id);
        return row ? [{ ...row, source: g }] : [];
      });
  const older = sections.filter((s) => !quick.some((row) => row.id === s.id));
  function chooseSection(id) {
    choose({ ...filter, section: id }, "section");
  }
  const options = (arr) =>
    arr.map((s) => (
      <option key={s.id} value={s.id}>
        {s.name}
      </option>
    ));
  const secName = (id) => sections.find((s) => s.id == id)?.name;
  const title = thread
    ? posts.length > 1
      ? "スレッド"
      : "投稿の詳細"
    : secName(section) || game || (filter.q ? "検索結果" : "すべての投稿");
  const imageButton = (post, i, isolated = false) => (
    <button
      key={post.images[i]}
      className="photo"
      onClick={() => {
        const items = (gallery && !isolated ? posts : [post])
          .filter((p) => admin || !p.section || visible.includes(p.section))
          .flatMap((p) => p.images.map((src) => ({ post: p, src })));
        view({
          items,
          start: items.findIndex((item) => item.src === post.images[i]),
        });
      }}
    >
      <img
        loading="lazy"
        src={media(post.images[i])}
        alt={"投稿画像 " + (i + 1)}
      />
    </button>
  );
  const gameSelect = (draft) => (
    <select
      aria-label="ゲーム"
      value={draft.game}
      onChange={(e) => change({ game: e.target.value, section: "" })}
    >
      <option value="">ゲームなし</option>
      {games.map((g) => (
        <option key={g}>{g}</option>
      ))}
    </select>
  );
  const editor = (draft) => {
    const count = size(draft);
    return (
      <fieldset disabled={busy} className="editor" {...fileDrop(attach)}>
        {draft.locked ? (
          <div className="row fixed-target">
            <Badge game={draft.game} />
            <strong>{draft.game || "ゲームなし"}</strong>
            <BookOpen />
            <span>{secName(draft.section) || "セクションなし"}</span>
          </div>
        ) : (
          <div className="row categories">
            {gameSelect(draft)}
            <select
              aria-label="セクション"
              value={draft.section || ""}
              onChange={(e) => change({ section: e.target.value })}
            >
              <option value="">セクションなし</option>
              {options(available(draft.game))}
            </select>
            <button
              title="セクションを追加"
              disabled={busy}
              onClick={() =>
                setManagement({ game: draft.game, fromEditor: true })
              }
            >
              <Plus />
            </button>
          </div>
        )}
        <GrowingInput
          disabled={busy}
          placeholder="ゲームの感想を記録…"
          value={draft.body}
          onChange={(e) => change({ body: e.target.value })}
          onKeyDown={(e) => {
            if (e.ctrlKey && e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="previews">
          {draft.images.map((img, i) => (
            <div className="attachment" key={i}>
              <button
                type="button"
                title="添付画像を拡大"
                onClick={() => preview(draft.images, i)}
              >
                <img
                  className="thumb"
                  src={img.url || media(img)}
                  alt={"添付画像 " + (i + 1)}
                />
              </button>
              <button
                type="button"
                className="remove"
                aria-label="画像を外す"
                title="画像を外す"
                onClick={() => {
                  if (img.url) URL.revokeObjectURL(img.url);
                  change({ images: draft.images.filter((_, j) => i !== j) });
                }}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
        <div className="line">
          <label className="row attach">
            <ImagePlus />
            画像 {draft.images.length}/4
            <input
              hidden
              type="file"
              accept="image/*"
              multiple
              disabled={busy || draft.images.length >= 4}
              onChange={(e) => {
                const files = Array.from(e.target.files);
                e.target.value = "";
                attach(files);
              }}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={!!draft.long}
              onChange={(e) => change({ long: e.target.checked })}
            />
            長文投稿
          </label>
          <small className={count > limit(draft) ? "over" : ""}>
            {count}/{limit(draft)}
          </small>
          <button
            className="primary"
            disabled={
              busy ||
              count > limit(draft) ||
              (!draft.body.trim() && !draft.images.length)
            }
            onClick={submit}
          >
            <Send />
            {busy ? "処理中…" : draft.id ? "保存" : "投稿"}
          </button>
        </div>
        {draft.game && (
          <Screenshots
            key={draft.game}
            game={draft.game}
            addHeader={uploadHeaders}
            headerGame={game}
            attach={attach}
            count={draft.images.length}
            busy={busy}
            error={error}
          />
        )}
      </fieldset>
    );
  };

  function renderPost(
    post,
    inViewer = false,
    context = "feed",
    connected = false,
  ) {
    const historyOnly =
      context === "history" || (context === "caption" && modal === "post");

    const menuKey = context + post.id;
    function detail() {
      view(null);
      grid(false);
      if (location.hash === "#" + post.id)
        document
          .getElementById("entry-" + post.id)
          ?.scrollIntoView({ block: "nearest" });
      else location.hash = post.id;
    }
    return (
      <article
        key={post.id}
        id={context !== "feed" ? undefined : "entry-" + post.id}
        className={connected ? "linked" : ""}

        onClick={(e) => {
          if (
            historyOnly ||
            e.target.closest("a,button,.actions,p") ||
            !window.getSelection().isCollapsed
          )
            return;
          detail();
        }}
        style={{ "--stripe": themeFor(post.game)?.color }}
        aria-label={post.game || "Trail Log"}
      >
        {!historyOnly && (
          <button
            className="dots"
            aria-label="投稿メニュー"
            aria-expanded={actions === menuKey}
            onClick={(e) => {
              e.stopPropagation();
              menuFor(actions === menuKey ? null : menuKey);
            }}
          >
            <Ellipsis />
          </button>
        )}
        {actions === menuKey && (
          <div className="actions">
            <button onClick={detail}>
              <MessagesSquare />
              詳細
            </button>
            {admin && (
              <>
                {!post.hasNext && (
                  <button onClick={() => compose(post, true)}>
                    <Plus />
                    続ける
                  </button>
                )}
                <button title="編集" onClick={() => compose(post)}>
                  <PenLine />
                  編集
                </button>
                <button
                  title="削除"
                  onClick={() => {
                    if (confirm("この投稿を削除しますか？"))
                      run(async () => {
                        await request("/posts/" + post.id, "DELETE");
                        view(null);
                        update();
                      });
                  }}
                >
                  <Trash2 />
                  削除
                </button>
              </>
            )}
          </div>
        )}

        <div className="row meta">
          <button
            disabled={historyOnly}
            onClick={() => choose({ game: post.game }, true)}
          >
            <Badge game={post.game} />
            {post.game || "Trail Log"}
          </button>
          {post.section && (
            <button
              className="chip"
              disabled={historyOnly}
              onClick={() =>
                choose({ game: post.game, section: post.section }, true)
              }
            >
              <BookOpen />
              {secName(post.section)}
            </button>
          )}
        </div>
        <p>
          {post.body.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
            i % 2 ? (
              <a href={part} key={i} target="_blank" rel="noreferrer">
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
        {!inViewer && (
          <div className={"photos n" + post.images.length}>
            {post.images.map((_, i) =>
              imageButton(post, i, context !== "feed"),
            )}
          </div>
        )}
        <footer>
          <button title="詳細" disabled={historyOnly} onClick={detail}>
            <time
              dateTime={new Date(post.created).toISOString()}
              title={dateLabel(post.created, now, true)}
            >
              {dateLabel(post.created, now, !!thread)}
              {post.edited ? " · 編集済み" : ""}
            </time>
          </button>
          {(post.thread || post.replies > 0) && (
            <button title="スレッド" disabled={historyOnly} onClick={detail}>
              <MessagesSquare />
              {post.replies}
            </button>
          )}
          {admin && !historyOnly && !post.hasNext && (
            <button title="続きを投稿" onClick={() => compose(post, true)}>
              <Plus />
            </button>
          )}
        </footer>
      </article>
    );
  }
  const feedback = error && <p role="alert">{error}</p>;
  return (
    <>
      <header ref={toolbar.header} onFocusCapture={toolbar.reveal}>
        <div className="wrap bar">
          <button
            className="mobile"
            aria-label="ゲーム一覧"
            onClick={() => toggle(!menu)}
          >
            <Menu />
          </button>
          <button
            className="brand"
            onClick={() => {
              choose({});
              grid(false);
            }}
          >
            <MountainSnow size={30} />
            Trail Log
          </button>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              choose({ ...filter, q: input.trim() });
            }}
          >
            <button aria-label="検索">
              <Search />
            </button>
            <input
              placeholder="投稿を検索"
              type="search"
              maxLength={500}
              value={input}
              onChange={(e) => {
                type(e.target.value);
                if (!e.target.value) choose({ ...filter, q: "" });
              }}
            />
            <button
              type="button"
              title="高度な検索"
              onClick={() => show("search")}
            >
              <SlidersHorizontal />
            </button>
          </form>
          <div className="row">
            <button
              title={dark ? "ライトモード" : "ダークモード"}
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="outline"
              onClick={() => {
                warn("");
                admin
                  ? run(async () => {
                      await request("/session", "DELETE");
                      localStorage.removeItem(storage);
                      auth(false);
                    })
                  : show("login");
              }}
            >
              {admin ? <LogOut /> : <LogIn />}
              {admin ? "ログアウト" : "ログイン"}
            </button>
          </div>
        </div>
      </header>
      <div ref={layout} className="wrap layout">
        {menu && <div className="veil" onClick={() => toggle(false)} />}
        <aside className={menu ? "shown" : ""}>
          <button
            className={!game && !section && !thread ? "active" : ""}
            onClick={() => choose({ q: filter.q || "" }, true)}
          >
            <Gamepad2 />
            すべての投稿
          </button>
          <h3>ゲーム</h3>
          {games.map((g) => (
            <button
              key={g}
              className={game === g && !thread ? "active" : ""}
              onClick={() => choose({ game: g, q: filter.q || "" }, true)}
            >
              <Badge game={g} />
              <span>{g}</span>
              {now - latest(g)?.created < 604800000 && (
                <small className="hot">HOT</small>
              )}
            </button>
          ))}
          <h3>ストーリーセクション</h3>
          <div className="section-list">
            <button
              className={!section ? "active" : ""}
              onClick={() => chooseSection("")}
            >
              <BookOpen />
              すべてのセクション
            </button>
            {quick.map((s) => (
              <button
                key={s.source || s.id}
                className={section == s.id ? "active" : ""}
                onClick={() => chooseSection(String(s.id))}
              >
                {!game && (
                  <span
                    className="section-dot"
                    style={{ background: themeFor(s.source)?.color }}
                    title={s.source}
                  />
                )}
                <span>
                  {!game && <small>{s.source}</small>}
                  {s.name}
                </span>
              </button>
            ))}
            {!game && older.length > 0 && (
              <select
                aria-label="セクションで絞り込み"
                value={older.some((s) => s.id == section) ? section : ""}
                onChange={(e) => chooseSection(e.target.value)}
              >
                <option value="">その他のセクション</option>
                {older.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.game ? s.game + " · " : ""}
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {admin && (
            <button
              onClick={() => {
                toggle(false);
                setManagement({ game });
              }}
            >
              <Plus />
              セクション管理
            </button>
          )}
          {!admin && (
            <button
              onClick={() => {
                toggle(false);
                show("preferences");
              }}
            >
              <EyeOff />
              ネタバレ表示設定
            </button>
          )}
        </aside>
        <main>
          {!thread && (
            <div className="hero">
              {banners.length ? (
                <Banner
                  key={JSON.stringify([game, banners])}
                  game={game}
                  images={banners}
                />
              ) : (
                <div className="banner">
                  <canvas ref={landscape} width="520" height="138" />
                  <div>
                    <h1>Trail Log</h1>
                    <span>ゲームプレイの記録</span>
                  </div>
                </div>
              )}
              {admin && (
                <button
                  className="manage-header"
                  title="ヘッダー管理"
                  aria-label="ヘッダー管理"
                  onClick={() => show("headers")}
                >
                  <ImagePlus />
                </button>
              )}
            </div>
          )}
          {admin && drafts.ready && !thread && (
            <section className="composer">{editor(inline)}</section>
          )}
          {notice && <div role="status">{notice}</div>}
          {filter.q && !thread && (
            <button
              className="chip"
              onClick={() => choose({ ...filter, q: "" })}
            >
              {filter.q}
              <X size={14} />
            </button>
          )}
          <div className="line heading">
            <h2>
              {thread && (
                <button aria-label="戻る" onClick={() => (location.hash = "")}>
                  <ChevronLeft />
                </button>
              )}
              {title}
            </h2>
            <div className="switch">
              <button
                className={!gallery ? "selected" : ""}
                onClick={() => switchView(false)}
              >
                <List />
                投稿
              </button>
              <button
                className={gallery ? "selected" : ""}
                onClick={() => switchView(true)}
              >
                <Images />
                画像
              </button>
            </div>
          </div>
          {admin && (
            <button
              className="primary write"
              onClick={() => {
                if (!thread) return focusComposer(true);
                focusAfter.current = "jump";
                choose(filter);
              }}
              disabled={busy || !drafts.ready}
            >
              <Feather />
              投稿する
            </button>
          )}
          {!modal && feedback}
          {problem ? (
            <p role="alert">
              {problem}
              <button onClick={update}>再試行</button>
            </p>
          ) : (
            !loading &&
            !posts.length && (
              <div className="empty">
                <TentTree size={58} strokeWidth={1.4} />
                <strong>
                  {gallery
                    ? "画像がありません"
                    : thread || filter.q || game || section
                      ? "該当する投稿がありません"
                      : "まだ投稿はありません"}
                </strong>
                <small>
                  {filter.q || game || section ? (
                    <button onClick={() => choose({})}>絞り込みを解除</button>
                  ) : gallery ? (
                    "画像付きの投稿がここに表示されます"
                  ) : (
                    "ゲームの感想がここに表示されます"
                  )}
                </small>
              </div>
            )
          )}
          <div className={gallery ? "gallery" : "timeline"}>
            {posts.map((post, i) =>
              post.hidden ||
              (!admin && post.section && !visible.includes(post.section)) ? (
                <Spoiler
                  key={post.id}
                  post={post}
                  name={secName(post.section)}
                  reveal={() => setPreference(post.section, true)}
                />
              ) : gallery ? (
                post.images.map((_, i) => imageButton(post, i))
              ) : (
                <React.Fragment key={post.id}>
                  {!thread && post.total > 2 && post.id === post.lastId && (
                    <button
                      className="fold"
                      onClick={() => (location.hash = post.id)}
                    >
                      途中の{post.total - 2}件を表示
                    </button>
                  )}
                  {renderPost(
                    post,
                    false,
                    "feed",
                    i > 0 &&
                      (!!thread || (post.total > 1 && post.lastId === post.id)),
                  )}
                </React.Fragment>
              ),
            )}
          </div>
          {loading ? (
            <p className="feed-end">読み込み中…</p>
          ) : (
            more && (
              <button
                ref={tail}
                className="outline more"
                onClick={() => fetchPosts(true)}
              >
                さらに読み込む
              </button>
            )
          )}
          {!loading && !more && (
            <button
              className="feed-end more"
              onClick={() =>
                document.querySelector(".heading").scrollIntoView()
              }
            >
              一覧の先頭へ戻る
            </button>
          )}
        </main>
      </div>
      {modal && (
        <Modal
          title={
            {
              preferences: "ネタバレ表示設定",
              login: "投稿モードにログイン",
              headers: "ヘッダー管理",
              search: "高度な検索",
              post: draft.id
                ? "投稿を編集"
                : draft.thread
                  ? "スレッドに追加"
                  : "新しい投稿",
            }[modal]
          }
          close={close}
          drop={modal === "headers" ? uploadHeaders : null}
        >
          {feedback}
          {modal === "preferences" && (
            <Preferences
              sections={sections}
              visible={visible}
              toggle={setPreference}
            />
          )}
          {modal === "headers" && (
            <HeaderManager
              {...{
                game,
                headers,
                setHeaders,
                request,
                run,
                busy,
                add: uploadHeaders,
                preview,
              }}
            />
          )}
          {modal === "login" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const password = e.target.password.value;
                run(async () => {
                  localStorage[storage] = (
                    await request("/login", "POST", { password })
                  ).token;
                  auth(true);
                  show("");
                });
              }}
            >
              <input
                name="password"
                placeholder="パスワード"
                type="password"
                autoComplete="current-password"
                required
              />
              <small>このブラウザでログインを維持します。</small>
              <button className="primary" disabled={busy}>
                ログイン
              </button>
            </form>
          )}
          {modal === "search" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.target);
                choose({
                  ...filter,
                  q: [
                    d.get("q"),
                    ...["since", "until", "filter"].map((k) =>
                      d.get(k) ? k + ":" + d.get(k) : "",
                    ),
                  ]
                    .filter(Boolean)
                    .join(" "),
                });
                close();
              }}
            >
              <input name="q" defaultValue={input} placeholder="キーワード" />
              <small>
                空白で AND、OR でいずれか、-語 で除外、"語句"
                でフレーズ検索。英字の大文字と小文字を区別します。
              </small>
              <label>
                開始日（日本時間）
                <input type="date" name="since" />
              </label>
              <label>
                終了日（この日を含まない）
                <input type="date" name="until" />
              </label>
              <select name="filter">
                <option value="">すべての種類</option>
                <option value="images">画像付き</option>
                <option value="links">リンク付き</option>
                <option value="threads">スレッド</option>
                <option value="replies">続きの投稿</option>
              </select>
              <button className="primary">検索</button>
            </form>
          )}
          {modal === "post" && (
            <>
              {special.parent && (
                <ThreadContext
                  key={special.parent.id}
                  post={special.parent}
                  request={request}
                  visibility={null}
                  renderPost={renderPost}
                  reply
                />
              )}
              {editor(special)}
            </>
          )}
        </Modal>
      )}
      {management && (
        <Modal
          title="セクション管理"
          close={() => {
            if (!busy) {
              setManagement(null);
              warn("");
            }
          }}
        >
          {feedback}
          <select
            aria-label="管理するゲーム"
            value={management.game}
            onChange={(e) =>
              setManagement({ ...management, game: e.target.value })
            }
          >
            <option value="">ゲームなし</option>
            {games.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const el = e.target;
              run(async () => {
                const created = await request("/sections", "POST", {
                  game: management.game,
                  name: el.section.value,
                });
                if (
                  management.fromEditor &&
                  (!management.game || draft.game === management.game)
                )
                  change({ section: created.id });
                el.reset();
                update();
              });
            }}
          >
            <input
              name="section"
              placeholder="新規セクション名"
              required
              maxLength={150}
            />
            <button disabled={busy}>追加</button>
          </form>
          {available(management.game).map((s) => (
            <div className="line" key={s.id} data-section={s.id}>
              <SectionHandle section={s} move={moveSection} busy={busy} />
              <span>{s.name}</span>
              <button
                title="名前を変更"
                disabled={busy}
                onClick={() => {
                  const name = prompt("セクション名を変更", s.name);
                  if (name !== null && name !== s.name)
                    run(async () => {
                      await request("/sections/" + s.id, "PUT", { name });
                      update();
                    });
                }}
              >
                <PenLine />
              </button>
              <button
                aria-label="削除"
                onClick={() => {
                  if (confirm("セクションを削除しますか？ 投稿は残ります。"))
                    run(async () => {
                      await request("/sections/" + s.id, "DELETE");
                      drafts.removeSection(s.id);
                      if (special.section == s.id)
                        editSpecial((d) => ({ ...d, section: "" }));
                      if (section == s.id) choose({ ...filter, section: "" });
                      update();
                    });
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </Modal>
      )}
      {zoom && (
        <Viewer
          key={zoom.items[zoom.start].src || zoom.items[zoom.start].url}
          {...zoom}
          onClose={() => view(null)}
          renderPost={(post) => (
            <ThreadContext
              key={post.id}
              post={post}
              request={request}
              visibility={visibility}
              renderPost={renderPost}
            />
          )}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
