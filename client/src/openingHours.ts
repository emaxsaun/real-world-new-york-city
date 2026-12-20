// Opening hours, as a pure module the offline suite can run: OSM
// opening_hours parsing, the Day/Dusk scene clocks, kind defaults for
// places with no mapped hours, and US 12-hour display.
//
// The 2026-12-19 TKTS screenshot is the bug report: TKTS is mapped
// "Mo,We-Sa 15:00-20:00; Tu 14:00-20:00; Su 15:00-19:00", Day was
// 12:36 PM so it was closed, Dusk open, Live (late evening) closed —
// a place a player can only break into in the mode named Day. Day is
// now mid-afternoon and Dusk early evening, so the fixed modes land
// inside ordinary retail, museum, bank and ticket-booth hours, while
// Live stays the real New York clock. Places with no mapped (or
// unparseable) hours are open in Day/Dusk — exploration is never
// blocked by missing data — and in Live they keep realistic hours for
// their kind, so a bank is not open at 3 AM just because nobody mapped
// its hours. Every displayed time is 12-hour AM/PM.

/** Scene clock per fixed mode, in hours. Day 3:30 PM: TKTS, retail,
 * museums, banks and offices are open, lunch-split kitchens are the
 * honest exception. Dusk 6:42 PM: dinner, bars, theatres and TKTS are
 * open, banks and museums have closed. Live uses the real clock. */
export const MODE_SCENE_HOUR = { day: 15.5, dusk: 18.7 } as const;

/** The fixed modes live on a weekday, not on whatever today is: Day
 * was 3:30 PM on a Sunday, so Jeffrey's Manhattan Eyeland (Mon-Fri
 * 1:30-6:30 PM) wore a shutter in the mode named Day and the player
 * rightly asked why (2026-12-20). Wednesday is the representative
 * weekday — TKTS, banks, museums and Mon-Fri shops all open — while
 * Live keeps the real day, Sunday closures and all. */
export const MODE_WEEKDAY = 2; // Wednesday, 0 = Monday

export type OpeningState = "open" | "closed" | "unknown";

export interface OpeningClock {
  /** Hour of day, 0-24 fractional. */
  hour: number;
  /** 0 = Monday .. 6 = Sunday. */
  weekday: number;
  month: number;
  day: number;
  holiday: boolean;
}

/** The clock opening hours are judged on: Live is the real New York
 * moment; Day/Dusk are their fixed hour on the representative
 * weekday, never a holiday, with the real month/day kept so seasonal
 * hours still know what time of year it is. */
export function sceneOpeningClock(
  mode: "day" | "dusk" | "live" | "custom",
  live: OpeningClock,
  customHour = 12,
): OpeningClock {
  if (mode === "live") return live;
  // An exact time is today at that time: real weekday, date and
  // holiday, only the hour chosen — Sunday closures stay Sunday's.
  if (mode === "custom") return { ...live, hour: ((customHour % 24) + 24) % 24 };
  return {
    hour: MODE_SCENE_HOUR[mode],
    weekday: MODE_WEEKDAY,
    month: live.month,
    day: live.day,
    holiday: false,
  };
}

