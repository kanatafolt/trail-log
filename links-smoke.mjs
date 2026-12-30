import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage();
p.setDefaultTimeout(20000);
const base = "http://localhost:8787";
const { token } = await (
  await fetch(base + "/login", {
    method: "POST",
    body: JSON.stringify({ password: "local-test-only" }),
  })
).json();
assert(token);
const headers = { Authorization: "Bearer " + token };
const ids = [];
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
try {
  await p.addInitScript((t) => (localStorage["trail-log-session"] = t), token);
  await p.route("https://**", (r) => r.abort());
  await p.route("https://i.ytimg.com/**", (r) =>
    r.fulfill({ path: "favicon.svg", contentType: "image/svg+xml" }),
  );
  await p.route("**/api/youtube/*", (r) =>
    r.fulfill({ json: { title: "", author: "" } }),
  );
  await p.route("https://www.youtube.com/oembed**", (r) =>
    r.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { title: "ゲーム紹介映像", author_name: "公式チャンネル" },
    }),
  );
  await p.goto("http://localhost:5173/trail-log/?game=genshin", {
    timeout: 50000,
  });
  const input = p.locator(".composer textarea");
  const video = "https://www.youtube.com/watch?v=example_123&t=100s&list=demo";
  const website = "https://example.org/path?q=123#test";
  const body = "動画「" + video + "」\n" + website + "。";
  const n = Math.ceil(video.length / 10) + Math.ceil(website.length / 10);
  await input.fill(body);
  await p
    .locator(".composer")
    .getByText(n + 11 + "/280", { exact: true })
    .waitFor();
  assert.equal(await input.inputValue(), body);
  const save = p.waitForResponse(
    (r) => r.url().endsWith("/api/posts") && r.request().method() === "POST",
  );
  await input.press("Control+Enter");
  const row = await (await save).json();
  assert(row.id, JSON.stringify(row));
  ids.push(row.id);
  const post = p.locator("#entry-" + row.id);
  await post.getByText("ゲーム紹介映像").waitFor();
  assert.equal(await post.locator("iframe,video").count(), 0);
  assert.equal(await post.locator(".link-card").count(), 2);
  assert.equal(await post.locator(".inline-url").last().innerText(), website);
  assert((await post.locator(".inline-url").first().innerText()).endsWith("…"));
  for (const selector of [".inline-url", ".link-card"]) {
    assert.equal(
      await post.locator(selector).first().getAttribute("href"),
      video,
    );
    assert.equal(
      await post.locator(selector).last().getAttribute("href"),
      website,
    );
    assert.equal(
      await post.locator(selector).first().getAttribute("target"),
      "_blank",
    );
  }
  await p.setViewportSize({ width: 375, height: 750 });
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= 375));
  await post.locator(".dots").click();
  await post.locator("[title=編集]").click();
  const editor = p.locator("dialog textarea");
  assert.equal(await editor.inputValue(), body);
  await editor.fill(website);
  await p.locator("dialog .primary").click();
  await post.locator(".youtube").waitFor({ state: "detached" });
  await post.locator(".link-card").waitFor();
  assert.equal(await post.locator(".link-card").count(), 1);
  for (const [long, limit] of [
    [0, 280],
    [1, 2000],
  ]) {
    for (const extra of [0, 1]) {
      const data = new FormData();
      data.set("long", long);
      data.set(
        "body",
        "a".repeat(limit - 1 - Math.ceil(video.length / 10) + extra) +
          " " +
          video,
      );
      const res = await fetch(base + "/posts", {
        method: "POST",
        headers,
        body: data,
      });
      const result = await res.json();
      if (result.id) ids.push(result.id);
      assert.equal(res.status, extra ? 400 : 200);
    }
  }
  assert.deepEqual(errors, []);
  console.log("URL display, cards, editing, mobile width and API limits OK");
} finally {
  for (const id of ids)
    await fetch(base + "/posts/" + id, { method: "DELETE", headers });
  await browser.close();
}
