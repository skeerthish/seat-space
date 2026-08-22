import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

test("builds the SeatSpace application shell without starter metadata", async () => {
  const [layout, page, assets] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readdir(new URL("../dist/client/_next/static/chunks/", import.meta.url)),
  ]);
  assert.match(layout, /SeatSpace/);
  assert.match(layout, /SeatSpace · UWA/i);
  assert.match(page, /SeatSpaceApp/);
  assert.ok(assets.some((name) => name.startsWith("seat-space-app-") && name.endsWith(".js")));
  assert.doesNotMatch(`${layout}\n${page}`, /codex-preview|Your site is taking shape|Starter Project/i);
});

test("ships the supplied office plan and enables durable storage", async () => {
  const [hosting, image, builtImage] = await Promise.all([
    readFile(new URL("../.openai/hosting.json", import.meta.url), "utf8"),
    stat(new URL("../public/office-floor.webp", import.meta.url)),
    stat(new URL("../dist/client/office-floor.webp", import.meta.url)),
  ]);
  const hostingConfig = JSON.parse(hosting);
  assert.equal(hostingConfig.d1, "DB");
  assert.equal(hostingConfig.r2, null);
  assert.match(hostingConfig.project_id, /^appgprj_/);
  assert.ok(image.size > 100_000 && image.size < 500_000, "office floor image should be the optimized full-resolution asset");
  assert.equal(builtImage.size, image.size);
});
