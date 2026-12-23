// Segment 4 — NPC jobs, routines, payroll and venues.
//
// The city's workforce shape, from NYC Open Data citywide payroll
// (k397-673e) read aggregate-only on the server: headcount and
// average base salary by job title, no name column ever selected.
// Fictional neighbors are dressed in those real proportions —
// teachers first by a mile, then paraprofessionals, police,
// firefighters, sanitation — with a salary *band* for the title
// family, never a person's pay. Venue doors get the staff and
// queues their kind of place actually has at that hour: ushers
// and a line before the evening show, a bell desk at the hotel,
// couriers waiting on the lunch rush, teachers at the school gate
// at arrival and dismissal. Shift changes walk in and out of the
// door. Everything is capped for phones (segment4Caps); the
// figures are the same skinned bodies vendors and neighbors use,
// a handful of sites at a time, rebuilt unseen like the carts.

export interface PayrollTitle {
  title: string;
  people: number;
  avgSalary: number | null;
}

export type MunicipalFamily =
  | "teacher" | "school-support" | "police" | "firefighter" | "emt"
  | "correction" | "sanitation" | "school-safety" | "traffic-agent"
  | "caretaker" | "community" | "social-work" | "clerical" | "city-worker";

export interface MunicipalJobFamily {
  family: MunicipalFamily;
  /** What the game calls the work, in plain words. */
  label: string;
  /** Aggregate headcount across the family's titles. */
  people: number;
  /** Headcount-weighted average base salary, or null unpublished. */
  avgSalary: number | null;
  /** Salary band label for the family average (salaryBand). */
  band: string;
  /** Uniform coat colour, or null for work with no uniform. */
  uniform: number | null;
  accent: number;
  /** Typical shift window, hours 0-24; end <= start wraps midnight. */
  shiftStart: number;
  shiftEnd: number;
  /** Rotating tours (police, fire, EMS, correction): the person's
   * own roll picks day, evening or night tour. */
  rotating: boolean;
  /** Mapped place kinds this work anchors to. */
  workKinds: readonly string[];
  /** The ped role string routines and age rolls already speak. */
  role: string;
}

interface FamilySpec {
  label: string;
  uniform: number | null;
  accent: number;
  shiftStart: number;
  shiftEnd: number;
  rotating: boolean;
  workKinds: readonly string[];
  role: string;
}

const FAMILY_SPECS: Record<MunicipalFamily, FamilySpec> = {
  teacher: { label: "teacher", uniform: null, accent: 0xc43a32,
    shiftStart: 7.5, shiftEnd: 15.5, rotating: false,
    workKinds: ["school", "college", "university"], role: "teacher" },
  "school-support": { label: "school paraprofessional", uniform: null, accent: 0xe0aa3e,
    shiftStart: 7.5, shiftEnd: 15, rotating: false,
    workKinds: ["school", "kindergarten"], role: "teacher" },
  police: { label: "police officer", uniform: 0x1d2c4a, accent: 0xd8dde2,
    shiftStart: 7, shiftEnd: 15, rotating: true,
    workKinds: ["police"], role: "office" },
  firefighter: { label: "firefighter", uniform: 0x23262e, accent: 0xc43a32,
    shiftStart: 9, shiftEnd: 18, rotating: true,
    workKinds: ["fire_station"], role: "office" },
  emt: { label: "EMT", uniform: 0xe8e2d4, accent: 0x2b6cb0,
    shiftStart: 7, shiftEnd: 19, rotating: true,
    workKinds: ["hospital", "clinic"], role: "nurse" },
  correction: { label: "correction officer", uniform: 0x4a5058, accent: 0xd8dde2,
    shiftStart: 7, shiftEnd: 15, rotating: true,
    workKinds: ["courthouse", "police"], role: "office" },
  sanitation: { label: "sanitation worker", uniform: 0x2e6e46, accent: 0xf2b705,
    shiftStart: 6, shiftEnd: 14, rotating: false,
    workKinds: ["post_office", "warehouse"], role: "courier" },
  "school-safety": { label: "school safety agent", uniform: 0x31556b, accent: 0x9fc0d4,
    shiftStart: 7, shiftEnd: 16, rotating: false,
    workKinds: ["school"], role: "doorman" },
  "traffic-agent": { label: "traffic enforcement agent", uniform: 0xc8d42a, accent: 0x20242c,
    shiftStart: 7, shiftEnd: 19, rotating: false,
    workKinds: ["parking_garage", "parking"], role: "doorman" },
  caretaker: { label: "caretaker", uniform: 0x6b5a44, accent: 0xe8d8b8,
    shiftStart: 7, shiftEnd: 15, rotating: false,
    workKinds: ["apartments", "school", "community_centre"], role: "doorman" },
  community: { label: "community coordinator", uniform: null, accent: 0x14919b,
    shiftStart: 9, shiftEnd: 17, rotating: false,
    workKinds: ["community_centre", "library", "social_centre"], role: "office" },
  "social-work": { label: "social worker", uniform: null, accent: 0x7a3a6e,
    shiftStart: 9, shiftEnd: 17, rotating: false,
    workKinds: ["hospital", "community_centre", "school"], role: "nurse" },
  clerical: { label: "city clerk", uniform: null, accent: 0x8fa3b8,
    shiftStart: 9, shiftEnd: 17, rotating: false,
    workKinds: ["townhall", "library", "post_office", "office"], role: "office" },
  "city-worker": { label: "city worker", uniform: 0x3a5a7a, accent: 0xf2b705,
    shiftStart: 8, shiftEnd: 16, rotating: false,
    workKinds: ["townhall", "library", "community_centre"], role: "office" },
};

