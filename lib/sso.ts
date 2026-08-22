import { env } from "cloudflare:workers";
import { SAML, ValidateInResponseTo, type CacheItem, type CacheProvider, type Profile } from "@node-saml/node-saml";
import { XMLParser } from "fast-xml-parser";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createSession, enforceRateLimit, sessionCookie } from "./auth";
import { database, resolveExternalViewer } from "./database";

type Provider = "microsoft_entra" | "saml";
type AuthTransaction = { provider: Provider; nonce: string | null; codeVerifier: string | null; returnTo: string };

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64url(bytes);
}

function base64url(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function sha256(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function stateHash(value: string) {
  return Array.from(await sha256(value), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sqliteTimestamp(value: Date) {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

export function providerConfiguration(request: Request) {
  const hostname = new URL(request.url).hostname;
  const local = ["localhost", "127.0.0.1", "::1"].includes(hostname);
  const identityDomainConfigured = Boolean((env.UWA_ALLOWED_EMAIL_DOMAINS ?? "").trim());
  return {
    microsoft: identityDomainConfigured && Boolean(env.MICROSOFT_TENANT_ID && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(env.MICROSOFT_TENANT_ID) && env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
    saml: identityDomainConfigured && Boolean(env.SAML_ENTITY_ID && env.SAML_METADATA_URL),
    development: local && env.ENABLE_DEV_AUTH === "true",
  };
}

async function createTransaction(provider: Provider, values: { nonce?: string; codeVerifier?: string; returnTo?: string } = {}) {
  const state = randomToken();
  const expiresAt = sqliteTimestamp(new Date(Date.now() + 10 * 60_000));
  const db = await database();
  await db.prepare("INSERT INTO auth_transactions (state_hash,provider,nonce,code_verifier,return_to,expires_at) VALUES (?,?,?,?,?,?)").bind(await stateHash(state), provider, values.nonce ?? null, values.codeVerifier ?? null, values.returnTo ?? "/", expiresAt).run();
  return state;
}

async function consumeTransaction(state: string, provider: Provider): Promise<AuthTransaction> {
  const db = await database();
  const hash = await stateHash(state);
  const row = await db.prepare("SELECT provider,nonce,code_verifier AS codeVerifier,return_to AS returnTo FROM auth_transactions WHERE state_hash=? AND provider=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP").bind(hash, provider).first<AuthTransaction>();
  if (!row) throw new Response("The sign-in request has expired. Please try again.", { status: 400 });
  const claimed = await db.prepare("UPDATE auth_transactions SET consumed_at=CURRENT_TIMESTAMP WHERE state_hash=? AND consumed_at IS NULL").bind(hash).run();
  if (Number(claimed.meta.changes ?? 0) !== 1) throw new Response("The sign-in request has already been used.", { status: 400 });
  return row;
}

function authFailure(request: Request, message: string) {
  const target = new URL("/", request.url);
  target.searchParams.set("auth_error", message);
  return Response.redirect(target, 303);
}

async function completeLogin(request: Request, input: { provider: Provider; subject: string; email: string; name: string; returnTo: string }) {
  const viewer = await resolveExternalViewer(input);
  if (!viewer) throw new Response("The signed-in account is unavailable.", { status: 403 });
  if (viewer.disabledAt) throw new Response("This account has been disabled.", { status: 403 });
  const token = await createSession(viewer.id, input.provider);
  const destination = new URL(input.returnTo.startsWith("/") && !input.returnTo.startsWith("//") ? input.returnTo : "/", request.url);
  return new Response(null, { status: 303, headers: { Location: destination.toString(), "Set-Cookie": sessionCookie(token, request), "Cache-Control": "no-store" } });
}

export async function startMicrosoft(request: Request) {
  try {
    if (!providerConfiguration(request).microsoft) return authFailure(request, "Microsoft sign-in is not configured yet.");
    await enforceRateLimit(request, "microsoft-login", 20, 600);
    const tenant = env.MICROSOFT_TENANT_ID!.toLowerCase();
    const verifier = randomToken();
    const nonce = randomToken();
    const state = await createTransaction("microsoft_entra", { codeVerifier: verifier, nonce });
    const authorize = new URL(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`);
    authorize.search = new URLSearchParams({
      client_id: env.MICROSOFT_CLIENT_ID!, response_type: "code", redirect_uri: new URL("/api/auth/microsoft/callback", request.url).toString(), response_mode: "query", scope: "openid profile email", state, nonce,
      code_challenge: base64url(await sha256(verifier)), code_challenge_method: "S256",
    }).toString();
    return Response.redirect(authorize, 302);
  } catch (error) {
    console.error("Microsoft sign-in start failed", error);
    const message = error instanceof Response ? await error.text() : "Microsoft sign-in could not be started.";
    return authFailure(request, message || "Microsoft sign-in could not be started.");
  }
}

export async function finishMicrosoft(request: Request) {
  try {
    const url = new URL(request.url);
    if (url.searchParams.get("error")) return authFailure(request, "Microsoft sign-in was cancelled or rejected.");
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!state || !code) throw new Response("Microsoft did not return a valid sign-in response.", { status: 400 });
    const transaction = await consumeTransaction(state, "microsoft_entra");
    const tenant = env.MICROSOFT_TENANT_ID!.toLowerCase();
    const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env.MICROSOFT_CLIENT_ID!, client_secret: env.MICROSOFT_CLIENT_SECRET!, grant_type: "authorization_code", code, redirect_uri: new URL("/api/auth/microsoft/callback", request.url).toString(), code_verifier: transaction.codeVerifier ?? "" }),
      signal: AbortSignal.timeout(10_000),
    });
    const tokens = await tokenResponse.json() as { id_token?: string; error_description?: string };
    if (!tokenResponse.ok || !tokens.id_token) throw new Response("Microsoft could not complete sign-in.", { status: 502 });
    const jwks = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/discovery/v2.0/keys`));
    const { payload } = await jwtVerify(tokens.id_token, jwks, { issuer: `https://login.microsoftonline.com/${tenant}/v2.0`, audience: env.MICROSOFT_CLIENT_ID!, algorithms: ["RS256"] });
    if (payload.nonce !== transaction.nonce || String(payload.tid ?? "").toLowerCase() !== tenant) throw new Response("Microsoft identity validation failed.", { status: 403 });
    const email = String(payload.preferred_username ?? payload.email ?? "");
    const subject = `${payload.tid}:${payload.oid ?? payload.sub}`;
    return completeLogin(request, { provider: "microsoft_entra", subject, email, name: String(payload.name ?? email.split("@")[0]), returnTo: transaction.returnTo });
  } catch (error) {
    console.error("Microsoft sign-in failed", error);
    const message = error instanceof Response ? await error.text() : "Microsoft sign-in could not be completed.";
    return authFailure(request, message || "Microsoft sign-in could not be completed.");
  }
}

class D1SamlCache implements CacheProvider {
  async saveAsync(key: string, value: string): Promise<CacheItem | null> {
    const db = await database();
    const createdAt = Date.now();
    await db.prepare("INSERT OR REPLACE INTO saml_request_cache (cache_key,value,expires_at) VALUES (?,?,?)").bind(key, value, sqliteTimestamp(new Date(createdAt + 10 * 60_000))).run();
    return { value, createdAt };
  }

  async getAsync(key: string): Promise<string | null> {
    const db = await database();
    const row = await db.prepare("SELECT value FROM saml_request_cache WHERE cache_key=? AND expires_at>CURRENT_TIMESTAMP").bind(key).first<{ value: string }>();
    return row?.value ?? null;
  }

  async removeAsync(key: string | null): Promise<string | null> {
    if (!key) return null;
    const value = await this.getAsync(key);
    const db = await database();
    await db.prepare("DELETE FROM saml_request_cache WHERE cache_key=?").bind(key).run();
    return value;
  }
}

function findObject(root: unknown, key: string): Record<string, unknown> | null {
  if (!root || typeof root !== "object") return null;
  const object = root as Record<string, unknown>;
  if (object[key] && typeof object[key] === "object") return Array.isArray(object[key]) ? object[key][0] as Record<string, unknown> : object[key] as Record<string, unknown>;
  for (const value of Object.values(object)) {
    const found = Array.isArray(value) ? value.map((item) => findObject(item, key)).find(Boolean) : findObject(value, key);
    if (found) return found;
  }
  return null;
}

function findValues(root: unknown, key: string): unknown[] {
  if (!root || typeof root !== "object") return [];
  const object = root as Record<string, unknown>;
  const matches = key in object ? (Array.isArray(object[key]) ? object[key] : [object[key]]) : [];
  return [...matches, ...Object.values(object).flatMap((value) => Array.isArray(value) ? value.flatMap((item) => findValues(item, key)) : findValues(value, key))];
}

function parseSamlMetadata(metadata: string) {
  if (metadata.length > 1_000_000) throw new Response("UWA SAML metadata is too large.", { status: 502 });
  const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true }).parse(metadata);
  const descriptor = findObject(parsed, "IDPSSODescriptor");
  if (!descriptor) throw new Response("UWA SAML metadata is invalid.", { status: 502 });
  const services = (Array.isArray(descriptor.SingleSignOnService) ? descriptor.SingleSignOnService : [descriptor.SingleSignOnService]).filter(Boolean) as Record<string, unknown>[];
  const service = services.find((item) => String(item["@Binding"] ?? "").endsWith("HTTP-Redirect")) ?? services[0];
  const certificates = findValues(descriptor.KeyDescriptor, "X509Certificate").map((cert) => typeof cert === "object" && cert ? (cert as Record<string, unknown>)["#text"] : cert).filter((cert): cert is string => typeof cert === "string" && cert.trim().length > 0).map((cert) => `-----BEGIN CERTIFICATE-----\n${cert.replace(/\s+/g, "").match(/.{1,64}/g)?.join("\n")}\n-----END CERTIFICATE-----`);
  if (!service?.["@Location"] || !certificates.length) throw new Response("UWA SAML metadata is missing its sign-in endpoint or certificate.", { status: 502 });
  const entryPoint = new URL(String(service["@Location"]));
  if (entryPoint.protocol !== "https:") throw new Response("UWA SAML sign-in must use HTTPS.", { status: 502 });
  return { entryPoint: entryPoint.toString(), certificates };
}

async function loadSamlMetadata() {
  const metadataUrl = new URL(env.SAML_METADATA_URL!);
  if (metadataUrl.protocol !== "https:") throw new Response("UWA SAML metadata must use HTTPS.", { status: 503 });
  const cacheKey = `metadata:${await stateHash(metadataUrl.toString())}`;
  const db = await database();
  const cached = await db.prepare("SELECT value FROM saml_request_cache WHERE cache_key=? AND expires_at>CURRENT_TIMESTAMP").bind(cacheKey).first<{ value: string }>();
  if (cached?.value) return parseSamlMetadata(cached.value);
  const response = await fetch(metadataUrl, { headers: { Accept: "application/samlmetadata+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Response("UWA SAML metadata is unavailable.", { status: 502 });
  const metadata = await response.text();
  const parsed = parseSamlMetadata(metadata);
  await db.prepare("INSERT OR REPLACE INTO saml_request_cache (cache_key,value,expires_at) VALUES (?,?,?)").bind(cacheKey, metadata, sqliteTimestamp(new Date(Date.now() + 60 * 60_000))).run();
  return parsed;
}

async function samlClient(request: Request) {
  const { entryPoint, certificates } = await loadSamlMetadata();
  return new SAML({
    issuer: env.SAML_ENTITY_ID!, callbackUrl: new URL("/api/auth/saml/callback", request.url).toString(), entryPoint, idpCert: certificates,
    privateKey: env.SAML_PRIVATE_KEY?.replaceAll("\\n", "\n") || undefined, signatureAlgorithm: "sha256", identifierFormat: null, audience: env.SAML_ENTITY_ID!,
    validateInResponseTo: ValidateInResponseTo.always, requestIdExpirationPeriodMs: 10 * 60_000, cacheProvider: new D1SamlCache(),
    acceptedClockSkewMs: 120_000, maxAssertionAgeMs: 5 * 60_000, wantAssertionsSigned: true, wantAuthnResponseSigned: false,
  });
}

export async function startSaml(request: Request) {
  try {
    if (!providerConfiguration(request).saml) return authFailure(request, "SAML SSO is not configured yet.");
    await enforceRateLimit(request, "saml-login", 20, 600);
    const state = await createTransaction("saml");
    const client = await samlClient(request);
    return Response.redirect(await client.getAuthorizeUrlAsync(state, new URL(request.url).host, {}), 302);
  } catch (error) {
    console.error("SAML sign-in start failed", error);
    const message = error instanceof Response ? await error.text() : "SAML SSO could not be started.";
    return authFailure(request, message || "SAML SSO could not be started.");
  }
}

function profileValue(profile: Profile, keys: string[]) {
  for (const key of keys) {
    const value = profile[key];
    if (typeof value === "string" && value) return value;
    if (Array.isArray(value)) {
      const first = value.find((item) => typeof item === "string" && item);
      if (typeof first === "string") return first;
    }
  }
  return "";
}

export async function finishSaml(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 1_500_000) throw new Response("The SAML response is too large.", { status: 413 });
    const form = await request.formData();
    const state = String(form.get("RelayState") ?? "");
    const samlResponse = String(form.get("SAMLResponse") ?? "");
    if (!state || !samlResponse) throw new Response("The SAML response is incomplete.", { status: 400 });
    if (samlResponse.length > 1_400_000) throw new Response("The SAML response is too large.", { status: 413 });
    const transaction = await consumeTransaction(state, "saml");
    const client = await samlClient(request);
    const { profile, loggedOut } = await client.validatePostResponseAsync({ SAMLResponse: samlResponse });
    if (!profile || loggedOut) throw new Response("The SAML identity assertion is invalid.", { status: 403 });
    const email = profileValue(profile, ["mail", "email", "urn:oid:0.9.2342.19200300.100.1.3", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"]);
    const name = profileValue(profile, ["displayName", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name"]) || email.split("@")[0];
    const subject = `${String(profile.issuer ?? "configured-idp")}|${profile.nameID}`;
    return completeLogin(request, { provider: "saml", subject, email, name, returnTo: transaction.returnTo });
  } catch (error) {
    console.error("SAML sign-in failed", error);
    const message = error instanceof Response ? await error.text() : "SAML SSO could not be completed.";
    return authFailure(request, message || "SAML SSO could not be completed.");
  }
}

export async function samlMetadata(request: Request) {
  try {
    if (!providerConfiguration(request).saml) return Response.json({ error: "SAML SSO is not configured yet." }, { status: 503 });
    const client = await samlClient(request);
    return new Response(client.generateServiceProviderMetadata(null), { headers: { "Content-Type": "application/samlmetadata+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
  } catch (error) {
    console.error("SAML metadata generation failed", error);
    const status = error instanceof Response && error.status >= 400 ? error.status : 503;
    return Response.json({ error: "SAML service-provider metadata is temporarily unavailable." }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
