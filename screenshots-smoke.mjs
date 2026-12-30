import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage();
p.setDefaultTimeout(20000);
p.on("pageerror", (e) => console.error(e));
await p.route("https://**", (r) => r.abort());
const { token } = await (
  await fetch("http://localhost:8787/login", {
    method: "POST",
    body: JSON.stringify({ password: "local-test-only" }),
  })
).json();
assert(token);
const uploads = [];
p.on("request", (r) => {
  if (
    r.method() === "POST" &&
    !r.url().endsWith("/session") &&
    !r.url().endsWith("/headers/list")
  )
    uploads.push(r.url());
});
try {
  await p.addInitScript((t) => {
    localStorage["trail-log-session"] = t;
    window.converted = [];
    window.scans = 0;
    const bitmap = window.createImageBitmap;
    window.createImageBitmap = (file, ...args) => {
      window.converted.push(file.name);
      return bitmap(file, ...args);
    };
    const values = FileSystemDirectoryHandle.prototype.values;
    FileSystemDirectoryHandle.prototype.values = function (...args) {
      window.scans++;
      return values.apply(this, args);
    };
    window.thumbCount = async () => {
      const db = await new Promise((resolve) => {
        const open = indexedDB.open("trail-log-screenshots");
        open.onsuccess = () => resolve(open.result);
      });
      return new Promise((resolve) => {
        const req = db
          .transaction("thumbnails")
          .objectStore("thumbnails")
          .count();
        req.onsuccess = () => {
          resolve(req.result);
          db.close();
        };
      });
    };

    // Exercise real directory handles and IndexedDB without invoking the OS dialog.
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle(
        "Screenshots",
        { create: true },
      );
    window.addShot = async (name, sub = false) => {
      let dir = await window.showDirectoryPicker();
      if (sub) dir = await dir.getDirectoryHandle("nested", { create: true });
      const dest = await (
        await dir.getFileHandle(name, { create: true })
      ).createWritable();
      const c = document.createElement("canvas");
      c.width = name.startsWith("one") ? 100 : 800;
      c.height = 350;
      await dest.write(await new Promise((resolve) => c.toBlob(resolve)));
      await dest.close();
    };
  }, token);
  await p.goto("http://localhost:5173/trail-log/?game=genshin", {
    timeout: 50000,
  });
  await p.evaluate(async () => {
    await window.addShot("one.png");
    await window.addShot("two.png");
    await window.addShot("nested.png", true);
    await window.addShot("notes.txt");
    await window.addShot("clip.mp4");
  });
  const box = p.locator(".composer");
  const shots = box.locator(".shot");
  const game = box.locator("select").first();
  await box.locator(".tools button").first().click();
  await shots.nth(1).waitFor();
  assert.equal(await shots.count(), 2);
  assert.equal(
    await shots.first().locator("img").getAttribute("alt"),
    "two.png",
  );
  await p.waitForFunction(async () => (await window.thumbCount()) === 2);
  assert.deepEqual(await p.evaluate(() => window.converted), [
    "two.png",
    "one.png",
  ]);
  await shots.first().locator("img").click();
  await p.locator(".viewer.image-only").waitFor();
  assert.equal(await p.locator(".viewer .caption").count(), 0);
  await p.locator("[aria-label=次の画像]").click();
  await p.locator(".stage span").getByText("2 / 2").waitFor();
  await p.locator(".stage img").click({ position: { x: 12, y: 150 } });
  await p.locator(".viewer").waitFor({ state: "detached" });
  await p.evaluate(() => window.addShot("three.png"));
  await box.locator("[aria-label=スクリーンショットを更新]").click();
  await shots.nth(2).waitFor();
  assert.equal(
    await shots.first().locator("img").getAttribute("alt"),
    "three.png",
  );
  await p.waitForFunction(async () => (await window.thumbCount()) === 3);
  assert.deepEqual(await p.evaluate(() => window.converted), [
    "two.png",
    "one.png",
    "three.png",
  ]);
  const scans = await p.evaluate(() => window.scans);
  await game.selectOption("NTE");
  await shots.first().waitFor({ state: "detached" });
  await game.selectOption("原神");
  await p.waitForFunction(
    () => document.querySelectorAll('.reel img[src^="blob:"]').length === 3,
  );
  assert.equal(await p.evaluate(() => window.scans), scans);
  assert.equal(await p.evaluate(() => window.converted.length), 3);
  await p.reload();
  await shots.nth(2).waitFor();
  await p.waitForFunction(
    () => document.querySelectorAll('.reel img[src^="blob:"]').length === 3,
  );
  assert.deepEqual(await p.evaluate(() => window.converted), []);
  console.log(
    "Newest-first conversion, game switch without rescanning, and persistent cache verified",
  );
  await shots.first().locator(".pin").click();
  await box.locator(".thumb").waitFor();
  assert.equal(await p.locator(".viewer").count(), 0);
  assert.equal(
    await box
      .locator(".thumb")
      .evaluate(async (el) =>
        (await fetch(el.src)).headers.get("content-type"),
      ),
    "image/webp",
  );
  await shots.last().locator(".pin").scrollIntoViewIfNeeded();
  const firstPosition = await box.locator(".thumb").boundingBox();
  await shots.last().locator(".pin").click();
  await box.locator(".thumb").nth(1).waitFor();
  assert.deepEqual(
    await box.locator(".thumb").first().boundingBox(),
    firstPosition,
  );
  await box.locator(".thumb").nth(1).click();
  await p.locator("[aria-label=前の画像]").click();
  await p.locator(".stage span").getByText("1 / 2").waitFor();
  await p.locator(".stage img").click({ position: { x: 220, y: 15 } });
  await p.locator(".viewer").waitFor({ state: "detached" });
  assert.equal(await box.locator(".thumb").count(), 2);
  await box.locator(".remove").first().click();
  assert.equal(await box.locator(".thumb").count(), 1);
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await p.evaluate(() => document.body.scrollWidth <= 390));
  await game.selectOption({ value: "" });
  assert.equal(await box.locator(".screenshots").count(), 0);
  await game.selectOption("原神");
  await shots.nth(2).waitFor();
  await p.setViewportSize({ width: 1280, height: 820 });
  await p.evaluate(async () => {
    const dir = await window.showDirectoryPicker();
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    for (let n = 0; n < 52; n++) {
      ctx.fillStyle = "hsl(" + n * 13 + " 70% 30%)";
      ctx.fillRect(0, 0, 1920, 1080);
      ctx.fillStyle = "white";
      ctx.font = "bold 200px sans-serif";
      ctx.fillText(String(n), 820, 590);
      const f = await dir.getFileHandle("sample" + n + ".png", {
        create: true,
      });
      const dest = await f.createWritable();
      await dest.write(await new Promise((resolve) => canvas.toBlob(resolve)));
      await dest.close();
    }
  });
  await box.locator("[aria-label=スクリーンショットを更新]").click();
  await shots.nth(49).waitFor();
  assert.equal(await shots.count(), 50);
  assert.equal(
    await shots.first().locator("img").getAttribute("alt"),
    "sample51.png",
  );
  assert.equal(
    await shots.last().locator("img").getAttribute("alt"),
    "sample2.png",
  );
  async function wheel(strip) {
    await strip.dispatchEvent("wheel", {
      deltaY: 290,
      bubbles: true,
      cancelable: true,
    });
    assert(await strip.evaluate((el) => el.scrollLeft > 0));
  }
  await wheel(box.locator(".reel"));
  await box.locator(".folder-name").click();
  const grid = p.locator(".overview");
  await grid.waitFor();
  assert.equal(await grid.locator(".shot").count(), 50);
  await p.evaluate(() => window.addShot("newest.png"));
  await grid.locator("[aria-label=スクリーンショットを更新]").click();
  await grid
    .locator(".shot")
    .first()
    .locator('img[alt="newest.png"]')
    .waitFor();
  await shots.first().locator('img[alt="newest.png"]').waitFor();
  await grid.locator(".pin").first().click();
  await grid.getByText(/添付 2\/4/).waitFor();
  await grid.locator(".shot img").first().click();
  const viewer = p.locator(".viewer");
  await viewer.waitFor();
  await wheel(viewer.locator(".reel"));
  await viewer.locator(".shot").nth(12).locator("button").click();
  await viewer.locator(".stage span").getByText("13 / 50").waitFor();
  await viewer.locator("[aria-label=次の画像]").click({ clickCount: 3 });
  assert.equal(await p.evaluate(() => String(window.getSelection())), "");
  await viewer.getByRole("button", { name: "投稿に追加", exact: true }).click();
  await viewer.getByText("添付 3/4").waitFor();
  await viewer.locator(".dismiss").click();
  await grid.getByText(/添付 3\/4/).waitFor();
  await grid.locator("[aria-label=閉じる]").click();
  assert.equal(await box.locator(".thumb").count(), 3);
  assert.equal(await box.getByText("フォルダ設定を解除").count(), 0);
  await box.locator("[aria-label=フォルダメニュー]").click();
  await box.getByText("フォルダを再選択").waitFor();
  await box.getByText("フォルダ設定を解除").click();
  await shots.first().waitFor({ state: "detached" });
  await p.waitForFunction(async () => (await window.thumbCount()) === 0);
  assert.deepEqual(uploads, []);
  console.log(
    "folder restore, per-game switching, non-recursive sorting, manual refresh, previews, local-only attachment and removal OK",
  );
} catch (e) {
  await p.screenshot({ path: "../scratch/reel-error.png" });
  console.error(
    await p
      .locator(".screenshots")
      .first()
      .textContent({ timeout: 1000 })
      .catch(() => ""),
  );
  throw e;
} finally {
  await browser.close();
}