/** Which family a payroll title belongs to. Order matters: school
 * safety is not police, a school secretary is clerical, an EMT is
 * not a firefighter. Unmatched titles are city workers, honestly
 * generic rather than dressed as a trade they are not. */
export function municipalFamilyForTitle(title: string): MunicipalFamily {
  const t = title.toUpperCase();
  if (/SCHOOL SAFETY/.test(t)) return "school-safety";
  if (/PARA|SCHOOL AIDE|FAMILY WORKER/.test(t)) return "school-support";
  if (/TEACHER|ASSISTANT PRINCIPAL|PRINCIPAL|GUIDANCE|OCCUPATIONAL THERAPIST|PHYSICAL THERAPIST|SPEECH/.test(t)) return "teacher";
  if (/POLICE|SERGEANT|LIEUTENANT|CAPTAIN|DETECTIVE|P\.O\./.test(t)) return "police";
  if (/FIREFIGHTER|FIRE LIEUTENANT|FIRE CAPTAIN|FIRE MARSHAL/.test(t)) return "firefighter";
  if (/EMERGENCY MEDICAL|EMT|PARAMEDIC/.test(t)) return "emt";
  if (/CORRECTION/.test(t)) return "correction";
  if (/SANITATION/.test(t)) return "sanitation";
  if (/TRAFFIC ENFORCEMENT/.test(t)) return "traffic-agent";
  if (/CARETAKER|CUSTODIAN|MAINTENANCE|STATIONARY ENGINEER|ELECTRICIAN|PLUMBER|CARPENTER/.test(t)) return "caretaker";
  if (/CHILD PROTECTIVE|SOCIAL WORKER|CASEWORKER/.test(t)) return "social-work";
  if (/COMMUNITY/.test(t)) return "community";
  if (/CLERICAL|SECRETARY|ADMINISTRATIVE|ASSOCIATE|ANALYST|ACCOUNTANT|ATTORNEY/.test(t)) return "clerical";
  if (/LIBRARIAN|LIBRARY/.test(t)) return "community";
  if (/NURSE|PHYSICIAN|HEALTH/.test(t)) return "social-work";
  if (/PARKS|GARDENER|RECREATION/.test(t)) return "caretaker";
  return "city-worker";
}

/** A salary band, never a salary: the family average rounded into
 * the range it sits in. A fictional neighbor's pay is not a fact
 * the game knows; the band the title averages in is. */
export function salaryBand(avgSalary: number | null): string {
  if (avgSalary == null || !Number.isFinite(avgSalary) || avgSalary <= 0)
    return "salary band not published";
  const k = avgSalary / 1000;
  if (k < 50) return "under $50k band";
  if (k < 75) return "$50k–$75k band";
  if (k < 100) return "$75k–$100k band";
  if (k < 125) return "$100k–$125k band";
  if (k < 160) return "$125k–$160k band";
  return "$160k+ band";
}

