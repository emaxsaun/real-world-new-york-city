// Pure decisions from the 2026-12-20 stabilization pass, kept out of
// the createGame closure so the offline suite runs the exact code the
// game ships. Each one answers a defect class a long live playtest (or
// a friend's first drive) surfaced, not one named corner: ground that
// read as harbor while tiles streamed, state that survived a teleport,
// a fare clock that ran before the cab moved, passport anchors too
// tight for their own neighborhoods, fuzzy landmarks that were really
// tenants, traffic that could wait forever, and a taxi that wrecked
// on one crash because every contact point billed full damage.

/** A move this far is a new neighborhood: fares, deliveries, beacons
 * and pools from the old one do not come along. Short hops (a respawn
 * nudge, a station exit) keep the work in progress. */
export const TELEPORT_CLEANUP_M = 300;
export function teleportCleanupNeeded(distM: number): boolean {
  return Number.isFinite(distM) && distM > TELEPORT_CLEANUP_M;
}

/** Streaming work worth promising in the pill. A tile that failed its
 * build three times, or one sitting out a retry backoff, is not "to
 * go" — counting it made a counter that never reached zero in three
 * hours. It rejoins the count when its backoff expires. */
export function streamingWorkCounts(input: {
  desired: boolean; badStrikes: number; retryInMs: number;
}): boolean {
  return input.desired && input.badStrikes < 3 && input.retryInMs <= 0;
}

/** Neutral placeholder ground belongs under real land only. The
 * shoreline polygons (shoreline.ts) are water-excluded, so this is
 * simply: inside a landmass, ground; outside, the harbor stays. */
export function pointInRing(x: number, z: number, ring: number[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i + 1 < ring.length; j = i, i += 2) {
    const xi = ring[i] ?? 0, zi = ring[i + 1] ?? 0;
    const xj = ring[j] ?? 0, zj = ring[j + 1] ?? 0;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function onMappedLand(x: number, z: number, land: number[][]): boolean {
  return Number.isFinite(x) && Number.isFinite(z) && land.some((r) => pointInRing(x, z, r));
}

/** The fare clock. Pickup time starts when the cab actually rolls
 * (or after a generous grace, so idling forever is not free either);
 * the dropoff clock runs from the pickup, passenger aboard. */
export function fareClockRuns(input: {
  phase: "pickup" | "dropoff"; movedM: number; waitedS: number;
}): boolean {
  if (input.phase === "dropoff") return true;
  return input.movedM >= 10 || input.waitedS >= 25;
}

/** Mission clocks keep real time even when frames are slow. Physics
 * caps its step at 50 ms for stability; a 74-second fare taking
 * minutes of wall clock on a strained machine was that cap leaking
 * into the clock. The clock step is the real interval, bounded so a
 * backgrounded tab does not fail a fare in one frame. */
export function clockStepS(intervalMs: number): number {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return 0.001;
  return Math.min(0.5, Math.max(0.001, intervalMs / 1000));
}

/** Passport: the nearest anchor, at a radius a real neighborhood
 * actually has. 900 m left Times Square outside Midtown (912 m from
 * its anchor), the Cyclone outside Coney Island and whole spawns
 * unstamped. Nearest-only keeps overlapping anchors honest; 1.7 km
 * still leaves JFK, Liberty Island and the harbor unstamped. */
export const PASSPORT_RADIUS_M = 1700;
export function passportHood<T extends { x: number; z: number }>(
  hoods: T[], x: number, z: number,
): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const h of hoods) {
    const d = Math.hypot(h.x - x, h.z - z);
    if (d < bestD) { bestD = d; best = h; }
  }
  return best && bestD <= PASSPORT_RADIUS_M ? best : null;
}

/** A fuzzy landmark match must be the place, not a tenant of it.
 * "Bryant Park Restaurant", "Central Park Hostel" and a Hudson Yards
 * wine shop all start with the wish; their kinds and suffixes give
 * them away. Exact matches never come through here. */
const TENANT_KINDS = new Set([
  "restaurant", "cafe", "fast_food", "bar", "pub", "alcohol", "hotel",
  "hostel", "convenience", "clothes", "gift", "pharmacy", "bank", "atm",
  "hairdresser", "beauty_salon", "nail_salon", "deli", "bakery", "supermarket",
]);
export function landmarkFuzzyOk(normalizedName: string, kind: string): boolean {
  if (TENANT_KINDS.has(kind.toLowerCase())) return false;
  return !/\b(restaurant|hostel|hotel|cafe|coffee|bar|grill|kitchen|shop|store|market|deli|pizza|parking|garage|entrance|exit|station entrance)\b/.test(normalizedName);
}

/** One distance, sorted and shown alike: to the edge of the found
 * radius, never negative. Sorting by centre while showing edge made
 * the list look shuffled and a park 51 m away read as unfound. */
