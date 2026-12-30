import test from "node:test";
import assert from "node:assert/strict";
import { screenshotTime, readCreated } from "./screenshot-time.js";

test("local creation time takes precedence over capture name and modification time", async () => {
  const name = "20260315142530.png";
  const file = { name, lastModified: 200 };
  const created = await readCreated(
    () =>
      new Blob([
        JSON.stringify({
          format: "trail-log-created-v1",
          created: { [name]: 100 },
        }),
      ]),
  );
  assert.equal(screenshotTime(file, created), 100);
  const fallback = await readCreated(() => new Blob(["invalid"]));
  const expected = new Date(2026, 2, 15, 14, 25, 30).getTime();
  assert.equal(screenshotTime(file, fallback), expected);
  assert.equal(
    screenshotTime(
      { ...file, name: "Screenshot_2026-03-15_14-25-30.png" },
      fallback,
    ),
    expected,
  );
  assert.equal(
    screenshotTime({ ...file, name: "20260230142530.png" }, fallback),
    200,
  );
  assert.equal(screenshotTime({ ...file, name: "demo.png" }, fallback), 200);
});
