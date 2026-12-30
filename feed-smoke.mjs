import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage();
  p.setDefaultTimeout(18000);
  p.on("pageerror", console.error);
  await p.addInitScript(() => {
    const orig = window.setInterval;
    window.setInterval = (f, t) => orig(f, t === 60000 ? 2500 : t);
  });
  await p.route("https://**", (r) => r.abort());
  await p.route("**/api/**", (r) => {
    const u = new URL(r.request().url()),
      q = u.searchParams;
    let json = [];
    if (u.pathname.includes("/media/"))
      return r.fulfill({ path: "favicon.svg", contentType: "image/svg+xml" });
    if (u.pathname.includes("/headers"))
      json = ["a", "b"].map((image) => ({ game: "", image }));
    if (u.pathname.endsWith("/sections"))
      json = [{ id: 1, game: "原神", name: "序章" }];
    if (u.pathname.endsWith("/posts")) {
      const hidden = q.get("visible") === "";
      const offset = q.has("before") ? 30 : 0;
      const posts = Array.from({ length: q.get("game") ? 1 : 30 }, (_, i) => ({
        id: 100 - offset - i,
        game: "原神",
        section: null,
        body: "公開",
        created: Date.now(),
        images: [],
      }));
      if (!offset) posts[0] = { ...posts[0], section: 1, body: "秘密", hidden };
      json = { posts, more: !offset && !q.get("game") };
    }
    return r.fulfill({ json });
  });
  const count = (n) =>
    p.waitForFunction(
      (n) => document.querySelectorAll("article").length === n,
      n,
    );
  await p.goto("http://localhost:5173/trail-log/");
  await count(30);
  assert.equal(await p.getByText("秘密").count(), 0);
  await p.locator(".spoiler button").click();
  await p.getByText("秘密").waitFor();
  await p.reload();
  await p.getByText("秘密").waitFor();
  await p.getByText("ネタバレ表示設定").click();
  await p.locator(".preferences input").uncheck();
  await p.keyboard.press("Escape");
  await p.locator(".spoiler").waitFor();
  console.log("settings passed");
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await count(60);
  console.log("pagination passed");
  await p.evaluate(() => (localStorage["trail-log-session"] = "mock"));
  await p.reload();
  const input = p.locator(".composer textarea");
  await input.waitFor();
  await p.locator(".write").click();
  const top = () =>
    p.locator(".composer").evaluate((el) => el.getBoundingClientRect().top);
  assert(Math.abs((await top()) - 12) <= 1);
  await input.fill("あ\n".repeat(20));
  assert(
    await input.evaluate(
      (el) => el.clientHeight >= el.scrollHeight && el.clientHeight > 400,
    ),
  );
  let confirmed = false;
  p.once("dialog", async (d) => {
    confirmed = d.message().includes("未設定");
    await d.dismiss();
  });
  await p.locator(".composer .primary").click();
  assert(confirmed);
  assert.equal(await input.inputValue(), "あ\n".repeat(20));
  p.once("dialog", (d) => d.accept());
  await input.press("Control+Enter");
  await p.waitForFunction(
    () =>
      document.activeElement.matches(".composer textarea") &&
      !document.activeElement.value,
  );
  assert(await input.evaluate((el) => el.clientHeight < 50));
  const toolbar = p.locator("header");
  assert.equal(await toolbar.count(), 1);
  for (const width of [390, 1280]) {
    await p.setViewportSize({ width, height: 760 });
    const scroll = async (y) => {
      await p.evaluate((y) => scrollTo(0, y), y);
      await p.waitForTimeout(400);
      return toolbar.boundingBox();
    };
    const original = await scroll(0);
    assert.equal(original.y, 0);
    assert((await p.locator(".hero").boundingBox()).y > original.height);
    const hidden = await scroll(1300);
    assert(hidden.y + hidden.height < 1);
    assert.equal((await scroll(1020)).y, 0);
    if (width > 850)
      assert((await p.locator("aside").boundingBox()).y >= original.height);
    await scroll(1360);
    assert.equal((await scroll(5)).y, 0);
  }
  console.log("toolbar desktop/mobile and confirmation OK");
  await p.evaluate(() => scrollTo(0, 1250));
  await p.locator(".write").click();
  assert(Math.abs((await top()) - 12) <= 1);
  const y = () => p.evaluate(() => scrollY);
  const from = await y();
  await p.locator(".switch button").last().click();
  await p.waitForTimeout(200);
  assert.equal(await y(), from);
  await p.locator("aside button:has(img)").first().click();
  await count(1);
  assert.equal(await y(), from);
  console.log("compose + scroll passed");
  await p.evaluate(() => scrollTo(0, 0));
  await p.locator(".brand").click();
  await p.locator(".key-art img").first().waitFor();
  const src = await p.locator(".key-art img").first().getAttribute("src");
  await p.locator(".incoming.loaded").waitFor();
  await p.waitForTimeout(1200);
  assert.notEqual(
    await p.locator(".key-art img").first().getAttribute("src"),
    src,
  );
  console.log("fade passed");
} finally {
  await b.close();
}
