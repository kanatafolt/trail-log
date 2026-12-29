import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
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
  Sparkles,
  Orbit,
  Zap,
  Box,
  Radio,
  Flower2,
  Castle,
  Feather,
  ImagePlus,
  Send,
  TentTree,
  Link2,
} from "lucide-react";
import { optimizeImage } from "./vendor/image";
import { games, measure } from "./shared";
import { landscape } from "./landscape";
import "./style.css";
const base = import.meta.env.VITE_API || "/api";
const storage = "trail-log-session";
const media = (k) => base + "/media/" + k;
const icons = [Sparkles, Orbit, Zap, Box, Radio, Flower2, Castle];
const colors = [
  "#279b9d",
  "#6564cd",
  "#e28b21",
  "#89972b",
  "#418fda",
  "#d57294",
  "#8a82af",
];
function Badge({ game }) {
  const i = games.indexOf(game),
    Icon = icons[i] || Gamepad2;
  return (
    <span className="badge" style={{ "--color": colors[i] || "#7961d7" }}>
      <Icon size={17} />
    </span>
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
function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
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
    [draft, edit] = state({}),
    [gallery, grid] = state(false),
    [zoom, view] = state(null);
  const [filter, setFilter] = state({}),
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
  const close = () => {
    if (!busy) {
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
    window.onhashchange = () => {
      open(location.hash.slice(1));
      window.scrollTo(0, 0);
    };
    window.addEventListener("signout", () => auth(false));
    if (localStorage[storage])
      request("/session", "POST")
        .then(() => auth(true))
        .catch((e) => warn(e.message));
  }, []);
  useEffect(() => {
    request("/sections")
      .then(setSections)
      .catch((e) => warn(e.message));
  }, [version]);
  const generation = useRef(0);
  async function fetchPosts(append = false) {
    const seq = ++generation.current;
    load(true);
    issue("");
    if (!append) {
      setPosts([]);
      next(false);
    }
    const params = new URLSearchParams(thread ? { thread } : filter);
    if (gallery) params.set("media", "1");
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
  useEffect(() => {
    fetchPosts();
  }, [filter, gallery, thread, version]);
  function choose(f) {
    location.hash = "";
    setFilter(f);
    type(f.q || "");
    toggle(false);
    window.scrollTo(0, 0);
  }
  function compose(post = {}, reply = false) {
    edit({
      game: post.game ?? game,
      section: post.section ?? section,
      body: reply ? "" : post.body || "",
      images: reply ? [] : post.images || [],
      id: reply ? null : post.id,
      thread: reply ? post.thread || post.id : null,
    });
    warn("");
    show("post");
  }
  function change(patch) {
    edit((prev) => ({ ...prev, ...patch }));
  }
  function submit() {
    if (busy) return;
    run(async () => {
      const data = new FormData();
      for (const key of ["body", "game", "section", "thread"])
        data.set(key, draft[key] || "");
      for (const image of draft.images)
        data.append("images", image.blob || image);
      await request(
        "/posts" + (draft.id ? "/" + draft.id : ""),
        draft.id ? "PUT" : "POST",
        data,
      );
      if (draft.thread) location.hash = draft.thread;
      else if (!draft.id) {
        grid(false);
        choose({ game: draft.game, section: draft.section || "" });
      }
      show("");
      update();
    });
  }
  const count = measure(draft.body || "").weightedLength;
  const available = (g) => sections.filter((s) => !s.game || s.game === g);
  const options = (arr) =>
    arr.map((s) => (
      <option key={s.id} value={s.id}>
        {s.name}
      </option>
    ));
  const secName = (id) => sections.find((s) => s.id == id)?.name;
  const title = thread
    ? "スレッド"
    : secName(section) || game || (filter.q ? "検索結果" : "すべての投稿");
  const imageButton = (post, i) => (
    <button
      key={post.images[i]}
      className="photo"
      onClick={() => view({ post, i })}
    >
      <img
        loading="lazy"
        src={media(post.images[i])}
        alt={"投稿画像 " + (i + 1)}
      />
    </button>
  );
  const feedback = error && <p role="alert">{error}</p>;
  return (
    <>
      <header>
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
      <div className="wrap layout">
        {menu && <div className="veil" onClick={() => toggle(false)} />}
        <aside className={menu ? "shown" : ""}>
          <button
            className={!game && !section && !thread ? "active" : ""}
            onClick={() => choose({ q: filter.q || "" })}
          >
            <Gamepad2 />
            すべての投稿
          </button>
          <h3>ゲーム</h3>
          {games.map((g) => (
            <button
              key={g}
              className={game === g && !thread ? "active" : ""}
              onClick={() => choose({ game: g, q: filter.q || "" })}
            >
              <Badge game={g} />
              {g}
            </button>
          ))}
          <h3>ストーリーセクション</h3>
          <select
            aria-label="セクションで絞り込み"
            value={section}
            onChange={(e) => choose({ ...filter, section: e.target.value })}
          >
            <option value="">すべてのセクション</option>
            {options(game ? available(game) : sections)}
          </select>
          {admin && (
            <button
              onClick={() => {
                toggle(false);
                edit({ game });
                show("manage");
              }}
            >
              <Plus />
              セクション管理
            </button>
          )}
        </aside>
        <main>
          {!thread && (
            <div className="banner">
              <canvas ref={landscape} width="520" height="138" />
              <div>
                <h1>Trail Log</h1>
                <span>ゲームプレイの記録</span>
              </div>
            </div>
          )}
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
                onClick={() => grid(false)}
              >
                <List />
                投稿
              </button>
              <button
                className={gallery ? "selected" : ""}
                onClick={() => grid(true)}
              >
                <Images />
                画像
              </button>
            </div>
          </div>
          {admin && (
            <button className="primary write" onClick={() => compose()}>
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
          {gallery ? (
            <div className="gallery">
              {posts.flatMap((post) =>
                post.images.map((_, i) => imageButton(post, i)),
              )}
            </div>
          ) : (
            posts.map((post) => (
              <article key={post.id}>
                <div className="row meta">
                  <button onClick={() => choose({ game: post.game })}>
                    <Badge game={post.game} />
                    {post.game || "Trail Log"}
                  </button>
                  <time>
                    {new Date(post.created).toLocaleString("ja-JP", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {post.edited ? " · 編集済み" : ""}
                  </time>
                </div>
                {post.section && (
                  <button
                    className="chip"
                    onClick={() =>
                      choose({ game: post.game, section: post.section })
                    }
                  >
                    <BookOpen size={15} />
                    {secName(post.section)}
                  </button>
                )}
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
                <div className={"photos n" + post.images.length}>
                  {post.images.map((_, i) => imageButton(post, i))}
                </div>
                <footer>
                  <button
                    onClick={() => (location.hash = post.thread || post.id)}
                  >
                    <MessagesSquare />
                    {post.thread || post.replies ? "スレッド" : "詳細"}
                  </button>
                  {admin && (
                    <>
                      <button
                        title="続きを投稿"
                        onClick={() => compose(post, true)}
                      >
                        <Plus />
                        続ける
                      </button>
                      <button title="編集" onClick={() => compose(post)}>
                        <PenLine />
                      </button>
                      <button
                        title="削除"
                        onClick={() => {
                          if (confirm("この投稿を削除しますか？"))
                            run(async () => {
                              await request("/posts/" + post.id, "DELETE");
                              update();
                            });
                        }}
                      >
                        <Trash2 />
                      </button>
                    </>
                  )}
                </footer>
              </article>
            ))
          )}
          {loading ? (
            <p>読み込み中…</p>
          ) : (
            more && (
              <button className="outline more" onClick={() => fetchPosts(true)}>
                さらに読み込む
              </button>
            )
          )}
        </main>
      </div>
      {modal && (
        <Modal
          title={
            {
              login: "投稿モードにログイン",
              manage: "セクション管理",
              search: "高度な検索",
              post: draft.id
                ? "投稿を編集"
                : draft.thread
                  ? "スレッドに追加"
                  : "新しい投稿",
            }[modal]
          }
          close={close}
        >
          {feedback}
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
          {["manage", "post"].includes(modal) && (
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
          )}
          {modal === "manage" && (
            <>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const el = e.target;
                  run(async () => {
                    await request("/sections", "POST", {
                      game: draft.game,
                      name: el.section.value,
                    });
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
              {available(draft.game).map((s) => (
                <div className="line" key={s.id}>
                  {s.name}
                  <button
                    aria-label="削除"
                    onClick={() => {
                      if (
                        confirm("セクションを削除しますか？ 投稿は残ります。")
                      )
                        run(async () => {
                          await request("/sections/" + s.id, "DELETE");
                          if (section == s.id)
                            choose({ ...filter, section: "" });
                          update();
                        });
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </>
          )}
          {modal === "post" && (
            <>
              <div className="row">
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
                  onClick={() => {
                    const name = prompt("新規セクション名");
                    if (name)
                      run(async () => {
                        const s = await request("/sections", "POST", {
                          game: draft.game,
                          name,
                        });
                        change({ section: s.id });
                        update();
                      });
                  }}
                >
                  <Plus />
                </button>
              </div>
              <textarea
                placeholder="ゲームの感想を記録…"
                value={draft.body}
                onChange={(e) => change({ body: e.target.value })}
                onKeyDown={(e) => {
                  if (
                    e.ctrlKey &&
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <div className="row">
                {draft.images.map((img, i) => (
                  <button
                    title="画像を外す"
                    key={i}
                    onClick={() =>
                      change({ images: draft.images.filter((_, j) => i !== j) })
                    }
                  >
                    <img className="thumb" src={img.url || media(img)} />
                    <X size={14} />
                  </button>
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
                      run(async () => {
                        const images = [...draft.images];
                        if (files.length + images.length > 4)
                          throw Error("画像は4枚までです");
                        for (const f of files) {
                          const { blob } = await optimizeImage(f);
                          images.push({ blob, url: URL.createObjectURL(blob) });
                        }
                        change({ images });
                      });
                    }}
                  />
                </label>
                <small>{count}/280</small>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    count > 280 ||
                    (!draft.body.trim() && !draft.images.length)
                  }
                  onClick={submit}
                >
                  <Send />
                  {busy ? "処理中…" : draft.id ? "保存" : "投稿"}
                </button>
              </div>
              <small>Ctrl + Enter で送信</small>
            </>
          )}
        </Modal>
      )}
      {zoom && (
        <Modal title="画像" close={() => view(null)}>
          <img className="full" src={media(zoom.post.images[zoom.i])} />
          <p>{zoom.post.body}</p>
          <button
            onClick={() => {
              grid(false);
              location.hash = zoom.post.thread || zoom.post.id;
              view(null);
            }}
          >
            投稿を開く
          </button>
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