export function landmarkEdgeDist(centreDist: number, radius: number): number {
  return Math.max(0, Math.round(centreDist - radius));
}

/** Landmark score by how you arrived. Walking there is the hunt;
 * quick-travelling onto it still finds it, at a fraction, so jumping
 * the list is sightseeing rather than the best score in the game.
 * Either way it is found once — discoveries are durable. */
export function landmarkScore(secondsSinceTeleport: number): number {
  return secondsSinceTeleport < 25 ? 90 : 400;
}

/** Crash damage by closing speed. Ordinary city bumps (under about
 * 6 mph of closing) bend nothing; a hard hit hurts; only a genuinely
 * fast one approaches a wreck, and the per-incident cap below means
 * one crash with five contact points is still one crash. */
export function impactDamage(speed: number, hardness = 1): number {
  if (!Number.isFinite(speed) || speed <= 2.6) return 0;
  const t = Math.min(1, (speed - 2.6) / 21);
  return Math.min(0.92, Math.pow(t, 1.18) * 0.92) * hardness;
}
/** What one incident may bill a vehicle in total, however many
 * contacts, props and scrape steps report it inside the window. */
export const INCIDENT_WINDOW_MS = 750;
export const INCIDENT_CAP = 0.58;
export function incidentDamage(
  amount: number, msSinceIncident: number, billedThisIncident: number,
): { allowed: number; billed: number; fresh: boolean } {
  const fresh = !(msSinceIncident >= 0 && msSinceIncident < INCIDENT_WINDOW_MS);
  const billed = fresh ? 0 : billedThisIncident;
  const allowed = Math.max(0, Math.min(amount, INCIDENT_CAP - billed));
  return { allowed, billed: billed + allowed, fresh };
}
/** The driver's share: nothing for bumps, real health for a serious
 * crash, stated in the toast so low health later is never a mystery. */
export function crashHealthLoss(strength: number): number {
  if (!Number.isFinite(strength) || strength <= 0.5) return 0;
  return Math.round(Math.min(22, (strength - 0.5) * 44));
}

/** Arrest needs somebody alive to make it. A downed officer and an
 * empty cruiser used to bust a slow player between them — knock the
 * cop down, get arrested by nobody. A car can box in a driven car;
 * on foot, an officer on their feet has to reach you. Low health and
 * high heat shorten the struggle, and the caller says so. */
export function arrestDecision(input: {
  aliveOfficerClose: boolean; boxedByCar: boolean; driving: boolean;
  speed: number; health: number; wanted: number;
}): { can: boolean; seconds: number; why: "officer" | "boxed" | null } {
  const slow = input.speed < 2.4;
  const why = input.aliveOfficerClose && slow ? "officer"
    : input.boxedByCar && input.driving && slow ? "boxed" : null;
  const hurt = input.health < 40 ? 0.9 : input.health < 70 ? 0.4 : 0;
  const heat = Math.min(0.7, Math.max(0, input.wanted - 1) * 0.22);
  return { can: !!why, seconds: Math.max(1.2, 3 - hurt - heat), why };
}

/** A bus blocked by traffic that is itself waiting on the bus. After
 * a real wait the bus does what New York buses do: creep, horn, and
 * take the gap — never sit across a cross-street for minutes, and a
 * bus someone is waiting for always reaches its stop. The player in
 * the road is never crept through; the caller keeps that block. */
export function busBlockedAction(input: {
  blockedS: number; mine: boolean; nearStop: boolean; playerBlock: boolean;
}): "wait" | "creep" {
  if (input.playerBlock) return "wait";
  if (input.mine && input.nearStop && input.blockedS > 5) return "creep";
  return input.blockedS > 11 ? "creep" : "wait";
}
/** Traffic recovery: long enough for a red light and a queue, short
 * enough that a cross-traffic cycle is not a minutes-long sculpture. */
export const TRAFFIC_STUCK_LIMIT_S = 11;

/** The Earn target holds still while the player does. Re-choosing on
 * a timer swapped CVS for a nuts cart under a standing player. */
export function earnCacheHolds(input: {
  ageS: number; movedM: number; targetDist: number;
}): boolean {
  if (input.targetDist > 380) return false;
  return input.movedM < 28 || (input.ageS < 1.6 && input.movedM < 120);
}

/** Kinds the map actually carries that must not fall into generic
 * retail shelves: a credit union is a bank, a laundromat washes, an
 * airport shop is not a library. Checked before the broad aliases. */
