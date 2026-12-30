import { test } from "node:test";
import assert from "node:assert/strict";
import { measure, longLength } from "./shared.js";
import { linkParts, shortUrl, youtubeId } from "./links.js";
import worker from "./worker.js";

test("each URL rounds up separately, including near both limits", () => {
  for (const n of [20, 21, 29, 30, 31, 2001, 4100]) {
    const url = "https://example.com/".padEnd(n, "a");
    const size = Math.ceil(n / 10);
    assert.equal(measure("あ" + url + " " + url).weightedLength, 3 + size * 2);
    assert.equal(longLength("あ" + url + " " + url), 2 + size * 2);
    assert.equal(measure(url).valid, n <= 2800);
  }
  assert.equal(longLength("https://example.com/あ"), 3);
  assert.equal(measure("あ".repeat(139) + "https://example.com/").valid, true);
  assert.equal(
    measure("あ".repeat(139) + "https://example.com/a").valid,
    false,
  );
});

test("link spans retain Japanese punctuation, valid parentheses, queries and fragments", () => {
  const text =
    "「https://example.org/攻略?q=原神#序章」\n(https://example.com/wiki/ABC_(game))。 www.example.com/test";
  const parts = [...linkParts(text)];
  assert.equal(parts.map((p) => p.text).join(""), text);
  assert.deepEqual(
    parts.filter((p) => p.url).map((p) => p.text),
    [
      "https://example.org/攻略?q=原神#序章",
      "https://example.com/wiki/ABC_(game)",
      "www.example.com/test",
    ],
  );
  assert.equal(parts.at(-1).url.href, "https://www.example.com/test");
  assert(
    ![
      ...linkParts(
        "javascript:alert(1) user@example.org https://name:pass@example.com",
      ),
    ].some((p) => p.url),
  );
  const url = "https://example.org/" + "長".repeat(100);
  assert.equal(shortUrl(url), url.slice(0, 47) + "…");
});

test("only exact YouTube hosts and valid video IDs can request a preview", () => {
  const id = "example_123";
  for (const path of [
    "youtu.be/",
    "www.youtube.com/watch?v=",
    "m.youtube.com/shorts/",
    "youtube.com/live/",
    "youtube-nocookie.com/embed/",
  ]) {
    assert.equal(youtubeId(new URL("https://" + path + id)), id);
  }
  assert.equal(
    youtubeId(new URL("https://youtube.com.example.org/watch?v=" + id)),
    null,
  );
  assert.equal(youtubeId(new URL("https://youtu.be/foo")), null);
});

test("YouTube metadata accepts text only and fails back to an ordinary link", async (t) => {
  const url = "https://app.example/youtube/example_123";
  const get = () => worker.fetch(new Request(url), {});
  const remote = t.mock.method(globalThis, "fetch", async (endpoint) => {
    assert.equal(endpoint.origin, "https://www.youtube.com");
    assert.equal(
      endpoint.searchParams.get("url"),
      "https://www.youtube.com/watch?v=example_123",
    );
    return Response.json({
      title: "紹介映像",
      author_name: "作者",
      html: "<iframe></iframe>",
    });
  });
  assert.deepEqual(await (await get()).json(), {
    title: "紹介映像",
    author: "作者",
  });
  remote.mock.mockImplementation(async () => {
    throw Error("offline");
  });
  assert.deepEqual(await (await get()).json(), { title: "", author: "" });
});

test("Japanese prose following a video and comma-separated URLs", () => {
  const text =
    "https://youtu.be/example_123を見た。https://example.com,https://example.net";
  const parts = [...linkParts(text)];
  assert.equal(parts.map((p) => p.text).join(""), text);
  assert.deepEqual(
    parts.filter((p) => p.url).map((p) => p.text),
    [
      "https://youtu.be/example_123",
      "https://example.com",
      "https://example.net",
    ],
  );
});