const DAY_CODES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3:30 PM" from a fractional hour; 24 is midnight at day's end. */
export function formatClock12(hour: number): string {
  const total = ((Math.round(hour * 60) % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const minute = total % 60;
  const meridiem = h24 < 12 ? "AM" : "PM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return minute === 0 ? `${h12} ${meridiem}` : `${h12}:${String(minute).padStart(2, "0")} ${meridiem}`;
}

function formatInterval12(a: number, b: number): string {
  const start = formatClock12(a);
  const end = formatClock12(b);
  const startMeridiem = start.slice(-2);
  const endMeridiem = end.slice(-2);
  // Same meridiem: "3-8 PM", "3:30-8 PM" — the way a New Yorker reads it.
  if (startMeridiem === endMeridiem) return `${start.slice(0, -3)}-${end}`;
  return `${start}-${end}`;
}

/** Mapped OSM hours as a person reads them: day codes spelled out,
 * every time 12-hour. "Mo,We-Sa 15:00-20:00; Tu 14:00-20:00;
 * Su 15:00-19:00" -> "Mon, Wed-Sat 3-8 PM; Tue 2-8 PM; Sun 3-7 PM". */
export function formatOpeningHours(raw: string): string {
  let text = raw.replace(/"([^"]*)"/g, "$1").trim();
  if (/^24\/7$/i.test(text)) return "Open 24 hours";
  // Intervals first, held as tokens so the standalone-time pass below
  // cannot re-convert an interval's start ("9:30 AM AM-5 PM").
  const held: string[] = [];
  const hold = (value: string) => `\u0001${held.push(value) - 1}\u0002`;
  text = text.replace(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g,
    (_m, ah: string, am: string, bh: string, bm: string) =>
      hold(formatInterval12(Number(ah) + Number(am) / 60, Number(bh) + Number(bm) / 60)));
  text = text.replace(/\b(\d{1,2}):(\d{2})\+/g,
    (_m, h: string, m: string) => hold(`from ${formatClock12(Number(h) + Number(m) / 60)}`));
  text = text.replace(/\b(\d{1,2}):(\d{2})\b/g,
    (_m, h: string, m: string) => formatClock12(Number(h) + Number(m) / 60));
  text = text.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => held[Number(i)] ?? "");
  for (let i = 0; i < DAY_CODES.length; i++) {
    text = text.replace(new RegExp(`\\b${DAY_CODES[i]}\\b`, "g"), DAY_NAMES[i] as string);
  }
  text = text.replace(/\bPH\b/g, "Holidays").replace(/\bSH\b/g, "School holidays");
  text = text.replace(/\boff\b/gi, "closed").replace(/\b24\/7\b/g, "open 24 hours");
  return text.replace(/\s+/g, " ").replace(/\s*;\s*/g, "; ").replace(/\s*,\s*/g, ", ").trim();
}

function parseTime(hour: string, minute: string, meridiem?: string): number {
  let h = Number(hour) + Number(minute) / 60;
  if (meridiem) {
    const pm = /^p/i.test(meridiem);
    if (pm && h < 12) h += 12;
    if (!pm && h >= 12 && h < 13) h -= 12;
  }
  return h;
}

/** Evaluate mapped OSM opening_hours at a scene clock. Conservative:
 * anything not understood is "unknown", never invented as closed —
 * the caller decides what unknown means per mode. Later rules override
 * earlier ones, as in the OSM spec ("Mo-Fr 9-17; We off" closes
 * Wednesday). Date-specific rules ("Dec 25 off") apply only on that
 * date; seasonal month rules close the place out of season; holiday
 * rules apply only on a holiday. */
