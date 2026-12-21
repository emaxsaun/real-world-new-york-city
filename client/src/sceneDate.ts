// An exact date for the scene, under the exact time slider
// (2026-12-21: "time slider on left should be taller too / have
// more information like the dates stuff we want on bottom").
//
// What a date honestly controls today: the sun's real angle and day
// length for that date, the season the city is dressed in (foliage,
// holiday decorations, clothing), and opening hours on that real
// weekday, holiday closures included. The map stays today's New
// York and the live feeds stay live — a date is not a time machine
// for buildings, and no fireworks or parade is claimed here that
// the game does not draw. Seasonal sights worth travelling to are
// their own later slice; this is the clock they will hang from.

export interface SceneDate {
  year: number;
  month: number; // 1-12
  day: number;
}

/** "2026-12-25" to a real date, or null for anything else. */
export function parseSceneDate(raw: string | null | undefined): SceneDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw ?? "");
  if (!m) return null;
  const date = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  const check = new Date(Date.UTC(date.year, date.month - 1, date.day));
  return check.getUTCFullYear() === date.year &&
    check.getUTCMonth() === date.month - 1 && check.getUTCDate() === date.day
    ? date : null;
}

export function sceneDateIso(d: SceneDate): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/** 0 = Monday .. 6 = Sunday, the opening-hours clock's numbering. */
export function sceneWeekday(d: SceneDate): number {
  return (new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() + 6) % 7;
}

export function dayOfYear(d: SceneDate): number {
  return Math.floor(
    (Date.UTC(d.year, d.month - 1, d.day) - Date.UTC(d.year, 0, 0)) / 86400000);
}

/** The same season boundaries the auto season has always used, so a
 * chosen date and the real calendar can never dress differently. */
export function seasonForDate(d: { month: number; day: number }):
  "spring" | "summer" | "autumn" | "winter" | "holiday" {
  if (d.month === 12 || (d.month === 1 && d.day <= 6)) return "holiday";
  const n = d.month * 100 + d.day;
  if (n >= 320 && n < 621) return "spring";
  if (n >= 621 && n < 922) return "summer";
  if (n >= 922 && n < 1221) return "autumn";
  return "winter";
}

const nthWeekday = (year: number, month: number, weekday: number, n: number) => {
  const first = sceneWeekday({ year, month, day: 1 });
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
};
const lastWeekday = (year: number, month: number, weekday: number) => {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = sceneWeekday({ year, month, day: days });
  return days - ((last - weekday + 7) % 7);
};

/** The federal holiday on a date, by its real rule — Thanksgiving
 * is the fourth Thursday, not a fixed day a table got wrong. This
 * is what mapped "PH off" opening hours close for. */
export function holidayName(d: SceneDate): string | null {
  const { year, month, day } = d;
  if (month === 1 && day === 1) return "New Year's Day";
  if (month === 1 && day === nthWeekday(year, 1, 0, 3)) return "Martin Luther King Jr. Day";
  if (month === 2 && day === nthWeekday(year, 2, 0, 3)) return "Presidents' Day";
  if (month === 5 && day === lastWeekday(year, 5, 0)) return "Memorial Day";
  if (month === 6 && day === 19) return "Juneteenth";
  if (month === 7 && day === 4) return "Independence Day";
  if (month === 9 && day === nthWeekday(year, 9, 0, 1)) return "Labor Day";
  if (month === 10 && day === nthWeekday(year, 10, 0, 2)) return "Columbus Day";
  if (month === 11 && day === 11) return "Veterans Day";
  if (month === 11 && day === nthWeekday(year, 11, 3, 4)) return "Thanksgiving";
  if (month === 12 && day === 25) return "Christmas Day";
  return null;
}

export function thanksgivingDay(year: number): number {
  return nthWeekday(year, 11, 3, 4);
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

export function sceneDateLabel(d: SceneDate): string {
  return `${WEEKDAYS[sceneWeekday(d)]}, ${MONTHS[d.month - 1]} ${d.day}, ${d.year}`;
}

export interface DatePreset {
  label: string;
  date: SceneDate;
  /** Minutes since midnight the preset also sets, one action. */
  minutes: number;
}

/** One tap: a date and the hour it is worth seeing at. The hours are
 * presentation, not claims — Christmas at dusk because the lights
 * are on, not because anything is scheduled. */
export function datePresets(year: number): DatePreset[] {
  return [
    { label: "Cherry blossom", date: { year, month: 4, day: 25 }, minutes: 11 * 60 },
    { label: "Summer solstice", date: { year, month: 6, day: 21 }, minutes: 19 * 60 + 30 },
    { label: "July 4", date: { year, month: 7, day: 4 }, minutes: 15 * 60 + 30 },
    { label: "Peak fall", date: { year, month: 10, day: 26 }, minutes: 15 * 60 + 30 },
    { label: "Halloween", date: { year, month: 10, day: 31 }, minutes: 18 * 60 + 30 },
    { label: "Thanksgiving", date: { year, month: 11, day: thanksgivingDay(year) }, minutes: 10 * 60 },
    { label: "Winter solstice", date: { year, month: 12, day: 21 }, minutes: 15 * 60 + 30 },
    { label: "Christmas", date: { year, month: 12, day: 25 }, minutes: 16 * 60 + 30 },
    { label: "New Year's Eve", date: { year, month: 12, day: 31 }, minutes: 23 * 60 + 30 },
  ];
}
