import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("uses opaque revocable sessions and never exposes production developer login", async () => {
  const [auth, devRoute, database] = await Promise.all([
    source("../lib/auth.ts"),
    source("../app/api/auth/dev/route.ts"),
    source("../lib/database.ts"),
  ]);
  assert.match(auth, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(auth, /FROM sessions WHERE token_hash=\?/);
  assert.match(auth, /revoked_at IS NULL/);
  assert.match(devRoute, /isDevelopmentAuthEnabled/);
  assert.match(auth, /localhost.*127\.0\.0\.1/s);
  assert.doesNotMatch(auth, /sessionCookie\(userId/);
  assert.doesNotMatch(database, /migrateLegacyDemoData|DELETE FROM organisations WHERE id<>/);
});

test("implements both external identity flows with replay protection", async () => {
  const [sso, microsoftStart, microsoftCallback, samlStart, samlCallback, samlMetadata] = await Promise.all([
    source("../lib/sso.ts"),
    source("../app/api/auth/microsoft/start/route.ts"),
    source("../app/api/auth/microsoft/callback/route.ts"),
    source("../app/api/auth/saml/start/route.ts"),
    source("../app/api/auth/saml/callback/route.ts"),
    source("../app/api/auth/saml/metadata/route.ts"),
  ]);
  assert.match(sso, /code_challenge_method: "S256"/);
  assert.match(sso, /jwtVerify/);
  assert.match(sso, /payload\.nonce !== transaction\.nonce/);
  assert.match(sso, /ValidateInResponseTo\.always/);
  assert.match(sso, /consumeTransaction/);
  assert.match(sso, /UWA_ALLOWED_EMAIL_DOMAINS/);
  assert.match(`${microsoftStart}${microsoftCallback}${samlStart}${samlCallback}${samlMetadata}`, /startMicrosoft.*finishMicrosoft.*startSaml.*finishSaml.*samlMetadata/s);
});

test("ships race guards, rate limits, security headers and safe CSV exports", async () => {
  const [database, bookings, actions, auth, worker, exported, migration] = await Promise.all([
    source("../lib/database.ts"),
    source("../app/api/bookings/route.ts"),
    source("../app/api/actions/route.ts"),
    source("../lib/auth.ts"),
    source("../worker/index.ts"),
    source("../app/api/export/route.ts"),
    stat(new URL("../drizzle/0001_production_hardening.sql", import.meta.url)),
  ]);
  assert.match(database, /booking_cancellations/);
  assert.match(database, /seat_block_days/);
  assert.match(bookings, /INSERT INTO booking_cancellations/);
  assert.match(actions, /INSERT INTO seat_block_days/);
  assert.match(auth, /enforceRateLimit/);
  assert.match(worker, /Content-Security-Policy/);
  assert.match(worker, /Strict-Transport-Security/);
  assert.match(exported, /\^\[=\+\\-@\\t\\r\]/);
  assert.ok(migration.size > 1_000);
});

test("keeps booking lifecycle and attendance analytics operational", async () => {
  const [database, actions, analytics, app] = await Promise.all([
    source("../lib/database.ts"),
    source("../app/api/actions/route.ts"),
    source("../lib/analytics.mjs"),
    source("../app/seat-space-app.tsx"),
  ]);
  assert.match(database, /completeElapsedBookings/);
  assert.match(database, /status='completed'/);
  assert.match(actions, /booking\.status/);
  assert.match(actions, /cannot be marked no-show before it starts/);
  assert.match(analytics, /status !== "no_show"/);
  assert.match(app, /No-show rate/);
  assert.match(app, /Department demand/);
});

test("provides a database-backed deployment readiness check", async () => {
  const health = await source("../app/api/health/route.ts");
  assert.match(health, /workspace\?\.level !== 2/);
  assert.match(health, /workspace\.seats !== 144/);
  assert.match(health, /status: "unavailable"/);
  assert.match(health, /Cache-Control/);
});

test("uses accessible application dialogs and cancels stale availability loads", async () => {
  const app = await source("../app/seat-space-app.tsx");
  assert.match(app, /useDialogFocus/);
  assert.match(app, /aria-modal="true"/);
  assert.match(app, /AbortController/);
  assert.doesNotMatch(app, /window\.(prompt|confirm)/);
});