const KIND_FIXES: Record<string, string> = {
  credit_union: "bank", financial: "bank", bureau_de_change: "bank",
  money_lender: "bank", laundromat: "laundry", dry_cleaners: "laundry",
  dry_cleaner: "laundry", wash_and_fold: "laundry", duty_free: "gift",
  newsstand: "stationery", convenience_store: "convenience",
  liquor: "alcohol", wine_shop: "alcohol", cell_phone: "electronics",
  mobile: "electronics", thrift: "clothes", vintage: "clothes",
  pizzeria: "restaurant", diner: "restaurant", food_hall: "food_court",
  beer_garden: "bar", sports_bar: "bar", cocktail_bar: "bar",
  urgent_care: "clinic", medical: "clinic", physical_therapy: "clinic",
  daycare: "kindergarten", preschool: "kindergarten", tutoring: "school",
  driving_school: "office", real_estate: "office", tax: "office",
  shipping: "copyshop", mail: "copyshop", printing: "copyshop",
};
export function interiorKindFix(kind: string, name: string): string | null {
  const fixed = KIND_FIXES[kind.toLowerCase()];
  if (fixed) return fixed;
  const n = name.toLowerCase();
  if (/\b(credit union|savings bank|federal savings)\b/.test(n)) return "bank";
  if (/\b(laundromat|wash (and|&) fold|coin laundry)\b/.test(n)) return "laundry";
  return null;
}

/** Map area colours by what the area is. Everything non-water used
 * to paint park green, so aprons, lots and ground floated as parks
 * over the Hudson. Null means: do not paint it at city scale. */
export function mapAreaColor(kind: string): string | null {
  if (["water", "pool", "fountain"].includes(kind)) return "rgba(44,96,128,0.9)";
  if (["park", "grass", "garden", "forest", "wood", "meadow", "cemetery", "pitch", "playground", "dog_park", "nature_reserve"].includes(kind)) return "rgba(54,96,64,0.85)";
  if (["sand", "beach"].includes(kind)) return "rgba(196,172,120,0.9)";
  if (["parking", "apron", "ground", "plaza", "construction"].includes(kind)) return "rgba(90,98,122,0.55)";
  return null;
}

/** Crowd by hour and season: 2 AM in winter is not midday. The
 * caller multiplies its neighborhood density by this; floors stay
 * the caller's, lower than they were. */
export function crowdTimeScale(hour: number, theme: string): number {
  const time = (hour >= 7 && hour <= 9.5) || (hour >= 16 && hour <= 19.5)
    ? 1.16
    : hour >= 11 && hour <= 14 ? 1.08
    : hour < 5.5 || hour >= 23 ? 0.42
    : hour < 7 || hour >= 21 ? 0.72 : 1.0;
  const season = theme === "winter" ? 0.78 : theme === "holiday" ? 0.92
    : theme === "summer" ? 1.08 : 1.0;
  return time * season;
}

/** A tapped key stays true briefly so one slow frame cannot eat it.
 * 150 ms registers the tap; the old 380 ms grace walked on after the
 * key came up and felt possessed, so this stays well under it. */
export const TAP_BUFFER_MS = 150;

/** Vehicle entry reach, centre to centre: beside the car, not across
 * the street. Traffic flagged down keeps a little more room because
 * it still has to brake to you. */
export function vehicleEntryRange(kind: "parked" | "dynamic" | "bus" | "police" | "traffic"): number {
  return kind === "bus" ? 7.5 : kind === "traffic" ? 7.2 : kind === "police" ? 5.2 : 5.4;
}

/** Scale bar for the city map: a round distance near a fifth of the
 * span, so the map always says how big it is. */
