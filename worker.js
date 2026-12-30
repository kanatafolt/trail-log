import { games, measure, search, longLength } from "./shared.js";
const fail = (message, status = 400) => {
  throw Response.json({ error: message }, { status });
};
const digest = async (s) =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
  );
async function validateImage(file) {
  if (!(file instanceof File)) fail("画像を選択してください");
  const head = await file.slice(0, 12).text();
  if (
    file.size > 5242880 ||
    file.type !== "image/webp" ||
    !head.startsWith("RIFF") ||
    !head.endsWith("WEBP")
  )
    fail("画像はWebP、各5MB以内です");
}
async function api(req, { DB, MEDIA, TRAIL_LOG_ADMIN_TOKEN: secret }) {
  const { pathname: path, searchParams: p } = new URL(req.url);
  const method = req.method;
  const stmt = (sql, ...args) => DB.prepare(sql).bind(...args);
  const all = async (...a) => (await stmt(...a).all()).results;
  const now = Date.now();
  // Keep time order for keyset pagination. The high-water mark survives deletes.
  const nextId = (table) =>
    `max(coalesce((SELECT seq FROM sqlite_sequence WHERE name='${table}'),0)+1, ?)`;
  const candidate =
    now * 1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 1000);
  if (method === "GET") {
    const video = path.match(/^\/youtube\/([\w-]{11})$/);
    if (video) {
      // Query only YouTube's public metadata endpoint, never a user-supplied host.
      const endpoint = new URL("https://www.youtube.com/oembed");
      endpoint.searchParams.set(
        "url",
        "https://www.youtube.com/watch?v=" + video[1],
      );
      endpoint.searchParams.set("format", "json");
      let title = "",
        author = "";
      try {
        const response = await fetch(endpoint, {
          redirect: "error",
          signal: AbortSignal.timeout(3500),
          cf: { cacheEverything: true, cacheTtl: 86400 },
        });
        if (response.ok) {
          const data = await response.json();
          if (typeof data.title === "string") title = data.title.slice(0, 200);
          if (typeof data.author_name === "string")
            author = data.author_name.slice(0, 100);
        }
      } catch {
        // Unavailable videos still have a working external link.
      }
      return Response.json(
        { title, author },
        {
          headers: {
            "Cache-Control": "public,max-age=" + (title ? 86400 : 300),
          },
        },
      );
    }
    if (path === "/headers")
      return all(
        "SELECT game,image FROM headers WHERE enabled=1 ORDER BY id DESC",
      );
    if (path === "/activity")
      return all(
        "SELECT game,section,created,(SELECT section FROM posts AS recent WHERE recent.game=posts.game AND recent.section IS NOT NULL ORDER BY recent.id DESC LIMIT 1) AS recentSection FROM posts WHERE id IN (SELECT max(id) FROM posts GROUP BY game)",
      );
    if (path.startsWith("/media/")) {
      const key = path.slice(7);
      if (!/^(?:posts|headers)\/[0-9a-f-]{36}\.webp$/.test(key))
        fail("画像がありません", 404);
      const file = await MEDIA.get(key);
      if (!file) fail("画像がありません", 404);
      return new Response(file.body, {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "public,max-age=300",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (path === "/sections")
      return all("SELECT * FROM sections ORDER BY position, id DESC");
    if (path === "/posts") {
      let query;
      try {
        query = search(p.get("q") || "");
      } catch (e) {
        fail(e.message);
      }
      const where = ["(" + query.sql + ")"];
      const args = query.args;
      for (const key of ["game", "section", "thread"]) {
        const v = p.get(key);
        if (!v) continue;
        where.push(
          {
            thread:
              "coalesce(thread,id) = coalesce((SELECT thread FROM posts WHERE id=?),?)",
          }[key] || key + " = ?",
        );
        if (key === "thread") args.push(Number(v) || 0);
        args.push(key === "game" ? v : Number(v) || 0);
      }
      if (p.get("media")) where.push("images!='[]'");
      // Group hidden matches before applying the cursor so later pages never repeat a notice.
      const guest = p.has("visible");
      let source = "posts";
      let prefix = "";
      if (guest) {
        const visible = p
          .get("visible")
          .split(",")
          .map(Number)
          .filter(Number.isSafeInteger);
        args.unshift(JSON.stringify(visible));
        prefix = `WITH matches AS (
          SELECT id, section, section IS NOT NULL AND section NOT IN
            (SELECT value FROM json_each(?)) AS hidden
          FROM posts WHERE ${where.join(" AND ")}
        ), feed AS (
          SELECT id, 0 AS hidden FROM matches WHERE hidden=0
          UNION ALL SELECT max(id), 1 FROM matches WHERE hidden=1 GROUP BY section
        ) `;
        source = "feed JOIN posts USING(id)";
        where.length = 0;
      }
      // Page whole conversations, never splitting a first/last pair across pages.
      const grouped = p.has("group") && !p.has("thread") && !p.has("media");
      if (grouped) {
        prefix +=
          (guest ? "," : "WITH ") +
          `conversations AS (
          SELECT min(posts.id) AS firstId,max(posts.id) AS lastId,count(*) AS total
          FROM ${source} WHERE ${where.join(" AND ") || "1"}
          GROUP BY ${guest ? "CASE WHEN hidden THEN -posts.id ELSE coalesce(thread,posts.id) END" : "coalesce(thread,posts.id)"}
          ${p.get("before") ? "HAVING max(posts.id) < ?" : ""}
          ORDER BY lastId DESC LIMIT 31
        ) `;
        if (p.get("before")) args.push(Number(p.get("before")) || 0);
        source += " JOIN conversations ON posts.id IN (firstId,lastId)";
        where.length = 0;
      }
      for (const key of ["before", "after"]) {
        if (grouped || !p.get(key)) continue;
        where.push("posts.id " + (key === "before" ? "<" : ">") + " ?");
        args.push(Number(p.get(key)) || 0);
      }
      const rows = await all(
        prefix +
          `SELECT posts.*, ${grouped ? "lastId,total," : ""} ${guest ? "feed.hidden," : ""}
        EXISTS(SELECT 1 FROM posts t WHERE t.thread=coalesce(posts.thread,posts.id) AND t.id>posts.id) AS hasNext,
        (SELECT count(*) FROM posts t WHERE t.thread=coalesce(posts.thread,posts.id)) AS replies
        FROM ${source} WHERE ${where.join(" AND ") || "1"}
        ORDER BY ${grouped ? "lastId DESC,posts.id ASC" : "posts.id " + (p.get("thread") ? "ASC" : "DESC") + " LIMIT 31"}`,
        ...args,
      );
      const keys = grouped ? [...new Set(rows.map((r) => r.lastId))] : [];
      const page = grouped
        ? rows.filter((r) => r.lastId !== keys[30])
        : rows.slice(0, 30);
      return {
        posts: page.map((r) =>
          r.hidden
            ? {
                id: r.id,
                section: r.section,
                game: r.game,
                hidden: true,
                images: [],
              }
            : { ...r, images: JSON.parse(r.images) },
        ),
        more: grouped ? keys.length > 30 : rows.length > 30,
      };
    }
  }
  if (!secret) fail("認証が未設定です", 503);
  const session = async (token) =>
    Array.from(await digest(secret + "\0" + token)).join("-");
  if (path === "/login" && method === "POST") {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    await stmt("DELETE FROM attempts WHERE until<=?", now).run();
    const { count } = await stmt(
      "INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(ip) DO UPDATE SET count=count+1 RETURNING count",
      ip,
      now + 300000,
    ).first();
    if (count > 10) fail("5分後にお試しください", 429);
    const { password } = await req.json();
    if (
      typeof password !== "string" ||
      !crypto.subtle.timingSafeEqual(
        await digest(password),
        await digest(secret),
      )
    )
      fail("パスワードが違います", 401);
    const token = crypto.randomUUID() + crypto.randomUUID();
    await DB.batch([
      stmt("DELETE FROM attempts WHERE ip=?", ip),
      stmt("DELETE FROM sessions WHERE expires<=?", now),
      stmt(
        "INSERT INTO sessions VALUES (?,?)",
        await session(token),
        now + 365 * 86400000,
      ),
    ]);
    return { token };
  }
  const key = await session(req.headers.get("Authorization")?.slice(7));
  if (
    !(await stmt(
      "SELECT 1 FROM sessions WHERE key=? AND expires>?",
      key,
      now,
    ).first())
  )
    fail("ログインしてください", 401);
  if (path === "/session") {
    if (method === "DELETE")
      await stmt("DELETE FROM sessions WHERE key=?", key).run();
    return {};
  }
  const id = Number(path.split("/")[2]) || 0;
  if (path === "/headers/list" && method === "POST")
    return all("SELECT * FROM headers ORDER BY id DESC");
  if (path === "/headers" && method === "POST") {
    const data = await req.formData(),
      game = data.get("game") || "",
      file = data.get("image");
    if (!["", ...games].includes(game)) fail("ゲームを確認してください");
    await validateImage(file);
    const image = "headers/" + crypto.randomUUID() + ".webp";
    await MEDIA.put(image, file.stream(), {
      httpMetadata: { contentType: "image/webp" },
    });
    try {
      return await stmt(
        "INSERT INTO headers(game,image) VALUES (?,?) RETURNING *",
        game,
        image,
      ).first();
    } catch (e) {
      await MEDIA.delete(image);
      throw e;
    }
  }
  if (/^\/headers\/\d+$/.test(path) && id) {
    if (method === "PUT") {
      const { enabled } = await req.json();
      if (typeof enabled !== "boolean") fail("有効状態を確認してください");
      return (
        (await stmt(
          "UPDATE headers SET enabled=? WHERE id=? RETURNING *",
          Number(enabled),
          id,
        ).first()) || fail("画像がありません", 404)
      );
    }
    if (method === "DELETE") {
      const row = await stmt(
        "DELETE FROM headers WHERE id=? RETURNING image",
        id,
      ).first();
      if (row) await MEDIA.delete(row.image);
      return {};
    }
  }
  if (path === "/sections/order" && method === "PUT") {
    const { ids } = await req.json();
    if (
      !Array.isArray(ids) ||
      !ids.every(Number.isSafeInteger) ||
      new Set(ids).size !== ids.length
    )
      fail("並び順を確認してください");
    await stmt(
      "UPDATE sections SET position=ordering.key FROM json_each(?) AS ordering WHERE sections.id=ordering.value",
      JSON.stringify(ids),
    ).run();
    return {};
  }
  if (path.startsWith("/sections")) {
    if (method === "DELETE")
      return stmt("DELETE FROM sections WHERE id=?", id).run();
    if (method === "PUT" && id) {
      const { name } = await req.json();
      if (typeof name !== "string" || !name.trim() || name.length > 150)
        fail("セクション名を確認してください");
      const row = await stmt(
        "UPDATE OR IGNORE sections SET name=? WHERE id=? RETURNING *",
        name.trim(),
        id,
      ).first();
      if (!row) fail("同じ名前があるか、セクションが削除されています", 409);
      return row;
    }
    if (method === "POST") {
      const { name, game } = await req.json();
      if (!name?.trim() || name.length > 150 || !["", ...games].includes(game))
        fail("セクション名またはゲームを確認してください");
      return stmt(
        `INSERT INTO sections(id,game,name) VALUES (${nextId("sections")},?,?) ON CONFLICT(game,name) DO UPDATE SET name=excluded.name RETURNING *`,
        candidate,
        game,
        name.trim(),
      ).first();
    }
  }
  if (!/^\/posts(\/\d+)?$/.test(path)) fail("見つかりません", 404);
  const old = id
    ? await stmt("SELECT * FROM posts WHERE id=?", id).first()
    : null;
  if (id && !old) fail("投稿がありません", 404);
  const previous = JSON.parse(old?.images || "[]");
  if (id && method === "DELETE") {
    await stmt("DELETE FROM posts WHERE id=?", id).run();
    if (previous.length) await MEDIA.delete(previous);
    return {};
  }
  if (method !== (id ? "PUT" : "POST")) fail("操作が無効です");
  const data = await req.formData();
  const body = String(data.get("body") || "")
    .normalize()
    .replace(/\r\n?/g, "\n");
  const game = data.get("game") || "";
  const section = Number(data.get("section")) || null;
  const thread = Number(data.get("thread")) || null;
  const parent = Number(data.get("parent")) || null;
  const long = data.get("long") === "1";
  const files = data.getAll("images");
  if (
    files.length > 4 ||
    (!body.trim() && !files.length) ||
    (body &&
      (body.length > (long ? 40000 : 10000) ||
        (long ? longLength(body) > 2000 : !measure(body).valid)))
  )
    fail("本文または画像数を確認してください");
  if (
    !["", ...games].includes(game) ||
    (section &&
      !(await stmt(
        "SELECT 1 FROM sections WHERE id=? AND (game=? OR game=?)",
        section,
        game,
        "",
      ).first()))
  )
    fail("分類を確認してください");
  if (!id && !!thread !== !!parent) fail("追記元を確認してください", 409);
  const changed = old && (old.game !== game || old.section !== section);
  const images = [],
    uploads = [];
  for (const file of files) {
    if (typeof file === "string") {
      if (!previous.includes(file)) fail("添付画像が無効です");
      images.push(file);
    } else {
      await validateImage(file);
      const name = "posts/" + crypto.randomUUID() + ".webp";
      images.push(name);
      uploads.push([name, file]);
    }
  }
  const values = [
    body,
    game,
    section,
    JSON.stringify(images),
    Number(long),
    now,
  ];
  let result;
  try {
    for (const [name, file] of uploads)
      await MEDIA.put(name, file.stream(), {
        httpMetadata: { contentType: "image/webp" },
      });
    result = await (
      id
        ? stmt(
            `UPDATE posts SET body=?,game=?,section=?,images=?,long=?,edited=?
            WHERE id=? AND images=? AND game=? AND section IS ?
            ${changed ? "AND thread IS NULL AND NOT EXISTS(SELECT 1 FROM posts WHERE thread=?)" : ""}
            RETURNING id`,
            ...values,
            id,
            old.images,
            old.game,
            old.section,
            ...(changed ? [id] : []),
          )
        : stmt(
            `INSERT INTO posts(id,body,game,section,images,long,created,thread) SELECT ${nextId("posts")},?,?,?,?,?,?,?
            ${
              thread
                ? `WHERE EXISTS (
              SELECT 1 FROM posts WHERE id=? AND game=? AND section IS ? AND coalesce(thread,id)=?
              AND id=(SELECT max(id) FROM posts WHERE coalesce(thread,id)=?)
            )`
                : ""
            } RETURNING id`,
            candidate,
            ...values,
            thread,
            ...(thread ? [parent, game, section, thread, thread] : []),
          )
    ).first();
    if (!result)
      fail(
        thread
          ? "スレッドの末尾または分類が変わりました。最新の投稿から追記してください。"
          : "投稿の分類を変更できません。再読み込みしてください。",
        409,
      );
  } catch (e) {
    if (uploads.length) await MEDIA.delete(uploads.map(([k]) => k));
    throw e;
  }
  const removed = previous.filter((k) => !images.includes(k));
  if (removed.length) await MEDIA.delete(removed);
  return result;
}
export default {
  async fetch(req, env) {
    let res;
    try {
      const result =
        req.method === "OPTIONS"
          ? new Response(null, { status: 204 })
          : await api(req, env);
      res = result instanceof Response ? result : Response.json(result);
    } catch (e) {
      res =
        e instanceof Response
          ? e
          : Response.json({ error: "処理に失敗しました" }, { status: 500 });
      if (!(e instanceof Response)) console.error(e.message);
    }
    res.headers.set(
      "Access-Control-Allow-Origin",
      "https://kanatafolt.github.io",
    );
    res.headers.set(
      "Access-Control-Allow-Headers",
      "Authorization,Content-Type",
    );
    res.headers.set(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,DELETE,OPTIONS",
    );
    if (!res.headers.has("Cache-Control"))
      res.headers.set("Cache-Control", "no-store");
    return res;
  },
};
