// Typed action client. Types come straight from `server/src/actions.ts` —
// no codegen. Each call POSTs `{action, args}` to `/actions` on this same
// server and returns the typed response; a server error arrives as an
// Error carrying the server's own player-facing message.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (SQLite, file APIs, etc.).

import type { z } from "zod";
import type { Actions } from "../../server/src/actions";

export type ActionClient = {
  [K in keyof typeof Actions]: (
    args: z.infer<(typeof Actions)[K]["request"]>,
  ) => Promise<z.infer<(typeof Actions)[K]["response"]>>;
};

/** No request may hang forever: a hung getTile held the streamer's single
 * phone fetch slot (and a teleport's loading card) open for the whole
 * session. Deadlines sit just above the server's own (tile pull 90 s,
 * area re-pull 240 s). Hand-rolled with AbortController rather than
 * AbortSignal.timeout, which older Safari does not have — a missing
 * deadline API must never throw before the fetch itself. */
const DEADLINE_MS: Record<string, number> = {
  getTile: 100_000, getWorld: 100_000, refreshWorld: 250_000, getBuilding: 30_000, geocode: 25_000, getRideQuote: 35_000,
};

async function call(action: string, args: unknown): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); },
    DEADLINE_MS[action] ?? 20_000);
  // The deadline covers the BODY, not just the headers (Manus round
  // 3): clearing the timer when fetch() resolved left response.json()
  // unbounded, so a stalled body held a tile slot or a loading card
  // for the whole session.
  let response: Response;
  let data: { error?: string } | null;
  try {
    response = await fetch("/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args }),
      signal: controller.signal,
    });
    data = (await response.json().catch((error: unknown) => {
      if (timedOut) throw error;
      return null;
    })) as { error?: string } | null;
  } catch (error) {
    if (timedOut) throw new Error("The city took too long to answer. Try again in a minute.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw new Error(data?.error ?? "The city did not answer. Try again in a minute.");
  }
  return data;
}

export const api = new Proxy({} as ActionClient, {
  get: (_target, action) =>
    typeof action === "string" ? (args: unknown) => call(action, args) : undefined,
});

/** One progress save that survives a closing tab (fetch keepalive), or
 * null when the body is past the keepalive size limit and the caller
 * should send it the ordinary way. Same action endpoint and envelope
 * the typed client posts; the save queue decides when this may run, so
 * ordering is never this function's to break. */
export function saveProgressKeepalive(progress: unknown, epoch = 0): Promise<{ stale: boolean }> | null {
  const body = JSON.stringify({ action: "saveProgress", args: { progress, epoch } });
  if (body.length >= 60_000) return null;
  return fetch("/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).then(async (response) => {
    if (!response.ok) throw new Error(`save answered ${response.status}`);
    // A refused pre-reset save answers 200 with {stale:true}; ignoring
    // it left this tab believing it still owned the game (Manus).
    const data = await response.json().catch(() => null) as { stale?: boolean } | null;
    return { stale: !!data?.stale };
  });
}