export function mapScaleBar(spanM: number): { metres: number; label: string } {
  const steps = [100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const want = spanM / 5;
  const metres = steps.reduce((best, s) => Math.abs(s - want) < Math.abs(best - want) ? s : best, 100);
  return { metres, label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m` };
}

/** Grammar the panel can agree with itself on. */
export function countOf(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The clock the scene is actually keeping, for a fixed-width spot in
 * the upper-left plate. The Day/Dusk/Live pill itself never carries a
 * time, so its shape cannot change; Day and Dusk are their fixed
 * scene hours (3:30 and 6:42 PM), Live is the real New York label
 * the game already formats. */
export function sceneClockLabel(
  mode: "day" | "dusk" | "live" | "custom", liveLabel: string, customMinutes = 720,
): string {
  if (mode === "day") return "3:30 PM";
  if (mode === "dusk") return "6:42 PM";
  if (mode === "live") return liveLabel || "—";
  return exactTimeLabel(customMinutes);
}

/** "7:30 AM" from minutes since midnight, always with minutes so the
 * fixed-width clock never changes shape. */
export function exactTimeLabel(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(total % 60).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

/** Does a loaded tile own anything at a point? Its core bounds plus the
 * caller's margin, OR the drawn extent of its buildings: a terminal
 * owned by centroid can stand hundreds of metres past its tile's core
 * (JFK Terminal 4), and a margin-only test left that drawn wall with
 * no collider and no arrival clearance once the player walked far
 * enough along it. Building extent is a bounding box, so it only
 * admits the tile to the caller's own footprint tests. */
export interface BoundsLike { minX: number; maxX: number; minZ: number; maxZ: number }
export function tileReachesPoint(
  bounds: BoundsLike, buildingBounds: BoundsLike | null,
  x: number, z: number, margin: number,
): boolean {
  const dx = Math.max(bounds.minX - x, x - bounds.maxX, 0);
  const dz = Math.max(bounds.minZ - z, z - bounds.maxZ, 0);
  if (Math.hypot(dx, dz) <= margin) return true;
  if (!buildingBounds) return false;
  const pad = 6;
  return x >= buildingBounds.minX - pad && x <= buildingBounds.maxX + pad &&
    z >= buildingBounds.minZ - pad && z <= buildingBounds.maxZ + pad;
}

/** A fallen prop is still a thing on the sidewalk. Each upright
 * collider sweeps from its (slid) base toward the fall direction by
 * the prop's toppled height, so a downed bus shelter blocks feet as
 * the panel it drew, a lamp as its pole, a tree as its trunk — the
 * old rule collided only upright props, so everything knocked over
 * went ghost. Small litter (cones, cans) stays step-over-able. */
export function fallenPropSegments(prop: {
  kind: string; state: string; height: number; angle: number;
  fallX: number; fallZ: number; slideX: number; slideZ: number;
  colliders: { x: number; z: number; r: number }[];
}): { ax: number; az: number; bx: number; bz: number; r: number }[] {
  if (prop.state !== "down" && prop.state !== "falling") return [];
  if (prop.height < 1.4 || prop.kind === "cone" || prop.kind === "trash") return [];
  const len = Math.hypot(prop.fallX, prop.fallZ) || 1;
  const fx = prop.fallX / len, fz = prop.fallZ / len;
  const reach = Math.max(0.4, prop.height * Math.sin(Math.min(1.57, Math.max(0, prop.angle))) * 0.88);
  return prop.colliders.map((c) => ({
    ax: c.x + prop.slideX, az: c.z + prop.slideZ,
    bx: c.x + prop.slideX + fx * reach, bz: c.z + prop.slideZ + fz * reach,
    r: Math.max(0.16, c.r),
  }));
}

/** Who may break street furniture loose. The player's car and cars the
 * physics is already throwing around, yes; ambient traffic, no — a
 * lane clipping a curb shelter at speed used to topple it before the
 * player ever arrived, which is how Broadway at W 88th got a fallen
 * bus stop nobody hit. Traffic still resolves against it and stops. */
export function propBreakAllowed(carKind: string, playerDriving: boolean): boolean {
  return playerDriving || carKind !== "traffic";
}

/** Minutes since midnight from a 12-hour label, so the exact-time
 * slider starts where Live actually is instead of jumping. */
export function clockLabelMinutes(label: string, fallback = 720): number {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(label.trim());
  if (!m) return fallback;
  const h = Number(m[1]) % 12 + (/pm/i.test(m[3] ?? "") ? 12 : 0);
  return Math.max(0, Math.min(1439, h * 60 + Number(m[2])));
}

/** A Citi Bike dock shows at most nine bikes, however many the feed
 * reports. A live refresh rebuilds a standing dock only when the
 * number on show would actually change. The old refresh disposed
 * every dock group outright and left rebuilding to a rider timer up
 * to 1.2 s later — and because the live-city object is rebuilt
 * whenever the sanitation cell under the player changes, walking
 * 25 m was enough to make the dock ahead vanish and pop back, or
 * not return at all if it stood between the 280 m build radius and
 * the 420 m retire radius. Unchanged docks now stand through every
 * refresh; a changed one rebuilds in place, the same frame. */
export function displayedDockBikes(count: number): number {
  return Math.max(0, Math.min(9, Math.floor(Number.isFinite(count) ? count : 0)));
}
export function dockGroupStale(displayed: number, count: number): boolean {
  return displayed !== displayedDockBikes(count);
}

/** A fare lives in the cab. Getting out — by the door, into the
 * water, wrecked, busted, or straight into another car — ends it
 * with the same cancellation the banner's × gives, passenger out on
 * the curb and no pay. The old update kept the clock, beacon and
 * FARE pill running on foot, so the player stood in West 84th Street
 * still being timed to a wine store. Teleports and death already
 * cleared the job; this closes every other way out of the driver's
 * seat, because it asks the seat, not the exit path. */
export function fareEndsWithoutTaxi(input: { inTaxi: boolean; hasFare: boolean }): boolean {
  return input.hasFare && !input.inTaxi;
}
