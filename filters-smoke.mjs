import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await b.newPage();
p.setDefaultTimeout(12000);
p.on("pageerror", (e) => console.log(e.message));
await p.route("https://**", (r) => r.abort());
const api = async (path, data, method = "POST") => {
  const r = await fetch("http://localhost:8787/" + path, {
    method,
    headers: { Authorization: "Bearer " + token },
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
  if (!r.ok) throw Error(await r.text());
  return r.json();
};
let token = "",
  section,
  post;
try {
  token = (await api("login", { password: "local-test-only" })).token;
  const game = "原神";
  section = (await api("sections", { game, name: "旧名称" })).id;
  const data = new FormData();
  for (const [key, val] of Object.entries({
    game,
    section,
    body: "詳細と操作を確認",
  }))
    data.set(key, val);
  post = (await api("posts", data)).id;
  for (const n of [post, section]) assert.match(String(n), /^\d{16}$/);
  await p.addInitScript((t) => (localStorage["trail-log-session"] = t), token);
  await p.goto("http://localhost:5173/trail-log/?game=genshin", {
    timeout: 40000,
  });
  const view = p.locator(".section-list");
  const select = p.locator(".composer select");
  const check = async (g, s) =>
    p.waitForFunction(
      ([g, s]) => {
        const [game, section] = document.querySelectorAll(".composer select");
        return game?.value === g && section?.value === s;
      },
      [g, String(s)],
    );
  await check(game, section);
  assert.equal(await view.locator(".active").innerText(), "すべてのセクション");
  await p.locator(".hot").first().waitFor();
  await select.first().selectOption("NTE");
  assert.equal(new URL(p.url()).search, "?game=genshin");
  await view.getByText("旧名称").click();
  await check(game, section);
  const url = p.url();
  assert(url.endsWith("&section=" + section));
  await p.getByText("セクション管理").click();
  p.once("dialog", (d) => d.accept("新名称"));
  await p.locator('dialog [title="名前を変更"]').first().click();
  await p.locator("dialog span").getByText("新名称").waitFor();
  await p.locator("dialog [aria-label=閉じる]").click();
  await p.reload();
  await p.getByRole("heading", { name: "新名称" }).waitFor();
  assert.equal(p.url(), url);
  await view.getByText("すべてのセクション").click();
  await check(game, "");
  await p.locator(".switch").getByText("画像").click();
  await p.locator("aside").getByText("NTE", { exact: true }).click();
  await check("NTE", "");
  await p.locator("aside").getByText(game, { exact: true }).click();
  await check(game, section);
  await p.locator("article time").first().click();
  await p.locator("article .chip").first().waitFor();
  assert(p.url().endsWith("#" + post));
  await p.goBack();
  await p.locator(".composer").waitFor();
  await p.locator("aside").getByText("すべての投稿").click();
  assert.equal(new URL(p.url()).search, "");
  await p.locator("article").first().waitFor();
  await p.screenshot({ path: ".wrangler/filters.png" });
  console.log("filters/rename/deep links/HOT/ID OK");
} finally {
  if (post) await api("posts/" + post, undefined, "DELETE");
  if (section) await api("sections/" + section, undefined, "DELETE");
  await b.close();
}