/** Aggregate payroll titles into job families with real
 * proportions. Empty input stays empty: no feed, no municipal
 * dressing claimed. */
export function municipalFamilies(titles: readonly PayrollTitle[]): MunicipalJobFamily[] {
  const byFamily = new Map<MunicipalFamily, { people: number; salaryPeople: number; salarySum: number }>();
  for (const row of titles) {
    if (!row.title || !(row.people > 0)) continue;
    const family = municipalFamilyForTitle(row.title);
    const entry = byFamily.get(family) ?? { people: 0, salaryPeople: 0, salarySum: 0 };
    entry.people += row.people;
    if (row.avgSalary != null && row.avgSalary > 0) {
      entry.salaryPeople += row.people;
      entry.salarySum += row.avgSalary * row.people;
    }
    byFamily.set(family, entry);
  }
  return [...byFamily.entries()]
    .map(([family, entry]) => {
      const spec = FAMILY_SPECS[family];
      const avgSalary = entry.salaryPeople > 0
        ? Math.round(entry.salarySum / entry.salaryPeople) : null;
      return {
        family, label: spec.label, people: entry.people, avgSalary,
        band: salaryBand(avgSalary), uniform: spec.uniform, accent: spec.accent,
        shiftStart: spec.shiftStart, shiftEnd: spec.shiftEnd,
        rotating: spec.rotating, workKinds: spec.workKinds, role: spec.role,
      };
    })
    .sort((a, b) => b.people - a.people);
}

/** One fictional neighbor's municipal job, picked in the payroll's
 * own proportions: roll 0..1 walks the headcount. Rotating tours
 * take the second roll for day/evening/night. */
export interface MunicipalJob {
  family: MunicipalFamily;
  label: string;
  band: string;
  uniform: number | null;
  accent: number;
  shiftStart: number;
  shiftEnd: number;
  workKinds: readonly string[];
  role: string;
}

export function pickMunicipalJob(
  families: readonly MunicipalJobFamily[], roll: number, tourRoll = 0.5,
): MunicipalJob | null {
  const total = families.reduce((sum, f) => sum + f.people, 0);
  if (!families.length || total <= 0) return null;
  const clamped = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0.5;
  let cursor = clamped * total;
  let picked = families[families.length - 1] as MunicipalJobFamily;
  for (const family of families) {
    if (cursor < family.people) { picked = family; break; }
    cursor -= family.people;
  }
  let { shiftStart, shiftEnd } = picked;
  if (picked.rotating) {
    const tour = Number.isFinite(tourRoll) ? tourRoll : 0.5;
    if (tour >= 0.66) { shiftStart = 23; shiftEnd = 7; }
    else if (tour >= 0.33) { shiftStart = 15; shiftEnd = 23; }
  }
  return {
    family: picked.family, label: picked.label, band: picked.band,
    uniform: picked.uniform, accent: picked.accent,
    shiftStart, shiftEnd, workKinds: picked.workKinds, role: picked.role,
  };
}

export type JobPhase = "off" | "commute-in" | "on-shift" | "commute-home";

/** Where a worker is in their day at this scene hour. Commutes
 * bracket the shift by about an hour; night tours wrap midnight. */
export function jobPhaseAt(job: Pick<MunicipalJob, "shiftStart" | "shiftEnd">, hour: number): JobPhase {
  const h = ((hour % 24) + 24) % 24;
  const start = job.shiftStart, end = job.shiftEnd;
  const onShift = end > start ? h >= start && h < end : h >= start || h < end;
  if (onShift) return "on-shift";
  const sinceEnd = ((h - end) % 24 + 24) % 24;
  if (sinceEnd < 1.25) return "commute-home";
  const untilStart = ((start - h) % 24 + 24) % 24;
  if (untilStart < 1.25) return "commute-in";
  return "off";
}

