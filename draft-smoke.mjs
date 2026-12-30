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
  p.on("dialog", async (d) => {
    console.log(d.message());
    await d.dismiss();
  });
  const pop = async (label) => {
    await p.locator(".stage img").click({ button: "right" });
    await p.locator(".image-menu").getByText(label, { exact: true }).click();
  };
  const uploaded = p.waitForResponse(
    (r) => r.url().endsWith("/headers") && r.request().method() === "POST",
  );
  await pop("ヘッダーに追加");
  const header = await (await uploaded).json();
  try {
    assert.equal(header.enabled, 1);
    assert.equal(header.game, "原神");
    await p
      .locator(".film-actions")
      .getByText(/ヘッダーに追加しました/)
      .waitFor();
  } finally {
    if (header.id)
      await fetch("http://localhost:8787/headers/" + header.id, {
        method: "DELETE",
        headers: { Authorization: "Bearer " + token },
      });
  }
  await pop("投稿に追加");
  await box.locator(".thumb").waitFor();
  await p.locator(".stage img").click({ button: "right" });
  assert.equal(
    await p
      .locator(".image-menu")
      .getByText(/削除|ごみ箱|エクスプローラー/)
      .count(),
    0,
  );
  await p.keyboard.press("Escape");
  await p.locator(".viewer .dismiss").click();
  await p.evaluate(async () => {
    const dir = await window.showDirectoryPicker();
    const index = await dir.getFileHandle(".trail-log-created.json", {
      create: true,
    });
    const output = await index.createWritable();
    await output.write(
      JSON.stringify({
        format: "trail-log-created-v1",
        created: { "one.png": 2000, "two.png": 1000 },
      }),
    );
    await output.close();
  });
  await box.locator("[aria-label=スクリーンショットを更新]").click();
  await shots.first().locator("img[alt='one.png']").waitFor();
  console.log("creation order and screenshot menu OK");
  const text = box.locator("textarea");
  await text.fill("game1");
  const choose = async (name) =>
    p.locator("aside").getByText(name, { exact: true }).click();
  await choose("NTE");
  assert.equal(await text.inputValue(), "");
  await text.fill("game2");
  await choose("原神");
  assert.equal(await text.inputValue(), "game1");
  await box.locator(".thumb").waitFor();
  await game.selectOption("NTE");
  assert.equal(await text.inputValue(), "game1");
  assert.equal(await game.inputValue(), "NTE");
  await p.reload();
  await box.locator(".thumb").waitFor();
  assert.equal(await text.inputValue(), "game1");
  await choose("NTE");
  assert.equal(await text.inputValue(), "game2");
  await game.selectOption("白銀の城");
  assert.equal(await text.inputValue(), "game2");
  await p.reload();
  await text.waitFor();
  assert.equal(await text.inputValue(), "game2");
  assert.equal(await game.inputValue(), "白銀の城");
  await choose("すべての投稿");
  assert.equal(await text.inputValue(), "");
  await text.fill("top");
  await game.selectOption("NTE");
  await choose("NTE");
  assert.equal(await text.inputValue(), "game2");
  assert.equal(await game.inputValue(), "白銀の城");
  await choose("原神");
  assert.equal(await text.inputValue(), "game1");
  assert.equal(await game.inputValue(), "NTE");
  await choose("すべての投稿");
  assert.equal(await text.inputValue(), "top");
  assert.equal(await game.inputValue(), "NTE");
  console.log("drafts OK");
} finally {
  await browser.close();
}
