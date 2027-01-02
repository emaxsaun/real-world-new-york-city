// Real World: New York City — the standalone server.
//
// One Bun process serves the built game, answers its typed actions at
// POST /actions, owns the SQLite city, and re-pulls OpenStreetMap daily.
// That single-process shape is deliberate: Render persistent disks attach
// to exactly one instance, and SQLite wants one writer.

import { existsSync, readFileSync, statSync } from "node:fs";
import { join, normalize, resolve, sep } from "node:path";
import { ZodError } from "zod";
import { Actions } from "./actions";
import { makeCtx } from "./db";
import type { ActionDefinition } from "./runtime";
import { startDailyRefresh } from "./scheduler";
import { cacheTileAnswer, clearTileAnswers, tileAnswerCache, tileAnswerGeneration, tileAnswerKey } from "./tileAnswers";

const port = Number(process.env.PORT ?? 10000);
const distDir = resolve(import.meta.dir, "../../client/dist");
const PLAYER_COOKIE = "rwnyc_player";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function json(value: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extra,
    },
  });
}

/** Action answers, compressed. Static files were gzipped from the
 * start, but a map tile — a megabyte of JSON, the thing the game
 * actually streams — went out raw on every request, which is most of
 * why the hosted copy loaded the city slower than the workshop did
 * (2026-12-18). Tiles are shared city, not player data, so their
 * gzipped answers are also cached in memory for ten minutes and
 * dropped whenever a refresh replaces the map; a free instance's one
 * slow core stops re-reading and re-compressing Times Square for
 * every visitor. Player answers are never cached. */