export function shiftLabel(job: Pick<MunicipalJob, "shiftStart" | "shiftEnd">): string {
  const fmt = (hour: number) => {
    const whole = Math.floor(hour) % 24;
    const mins = Math.round((hour - Math.floor(hour)) * 60);
    const suffix = whole >= 12 ? "PM" : "AM";
    const twelve = whole % 12 === 0 ? 12 : whole % 12;
    return mins ? `${twelve}:${String(mins).padStart(2, "0")} ${suffix}` : `${twelve} ${suffix}`;
  };
  return `${fmt(job.shiftStart)}–${fmt(job.shiftEnd)} shift`;
}

// --- Venue staffing -------------------------------------------------------

export type ShiftPhaseId = "early" | "morning" | "midday" | "afternoon" | "evening" | "night";

export interface ShiftPhase {
  id: ShiftPhaseId;
  label: string;
  /** Scene hour the next phase (and its shift change) begins. */
  nextAt: number;
}

export function shiftPhaseAt(hour: number): ShiftPhase {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 4.5 && h < 7) return { id: "early", label: "early shift", nextAt: 7 };
  if (h >= 7 && h < 10.5) return { id: "morning", label: "morning shift", nextAt: 10.5 };
  if (h >= 10.5 && h < 14.5) return { id: "midday", label: "midday shift", nextAt: 14.5 };
  if (h >= 14.5 && h < 17.5) return { id: "afternoon", label: "afternoon shift", nextAt: 17.5 };
  if (h >= 17.5 && h < 22) return { id: "evening", label: "evening shift", nextAt: 22 };
  return { id: "night", label: "night shift", nextAt: 4.5 };
}

export interface VenueWorkPlan {
  /** The staff role at the door, in plain words. */
  staffRole: string;
  staffCount: number;
  /** People waiting in line at this hour. */
  queueCount: number;
  queueLabel: string;
  /** A delivery courier waiting on an order at the door. */
  courier: boolean;
  /** A service worker (sweeping, stocking, hauling) at the side. */
  service: boolean;
  serviceRole: string;
  uniform: number;
  accent: number;
  /** Site priority when the figure cap is spent: doors that read
   * as alive from down the block first. */
  priority: number;
  /** Municipal venue: the talk line may cite the payroll band. */
  municipalFamily: MunicipalFamily | null;
}

const plan = (partial: Partial<VenueWorkPlan> & Pick<VenueWorkPlan, "staffRole" | "uniform">): VenueWorkPlan => ({
  staffCount: 1, queueCount: 0, queueLabel: "in line", courier: false,
  service: false, serviceRole: "service worker", accent: 0xe8d8b8,
  priority: 1, municipalFamily: null, ...partial,
});

/** Who stands at this kind of door at this hour, or null when the
 * place has no street-facing work at that hour (a closed cafe at
 * 3 AM, a school at midnight, worship, a funeral home, an ATM).
 * Counts are the visible slice, capped again by segment4Caps. */
