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
  const replies = Promise.all([api("/posts"), api("/sections")]);
  replies.catch(() => {});
  const res = await page.goto("https://kanatafolt.github.io/trail-log/");
  console.log(res.status(), await page.title());
  assert.equal(res.status(), 200);
  const [posts, sections] = await replies;
  assert(Array.isArray((await posts.json()).posts));
  assert(Array.isArray(await sections.json()));
  await page.getByText("読み込み中…").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("alert").count(), 0);
  console.log("public read OK");
  const gallery = api("/posts");
  gallery.catch(() => {});
  await page.getByRole("button", { name: "画像", exact: true }).click();
  assert.equal(new URL((await gallery).url()).searchParams.get("media"), "1");
  await page.getByText("ログイン", { exact: true }).click();
  await page.locator("input[type=password]").waitFor();
  console.log("gallery and login form OK");
} finally {
  await b.close();
}
