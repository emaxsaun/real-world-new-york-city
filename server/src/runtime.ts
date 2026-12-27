// The small standalone runtime the game actions run on.
//
// Typed actions, a database handle, and refresh bookkeeping: ordinary
// code in the repo, so the same actions run on any host that can run Bun.
// Nothing game-specific lives in this file.

import { eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import * as schema from "./schema";

export { z };

/** What an action handler is given: the database, which anonymous browser
 * player is asking, and whether the call came from inside the server
 * (the daily scheduler) rather than from the public internet. */
export interface Ctx {
  db<T extends Record<string, unknown>>(): BunSQLiteDatabase<T>;
  /** Anonymous per-browser player id from an HttpOnly cookie. Progress and
   * landmark discoveries are keyed by it, so two visitors to the public
   * URL never share (or reset) each other's game. */
  playerId: string;
  /** True only for in-process callers such as the daily map refresh. */
  internal: boolean;
  /** The owner, proven by the REPORT_EXPORT_TOKEN header check in
   * index.ts. Gates the place-report CSV export and nothing else;
   * absent or false for every ordinary player. */
  viewer?: { isOwner: boolean };
  /** The client invalidates its own queries after each mutation, so this
   * is a deliberate no-op kept as an action-side hook. */
  invalidateQueries(): void;
}

export interface ActionDefinition<Req, Res> {
  description: string;
  request: z.ZodType<Req>;
  response: z.ZodType<Res>;
  handler: (ctx: Ctx, args: Req) => Promise<Res>;
}

export function defineAction<Req, Res>(
  definition: ActionDefinition<Req, Res>,
): ActionDefinition<Req, Res> {
  return definition;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionsModule = Record<string, ActionDefinition<any, any>>;

// ---------------------------------------------------------------------------
// Refresh bookkeeping: when the map data was last pulled, and whether the
// last pull worked. One row per refresh job, shown in the game's info panel.

export const refreshStatusSchema = z.object({
  label: z.string(),
  lastAttemptAt: z.string().nullable(),
  lastSuccessAt: z.string().nullable(),
  lastError: z.string().nullable(),
  running: z.boolean(),
});
export type RefreshStatus = z.infer<typeof refreshStatusSchema>;

const running = new Set<string>();

export async function refreshStatus(ctx: Ctx, id: string): Promise<RefreshStatus> {
  const db = ctx.db<typeof schema>();
  const [row] = await db
    .select()
    .from(schema.refreshState)
    .where(eq(schema.refreshState.id, id));
  return {
    label: row?.label ?? "the map data",
    lastAttemptAt: row?.lastAttemptAt?.toISOString() ?? null,
    lastSuccessAt: row?.lastSuccessAt?.toISOString() ?? null,
    lastError: row?.lastError ?? null,
    running: running.has(id),
  };
}

async function recordRefresh(
  ctx: Ctx,
  id: string,
  label: string,
  patch: { lastAttemptAt?: Date; lastSuccessAt?: Date | null; lastError?: string | null },
) {
  const db = ctx.db<typeof schema>();
  const [row] = await db
    .select()
    .from(schema.refreshState)
    .where(eq(schema.refreshState.id, id));
  const next = {
    id,
    label,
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

/** Run one bounded refresh: fetch with a deadline, refuse an empty answer,
 * save, and record the outcome either way. A failed pull leaves the stored
 * city exactly as it was. Only one refresh of a given job runs at a time,
 * so the daily scheduler and a player's manual re-pull can never pull
 * OpenStreetMap in parallel. */
export async function refreshData<T>(
  ctx: Ctx,
  id: string,
  opts: {
    label: string;
    timeoutMs: number;
    isEmpty: (data: T) => boolean;
    fetch: (signal: AbortSignal) => Promise<T>;
    save: (data: T) => Promise<void>;
  },
): Promise<RefreshStatus> {
  if (running.has(id)) {
    throw new Error(
      "A map-data refresh is already running. Your city is unchanged — try again in a minute.",
    );
  }
  running.add(id);
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error(`${opts.label} refresh timed out`)),
    opts.timeoutMs,
  );
  try {
    await recordRefresh(ctx, id, opts.label, { lastAttemptAt: new Date() });
    const data = await opts.fetch(controller.signal);
    if (opts.isEmpty(data)) throw new Error(`The source returned no data for ${opts.label}`);
    await opts.save(data);
    await recordRefresh(ctx, id, opts.label, {
      lastSuccessAt: new Date(),
      lastError: null,
    });
  } catch (error) {
    await recordRefresh(ctx, id, opts.label, {
      lastError: error instanceof Error ? error.message : String(error),
    }).catch(() => undefined);
    throw error;
  } finally {
    clearTimeout(timer);
    running.delete(id);
  }
  return refreshStatus(ctx, id);
}
