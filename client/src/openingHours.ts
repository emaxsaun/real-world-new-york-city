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
// unparseable) hours keep realistic hours for their kind at the
// scene hour in every mode — the Dusk preset and a manual 6:42 PM
// must agree, or a school is open by switcher and locked by clock
// (2026-12-26) — so a bank is not open at 3 AM just because
// nobody mapped its hours. Every displayed time is 12-hour AM/PM.

/** Scene clock per fixed mode, in hours. Day 3:30 PM: TKTS, retail,
 * museums, banks and offices are open, lunch-split kitchens are the
 * honest exception. Dusk 6:42 PM: dinner, bars, theatres and TKTS are
 * open, banks and museums have closed. Live uses the real clock. */
export const MODE_SCENE_HOUR = { day: 15.5, dusk: 18.7 } as const;

/** The fixed modes live on a weekday, not on whatever today is: Day
 * was 3:30 PM on a Sunday, so Jeffrey's Manhattan Eyeland (Mon-Fri
 * 1:30-6:30 PM) wore a shutter in the mode named Day and the player
 * rightly asked why (2026-12-20). Opening hours themselves are
 * judged across the whole week (typicalDayState below — one hidden
 * weekday was the next version of the same bug); this weekday is
 * what the scene clock carries for everything else, while Live
 * keeps the real day, Sunday closures and all. */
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
 * moment; Day/Dusk are their fixed hour on a typical day, never a
 * holiday, with the real month kept so seasonal hours still know
 * what time of year it is. The day of the month is the 15th, not
 * today: opening the game on December 25 should not shutter the
 * whole city in the mode named Day because a mapper wrote
 * "Dec 25 off" — that closure is Live's to honor. */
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
    day: 15,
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

function parseTime(hour: string, minute: string, meridiem?: string): number {
  // One minute digit is a truncated or mistyped tens digit, never a
  // ones digit: the tile recipe used to cut every trait at 64
  // characters, so French Roast's "Su 08:00-22:00" arrived as
  // "22:0" and displayed exactly that (2026-12-21). "22:0" is
  // 10 PM and "22:3" is 10:30 PM, in the parser and on screen.
  let h = Number(hour) + Number(minute.padEnd(2, "0")) / 60;
  if (meridiem) {
    const pm = /^p/i.test(meridiem);
    if (pm && h < 12) h += 12;
    if (!pm && h >= 12 && h < 13) h -= 12;
  }
  return h;
}

/** Mapper punctuation the spec does not allow but the city is full
 * of, normalized once for the parser and the display alike. A comma
 * after a time and before a day code starts a new rule, however it
 * was typed: "Mo-Fr 07:00-17:30, Sa-Su 07:00-14:30" (Zucker's, Le
 * Pain, Sushi & Co) parsed as one rule covering every day with both
 * intervals, so Saturday stayed open to the weekday close. A comma
 * inside a day list ("Mo,We-Fr") or between a day's own intervals
 * ("11:30-15:00,17:00-21:00") is left alone — only a time, "off" or
 * "closed" before the comma can end a rule. */
