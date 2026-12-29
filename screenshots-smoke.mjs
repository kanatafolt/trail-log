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
  await game.selectOption("NTE");
  await shots.first().waitFor({ state: "detached" });
  await p.reload();
  await shots.nth(2).waitFor();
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
  await shots.last().locator(".pin").click();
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
  await box.locator("[aria-label=フォルダ設定を解除]").click();
  await shots.first().waitFor({ state: "detached" });
  assert.deepEqual(uploads, []);
  console.log(
    "folder restore, per-game switching, non-recursive sorting, manual refresh, previews, local-only attachment and removal OK",
  );
} catch (e) {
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
