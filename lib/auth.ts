import { env } from "cloudflare:workers";
import { database, getViewer, type Viewer } from "./database";

const COOKIE_NAME = "seatspace_session";
const SESSION_SECONDS = 8 * 60 * 60;

function sessionToken(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sqliteTimestamp(value: Date) {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

function isSecureRequest(request: Request) {
  return new URL(request.url).protocol === "https:";
}

export function isDevelopmentAuthEnabled(request: Request) {
  const hostname = new URL(request.url).hostname;
  return ["localhost", "127.0.0.1", "::1"].includes(hostname) && env.ENABLE_DEV_AUTH === "true";
}

export async function createSession(userId: string, provider: string) {
  const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  const tokenHash = await sha256(token);
  const expiresAt = sqliteTimestamp(new Date(Date.now() + SESSION_SECONDS * 1_000));
  const db = await database();
  await db.prepare("INSERT INTO sessions (token_hash,user_id,provider,expires_at) VALUES (?,?,?,?)").bind(tokenHash, userId, provider, expiresAt).run();
  return token;
}

export async function revokeSession(request: Request) {
  const token = sessionToken(request);
  if (!token) return;
  const db = await database();
  await db.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=? AND revoked_at IS NULL").bind(await sha256(token)).run();
}

export async function enforceRateLimit(request: Request, bucket: string, limit: number, windowSeconds: number, identity?: string) {
  const forwarded = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const keyHash = await sha256(identity ?? forwarded ?? "unknown");
  const resetAt = sqliteTimestamp(new Date(Date.now() + windowSeconds * 1_000));
  const db = await database();
  await db.prepare(`INSERT INTO rate_limits (bucket,key_hash,count,reset_at) VALUES (?,?,1,?) ON CONFLICT(bucket,key_hash) DO UPDATE SET count=CASE WHEN reset_at<=CURRENT_TIMESTAMP THEN 1 ELSE count+1 END,reset_at=CASE WHEN reset_at<=CURRENT_TIMESTAMP THEN excluded.reset_at ELSE reset_at END`).bind(bucket, keyHash, resetAt).run();
  const row = await db.prepare("SELECT count,reset_at AS resetAt FROM rate_limits WHERE bucket=? AND key_hash=?").bind(bucket, keyHash).first<{ count: number; resetAt: string }>();
  if ((row?.count ?? 0) > limit) {
    const retryAfter = Math.max(1, Math.ceil((new Date(`${row!.resetAt.replace(" ", "T")}Z`).getTime() - Date.now()) / 1_000));
    throw new Response("Too many requests. Please wait and try again.", { status: 429, headers: { "Retry-After": String(retryAfter) } });
  }
}

export async function requireViewer(request: Request): Promise<Viewer> {
  const token = sessionToken(request);
  if (!token) throw new Response("Authentication required", { status: 401 });
  const db = await database();
  const session = await db.prepare("SELECT user_id AS userId FROM sessions WHERE token_hash=? AND revoked_at IS NULL AND expires_at>CURRENT_TIMESTAMP").bind(await sha256(token)).first<{ userId: string }>();
  const viewer = await getViewer(session?.userId ?? null);
  if (!viewer) throw new Response("Authentication required", { status: 401 });
  if (viewer.disabledAt) throw new Response("This account has been disabled", { status: 403 });
  return viewer;
}

export function sessionCookie(token: string, request: Request) {
  const secure = isSecureRequest(request) ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}${secure}`;
}

export function clearSessionCookie(request: Request) {
  const secure = isSecureRequest(request) ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  if (origin) {
    if (origin !== requestOrigin) throw new Response("Invalid request origin", { status: 403 });
    return;
  }
  const referer = request.headers.get("referer");
  if (referer) {
    if (new URL(referer).origin !== requestOrigin) throw new Response("Invalid request origin", { status: 403 });
    return;
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "same-origin") return;
  if (["localhost", "127.0.0.1", "::1"].includes(new URL(request.url).hostname)) return;
  throw new Response("Request origin is required", { status: 403 });
}

export function canManageWorkplace(viewer: Viewer) {
  return viewer.role === "admin" || viewer.role === "workplace_manager";
}

export function isAdmin(viewer: Viewer) {
  return viewer.role === "admin";
}

export async function jsonError(error: unknown) {
  if (error instanceof Response) {
    const message = await error.text();
    const headers = new Headers();
    const retryAfter = error.headers.get("Retry-After");
    if (retryAfter) headers.set("Retry-After", retryAfter);
    return Response.json({ error: message || error.statusText || "Request failed." }, { status: error.status, headers });
  }
  console.error("SeatSpace request failed", error);
  return Response.json({ error: "We couldn’t complete that request. Please try again." }, { status: 500 });
}