function normalizeRules(text: string): string {
  return text.replace(
    /(\d:\d{1,2}(?:\s*(?:am|pm))?|\b(?:off|closed))\s*,\s*((?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)/gi,
    "$1; $2");
}

/** Mapped OSM hours as a person reads them: day codes spelled out,
 * every time 12-hour. "Mo,We-Sa 15:00-20:00; Tu 14:00-20:00;
 * Su 15:00-19:00" -> "Mon, Wed-Sat 3-8 PM; Tue 2-8 PM; Sun 3-7 PM".
 * No raw 24-hour time survives this, whatever shape it arrived in:
 * truncated minutes, mapped am/pm, open-ended starts, a "||"
 * fallback alternative (the first schedule is the one on the door),
 * nth-weekday selectors and zero-padded dates all read as words. */
export function formatOpeningHours(raw: string): string {
  let text = normalizeRules((raw.split("||")[0] ?? raw).replace(/"([^"]*)"/g, "$1").trim());
  if (/^24\/7$/i.test(text)) return "Open 24 hours";
  // Intervals first, held as tokens so the standalone-time pass below
  // cannot re-convert an interval's start ("9:30 AM AM-5 PM").
  const held: string[] = [];
  const hold = (value: string) => `\u0001${held.push(value) - 1}\u0002`;
  text = text.replace(/(\d{1,2}):(\d{1,2})(?:\s*(am|pm))?\s*-\s*(\d{1,2}):(\d{1,2})(?:\s*(am|pm))?/gi,
    (_m, ah: string, am: string, ap: string | undefined, bh: string, bm: string, bp: string | undefined) =>
      hold(formatInterval12(parseTime(ah, am, ap), parseTime(bh, bm, bp ?? ap))));
  text = text.replace(/\b(\d{1,2}):(\d{1,2})(?:\s*(am|pm))?\+/gi,
    (_m, h: string, m: string, p: string | undefined) => hold(`from ${formatClock12(parseTime(h, m, p))}`));
  text = text.replace(/\b(\d{1,2}):(\d{1,2})(?:\s*(am|pm))?\b/gi,
    (_m, h: string, m: string, p: string | undefined) => formatClock12(parseTime(h, m, p)));
  text = text.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => held[Number(i)] ?? "");
  for (let i = 0; i < DAY_CODES.length; i++) {
    text = text.replace(new RegExp(`\\b${DAY_CODES[i]}\\b`, "g"), DAY_NAMES[i] as string);
  }
  // "Nov Th[4] off" is Thanksgiving, not a bracket on a door sign.
  text = text.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\[(-?\d)\]/g,
    (_m, day: string, n: string) =>
      `${n === "-1" ? "last" : n === "1" ? "1st" : n === "2" ? "2nd" : n === "3" ? "3rd" : `${n}th`} ${day}`);
  text = text.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+0(\d)\b/g, "$1 $2");
  text = text.replace(/\bPH\b/g, "Holidays").replace(/\bSH\b/g, "School holidays");
  text = text.replace(/\boff\b/gi, "closed").replace(/\b24\/7\b/g, "open 24 hours");
  // '24/7 open "Store"' already said it once.
  text = text.replace(/\bopen 24 hours open\b/g, "open 24 hours");
  return text.replace(/\s+/g, " ").replace(/\s*;\s*/g, "; ").replace(/\s*,\s*/g, ", ").trim();
}

/** Evaluate mapped OSM opening_hours at a scene clock. Conservative:
 * anything not understood is "unknown", never invented as closed —
 * the caller decides what unknown means per mode. Later rules override
 * earlier ones, as in the OSM spec ("Mo-Fr 9-17; We off" closes
 * Wednesday). Date-specific rules ("Dec 25 off") apply only on that
 * date; seasonal month rules close the place out of season; holiday
 * rules apply only on a holiday. */
