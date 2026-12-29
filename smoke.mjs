import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("pageerror", (e) => console.error(e));
  p.setDefaultTimeout(15000);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.route("https://**", (r) => r.abort());
  await p.goto("http://localhost:5173/trail-log/");
  await p.waitForTimeout(1000);
  console.log((await p.locator("body").innerText()).slice(-160));
  await p.screenshot({ path: ".wrangler/desktop.png" });
  await click("ログイン");
  await p.locator("[type=password]").fill("local-test-only");
  await p.locator("dialog .primary").click();
  await click("原神");
  await click("投稿する");
  await p.locator("textarea").fill("エリートオペレーターホタル");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Shift+Enter");
  await p.keyboard.type("test");
  await p.locator("[type=file]").setInputFiles(".wrangler/desktop.png");
  await p.waitForSelector(".thumb");
  await p.locator("textarea").press("Control+Enter");
  await p.waitForSelector("article");
  await p.reload();
  await p.waitForSelector(".write");
  await p.locator("input[type=search]").fill("トオペレ filter:images");
  await p.keyboard.press("Enter");
  await click("画像");
  await p.waitForSelector(".gallery img");
  await p.waitForFunction(
    () => document.querySelector(".gallery img")?.naturalWidth > 0,
  );
  await p.locator(".switch").getByText("投稿").click();
  await p.locator("article [title=続きを投稿]").first().click();
  await p.locator("dialog textarea").fill("続き");
  await p.locator("dialog .primary").click();
  await p.waitForSelector("article:nth-of-type(2)");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: ".wrangler/mobile.png" });
  assert(await p.evaluate(() => document.body.scrollWidth <= 390));
  await p.locator(".dots").last().click();
  await p.locator("article [title=編集]").last().click();
  await p.locator("dialog textarea").fill("編集後");
  await click("保存");
  await p.getByText("編集後", { exact: true }).waitFor();
  p.on("dialog", (d) => d.accept());
  for (const count of [2, 1]) {
    await p.locator(".dots").last().click();
    await p.locator("article [title=削除]").last().click();
    await p.waitForFunction(
      (n) => document.querySelectorAll("article").length === n,
      count - 1,
    );
    await p.waitForTimeout(300);
  }
  console.log("ok");
} finally {
  await b.close();
}
