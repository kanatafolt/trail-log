import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "./worker.js";

test("guest feeds group spoilers before pagination and omit hidden content", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  db.exec("INSERT INTO sections VALUES(1,'原神','序章'),(2,'原神','二章')");
  for (let id = 1; id <= 65; id++) {
    db.prepare(
      "INSERT INTO posts(id,body,game,section,thread,images,created) VALUES(?,?,'原神',?,?,?,?)",
    ).run(
      id,
      "感想" + id,
      id % 2 === 0 ? 1 : id === 23 ? 2 : null,
      id === 1 ? null : 1,
      id === 64 ? '["secret.webp"]' : "[]",
      id,
    );
  }
  const DB = {
    prepare: (sql) => ({
      bind: (...args) => ({
        all: () => ({ results: db.prepare(sql).all(...args) }),
      }),
    }),
  };
  const get = async (query) => {
    const res = await worker.fetch(new Request("https://test/posts?" + query), {
      DB,
    });
    assert.equal(res.status, 200);
    return res.json();
  };
  const first = await get("visible=");
  assert.equal(first.posts.length, 30);
  assert.equal(first.more, true);
  assert.deepEqual(first.posts[1], {
    id: 64,
    game: "原神",
    section: 1,
    hidden: true,
    images: [],
  });
  const second = await get("visible=&before=" + first.posts.at(-1).id);
  assert.equal(second.more, false);
  assert.equal(second.posts.length, 4);
  assert.ok(!second.posts.some((p) => p.hidden));
  assert.equal((await get("visible=1&media=1")).posts[0].body, "感想64");
  assert.equal((await get("visible=&thread=1&after=61")).posts[1].id, 64);
  assert.equal(
    (await get("visible=&q=感想2&game=原神&section=1")).posts[0].id,
    28,
  );
  assert.equal((await get("before=63")).posts[0].body, "感想62");
  db.close();
});
