import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 930 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let sample;
  await page.route(/^https:/, (r) => r.abort());
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.startsWith("/api/media/"))
      return r.fulfill({ body: sample, contentType: "image/webp" });
    if (sample && path === "/api/headers")
      return r.fulfill({ json: [{ game: "", image: "headers/sample.webp" }] });
    const post = {
      body: "",
      created: Date.now(),
      game: "",
      images: ["sample.webp"],
      id: 1,
    };
    return r.fulfill({
      json:
        path === "/api/posts"
          ? { posts: sample ? [post] : [], more: false }
          : [],
    });
  });
  await page.goto("http://localhost:5173/trail-log/", { timeout: 45000 });
  const encoded = await page.evaluate(async () => {
    const { optimizeImage } = await import("/trail-log/vendor/image.js");
    const c = document.createElement("canvas");
    c.width = 1920;
    c.height = 1080;
    const g = c.getContext("2d");
    g.fillStyle = "#171a20";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#eee";
    for (let i = 0; i < c.width; i += 4) g.fillRect(i, 0, 2, 290);
    g.strokeStyle = "white";
    for (let i = -200; i < c.width; i += 29) {
      g.beginPath();
      g.moveTo(i, 320);
      g.lineTo(i + 180, 694);
      g.stroke();
    }
    g.font = "32px sans-serif";
    g.fillText(
      "Lv. 80    Player    987 / 1500     Inventory     Adventure      0123456789",
      220,
      815,
    );
    g.font = "42px sans-serif";
    g.fillText("QUEST  07     /     風の向こうへ     + 120 EXP", 220, 938);
    const { blob } = await optimizeImage(await new Promise((r) => c.toBlob(r)));
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(blob);
    });
  });
  sample = Buffer.from(encoded, "base64");
  await page.reload();
  const photo = page.locator(".timeline .photo");
  const surface = photo.locator("canvas:not([hidden])");
  await surface.waitFor();
  assert.equal(
    await photo.locator("img").evaluate((e) => e.naturalWidth),
    1920,
  );
  const check = async (selector) =>
    page.waitForFunction((sel) => {
      const c = document.querySelector(sel + " canvas:not([hidden])");
      if (!c) return false;
      const r = c.getBoundingClientRect();
      return (
        c.width === Math.round(r.width * devicePixelRatio) &&
        c.height === Math.round(r.height * devicePixelRatio)
      );
    }, selector);
  await check(".key-art");
  await check(".timeline .photo");
  const stripe = await page.locator(".key-art canvas").evaluate((c) => {
    const pixels = c.getContext("2d").getImageData(25, 12, 680, 24).data;
    return pixels.every((value, i) =>
      i % 4 === 3 ? value === 255 : value > 100 && value < 165,
    );
  });
  assert(
    stripe,
    "Header should preserve the 38% crop and smooth the fine stripes",
  );
  await photo.click();
  const zoom = page.locator(".stage img");
  await zoom.evaluate((e) => e.decode());
  assert.equal(await zoom.evaluate((e) => e.naturalWidth), 1920);
  await page.locator(".dismiss").click();
  await page.setViewportSize({ width: 390, height: 850 });
  await check(".key-art");
  await check(".timeline .photo");
  await page.locator(".switch button").last().click();
  await check(".gallery .photo");
  await page.locator(".switch button").first().click();
  await page.setViewportSize({ width: 1280, height: 1080 });
  await surface.waitFor();
  await page.addStyleTag({
    content: ".timeline .photo {width:704px;height:396px;aspect-ratio:auto}",
  });
  await check(".key-art");
  await check(".timeline .photo");
  const variation = await surface.evaluate((el) => {
    const data = el.getContext("2d").getImageData(18, 20, 668, 50).data;
    let sum = 0,
      squared = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i];
      squared += data[i] ** 2;
    }
    const n = data.length / 4;
    return Math.sqrt(squared / n - (sum / n) ** 2);
  });
  assert(variation < 10, "excessive moiré: " + variation);
  assert.deepEqual(errors, []);
  console.log(
    "Timeline, full preview, mobile resize and gallery OK. Stripe deviation:",
    variation,
  );
  if (process.env.COMPARISON) {
    await page.evaluate(() => {
      const current = document.querySelector(".timeline .photo");
      const before = current.cloneNode(true);
      before.querySelector("canvas").remove();
      const container = document.createElement("div");
      container.id = "comparison";
      container.style.cssText =
        "position:absolute;top:0;left:0;z-index:30;padding:22px 26px;background:#f6f7fb;color:#24273b;font:600 17px sans-serif";
      for (const [label, photo] of [
        ["変更前　ブラウザの標準縮小", before],
        ["変更後　Lanczos3", current],
      ]) {
        const title = document.createElement("div");
        title.textContent = label;
        title.style.cssText = "margin:8px 0 12px";
        photo.style.cssText =
          "width:704px;height:396px;margin-bottom:16px;aspect-ratio:auto";
        container.append(title, photo);
      }
      document.body.append(container);
    });
    await page.locator("#comparison canvas:not([hidden])").waitFor();
    await page
      .locator("#comparison")
      .screenshot({ path: process.env.COMPARISON });
  }
  // External hosts can deny canvas access while still permitting display.
  await page.route(/^https:/, (r) =>
    r.fulfill({
      headers: { "Access-Control-Allow-Origin": "https://example.org" },
      body: sample,
      contentType: "image/webp",
    }),
  );
  await page.locator("aside button:has(img)").first().click();
  await page.waitForFunction(() => {
    const img = document.querySelector(".key-art img");
    return (
      img &&
      img.src.startsWith("https:") &&
      !img.crossOrigin &&
      img.naturalWidth === 1920
    );
  });
  assert(await page.locator(".key-art canvas").isHidden());
  assert.deepEqual(errors, []);
  console.log("External banner fallback OK");
} finally {
  await browser.close();
}
