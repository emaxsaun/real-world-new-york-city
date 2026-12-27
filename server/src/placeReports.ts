// Player place reports (accuracy Phase 4, 2026-12-26): the
// feedback loop that lets a player say "this place looks wrong"
// where they stand, instead of the owner finding mismatches one
// playtest at a time. Pure logic shared by the server actions
// (validation, rate limits, CSV export), the client form
// (categories, wording limits) and the offline audit (reports
// fold into the ranked worklist). No personal data is recorded:
// no name, no account, no device — the place, what the game
// resolved it to and why, where the player stood in game
// metres, and an optional short note.

export const REPORT_CATEGORIES = [
  { id: "wrong_kind", label: "Wrong kind of place" },
  { id: "door", label: "Door or entrance problem" },
  { id: "looks_wrong", label: "Building looks wrong" },
  { id: "name_hours", label: "Name or hours look wrong" },
  { id: "other", label: "Something else" },
] as const;

export type ReportCategory = typeof REPORT_CATEGORIES[number]["id"];

export const REPORT_LIMITS = {
  placeId: 80,
  placeName: 160,
  kind: 60,
  archetype: 60,
  reason: 300,
  reasons: 8,
  note: 280,
  /** Game-metre bounds of the mapped region, with margin. */
  coord: 45000,
} as const;

/** Rate limits, enforced from stored rows (no identity kept):
 * a place can be reported a few times an hour, the whole city
 * has a generous hourly ceiling, and the same words about the
 * same place inside ten minutes count once. A family playtest
 * never meets these; a script does. */
export const REPORT_RATE = {
  perPlacePerHour: 6,
  globalPerHour: 180,
  duplicateWindowMs: 10 * 60_000,
  hourMs: 60 * 60_000,
} as const;

export interface PlaceReportInput {
  placeId: string;
  placeName: string;
  kind: string;
  archetype: string;
  reasons: string[];
  category: ReportCategory;
  note: string | null;
  playerX: number;
  playerZ: number;
  placeX: number | null;
  placeZ: number | null;
}

export interface StoredPlaceReport extends PlaceReportInput {
  id: number;
  createdAt: number;
}

/** One line, no control characters, capped — a note is a short
 * human sentence, never a payload. */
export function sanitizeReportText(
  value: string | null | undefined, max: number,
): string {
  return (value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function sanitizeReport(
  input: PlaceReportInput,
): PlaceReportInput {
  return {
    placeId: sanitizeReportText(input.placeId, REPORT_LIMITS.placeId),
    placeName: sanitizeReportText(input.placeName, REPORT_LIMITS.placeName),
    kind: sanitizeReportText(input.kind, REPORT_LIMITS.kind),
    archetype: sanitizeReportText(input.archetype, REPORT_LIMITS.archetype),
    reasons: input.reasons.slice(0, REPORT_LIMITS.reasons)
      .map((r) => sanitizeReportText(r, REPORT_LIMITS.reason))
      .filter(Boolean),
    category: input.category,
    note: sanitizeReportText(input.note, REPORT_LIMITS.note) || null,
    playerX: Math.round(input.playerX * 10) / 10,
    playerZ: Math.round(input.playerZ * 10) / 10,
    placeX: input.placeX == null ? null
      : Math.round(input.placeX * 10) / 10,
    placeZ: input.placeZ == null ? null
      : Math.round(input.placeZ * 10) / 10,
  };
}

export type ReportDecision =
  | { ok: true }
  | { ok: false; reason: "duplicate" | "place_rate" | "global_rate";
      message: string };

/** Decide from recent stored rows. `recent` is every report in
 * the last hour (the action queries it; tests hand it in). */
export function reportDecision(
  candidate: PlaceReportInput,
  recent: readonly Pick<StoredPlaceReport,
    "placeId" | "category" | "note" | "createdAt">[],
  now: number,
): ReportDecision {
  const duplicate = recent.some((r) =>
    r.placeId === candidate.placeId &&
    r.category === candidate.category &&
    (r.note ?? null) === (candidate.note ?? null) &&
    now - r.createdAt < REPORT_RATE.duplicateWindowMs);
  if (duplicate) {
    return {
      ok: false, reason: "duplicate",
      message: "Thanks — that exact report is already in. " +
        "One copy is enough for the fix list.",
    };
  }
  const forPlace = recent.filter((r) =>
    r.placeId === candidate.placeId &&
    now - r.createdAt < REPORT_RATE.hourMs).length;
  if (forPlace >= REPORT_RATE.perPlacePerHour) {
    return {
      ok: false, reason: "place_rate",
      message: "Thanks — this place already has several fresh " +
        "reports, so it is on the fix list. Try again later " +
        "if it still looks wrong.",
    };
  }
  const global = recent.filter((r) =>
    now - r.createdAt < REPORT_RATE.hourMs).length;
  if (global >= REPORT_RATE.globalPerHour) {
    return {
      ok: false, reason: "global_rate",
      message: "Thanks — lots of reports are coming in right " +
        "now. Please try again in a little while.",
    };
  }
  return { ok: true };
}

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text)
    ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Admin CSV export: one row per report, reasons joined. */
export function placeReportsCsv(
  reports: readonly StoredPlaceReport[],
): string {
  const header = [
    "id", "created_at", "place_id", "place_name", "kind",
    "archetype", "category", "note", "player_x", "player_z",
    "place_x", "place_z", "reasons",
  ];
  const lines = [header.join(",")];
  for (const r of reports) {
    lines.push([
      r.id, new Date(r.createdAt).toISOString(), r.placeId,
      r.placeName, r.kind, r.archetype, r.category, r.note,
      r.playerX, r.playerZ, r.placeX, r.placeZ,
      r.reasons.join(" | "),
    ].map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}
