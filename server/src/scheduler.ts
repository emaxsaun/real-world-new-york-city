// The daily map refresh, in-process.
//
// The Muse Space had a platform cron job re-pull OpenStreetMap every day.
// Render cron jobs are separate services and cannot share this service's
// persistent disk, so the standalone game keeps its own clock instead: one
// long-running process owns the SQLite file, serves the city, and re-pulls
// the oldest stored tiles once a day. Unvisited tiles need no refresh —
// their first pull is always live.
//
// DAILY_REFRESH_HOUR is a New York hour (default 4, when OpenStreetMap is
// quiet and nobody is mid-drive). DAILY_REFRESH=off disables it entirely.

import { eq } from "drizzle-orm";
import { Actions } from "./actions";
import { db, makeCtx } from "./db";
import * as schema from "./schema";

const JOB = "world-daily";

function newYorkNow(): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
  };
}

function newYorkDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

async function record(patch: {
  lastAttemptAt?: Date;
  lastSuccessAt?: Date | null;
  lastError?: string | null;
}) {
  const [row] = await db
    .select()
    .from(schema.refreshState)
    .where(eq(schema.refreshState.id, JOB));
  const next = {
    id: JOB,
    label: "the daily map refresh",
    lastAttemptAt: patch.lastAttemptAt ?? row?.lastAttemptAt ?? null,
    lastSuccessAt:
      patch.lastSuccessAt !== undefined ? patch.lastSuccessAt : (row?.lastSuccessAt ?? null),
    lastError: patch.lastError !== undefined ? patch.lastError : (row?.lastError ?? null),
  };
  await db
    .insert(schema.refreshState)
    .values(next)
    .onConflictDoUpdate({ target: schema.refreshState.id, set: next });
}

let running = false;

async function maybeRefresh() {
  if (running) return;
  const hour = Number(process.env.DAILY_REFRESH_HOUR ?? 4);
  const now = newYorkNow();
  if (now.hour < hour) return;
  const [row] = await db
    .select()
    .from(schema.refreshState)
    .where(eq(schema.refreshState.id, JOB));
  if (row?.lastSuccessAt && newYorkDate(row.lastSuccessAt) === now.date) return;
  // A failed pull (or a manual re-pull holding the refresh lock) is retried
  // hourly, never hammered minute by minute.
  if (row?.lastAttemptAt && Date.now() - row.lastAttemptAt.getTime() < 3_600_000) return;

  running = true;
  try {
    await record({ lastAttemptAt: new Date() });
    const result = await Actions.refreshWorld.handler(makeCtx("system", true), {});
    await record({ lastSuccessAt: new Date(), lastError: null });
    console.log(
      `[daily refresh] checked ${result.checked} tiles, updated ${result.updated}, ` +
        `${result.skipped} already current` +
        (result.failures.length ? `; kept previous map for ${result.failures.length}` : ""),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await record({ lastError: message }).catch(() => undefined);
    console.error(`[daily refresh] ${message}`);
  } finally {
    running = false;
  }
}

export function startDailyRefresh() {
  if (process.env.DAILY_REFRESH === "off") {
    console.log("[daily refresh] disabled by DAILY_REFRESH=off");
    return;
  }
  // First check shortly after boot, so a brand-new deploy warms Times
  // Square and its neighbors without waiting for the first visitor, then
  // once a minute against the New York clock.
  setTimeout(() => void maybeRefresh().catch(() => undefined), 20_000);
  setInterval(() => void maybeRefresh().catch(() => undefined), 60_000);
}
