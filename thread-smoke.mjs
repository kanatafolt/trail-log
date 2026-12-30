import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage();
p.setDefaultTimeout(18000);
p.on("pageerror", console.error);
await p.route("https://**", (r) => r.abort());
const ids = [],
  sections = [];
let token;
async function api(path, data, method = "POST") {
  const res = await fetch("http://localhost:8787/" + path, {
    method,
    headers: { Authorization: "Bearer " + token },
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
  assert(res.ok, await res.clone().text());
  return res.json();
}
try {
  token = (await api("login", { password: "local-test-only" })).token;
  await p.addInitScript((t) => (localStorage["trail-log-session"] = t), token);
  const game = "原神";
  for (const name of ["並び順A", "並び順B"])
    sections.push((await api("sections", { name, game })).id);
  const webp = await p.evaluate(
    () =>
      document.createElement("canvas").toDataURL("image/webp").split(",")[1],
  );
  for (const body of ["最初の投稿", "中間の投稿", "最後の投稿"]) {
    const data = new FormData();
    data.set("body", body);
    data.set("game", game);
    if (ids.length) {
      data.set("thread", ids[0]);
      data.set("parent", ids.at(-1));
    }
    for (let i = 0; i < [1, 0, 2][ids.length]; i++)
      data.append(
        "images",
        new Blob([Buffer.from(webp, "base64")], { type: "image/webp" }),
      );
    ids.push((await api("posts", data)).id);
  }
  for (const [parent, target] of [
    [ids[0], game],
    [ids[2], "NTE"],
  ]) {
    const data = new FormData();
    data.set("thread", ids[0]);
    data.set("parent", parent);
    data.set("game", target);
    data.set("body", "拒否テスト");
    const result = await fetch("http://localhost:8787/posts", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: data,
    });
    assert.equal(result.status, 409);
  }
  await p.goto("http://localhost:5173/trail-log/?game=genshin", {
    timeout: 50000,
  });
  await p.locator(".composer [title=セクションを追加]").click();
  const handle = p.locator(".grip");
  const saved = p.waitForResponse((r) => r.url().endsWith("/sections/order"));
  await handle.first().dragTo(handle.nth(1));
  assert((await saved).ok());
  await p.waitForFunction(
    () =>
      document.querySelector("[data-section] span").textContent === "並び順A",
  );
  await p.locator("dialog [aria-label=閉じる]").click();
  console.log("section order OK");
  const posts = p.locator(".timeline article");
  await p.locator(".fold").waitFor();
  assert.equal(await posts.count(), 2);
  assert.equal(await posts.first().locator("[title=続きを投稿]").count(), 0);
  await posts.last().locator("[title=続きを投稿]").click();
  assert.equal(await p.locator("dialog select").count(), 0);
  await p.locator("dialog .fixed-target").getByText(game).waitFor();
  await p.locator(".history .fold").waitFor();
  assert.equal(await p.locator(".history p").innerText(), "最後の投稿");
  await p.locator(".history p").click();
  await p.locator(".history .photo").nth(2).waitFor();
  await p.locator(".history .photo").first().click();
  await p.locator(".viewer .dismiss").click();
  await p.locator("dialog textarea").fill("追記");
  p.once("dialog", (d) => d.dismiss());
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("dialog textarea").inputValue(), "追記");
  p.once("dialog", (d) => d.accept());
  await p.keyboard.press("Escape");
  await p.locator(".history").waitFor({ state: "detached" });
  console.log("history and confirmation OK");
  await posts.first().locator(".photo").click();
  await p.locator(".caption .current").waitFor();
  assert.equal(await p.locator(".caption .photo").count(), 2);
  await p.locator(".caption .photo").first().click();
  await p.locator(".stage span").getByText("1 / 2").waitFor();
  const wheel = () =>
    p.locator(".stage").dispatchEvent("wheel", { deltaY: 100 });
  await wheel();
  await p.waitForTimeout(400);
  assert.equal(await p.locator(".stage span").innerText(), "2 / 2");
  await p.locator(".viewer .dismiss").click();
  await posts.last().locator(".photo").first().click();
  await p.locator(".caption .photo").first().click();
  await wheel();
  await p.waitForTimeout(400);
  assert.equal(await p.locator(".stage img").count(), 1);
  assert.equal(await p.locator(".stage span").count(), 0);
  console.log("wheel across threads 1 -> 2 -> 1 OK");
  await p.locator(".caption p").nth(1).click();
  await p.waitForTimeout(400);
  assert(!p.url().includes("#"));
  await p.locator(".caption time").nth(1).click();
  await p.waitForURL("**#" + ids[1]);
  await posts.nth(2).waitFor();
  assert.equal(await p.locator(".timeline .linked").count(), 2);
  assert.equal(await p.locator(".composer").count(), 0);
  await posts.last().locator("[title=続きを投稿]").click();
  await p.locator("dialog textarea").fill("詳細からの追記");
  const savedReply = p.waitForResponse(
    (r) => r.url().endsWith("/api/posts") && r.request().method() === "POST",
  );
  await p.locator("dialog textarea").press("Control+Enter");
  const reply = await (await savedReply).json();
  assert(reply.id);
  ids.push(reply.id);
  await posts.nth(3).waitFor();
  assert.equal(await p.locator(".composer").count(), 0);
  await p.locator(".write").click();
  await p.waitForFunction(() =>
    document.activeElement.matches(".composer textarea"),
  );
  console.log("thread viewer, detail, reply and return to composer OK");
} finally {
  for (const id of ids) await api("posts/" + id, undefined, "DELETE");
  for (const id of sections) await api("sections/" + id, undefined, "DELETE");
  await browser.close();
}