export function venueWorkPlan(kind: string, hour: number): VenueWorkPlan | null {
  const k = kind.toLowerCase();
  const phase = shiftPhaseAt(hour).id;
  const h = ((hour % 24) + 24) % 24;

  if (k === "theatre" || k === "cinema" || k === "arts_centre" || k === "concert_hall") {
    if (phase === "evening") return plan({ staffRole: "usher", staffCount: 2, queueCount: 5,
      queueLabel: "for the house", uniform: 0x2c2138, accent: 0xf2b705, priority: 5 });
    if (phase === "afternoon") return plan({ staffRole: "usher", queueCount: 3,
      queueLabel: "for the matinee", uniform: 0x2c2138, accent: 0xf2b705, priority: 4 });
    if (phase === "midday") return plan({ staffRole: "box office clerk", queueCount: 2,
      queueLabel: "at the box office", uniform: 0x2c2138, accent: 0xf2b705, priority: 3 });
    return null;
  }
  if (k === "hotel" || k === "hostel" || k === "guest_house" || k === "motel") {
    return plan({ staffRole: phase === "night" ? "night bell desk" : "doorman",
      staffCount: phase === "night" ? 1 : 2, queueCount: phase === "morning" || phase === "evening" ? 2 : 0,
      queueLabel: "for a cab", service: phase === "morning", serviceRole: "bellhop",
      uniform: 0x5a2438, accent: 0xf2b705, priority: 5 });
  }
  if (k === "school" || k === "college" || k === "university" || k === "kindergarten") {
    if (h >= 7 && h < 9) return plan({ staffRole: "teacher on arrival duty", staffCount: 2,
      queueCount: 4, queueLabel: "coming in for the day", uniform: 0x31556b, accent: 0xe0aa3e,
      priority: 5, municipalFamily: "teacher" });
    if (h >= 14 && h < 16.5) return plan({ staffRole: "teacher on dismissal duty", staffCount: 2,
      queueCount: 5, queueLabel: "heading home", uniform: 0x31556b, accent: 0xe0aa3e,
      priority: 5, municipalFamily: "teacher" });
    if (h >= 9 && h < 14) return plan({ staffRole: "school safety agent",
      queueCount: 1, queueLabel: "signing in", uniform: 0x31556b, accent: 0x9fc0d4,
      priority: 3, municipalFamily: "school-safety" });
    return null;
  }
  if (k === "library") {
    if (h >= 9 && h < 20) return plan({ staffRole: "librarian", queueCount: phase === "morning" ? 3 : 2,
      queueLabel: "for the doors", uniform: 0x14504e, accent: 0xe8d8b8,
      priority: 4, municipalFamily: "community" });
    return null;
  }
  if (k === "fire_station") {
    if (phase === "morning" || phase === "early") return plan({ staffRole: "firefighter on the apron",
      staffCount: 2, service: true, serviceRole: "firefighter checking the rig",
      uniform: 0x23262e, accent: 0xc43a32, priority: 4, municipalFamily: "firefighter" });
    if (phase === "evening") return plan({ staffRole: "firefighter on the apron",
      uniform: 0x23262e, accent: 0xc43a32, priority: 3, municipalFamily: "firefighter" });
    return null;
  }
  if (k === "hospital" || k === "clinic" || k === "doctors") {
    const change = (h >= 6.5 && h < 8) || (h >= 18.5 && h < 20);
    return plan({ staffRole: change ? "nurse at shift change" : "orderly",
      staffCount: change ? 3 : 1, queueCount: change ? 3 : 1,
      queueLabel: change ? "coming off shift" : "checking in",
      uniform: 0x9fc0d4, accent: 0x2b6cb0, priority: 4 });
  }
  if (k === "cafe" || k === "bakery" || k === "deli" || k === "ice_cream") {
    if (phase === "morning") return plan({ staffRole: "counter worker", queueCount: 4,
      queueLabel: "for coffee", courier: true, uniform: 0xe4e0d4, accent: 0x31556b, priority: 4 });
    if (phase === "midday") return plan({ staffRole: "counter worker", queueCount: 3,
      queueLabel: "for lunch", courier: true, uniform: 0xe4e0d4, accent: 0x31556b, priority: 4 });
    if (phase === "afternoon" || phase === "early") return plan({ staffRole: "counter worker",
      queueCount: 1, queueLabel: "at the counter", uniform: 0xe4e0d4, accent: 0x31556b, priority: 2 });
    return null;
  }
  if (k === "restaurant" || k === "fast_food") {
    if (phase === "midday") return plan({ staffRole: "host", queueCount: 3,
      queueLabel: "for a table", courier: true, service: true, serviceRole: "busser",
      uniform: 0x20242c, accent: 0xe8d8b8, priority: 4 });
    if (phase === "evening") return plan({ staffRole: "host", staffCount: 2, queueCount: 4,
      queueLabel: "for a table", courier: true, uniform: 0x20242c, accent: 0xe8d8b8, priority: 5 });
    if (phase === "afternoon") return plan({ staffRole: "host", queueCount: 1,
      queueLabel: "for a table", courier: true, uniform: 0x20242c, accent: 0xe8d8b8, priority: 2 });
    return null;
  }
  if (k === "bar" || k === "pub" || k === "nightclub") {
    if (phase === "evening") return plan({ staffRole: "door staff", queueCount: 3,
      queueLabel: "to get in", uniform: 0x141519, accent: 0xc43a32, priority: 4 });
    if (phase === "night" && h >= 22) return plan({ staffRole: "door staff", queueCount: 4,
      queueLabel: "to get in", uniform: 0x141519, accent: 0xc43a32, priority: 4 });
    return null;
  }
  if (k === "pharmacy" || k === "chemist") {
    if (h >= 8 && h < 22) return plan({ staffRole: "pharmacy counter worker", queueCount: 2,
      queueLabel: "for pickups", courier: phase === "midday" || phase === "evening",
      uniform: 0xe8e2d4, accent: 0x2f855a, priority: 3 });
    return null;
  }
  if (k === "post_office") {
    if (h >= 9 && h < 17.5) return plan({ staffRole: "postal clerk", queueCount: 3,
      queueLabel: "with parcels", service: true, serviceRole: "carrier loading up",
      uniform: 0x2b4a7a, accent: 0xc43a32, priority: 3 });
    if (phase === "early" || phase === "morning") return plan({ staffRole: "carrier",
      service: true, serviceRole: "carrier sorting the route",
      uniform: 0x2b4a7a, accent: 0xc43a32, priority: 2 });
    return null;
  }
  if (k === "museum" || k === "gallery" || k === "aquarium" || k === "zoo") {
    if (h >= 10 && h < 17.5) return plan({ staffRole: "coat check attendant", queueCount: 3,
      queueLabel: "for tickets", uniform: 0x3a3f46, accent: 0xe8d8b8, priority: 3 });
    return null;
  }
  if (k === "gym" || k === "fitness_centre" || k === "sports_centre") {
    if (phase === "morning" || phase === "evening") return plan({ staffRole: "front desk worker",
      queueCount: 2, queueLabel: "checking in", uniform: 0x14919b, accent: 0xf2b705, priority: 2 });
    return null;
  }
  if (k === "supermarket" || k === "convenience" || k === "department_store" || k === "mall") {
    if (h >= 7 && h < 23) return plan({ staffRole: "stocker", queueCount: phase === "evening" ? 3 : 2,
      queueLabel: "at the registers", courier: phase === "midday" || phase === "evening",
      service: phase === "early" || phase === "morning", serviceRole: "delivery receiver",
      uniform: 0x2f855a, accent: 0xf2b705, priority: 3 });
    return null;
  }
  if (k === "laundry" || k === "dry_cleaning") {
    if (h >= 8 && h < 20) return plan({ staffRole: "wash-and-fold worker", queueCount: 2,
      queueLabel: "with laundry bags", courier: phase === "evening",
      uniform: 0x7fb3d9, accent: 0xe8e2d4, priority: 2 });
    return null;
  }
  if (k === "bank") {
    if (h >= 9 && h < 17) return plan({ staffRole: "greeter", queueCount: 2,
      queueLabel: "for a teller", uniform: 0x2c3444, accent: 0xd8dde2, priority: 1 });
    return null;
  }
  // Shops with a counter and a door worth staffing at busy hours.
  if (/clothes|shoes|fashion|boutique|books|gift|souvenir|hardware|electronics|mobile_phone|jewelry|cosmetics|florist|butcher|seafood|greengrocer|alcohol|wine|pet|toys|sports|music/.test(k)) {
    if (h >= 10 && h < 20) return plan({ staffRole: "shopkeeper", queueCount: phase === "evening" ? 2 : 1,
      queueLabel: "at the counter", courier: phase === "midday",
      uniform: 0x4a4238, accent: 0xe8d8b8, priority: 1 });
    return null;
  }
  return null;
}

export interface Segment4Caps {
  radiusM: number;
  sites: number;
  figures: number;
}

/** Phone first: a handful of staffed doors, each a few skinned
 * figures — the same budget class as the carts (8 carts with
 * sellers and queues already stand on a phone). Desktop stands
 * more of the same real doors, never invented ones. */
export function segment4Caps(phone: boolean): Segment4Caps {
  return phone
    ? { radiusM: 260, sites: 6, figures: 24 }
    : { radiusM: 340, sites: 10, figures: 40 };
}

/** Figures one plan stands: staff + queue + courier + service. */
export function venueFigureCount(p: VenueWorkPlan): number {
  return p.staffCount + p.queueCount + (p.courier ? 1 : 0) + (p.service ? 1 : 0);
}
