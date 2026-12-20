import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OneScreen, RefreshStatusLine } from "./ui";
import { api, saveProgressKeepalive } from "./api";
import { createSaveQueue, retryDelayMs } from "./guards";
import {
REGION_BOUNDS,
REGION_ROWS,
PASSPORT_HOODS,
REGION_TILE_COUNT,
TILE_OFFSET,
TILE_SIZE,
createGame,
kindColor,
kindLabel,
pickLandmarks,
LANDMARK_TOTAL,
canonicalLandmarkName,
type GameHandle,
type HudUpdate,
type Landmark,
type PlayerProgress,
type SeasonMode,
type TimeMode,
type WorldData,
} from "./game";
import { PHOTO_FACADES } from "./landmarks";
import { KNOWN_PLACES } from "../../server/src/places";
import { COMPACT_DEVICE } from "./textures";
import { CITY_PARKS, CITY_ROADS } from "./citymap";
import { SHORELINE } from "./shoreline";
import { clockLabelMinutes, countOf, exactTimeLabel, landmarkEdgeDist, mapAreaColor, mapScaleBar, sceneClockLabel } from "./stabilize";
import { SUBWAY_LINES, SUBWAY_STATIONS } from "./transit";
import { newWheelZoomState, wheelZoomPixels } from "./cameraStability";
import { bottomHudSlot, missionArrowDeg, stickySectionScrollTop, topHudSlot } from "./hudLayers";

// The address field carries the server schema's own limits
// (geocode query: 2-160 characters), so page and server agree.
const FIELDS = { geocode: { query: { type: "text", required: true, minLength: 2, maxLength: 160}}} as const;
/** One-tap jumps carry their own coordinates, read from OpenStreetMap and
 * shared with the server's lookup (server/src/places.ts). They used to be
 * geocoded live like a typed address — until the Vessel, the Unisphere
 * and Main Street & Roosevelt Avenue turned out to have no geocoder hit
 * at all. A shortcut the game offers must never error that way. */
const QUICK_JUMPS = KNOWN_PLACES;
const plate =
  "bg-[#0b0e1a]/82 backdrop-blur-md border border-white/12 text-[#eef1ff] shadow-[0_8px_30px_rgba(0,0,0,0.45)]";
const hudAction =
  "pointer-events-auto flex h-9 items-center gap-1.5 rounded-full border border-white/16 bg-white/8 px-2.5 text-[11px] font-bold tracking-wide whitespace-nowrap text-[#eef1ff] transition active:scale-95 sm:px-3 sm:text-[12px]";
const chipButton =
  "pointer-events-auto flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold tracking-wide text-[#eef1ff] bg-[#0b0e1a]/82 backdrop-blur-md border border-white/14 active:scale-95 transition";

/** A drawn X, not the × glyph: the glyph sits off its own line box, so
 * every hover circle looked off-centre however the button aligned. */
function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Where a carried score actually came from, from the saved record itself:
 * a 650 at first sight read as a mystery bonus until it turned out to be
 * one landmark (400) and its achievement (250). Counts only — several
 * actions pay varying points, so no invented per-line totals. */
function scoreSources(progress: PlayerProgress): string {
  const labels: Record<string, string> = {
    landmarks: "landmarks found", fares: "taxi fares", fights: "street fights",
    knockdowns: "knockdowns", thrownHits: "thrown hits", carjackings: "cars taken",
    nearMisses: "near misses", purchases: "purchases", meals: "meals",
    shows: "shows", training: "training", learning: "places learned from",
    landmarksInside: "landmarks entered", services: "services", rests: "rests",
    repairs: "repairs", itemsUsed: "items used", buildingHits: "building hits",
    shifts: "shifts worked", deliveries: "deliveries",
  };
  const parts = Object.entries(progress.stats)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `${n} ${labels[key] ?? key}`);
  if (progress.achievements.length) {
    parts.push(`${progress.achievements.length} ${progress.achievements.length === 1 ? "achievement" : "achievements"} (250 each)`);
  }
  return parts.join(", ");
}

/** Jump the info panel to one of its sections, landing the heading
 * just below the pinned title-and-pills header however many rows the
 * pills wrapped to. Scrolling the panel itself, never the page. */
function jumpToInfoSection(id: string, smooth = true) {
  const target = document.getElementById(id);
  const scroller = document.getElementById("info-panel");
  const header = document.getElementById("info-panel-header");
  if (!target || !scroller) return;
  scroller.scrollTo({
    top: stickySectionScrollTop({
      scrollTop: scroller.scrollTop,
      targetTop: target.getBoundingClientRect().top,
      scrollerTop: scroller.getBoundingClientRect().top,
      headerHeight: header?.offsetHeight ?? 0,
    }),
    behavior: smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "smooth" : "auto",
  });
}

/** Meters up close, miles across the city. */
function fmtDist(m: number): string {
  return m < 1500 ? `${Math.round(m)} m` : `${(m / 1609.34).toFixed(1)} mi`;
}

/** Every pointer the browser currently admits to. The controls' watchdog
 * checks this and pointer capture, so a touch iOS interrupts without a
 * pointerup can never leave the stick or a pedal latched. */
const livePointers = new Set<number>();
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => livePointers.add(e.pointerId), true);
  window.addEventListener("pointerup", (e) => livePointers.delete(e.pointerId), true);
  window.addEventListener("pointercancel", (e) => livePointers.delete(e.pointerId), true);
  window.addEventListener("blur", () => livePointers.clear());
}

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.09 + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.09);
      osc.stop(ctx.currentTime + i * 0.09 + 0.6);
    });
  } catch {
    // Sound is a garnish; the toast carries the news.
  }
}

