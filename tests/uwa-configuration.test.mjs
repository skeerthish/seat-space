import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("uses a clean UWA workspace seed", async () => {
  const database = await readFile(new URL("../lib/database.ts", import.meta.url), "utf8");
  assert.match(database, /The University of Western Australia/);
  assert.match(database, /"Admin", "admin@uwa\.local", "admin"/);
  assert.match(database, /status: "available"/);
  assert.match(database, /monitorCount: 1/);
  assert.match(database, /"Level 2", 2/);
  assert.match(database, /\[2\.1, 96\].*\[7\.1, 96\].*\[10\.5, 96\].*\[15\.1, 96\]/s);
  assert.match(database, /migrateUwaWorkspaceData/);
  assert.doesNotMatch(database, /seed-history|seed-future|INSERT INTO favourite_seats/);
  assert.doesNotMatch(database, /Avery|Maya|Elena|Northstar|Perth Studio/i);
});

test("offers both UWA identity paths and analytics to every signed-in role", async () => {
  const app = await readFile(new URL("../app/seat-space-app.tsx", import.meta.url), "utf8");
  const workspaceNavigation = app.slice(app.indexOf("const employeeNav"), app.indexOf("const adminNav"));
  assert.match(workspaceNavigation, /id: "analytics"/);
  assert.match(app, /Continue with Microsoft/);
  assert.match(app, /Continue with SAML SSO/);
  assert.match(app, /Available to all UWA users/);
  assert.doesNotMatch(app, /Level 3/i);
  assert.doesNotMatch(app, /Northstar|Perth Studio|River House/i);
});
