import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
try {
  const page = await b.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  page.on("requestfailed", (r) => console.error(r.url(), r.failure()));
  const api = (path) =>
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === path && r.status() === 200,
      { timeout: 15000 },
    );
  const replies = Promise.all([
    api("/posts"),
    api("/sections"),
    api("/headers"),
    api("/activity"),
  ]);
  replies.catch(() => {});
  const res = await page.goto("https://kanatafolt.github.io/trail-log/");
  console.log(res.status(), await page.title());
  assert.equal(res.status(), 200);
  const [posts, sections, headers, activity] = await replies;
  assert(Array.isArray(await headers.json()));
  assert(Array.isArray(await activity.json()));
  assert(Array.isArray((await posts.json()).posts));
  assert(Array.isArray(await sections.json()));
  await page.getByText("読み込み中…").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("alert").count(), 0);
  const icon = await page
    .locator('link[rel="icon"]')
    .evaluate((link) => link.href);
  const favicon = await page.request.get(icon);
  assert.equal(favicon.status(), 200);
  assert.match(await favicon.text(), /lucide-mountain-snow/);
  assert.equal(await page.locator(".screenshots").count(), 0);
  console.log("public read OK");
  const video = await page.request.get(
    new URL("/youtube/jNQXAC9IVRw", posts.url()).href,
  );
  assert.equal(video.status(), 200);
  const metadata = await video.json();
  assert.equal(typeof metadata.title, "string");
  assert.equal(typeof metadata.author, "string");
  console.log(
    metadata.title
      ? "YouTube title available"
      : "YouTube thumbnail fallback active",
  );
  const gallery = api("/posts");
  gallery.catch(() => {});
  await page.getByRole("button", { name: "画像", exact: true }).click();
  assert.equal(new URL((await gallery).url()).searchParams.get("media"), "1");
  await page.getByText("ログイン", { exact: true }).click();
  await page.locator("input[type=password]").waitFor();
  console.log("gallery and login form OK");
  await page.locator('dialog [aria-label="閉じる"]').click();
  const buttons = page.locator("aside button:has(img)");
  assert.equal(await buttons.count(), 7);
  const broken = [];
  for (const button of await buttons.all()) {
    const title = await button.locator("span").innerText();
    await button.click();
    await page.locator(".key-art img").waitFor();
    await page
      .locator(".switch .selected")
      .getByText("投稿", { exact: true })
      .waitFor();
    for (const locator of [
      button.locator("img"),
      page.locator(".key-art img"),
    ]) {
      // An external banner may retry without CORS after the first request.
      const ok = await page
        .waitForFunction(
          (img) => img.complete && img.naturalWidth > 0,
          await locator.elementHandle(),
          { timeout: 15000 },
        )
        .then(
          () => true,
          () => false,
        );
      if (!ok) broken.push(title + " " + (await locator.getAttribute("src")));
    }
  }
  if (broken.length) console.log("::error::" + broken.join(" | "));
  assert.deepEqual(broken, []);
  // Browser-only fixture. Never create a post in the published feed.
  const link = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
  const fixture = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1920;
    c.height = 1080;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    for (let x = 0; x < c.width; x += 4) ctx.fillRect(x, 0, 2, c.height);
    return c.toDataURL("image/webp").split(",")[1];
  });
  await page.route("**/media/posts/quality-check.webp", (route) =>
    route.fulfill({
      contentType: "image/webp",
      body: Buffer.from(fixture, "base64"),
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  );
  await page.route(
    (url) =>
      url.origin === new URL(posts.url()).origin && url.pathname === "/posts",
    (route) =>
      route.fulfill({
        json: {
          posts: [
            {
              id: 1,
              body: link,
              game: "",
              section: null,
              images: ["posts/quality-check.webp"],
              created: Date.now(),
            },
          ],
          more: false,
        },
        headers: { "Access-Control-Allow-Origin": "*" },
      }),
  );
  await page.goto("https://kanatafolt.github.io/trail-log/");
  const card = page.locator(".youtube.link-card");
  await card.waitFor();
  assert.equal(await card.getAttribute("href"), link);
  await card.scrollIntoViewIfNeeded();
  await card
    .locator(".link-info span")
    .waitFor({ timeout: 8000 })
    .catch(() => {});
  console.log("Video preview:", await card.locator("strong").innerText());
  const tile = page.locator(".timeline .photo");
  await tile.scrollIntoViewIfNeeded();
  await tile.locator("canvas:not([hidden])").waitFor({ timeout: 10000 });
  await tile.click();
  const original = page.locator(".stage img");
  await original.evaluate((el) => el.decode());
  assert.equal(await original.evaluate((el) => el.naturalWidth), 1920);
  console.log("Downsampled thumbnail and full-size preview OK");
} finally {
  await b.close();
}