// The cache lives in tileAnswers.ts so saveTile — the nightly
// rotation and every live pull included — drops a replaced tile's
// stale gzip, not only a manual refresh through HTTP (round 3).
function gzJson(gz: Uint8Array, extra: Record<string, string> = {}): Response {
  return new Response(gz, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-encoding": "gzip",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extra,
    },
  });
}
function actionJson(
  request: Request, name: string, args: unknown, value: unknown,
  extra: Record<string, string> = {},
  tileGeneration?: number,
): Response {
  const text = JSON.stringify(value);
  const wantsGzip = (request.headers.get("accept-encoding") ?? "").includes("gzip");
  if (!wantsGzip || text.length < 8192) {
    return new Response(text, {
      headers: { "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
    });
  }
  const gz = Bun.gzipSync(new TextEncoder().encode(text));
  if (name === "getTile" && tileGeneration != null) {
    // Only under the generation current when the fetch began: a
    // refresh that landed mid-fetch retired it, and this answer —
    // however fresh it looked when it started — must not refill the
    // cache the refresh just cleared.
    const a = args as { tx?: number; tz?: number };
    cacheTileAnswer(a.tx ?? 0, a.tz ?? 0, gz, tileGeneration);
    while (tileAnswerCache.size > 160)
      tileAnswerCache.delete(tileAnswerCache.keys().next().value as string);
  }
  return gzJson(gz, extra);
}

// ---------------------------------------------------------------------------
// Anonymous players. No accounts: a random HttpOnly cookie keys progress and
// discoveries, so the public URL is many private games over one shared city.
// Clearing cookies starts a new game; there is nothing personal to leak.

function playerFor(request: Request): { id: string; setCookie?: string } {
  const cookies = request.headers.get("cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === PLAYER_COOKIE && UUID.test(rest.join("="))) return { id: rest.join("=") };
  }
  const id = crypto.randomUUID();
  const secure =
    request.headers.get("x-forwarded-proto") === "https" ||
    new URL(request.url).protocol === "https:";
  return {
    id,
    setCookie:
      `${PLAYER_COOKIE}=${id}; Path=/; Max-Age=${60 * 60 * 24 * 365}; ` +
      `HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
  };
}

// ---------------------------------------------------------------------------
// Rate limits, in memory and generous. The game streams tiles and saves
// progress constantly, so ordinary play never notices these; they exist so
// one script cannot make this server hammer OpenStreetMap or Nominatim.

const LIMITS: Record<string, { max: number; windowMs: number }> = {
  refreshWorld: { max: 20, windowMs: 3_600_000 },
  // Every uncached quote is a call on the shared public OSRM demo
  // server, one per 1.1 s for the whole app: the default 900/min per
  // IP could back that lane up for every other player.
  getRideQuote: { max: 12, windowMs: 60_000 },
  geocode: { max: 120, windowMs: 60_000 },
  getTile: { max: 900, windowMs: 60_000 },
  getLiveCity: { max: 120, windowMs: 60_000 },
  // One small cached lookup per 25 m cell crossed; generous for a
  // sprint, still a ceiling on hammering the DSNY dataset.
  getSanitation: { max: 240, windowMs: 60_000 },
  getBuilding: { max: 240, windowMs: 60_000 },
  // Reports are already rate-limited in the action itself; this
  // ceiling keeps one script from filling the table through many
  // places at once. The export is owner-only and rarely called.
  reportPlace: { max: 30, windowMs: 60_000 },
  exportPlaceReports: { max: 10, windowMs: 60_000 },
};
const DEFAULT_LIMIT = { max: 900, windowMs: 60_000 };
const buckets = new Map<string, number[]>();

/** The leftmost X-Forwarded-For entry is whatever the caller typed, so a
 * script could rotate it to dodge every limit below. Count
 * TRUSTED_PROXY_HOPS from the right instead (1 = Render's own load
 * balancer, the default; set 2 if a CDN such as Cloudflare also sits in
 * front, otherwise everyone behind it shares one bucket). */
const TRUSTED_PROXY_HOPS = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS ?? 1) || 1);
function clientIp(request: Request): string {
  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",").map((part) => part.trim()).filter(Boolean);
  return chain[chain.length - TRUSTED_PROXY_HOPS] ?? chain[0] ?? "local";
}

function rateLimited(request: Request, action: string): boolean {
  const limit = LIMITS[action] ?? DEFAULT_LIMIT;
  const ip = clientIp(request);
  const key = `${ip}:${action}`;
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((at) => now - at < limit.windowMs);
  if (hits.length >= limit.max) {
    buckets.set(key, hits);
    return true;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (!v.length || now - (v[v.length - 1] ?? 0) > 3_600_000) buckets.delete(k);
  }
  return false;
}

// ---------------------------------------------------------------------------
// Actions: one typed contract over plain HTTP.

/** Owner proof for the place-report export: the REPORT_EXPORT_TOKEN
 * environment variable, presented in the x-report-export-token
 * header. Unset on the host means nobody is the owner and the
 * export refuses everyone — set it on Render and Fly to a long
 * random value only the owner knows. Compared in constant time
 * over equal-length buffers so the token cannot be probed byte
 * by byte. */
function isOwnerRequest(request: Request): boolean {
  const expected = process.env.REPORT_EXPORT_TOKEN ?? "";
  const presented = request.headers.get("x-report-export-token") ?? "";
  if (!expected || !presented) return false;
  const a = new TextEncoder().encode(presented);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function handleAction(request: Request): Promise<Response> {
  const player = playerFor(request);
  const cookie: Record<string, string> = player.setCookie
    ? { "set-cookie": player.setCookie }
    : {};
  // Same-site only: another website's page cannot spend a visitor's cookie.
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) {
        return json({ error: "Cross-site action refused." }, 403, cookie);
      }
    } catch {
      return json({ error: "Cross-site action refused." }, 403, cookie);
    }
  }
  // Refuse on the declared length first: request.text() buffers the whole
  // body, so checking only afterwards let an oversized POST fill the heap
  // before the 413. The buffered cap stays for chunked or lying senders.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > 1_000_000) return json({ error: "Request too large." }, 413, cookie);
  const body = await request.text();
  if (body.length > 1_000_000) return json({ error: "Request too large." }, 413, cookie);
  let parsed: { action?: unknown; args?: unknown };
  try {
    parsed = JSON.parse(body) as { action?: unknown; args?: unknown };
  } catch {
    return json({ error: "Malformed request." }, 400, cookie);
  }
  const name = typeof parsed.action === "string" ? parsed.action : "";
  const definition = (
    Actions as Record<string, ActionDefinition<unknown, unknown> | undefined>
  )[name];
  if (!definition) return json({ error: `Unknown action: ${name || "(none)"}` }, 404, cookie);
  if (rateLimited(request, name)) {
    return json(
      { error: "That is a lot of requests at once. The city will still be here in a minute." },
      429,
      cookie,
    );
  }
  let args: unknown;
  try {
    args = definition.request.parse(parsed.args ?? {});
  } catch (error) {
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return json(
        { error: issue ? `${issue.path.join(".") || "request"}: ${issue.message}` : "Invalid request." },
        400,
        cookie,
      );
    }
    return json({ error: "Invalid request." }, 400, cookie);
  }
  if (name === "getTile" && (request.headers.get("accept-encoding") ?? "").includes("gzip")) {
    const a = args as { tx?: number; tz?: number };
    const held = tileAnswerCache.get(tileAnswerKey(a.tx ?? 0, a.tz ?? 0));
    if (held && Date.now() - held.at < 10 * 60_000) return gzJson(held.gz, cookie);
  }
  const tileGeneration = name === "getTile"
    ? tileAnswerGeneration((args as { tx?: number }).tx ?? 0, (args as { tz?: number }).tz ?? 0)
    : undefined;
  try {
    const result = await definition.handler(
      makeCtx(player.id, false, isOwnerRequest(request)), args);
    if (name === "refreshWorld") clearTileAnswers();
    return actionJson(request, name, args, definition.response.parse(result), cookie, tileGeneration);
  } catch (error) {
    // Includes a handler result that fails its own response schema: that
    // is our bug, reported as a 500 (and logged), never blamed on the
    // client as a 400.
    const message = error instanceof ZodError
      ? `The ${name} answer did not match its contract.`
      : error instanceof Error ? error.message : "The city did not answer.";
    console.error(`[action ${name}] ${error instanceof Error ? error.message : message}`);
    return json({ error: message }, 500, cookie);
  }
}

// ---------------------------------------------------------------------------
// Static game files. The bundle is a few megabytes of city, so text assets
// are gzipped once and kept in memory; hashed assets cache forever, the
// HTML shell never does.

const gzipCache = new Map<string, Uint8Array>();

function serveStatic(request: Request, pathname: string): Response {
  const wanted = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const file = normalize(join(distDir, wanted));
  const inside = file === distDir || file.startsWith(distDir + sep);
  const target =
    inside && existsSync(file) && statSync(file).isFile()
      ? file
      : join(distDir, "index.html");
  if (!existsSync(target)) {
    return new Response("The game client has not been built yet. Run: bun run build\n", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  const ext = target.slice(target.lastIndexOf(".")).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";
  const isHtml = ext === ".html";
  const headers: Record<string, string> = {
    "content-type": type,
    "cache-control": isHtml ? "no-cache" : "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
  };
  const compressible = [".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".map", ".txt"].includes(ext);
  if (compressible && (request.headers.get("accept-encoding") ?? "").includes("gzip")) {
    const held = isHtml ? undefined : gzipCache.get(target);
    const gz = held ?? Bun.gzipSync(readFileSync(target));
    if (!isHtml && !held) gzipCache.set(target, gz);
    return new Response(gz, { headers: { ...headers, "content-encoding": "gzip" } });
  }
  return new Response(readFileSync(target), { headers });
}

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  // A manual area re-pull can take minutes when OpenStreetMap is slow; the
  // action carries its own deadline, so the socket must not cut it first.
  idleTimeout: 255,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/healthz" || url.pathname === "/health") {
      return json({ ok: true, game: "Real World: New York City" });
    }
    if (url.pathname === "/actions") {
      if (request.method !== "POST") return json({ error: "POST only." }, 405);
      return handleAction(request);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "Not found." }, 404);
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return json({ error: "Bad path." }, 400);
    }
    if (pathname.includes("\0")) return json({ error: "Bad path." }, 400);
    return serveStatic(request, pathname);
  },
});

startDailyRefresh();
console.log(`Real World: New York City listening on http://0.0.0.0:${server.port}`);
