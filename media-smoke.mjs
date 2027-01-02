import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = "http://localhost:8787";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await b.newPage({ viewport: { width: 1280, height: 740 } });
p.setDefaultTimeout(20000);
p.on("pageerror", (e) => console.error(e.message));
await p.route("https://**", (r) => r.abort());
const token = (
  await (
    await fetch(base + "/login", {
      method: "POST",
      body: JSON.stringify({ password: "local-test-only" }),
    })
  ).json()
).token;
assert(token);
const auth = { Authorization: "Bearer " + token },
  posts = [],
  headers = [];
const api = async (path, method = "GET", body) =>
  fetch(base + path, { method, headers: auth, body });
const wait = (path, method = "POST") =>
  p.waitForResponse(
    (r) => r.url().endsWith("/api" + path) && r.request().method() === method,
  );
try {
  await p.addInitScript((t) => (localStorage["trail-log-session"] = t), token);
  await p.goto("http://localhost:5173/trail-log/", { timeout: 50000 });
  await p.locator(".manage-header").click();
  const files = await p.evaluate(async () => {
    return ["red", "blue", "green"].map((color) => {
      const c = document.createElement("canvas");
      c.width = 600;
      c.height = 400;
      const ctx = c.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 600, 400);
      return c.toDataURL().split(",")[1];
    });
  });
  const images = files.map((f, i) => ({
    name: i + ".png",
    mimeType: "image/png",
    buffer: Buffer.from(f, "base64"),
  }));
  for (const image of images.slice(0, 2)) {
    const saved = wait("/headers");
    if (headers.length)
      await p.locator("dialog input[type=file]").setInputFiles(image);
    else
      await p.locator("dialog .panel").evaluate(async (el, data) => {
        const blob = await (
          await fetch("data:image/png;base64," + data)
        ).blob();
        const dt = new DataTransfer();
        dt.items.add(new File([blob], "header.png", { type: "image/png" }));
        el.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
      }, files[0]);
    const row = await (await saved).json();
    assert(row.image?.endsWith(".webp"), JSON.stringify(row));
    headers.push(row);
    await p
      .locator(".header-row")
      .nth(headers.length - 1)
      .waitFor();
  }
  await p.locator(".header-thumb").first().click();
  await p.locator(".stage span").getByText("1 / 2").waitFor();
  await p.locator("[aria-label=次の画像]").click();
  await p.locator(".stage span").getByText("2 / 2").waitFor();
  await p.locator(".stage").dispatchEvent("wheel", { deltaY: -100 });
  await p.locator(".stage span").getByText("1 / 2").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".header-row").first().waitFor();
  for (const { id } of [...headers].reverse()) {
    const disabled = wait("/headers/" + id, "PUT");
    await p.locator("dialog input:checked").first().click();
    assert.equal((await (await disabled).json()).enabled, 0);
  }
  await p.locator(".hero .banner:not(.key-art) > canvas").waitFor({ state: "attached" });
  await p.locator("dialog input[type=checkbox]").first().click();
  await p.waitForFunction(
    () => document.querySelector(".hero img")?.naturalWidth > 0,
  );
  await p.locator("dialog [aria-label=閉じる]").click();
  assert.equal(
    (await (await api("/headers")).json()).filter((h) =>
      headers.some((row) => row.image === h.image),
    ).length,
    1,
  );
  await p.locator(".hero img").click();
  assert.equal(await p.locator(".viewer").count(), 0);
  const box = p.locator(".composer");
  const area = box.locator("textarea");
  await box.getByText("長文投稿").click();
  await area.fill("あ".repeat(2001));
  assert(await box.locator(".primary").isDisabled());
  const invalid = new FormData();
  invalid.set("body", "あ".repeat(2001));
  invalid.set("long", "1");
  assert.equal((await api("/posts", "POST", invalid)).status, 400);
  for (const n of [2, 3]) {
    const text = n === 2 ? "あ".repeat(2000) : "三枚";
    await area.fill(text);
    await area.evaluate(
      async (el, files) => {
        const dt = new DataTransfer();
        for (const f of files) {
          const blob = await (await fetch("data:image/png;base64," + f)).blob();
          dt.items.add(new File([blob], "sample.png", { type: "image/png" }));
        }
        el.dispatchEvent(
          new DragEvent("drop", {
            dataTransfer: dt,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      files.slice(0, n),
    );
    await box
      .locator(".thumb")
      .nth(n - 1)
      .waitFor();
    assert((await box.locator(".thumb").first().boundingBox()).height > 100);
    const saved = wait("/posts");
    p.once("dialog", (d) => d.accept());
    await area.press("Control+Enter");
    const row = await (await saved).json();
    assert(row.id, JSON.stringify(row));
    posts.push(row.id);
    await p.locator("#entry-" + row.id).waitFor();
  }
  const tiles = p.locator(".n3 .photo");
  const [left, top, bottom] = await Promise.all(
    [0, 1, 2].map((i) => tiles.nth(i).boundingBox()),
  );
  assert(
    left.height > top.height * 1.9 &&
      bottom.y > top.y &&
      bottom.x === top.x &&
      left.width < left.height,
  );
  await tiles.first().click();
  await p.locator(".caption .trail-mark").waitFor();
  assert.equal(await p.locator(".caption .meta").innerText(), "Trail Log");
  assert.equal(
    await p
      .locator(".caption article")
      .evaluate((el) => getComputedStyle(el).borderLeftWidth),
    "0px",
  );
  await p.locator(".caption p").dblclick();
  assert(await p.evaluate(() => window.getSelection().toString().length > 0));
  await p.locator(".caption .dots").click();
  await p.locator(".caption [title=編集]").waitFor();
  await p.locator(".stage img").click();
  await p.locator(".stage img").click({ position: { x: 3, y: 15 } });
  await p.locator(".viewer").waitFor({ state: "detached" });
  await tiles.first().click();
  await p.locator("[aria-label=次の画像]").click();
  await p.locator(".stage span").getByText("2 / 3").waitFor();
  await p.locator(".stage").dispatchEvent("wheel", { deltaY: 100 });
  await p.locator(".stage span").getByText("3 / 3").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".switch").getByText("画像").click();
  await p.locator(".gallery .photo").nth(2).click();
  await p.locator("[aria-label=次の画像]").click();
  await p.waitForFunction(
    () => document.querySelector(".caption p")?.innerText.length === 2000,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await p.locator(".viewer").evaluate((el) => el.scrollWidth <= 390));
  await p.locator(".caption time").click();
  await p.waitForURL("**/#" + posts[0]);
  await p.locator(".viewer").waitFor({ state: "detached" });
  await p.goBack();
  await p.locator(".switch").getByText("投稿").click();
  await area.fill("残す下書き");
  await p.locator("#entry-" + posts[0] + " .dots").click();
  const edit = p.locator("article [title=編集]");
  await edit.scrollIntoViewIfNeeded();
  const y = await p.evaluate(() => scrollY);
  await edit.click();
  await p.locator("dialog textarea").waitFor();
  assert(await p.locator("dialog input[type=checkbox]").isChecked());
  assert.equal(await area.inputValue(), "残す下書き");
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(() => scrollY), y);
  console.log(
    "headers, long mode, drag-drop, previews, gallery navigation, scroll stability OK",
  );
} catch (e) {
  console.error(
    e,
    await p
      .locator("body")
      .innerText()
      .then((t) => t.slice(-180)),
  );
  throw e;
} finally {
  for (const id of posts) await api("/posts/" + id, "DELETE");
  for (const row of headers) await api("/headers/" + row.id, "DELETE");
  await b.close();
}
