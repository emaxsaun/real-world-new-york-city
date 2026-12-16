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

async function call(action: string, args: unknown): Promise<unknown> {
  const response = await fetch("/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const data = (await response.json().catch(() => null)) as
    | { error?: string }
    | null;
  if (!response.ok) {
    throw new Error(data?.error ?? "The city did not answer. Try again in a minute.");
  }
  return data;
}

export const api = new Proxy({} as ActionClient, {
  get: (_target, action) =>
    typeof action === "string" ? (args: unknown) => call(action, args) : undefined,
});