export function evaluateOpeningHours(raw: string, clock: OpeningClock): OpeningState {
  // A "||" fallback speaks only when the first schedule cannot:
  // '24/7 open "Store" || 24/7 open "Pharmacy"' is one open store,
  // not two schedules arguing.
  const [primary, ...fallbacks] = raw.split("||");
  if (fallbacks.length) {
    const state = evaluateOpeningHours(primary ?? raw, clock);
    return state !== "unknown" ? state : evaluateOpeningHours(fallbacks.join("||"), clock);
  }
  const text = normalizeRules(raw.replace(/"[^"]*"/g, " ").trim());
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
          if (/\d{1,2}:\d{1,2}|\boff\b|\bclosed\b/i.test(rule)) seasonalClosed = true;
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
    for (const m of rule.matchAll(/(\d{1,2}):(\d{1,2})\s*(am|pm)?\s*-\s*(\d{1,2}):(\d{1,2})\s*(am|pm)?/gi)) {
      let a = parseTime(m[1] as string, m[2] as string, m[3]);
      let b = parseTime(m[4] as string, m[5] as string, m[6] ?? m[3]);
      if (b === 0) b = 24; // "-00:00" is midnight at the end of the day
      if (a === b) { a = 0; b = 24; } // "00:00-00:00" is all day
      intervals.push([a, b]);
    }
    for (const _m of rule.matchAll(/\b(sunrise|dawn)\s*-\s*(sunset|dusk)\b/gi)) {
      intervals.push([7, 19]); // a park's honest approximation
    }
    for (const m of rule.matchAll(/(?:^|[\s,])(\d{1,2}):(\d{1,2})\s*(am|pm)?\+/gi)) {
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

/** Day and Dusk have no weekday, whatever the code calls them
 * internally — the pill says "Day, 3:30 PM", never Wednesday — so
 * judging them on one hidden weekday shuttered every place that
 * weekday happens to miss. French Roast is mapped "Mo-Tu
 * 09:00-22:00; Fr 09:00-23:00; Sa 08:00-23:00; Su 08:00-22:00"
 * (OSM, read 2026-12-21: Wednesday and Thursday simply absent),
 * and the player found a restaurant open five days a week closed
 * at 3:30 PM in Day and rightly asked why. It is a class, not a
 * place: museums closed one weekday, restaurants closed Monday
 * and Tuesday, salons closed Sunday and Monday, a mapper's missing
 * day anywhere in the city. A typical day is therefore judged by
 * the hour across the week: open when the mapped hours are open at
 * that hour on at least three days. The hour still decides — a
 * dinner-only kitchen is closed at 3:30 PM, a bank is closed at
 * 6:42 PM, a lunch-split kitchen keeps its afternoon gap, a
 * weekend-only place stays closed, a museum's two late nights do
 * not make every dusk a Friday — and Live and an exact chosen time
 * keep the real weekday, closures and all. */
export function typicalDayState(raw: string, clock: OpeningClock): OpeningState {
  let openDays = 0;
  let known = false;
  for (let weekday = 0; weekday < 7; weekday++) {
    const state = evaluateOpeningHours(raw, { ...clock, weekday });
    if (state === "open") openDays++;
    if (state !== "unknown") known = true;
  }
  if (!known) return "unknown";
  return openDays >= 3 ? "open" : "closed";
}

/** Realistic hours by kind when nothing is mapped, judged at the
 * scene hour in every mode (Day/Dusk on their typical weekday, so
 * the preset and a manual clock at the same hour agree).
 * [open, close] in hours (close may pass 24 for after midnight),
 * plus the weekdays it applies to (0 = Mon). */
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
  comedy_club: { span: [16, 26] },
  arts_centre: { span: [10, 20] }, ticket_office: { span: [10, 20] },
  fitness_centre: { span: [5, 23] }, laundry: { span: [7, 22] },
  hairdresser: { span: [9, 19] }, beauty_salon: { span: [9, 19] },
  nail_salon: { span: [9, 19] }, massage: { span: [10, 21] },
  dentist: { span: [8, 18], days: [0, 1, 2, 3, 4] },
  clinic: { span: [8, 18], days: [0, 1, 2, 3, 4, 5] },
  veterinary: { span: [8, 20] },
  school: { span: [7.5, 16], days: [0, 1, 2, 3, 4] },
  kindergarten: { span: [7.5, 16], days: [0, 1, 2, 3, 4] },
  college: { span: [7, 22], days: [0, 1, 2, 3, 4, 5] },
  university: { span: [7, 22], days: [0, 1, 2, 3, 4, 5] },
  office: { span: [9, 18], days: [0, 1, 2, 3, 4] },
  townhall: { span: [9, 17], days: [0, 1, 2, 3, 4] },
  mall: { span: [10, 21] }, department_store: { span: [10, 21] },
  retail: { span: [10, 20] }, stadium: { span: [10, 23] },
  sports_centre: { span: [6, 23] }, gymnasium: { span: [6, 23] },
  warehouse: { span: [6, 22], days: [0, 1, 2, 3, 4, 5] },
  train_station: { span: [0, 24] },
  observatory: { span: [9, 24] }, attraction: { span: [9, 20] },
  aquarium: { span: [9, 17] }, zoo: { span: [9, 17] },
  planetarium: { span: [9, 17] },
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

/** State for a place with no usable mapped hours, at any scene clock. */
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