export function evaluateOpeningHours(raw: string, clock: OpeningClock): OpeningState {
  const text = raw.replace(/"[^"]*"/g, " ").trim();
  if (!text) return "unknown";
  if (/^24\/7$/i.test(text)) return "open";
  const today = ((clock.weekday % 7) + 7) % 7;
  const prev = (today + 6) % 7;
  let parsed = false;
  let open = false;
  let seasonalClosed = false;
  for (const rule0 of text.split(";")) {
    const rule = rule0.trim();
    if (!rule) continue;
    // Nth-weekday selectors ("Su[1]") and week numbers are beyond this
    // parser: skip the rule rather than closing every Sunday.
    if (/\[\d/.test(rule) || /\bweek\b/i.test(rule)) continue;
    const isPH = /\bPH\b/.test(rule);
    if (/\bSH\b/.test(rule)) continue; // school holidays: unknown, not closed
    if (isPH && !clock.holiday) continue; // holiday rule on an ordinary day
    // Month / date selector.
    const monthHit = rule.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*-\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?(?:\s+(\d{1,2}))?(?:\s*-\s*(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+)?(\d{1,2}))?\b/);
    if (monthHit && !/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/.test(rule.slice(0, monthHit.index))) {
      const aMonth = MONTHS.indexOf(monthHit[1] as string) + 1;
      const aDay = monthHit[3] ? Number(monthHit[3]) : null;
      const bMonth = monthHit[4] ? MONTHS.indexOf(monthHit[4]) + 1
        : monthHit[2] ? MONTHS.indexOf(monthHit[2]) + 1 : aMonth;
      const bDay = monthHit[5] ? Number(monthHit[5]) : null;
      if (aDay != null && bDay == null && !monthHit[4]) {
        // One date ("Dec 25 off"): only that date.
        if (!(clock.month === aMonth && clock.day === aDay)) continue;
      } else if (aDay != null && bDay != null) {
        const start = aMonth * 100 + aDay;
        const end = bMonth * 100 + bDay;
        const now = clock.month * 100 + clock.day;
        const inside = start <= end ? now >= start && now <= end : now >= start || now <= end;
        if (!inside) continue;
      } else {
        // Month range ("Jun-Aug ..."): out of season is closed, but
        // only if this rule would otherwise have spoken.
        const inside = aMonth <= bMonth
          ? clock.month >= aMonth && clock.month <= bMonth
          : clock.month >= aMonth || clock.month <= bMonth;
        if (!inside) {
          if (/\d{1,2}:\d{2}|\boff\b|\bclosed\b/i.test(rule)) seasonalClosed = true;
          continue;
        }
      }
    }
    const days = new Set<number>();
    let hasDays = false;
    for (const m of rule.matchAll(/\b(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?\b/g)) {
      hasDays = true;
      const a = DAY_CODES.indexOf(m[1] as string);
      const b = m[2] ? DAY_CODES.indexOf(m[2]) : a;
      for (let d = a; ; d = (d + 1) % 7) { days.add(d); if (d === b) break; }
    }
    const off = /\b(off|closed)\b/i.test(rule);
    const intervals: [number, number][] = [];
    if (/\b24\/7\b/.test(rule)) intervals.push([0, 24]);
    for (const m of rule.matchAll(/(\d{1,2}):(\d{2})\s*(am|pm)?\s*-\s*(\d{1,2}):(\d{2})\s*(am|pm)?/gi)) {
      let a = parseTime(m[1] as string, m[2] as string, m[3]);
      let b = parseTime(m[4] as string, m[5] as string, m[6] ?? m[3]);
      if (b === 0) b = 24; // "-00:00" is midnight at the end of the day
      if (a === b) { a = 0; b = 24; } // "00:00-00:00" is all day
      intervals.push([a, b]);
    }
    for (const _m of rule.matchAll(/\b(sunrise|dawn)\s*-\s*(sunset|dusk)\b/gi)) {
      intervals.push([7, 19]); // a park's honest approximation
    }
    for (const m of rule.matchAll(/(?:^|[\s,])(\d{1,2}):(\d{2})\s*(am|pm)?\+/gi)) {
      intervals.push([parseTime(m[1] as string, m[2] as string, m[3]), 24]);
    }
    if (!off && !intervals.length) continue;
    parsed = true;
    const coversToday = !hasDays || days.has(today);
    const coversPrev = !hasDays || days.has(prev);
    if (off && coversToday) open = false;
    for (const [a, b] of intervals) {
      if (b > a) {
        if (coversToday && clock.hour >= a && clock.hour < b) open = true;
      } else {
        // Overnight: tonight's opening, or last night's still running.
        if (coversToday && clock.hour >= a) open = true;
        if (coversPrev && clock.hour < b) open = true;
      }
    }
  }
  if (open) return "open";
  if (parsed || seasonalClosed) return "closed";
  return "unknown";
}

/** Realistic hours by kind for Live mode when nothing is mapped.
 * [open, close] in hours (close may pass 24 for after midnight),
 * plus the weekdays it applies to (0 = Mon). Day/Dusk never use
 * these: unknown is open there. */
const DEFAULT_HOURS: Record<string, { span: [number, number]; days?: number[] }> = {
  hotel: { span: [0, 24] }, hostel: { span: [0, 24] },
  hospital: { span: [0, 24] }, police: { span: [0, 24] },
  fire_station: { span: [0, 24] }, station: { span: [0, 24] },
  parking_garage: { span: [0, 24] }, fuel: { span: [0, 24] },
  convenience: { span: [6, 24] }, deli: { span: [6, 23] },
  supermarket: { span: [7, 23] }, marketplace: { span: [8, 20] },
  pharmacy: { span: [8, 22] }, bakery: { span: [7, 18] },
  cafe: { span: [7, 19] }, restaurant: { span: [11, 22] },
  fast_food: { span: [7, 23] }, food_court: { span: [10, 21] },
  bar: { span: [12, 26] }, pub: { span: [12, 26] },
  nightclub: { span: [22, 28] }, alcohol: { span: [10, 21] },
  ice_cream: { span: [12, 22] }, confectionery: { span: [10, 20] },
  bank: { span: [9, 17], days: [0, 1, 2, 3, 4] },
  post_office: { span: [9, 17], days: [0, 1, 2, 3, 4, 5] },
  library: { span: [10, 18], days: [0, 1, 2, 3, 4, 5] },
  museum: { span: [10, 17.5] }, gallery: { span: [10, 18] },
  theatre: { span: [12, 23] }, cinema: { span: [12, 23] },
  arts_centre: { span: [10, 20] }, ticket_office: { span: [10, 20] },
  fitness_centre: { span: [5, 23] }, laundry: { span: [7, 22] },
  hairdresser: { span: [9, 19] }, beauty_salon: { span: [9, 19] },
  nail_salon: { span: [9, 19] }, massage: { span: [10, 21] },
  dentist: { span: [8, 18], days: [0, 1, 2, 3, 4] },
  clinic: { span: [8, 18], days: [0, 1, 2, 3, 4, 5] },
  veterinary: { span: [8, 20] },
  school: { span: [7.5, 16], days: [0, 1, 2, 3, 4] },
  office: { span: [9, 18], days: [0, 1, 2, 3, 4] },
  public_building: { span: [9, 17], days: [0, 1, 2, 3, 4] },
  courthouse: { span: [9, 17], days: [0, 1, 2, 3, 4] },
  place_of_worship: { span: [7, 20] }, community_centre: { span: [9, 21] },
  car_repair: { span: [8, 18], days: [0, 1, 2, 3, 4, 5] },
  car_dealership: { span: [9, 20] }, repair: { span: [9, 18] },
  hardware: { span: [8, 20] }, florist: { span: [9, 19] },
  jewelry: { span: [10, 18] }, optician: { span: [10, 19] },
  photo_studio: { span: [9, 20] }, copyshop: { span: [9, 20] },
  amusement_arcade: { span: [12, 23] }, funeral: { span: [9, 17] },
  butcher: { span: [9, 20] }, seafood: { span: [9, 20] },
  health_food: { span: [9, 20] },
};
const GENERIC_DEFAULT: { span: [number, number]; days?: number[] } = { span: [10, 20] };

export function defaultHoursForKind(kind: string): { span: [number, number]; days?: number[]; label: string } {
  const found = DEFAULT_HOURS[kind] ?? GENERIC_DEFAULT;
  const [a, b] = found.span;
  const daysLabel = !found.days ? ""
    : found.days.length === 5 && found.days[4] === 4 ? "Mon-Fri "
    : found.days.length === 6 && found.days[5] === 5 ? "Mon-Sat "
    : `${found.days.map((d) => DAY_NAMES[d]).join(", ")} `;
  const label = a === 0 && b === 24 ? "open 24 hours"
    : `typical hours ${daysLabel}${formatInterval12(a, b % 24 === 0 && b > 0 ? 24 : b % 24)}`;
  return { ...found, label };
}

/** Live-mode state for a place with no usable mapped hours. */
export function defaultHoursState(kind: string, clock: OpeningClock): { state: "open" | "closed"; label: string } {
  const { span, days, label } = defaultHoursForKind(kind);
  const [a, b] = span;
  const today = ((clock.weekday % 7) + 7) % 7;
  const prev = (today + 6) % 7;
  const covers = (d: number) => !days || days.includes(d);
  let open = false;
  if (b <= 24) {
    open = covers(today) && clock.hour >= a && clock.hour < b;
  } else {
    open = (covers(today) && clock.hour >= a) || (covers(prev) && clock.hour < b - 24);
  }
  return { state: open ? "open" : "closed", label };
}