export function App() {
  const queryClient = useQueryClient();
  const worldQuery = useQuery({ queryKey: ["world"], queryFn: () => api.getWorld({}) });
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshOutcome, setRefreshOutcome] = useState<{
    checked: number; updated: number; skipped: number; failures: string[];
    area: boolean; tiles: { tx: number; tz: number }[];
  } | null>(null);
  const refresh = useMutation({
    mutationFn: (vars: { force: boolean; tx?: number; tz?: number }) => api.refreshWorld(vars),
    onError: (e) => setRefreshError(e instanceof Error ? e.message : "The map data could not be pulled."),
    onSuccess: (result) => {
      setRefreshError(null);
      setRefreshOutcome(result);
      void queryClient.invalidateQueries({ queryKey: ["world"] });
    },
  });

  const data = worldQuery.data;
  const attempted = useRef(false);
  useEffect(() => {
    if (data && !data.world && !attempted.current) {
      attempted.current = true;
      refresh.mutate({ force: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const world = useMemo<WorldData | null>(() => {
    if (!data?.world) return null;
    try {
      return JSON.parse(data.world.payload) as WorldData;
    } catch {
      return null;
    }
  }, [data?.world]);

  if (!world || !data?.world) {
    const failed = refreshError != null && !refresh.isPending;
    return (
      <OneScreen maxWidth="100%">
        <OneScreen.Fill>
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-[#141a33] px-6 text-center text-[#eef1ff]">
            <div className="text-[11px] font-bold tracking-[0.3em] text-[#22d3ee]">NEW YORK CITY</div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight">Times Square</h1>
            {worldQuery.isPending || refresh.isPending ? (
              <>
                <div className="h-1.5 w-44 overflow-hidden rounded-full bg-white/12">
                  <div className="h-full w-1/2 animate-[slide_1.2s_ease-in-out_infinite] rounded-full bg-[#ff2e88]" />
                </div>
                <p className="max-w-xs text-sm leading-relaxed text-[#aab4d4]">
                  Pulling the real streets, towers and storefronts from OpenStreetMap. The first
                  pull can take a minute — after that the city opens instantly.
                </p>
              </>
            ) : (
              <>
                <p className="max-w-xs text-sm leading-relaxed text-[#aab4d4]">
                  {failed
                    ? "OpenStreetMap didn't answer, so there's no city to walk yet."
                    : "The city hasn't been pulled yet."}
                </p>
                {refreshError && <p className="max-w-xs text-xs text-[#ff9dbd]">{refreshError}</p>}
                <button
                  type="button"
                  onClick={() => refresh.mutate({ force: true })}
                  className="rounded-full bg-[#ff2e88] px-6 py-3 text-sm font-extrabold tracking-wide text-white transition active:scale-95"
                >
                  Pull the city
                </button>
              </>
            )}
            <style>{`@keyframes slide { 0% { transform: translateX(-100%);} 100% { transform: translateX(300%);} }`}</style>
          </div>
        </OneScreen.Fill>
      </OneScreen>
    );
  }

  return (
    <GameScreen
      world={world}
      fetchedAt={data.world.fetchedAt}
      osmTimestamp={data.world.osmTimestamp}
      source={data.world.source}
      discoveries={data.discoveries}
      status={data.status}
      refresh={refresh}
      refreshError={refreshError}
      refreshOutcome={refreshOutcome}
      clearRefreshError={() => setRefreshError(null)}
    />
  );
}

function GameScreen({
  world,
  fetchedAt,
  osmTimestamp,
  source,
  discoveries,
  status,
  refresh,
  refreshError,
  refreshOutcome,
  clearRefreshError,
}: {
  world: WorldData;
  fetchedAt: string;
  osmTimestamp: string | null;
  source: string;
  discoveries: string[];
  status: Parameters<typeof RefreshStatusLine>[0]["status"];
  refresh: { isPending: boolean; error: unknown; mutate: (vars: { force: boolean; tx?: number; tz?: number }) => void };
  refreshError: string | null;
  refreshOutcome: {
    checked: number; updated: number; skipped: number; failures: string[];
    area: boolean; tiles: { tx: number; tz: number }[];
  } | null;
  clearRefreshError: () => void;
}) {
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const topHudRef = useRef<HTMLDivElement>(null);
  const [topHud, setTopHud] = useState({ bottom: 326, width: 0 });
  const gameRef = useRef<GameHandle | null>(null);
  const [hud, setHud] = useState<HudUpdate | null>(null);
  const hudRef = useRef<HudUpdate | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  // On-screen controls are for every player, not only touch: the stick,
  // buttons, steering and pedals sit beside the keyboard on desktop too
  // (mouse pointers drive them the same way fingers do), because a
  // first-time desktop visitor should not have to guess the keys.
  const [started, setStarted] = useState(false);
  const [mode, setMode] = useState<TimeMode>(() => {
    try {
      const saved = localStorage.getItem("rwnyc-time-mode");
      return saved === "day" || saved === "live" || saved === "dusk" || saved === "custom" ? saved : "dusk";
    } catch { return "dusk"; }
  });
  /** Exact chosen time, minutes since midnight, behind the clock. */
  const [customMinutes, setCustomMinutes] = useState(() => {
    try {
      const n = Number(localStorage.getItem("rwnyc-custom-minutes"));
      return Number.isFinite(n) && n >= 0 && n < 1440 ? Math.round(n) : 720;
    } catch { return 720; }
  });
  const customMinutesRef = useRef(customMinutes);
  const [running, setRunning] = useState(false);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [panel, setPanel] = useState<"none" | "landmarks" | "info" | "go" | "time">("none");
  const [target, setTarget] = useState<Landmark | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // A long notice (a building record, with its photograph credit) is
  // reading matter, not a pill: rounded-full on ten lines spilled the
  // text past its own corners and the raw Wikimedia URL wrapped mid-
  // filename, unclickable, gone in nine seconds. It becomes a bounded
  // card the player dismisses, URL as a real source link.
  const [longNotice, setLongNotice] = useState<string | null>(null);
  const [dismissedLongNotice, setDismissedLongNotice] = useState<string | null>(null);
  const noticeText = hud?.notice ?? null;
  // Classify during render, not in an effect. The old copy-into-state
  // path let a building record paint once as the raw pill, and because
  // the game's nine-second timer still owned the same text, pressing ×
  // on the structured card revealed that raw pill again until the timer
  // expired. A long notice is now never eligible for the pill at all;
  // promotion transfers ownership to the card and clears the matching
  // game notice immediately.
  const isLongNotice = (text: string | null | undefined): text is string =>
    !!text && (text.length > 150 || text.includes("http"));
  const incomingLongNotice = isLongNotice(noticeText) && noticeText !== dismissedLongNotice
    ? noticeText : null;
  const visibleLongNotice = incomingLongNotice ?? longNotice;
  const dismissLongNotice = (text: string | null = visibleLongNotice) => {
    if (text) {
      setDismissedLongNotice(text);
      gameRef.current?.dismissNotice(text);
    }
    setLongNotice(null);
  };
  useEffect(() => {
    if (dismissedLongNotice && noticeText !== dismissedLongNotice) setDismissedLongNotice(null);
  }, [dismissedLongNotice, noticeText]);
  useEffect(() => {
    if (!incomingLongNotice) return;
    setLongNotice(incomingLongNotice);
    gameRef.current?.dismissNotice(incomingLongNotice);
  }, [incomingLongNotice]);
  useEffect(() => {
    // A setback owns the screen; an old building record must not be
    // waiting underneath it when the overlay lifts.
    if (hud?.setback && visibleLongNotice) dismissLongNotice(visibleLongNotice);
    // dismissLongNotice is intentionally read from this render: it must
    // clear the exact card that is visible when the setback lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud?.setback, visibleLongNotice]);
  const [gameError, setGameError] = useState<string | null>(null);
  const marking = useRef(new Set<string>());
  const [tilesData, setTilesData] = useState<WorldData[]>([world]);
  const tilesDataRef = useRef<WorldData[]>([world]);
  const tileFetches = useRef(new Map<string, Promise<WorldData | null>>());
  /** When the minimap may ask for a failed tile again, and how many
   * fetches in a row failed (exponential backoff). Explicit calls — a
   * teleport, a re-pull — always go through. */
  const tileFetchRetryAt = useRef(new Map<string, number>());
  const tileFetchStrikes = useRef(new Map<string, number>());
  const [gameNonce, setGameNonce] = useState(0);
  const startedRef = useRef(false);
  const modeRef = useRef<TimeMode>(mode);
  const targetRef = useRef<Landmark | null>(null);
  const refreshWasPending = useRef(false);
  // Address teleport
  const [address, setAddress] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [goResults, setGoResults] = useState<
    { label: string; detail: string; x: number; z: number; inCoverage: boolean }[]
  >([]);
  const [goNote, setGoNote] = useState<string | null>(null);
  // Scenic Route GPS: the same destination, four ways to get there.
  // Jump teleports; a yellow cab, a rideshare or GPS in a car you
  // hopped into drives the real streets. Subway and buses stay manual.
  const [goMode, setGoMode] = useState<"jump" | "taxi" | "rideshare" | "own">("jump");
  const [rideQuote, setRideQuote] = useState<{
    label: string; mode: "taxi" | "rideshare" | "own";
    quote: Awaited<ReturnType<typeof api.getRideQuote>>;
  } | null>(null);
  const [traveling, setTraveling] = useState<string | null>(null);
  const [inputReset, setInputReset] = useState(0);
  // Interaction picker state, keyed by what is in reach: walking up to a
  // new overlap (bus stop + subway stairs + a cart) starts compact again,
  // and a card the player collapsed stays collapsed while they stand there.
  const [cardState, setCardState] = useState<{ key: string; mode: "chip" | "compact" | "open" } | null>(null);
  const travelAbort = useRef<AbortController | null>(null);
  const travelingRef = useRef(false);
  const uiHoldRef = useRef(false);
  const placeSavedAt = useRef(0);
  const travelSeq = useRef(0);
  // Only the newest address search / ride quote may touch the panel:
  // a slow earlier answer used to replace newer
  // results, or offer a fare for a destination already abandoned.
  const searchSeq = useRef(0);
  const quoteSeq = useRef(0);
  // Notifications sit below the HUD that is actually on screen, not at a
  // guessed pixel row. Streaming, heat and earn rows change the phone
  // stack's height; the old fixed pill covered the address button and the
  // minimap whenever they did.
  useEffect(() => {
    const el = topHudRef.current;
    if (!el) return;
    const measure = () => setTopHud((prev) => {
      const next = { bottom: Math.ceil(el.offsetTop + el.offsetHeight), width: el.clientWidth };
      return prev.bottom === next.bottom && prev.width === next.width ? prev : next;
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const noticeTop = topHud.width > 0 ? topHud.bottom + 8 : 136;
  // One compact HUD for every phone (either orientation) and any narrow
  // pane: the old stack — location, Landmarks, Go, streaming, stats, Earn
  // — stood ~300px tall and covered a third of a 15 Pro Max, worse on
  // smaller phones. Same controls, one cluster, slimmer rows.
  const compactHud = COMPACT_DEVICE || (topHud.width > 0 && topHud.width < 640);

  const mark = useMutation({
    mutationFn: (landmark: string) => api.markDiscovery({ landmark }),
    onError: () => undefined,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["world"] }),
  });
  // Retried harder than the default: if this never lands the game runs on
  // a blank save, and without the hydration gate below its first autosave
  // would overwrite the player's real progress on the server.
  const progressQuery = useQuery({ queryKey: ["progress"], queryFn: () => api.getProgress({}), retry: 4 });
  const progressRef = useRef<PlayerProgress | null>(null);
  const hydrated = useRef(false);
  const epochRef = useRef(0);
  // A tab whose save was refused as pre-reset must never adopt the new
  // epoch and keep saving its old in-memory game. It stops persisting
  // until reload hydrates the post-reset state (or it resets itself).
  const staleTabRef = useRef(false);
  // One ordered queue for every save: serialized, requeued on failure,
  // keepalive on tab hide without jumping the line, and cancellable by
  // a reset (see guards.ts).
  const saveQueue = useRef(createSaveQueue<PlayerProgress>(async (progress, keepalive) => {
    if (staleTabRef.current) return;
    if (keepalive) {
      const sent = saveProgressKeepalive(progress, epochRef.current);
      if (sent) {
        const r = await sent;
        if (r.stale) {
          staleTabRef.current = true;
          setLongNotice("This game was reset in another tab. This tab has stopped saving so it cannot undo that reset — reload to play the current game.");
        }
        return;
      }
    }
    const r = await api.saveProgress({ progress, epoch: epochRef.current });
    if (r.stale) {
      staleTabRef.current = true;
      setLongNotice("This game was reset in another tab. This tab has stopped saving so it cannot undo that reset — reload to play the current game.");
    }
  }));
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") saveQueue.current.flush(true); };
    const onPageHide = () => saveQueue.current.flush(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);
  const [liveAt, setLiveAt] = useState({ x: world.spawn.x, z: world.spawn.z });
  // Sanitation follows the player's feet at 25 m precision, not the
  // 600 m neighbourhood anchor above: that anchor only moves after
  // ~700 m, so its schedule could belong to a polygon streets away.
  // Its own small query, so crossing a 25 m cell refreshes the
  // schedule alone and never refetches the whole live-city bundle.
  const sanitationCellOf = (x: number, z: number) => ({
    x: Math.round(x / 25) * 25, z: Math.round(z / 25) * 25,
  });
  const [sanitationAt, setSanitationAt] = useState(() =>
    sanitationCellOf(world.spawn.x, world.spawn.z));
  const liveQuery = useQuery({
    queryKey: ["live-city", Math.round(liveAt.x / 600), Math.round(liveAt.z / 600)],
    queryFn: () => api.getLiveCity({ x: liveAt.x, z: liveAt.z, sx: sanitationAt.x, sz: sanitationAt.z }),
    refetchInterval: 180_000,
    retry: 1,
  });
  const sanitationQuery = useQuery({
    queryKey: ["sanitation", sanitationAt.x, sanitationAt.z],
    queryFn: () => api.getSanitation({ x: sanitationAt.x, z: sanitationAt.z }),
    staleTime: 20 * 60_000,
    retry: 1,
  });
  useEffect(() => {
    const t = window.setInterval(() => {
      const at = hudRef.current;
      if (!at) return;
      setLiveAt((prev) => Math.hypot(at.x - prev.x, at.z - prev.z) > 700 ? { x: at.x, z: at.z } : prev);
      const cell = sanitationCellOf(at.x, at.z);
      setSanitationAt((prev) => cell.x === prev.x && cell.z === prev.z ? prev : cell);
    }, 5_000);
    return () => window.clearInterval(t);
  }, []);
  // The freshest sanitation answer wins over the bundle's: a null
  // from the 25 m query means no polygon here, and must not fall
  // back to a schedule the bundle fetched streets away.
  const liveCity = useMemo(() => liveQuery.data ? {
    ...liveQuery.data,
    nearby: { ...liveQuery.data.nearby,
      sanitation: sanitationQuery.data
        ? sanitationQuery.data.sanitation
        : liveQuery.data.nearby.sanitation },
  } : undefined, [liveQuery.data, sanitationQuery.data]);
  const sanitationHere = liveCity?.nearby.sanitation ?? null;
  useEffect(() => {
    if (liveCity) gameRef.current?.setLiveCity(liveCity);
  }, [liveCity]);
  useEffect(() => {
    // The server copy wins exactly once, whenever it lands — progress
    // the game emitted before it arrived must neither block it (the old
    // progressRef check did) nor be saved over it.
    if (progressQuery.data && !hydrated.current) {
      hydrated.current = true;
      epochRef.current = progressQuery.data.epoch;
      progressRef.current = progressQuery.data.progress;
      gameRef.current?.setProgress(progressQuery.data.progress);
    }
  }, [progressQuery.data]);
  const reset = useMutation({
    mutationFn: async () => {
      // A save still waiting on its timer (or in flight, or emitted by
      // the still-running game mid-reset) used to land AFTER the reset
      // and quietly resurrect the old game.
      return saveQueue.current.reset(async () => {
        const r = await api.resetGame({}); epochRef.current = r.epoch; staleTabRef.current = false; return r;
      });
    },
    onError: () => undefined,
    onSuccess: (result) => {
      hydrated.current = true;
      marking.current.clear();
      try { sessionStorage.removeItem("rwnyc-place"); } catch { /* best-effort */ }
      progressRef.current = result.progress;
      setLongNotice(null);
      setDismissedLongNotice(null);
      gameRef.current?.clearTransientEvents();
      gameRef.current?.setProgress(result.progress);
      void queryClient.invalidateQueries({ queryKey: ["world"] });
      void queryClient.invalidateQueries({ queryKey: ["progress"] });
    },
  });

  /** One tile fetch for the 3D streamer and the minimap alike, deduped
   * in flight. The minimap used to live on whatever the streamer happened
   * to request: a tile reused from the game's cache, evicted from React
   * state, held back by the density budget or failed once stayed dark on
   * the map while the city stood loaded — the blank tile under the
   * player's own dot. The map now asks for its visible tiles itself. */
  const fetchTileData = (tx: number, tz: number, fresh = false): Promise<WorldData | null> => {
    const key = `${tx},${tz}`;
    const held = tilesDataRef.current.find((t) => t.tx === tx && t.tz === tz);
    if (held && !fresh) return Promise.resolve(held);
    const inFlight = tileFetches.current.get(key);
    if (inFlight) return inFlight;
    const request = (async (): Promise<WorldData | null> => {
      try {
        const { tile } = await api.getTile({ tx, tz });
        // Null is outside the mapped region only; a failed pull throws
        // below, so callers can tell geography from a transient.
        if (!tile) { tileFetchRetryAt.current.set(key, Date.now() + 300_000); return null; }
        const parsed = JSON.parse(tile.payload) as WorldData;
        tileFetchRetryAt.current.delete(key);
        tileFetchStrikes.current.delete(key);
        // Retention by distance to the player, with every tile the
        // minimap can currently show pinned, plus the tile that just
        // arrived (a teleport destination is far from where the player
        // still stands). Desktop span can touch nine tiles; phone four.
        setTilesData((prev) => {
          const at = hudRef.current;
          const px = at?.x ?? parsed.spawn.x;
          const pz = at?.z ?? parsed.spawn.z;
          // Only a hair beyond the drawn span: a generous margin makes
          // the phone's 560 m map touch three 600 m tiles on an axis,
          // naming nine "pinned" tiles for a five-tile memory cap.
          const half = (COMPACT_DEVICE ? 560 : 780) / 2 + 10;
          const all = [...prev.filter((t) => !(t.tx === parsed.tx && t.tz === parsed.tz)), parsed];
          const dist = (t: WorldData) =>
            Math.hypot((t.bounds.minX + t.bounds.maxX) / 2 - px, (t.bounds.minZ + t.bounds.maxZ) / 2 - pz);
          const pinned = all.filter((t) => t === parsed ||
            (t.bounds.maxX >= px - half && t.bounds.minX <= px + half &&
             t.bounds.maxZ >= pz - half && t.bounds.minZ <= pz + half))
            .sort((a, b) => Number(b === parsed) - Number(a === parsed) || dist(a) - dist(b));
          const rest = all.filter((t) => !pinned.includes(t)).sort((a, b) => dist(a) - dist(b));
          const next = [...pinned, ...rest].slice(0, COMPACT_DEVICE ? 4 : 12);
          tilesDataRef.current = next;
          return next;
        });
        return parsed;
      } catch (error) {
        const strikes = (tileFetchStrikes.current.get(key) ?? 0) + 1;
        tileFetchStrikes.current.set(key, strikes);
        tileFetchRetryAt.current.set(key, Date.now() + retryDelayMs(strikes, 6000));
        throw error;
      } finally {
        tileFetches.current.delete(key);
      }
    })();
    tileFetches.current.set(key, request);
    return request;
  };
  const fetchTileRef = useRef(fetchTileData);
  fetchTileRef.current = fetchTileData;

  // The minimap keeps itself complete: every mapped tile its span touches
  // is requested nearest-first, a couple at a time, and a failure is
  // retried rather than left as permanent darkness.
  useEffect(() => {
    const ensure = () => {
      const at = hudRef.current;
      if (!at) return;
      // One large JSON parse at a time on a phone: if the 3D streamer is
      // already fetching, the map waits for the next check instead of
      // competing for the thread and memory in Times Square.
      if (COMPACT_DEVICE && tileFetches.current.size > 0) return;
      // Never behind walls, under a panel/keyboard, or during a teleport:
      // the minimap used to keep fetching and parsing dense tiles indoors
      // while the 3D streamer was deliberately paused for memory.
      if (COMPACT_DEVICE && (at.enclosed || uiHoldRef.current || travelingRef.current)) return;
      const half = (COMPACT_DEVICE ? 560 : 780) / 2;
      const tx0 = Math.floor((at.x - half - TILE_OFFSET) / TILE_SIZE);
      const tx1 = Math.floor((at.x + half - TILE_OFFSET) / TILE_SIZE);
      const tz0 = Math.floor((at.z - half - TILE_OFFSET) / TILE_SIZE);
      const tz1 = Math.floor((at.z + half - TILE_OFFSET) / TILE_SIZE);
      const missing: { tx: number; tz: number; d: number }[] = [];
      for (let tz = tz0; tz <= tz1; tz++) {
        const row = REGION_ROWS.find(([r]) => r === tz);
        if (!row) continue;
        for (let tx = tx0; tx <= tx1; tx++) {
          if (!row[1].some(([a, b]) => tx >= a && tx <= b)) continue;
          if (tilesDataRef.current.some((t) => t.tx === tx && t.tz === tz)) continue;
          if (tileFetches.current.has(`${tx},${tz}`)) continue;
          if (Date.now() < (tileFetchRetryAt.current.get(`${tx},${tz}`) ?? 0)) continue;
          missing.push({ tx, tz, d: Math.hypot(TILE_OFFSET + (tx + 0.5) * TILE_SIZE - at.x,
            TILE_OFFSET + (tz + 0.5) * TILE_SIZE - at.z) });
        }
      }
      missing.sort((a, b) => a.d - b.d);
      for (const m of missing.slice(0, COMPACT_DEVICE ? 1 : 2)) void fetchTileRef.current(m.tx, m.tz).catch(() => null);
    };
    ensure();
    const t = window.setInterval(ensure, 1800);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    let game: GameHandle | null = null;
    setGameError(null);
    setTilesData([world]);
    tilesDataRef.current = [world];
    try {
      game = createGame(containerRef.current, world, (next) => {
          hudRef.current = next;
          setHud(next);
          // Where you are, in case the WebView reloads under memory
          // pressure: progress is already durable on the server, and a
          // reload should hand back the same sidewalk, not Times Square.
          if (startedRef.current && next.restorable && Date.now() - placeSavedAt.current > 2000) {
            placeSavedAt.current = Date.now();
            try { sessionStorage.setItem("rwnyc-place", JSON.stringify({ x: next.x, z: next.z, y: next.y, at: Date.now() })); } catch { /* storage is best-effort */ }
          }
        }, {
        fetchTile: (tx, tz, fresh) => fetchTileRef.current(tx, tz, fresh),
        fetchBuilding: async (x, z, hint) =>
          (await api.getBuilding({ x, z, name: hint?.name ?? null, address: hint?.address ?? null, height: hint?.height ?? null })).building,
        rerouteRide: async (ask) => {
          const quote = await api.getRideQuote({ mode: ask.mode, from: ask.from, to: ask.to, avoid: ask.avoid });
          const option = quote.options.find((o) => (o.id === "scenic") === ask.scenic) ?? quote.options[0];
          return option ? { points: option.points, steps: option.steps, distanceM: option.distanceM, durationS: option.durationS } : null;
        },
        onProgress: (progress) => {
          // Never persist a default save over one the server has not
          // delivered yet, and never queue the old game during a reset.
          if (!hydrated.current || staleTabRef.current) return; // the queue itself holds callbacks during a reset
          progressRef.current = progress;
          saveQueue.current.queue(progress);
        },
        onSquareOne: () => {
          // One atomic reset through the save queue: a separate
          // discovery delete plus a debounced save could half-land, and
          // a setback before hydration was dropped and then overwritten
          // by the late query. Hydration is claimed first, so the old
          // response can never restore the old game.
          hydrated.current = true;
          setLongNotice(null);
          setDismissedLongNotice(null);
          marking.current.clear();
          void saveQueue.current.reset(async () => {
            const r = await api.resetGame({}); epochRef.current = r.epoch; staleTabRef.current = false;
            progressRef.current = r.progress; return r;
          }).then(() => {
            void queryClient.invalidateQueries({ queryKey: ["world"] });
            void queryClient.invalidateQueries({ queryKey: ["progress"] });
          }).catch(() => undefined); // queue keeps latest snapshot for retry
        },
      });
    } catch (e) {
      setGameError(e instanceof Error ? e.message : "3D could not start on this device.");
      return;
    }
    gameRef.current = game;
    // A rebuilt city inherits the session, never strands it: same light,
    // same beacon, and if you were playing, you are still playing. This is
    // the re-pull dead end, closed at the root.
    game.setMode(modeRef.current, customMinutesRef.current / 60);
    if (progressRef.current) game.setProgress(progressRef.current);
    if (targetRef.current) game.setBeacon({ x: targetRef.current.x, z: targetRef.current.z });
    if (startedRef.current) game.start();
    else {
      try {
        const saved = JSON.parse(sessionStorage.getItem("rwnyc-place") ?? "null") as { x: number; z: number; y?: number; at: number } | null;
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.z) && Date.now() - saved.at < 2 * 3600_000 &&
            Math.hypot(saved.x - world.spawn.x, saved.z - world.spawn.z) > 80) {
          startedRef.current = true; setStarted(true); game.start();
          travelingRef.current = true;
          void game.restorePlace(saved.x, saved.z, Number.isFinite(saved.y) ? saved.y : undefined).finally(() => { travelingRef.current = false; });
        }
      } catch { /* a bad saved place never blocks the city */ }
    }
    setLandmarks(pickLandmarks([world], game.streetPoint));
    (window as unknown as { __realWorld?: GameHandle }).__realWorld = game;
    return () => {
      game?.dispose();
      if (gameRef.current === game) gameRef.current = null;
    };
    // Built once. A re-pulled area swaps its tiles in through the
    // streaming slices (below) — rebuilding the whole game for a fresh
    // snapshot was a long synchronous block and a memory spike.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameNonce]);

  // The landmark hunt grows with the streamed city, and never shrinks
  // when a neighborhood unloads behind you.
  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;
    const fresh = pickLandmarks(tilesData, game.streetPoint);
    setLandmarks((prev) => {
      const known = new Set(prev.map((l) => l.name));
      const added = fresh.filter((l) => !known.has(l.name));
      return added.length ? [...prev, ...added] : prev;
    });
  }, [tilesData]);

  /** Manual re-pull is one neighborhood — the tile underfoot plus its
   * immediate neighbors. The stored city stays the daily job's work. */
  const repullArea = () => {
    const x = hud?.x ?? world.spawn.x;
    const z = hud?.z ?? world.spawn.z;
    refresh.mutate({
      force: true,
      tx: Math.floor((x - TILE_OFFSET) / TILE_SIZE),
      tz: Math.floor((z - TILE_OFFSET) / TILE_SIZE),
    });
  };
  const swappedOutcome = useRef<unknown>(null);
  useEffect(() => {
    if (!refreshOutcome?.area || swappedOutcome.current === refreshOutcome) return;
    swappedOutcome.current = refreshOutcome;
    gameRef.current?.replaceTiles(refreshOutcome.tiles);
  }, [refreshOutcome]);

  // However a re-pull ends, the player lands back in the game: panel
  // closed, play resumed if it was under way, start card waiting if not.
  useEffect(() => {
    if (refresh.isPending) {
      refreshWasPending.current = true;
      return;
    }
    if (!refreshWasPending.current) return;
    refreshWasPending.current = false;
    setPanel("none");
    if (startedRef.current) gameRef.current?.start();
    setToast(
      refreshError
        ? null // the banner below carries the reason and the retry
        : refreshOutcome && refreshOutcome.failures.length
          ? `This area re-pulled — ${refreshOutcome.updated} of ${refreshOutcome.checked} tiles updated, ${refreshOutcome.failures.length} kept their previous map`
          : refreshOutcome && refreshOutcome.updated === 0
            ? "This area already current"
            : refreshOutcome
              ? `This area re-pulled — ${refreshOutcome.updated} tiles updated`
              : "This area re-pulled",
    );
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [refresh.isPending, refreshError, refreshOutcome]);

  // Each place carries its own found radius: a theatre doorway is
  // found from its sidewalk, a park from anywhere inside it.
  useEffect(() => {
    if (!hud || !started) return;
    for (const lm of landmarks) {
      if (foundSet.has(lm.name) || marking.current.has(lm.name)) continue;
      if (Math.hypot(lm.x - hud.x, lm.z - hud.z) < lm.radius) {
        marking.current.add(lm.name);
        mark.mutate(lm.name);
        gameRef.current?.awardLandmark(lm.name);
        chime();
        setToast(`You found ${lm.name}`);
        if (target?.name === lm.name) {
          setTarget(null);
          targetRef.current = null;
          gameRef.current?.setBeacon(null);
        }
        window.setTimeout(() => setToast(null), 4200);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud, started, landmarks, discoveries]);

  useEffect(() => {
    // M is the map, as the minimap hint and controls say. Radio is N.
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyM" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      setMapOpen((open) => !open);
      setPanel("none");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const held = panel !== "none" || mapOpen;
    uiHoldRef.current = held;
    gameRef.current?.setUiHold(held);
  }, [panel, mapOpen]);
  const start = () => {
    startedRef.current = true;
    setStarted(true);
    gameRef.current?.start();
  };
  const chooseMode = (next: TimeMode, minutes = customMinutesRef.current) => {
    setMode(next);
    modeRef.current = next;
    try {
      localStorage.setItem("rwnyc-time-mode", next);
      localStorage.setItem("rwnyc-custom-minutes", String(minutes));
    } catch { /* preference only */ }
    gameRef.current?.setMode(next, minutes / 60);
  };
  const toggleMode = () => {
    resetControls();
    chooseMode(mode === "day" ? "dusk" : mode === "dusk" ? "live" : "day");
  };
  const chooseExactTime = (minutes: number) => {
    const n = Math.max(0, Math.min(1439, Math.round(minutes)));
    setCustomMinutes(n);
    customMinutesRef.current = n;
    chooseMode("custom", n);
  };
  const toggleRun = () => {
    const next = !running;
    setRunning(next);
    gameRef.current?.setRun(next);
  };
  // Held driving controls, each finger on its own pointer: gas and steering
  // together, brake mid-turn, exactly like the stick and JUMP.
  const held = useRef({ left: false, right: false, gas: false, brake: false });
  const hold = (key: keyof typeof held.current) => (down: boolean) => {
    held.current[key] = down;
    gameRef.current?.setSteer((held.current.right ? 1 : 0) - (held.current.left ? 1 : 0));
    gameRef.current?.setPedals(held.current.gas, held.current.brake);
  };
  /** UI controls interrupt touches on iOS — the day/night toggle froze a
   * held stick in playtest. Every toggle and panel first releases all
   * movement input; a finger still down reclaims the stick the moment it
   * moves, so nothing latches and nothing needs a car to reset it. */
  const resetControls = () => {
    held.current = { left: false, right: false, gas: false, brake: false };
    gameRef.current?.setJoystick(0, 0);
    gameRef.current?.setSteer(0);
    gameRef.current?.setPedals(false, false);
    setInputReset((n) => n + 1);
  };
  const showPanel = (next: "none" | "landmarks" | "info" | "go" | "time") => {
    resetControls();
    // One surface at a time, however fast the taps land: inside 214
    // Sullivan the building card, its long record notice and Go stacked
    // up and the pane refreshed twice. Opening a panel closes the map,
    // slims the interaction card back down, and drops the keyboard;
    // notices and toasts wait until no panel is open.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (next !== "none") {
      setMapOpen(false);
      dismissLongNotice();
      setCardState((prev) => (prev?.mode === "open" ? { key: prev.key, mode: "compact" } : prev));
    }
    setPanel(next);
    if (next === "none") window.setTimeout(() => gameRef.current?.focusGame(), 0);
  };
  /** Exact time is its own modal, and the upper-left clock is its one
   * door: an inline section of the info panel was tried and the
   * player preferred the modal, with no second copy of the slider
   * among the info pills. Tapping the clock again puts it away. */
  const openExactTime = () => showPanel(panel === "time" ? "none" : "time");
  const closeMap = () => {
    setMapOpen(false);
    window.setTimeout(() => gameRef.current?.focusGame(), 0);
  };
  useEffect(() => {
    const onBlur = () => resetControls();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") resetControls();
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("pagehide", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const driving = !!hud?.driving;
  const aimAt = (lm: Landmark | null) => {
    setTarget(lm);
    targetRef.current = lm;
    gameRef.current?.setBeacon(lm ? { x: lm.x, z: lm.z } : null);
    setPanel("none");
    if (lm && !started) start();
  };

  const travelTo = async (hit: { label: string; detail?: string; x: number; z: number; inCoverage: boolean }) => {
    if (!hit.inCoverage) return;
    if ((hudRef.current?.progress.wanted ?? 0) >= 1) {
      setGoNote("Wanted — quick travel is disabled. Escape in the city: break contact, duck into the subway, ride away.");
      return;
    }
    // Newest address wins: the old trip is aborted and its late
    // completion is ignored by sequence, in step with the game's own
    // teleport generation.
    const seq = ++travelSeq.current;
    travelAbort.current?.abort();
    setTraveling(hit.label); travelingRef.current = true;
    setPanel("none"); // the traveling card owns the top slot, Cancel included
    setGoNote(null);
    const controller = new AbortController();
    travelAbort.current = controller;
    // Bounded, always: a tile that will not come says so and hands the
    // controls back, instead of a loading card with no exit.
    const timer = window.setTimeout(() => controller.abort(), 90_000);
    // Label and detail travel separately: arrival judges decks by
    // the label alone, so a bridge park is never its bridge and a
    // bridge whose detail mentions a park is still its promenade.
    const ok = (await gameRef.current?.teleport(hit.x, hit.z, controller.signal, { label: hit.label, detail: hit.detail })) ?? false;
    window.clearTimeout(timer);
    if (seq !== travelSeq.current) return; // a newer trip owns the card
    travelAbort.current = null;
    setTraveling(null); travelingRef.current = false;
    if (!ok && controller.signal.aborted) {
      setGoNote(
        `The streets around ${hit.label} took too long to load, so nothing moved. Tap it again to retry, or pick another address.`,
      );
      setPanel("go");
      return;
    }
    if (ok) {
      setPanel("none");
      setGoResults([]);
      setAddress(""); // ready for the next address
      setAddressError(null);
      if (!startedRef.current) start();
      setToast(`You're at ${hit.label}`);
      window.setTimeout(() => setToast(null), 4200);
    } else {
      setGoNote(
        `That part of the map wouldn't load just now. You're still where you were — tap ${hit.label} again to retry.`,
      );
      setPanel("go");
    }
  };
  const search = useMutation({
    mutationFn: ({ query }: { query: string; seq: number }) =>
      api.geocode({ query, near: hud ? { x: hud.x, z: hud.z } : undefined }),
    onError: (e, v) => {
      if (v.seq === searchSeq.current)
        setGoNote(e instanceof Error ? e.message : "The address lookup didn't answer. Try again.");
    },
    onSuccess: (result, v) => {
      if (v.seq !== searchSeq.current) return; // a newer search owns the panel
      // Typed addresses always show their choices; quick jumps never come
      // through here at all — they travel on their own coordinates.
      setGoResults(result.results);
      setGoNote(result.note);
    },
  });
  const quoteRide = useMutation({
    mutationFn: async ({ hit }: { hit: { label: string; x: number; z: number }; seq: number }) => {
      const mode = goMode === "jump" ? "taxi" : goMode;
      const here = hudRef.current;
      if (!here) throw new Error("The city is still waking up — try again in a second.");
      const quote = await api.getRideQuote({ mode, from: { x: here.x, z: here.z }, to: { x: hit.x, z: hit.z }, avoid: here.closures });
      return { label: hit.label, mode, quote };
    },
    onError: (e, v) => {
      if (v.seq === quoteSeq.current)
        setGoNote(e instanceof Error ? e.message : "The route planner didn't answer. Try again.");
    },
    onSuccess: (result, v) => {
      if (v.seq !== quoteSeq.current) return; // mode or destination moved on
      if (result.quote.note || result.quote.options.length === 0) {
        setRideQuote(null);
        setGoNote(result.quote.note ?? "No drivable route came back for that.");
      } else {
        setGoNote(null);
        setRideQuote(result);
      }
    },
  });
  const chooseDestination = (hit: { label: string; detail?: string; x: number; z: number; inCoverage: boolean }) => {
    if (!hit.inCoverage) return;
    if (goMode === "jump") { void travelTo(hit); return; }
    if (goMode === "own" && hudRef.current?.drivingType !== "car") {
      setGoNote("Hop into a car first — GPS needs a wheel to take. Any car on the street will do.");
      return;
    }
    if (goMode !== "own" && hudRef.current?.driving) {
      setGoNote("Get out of the car first, then hail one — or pick GPS and keep this car, free.");
      return;
    }
    if (hudRef.current?.enclosed) {
      setGoNote("Head outside first — cabs do not come down the subway stairs.");
      return;
    }
    setRideQuote(null); setGoNote(null);
    quoteRide.mutate({ hit, seq: ++quoteSeq.current });
  };
  const submitAddress = () => {
    if (address.trim().length < 2) {
      setAddressError("Type an address, a corner, or a place name first.");
      return;
    }
    setAddressError(null);
    setGoNote(null);
    // A new address retires the old destination outright: its quote
    // stops being actionable and a quote still in flight for it can
    // no longer land. Nobody hails a cab to where they just replaced.
    quoteSeq.current++;
    setRideQuote(null);
    setGoResults([]);
    // The typed address stays until a trip actually succeeds: a
    // failed lookup that eats the text makes the player retype it.
    const query = address.trim();
    search.mutate({ query, seq: ++searchSeq.current });
  };

  const cityTotals = {
    buildings: tilesData.reduce((n, t) => n + t.buildings.length, 0),
    streets: tilesData.reduce((n, t) => n + t.roads.filter((r) => r.name).length, 0),
    places: tilesData.reduce((n, t) => n + t.places.length, 0),
  };
  // Found is a fact about the player, not about which tiles are
  // loaded: count the stored discoveries against the fixed hunt,
  // under canonical names, whether or not that neighborhood has
  // streamed in this session.
  const foundSet = new Set(
    discoveries.map(canonicalLandmarkName).filter((n): n is string => !!n));
  const foundCount = foundSet.size;
  const targetDist = target && hud ? Math.round(Math.hypot(target.x - hud.x, target.z - hud.z)) : null;
  const cardKey = hud?.transit ? `${hud.transit.title}|${hud.transit.actions.map((a) => a.id).join("|")}` : "";
  const cardMode = cardState?.key === cardKey ? cardState.mode : "compact";
  const cardAction = hud?.transit?.actions[Math.min(hud.transit.selected ?? 0, Math.max(0, hud.transit.actions.length - 1))];
  // Just clear of the thumbs that are actually on screen, not a fixed
  // 210px: JUMP ends at 92, PUNCH/KICK at 144, a held item's row at 196.
  const cardBottom = !hud?.controls.fight ? 100 : hud.progress.heldItem ? 204 : 152;
  // One owner per HUD slot (hudLayers.ts): the interaction card, the
  // near-vehicle pill, the dead-engine card and the radio name used to
  // share the bottom center and paint over each other — the Hyatt
  // guest-corridor card over "Ride the motorcycle", the radio over
  // whatever card a car was showing. Top notices likewise stacked at
  // guessed offsets that wrapped text overran. Now each slot picks a
  // single winner and the rest wait their turn.
  const topSlot = topHudSlot({
    gameError: !!gameError, panelOpen: panel !== "none", mapOpen,
    setback: !!hud?.setback, traveling: !!traveling,
    refreshError: !!refreshError && !refresh.isPending,
    progressError: progressQuery.isError,
    longNotice: !!visibleLongNotice, toast: !!toast,
    notice: !!hud?.notice && !isLongNotice(hud.notice),
    fare: started && !!hud?.fare,
  });
  // The mission banner is persistent, not a slot winner: a landmark
  // stamp or toast used to replace it and the player lost the fare.
  // It stays up (compact, one line) and transient notices stack
  // below it; only panels, the map, a setback or travel hide it.
  const missionBanner = started && !!hud?.fare &&
    !["gameError", "traveling", "none"].includes(topSlot);
  const noticeStackTop = noticeTop + (missionBanner && topSlot !== "fare" ? 44 : 0);
  const bottomSlot = bottomHudSlot({
    // The info and Go panels are not modals: the joystick and the
    // interaction menu stay up under them (info 2026-12-19, Go
    // 2026-12-20). The landmarks panel still owns the bottom slot.
    started, panelOpen: panel === "landmarks", mapOpen,
    setback: !!hud?.setback, transitCard: !!hud?.transit,
    nearVehicle: !!hud?.nearCar, driving,
    engineDead: !!hud?.engineDead, stuck: !!hud?.stuck, radio: !!hud?.radio,
  });
  const exactMinutes = mode === "custom" ? customMinutes : mode === "day" ? 930 : mode === "dusk" ? 1122 : clockLabelMinutes(hud?.clock ?? "", customMinutes);
  const mapDate = new Date(osmTimestamp ?? fetchedAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <OneScreen maxWidth="100%">
      <OneScreen.Fill
        className="game-shell relative overflow-hidden bg-[#141a33] text-[#eef1ff]"
        onContextMenu={(e) => {
          if (!(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault();
        }}
        onClickCapture={(e) => {
          // A clicked HUD button must not keep the keyboard: Enter to
          // enter a car once also toggled day/dusk, because the toggle
          // was still focused. Pointer clicks blur; keyboard activation
          // (detail 0) keeps its focus for accessibility.
          if (e.detail > 0 && e.target instanceof HTMLElement) {
            const button = e.target.closest("button");
            if (button) window.setTimeout(() => button.blur(), 0);
          }
        }}
      >
        <div ref={containerRef} className="absolute inset-0 select-none" aria-label="3D New York City" />

        {topSlot === "gameError" && gameError && (
          <div className="absolute inset-x-4 z-30 rounded-2xl bg-[#3a1020]/95 p-4 text-sm text-[#ffd7e4]" style={{ top: noticeTop }}>
            <p>The 3D city could not start: {gameError}</p>
            <button
              type="button"
              onClick={() => setGameNonce((n) => n + 1)}
              className="mt-3 rounded-full bg-[#ff2e88] px-5 py-2.5 text-sm font-extrabold text-white transition active:scale-95"
            >
              Try again
            </button>
          </div>
        )}

        {/* Top band: where you are, and the tools — one compact cluster.
            Location, Landmarks and Go share a plate, streaming is a dot
            while tiles build, vitals are one slim bar, and the minimap
            shrinks on phones (tap it for the whole city, as before). */}
        <div ref={topHudRef} className="hud-frame pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2">
          <div className="flex min-w-0 max-w-[330px] flex-1 flex-col items-start gap-1.5">
          <div className={`${plate} w-full max-w-full rounded-2xl px-3 py-2`}>
            <div className="flex items-center gap-2">
              <div className={`font-display min-w-0 flex-1 truncate leading-tight font-extrabold tracking-tight ${compactHud ? "text-[15px]" : "text-[17px]"}`}>
                {hud?.street ?? hud?.area ?? "New York City"}
              </div>
              {hud && hud.streaming > 0 && (
                <span role="status" aria-label={`Streaming New York, ${countOf(hud.loadedTiles, "area", "areas")} built`} className="flex shrink-0 items-center gap-1.5 text-[10px] font-bold whitespace-nowrap text-[#aab4d4]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#22d3ee]" />
                  {!compactHud && `Streaming… ${hud.streaming} to go`}
                </span>
              )}
              <button
                type="button"
                onClick={openExactTime}
                aria-label={`New York time ${sceneClockLabel(mode, hud?.clock ?? "", customMinutes)}. Set an exact time`}
                className="pointer-events-auto inline-flex h-8 w-[74px] shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/6 p-0 text-center text-[11px] font-extrabold whitespace-nowrap text-[#c3cbe6] tabular-nums transition hover:bg-white/14 hover:text-white active:scale-95"
              >
                {sceneClockLabel(mode, hud?.clock ?? "", customMinutes)}
              </button>
            </div>
            <div className="truncate text-[11px] text-[#aab4d4]">
              {target && targetDist != null ? (
                <span className="font-bold text-[#22d3ee]">
                  → {target.name} · {fmtDist(targetDist)}
                </span>
              ) : hud?.nearest ? (
                <>
                  <span style={{ color: kindColor(hud.nearest.kind) }}>●</span> {hud.nearest.name} ·{" "}
                  {Math.round(hud.nearest.dist)} m
                </>
              ) : (
                hud?.area ?? "Times Square"
              )}
            </div>
            {hud?.atEdge && (
              <div className="mt-0.5 text-[11px] font-bold text-[#ffd166]">
                Edge of the mapped city — for now.
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                className={hudAction}
                onClick={() => showPanel(panel === "landmarks" ? "none" : "landmarks")}
              >
                Landmarks
                <span className="rounded-full bg-[#ff2e88] px-1.5 text-[11px] font-extrabold text-white">
                  {foundCount}/{LANDMARK_TOTAL}
                </span>
              </button>
              <button
                type="button"
                className={hudAction}
                aria-label="Go to an address"
                onClick={() => showPanel(panel === "go" ? "none" : "go")}
              >
                {compactHud ? "Go to…" : "Go to an address"}
              </button>
            </div>
          </div>
          {started && hud && (
            <button
              type="button"
              onClick={() => { showPanel("info"); window.setTimeout(() => jumpToInfoSection("info-progress", false), 60); }}
              aria-label={`Health ${Math.round(hud.progress.health)}, energy ${Math.round(hud.swimEnergy)} percent, score ${hud.progress.score}, cash ${hud.progress.cash} dollars. Open your city progress`}
              className={`${plate} pointer-events-auto max-w-full rounded-full px-3 py-1.5 text-left text-[11px] font-extrabold transition active:scale-[0.98]`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                {!compactHud && <span className="text-[8px] font-extrabold tracking-[0.14em] text-[#aab4d4]">HEALTH</span>}
                <span className={`h-2 overflow-hidden rounded-full bg-white/15 ${compactHud ? "w-8" : "w-16"}`}>
                  <span className={`block h-full ${hud.progress.health < 30 ? "bg-[#ff5d5d]" : "bg-[#2ee06e]"}`} style={{ width: `${Math.max(0, Math.min(100, hud.progress.health))}%` }} />
                </span>
                <span className="tabular-nums">{Math.round(hud.progress.health)}</span>
                {!compactHud && <span className="text-[8px] font-extrabold tracking-[0.14em] text-[#aab4d4]">ENERGY</span>}
                <span className={`h-2 overflow-hidden rounded-full bg-white/15 ${compactHud ? "w-5" : "w-10"}`}>
                  <span className="block h-full bg-[#22d3ee]" style={{ width: `${Math.max(0, Math.min(100, hud.swimEnergy))}%` }} />
                </span>
                {!compactHud && <span className="text-[8px] font-extrabold tracking-[0.14em] text-[#aab4d4]">SCORE</span>}
                <span className="tabular-nums">{hud.progress.score.toLocaleString()}</span>
                <span className="text-[#2ee06e] tabular-nums">${hud.progress.cash}</span>
              </div>
              {(hud.progress.wanted > 0.02 || hud.progress.heldItem || hud.swimming || hud.sickSeconds > 0 || hud.buzz || hud.cleanliness < 100) && (
                <div className="mt-0.5 flex gap-2 truncate">
                  {hud.progress.wanted >= 1 ? <span className="text-[#ffd166]" aria-label={`Wanted level ${Math.floor(hud.progress.wanted)}`}>{"★".repeat(Math.min(5, Math.floor(hud.progress.wanted)))}</span> : hud.progress.wanted > 0.02 ? <span className="text-[#ffb86b]" aria-label="Police heat building, no star yet">Heat {"▰".repeat(Math.max(1, Math.round(hud.progress.wanted * 5)))}{"▱".repeat(Math.max(0, 5 - Math.round(hud.progress.wanted * 5)))}</span> : null}
                  {hud.progress.heldItem && <span className="truncate text-[#aab4d4]">Holding {hud.progress.heldItem.replace(/-/g, " ")}</span>}
                  {hud.swimming && <span className="text-[#22d3ee]">Swim {Math.round(hud.swimEnergy)}%</span>}
                  {hud.sickSeconds > 0 && <span className="text-[#a3e635]" aria-label={`Sick from street food, ${hud.sickSeconds} seconds left`}>Sick · {hud.sickSeconds}s</span>}
                  {hud.buzz && <span className="text-[#a3e635]">{hud.buzz}</span>}
                  {hud.cleanliness < 100 && <span className="text-[#d8a878]" aria-label={`Shoes ${hud.cleanliness} percent clean`}>Shoes · {hud.cleanliness}% clean</span>}
                </div>
              )}
            </button>
          )}
          {started && hud?.opportunity && (
            <button
              type="button"
              onClick={() => { gameRef.current?.transitAction(hud.opportunity?.action ?? "earn:busk"); gameRef.current?.focusGame(); }}
              aria-label={`Earn money: ${hud.opportunity.label}${hud.opportunity.dist > 4 ? `, ${Math.round(hud.opportunity.dist)} meters` : ""}`}
              className="pointer-events-auto max-w-full truncate rounded-full border border-[#2ee06e]/50 bg-[#0b0e1a]/85 px-3 py-1 text-left text-[11px] font-extrabold text-[#d8ffe4] backdrop-blur-md transition active:scale-95"
            >
              <span className="text-[#2ee06e]">$ Earn</span>
              {compactHud
                ? hud.opportunity.dist > 4 ? ` · ${Math.round(hud.opportunity.dist)} m` : " here"
                : ` · ${hud.opportunity.label}${hud.opportunity.dist > 4 ? ` · ${Math.round(hud.opportunity.dist)} m` : ""}`} ›
            </button>
          )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <div className="flex gap-1.5">
              <button
                type="button"
                className="pointer-events-auto flex h-9 w-[78px] items-center justify-center gap-1.5 rounded-full border border-white/14 bg-[#0b0e1a]/82 px-2.5 text-[12px] font-bold tracking-wide whitespace-nowrap text-[#eef1ff] backdrop-blur-md transition active:scale-95"
                onClick={toggleMode}
                aria-label={`Time mode: ${mode}. Switch to ${mode === "day" ? "dusk" : mode === "dusk" ? "live New York time" : "daylight"}`}
              >
                {mode === "live" ? (
                  <><span className="h-2 w-2 rounded-full bg-[#ff5d5d]" />Live</>
                ) : mode === "day" ? "Day" : mode === "custom" ? "Custom" : "Dusk"}
              </button>
              <button
                type="button"
                className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border border-white/14 bg-[#0b0e1a]/82 text-[12px] font-bold text-[#eef1ff] backdrop-blur-md transition active:scale-95"
                onClick={() => showPanel(panel === "info" ? "none" : "info")}
                aria-label="About this city and controls"
              >
                i
              </button>
            </div>
            <button
              type="button"
              aria-label="Open the city map"
              className="pointer-events-auto rounded-2xl transition active:scale-95"
              onClick={() => {
                resetControls();
                if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
                setPanel("none");
                dismissLongNotice();
                setCardState((prev) => (prev?.mode === "open" ? { key: prev.key, mode: "compact" } : prev));
                setMapOpen(true);
              }}
            >
              <Minimap tiles={tilesData} hud={hud} landmarks={landmarks} discoveries={discoveries} target={target} compact={compactHud} />
            </button>
            {started && (
              // Top cluster, clear of steering and pedals, and pointer-down
              // like the horn: a held driving finger can never swallow the
              // click a zoom tap was waiting for.
              <div className="flex gap-1.5" role="group" aria-label="Camera zoom">
                <button
                  type="button"
                  aria-label="Zoom camera out"
                  className="pointer-events-auto flex h-9 w-9 touch-none items-center justify-center rounded-full border border-white/14 bg-[#0b0e1a]/82 text-base font-bold text-[#eef1ff] backdrop-blur-md transition select-none active:scale-95"
                  onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); gameRef.current?.zoomCamera(1); }}
                  onClick={(e) => { if (e.detail === 0) gameRef.current?.zoomCamera(1); gameRef.current?.focusGame(); }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Zoom camera in"
                  className="pointer-events-auto flex h-9 w-9 touch-none items-center justify-center rounded-full border border-white/14 bg-[#0b0e1a]/82 text-base font-bold text-[#eef1ff] backdrop-blur-md transition select-none active:scale-95"
                  onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); gameRef.current?.zoomCamera(-1); }}
                  onClick={(e) => { if (e.detail === 0) gameRef.current?.zoomCamera(-1); gameRef.current?.focusGame(); }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Panels */}
        {panel === "landmarks" && (
          <div className={`${plate} absolute right-3 z-30 w-[min(320px,calc(100%-24px))] overflow-y-auto rounded-3xl p-4`} style={{ top: noticeTop, maxHeight: `calc(100% - ${noticeTop + 12}px)` }}>
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex items-baseline justify-between rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/95 px-4 pt-4 pb-2">
              <h2 className="font-display text-lg font-extrabold tracking-tight">Walk New York</h2>
              <button type="button" aria-label="Close landmarks" onClick={() => showPanel("none")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0 text-[#aab4d4] transition hover:bg-white/12 hover:text-white active:scale-95">
                <CloseIcon />
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">
              Real places from the map data, nearest first. The hunt is {LANDMARK_TOTAL} places; the ones below have streamed in so far, and more join the list as you explore. Pick one and a beacon rises over it; get close to find it. Distances read to the edge of each place, the same measure the list sorts by — 0 m means you are in it.
            </p>
            <ul className="mt-3 space-y-1">
              {[...landmarks]
                .sort((a, b) => hud
                  ? landmarkEdgeDist(Math.hypot(a.x - hud.x, a.z - hud.z), a.radius) - landmarkEdgeDist(Math.hypot(b.x - hud.x, b.z - hud.z), b.radius) || a.name.localeCompare(b.name)
                  : a.name.localeCompare(b.name))
                .map((lm) => {
                const found = foundSet.has(lm.name);
                const dist = hud ? landmarkEdgeDist(Math.hypot(lm.x - hud.x, lm.z - hud.z), lm.radius) : null;
                return (
                  <li key={lm.name}>
                    <button
                      type="button"
                      onClick={() => aimAt(target?.name === lm.name ? null : lm)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition active:scale-[0.98] ${target?.name === lm.name ? "bg-[#22d3ee]/18" : "hover:bg-white/6"}`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${found ? "bg-[#ff2e88] text-white" : "border border-white/30 text-transparent"}`}
                      >
                        ✓
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-sm font-bold ${found ? "text-[#aab4d4] line-through decoration-[#ff2e88]/60" : ""}`}>
                          {lm.name}
                        </span>
                        <span className="block text-[11px] text-[#aab4d4] capitalize">{kindLabel(lm.kind)}</span>
                      </span>
                      {dist != null && <span className="text-xs font-bold text-[#22d3ee] tabular-nums">{fmtDist(dist)}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {foundCount === LANDMARK_TOTAL && (
              <p className="mt-3 text-sm font-bold text-[#ffd166]">
                Every landmark found. The whole city, walked.
              </p>
            )}
            {foundCount > 0 && (
              <button type="button" onClick={() => reset.mutate()} className="mt-3 text-xs font-bold text-[#aab4d4] underline underline-offset-2">
                Start the walk over
              </button>
            )}
          </div>
        )}

        {/* Exact time, its own modal under the clock that opens it —
            the only copy of the slider in the game. One surface at a
            time like every panel, so notices wait and the map closes;
            the stick and buttons stay up under it, as they do under
            the info and Go panels. */}
        {panel === "time" && (
          <div role="dialog" aria-label="Exact time" className={`${plate} absolute left-3 z-30 w-[min(330px,calc(100%-24px))] overflow-y-auto rounded-3xl p-4 text-sm`} style={{ top: noticeTop, maxHeight: `calc(100% - ${noticeTop + 12}px)` }}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display min-w-0 text-lg font-extrabold tracking-tight">Exact time</h2>
              <button type="button" aria-label="Close exact time" onClick={() => showPanel("none")} className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0 text-[#aab4d4] transition hover:bg-white/12 hover:text-white active:scale-95">
                <CloseIcon />
              </button>
            </div>
            <div className="font-display mt-1 text-3xl font-extrabold tracking-tight tabular-nums">
              {sceneClockLabel(mode, hud?.clock ?? "", customMinutes)}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">
              Today in New York at the time you pick — sun, opening hours and crowds follow it; live feeds stay live.
            </p>
            <input
              type="range"
              min={0}
              max={1439}
              step={1}
              value={exactMinutes}
              onChange={(e) => chooseExactTime(Number(e.target.value))}
              aria-label="Exact time of day"
              aria-valuetext={exactTimeLabel(exactMinutes)}
              className="mt-2 h-11 w-full accent-[#22d3ee]"
            />
            <div className="flex justify-between text-[10px] font-bold text-[#8b95b8] tabular-nums">
              <span>12:00 AM</span><span>6:00 AM</span><span>12:00 PM</span><span>6:00 PM</span><span>11:59 PM</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {([["Sunrise", 390], ["Noon", 720], ["Golden hour", 1050], ["Dusk", 1122], ["Midnight", 0]] as [string, number][]).map(([label, minutes]) => (
                <button key={label} type="button" onClick={() => chooseExactTime(minutes)}
                  aria-pressed={mode === "custom" && customMinutes === minutes}
                  className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${mode === "custom" && customMinutes === minutes ? "bg-[#22d3ee] text-[#04222b]" : "border border-white/18 text-[#c3cbe6]"}`}>
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => chooseMode("live")}
              className="mt-3 w-full rounded-full bg-[#ff2e88] py-2.5 text-sm font-extrabold text-white transition active:scale-95">
              Back to Live
            </button>
          </div>
        )}

        {panel === "info" && (
          <div id="info-panel" className={`${plate} absolute right-3 z-30 w-[min(330px,calc(100%-24px))] overflow-x-hidden overflow-y-auto rounded-3xl p-4 text-sm [overflow-wrap:anywhere]`} style={{ top: noticeTop, maxHeight: `calc(100% - ${noticeTop + 178}px)` }}>
            {/* Title, close and the section pills pin as one block, the
                same shape as the Go panel: however deep into the city
                you have scrolled, Your city / Right now / Money /
                Passport / Controls stay at hand to jump between,
                and the close never scrolls away either. Exact time
                is not a pill here: it is the clock's own modal. */}
            <div id="info-panel-header" className="sticky -top-4 z-10 -mx-4 -mt-4 rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/95 px-4 pt-4 pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display min-w-0 text-lg font-extrabold tracking-tight">This city is the real one</h2>
                <button type="button" aria-label="Close info" onClick={() => showPanel("none")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0 text-[#aab4d4] transition hover:bg-white/12 hover:text-white active:scale-95">
                  <CloseIcon />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5" role="navigation" aria-label="Info sections">
                {([["info-progress", "Your city"], ["info-live", "Right now"], ["info-money", "Money"], ["info-passport", "Passport"], ["info-controls", "Controls"]] as [string, string][]).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => jumpToInfoSection(id)}
                    className="rounded-full border border-white/18 px-2.5 py-1 text-[11px] font-extrabold text-[#c3cbe6] transition hover:bg-white/8 active:scale-95">{label}</button>
                ))}
              </div>
            </div>
            <p className="mt-2 leading-relaxed text-[#c3cbe6]">
              All five boroughs now, plus Fort Lee across the George Washington Bridge:{" "}
              {REGION_TILE_COUNT} possible areas from Tottenville to Wakefield, the Rockaways to
              Riverdale. Around you right now: {cityTotals.buildings} buildings,{" "}
              {cityTotals.streets} named street segments and {cityTotals.places} named places,
              built from OpenStreetMap data dated {mapDate}. Ground nobody has visited is pulled
              live the first time you go there; stored areas rotate through a daily refresh,
              oldest first, and this area can be re-pulled any time. Drive the bridges, take the
              BQE toward Flushing, or type an address under Go and stand on that sidewalk.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
              Footprints, streets, traffic signals, crossings and subway stairs are the mapped ones, the
              traffic drives the real one-ways, and the crowd crosses at the mapped crosswalks — and gets
              out of the way of cars, yours included, while traffic brakes and steers around people in
              the road. Cars push back now: shoved taxis, folded poles, hydrant spray, scraped
              paint and damage that stays until you take a fresh car. {PHOTO_FACADES.length} fronts wear real photographs — freely licensed pictures of the actual
              theatres, churches and landmarks, pinned to their mapped walls at each file's own aspect, no tile API and
              no melted candles. Chains dress in their own colours at their real addresses, the delis and
              pubs and pizzerias carry their real names over lit windows, and everywhere else a building's
              mapped colour, material and year built pick its era. Bridge decks and highways ride
              their mapped centerlines at game-scale heights, with towers, cables and ramps; the
              Vessel, Statue of Liberty, Empire State, Chrysler, One World Trade, Yankee Stadium,
              Cyclone, Parachute Jump and Unisphere are simplified geometry at their real places.
              Map data ©{" "}
              <a className="underline" href="http://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                OpenStreetMap contributors
              </a>{" "}
              (ODbL), via {source === "overpass" ? "the Overpass API" : "the OpenStreetMap API"}. Subway routes, stations and transfers, and the full MTA bus network — routes, stops and shapes — are MTA GTFS; in-game headways are simulated, not realtime arrivals. Cab, rideshare and GPS routes are real driving routes over that map from the public OSRM router; the yellow-cab fare is the TLC meter, rideshare a labelled in-game estimate. Traffic signals cycle on simulated New York-scale timing because no free live phase feed exists. Vendor carts, the game street fair, prices, departure boards and stadium or arena presentations are game presentation at real places, never claimed as that day’s real schedule. Place categories, cuisines and brands are enriched from{" "}
              <a className="underline" href="https://docs.overturemaps.org/guides/places/" target="_blank" rel="noreferrer">
                Overture Maps Places
              </a>{" "}
              (release 2026-11-18.0, © Overture Maps Foundation and its sources — Meta, Microsoft, Foursquare, BrightQuery, AllThePlaces and others — under CDLA-Permissive-2.0, Apache-2.0 and CC0-1.0); OpenStreetMap still decides where everything stands.
            </p>
            <div className="mt-3 text-xs text-[#aab4d4]">
              <RefreshStatusLine status={status} mutation={refresh} />
            </div>
            {refreshError && !refresh.isPending && (
              <p className="mt-2 text-xs font-bold text-[#ff9dbd]">Last re-pull: {refreshError}</p>
            )}
            {refreshOutcome && !refresh.isPending && (
              <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
                Last re-pull checked {refreshOutcome.checked} areas and updated {refreshOutcome.updated}
                {refreshOutcome.skipped ? ` (${refreshOutcome.skipped} already current)` : ""}.
                {refreshOutcome.failures.length
                  ? ` Kept the previous map for: ${refreshOutcome.failures.join("; ")}`
                  : ""}
              </p>
            )}
            <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
              Re-pull refreshes only where you are — this tile and its immediate neighbors.
              Stored areas update in the background on a daily rotation; new ground arrives live.
            </p>
            {hud && (
              <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
                This session: worst frame {hud.perf.worstFrameMs ? `${Math.round(hud.perf.worstFrameMs)} ms` : "not measured yet"} · worst
                tile-build step {hud.perf.worstBuildStepMs ? `${Math.round(hud.perf.worstBuildStepMs)} ms` : "—"} · {hud.loadedTiles}{" "}
                tiles built{hud.perf.quality ? ` · quality eased ${hud.perf.quality}× to stay smooth` : ""}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setPanel("none");
                  if (!started) start();
                  else gameRef.current?.start();
                }}
                className="rounded-full bg-[#22d3ee] px-4 py-2 text-[13px] font-extrabold text-[#06202a] transition active:scale-95"
              >
                {started ? "Back to the city" : "Step into the city"}
              </button>
              <button
                type="button"
                disabled={refresh.isPending}
                onClick={repullArea}
                className="rounded-full bg-[#ff2e88] px-4 py-2 text-[13px] font-extrabold text-white transition active:scale-95 disabled:opacity-50"
              >
                {refresh.isPending ? "Pulling this area…" : "Re-pull this area"}
              </button>
              <button
                type="button"
                disabled={(hud?.progress.wanted ?? 0) >= 1}
                onClick={() => {
                  if ((hudRef.current?.progress.wanted ?? 0) >= 1) return;
                  gameRef.current?.recenter();
                  setPanel("none");
                }}
                className="rounded-full border border-white/20 px-4 py-2 text-[13px] font-bold transition active:scale-95 disabled:opacity-45"
              >
                {(hud?.progress.wanted ?? 0) >= 1 ? "Wanted — no quick travel" : "Back to Times Square"}
              </button>
            </div>
            <h3 className="font-display mt-5 text-sm font-extrabold tracking-wide">SEASON</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(["auto", "spring", "summer", "autumn", "winter", "holiday"] as SeasonMode[]).map((season) => (
                <button key={season} type="button" onClick={() => gameRef.current?.setSeasonMode(season)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-extrabold capitalize transition active:scale-95 ${hud?.season.mode === season ? "border-[#ffd166] bg-[#ffd166]/20 text-[#ffd166]" : "border-white/20"}`}>
                  {season}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-[#aab4d4]">Showing {hud?.season.theme ?? "the real season"}{hud?.season.mode === "auto" ? " from the real New York date" : " as a manual theme, not live weather"}.
              {hud?.fair?.active ? ` Today's game street fair: ${hud.fair.name}.` : ""}</p>
            <h3 id="info-live" className="font-display mt-5 text-sm font-extrabold tracking-wide">THE CITY RIGHT NOW</h3>
            {liveQuery.data ? (
              <div className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                <p>Fetched {new Date(liveQuery.data.fetchedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })} · astronomical season {liveQuery.data.season} (the holiday theme runs Dec 1–Jan 6 whatever the solstice says){liveQuery.data.holiday ? ` · ${liveQuery.data.holiday}` : ""}</p>
                {liveQuery.data.weather && <p>Weather: {liveQuery.data.weather.description}{liveQuery.data.weather.temperature != null ? ` · ${Math.round(liveQuery.data.weather.temperature)}°${liveQuery.data.weather.unit}` : ""}{liveQuery.data.weather.airQualityIndex != null ? ` · AQI ${liveQuery.data.weather.airQualityIndex} ${liveQuery.data.weather.airQualityDescription ?? ""}` : ""}{liveQuery.data.weather.sunrise ? ` · sunrise ${liveQuery.data.weather.sunrise}` : ""}{liveQuery.data.weather.sunset ? ` · sunset ${liveQuery.data.weather.sunset}` : ""}</p>}
                {liveQuery.data.weather?.alerts.map((a) => <p key={a} className="font-bold text-[#ffd166]">{a}</p>)}
                {liveQuery.data.tide && <p>{liveQuery.data.tide.station} tide: {liveQuery.data.tide.feet.toFixed(2)} ft at {liveQuery.data.tide.observedAt} (NOAA)</p>}
                <p>Citi Bike: {liveQuery.data.citibike.length} docks within about 2.3 miles, nearest first{liveQuery.data.citibikeAsOf ? ` · as of ${new Date(liveQuery.data.citibikeAsOf).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}` : ""} (GBFS)</p>
                <p>Construction permits within about a mile: {liveQuery.data.construction.length} (NYC DOT; permit windows can be part-time, so cones mark work without falsely closing streets)</p>
                {liveQuery.data.construction.slice(0, 3).map((w, i) => <p key={i}>· {w.street}{w.purpose ? ` — ${w.purpose}` : ""}</p>)}
                <p>Permitted events: {liveQuery.data.events.length} · film shoots: {liveQuery.data.filmShoots.length} (NYC Open Data, text locations)</p>
                {liveQuery.data.events.slice(0, 3).map((e, i) => <p key={i}>· {e.name} — {e.location.slice(0, 180)}</p>)}
                {liveQuery.data.filmShoots.slice(0, 2).map((e, i) => <p key={`f${i}`}>· Film: {e.category} — {e.location}</p>)}
                {liveQuery.data.sports.slice(0, 4).map((e, i) => <p key={`s${i}`}>· {e.title}{e.status ? ` (${e.status})` : ""}</p>)}
                <p>MTA service alerts right now: {liveQuery.data.transitAlerts.length} (GTFS-Realtime, on the station boards and bus cards too)</p>
                {liveQuery.data.transitAlerts.slice(0, 5).map((a, i) => <p key={`a${i}`}>· {a.routes.join(" ")} — {a.headline}</p>)}
                {sanitationHere && <p>Sanitation here: DSNY {sanitationHere.district ?? ""} {sanitationHere.section ?? ""} · refuse {sanitationHere.refuse ?? "—"}{sanitationHere.recycling ? ` · recycling ${sanitationHere.recycling}` : ""}{sanitationHere.organics ? ` · organics ${sanitationHere.organics}` : ""}{sanitationHere.bulk ? ` · bulk ${sanitationHere.bulk}` : ""} (DSNY frequencies; bags come out the evening before)</p>}
                {liveQuery.data.nearby.rats && <p>Rats: {liveQuery.data.nearby.rats.inspections} Health Department inspections within about a mile this year, {liveQuery.data.nearby.rats.active} failed for rat activity — the rats you meet stand on that record (NYC Rat Map data)</p>}
                {liveQuery.data.nearby.calls311 && <p>311 within about a mile, last 7 days: {liveQuery.data.nearby.calls311.total} street-life calls · {liveQuery.data.nearby.calls311.noise} noise · {liveQuery.data.nearby.calls311.rodent} rodent{liveQuery.data.nearby.calls311.top.length ? ` · most: ${liveQuery.data.nearby.calls311.top.map((t) => `${t.type} ${t.count}`).join(", ")}` : ""}</p>}
                {liveQuery.data.nearby.calls311?.recent.slice(0, 3).map((c, i) => <p key={`c${i}`}>· {c.date} {c.type}{c.descriptor ? ` — ${c.descriptor}` : ""}{c.address ? ` · ${c.address}` : ""}</p>)}
                {liveQuery.data.nearby.foodGrades.length > 0 && <p>Restaurant grades within about a mile: {liveQuery.data.nearby.foodGrades.length} inspected (DOHMH, latest grade each) · {liveQuery.data.nearby.foodGrades.slice(0, 4).map((f) => `${f.name} ${f.grade}`).join(" · ")}</p>}
                {liveQuery.data.nearby.trees && <p>Street trees: {liveQuery.data.nearby.trees.count} alive in the 2015 census within about half a mile{liveQuery.data.nearby.trees.top.length ? ` · ${liveQuery.data.nearby.trees.top.map((t) => `${t.name} ${t.count}`).join(", ")}` : ""}</p>}
                {liveQuery.data.nearby.trafficSpeeds && <p>DOT traffic speeds: {liveQuery.data.nearby.trafficSpeeds.averageMph} mph average on the nearest links{liveQuery.data.nearby.trafficSpeeds.asOf ? `, as of ${liveQuery.data.nearby.trafficSpeeds.asOf.slice(0, 16).replace("T", " ")}` : ""} — the feed's own date, not a claim about this minute</p>}
                {liveQuery.data.nearby.collisions && <p>Collisions within about a mile, last {liveQuery.data.nearby.collisions.days} days: {liveQuery.data.nearby.collisions.crashes} crashes, {liveQuery.data.nearby.collisions.injured} people injured, {liveQuery.data.nearby.collisions.killed} killed (NYPD)</p>}
                {liveQuery.data.nearby.counter && <p>Nearest DOT counter: {liveQuery.data.nearby.counter.name}, {liveQuery.data.nearby.counter.distM} m · {liveQuery.data.nearby.counter.latest.map((c) => `${c.mode}${c.direction ? ` ${c.direction}` : ""} ${c.count}`).join(", ")}{liveQuery.data.nearby.counter.at ? ` at ${liveQuery.data.nearby.counter.at.slice(0, 16).replace("T", " ")}` : ""} (15-minute counts)</p>}
                {liveQuery.data.nearby.harbor && <p>Harbor water: station {liveQuery.data.nearby.harbor.station ?? "?"} sampled {liveQuery.data.nearby.harbor.date}{liveQuery.data.nearby.harbor.temperatureC != null ? ` · ${liveQuery.data.nearby.harbor.temperatureC}°C` : ""}{liveQuery.data.nearby.harbor.dissolvedOxygen != null ? ` · dissolved oxygen ${liveQuery.data.nearby.harbor.dissolvedOxygen} mg/L` : ""} (DEP, sampled, not live)</p>}
                {liveQuery.data.nearby.ferryRidership && <p>Staten Island Ferry ridership {liveQuery.data.nearby.ferryRidership.date}: {liveQuery.data.nearby.ferryRidership.whitehall?.toLocaleString()} from Whitehall, {liveQuery.data.nearby.ferryRidership.stGeorge?.toLocaleString()} from St. George (DOT) · the boats in game are rideable at both terminals</p>}
                {liveQuery.data.nearby.meters && <p>Parking meters within about a mile: {liveQuery.data.nearby.meters.active} active of {liveQuery.data.nearby.meters.count} (DOT)</p>}
                {liveQuery.data.nearby.cityAtWork && <p>The city at work, fiscal {liveQuery.data.nearby.cityAtWork.fiscalYear}: {liveQuery.data.nearby.cityAtWork.people.toLocaleString()} people on the payroll, aggregate by agency only — {liveQuery.data.nearby.cityAtWork.agencies.slice(0, 6).map((a) => `${a.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} ${a.people.toLocaleString()}`).join(" · ")}</p>}
                {liveQuery.data.nearby.pavement && <p>Pavement within about a mile: {liveQuery.data.nearby.pavement.average} average rating over {liveQuery.data.nearby.pavement.segments} DOT segments{liveQuery.data.nearby.pavement.worst[0] ? ` · roughest ${liveQuery.data.nearby.pavement.worst[0].street} at ${liveQuery.data.nearby.pavement.worst[0].rating}` : ""}</p>}
                {liveQuery.data.nearby.resurfacing.slice(0, 3).map((r, i) => <p key={`r${i}`}>· Latest resurfacing citywide (the feed carries no honest distance) {r.date}: {r.street}{r.from ? ` from ${r.from}` : ""}{r.to ? ` to ${r.to}` : ""}{r.shift ? ` · ${r.shift}` : ""}{r.distM ? ` · ${r.distM} m` : ""}</p>)}
                {liveQuery.data.nearby.floodNet[0] && <p>FloodNet latest street flooding: {liveQuery.data.nearby.floodNet[0].sensor}{liveQuery.data.nearby.floodNet[0].started ? ` · ${liveQuery.data.nearby.floodNet[0].started.slice(0, 16).replace("T", " ")}` : ""}{liveQuery.data.nearby.floodNet[0].maxInches != null ? ` · ${liveQuery.data.nearby.floodNet[0].maxInches} inches deep` : ""}</p>}
                {liveQuery.data.nearby.linkNyc && <p>LinkNYC kiosks within about half a mile: {liveQuery.data.nearby.linkNyc.count}, standing where OTI records them</p>}
                {liveQuery.data.nearby.markets[0] && <p>Nearest farmers market: {liveQuery.data.nearby.markets[0].name}, {liveQuery.data.nearby.markets[0].distM} m{liveQuery.data.nearby.markets[0].days ? ` · ${liveQuery.data.nearby.markets[0].days}` : ""}{liveQuery.data.nearby.markets[0].hours ? ` · ${liveQuery.data.nearby.markets[0].hours}` : ""}</p>}
                {liveQuery.data.nearby.gardens && liveQuery.data.nearby.gardens.count > 0 && <p>GreenThumb gardens within about a mile: {liveQuery.data.nearby.gardens.count}{liveQuery.data.nearby.gardens.nearest[0] ? ` · nearest ${liveQuery.data.nearby.gardens.nearest[0].name}, ${liveQuery.data.nearby.gardens.nearest[0].distM} m` : ""}</p>}
                {liveQuery.data.nearby.diningOut && <p>Dining Out NYC within about a mile: {liveQuery.data.nearby.diningOut.count} licensed setups · {liveQuery.data.nearby.diningOut.roadway} roadway · {liveQuery.data.nearby.diningOut.sidewalk} sidewalk</p>}
                {liveQuery.data.nearby.storefronts && <p>Storefronts reported {liveQuery.data.nearby.storefronts.year ?? ""} within about a mile: {liveQuery.data.nearby.storefronts.reported}, {liveQuery.data.nearby.storefronts.vacant} vacant at year end (Finance, aggregate)</p>}
                {liveQuery.data.nearby.restrooms[0] && <p>Nearest public restroom: {liveQuery.data.nearby.restrooms[0].name}, {liveQuery.data.nearby.restrooms[0].distM} m{liveQuery.data.nearby.restrooms[0].hours ? ` · ${liveQuery.data.nearby.restrooms[0].hours}` : ""}</p>}
                {liveQuery.data.nearby.pops && liveQuery.data.nearby.pops.count > 0 && <p>Privately owned public spaces within about a mile: {liveQuery.data.nearby.pops.count}{liveQuery.data.nearby.pops.nearest[0] ? ` · ${liveQuery.data.nearby.pops.nearest[0].name}, ${liveQuery.data.nearby.pops.nearest[0].distM} m` : ""} — yours by law, whatever the guard says</p>}
                {liveQuery.data.nearby.litterBaskets && <p>DSNY litter baskets within about a mile: {liveQuery.data.nearby.litterBaskets.count}</p>}
                {liveQuery.data.nearby.facilities && <p>Civic facilities within about a mile: {liveQuery.data.nearby.facilities.count} · {liveQuery.data.nearby.facilities.groups.slice(0, 4).map((g) => `${g.name} ${g.count}`).join(", ")}</p>}
                {liveQuery.data.nearby.openStreets.slice(0, 3).map((o, i) => <p key={`o${i}`}>· Open Street: {o.street}{o.from ? ` from ${o.from}` : ""}{o.to ? ` to ${o.to}` : ""}{o.days ? ` · ${o.days}` : ""}</p>)}
                {liveQuery.data.nearby.beach[0] && <p>Beach water latest sample: {liveQuery.data.nearby.beach[0].beach} {liveQuery.data.nearby.beach[0].date}{liveQuery.data.nearby.beach[0].enterococci != null ? ` · enterococci ${liveQuery.data.nearby.beach[0].enterococci}` : ""} (seasonal, dated)</p>}
                <p className="text-[#aab4d4]">Missing feeds are omitted, never simulated as live, and stale feeds keep their own dates. Arrival countdowns are simulated headways on the real routes; the alerts beside them are the MTA's own. Air quality rides with the weather AQI (the city's own NYCCAS is an annual average). Broadway schedules are not wired; Bus Time and Mapillary need keys; fire dispatch lags months, so it stays out.</p>
              </div>
            ) : <p className="mt-1.5 text-xs text-[#aab4d4]">{liveQuery.isError ? "Live feeds did not answer; the city falls back without pretending." : "Asking the city…"}</p>}
            {hud && (
              <>
                <h3 id="info-progress" className="font-display mt-5 text-sm font-extrabold tracking-wide">YOUR CITY</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                  Health {Math.round(hud.progress.health)} · score {hud.progress.score.toLocaleString()} · ${hud.progress.cash} cash · {hud.progress.achievements.length} achievements · {hud.progress.unlocks.length} landmark unlocks
                  {hud.progress.achievements.length ? ` · ${hud.progress.achievements.slice(-6).join(" · ")}` : ""}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                  {hud.progress.score > 0
                    ? `That score is not a starting bonus — it carries over between visits, everything you have earned since your last reset${scoreSources(hud.progress) ? `: ${scoreSources(hud.progress)}` : ""}.`
                    : "Score starts at 0 and carries over between visits as you earn it — landmarks, achievements, fares and the rest of city life."}{" "}
                  Reset everything below puts the score back to 0 and the cash back to the $80 starting stake, items, achievements and landmarks gone. Health empty, getting busted or drowning lands in exactly the same place: back to square one, score 0 and the same $80 starting stake.
                </p>
                <button type="button" onClick={() => reset.mutate()} className="mt-2 rounded-full border border-[#ff5d5d]/70 px-4 py-2 text-[13px] font-extrabold text-[#ffd7d7] transition active:scale-95">
                  Reset everything
                </button>
                <h3 id="info-money" className="font-display mt-5 text-sm font-extrabold tracking-wide">MONEY</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                  You start with $80 in game cash. Earn more the New York way: get in a taxi and
                  Crazy Taxi fares find you — pick up, beat the clock, get paid by distance and
                  clean driving. Walk into a mapped store or restaurant and work a shift at the
                  counter, or take a delivery run to another real place, paid on arrival with a
                  bonus for beating the clock. A bank or ATM will also let you withdraw $60 now
                  and then. Broke is never a dead end: busk on any corner for cash in the hat,
                  work a food-cart shift, or run a landmark dash paid by distance. The green
                  Earn chip under your cash always names the nearest opportunity and beacons
                  you to it. Cash buys food, items, shows, training and a hotel bed.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {([["earn:guide", "Nearest earner"], ["earn:busk", "Busk here"], ["earn:challenge", "Landmark dash"]] as [string, string][]).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => { showPanel("none"); gameRef.current?.transitAction(id); gameRef.current?.focusGame(); }}
                      className="rounded-full border border-[#2ee06e]/60 px-3 py-1.5 text-[12px] font-extrabold text-[#d8ffe4] transition active:scale-95">
                      {label}
                    </button>
                  ))}
                </div>
                <h3 className="font-display mt-5 text-sm font-extrabold tracking-wide">SMALL STAKES</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                  The races New York already runs: a pizza against the clock from a real
                  pizzeria to a mapped home, a ghost race against your own best run, and
                  the oldest dream in the city — beat the crosstown bus to its stop.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {([["challenge:pizza", "Pizza run"], ["challenge:ghost", "Ghost race"], ["challenge:bus", "Beat the bus"]] as [string, string][]).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => { showPanel("none"); gameRef.current?.transitAction(id); gameRef.current?.focusGame(); }}
                      className="rounded-full border border-[#ffd166]/60 px-3 py-1.5 text-[12px] font-extrabold text-[#fff0d0] transition active:scale-95">
                      {label}
                    </button>
                  ))}
                </div>
                <h3 id="info-passport" className="font-display mt-5 text-sm font-extrabold tracking-wide">
                  NEIGHBORHOOD PASSPORT · {PASSPORT_HOODS.filter((h) => hud.progress.passport?.[h.name]).length}/{PASSPORT_HOODS.length}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                  Stamped by actually being there: outdoors, within about 1.7 km of a neighborhood and closer to it than any other on the page — Times Square is Midtown, the Cyclone is Coney Island. Dated the New York day you arrived.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PASSPORT_HOODS.map((hood) => {
                    const stamp = hud.progress.passport?.[hood.name];
                    return (
                      <span key={hood.name} title={stamp ? `${hood.borough} · stamped ${stamp}` : hood.borough}
                        className={stamp
                          ? "rotate-[-2deg] rounded-md border-2 border-[#2ee06e]/70 px-2 py-1 text-[11px] font-extrabold tracking-wide text-[#d8ffe4]"
                          : "rounded-md border border-white/12 px-2 py-1 text-[11px] font-bold text-[#6b7594]"}>
                        {hood.name}{stamp ? ` · ${stamp.slice(5)}` : ""}
                      </span>
                    );
                  })}
                </div>
                <h3 className="font-display mt-5 text-sm font-extrabold tracking-wide">THE CITY REMEMBERS YOU</h3>
                {Object.values(hud.progress.memory ?? {}).length ? (
                  <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[#c3cbe6]">
                    {Object.values(hud.progress.memory ?? {})
                      .sort((a, b) => Math.abs(b.affinity) - Math.abs(a.affinity))
                      .slice(0, 10)
                      .map((m, i) => (
                        <li key={i}>
                          <span className={m.affinity >= 3 ? "font-bold text-[#2ee06e]" : m.affinity <= -3 ? "font-bold text-[#ff8a8a]" : "font-bold"}>
                            {m.name}
                          </span>
                          {" "}— {m.affinity >= 6 ? "you are a regular" : m.affinity >= 3 ? "knows your face" : m.affinity <= -4 ? "has not forgotten" : m.affinity < 0 ? "wary of you" : "familiar"}
                          {m.visits ? ` · ${m.visits} visits` : ""} · {m.note} · {m.last}
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                    Nobody yet. Buy from the same cart every day and the seller will start
                    waving you over; punch a stranger and they will cross the street next time.
                  </p>
                )}
                <h3 className="font-display mt-5 text-sm font-extrabold tracking-wide">GO INTO ANY HOME</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                  Walk up to any residential building and go in — lobby, elevator or stairs,
                  hallway, apartments. The building's own public record decides what you
                  find: PLUTO's lot (address, class, floors, homes, year built), HPD
                  registration, DOB permits, ACRIS documents. A 1900 walkup is not a 2018
                  condominium, and the plaque in the lobby shows the record it was built
                  from. Open data only — no MLS, no broker feed, no listing photos, and
                  never a claim about a real unit.
                </p>
              </>
            )}
            <h3 id="info-controls" className="font-display mt-5 text-sm font-extrabold tracking-wide">CONTROLS</h3>
            <ul className="mt-1.5 space-y-1 text-[13px] leading-relaxed text-[#c3cbe6]">
              <li>Left stick or WASD / arrows — walk</li>
              <li>Drag the city — look around · Q / E turn · scroll, pinch or − / + zooms, and the distance is remembered</li>
              <li>RUN or Shift — run · JUMP or Space — jump</li>
              <li>Walk up to any car or taxi, parked or in traffic — traffic brakes to a stop and hands it over. F takes the vehicle beside you, even at a building door; Enter confirms the highlighted card row, Tab cycles it. Indoors, F answers the room instead — no reaching through walls for a motorcycle outside</li>
              <li>Driving: hold GAS and steer together · bikes say PEDAL, scooters and motorcycles THROTTLE · BRAKE slows</li>
              <li>Crashes count: cars shove, poles fold, hydrants spray, walls scrape</li>
              <li>Day / Dusk / Live — Day is 3:30 PM and Dusk 6:42 PM on a weekday, so ticket booths, shops and dinner are open in their mode; Live is the real New York clock, sun and all, and places keep their real hours, Sunday closures included. Tap the clock in the upper left for an exact time — any hour today, sun, hours and crowds included, with Back to Live when you want the real clock again</li>
              <li>Subway stations are enterable: stairs, mezzanine, turnstiles, platform, arrival board. Ride real MTA routes, transfer inside complexes, get off anywhere</li>
              <li>Every MTA bus route runs its real stops and shape: marked stops, open doors, walk aboard and walk off. The Roosevelt Island Tram takes passengers too</li>
              <li>P — pick up the nearest trash can, traffic cone or item in reach (on touch, tap its “Pick up” button) · G sets it down, or eats/uses what you are holding · T throws it</li>
              <li>PUNCH and KICK on touch · J punch · K kick · H horn or bike bell · M city map · N radio in cars and buses · cones and trash cans can be knocked over, picked up and thrown</li>
              <li>Walk into mapped stores and do the real thing there; carts sell physical food you can eat, splash or throw. A frozen bagel is serious</li>
              <li>Heat builds gradually from repeated or serious offenses; one minor crash is not a star. At a full star, break line of sight and get distance, lay low in a crowd or between buildings, change clothes at a clothing store, respray at a body shop, or escape by subway. Quick travel waits until you are clear</li>
              <li>Go panel: Jump, or ride for real — hail a yellow cab on the TLC meter, call a rideshare, or Scenic Route GPS free in a car you hopped into. Scenic or fastest, priced by distance, time, rush hour, holidays and congestion; speed the ride up ×2 or ×4, get out any time. Crashed bikes, wrecks and buses at their stops get driven around, not waited behind; a creeping queue gets a mirror-checked New York lane change into the open lane (cabs quickest, ×4 quicker), red lights still stop the car, and street fairs and permitted closures get a real detour instead of a clip through the tents — and in your own car Take the wheel is first on the card (Tab and Enter reach it too), with Resume GPS to hand it back from wherever you drove. Subway and buses stay manual</li>
              <li>People walk their dogs, and the dogs are real New Yorkers: pet them, feed them what is in your hand, throw them a hot dog — or be the villain and meet the owner, the teeth, the crowd and the law. Most owners bag the poop; some keep walking — step in it for -75 points and dirty shoes (never health), bag it for karma, call the owner out, or pick it up and throw it. Neighbors hold court on the stoops (weekends one runs a sale), shoe-shine stands forgive your shoes for $7, alternate-side signs run the parked rows, carts steam, summer opens a hydrant, rain brings the doorman's umbrella. Bodega cats supervise the delis — pet them, or feed them what is in your hand and the store remembers — chess hustlers hold the plaza tables, red Nuts 4 Nuts carts steam honey-roasted peanuts, almonds and cashews into the rotation with every other cart attribute, and the Mister Softee jingle can be heard three blocks out — buy a cone at the window, or take the wheel, park anywhere and serve the block yourself for $6 a cone</li>
              <li>JFK and LaGuardia run a flight school: a $40 discovery flight in a small plane, instructor aboard, real runway takeoff and landing. Stick or WASD banks and pitches like a real flight stick (W or push forward, nose down; S or pull back, climb — walking and fighting keep W up), Shift/Space or the THR buttons work the throttle, and the card flies a scenic river tour, lands you, or opens the door: parachute out in free flight, fly the freefall with the stick, open the canopy from the card or Space (the automatic device will not let you forget), then steer for a street, park, roof or river and land soft. The instructor keeps the plane and flies it home; the school keeps up to $75, suspends you for five minutes, ATC takes the tail number and the block takes video. The plane envelope is absolute — safe altitude over every building, high and quiet over the 9/11 Memorial, stall protection, and the plane only ever comes down on an aligned runway. Push it and ATC warns, fines, ends the flight and suspends you</li>
              <li>Taxis pick up fares. Swimming has limited energy. Busted, health empty or drowned is back to square one: score 0 and the same $80 starting stake as a reset</li>
              <li>Any residential building opens: lobby, elevator or stairs, hall, homes — built from its PLUTO/HPD/DOB/ACRIS public record</li>
              <li>The city remembers: regulars get waved over and charged less; people you hurt cross the street. Neighborhoods stamp your passport by being there</li>
              <li>Real day: MTA alerts on the boards, the live sports feed on the stadium boards, permitted events standing on their real blocks. Trains rumble under the grates; the sax player is in Washington Square on Tuesdays</li>
              <li>Tap the minimap, or press M, for the whole city · F gets in and out of vehicles · Q / E only turn the camera</li>
            </ul>
            <h3 className="font-display mt-5 text-sm font-extrabold tracking-wide">REAL FACADES</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
              Photographs from Wikimedia Commons for {PHOTO_FACADES.length} curated theatre and landmark
              fronts, fitted inside their mapped walls at each file's own aspect rather than stretched.
              St. James keeps its procedural marquee. Show posters are as they were the day each photo was taken. Other buildings with a
              strict-matched Commons reference are dressed from its recorded material, style and colour
              ahead of the city lot record — the photograph is credited and linked here, never pasted
              across the facade.
            </p>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-extrabold text-[#c3cbe6]">Photograph credits</summary>
            <ul className="mt-2 min-w-0 space-y-1.5 text-xs leading-relaxed break-words text-[#aab4d4] [overflow-wrap:anywhere]">
              {PHOTO_FACADES.map((facade) => (
                <li key={facade.label}>
                  <a className="font-bold break-words text-[#c3cbe6] underline underline-offset-2 [overflow-wrap:anywhere]" href={facade.sourceUrl} target="_blank" rel="noreferrer">
                    {facade.label}
                  </a>{" "}
                  — {facade.author}, {facade.year}, {facade.license}
                </li>
              ))}
              {[...new Map(tilesData.flatMap((t) => t.buildings).flatMap((b) => b.commons ? [[b.commons.file, b.commons] as const] : [])).values()].map((cm) => (
                <li key={cm.file}>
                  <a className="font-bold break-words text-[#c3cbe6] underline underline-offset-2 [overflow-wrap:anywhere]" href={cm.pageUrl} target="_blank" rel="noreferrer">{cm.title}</a>
                  {cm.artist ? ` — ${cm.artist}` : ""}{cm.license ? `, ${cm.license}` : ""}
                </li>
              ))}
            </ul>
            </details>
            <p className="mt-4 text-xs leading-relaxed text-[#aab4d4]">
              The 1999 idea, stage by stage: all five boroughs and across the George Washington
              Bridge, alive with people, that you can walk, drive, ride, enter, fight and work in.
              Multiplayer — title screen, names overhead, a hundred people across the city — stays
              the long-term stage after the foundation is polished; player state is kept separate
              from the city so it can plug in.
            </p>
          </div>
        )}

        {/* Go: any city address, corner or place */}
        {panel === "go" && (
          <div className={`${plate} absolute right-3 z-30 w-[min(340px,calc(100%-24px))] overflow-y-auto rounded-3xl p-4`} style={{ top: noticeTop, maxHeight: `calc(100% - ${noticeTop + 178}px)` }}>
            {/* Title, close and the Jump/Cab/Rideshare/GPS row pin as one
                block: switching how you travel never means scrolling back
                up past the quick jumps. */}
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/95 px-4 pt-4 pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display min-w-0 truncate text-lg font-extrabold tracking-tight">Go anywhere in the city</h2>
                <button type="button" aria-label="Close address search" onClick={() => showPanel("none")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0 text-[#aab4d4] transition hover:bg-white/12 hover:text-white active:scale-95">
                  <CloseIcon />
                </button>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label="How to get there">
              {([
                ["jump", "Jump"], ["taxi", "Yellow cab"], ["rideshare", "Rideshare"], ["own", "GPS · free"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={goMode === mode}
                  onClick={() => { quoteSeq.current++; setGoMode(mode); setRideQuote(null); setGoNote(null); }}
                  className={`h-9 rounded-full px-1 text-[11px] font-extrabold whitespace-nowrap transition active:scale-95 ${goMode === mode ? mode === "taxi" ? "bg-[#f2b705] text-[#1a1400]" : "bg-[#ff2e88] text-white" : "border border-white/18 text-[#c3cbe6]"}`}
                >
                  {label}
                </button>
              ))}
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
              A street address, a corner, or a place name — looked up in the same OpenStreetMap the
              city is built from. You'll land on that sidewalk.
            </p>
            {goMode !== "jump" && (
              <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
                {goMode === "taxi"
                  ? "Hail a yellow cab and ride the real streets on the real TLC meter — rush hour, overnight, holidays and congestion charges included."
                  : goMode === "rideshare"
                    ? "A car comes to you. In-game estimate: distance, time, and demand when the city is busy."
                    : "Scenic Route GPS in a car you hopped into — free, and the wheel is yours back any time."}{" "}
                Pick an address or a place below. Subway and buses stay manual, as they should.
              </p>
            )}
            {quoteRide.isPending && (
              <p className="mt-3 text-xs font-bold text-[#22d3ee]">Routing the real streets and pricing the ride…</p>
            )}
            {rideQuote && (
              <div className="mt-3 space-y-2">
                <p className="text-xs font-bold text-[#aab4d4]">
                  To {rideQuote.label} · {rideQuote.quote.conditions} · you have ${hud?.progress.cash ?? 0}
                </p>
                {rideQuote.quote.options.map((option) => {
                  const afford = option.fare == null || (hud?.progress.cash ?? 0) >= Math.round(option.fare.total);
                  return (
                    <div key={option.id} className="rounded-2xl border border-white/14 bg-white/6 p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-sm font-extrabold">{option.label}</h3>
                        <span className="text-sm font-extrabold text-[#ffd166] tabular-nums">
                          {option.fare ? `$${option.fare.total.toFixed(2)}` : "Free"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#c3cbe6]">
                        {(option.distanceM / 1609.34).toFixed(1)} mi · about {Math.max(1, Math.round(option.durationS / 60))} min on the real clock
                        {option.highlights.length ? ` · ${option.highlights.join(", ")}` : ""}
                      </p>
                      {option.fare && (
                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-[#aab4d4]">
                          {option.fare.lines.map((line) => (
                            <li key={line.label} className="flex justify-between gap-3">
                              <span>{line.label}</span>
                              <span className="tabular-nums">${line.amount.toFixed(2)}</span>
                            </li>
                          ))}
                          {option.fare.note && <li className="pt-0.5 text-[#8b95b8]">{option.fare.note}</li>}
                        </ul>
                      )}
                      <button
                        type="button"
                        disabled={!afford}
                        onClick={() => {
                          const ok = gameRef.current?.startRide({
                            mode: rideQuote.mode,
                            label: rideQuote.label,
                            scenic: option.id === "scenic",
                            distanceM: option.distanceM,
                            durationS: option.durationS,
                            points: option.points,
                            steps: option.steps,
                            fareTotal: option.fare?.total ?? null,
                          });
                          if (ok) {
                            setRideQuote(null); setGoResults([]);
                            if (!startedRef.current) start();
                            showPanel("none");
                          }
                        }}
                        className={`mt-2.5 w-full rounded-full py-2.5 text-sm font-extrabold transition active:scale-95 disabled:opacity-45 ${rideQuote.mode === "taxi" ? "bg-[#f2b705] text-[#1a1400]" : "bg-[#ff2e88] text-white"}`}
                      >
                        {!afford ? `Not enough cash — $${Math.round(option.fare?.total ?? 0)}`
                          : rideQuote.mode === "taxi" ? "Hail the cab"
                          : rideQuote.mode === "rideshare" ? "Call the car" : "Start GPS"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submitAddress();
              }}
            >
              <input
                {...FIELDS.geocode.query}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. 350 5th Avenue"
                aria-label="New York City address, corner, or place"
                autoComplete="street-address"
                enterKeyHint="search"
                className="min-w-0 flex-1 rounded-full border border-white/18 bg-white/8 px-4 py-2.5 text-base font-bold text-white placeholder:text-[#aab4d4] focus:border-[#22d3ee] focus:outline-none"
              />
              <button
                type="submit"
                disabled={search.isPending}
                className="shrink-0 rounded-full bg-[#ff2e88] px-5 py-2.5 text-sm font-extrabold text-white transition active:scale-95 disabled:opacity-50"
              >
                {search.isPending ? "Looking…" : "Go"}
              </button>
            </form>
            {addressError && <p className="mt-2 text-xs font-bold text-[#ff9dbd]">{addressError}</p>}
            {traveling && (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-white/12">
                  <div className="h-full w-1/2 animate-[slide_1.2s_ease-in-out_infinite] rounded-full bg-[#22d3ee]" />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#aab4d4]">
                    Building the streets around {traveling}…
                  </p>
                  <button
                    type="button"
                    onClick={() => travelAbort.current?.abort()}
                    className="shrink-0 rounded-full border border-white/20 px-3 py-1 text-xs font-bold transition active:scale-95"
                  >
                    Cancel
                  </button>
                </div>
                <style>{`@keyframes slide { 0% { transform: translateX(-100%);} 100% { transform: translateX(300%);} }`}</style>
              </div>
            )}
            {goNote && !traveling && (
              <p className="mt-3 text-xs leading-relaxed font-bold text-[#ffd166]">{goNote}</p>
            )}
            {goResults.length > 0 && (
              <ul className="mt-3 space-y-1">
                {goResults.map((hit) => (
                  <li key={`${hit.label}-${hit.x}-${hit.z}`}>
                    <button
                      type="button"
                      disabled={!hit.inCoverage}
                      onClick={() => chooseDestination(hit)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${hit.inCoverage ? "hover:bg-white/6 active:scale-[0.98]" : "opacity-45"}`}
                    >
                      <span className={`text-sm ${hit.inCoverage ? "text-[#22d3ee]" : "text-[#aab4d4]"}`}>●</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{hit.label}</span>
                        <span className="block truncate text-[11px] text-[#aab4d4]">
                          {hit.inCoverage ? hit.detail : `${hit.detail} · past the mapped city for now`}
                        </span>
                      </span>
                      {hit.inCoverage && hud && (
                        <span className="text-xs font-bold text-[#22d3ee] tabular-nums">
                          {fmtDist(Math.hypot(hit.x - hud.x, hit.z - hud.z))}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <h3 className="font-display sticky top-[90px] z-[5] -mx-4 mt-4 bg-[#0b0e1a]/95 px-4 py-1.5 text-[11px] font-extrabold tracking-widest text-[#aab4d4]">
              {goMode === "jump" ? "QUICK JUMPS" : "RIDE TO"}
            </h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_JUMPS.map((place) => (
                <button
                  key={place.name}
                  type="button"
                  onClick={() => {
                    setAddressError(null);
                    setGoNote(null);
                    // Straight to the known coordinates — no lookup that
                    // can come back empty. Every jump sits inside the
                    // mapped region; the teleport itself still checks.
                    chooseDestination({
                      label: place.name,
                      x: place.x,
                      z: place.z,
                      inCoverage: true,
                    });
                  }}
                  className="rounded-full border border-white/18 px-3 py-1.5 text-xs font-bold transition active:scale-95 disabled:opacity-50"
                >
                  {place.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Wedged car: the way out, offered only when it is needed */}
        {bottomSlot === "stuck" && (
          <div className="absolute inset-x-0 bottom-[168px] z-20 flex justify-center px-4">
            <button
              type="button"
              onClick={() => gameRef.current?.resetCarToRoad()}
              className="rounded-full border border-[#ffd166]/80 bg-[#0b0e1a]/90 px-6 py-3 text-sm font-extrabold tracking-wide text-[#ffd166] shadow-[0_0_34px_rgba(255,209,102,0.35)] backdrop-blur-md transition active:scale-95"
            >
              Reset to road
            </button>
          </div>
        )}

        {/* Travel in flight, wherever it started */}
        {topSlot === "traveling" && traveling && (
          <div className="absolute inset-x-0 z-30 flex justify-center px-4" style={{ top: noticeTop }}>
            <div className={`${plate} flex items-center gap-3 rounded-full px-5 py-2.5`}>
              <p className="text-xs font-bold text-[#aab4d4]">Building the streets around {traveling}…</p>
              <button
                type="button"
                onClick={() => travelAbort.current?.abort()}
                className="shrink-0 rounded-full border border-white/20 px-3 py-1 text-xs font-bold transition active:scale-95"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {mapOpen && (
          <CityMap
            tiles={tilesData}
            hud={hud}
            landmarks={landmarks}
            discoveries={discoveries}
            onClose={closeMap}
            onTravel={(label, x, z) => {
              closeMap();
              void travelTo({ label, x, z, inCoverage: true });
            }}
          />
        )}

        {/* Toast */}
        {topSlot === "toast" && toast && (
          <div className="pointer-events-none absolute inset-x-0 z-50 flex justify-center px-4" style={{ top: noticeStackTop }}>
            <div className="max-w-[min(420px,100%)] rounded-[20px] border border-[#ff2e88]/60 bg-[#0b0e1a]/90 px-5 py-2.5 text-center text-sm break-words [overflow-wrap:anywhere] font-extrabold tracking-wide text-white shadow-[0_0_36px_rgba(255,46,136,0.45)]">
              {toast}
            </div>
          </div>
        )}

        {/* A save that could not load is never overwritten: play goes on,
            autosave stays off, and the player can ask again. */}
        {topSlot === "progressError" && (
          <div className="absolute inset-x-0 z-30 flex justify-center px-4" style={{ top: noticeTop }}>
            <div className={`${plate} w-[min(420px,100%)] rounded-3xl p-4`}>
              <p className="text-sm leading-relaxed font-bold text-[#ffd7e4]">
                Your saved game couldn't load, so nothing is being saved over it. You can keep playing, or try loading it again.
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => void progressQuery.refetch()}
                  className="rounded-full bg-[#ff2e88] px-4 py-2 text-[13px] font-extrabold text-white transition active:scale-95"
                >
                  Load my save
                </button>
              </div>
            </div>
          </div>
        )}

        {/* A failed re-pull says why, offers the retry, and never blocks play */}
        {topSlot === "refreshError" && refreshError && (
          <div className="absolute inset-x-0 z-30 flex justify-center px-4" style={{ top: noticeTop }}>
            <div className={`${plate} w-[min(420px,100%)] rounded-3xl p-4`}>
              <p className="text-sm leading-relaxed font-bold break-words text-[#ffd7e4] [overflow-wrap:anywhere]">{refreshError}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={repullArea}
                  className="rounded-full bg-[#ff2e88] px-4 py-2 text-[13px] font-extrabold text-white transition active:scale-95"
                >
                  Retry re-pull
                </button>
                <button
                  type="button"
                  onClick={clearRefreshError}
                  className="rounded-full border border-white/20 px-4 py-2 text-[13px] font-bold transition active:scale-95"
                >
                  Keep playing
                </button>
              </div>
            </div>
          </div>
        )}

        {missionBanner && hud?.fare && (
          <div className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4" style={{ top: noticeTop }}>
            <div className="flex max-w-[min(440px,100%)] items-center gap-2 rounded-full border border-[#ffd166]/70 bg-[#181205]/88 py-1 pr-1 pl-3 text-[#fff3d6] backdrop-blur-md">
              <span className="text-[9px] font-extrabold tracking-[0.18em] text-[#ffd166]">{hud.fare.phase === "pickup" ? "FARE" : hud.fare.phase === "delivery" ? "DELIVERY" : "TAXI"}</span>
              <span
                aria-hidden="true"
                className={`inline-block shrink-0 text-base leading-none font-extrabold ${hud.fare.phase === "delivery" ? "text-[#22d3ee]" : "text-[#ffd166]"}`}
                style={{ transform: `rotate(${missionArrowDeg(hud.heading, hud.fare.x - hud.x, hud.fare.z - hud.z)}deg)` }}
              >
                ↑
              </span>
              <span className="min-w-0 truncate text-[13px] font-extrabold">{hud.fare.label} · {fmtDist(hud.fare.dist)} · {Math.ceil(hud.fare.seconds)}s</span>
              <button
                type="button"
                aria-label={hud.fare.phase === "delivery" ? "Cancel the delivery" : "Cancel the fare"}
                title="Cancel mission"
                onClick={() => { gameRef.current?.transitAction("mission:cancel"); gameRef.current?.focusGame(); }}
                className="pointer-events-auto grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/25 text-sm font-extrabold transition hover:bg-white/15 active:scale-95"
              >
                <CloseIcon />
              </button>
            </div>
          </div>
        )}
        {topSlot === "notice" && hud?.notice && (
          <div className="pointer-events-none absolute inset-x-0 z-50 flex justify-center px-4" style={{ top: noticeStackTop }}>
            <div className="max-w-[min(420px,100%)] rounded-[20px] border border-white/16 bg-[#0b0e1a]/92 px-4 py-2 text-center text-[13px] leading-snug font-bold break-words text-[#eef1ff] shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md [overflow-wrap:anywhere]">{hud.notice}</div>
          </div>
        )}
        {topSlot === "longNotice" && visibleLongNotice && (
          <div className="absolute inset-x-0 z-50 flex justify-center px-4" style={{ top: noticeStackTop }}>
            <NoticeCard text={visibleLongNotice} onClose={() => dismissLongNotice(visibleLongNotice)} />
          </div>
        )}
        {started && hud?.setback && (
          <div className="pointer-events-none absolute inset-0 z-[60] flex items-center justify-center bg-[#12060d]/35 px-6">
            <div className="text-center">
              <div className="text-[11px] font-extrabold tracking-[0.4em] text-[#ff9dbd]">BACK TO SQUARE ONE</div>
              <div className="font-display mt-2 text-3xl font-extrabold tracking-tight text-white">{hud.setback}</div>
              <div className="mt-2 text-sm font-bold text-[#c3cbe6]">{hud.setbackDetail ?? "Score, cash, items, achievements and landmarks are gone. The city remains."}</div>
            </div>
          </div>
        )}
        {bottomSlot === "radio" && hud?.radio && (
          <div className="pointer-events-none absolute bottom-[168px] left-1/2 z-10 max-w-[min(320px,calc(100%-32px))] -translate-x-1/2 truncate rounded-full bg-[#0b0e1a]/78 px-3 py-1 text-[11px] font-extrabold tracking-wide text-[#22d3ee]">{hud.radio}</div>
        )}

        {/* Touch controls */}
        {started && !driving && panel !== "landmarks" && !mapOpen && (
          <>
            {hud?.controls.move && (
              <div className="absolute bottom-5 left-4 z-20 touch-none">
                <Joystick resetSignal={inputReset} onMove={(x, y) => gameRef.current?.setJoystick(x, y)} />
              </div>
            )}
            {/* Buttons answer on pointerdown, each on its own pointer: a
                click event is exactly what iOS suppresses while another
                finger holds the stick, which is how jump-while-running died.
                The click handler remains only for keyboard activation
                (detail 0), so nothing ever fires twice. */}
            <div className="absolute right-4 bottom-5 z-20 flex touch-none flex-col items-end gap-2">
              {hud?.flight && (
                <div className="flex gap-2">
                  <HoldButton label="THR −" ariaLabel="Throttle down" resetSignal={inputReset} onHold={hold("brake")}
                    className="h-14 w-[64px] rounded-[20px] border-[#ff5d5d]/60 bg-[#ff5d5d]/20 text-[10px] tracking-wide text-[#ffd7d7]"
                    heldClassName="border-[#ff5d5d] bg-[#ff5d5d]/45" />
                  <HoldButton label="THR +" ariaLabel="Throttle up" resetSignal={inputReset} onHold={hold("gas")}
                    className="h-14 w-[64px] rounded-[20px] border-[#2ee06e]/60 bg-[#2ee06e]/20 text-[10px] tracking-wide text-[#d2ffe0]"
                    heldClassName="border-[#2ee06e] bg-[#2ee06e]/45" />
                </div>
              )}
              {hud?.controls.fight && (
                <>
                  {/* The full moveset on touch, not one ambiguous HIT:
                      punch and kick are separate buttons, same as J/K. */}
                  <div className="flex gap-2">
                    <button type="button" aria-label="Punch" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.attack("punch"); }}
                      onClick={(e) => { if (e.detail === 0) gameRef.current?.attack("punch"); }}
                      onContextMenu={(e) => e.preventDefault()}
                      className="h-11 w-[68px] touch-none rounded-full border border-[#ffd166]/80 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#ffd166] backdrop-blur-md transition select-none active:scale-95">PUNCH</button>
                    <button type="button" aria-label="Kick" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.attack("kick"); }}
                      onClick={(e) => { if (e.detail === 0) gameRef.current?.attack("kick"); }}
                      onContextMenu={(e) => e.preventDefault()}
                      className="h-11 w-[68px] touch-none rounded-full border border-[#ff9f43]/85 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#ffc38a] backdrop-blur-md transition select-none active:scale-95">KICK</button>
                  </div>
                  {hud?.progress.heldItem && (
                    <div className="flex gap-2">
                      <button type="button" aria-label="Eat or use held item" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.useItem(); }}
                        onClick={(e) => { if (e.detail === 0) gameRef.current?.useItem(); }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="h-11 w-[68px] touch-none rounded-full border border-[#2ee06e]/70 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#2ee06e] backdrop-blur-md transition select-none active:scale-95">USE</button>
                      <button type="button" aria-label="Throw held item" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.throwItem(); }}
                        onClick={(e) => { if (e.detail === 0) gameRef.current?.throwItem(); }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="h-11 w-[68px] touch-none rounded-full border border-[#ff2e88]/70 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#ff9dbd] backdrop-blur-md transition select-none active:scale-95">THROW</button>
                    </div>
                  )}
                </>
              )}
              <div className="flex items-end gap-2.5">
              {hud?.controls.run && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  toggleRun();
                }}
                onClick={(e) => {
                  if (e.detail === 0) toggleRun();
                }}
                onContextMenu={(e) => e.preventDefault()}
                aria-pressed={running}
                className={`h-14 w-14 touch-none rounded-full border text-[11px] font-extrabold tracking-widest backdrop-blur-md transition select-none active:scale-95 ${running ? "border-[#22d3ee] bg-[#22d3ee]/30 text-white" : "border-white/20 bg-[#0b0e1a]/70 text-[#c3cbe6]"}`}
              >
                RUN
              </button>
              )}
              {hud?.controls.jump && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  gameRef.current?.jump();
                }}
                onClick={(e) => {
                  if (e.detail === 0) gameRef.current?.jump();
                }}
                onContextMenu={(e) => e.preventDefault()}
                className="h-[72px] w-[72px] touch-none rounded-full border border-[#ff2e88]/70 bg-[#ff2e88]/28 text-xs font-extrabold tracking-widest text-white backdrop-blur-md transition select-none active:scale-95"
              >
                JUMP
              </button>
              )}
              </div>
            </div>
          </>
        )}

        {/* Everything in reach, one picker — and a small one. The old card
            sat center-screen at 460px and swallowed the character wherever
            a bus stop met subway stairs. Now it is a slim bar at the bottom
            edge (above the thumbs in portrait): where you are, the action
            Enter would take, and a count. Tap the count for the full list,
            x to collapse it to a chip. Tab still cycles the bar's action. */}
        {bottomSlot === "transit" && hud?.transit && (
          <div className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3 ${driving ? "bottom-[168px]" : compactHud ? "" : "bottom-3"}`} style={!driving && compactHud ? { bottom: cardBottom } : undefined}>
            {cardMode === "chip" ? (
              <button
                type="button"
                onClick={() => setCardState({ key: cardKey, mode: "compact" })}
                aria-label={`Show what is here: ${hud.transit.title}`}
                className="pointer-events-auto max-w-[min(280px,90%)] truncate rounded-full border border-white/16 bg-[#0b0e1a]/88 px-3.5 py-1.5 text-[11px] font-extrabold text-[#c3cbe6] backdrop-blur-md transition active:scale-95"
              >
                ▴ {hud.transit.title.trim() || hud.transit.actions[0]?.label || "Here"}{hud.transit.actions.length ? ` · ${hud.transit.actions.length}` : ""}
              </button>
            ) : cardMode === "open" ? (
              <div className={`${plate} pointer-events-auto max-h-[42vh] w-[min(340px,94%)] overflow-y-auto rounded-3xl p-3`}>
                {/* Sticky header: a long menu scrolls under the title, so
                    collapse (▾) and dismiss (×) never scroll away with
                    the actions (Stella 34, 2026-12-20). */}
                <div className="sticky -top-3 z-10 -mx-3 -mt-3 flex items-start gap-2 rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/92 px-3 pt-3 pb-2 backdrop-blur-md">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-extrabold tracking-tight">{hud.transit.title.trim() || hud.transit.actions[0]?.label || "Here"}</div>
                    {hud.transit.detail.trim() && <div className="mt-0.5 text-[11px] leading-snug font-bold text-[#aab4d4]">{hud.transit.detail}</div>}
                  </div>
                  <button type="button" aria-label="Collapse this card" onClick={() => setCardState({ key: cardKey, mode: "compact" })} className="shrink-0 rounded-full border border-white/18 px-2.5 py-1 text-[11px] font-extrabold text-[#aab4d4] transition active:scale-95">▾</button>
                  <button type="button" aria-label="Dismiss this card" onClick={() => setCardState({ key: cardKey, mode: "chip" })} className="flex shrink-0 items-center justify-center rounded-full border border-white/18 px-2.5 py-1 text-[11px] font-extrabold text-[#aab4d4] transition active:scale-95"><CloseIcon /></button>
                </div>
                {hud.transit.actions.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {hud.transit.actions.map((action, actionIndex) => (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => { setCardState({ key: cardKey, mode: "compact" }); gameRef.current?.transitAction(action.id); gameRef.current?.focusGame(); }}
                        className={`min-h-10 cursor-pointer truncate rounded-full border px-4 py-2 text-left text-[12px] font-extrabold transition active:scale-[0.98] ${(hud.transit?.actions.length ?? 0) > 1 && (hud.transit?.selected ?? 0) === actionIndex ? "border-[#ffd166] bg-[#ffd166]/25 text-[#ffd166]" : "border-white/20"}`}
                        style={action.color ? { backgroundColor: action.color, color: action.textColor ?? "#fff", borderColor: "rgba(255,255,255,0.35)" } : undefined}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
                {hud.transit.actions.length > 1 && (
                  <div className="mt-1.5 text-[10px] font-bold text-[#aab4d4]">Tab to choose · Enter to confirm · or tap</div>
                )}
              </div>
            ) : (
              <div className={`${plate} pointer-events-auto flex w-fit max-w-[min(430px,96%)] items-center gap-2 rounded-full py-1.5 pr-1.5 pl-3.5`}>
                {(hud.transit.title.trim() || hud.transit.detail.trim()) && (
                  <button
                    type="button"
                    onClick={() => setCardState({ key: cardKey, mode: "open" })}
                    aria-label={`${hud.transit.title}. ${hud.transit.detail}. Show everything here`}
                    className="min-w-0 max-w-[150px] shrink bg-transparent text-left sm:max-w-[210px]"
                  >
                    {hud.transit.title.trim() && <span className="block truncate text-[12px] leading-tight font-extrabold tracking-tight">{hud.transit.title}</span>}
                    {!compactHud && hud.transit.detail.trim() && <span className="block truncate text-[10px] leading-tight font-bold text-[#aab4d4]">{hud.transit.detail}</span>}
                  </button>
                )}
                {cardAction && (
                  <button
                    type="button"
                    onClick={() => { gameRef.current?.transitAction(cardAction.id); gameRef.current?.focusGame(); }}
                    className="min-h-9 min-w-0 max-w-[190px] shrink sm:max-w-[230px] cursor-pointer truncate rounded-full border border-[#ffd166] bg-[#ffd166]/25 px-3.5 py-1.5 text-[12px] font-extrabold text-[#ffd166] transition active:scale-95"
                    style={cardAction.color ? { backgroundColor: cardAction.color, color: cardAction.textColor ?? "#fff", borderColor: "rgba(255,255,255,0.35)" } : undefined}
                  >
                    {cardAction.label}
                  </button>
                )}
                {(hud.transit.actions.length > 1 || hud.transit.detail.trim()) && (
                  <button type="button" aria-label={hud.transit.actions.length > 1 ? `Show all ${hud.transit.actions.length} things here` : "Show details"} onClick={() => setCardState({ key: cardKey, mode: "open" })} className="shrink-0 rounded-full border border-white/18 px-2.5 py-1.5 text-[11px] font-extrabold text-[#c3cbe6] transition active:scale-95">
                    {hud.transit.actions.length > 1 ? `+${hud.transit.actions.length - 1} ▴` : "▴"}
                  </button>
                )}
                <button type="button" aria-label="Dismiss this card" onClick={() => setCardState({ key: cardKey, mode: "chip" })} className="flex shrink-0 items-center justify-center rounded-full px-2 py-1.5 text-[13px] font-extrabold text-[#aab4d4] transition active:scale-95"><CloseIcon /></button>
              </div>
            )}
          </div>
        )}

        {/* A car within reach */}
        {bottomSlot === "vehicle" && hud?.nearCar && (
          <div className={`pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4 ${compactHud ? "" : "bottom-3"}`} style={compactHud ? { bottom: cardBottom } : undefined}>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                gameRef.current?.toggleCar();
              }}
              onClick={(e) => {
                if (e.detail === 0) gameRef.current?.toggleCar();
              }}
              onContextMenu={(e) => e.preventDefault()}
              className="pointer-events-auto touch-none rounded-full border border-[#ffd166]/80 bg-[#0b0e1a]/88 px-6 py-3 text-sm font-extrabold tracking-wide text-[#ffd166] shadow-[0_0_34px_rgba(255,209,102,0.35)] backdrop-blur-md transition select-none active:scale-95"
            >
              {hud.nearCar === "stopping"
                ? "Driver stopping…"
                : hud.nearCar === "trafficTaxi"
                  ? "Flag down the taxi"
                  : hud.nearCar === "trafficCar"
                    ? "Stop the car"
                     : hud.nearCar === "police"
                      ? "Take the police car"
                      : hud.nearCar === "taxi"
                      ? "Get in the taxi"
                      : hud.nearCar === "dock"
                        ? "Take a Citi Bike"
                        : hud.nearCar === "cyclone" ? "Ride the Cyclone"
                        : hud.nearCar === "scooter" ? "Ride the scooter"
                        : hud.nearCar === "motorcycle" ? "Ride the motorcycle"
                        : hud.nearCar === "bicycle" || hud.nearCar === "citibike" ? "Ride the bike"
                        : "Get in the car"}
            </button>
          </div>
        )}

        {/* Driving controls: steering under the left thumb, pedals under the right */}
        {started && driving && !mapOpen && (
          <>
            {bottomSlot === "engine" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-[168px] z-20 flex justify-center px-4">
                <div className="max-w-[min(360px,100%)] rounded-2xl border border-[#ff5d5d]/80 bg-[#180b12]/92 px-5 py-3 text-center shadow-[0_0_36px_rgba(255,93,93,0.28)] backdrop-blur-md">
                  <div className="text-sm font-extrabold tracking-wide text-[#ffd7d7]">{hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "Wrecked" : "Engine dead"}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-[#f3b8b8]">
                    {hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "This bike is done. Get off and find another." : hud?.drivingType === "scooter" || hud?.drivingType === "motorcycle" ? "This one is done. Get off and find another." : "This car is done. Get out and find a fresh one."}
                  </div>
                </div>
              </div>
            )}
            <div className={`absolute bottom-5 left-4 z-20 flex touch-none items-end gap-2.5`}>
              <HoldButton
                label="◀"
                ariaLabel="Steer left"
                resetSignal={inputReset} onHold={hold("left")}
                className="h-[72px] w-[64px] rounded-[22px] border-white/22 bg-[#0b0e1a]/72 text-xl text-[#eef1ff]"
                heldClassName="border-[#22d3ee] bg-[#22d3ee]/32"
              />
              <HoldButton
                label="▶"
                ariaLabel="Steer right"
                resetSignal={inputReset} onHold={hold("right")}
                className="h-[72px] w-[64px] rounded-[22px] border-white/22 bg-[#0b0e1a]/72 text-xl text-[#eef1ff]"
                heldClassName="border-[#22d3ee] bg-[#22d3ee]/32"
              />
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex flex-col items-center gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  gameRef.current?.toggleCar();
                }}
                onClick={(e) => {
                  if (e.detail === 0) gameRef.current?.toggleCar();
                }}
                onContextMenu={(e) => e.preventDefault()}
                className={`pointer-events-auto touch-none rounded-full border px-4 py-2 text-xs font-extrabold tracking-widest backdrop-blur-md transition select-none active:scale-95 ${hud?.engineDead ? "border-[#ffd166] bg-[#2a1c05]/92 text-[#ffd166] shadow-[0_0_28px_rgba(255,209,102,0.35)]" : "border-white/22 bg-[#0b0e1a]/82 text-[#eef1ff]"}`}
              >
                {hud?.drivingType && hud.drivingType !== "car" && hud.drivingType !== "bus" ? "GET OFF" : "GET OUT"}
              </button>
              <div className="pointer-events-none rounded-2xl border border-white/12 bg-[#0b0e1a]/78 px-3 py-1 text-center backdrop-blur-md">
                <span className="font-display text-xl font-extrabold text-white tabular-nums">
                  {Math.abs(hud?.speedMph ?? 0)}
                </span>{" "}
                <span className="text-[10px] font-bold tracking-widest text-[#aab4d4]">
                  {(hud?.speedMph ?? 0) < 0 ? "MPH R" : "MPH"}
                </span>
                {(hud?.damage ?? 0) > 0.04 && (
                  <div className="mt-1 w-[98px]" aria-label={`Vehicle damage ${Math.round((hud?.damage ?? 0) * 100)} percent`}>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                      <div
                        className={`h-full rounded-full ${(hud?.damage ?? 0) > 0.65 ? "bg-[#ff5d5d]" : "bg-[#ffd166]"}`}
                        style={{ width: `${Math.round((hud?.damage ?? 0) * 100)}%` }}
                      />
                    </div>
                    <div className="mt-0.5 text-[9px] font-extrabold tracking-widest text-[#ffd166]">
                      {hud?.engineDead ? (hud.drivingType === "bicycle" || hud.drivingType === "citibike" ? "WRECKED" : "ENGINE DEAD") : `DAMAGE ${Math.round((hud?.damage ?? 0) * 100)}%`}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className={`absolute right-4 bottom-[116px] z-20 flex touch-none gap-2`}>
              <button type="button" aria-label={hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "Bike bell" : "Horn"} onPointerDown={(e) => { e.preventDefault(); gameRef.current?.horn(); }}
                className="h-11 w-16 rounded-full border border-[#ffd166]/70 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#ffd166] backdrop-blur-md active:scale-95">{hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "BELL" : "HORN"}</button>
              {(hud?.drivingType === "car" || hud?.drivingType === "bus") && (
                <button type="button" aria-label="Change radio station" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.cycleRadio(); }}
                  className="h-11 w-16 rounded-full border border-[#22d3ee]/70 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#22d3ee] backdrop-blur-md active:scale-95">RADIO</button>
              )}
            </div>
            <div className={`absolute right-4 bottom-5 z-20 flex touch-none items-end gap-2.5`}>
              <HoldButton
                label="BRAKE"
                ariaLabel={hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "Brake" : "Brake and reverse"}
                resetSignal={inputReset} onHold={hold("brake")}
                className="h-[72px] w-[64px] rounded-[22px] border-[#ff5d5d]/60 bg-[#ff5d5d]/20 text-[11px] tracking-widest text-[#ffd7d7]"
                heldClassName="border-[#ff5d5d] bg-[#ff5d5d]/45"
              />
              <HoldButton
                label={hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "PEDAL" : hud?.drivingType === "scooter" || hud?.drivingType === "motorcycle" ? "THROTTLE" : "GAS"}
                ariaLabel={hud?.drivingType === "bicycle" || hud?.drivingType === "citibike" ? "Pedal" : hud?.drivingType === "scooter" || hud?.drivingType === "motorcycle" ? "Throttle" : "Accelerate"}
                resetSignal={inputReset} onHold={hold("gas")}
                className="h-[72px] w-[68px] rounded-[22px] border-[#2ee06e]/60 bg-[#2ee06e]/20 text-[10px] tracking-wide text-[#d2ffe0]"
                heldClassName="border-[#2ee06e] bg-[#2ee06e]/45"
              />
            </div>
          </>
        )}

        {/* Start card over the live street */}
        {!started && (
          <div className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-center p-4 pb-6" style={{ top: noticeTop }}>
            <div className={`${plate} max-h-full w-[min(430px,100%)] overflow-y-auto rounded-[26px] p-5`}>
              <div className="text-[10px] font-extrabold tracking-[0.32em] text-[#22d3ee]">
                ALL FIVE BOROUGHS · LIVE MAP DATA
              </div>
              <h1 className="font-display mt-1 text-[34px] leading-none font-extrabold tracking-tight">
                Times Square
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#c3cbe6]">
                Start on the real Broadway, then keep going — Brooklyn, Queens, the Bronx, Staten
                Island and Fort Lee are here too, as OpenStreetMap had the city on {mapDate}. Walk
                to the Vessel, drive the Williamsburg Bridge, take the BQE toward Flushing, or type
                any address in the five boroughs and stand there.
              </p>
              <button
                type="button"
                onClick={start}
                className="mt-4 w-full rounded-full bg-[#ff2e88] py-3.5 text-[15px] font-extrabold tracking-wide text-white shadow-[0_10px_34px_rgba(255,46,136,0.45)] transition active:scale-[0.98]"
              >
                Step into the city
              </button>
              <p className="mt-2.5 text-center text-[11px] text-[#aab4d4]">
                Stick or WASD to walk · drag to look · any car is yours to drive · $80 to start, fares, shifts and deliveries pay
              </p>
            </div>
          </div>
        )}
      </OneScreen.Fill>
    </OneScreen>
  );
}

/** A control that stays on while its own finger holds it. A fresh touch
 * always wins over a stale one, UI resets release it, and a watchdog
 * frees any pointer the browser no longer admits to — movement input can
 * never latch. */
function HoldButton({
  label,
  ariaLabel,
  onHold,
  className,
  heldClassName,
  resetSignal,
}: {
  label: string;
  ariaLabel: string;
  onHold: (down: boolean) => void;
  className: string;
  heldClassName: string;
  resetSignal: number;
}) {
  const [held, setHeld] = useState(false);
  const active = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const holdRef = useRef(onHold);
  holdRef.current = onHold;
  const clear = () => {
    if (active.current == null && !held) return;
    active.current = null;
    setHeld(false);
    holdRef.current(false);
  };
  const clearRef = useRef(clear);
  clearRef.current = clear;
  useEffect(() => {
    if (resetSignal > 0) clearRef.current();
  }, [resetSignal]);
  useEffect(() => {
    const onEnd = (e: PointerEvent) => {
      if (active.current === e.pointerId) clearRef.current();
    };
    const watchdog = window.setInterval(() => {
      const id = active.current;
      if (id == null) return;
      const el = buttonRef.current;
      if (!livePointers.has(id) || (el && !el.hasPointerCapture(id))) clearRef.current();
    }, 450);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    return () => {
      window.clearInterval(watchdog);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
  }, []);
  const release = (e: React.PointerEvent) => {
    if (active.current === e.pointerId) clear();
  };
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={ariaLabel}
      aria-pressed={held}
      onPointerDown={(e) => {
        e.preventDefault();
        active.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // The pointer ID check is the real guard.
        }
        setHeld(true);
        onHold(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none border font-extrabold backdrop-blur-md transition select-none ${className} ${held ? heldClassName : ""}`}
    >
      {label}
    </button>
  );
}

function Joystick({
  onMove,
  resetSignal,
}: {
  onMove: (x: number, y: number) => void;
  resetSignal: number;
}) {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef<number | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const R = 40;

  const clear = () => {
    active.current = null;
    setKnob({ x: 0, y: 0 });
    moveRef.current(0, 0);
  };
  const clearRef = useRef(clear);
  clearRef.current = clear;
  useEffect(() => {
    if (resetSignal > 0) clearRef.current();
  }, [resetSignal]);
  useEffect(() => {
    const onEnd = (e: PointerEvent) => {
      if (active.current === e.pointerId) clearRef.current();
    };
    // The watchdog: if iOS interrupted the touch without a pointerup —
    // a toggle, a panel, a system gesture — capture or the live-pointer
    // registry gives it away within half a second.
    const watchdog = window.setInterval(() => {
      const id = active.current;
      if (id == null) return;
      const el = baseRef.current;
      if (!livePointers.has(id) || (el && !el.hasPointerCapture(id))) clearRef.current();
    }, 450);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    return () => {
      window.clearInterval(watchdog);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
  }, []);

  const update = (e: React.PointerEvent) => {
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > R) {
      dx = (dx / len) * R;
      dy = (dy / len) * R;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / R, dy / R);
  };
  const claim = (e: React.PointerEvent) => {
    active.current = e.pointerId;
    livePointers.add(e.pointerId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer ID check is the real guard.
    }
    update(e);
  };
  const end = (e: React.PointerEvent) => {
    if (active.current === e.pointerId) clear();
  };
  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Move stick"
      className="relative h-[118px] w-[118px] touch-none rounded-full border border-white/18 bg-[#0b0e1a]/55 backdrop-blur-md select-none"
      onPointerDown={(e) => {
        e.preventDefault();
        claim(e); // a fresh finger always wins over a stale claim
      }}
      onPointerMove={(e) => {
        if (active.current === e.pointerId) update(e);
        else if (active.current == null && e.buttons > 0) claim(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/25" />
      <div
        className="absolute top-1/2 left-1/2 h-[52px] w-[52px] rounded-full border border-white/35 bg-white/18 shadow-[0_6px_20px_rgba(0,0,0,0.4)]"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  );
}


/** Complete OSM geography, independent of streamed tiles: parks and the
 * major street network always draw, so neither map is ever blank or stuck
 * loading. Streamed tile detail draws over it when available. */
function drawCityGeography(g: CanvasRenderingContext2D, px:(x:number)=>number, pz:(z:number)=>number, cx:number, cz:number, span:number) {
  const R=span*0.75+800;
  const near=(a:number[],o=0)=>{for(let i=o;i+1<a.length;i+=2) if(Math.abs((a[i]??0)-cx)<R&&Math.abs((a[i+1]??0)-cz)<R) return true; return false;};
  g.fillStyle="rgba(43,49,72,0.98)"; g.strokeStyle="rgba(120,160,200,0.55)"; g.lineWidth=1;
  for(const a of SHORELINE){ if(!near(a)) continue; g.beginPath(); for(let i=0;i+1<a.length;i+=2){const x=px(a[i]??0),y=pz(a[i+1]??0); i?g.lineTo(x,y):g.moveTo(x,y);} g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle="rgba(54,96,64,0.85)";
  for(const a of CITY_PARKS){ if(!near(a)) continue; g.beginPath(); for(let i=0;i+1<a.length;i+=2){const x=px(a[i]??0),y=pz(a[i+1]??0); i?g.lineTo(x,y):g.moveTo(x,y);} g.closePath(); g.fill(); }
  for(let c=3;c>=0;c--){
    if(c===3&&span>26000) continue; if(c===2&&span>52000) continue;
    g.strokeStyle=c<2?"rgba(232,196,130,0.9)":c===2?"rgba(185,196,232,0.75)":"rgba(140,152,195,0.5)";
    g.lineWidth=c<2?2.2:c===2?1.3:0.8; g.beginPath();
    for(const a of CITY_ROADS){ if(a[0]!==c||!near(a,1)) continue; for(let i=1;i+1<a.length;i+=2){const x=px(a[i]??0),y=pz(a[i+1]??0); i===1?g.moveTo(x,y):g.lineTo(x,y);} }
    g.stroke();
  }
  if (span < 34000) {
    for (const line of SUBWAY_LINES) {
      const dir = line.directions[0];
      if (!dir) continue;
      g.strokeStyle = line.color; g.globalAlpha = 0.82; g.lineWidth = span < 5000 ? 2.4 : 1.4;
      g.beginPath(); let started = false;
      for (const [x, z] of dir.shape) {
        if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) { started = false; continue; }
        if (started) g.lineTo(px(x), pz(z)); else { g.moveTo(px(x), pz(z)); started = true; }
      }
      g.stroke(); g.globalAlpha = 1;
    }
    if (span < 14000) for (const station of Object.values(SUBWAY_STATIONS)) {
      if (Math.abs(station.x - cx) > R || Math.abs(station.z - cz) > R) continue;
      g.fillStyle = "#ffffff"; g.strokeStyle = "#10131f"; g.lineWidth = 1;
      g.beginPath(); g.arc(px(station.x), pz(station.z), span < 4000 ? 3 : 2, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }
}

/** The long-notice card: bounded, scrollable, raw URLs lifted out of
 * the prose into proper source links. */
function NoticeCard({ text, onClose }: { text: string; onClose: () => void }) {
  const urls = [...text.matchAll(/https?:\/\/[^\s]+/g)].map((m) => m[0].replace(/[.,)]+$/, ""));
  const prose = text.replace(/\s*[—–-]?\s*https?:\/\/[^\s]+/g, "").trim();
  const split = prose.indexOf(" — ");
  const title = split > 0 && split <= 70 ? prose.slice(0, split) : null;
  const body = title ? prose.slice(split + 3) : prose;
  return (
    <div className={`${plate} pointer-events-auto max-h-[42vh] w-[min(440px,100%)] overflow-y-auto rounded-3xl p-4`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {title && <div className="font-display text-[15px] leading-tight font-extrabold tracking-tight break-words">{title}</div>}
          <p className={`text-[13px] leading-relaxed font-bold break-words text-[#c3cbe6] [overflow-wrap:anywhere] ${title ? "mt-1.5" : ""}`}>{body}</p>
          {urls.map((url) => (
            <a key={url} href={url} target="_blank" rel="noreferrer"
              className="mt-2.5 inline-block rounded-full border border-[#22d3ee]/50 px-3 py-1.5 text-[12px] font-extrabold text-[#22d3ee] transition active:scale-95">
              Source: {url.includes("wikimedia.org") ? "Wikimedia Commons" : url.replace(/^https?:\/\//, "").split("/")[0]} ↗
            </a>
          ))}
        </div>
        <button type="button" aria-label="Close this note" onClick={onClose}
          className="flex shrink-0 items-center justify-center rounded-full border border-white/18 px-2.5 py-1 text-[13px] font-extrabold text-[#aab4d4] transition active:scale-95"><CloseIcon /></button>
      </div>
    </div>
  );
}

function Minimap({
  tiles,
  hud,
  landmarks,
  discoveries,
  target,
  compact,
}: {
  tiles: WorldData[];
  hud: HudUpdate | null;
  landmarks: Landmark[];
  discoveries: string[];
  target: Landmark | null;
  compact: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileCanvases = useRef(new Map<string, { tile: WorldData; canvas: HTMLCanvasElement }>());
  const SIZE = 264; // 2x for retina; displayed at 132
  const SPAN = COMPACT_DEVICE ? 560 : 780; // phone span fits its four-tile budget
  const scale = SIZE / SPAN;

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const px0 = hud?.x ?? tiles[0]?.spawn.x ?? 0;
    const pz0 = hud?.z ?? tiles[0]?.spawn.z ?? 0;
    const px = (x: number) => SIZE / 2 + (x - px0) * scale;
    const pz = (z: number) => SIZE / 2 + (z - pz0) * scale;
    g.clearRect(0, 0, SIZE, SIZE);
    g.fillStyle = "rgba(17,39,61,0.94)"; // harbor
    g.fillRect(0, 0, SIZE, SIZE);
    // The mapped region itself under the detail: land is land-colored
    // even before its streets land, never empty darkness.
    g.fillStyle = "rgba(43,49,72,0.96)";
    for (const [tz, spans] of REGION_ROWS) {
      const z0 = TILE_OFFSET + tz * TILE_SIZE;
      if (z0 + TILE_SIZE < pz0 - SPAN / 2 || z0 > pz0 + SPAN / 2) continue;
      for (const [a, b] of spans) {
        const x0 = TILE_OFFSET + a * TILE_SIZE;
        const x1 = TILE_OFFSET + (b + 1) * TILE_SIZE;
        if (x1 < px0 - SPAN / 2 || x0 > px0 + SPAN / 2) continue;
        g.fillRect(px(x0), pz(z0), (x1 - x0) * scale, TILE_SIZE * scale);
      }
    }

    drawCityGeography(g, px, pz, px0, pz0, SPAN);
    // One cached offscreen per streamed tile; the map just slides them
    // under the player, so crossing a seam costs nothing.
    for (const tile of tiles) {
      if (tile.bounds.maxX < px0 - SPAN / 2 || tile.bounds.minX > px0 + SPAN / 2 ||
          tile.bounds.maxZ < pz0 - SPAN / 2 || tile.bounds.minZ > pz0 + SPAN / 2) continue;
      const key = `${tile.tx ?? 0},${tile.tz ?? 0}`;
      const cached = tileCanvases.current.get(key);
      // Identity, not row counts: a re-pulled tile with the same number
      // of roads and buildings still gets its new geometry drawn.
      let base = cached?.tile === tile ? cached.canvas : undefined;
      if (!base) {
        base = document.createElement("canvas");
        base.width = Math.ceil((tile.bounds.maxX - tile.bounds.minX) * scale);
        base.height = Math.ceil((tile.bounds.maxZ - tile.bounds.minZ) * scale);
        const b = base.getContext("2d");
        if (b) {
          const bx = (x: number) => (x - tile.bounds.minX) * scale;
          const bz = (z: number) => (z - tile.bounds.minZ) * scale;
          for (const area of tile.areas ?? []) {
            b.fillStyle = area.kind === "water" ? "rgba(44,96,128,0.8)" : "rgba(54,96,64,0.75)";
            b.beginPath();
            for (let i = 0; i + 1 < area.pts.length; i += 2) {
              if (i === 0) b.moveTo(bx(area.pts[i] ?? 0), bz(area.pts[i + 1] ?? 0));
              else b.lineTo(bx(area.pts[i] ?? 0), bz(area.pts[i + 1] ?? 0));
            }
            b.closePath();
            b.fill();
          }
          b.strokeStyle = "rgba(150,165,205,0.55)";
          for (const road of tile.roads) {
            if (road.area) continue;
            b.lineWidth = Math.max(1, road.width * scale * 0.8);
            b.beginPath();
            for (let i = 0; i + 1 < road.pts.length; i += 2) {
              if (i === 0) b.moveTo(bx(road.pts[i] ?? 0), bz(road.pts[i + 1] ?? 0));
              else b.lineTo(bx(road.pts[i] ?? 0), bz(road.pts[i + 1] ?? 0));
            }
            b.stroke();
          }
          b.fillStyle = "rgba(214,220,240,0.5)";
          for (const building of tile.buildings) {
            b.beginPath();
            for (let i = 0; i + 1 < building.pts.length; i += 2) {
              if (i === 0) b.moveTo(bx(building.pts[i] ?? 0), bz(building.pts[i + 1] ?? 0));
              else b.lineTo(bx(building.pts[i] ?? 0), bz(building.pts[i + 1] ?? 0));
            }
            b.closePath();
            b.fill();
          }
        }
        tileCanvases.current.set(key, { tile, canvas: base });
        while (tileCanvases.current.size > (COMPACT_DEVICE ? 4 : 16)) {
          const oldest = tileCanvases.current.keys().next().value;
          if (!oldest || oldest === key) break;
          tileCanvases.current.delete(oldest);
        }
      }
      g.drawImage(base, px(tile.bounds.minX), pz(tile.bounds.minZ));
    }

    for (const lm of landmarks) {
      const x = px(lm.x), z = pz(lm.z);
      if (x < -6 || x > SIZE + 6 || z < -6 || z > SIZE + 6) continue;
      g.fillStyle = discoveries.includes(lm.name) ? "rgba(255,46,136,0.55)" : "#ffd166";
      g.beginPath();
      g.arc(x, z, 4, 0, Math.PI * 2);
      g.fill();
    }
    if (target) {
      // Off-map targets pin to the edge, so the beacon always has a direction
      const x = Math.max(12, Math.min(SIZE - 12, px(target.x)));
      const z = Math.max(12, Math.min(SIZE - 12, pz(target.z)));
      g.strokeStyle = "#22d3ee";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, z, 10, 0, Math.PI * 2);
      g.stroke();
    }
    if (hud?.fare) {
      const x = Math.max(10, Math.min(SIZE - 10, px(hud.fare.x)));
      const z = Math.max(10, Math.min(SIZE - 10, pz(hud.fare.z)));
      g.fillStyle = "#ffd166"; g.beginPath(); g.arc(x, z, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#181205"; g.font = "800 13px Archivo, system-ui, sans-serif"; g.textAlign = "center"; g.fillText("$", x, z + 5);
    }
    if (hud) {
      const x = SIZE / 2, z = SIZE / 2;
      const look = Math.atan2(-Math.cos(hud.heading), -Math.sin(hud.heading));
      g.fillStyle = "rgba(34,211,238,0.3)";
      g.beginPath();
      g.moveTo(x, z);
      g.arc(x, z, 30, look - 0.5, look + 0.5);
      g.closePath();
      g.fill();
      g.fillStyle = "#ffffff";
      g.strokeStyle = "#ff2e88";
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(x, z, 6.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.fillStyle = "rgba(220,228,255,0.9)";
    g.font = "800 17px Archivo, system-ui, sans-serif";
    g.fillText("N", SIZE - 24, 24);
  }, [tiles, hud, landmarks, discoveries, target, scale]);

  return (
    <span className="relative block">
      <canvas
        ref={canvasRef}
        width={SIZE}
        height={SIZE}
        aria-label="Map of New York City around you"
        className={`pointer-events-none block rounded-2xl border border-white/16 shadow-[0_8px_30px_rgba(0,0,0,0.45)] ${compact ? "h-[84px] w-[84px]" : "h-[132px] w-[132px]"}`}
      />
    </span>
  );
}

/** Neighborhood labels at their mapped OpenStreetMap positions (node, way
 * or relation named in the data plan), projected into the world's meters. */
const NEIGHBORHOODS: { name: string; x: number; z: number; major?: boolean }[] = [
  { name: "Inwood", x: 5481, z: -12385 },
  { name: "Harlem", x: 3376, z: -5550, major: true },
  { name: "Upper West Side", x: 850, z: -3233 },
  { name: "Upper East Side", x: 2570, z: -1946 },
  { name: "Midtown", x: 695, z: 591, major: true },
  { name: "Chelsea", x: -1352, z: 1281 },
  { name: "Greenwich Village", x: -933, z: 2897 },
  { name: "Lower East Side", x: -110, z: 4683 },
  { name: "Financial District", x: -2004, z: 5603 },
  { name: "Williamsburg", x: 2703, z: 4829, major: true },
  { name: "Bushwick", x: 5629, z: 7094 },
  { name: "Bedford-Stuyvesant", x: 3731, z: 8300 },
  { name: "Park Slope", x: -40, z: 9785 },
  { name: "Bay Ridge", x: -3180, z: 14026 },
  { name: "Coney Island", x: -628, z: 20204, major: true },
  { name: "Flatbush", x: 2232, z: 11795 },
  { name: "Downtown Brooklyn", x: -107, z: 7395, major: true },
  { name: "Canarsie", x: 7151, z: 12722 },
  { name: "Astoria", x: 4657, z: -1560 },
  { name: "Long Island City", x: 3120, z: 1388 },
  { name: "Flushing", x: 14172, z: -827, major: true },
  { name: "Jackson Heights", x: 8409, z: 261 },
  { name: "Jamaica", x: 14976, z: 6265, major: true },
  { name: "Forest Hills", x: 11946, z: 4073 },
  { name: "Rockaway", x: 13746, z: 19706, major: true },
  { name: "Mott Haven", x: 5277, z: -5676 },
  { name: "Riverdale", x: 6671, z: -15870 },
  { name: "Fordham", x: 7339, z: -11273, major: true },
  { name: "Pelham Bay", x: 12831, z: -10303 },
  { name: "St. George", x: -7980, z: 12629, major: true },
  { name: "Tottenville", x: -22041, z: 27710 },
  { name: "New Dorp", x: -11025, z: 20489 },
  { name: "Fort Lee", x: 1295, z: -10345 },
];

function inMappedRegion(x: number, z: number): boolean {
  const tx = Math.floor((x - TILE_OFFSET) / TILE_SIZE);
  const tz = Math.floor((z - TILE_OFFSET) / TILE_SIZE);
  const row = REGION_ROWS.find(([r]) => r === tz);
  return !!row && row[1].some(([a, b]) => tx >= a && tx <= b);
}

interface MapSelection {
  label: string;
  detail: string;
  x: number;
  z: number;
}

/** The whole city on one screen: the mapped five boroughs and Fort Lee,
 * streets wherever tiles are loaded, neighborhood names, landmarks found
 * and unfound, and the player. Drag to pan, pinch or scroll to zoom, tap
 * a place to travel there. */
function CityMap({
  tiles,
  hud,
  landmarks,
  discoveries,
  onClose,
  onTravel,
}: {
  tiles: WorldData[];
  hud: HudUpdate | null;
  landmarks: Landmark[];
  discoveries: string[];
  onClose: () => void;
  onTravel: (label: string, x: number, z: number) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 360, h: 560 });
  const [view, setView] = useState(() => ({
    cx: hud?.x ?? 0,
    cz: (hud?.z ?? 0) + 1200,
    span: 17000,
  }));
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, pinch: 0 });
  const wheelZoom = useRef(newWheelZoomState());

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ w: el.clientWidth || 360, h: el.clientHeight || 560 }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const clampView = (v: { cx: number; cz: number; span: number }) => ({
    span: Math.max(700, Math.min(70000, v.span)),
    cx: Math.max(REGION_BOUNDS.minX - 4000, Math.min(REGION_BOUNDS.maxX + 4000, v.cx)),
    cz: Math.max(REGION_BOUNDS.minZ - 4000, Math.min(REGION_BOUNDS.maxZ + 4000, v.cz)),
  });
  const scale = size.w / view.span;
  const toScreen = (x: number, z: number): [number, number] => [
    size.w / 2 + (x - view.cx) * scale,
    size.h / 2 + (z - view.cz) * scale,
  ];
  const toWorld = (x: number, y: number): [number, number] => [
    view.cx + (x - size.w / 2) / scale,
    view.cz + (y - size.h / 2) / scale,
  ];

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const px = (x: number) => size.w / 2 + (x - view.cx) * scale;
    const pz = (z: number) => size.h / 2 + (z - view.cz) * scale;
    // Harbor, rivers, the Atlantic
    g.fillStyle = "#10233a";
    g.fillRect(0, 0, size.w, size.h);
    // Real boundary polygons only: tile-row rectangles painted blocky
    // land across the harbor and bays — the map's geography was the
    // streaming grid, not New York.
    drawCityGeography(g, px, pz, view.cx, view.cz, view.span);
    // Loaded tiles in detail: parks and water always, streets as you
    // come closer, buildings at street level.
    const majorRoads = new Set(["motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link"]);
    for (const tile of tiles) {
      if (tile.bounds.maxX < view.cx - view.span || tile.bounds.minX > view.cx + view.span ||
          tile.bounds.maxZ < view.cz - view.span || tile.bounds.minZ > view.cz + view.span) continue;
      for (const area of tile.areas ?? []) {
        const areaColor = mapAreaColor(area.kind);
        if (!areaColor) continue;
        g.fillStyle = areaColor;
        g.beginPath();
        for (let i = 0; i + 1 < area.pts.length; i += 2) {
          if (i === 0) g.moveTo(px(area.pts[i] ?? 0), pz(area.pts[i + 1] ?? 0));
          else g.lineTo(px(area.pts[i] ?? 0), pz(area.pts[i + 1] ?? 0));
        }
        g.closePath();
        g.fill();
      }
      if (view.span < 22000) {
        g.strokeStyle = "rgba(170,182,218,0.65)";
        for (const road of tile.roads) {
          if (road.area) continue;
          if (view.span > 9000 && !majorRoads.has(road.cls)) continue;
          g.lineWidth = Math.max(0.7, road.width * scale * 0.75);
          g.beginPath();
          for (let i = 0; i + 1 < road.pts.length; i += 2) {
            if (i === 0) g.moveTo(px(road.pts[i] ?? 0), pz(road.pts[i + 1] ?? 0));
            else g.lineTo(px(road.pts[i] ?? 0), pz(road.pts[i + 1] ?? 0));
          }
          g.stroke();
        }
      }
      if (view.span < 3000) {
        g.fillStyle = "rgba(214,220,240,0.45)";
        for (const building of tile.buildings) {
          g.beginPath();
          for (let i = 0; i + 1 < building.pts.length; i += 2) {
            if (i === 0) g.moveTo(px(building.pts[i] ?? 0), pz(building.pts[i + 1] ?? 0));
            else g.lineTo(px(building.pts[i] ?? 0), pz(building.pts[i + 1] ?? 0));
          }
          g.closePath();
          g.fill();
        }
      }
    }
    if (view.span < 4200) {
      const labeled = new Set<string>(); let labelCount = 0;
      g.textAlign = "center"; g.font = "700 10px Archivo, system-ui, sans-serif";
      for (const tile of tiles) for (const road of tile.roads) {
        if (!road.name || labeled.has(road.name) || labelCount >= 42 || road.pts.length < 4) continue;
        const i = Math.floor(road.pts.length / 4) * 2;
        const x = px(road.pts[i] ?? 0), y = pz(road.pts[i + 1] ?? 0);
        if (x < 0 || x > size.w || y < 0 || y > size.h) continue;
        labeled.add(road.name); labelCount++;
        g.fillStyle = "rgba(10,13,26,0.8)"; g.fillText(road.name, x + 1, y + 1);
        g.fillStyle = "rgba(225,232,255,0.9)"; g.fillText(road.name, x, y);
      }
    }
    // Neighborhood names, majors first when the whole city is in frame
    g.textAlign = "center";
    for (const hood of NEIGHBORHOODS) {
      if (view.span > 34000 && !hood.major) continue;
      const [x, y] = [px(hood.x), pz(hood.z)];
      if (x < -70 || x > size.w + 70 || y < -20 || y > size.h + 20) continue;
      g.font = `${hood.major ? 800 : 700} ${view.span < 6000 ? 13 : 11}px Archivo, system-ui, sans-serif`;
      g.fillStyle = "rgba(10,13,26,0.75)";
      g.fillText(hood.name.toUpperCase(), x + 1, y + 1);
      g.fillStyle = hood.major ? "rgba(220,228,255,0.92)" : "rgba(170,180,212,0.8)";
      g.fillText(hood.name.toUpperCase(), x, y);
    }
    // Known places, then landmarks found and unfound
    for (const place of KNOWN_PLACES) {
      const [x, y] = [px(place.x), pz(place.z)];
      if (x < -10 || x > size.w + 10 || y < -10 || y > size.h + 10) continue;
      g.fillStyle = "#22d3ee";
      g.beginPath();
      g.moveTo(x, y - 6);
      g.lineTo(x + 5, y);
      g.lineTo(x, y + 6);
      g.lineTo(x - 5, y);
      g.closePath();
      g.fill();
    }
    for (const lm of landmarks) {
      const [x, y] = [px(lm.x), pz(lm.z)];
      if (x < -10 || x > size.w + 10 || y < -10 || y > size.h + 10) continue;
      const found = discoveries.includes(lm.name);
      g.fillStyle = found ? "#2ee06e" : "#ffd166";
      g.strokeStyle = "rgba(10,13,26,0.85)";
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(x, y, found ? 5 : 5.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (found) {
        g.fillStyle = "#ffffff";
        g.font = "800 8px Archivo, system-ui, sans-serif";
        g.fillText("✓", x, y + 3);
      }
    }
    if (selection) {
      const [x, y] = [px(selection.x), pz(selection.z)];
      g.strokeStyle = "#ffffff";
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(x, y, 12, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
    }
    if (hud) {
      const [x, y] = [px(hud.x), pz(hud.z)];
      const look = Math.atan2(-Math.cos(hud.heading), -Math.sin(hud.heading));
      g.fillStyle = "rgba(34,211,238,0.32)";
      g.beginPath();
      g.moveTo(x, y);
      g.arc(x, y, 34, look - 0.5, look + 0.5);
      g.closePath();
      g.fill();
      g.fillStyle = "#ffffff";
      g.strokeStyle = "#ff2e88";
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(x, y, 7.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.textAlign = "left";
    g.fillStyle = "rgba(220,228,255,0.9)";
    g.font = "800 14px Archivo, system-ui, sans-serif";
    g.fillText("N ↑", 14, size.h - 16);
    { // A real scale, at every zoom
      const bar = mapScaleBar(view.span);
      const w = bar.metres * scale, x0 = size.w - w - 18, y0 = size.h - 20;
      g.strokeStyle = "rgba(230,236,255,0.95)"; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(x0, y0 - 5); g.lineTo(x0, y0); g.lineTo(x0 + w, y0); g.lineTo(x0 + w, y0 - 5); g.stroke();
      g.textAlign = "center"; g.font = "800 11px Archivo, system-ui, sans-serif";
      g.fillStyle = "rgba(10,13,26,0.85)"; g.fillText(bar.label, x0 + w / 2 + 1, y0 - 8);
      g.fillStyle = "rgba(230,236,255,0.95)"; g.fillText(bar.label, x0 + w / 2, y0 - 9);
    }
  }, [tiles, hud, landmarks, discoveries, view, size, scale, selection]);

  const pick = (sx: number, sy: number) => {
    // A marker within a thumb's reach wins; otherwise the ground itself,
    // anywhere the map covers.
    let best: (MapSelection & { dist: number }) | null = null;
    const consider = (label: string, detail: string, x: number, z: number) => {
      const [mx, my] = toScreen(x, z);
      const dist = Math.hypot(mx - sx, my - sy);
      if (dist < 34 && (!best || dist < best.dist)) best = { label, detail, x, z, dist };
    };
    for (const lm of landmarks) {
      consider(lm.name, discoveries.includes(lm.name) ? "Landmark · found" : "Landmark · not found yet", lm.x, lm.z);
    }
    for (const place of KNOWN_PLACES) consider(place.name, place.detail, place.x, place.z);
    for (const hood of NEIGHBORHOODS) consider(hood.name, "Neighborhood", hood.x, hood.z);
    if (best) {
      const { label, detail, x, z } = best as MapSelection & { dist: number };
      setSelection({ label, detail, x, z });
      return;
    }
    const [x, z] = toWorld(sx, sy);
    if (!inMappedRegion(x, z)) {
      setSelection(null);
      return;
    }
    const hood = [...NEIGHBORHOODS].sort(
      (a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z),
    )[0];
    setSelection({
      label: hood && Math.hypot(hood.x - x, hood.z - z) < 4500 ? `Near ${hood.name}` : "This spot",
      detail: "You will land on the nearest street",
      x,
      z,
    });
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 z-40 overflow-hidden bg-[#10233a]">
      <canvas
        ref={canvasRef}
        aria-label="Map of the five boroughs. Drag to pan, pinch or scroll to zoom, tap a place to travel."
        className="block h-full w-full touch-none"
        onPointerDown={(e) => {
          // Same ghost-finger rule as the game canvas: a primary touch
          // means nothing else is on the glass, so a map touch iOS
          // interrupted without an up can never turn every later
          // one-finger pan into a pinch.
          if (e.isPrimary) pointers.current.clear();
          if (pointers.current.size >= 2) return;
          try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* id check guards */ }
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 1) gesture.current = { moved: 0, pinch: 0 };
          if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            gesture.current.pinch = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
            gesture.current.moved = 99;
          }
        }}
        onPointerMove={(e) => {
          const prev = pointers.current.get(e.pointerId);
          if (!prev) return;
          if (e.buttons === 0) { pointers.current.delete(e.pointerId); return; }
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            if (!a || !b) return;
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (gesture.current.pinch > 0 && dist > 0) {
              const factor = gesture.current.pinch / dist;
              setView((v) => clampView({ ...v, span: v.span * factor }));
            }
            gesture.current.pinch = dist;
            return;
          }
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          gesture.current.moved += Math.abs(dx) + Math.abs(dy);
          if (gesture.current.moved > 4) {
            setView((v) => clampView({ ...v, cx: v.cx - dx / scale, cz: v.cz - dy / scale }));
          }
        }}
        onPointerUp={(e) => {
          const wasTap = pointers.current.size === 1 && gesture.current.moved <= 6;
          pointers.current.delete(e.pointerId);
          if (wasTap) {
            const rect = (e.target as HTMLElement).getBoundingClientRect();
            pick(e.clientX - rect.left, e.clientY - rect.top);
          }
        }}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onWheel={(e) => {
          const rect = (e.target as HTMLElement).getBoundingClientRect();
          const [wx, wz] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
          // The camera's own wheel filter: proportional to the delta,
          // with a trackpad's momentum tail latched and ignored. The
          // sign alone used to zoom 22% per shrinking tail event, so a
          // released flick flew the map to its endpoint. A mouse notch
          // still lands on that same 22%.
          const pixels = wheelZoomPixels(wheelZoom.current, e, performance.now());
          if (!pixels) return;
          const factor = Math.exp(pixels * 0.002);
          setView((v) => {
            const next = clampView({ ...v, span: v.span * factor });
            const ratio = next.span / v.span;
            return clampView({
              span: next.span,
              cx: wx + (v.cx - wx) * ratio,
              cz: wz + (v.cz - wz) * ratio,
            });
          });
        }}
      />
      <div className="hud-frame pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2">
        <div className={`${plate} rounded-2xl px-3.5 py-2.5`}>
          <div className="font-display text-[17px] leading-tight font-extrabold tracking-tight">New York City</div>
          <div className="text-xs text-[#aab4d4]">
            <span className="text-[#ffd166]">●</span> landmark · <span className="text-[#2ee06e]">●</span> found · <span className="text-white">◉</span> you ·{" "}
            <span className="text-[#22d3ee]">◆</span> place
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className={chipButton}
            onClick={() => hud && setView((v) => clampView({ ...v, cx: hud.x, cz: hud.z }))}
          >
            Center on me
          </button>
          <button type="button" className={chipButton} aria-label="Close the city map" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
      </div>
      <div className="absolute right-3 bottom-24 flex flex-col gap-2">
        <button
          type="button"
          aria-label="Zoom the map in"
          className={`${chipButton} h-11 w-11 justify-center px-0 text-lg`}
          onClick={() => setView((v) => clampView({ ...v, span: v.span * 0.55 }))}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom the map out"
          className={`${chipButton} h-11 w-11 justify-center px-0 text-lg`}
          onClick={() => setView((v) => clampView({ ...v, span: v.span * 1.8 }))}
        >
          −
        </button>
      </div>
      {selection && (
        <div className="hud-bottom-frame absolute inset-x-0 bottom-0 flex justify-center p-3">
          <div className={`${plate} flex w-[min(440px,100%)] items-center gap-3 rounded-3xl p-4`}>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold">{selection.label}</div>
              <div className="truncate text-xs text-[#aab4d4]">
                {selection.detail}
                {hud ? ` · ${fmtDist(Math.hypot(selection.x - hud.x, selection.z - hud.z))}` : ""}
              </div>
            </div>
            <button
              type="button"
              className="shrink-0 rounded-full bg-[#ff2e88] px-5 py-2.5 text-sm font-extrabold text-white transition active:scale-95"
              onClick={() => onTravel(selection.label, selection.x, selection.z)}
            >
              Travel there
            </button>
            <button
              type="button"
              aria-label="Clear the map selection"
              className="shrink-0 px-1 text-lg text-[#aab4d4]"
              onClick={() => setSelection(null)}
            >
              <CloseIcon />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
