// Segment 5 — events, seasonal dressing and street life.
//
// The rule that runs through all of it: a thing stands only when
// its own record says it should. A permitted event or film shoot
// stands inside its permit window on the real date (the feed is
// today's; a picked date in July does not inherit today's parade),
// an Open Street stands on its approved days and hours inside its
// approved season, Dining Out tables stand under a live license
// (roadway setups only in their April–November season), and the
// Parks anchors — dog runs, skateparks, pools, playgrounds —
// fill and empty by the scene's own date and hour: outdoor pools
// in summer, playgrounds by day, nobody at 3 AM. Seasonal
// dressing is reversible and never Christmas-locked: wreaths and
// tree lights belong to the holiday weeks alone, spring gets
// planters and petals, summer shade, autumn leaves and pumpkins.
//
// Everything is capped for phones (segment5Caps) and stood from
// real recorded points; technique borrowed from the smooth
// reference games, never their assets.

export interface SceneMoment {
  year: number;
  month: number; // 1-12
  day: number;
  /** 0 = Monday .. 6 = Sunday. */
  weekday: number;
  /** Scene hour, 0-24. */
  hour: number;
}

export interface Segment5Caps {
  radiusM: number;
  anchors: number;
  figures: number;
  dining: number;
  filmShoots: number;
  openStreets: number;
}

