import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { search, measure, longLength } from "./shared.js";
test("Twitter weights", () => {
  assert.equal(measure("あ".repeat(140)).valid, true);
  assert.equal(measure("あ".repeat(140) + "a").valid, false);
  assert.equal(measure("x".repeat(280)).weightedLength, 280);
  assert.equal(measure("https://example.org/longurl").weightedLength, 23);
});
test("substring, literal wildcard, OR, exclusion, dates in JST", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE posts(body,created,images); INSERT INTO posts VALUES ('エリートオペレーターホタル',0,'[]')",
  );
  function matches(q) {
    const { sql, args } = search(q);
    return !!db.prepare("SELECT * FROM posts WHERE " + sql).get(...args);
  }
  assert.ok(matches("トオペレ"));
  assert.ok(matches("X OR ホタル -月 since:1970-01-01 until:1970-01-02"));
  for (const q of [
    "%",
    "_",
    "ホタル -トオペレ",
    "until:1970-01-01",
    "filter:images",
  ])
    assert.ok(!matches(q));
});
test("long posts count normalized characters without Twitter weighting", () => {
  assert.equal(longLength("あ".repeat(1998) + "a😀"), 2000);
  assert.equal(longLength("あ".repeat(2001)), 2001);
  assert.equal(longLength("か\u3099\r\n"), 2);
});