/** Phone first: a handful of sites and figures, nearest spent. */
export function segment5Caps(phone: boolean): Segment5Caps {
  return phone
    ? { radiusM: 300, anchors: 4, figures: 26, dining: 5, filmShoots: 1, openStreets: 1 }
    : { radiusM: 420, anchors: 7, figures: 48, dining: 9, filmShoots: 2, openStreets: 2 };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The scene moment as a comparable local timestamp string, the
 * same shape Socrata permit windows arrive in. */
export function momentIso(m: SceneMoment): string {
  const hh = Math.floor(m.hour);
  const mm = Math.floor((m.hour - hh) * 60);
  return `${m.year}-${pad(m.month)}-${pad(m.day)}T${pad(hh)}:${pad(mm)}:00`;
}

/**
 * A permit stands only inside its own window, and only on the
 * real date: the events and film feeds describe today, so a
 * scene dressed for another date must not borrow today's
 * closure and call it that day's. The scene hour still rules —
 * scrub to midnight and the afternoon fair is gone.
 */
export function permitActiveAt(
  starts: string, ends: string, moment: SceneMoment, isRealDate: boolean,
): boolean {
  if (!isRealDate) return false;
  const now = momentIso(moment);
  return starts.slice(0, 19) <= now && ends.slice(0, 19) >= now;
}

export interface OpenStreetRecord {
  /** Approved weekdays, "mon,tue,wed" as DOT records them. */
  days: string | null;
  /** [open, close] "HH:MM" per weekday, Monday first; nulls off. */
  hours: ([string, string] | null)[];
  starts: string | null;
  ends: string | null;
}

const DAY_CODES = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/**
 * An Open Street is car-free only when DOT approved it to be:
 * inside the approved season (the dataset's last season ended
 * 2025-07-31, so nothing stands from it today — stale approvals
 * never pose as a current closure), on an approved weekday, and
 * inside that day's approved hours.
 */
export function openStreetActiveAt(
  record: OpenStreetRecord, moment: SceneMoment, isRealDate: boolean,
): boolean {
  if (!isRealDate) return false;
  const date = momentIso(moment).slice(0, 10);
  if (record.starts && date < record.starts.slice(0, 10)) return false;
  if (record.ends && date > record.ends.slice(0, 10)) return false;
  const code = DAY_CODES[moment.weekday] ?? "";
  const days = (record.days ?? "").toLowerCase();
  if (days && !days.split(/[,\s]+/).includes(code)) return false;
  const window = record.hours[moment.weekday];
  if (!window) return false;
  const [open, close] = window;
  const toHour = (t: string) => {
    const [h = 0, min = 0] = t.split(":").map(Number);
    return h + min / 60;
  };
  return moment.hour >= toHour(open) && moment.hour < toHour(close);
}

/**
 * Dining Out tables stand under a live license, at eating hours.
 * Roadway setups are seasonal (April through November, taken in
 * for winter); sidewalk setups stand year-round. An expired
 * license stands nothing, whatever the feed still lists.
 */
export function diningActiveAt(
  licenseType: string | null, expires: string | null, moment: SceneMoment,
): boolean {
  if (moment.hour < 10 || moment.hour >= 23) return false;
  if (expires && momentIso(moment).slice(0, 10) > expires.slice(0, 10)) return false;
  if (/roadway/i.test(licenseType ?? "") && (moment.month < 4 || moment.month > 11))
    return false;
  return true;
}

export type AnchorKind = "dog-run" | "skatepark" | "pool" | "playground";

export interface AnchorPlan {
  /** People at the anchor at this moment (0 = stands empty). */
  people: number;
  dogs: number;
  /** The place is in its season at all (outdoor pool in summer). */
  inSeason: boolean;
  label: string;
}

/** Outdoor pool season: late June to just after Labor Day. The
 * exact opening day moves year to year; the game claims the
 * season, not a date Parks never promised it. */
export function outdoorPoolInSeason(m: { month: number; day: number }): boolean {
  if (m.month === 7 || m.month === 8) return true;
  if (m.month === 6 && m.day >= 25) return true;
  if (m.month === 9 && m.day <= 7) return true;
  return false;
}

/**
 * Who is at a Parks anchor at this moment. Equipment stands all
 * year — a dog run is a dog run in January — but the crowd
 * follows the date and hour: swimmers only in season, families
 * at the playground by day, skaters into the evening, dog
 * owners at the morning and evening peaks. Closed hours stand
 * honestly empty.
 */
export function anchorPlan(
  kind: AnchorKind, detail: string | null, moment: SceneMoment,
): AnchorPlan {
  const h = moment.hour;
  const weekend = moment.weekday >= 5;
  switch (kind) {
    case "dog-run": {
      if (h < 6.5 || h >= 21) return { people: 0, dogs: 0, inSeason: true, label: "dog run, quiet" };
      const peak = (h >= 7 && h < 9.5) || (h >= 16.5 && h < 19.5);
      const people = peak ? 5 : weekend ? 4 : 3;
      return { people, dogs: people + 1, inSeason: true, label: "owners and dogs" };
    }
    case "skatepark": {
      if (h < 9 || h >= 21) return { people: 0, dogs: 0, inSeason: true, label: "skatepark, quiet" };
      const people = weekend ? 6 : h >= 15 ? 5 : 3;
      return { people, dogs: 0, inSeason: true, label: "skaters" };
    }
    case "pool": {
      const outdoor = !/indoor/i.test(detail ?? "");
      if (outdoor && !outdoorPoolInSeason(moment))
        return { people: 0, dogs: 0, inSeason: false, label: "outdoor pool, closed for the season" };
      if (h < 11 || h >= 19) return { people: 0, dogs: 0, inSeason: true, label: "pool, closed" };
      const people = outdoor ? (weekend ? 9 : 7) : 4;
      return { people, dogs: 0, inSeason: true, label: outdoor ? "swimmers" : "lap swimmers" };
    }
    case "playground": {
      if (h < 8 || h >= 19.5) return { people: 0, dogs: 0, inSeason: true, label: "playground, quiet" };
      const schoolHours = !weekend && h >= 8.5 && h < 14.5;
      const people = schoolHours ? 2 : weekend ? 8 : 6;
      return { people, dogs: 0, inSeason: true, label: "families" };
    }
  }
}

export type SeasonTheme = "spring" | "summer" | "autumn" | "winter" | "holiday";

/**
 * What each season dresses the street in. Holiday dressing —
 * wreaths, tree lights — belongs to the holiday weeks alone
 * (December into the first days of January, sceneDate.ts); no
 * other month borrows it, and every other season has its own
 * reversible dressing instead of a bare street or a stuck
 * Christmas.
 */
export function seasonalDressing(theme: SeasonTheme): readonly string[] {
  switch (theme) {
    case "spring": return ["petals", "flower-planters", "blossom-canopy"];
    case "summer": return ["shade-umbrellas", "banners", "green-canopy"];
    case "autumn": return ["leaf-litter", "pumpkins", "hay-bales", "autumn-canopy"];
    case "winter": return ["bare-canopy", "snow-when-it-snows"];
    case "holiday": return ["wreaths", "tree-lights", "bare-canopy", "snow-when-it-snows"];
  }
}

/** A performer's audience by the hour: a semicircle at lunch and
 * on weekends, a couple of listeners on a weekday morning, and
 * nobody is claimed for a corner at 3 AM (the performer is not
 * there either). */
export function performerAudience(hour: number, weekend: boolean): number {
  if (hour < 7 || hour >= 20.5) return 0;
  if (weekend && hour >= 10 && hour < 19) return 5;
  if (hour >= 11.5 && hour < 14.5) return 4;
  if (hour >= 16 && hour < 19.5) return 3;
  return 2;
}

/** Event crowd size by what the permit actually is: a parade or
 * fair fills its block, a plaza installation gathers a knot of
 * people, a curb-lane permit is a crew, not a crowd. */
export function eventCrowd(name: string, type: string, fullClosure: boolean): number {
  const text = `${type} ${name}`.toLowerCase();
  if (/parade|march|marathon/.test(text)) return 18;
  if (/street fair|festival|block party/.test(text)) return 16;
  if (/holiday|installation|plaza/.test(text)) return 8;
  return fullClosure ? 12 : 0;
}
