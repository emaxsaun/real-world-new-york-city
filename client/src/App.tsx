import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
type WeatherMode,
type TimeMode,
type WorldData,
} from "./game";
import { PHOTO_FACADES } from "./landmarks";
import { isFlyCodeEntry } from "./freeFly";
import { KNOWN_PLACES } from "../../server/src/places";
import {
  REPORT_CATEGORIES, type ReportCategory,
} from "../../server/src/placeReports";
import { COMPACT_DEVICE } from "./textures";
import keyArt from "./assets/key-art.webp";
import { CITY_PARKS, CITY_ROADS } from "./citymap";
import { SHORELINE } from "./shoreline";
import { clockLabelMinutes, countOf, exactTimeLabel, landmarkEdgeDist, mapAreaColor, mapScaleBar, sceneClockLabel } from "./stabilize";
import { SUBWAY_LINES, SUBWAY_STATIONS } from "./transit";
import { LabelPlacer, boxVisible, mapStyle, mapTier, polylineBox, roadLabelPriority } from "./cityMapStyle";
import { newWheelZoomState, wheelZoomPixels } from "./cameraStability";
import { formatOpeningHours } from "./openingHours";
import { datePresets, holidayName, parseSceneDate, sceneDateIso, sceneDateLabel, seasonForDate } from "./sceneDate";
import { escapeDecision } from "./pointerLock";
import { activeStickySection, bottomHudSlot, guideSectionDoor, missionArrowDeg, noticeLeftBehind, panelCollapsesBottomMenu, stickySectionScrollTop, toggledPanel, topHudSlot, worldPaused, type NoticeAnchor } from "./hudLayers";
import { benchEnabledFromUrl } from "./bench";
import { WEBGPU_COMPOSITE_STORAGE_KEY, webgpuSpikeEnabledFromUrl } from "./phaseH";
import { parseRendererMode, type RendererMode } from "./renderMode";
import { BenchPanel } from "./BenchPanel";
import { PerfOverlay } from "./PerfOverlay";
import {
  parsePerfFlags, recordUiReactMs, setUiReactRecording,
  type DrawLayer, type PerfFlags,
} from "./perfProbe";
import { readStoredTile, writeStoredTile } from "./tileStore";
import { decodeTile } from "./tileDecode";
import { minuteDataFreshness } from "./segment6Look";
import {
  minimapFetchAllowed, minimapRetentionOrder, tileNeedsRevalidation,
  type TileFetchMode,
} from "./phaseF";

/** Age + stale naming for minute data (Segment 6 panel audit):
 * a dated feed prints how old it is, and past its cadence it is
 * named stale instead of posing as live. */
const freshNote = (asOf: string | null | undefined, cadenceMinutes: number): string => {
  const f = minuteDataFreshness(asOf, Date.now(), cadenceMinutes);
  if (!f.label) return "";
  return f.stale ? ` (${f.label} — stale, shown dated)` : ` (${f.label})`;
};

// Input limits mirror the action schemas (reportPlace note 280,
// geocode query 2-160); the server enforces them either way.
const FIELDS = {
  reportPlace: { note: { maxLength: 280 } },
  geocode: { query: { maxLength: 160, minLength: 2, required: true } },
};
/** The spawn tile (Times Square), mirroring the server's SPAWN_TILE.
 * Every player re-pull names its neighborhood: a refreshWorld call
 * with no centre is the full-city daily rotation, which standalone
 * hosts reserve for their internal scheduler and refuse for players
 * once any tile is stored. The load screen used to send exactly
 * that call when the spawn tile was missing, so a fresh or partial
 * city (Render after the 2026-12-26 redeploy) dead-ended on the
 * refusal while a host whose spawn tile was already stored (Fly)
 * never took the path. Opening the city is a neighborhood re-pull
 * around spawn — the same 3x3 a brand-new city seeds with. */
const SPAWN_TILE = { tx: 0, tz: 0 };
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
/** The title screen: painted key art, the name, and one door in.
 * Loading, failure and the start menu all stand in front of the same
 * picture, the way a shipped game opens — not a dark card that says
 * what is being pulled from where. */
function TitleBackdrop({ children }: { children: ReactNode }) {
  return (
    // Fixed, not absolute: the painted backdrop runs to the
    // physical bottom edge even where the host pane reserves its
    // tab-bar strip below the shell, so no blank bar stands under
    // the title (2026-12-23). The content column below pads for
    // that reservation, so controls never slide under the bar.
    <div className="fixed inset-0 overflow-hidden bg-[#10142b] text-[#eef1ff]">
      <img src={keyArt} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_68%]" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0b0f24]/78 via-transparent to-[#0b0f24]/88" />
      <div className="relative flex h-full flex-col items-center px-5 pt-[max(1.4rem,env(safe-area-inset-top))] pb-[calc(0.6rem+var(--bottom-padding,0px)+var(--rw-bottom-lift))] sm:pb-[calc(1.2rem+var(--bottom-padding,0px)+var(--rw-bottom-lift))]">
        <div className="mt-[4vh] text-center">
          <div className="text-[10px] font-extrabold tracking-[0.42em] text-[#7de7f7] sm:text-[11px]">
            ALL FIVE BOROUGHS · THE REAL STREETS
          </div>
          <h1 className="font-display mt-2 text-[52px] leading-[0.92] font-extrabold tracking-tight text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.65)] sm:text-[76px]">
            REAL WORLD
          </h1>
          <div className="mt-2 flex items-center justify-center gap-3">
            <span className="h-[2px] w-10 bg-[#ff2e88] sm:w-16" />
            <span className="font-display text-[17px] font-extrabold tracking-[0.34em] text-[#ffd166] drop-shadow-[0_3px_14px_rgba(0,0,0,0.8)] sm:text-[22px]">
              NEW YORK CITY
            </span>
            <span className="h-[2px] w-10 bg-[#ff2e88] sm:w-16" />
          </div>
        </div>
        <div className="mt-auto flex w-[min(420px,100%)] flex-col items-center">{children}</div>
      </div>
    </div>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** The City Guide's furniture (2026-12-21): the panel grew up from a
 * tech-demo information dump into a production guide, so every
 * section gets the same heading, card, stat and row shapes instead
 * of another wall of paragraphs. Nothing was removed to get here —
 * the same facts, credits and controls, filed where a player looks
 * for them. Row rules for the long live/controls lists live in
 * theme.css (.guide-facts / .guide-list), so a feed line never needs
 * its own class string. */
function GuideHeading({ id, title, note }: { id?: string; title: string; note?: string }) {
  return (
    <div id={id} className="mt-7 flex items-baseline justify-between gap-3 border-t border-white/10 pt-5">
      <h3 className="font-display min-w-0 text-[15px] font-extrabold tracking-tight text-white">{title}</h3>
      {note && <span className="shrink-0 text-[11px] font-bold text-[#8b95b8] tabular-nums">{note}</span>}
    </div>
  );
}
function GuideSub({ children }: { children: ReactNode }) {
  return <h4 className="mt-4 mb-0.5 text-[12px] font-extrabold text-[#eef1ff]">{children}</h4>;
}
function GuideCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
      {title && <h4 className="text-[12px] font-extrabold text-white">{title}</h4>}
      {children}
    </section>
  );
}
function GuideStat({ value, label, tone = "text-white" }: { value: string; label: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5">
      <div className={`font-display truncate text-[17px] leading-tight font-extrabold tabular-nums ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10.5px] leading-snug font-bold text-[#8b95b8]">{label}</div>
    </div>
  );
}
function GuideRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-white/7 py-2.5 last:border-0 last:pb-0">
      <div className="text-[12px] font-extrabold text-white">{label}</div>
      <p className="mt-0.5 text-xs leading-relaxed text-[#c3cbe6]">{children}</p>
    </div>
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

/** The City Guide's sections in the order they are read, one list
 * for the pinned pills and the scroll highlight so the two can never
 * disagree about what exists or what comes first. Eight, in two even
 * rows of four: Overview, Season and Sources joined the original
 * five (2026-12-21 — five pills left the header half empty, and the
 * season switch was the section people had to hunt for). About
 * closes Sources rather than standing alone: it is a short card
 * too short to own a pill honestly, and Debugging follows it at
 * the very end, likewise pill-less on purpose (2026-12-30). */
const GUIDE_SECTIONS = [
  ["info-overview", "Overview"], ["info-season", "Season"],
  ["info-live", "Right now"], ["info-progress", "Your city"],
  ["info-money", "Money"], ["info-passport", "Passport"],
  ["info-controls", "Controls"], ["info-sources", "Sources"],
] as [string, string][];

/** Which guide section is on screen right now, measured from the
 * panel as it stands: the live feeds, the passport and the credits
 * all change its length, so no offset is ever cached. Eight heading
 * rectangles once a frame at most, and only while the panel scrolls. */
function guideSectionOnScreen(): string | null {
  const scroller = document.getElementById("info-panel");
  if (!scroller) return null;
  const scrollerTop = scroller.getBoundingClientRect().top;
  return activeStickySection({
    sections: GUIDE_SECTIONS.flatMap(([id]) => {
      const el = document.getElementById(id);
      return el ? [{ id, top: el.getBoundingClientRect().top - scrollerTop + scroller.scrollTop }] : [];
    }),
    scrollTop: scroller.scrollTop,
    headerHeight: document.getElementById("info-panel-header")?.offsetHeight ?? 0,
    clientHeight: scroller.clientHeight,
    scrollHeight: scroller.scrollHeight,
  });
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
    // Overview is the top of the panel itself, header and all.
    top: id === "info-overview" ? 0 : stickySectionScrollTop({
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
    // The centre is required, not optional: no player call may ever
    // read as the scheduler's full-city refresh (see SPAWN_TILE).
    mutationFn: (vars: { force: boolean; tx: number; tz: number }) => api.refreshWorld(vars),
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
      refresh.mutate({ force: false, ...SPAWN_TILE });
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
          <div className="relative h-full">
            <TitleBackdrop>
              {worldQuery.isPending || refresh.isPending ? (
                <>
                  <div className="h-1.5 w-52 overflow-hidden rounded-full bg-white/18">
                    <div className="h-full w-1/2 animate-[slide_1.2s_ease-in-out_infinite] rounded-full bg-[#ff2e88]" />
                  </div>
                  <p className="mt-3 text-center text-[13px] font-semibold tracking-wide text-[#dbe2ff]">
                    Opening the city — streets, towers, trains and weather
                  </p>
                  <p className="mt-1 text-center text-[11px] text-[#aab4d4]">
                    The first opening can take a minute. After that, it is instant.
                  </p>
                </>
              ) : (
                <>
                  <p className="max-w-xs text-center text-sm leading-relaxed text-[#dbe2ff]">
                    {failed ? "The city didn't answer just now. It is still out there." : "The city is ready when you are."}
                  </p>
                  {refreshError && <p className="mt-1 max-w-xs text-center text-xs text-[#ff9dbd]">{refreshError}</p>}
                  <button
                    type="button"
                    // Not forced: a missing or stale spawn neighborhood
                    // pulls either way, and re-pulling nine fresh tiles
                    // on the slowest host is the opposite of a retry.
                    onClick={() => refresh.mutate({ force: false, ...SPAWN_TILE })}
                    className="mt-4 w-full rounded-full bg-[#ff2e88] py-3.5 text-[15px] font-extrabold tracking-wide text-white shadow-[0_10px_34px_rgba(255,46,136,0.45)] transition active:scale-[0.98]"
                  >
                    {failed ? "Try again" : "Open the city"}
                  </button>
                </>
              )}
            </TitleBackdrop>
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
  refresh: { isPending: boolean; error: unknown; mutate: (vars: { force: boolean; tx: number; tz: number }) => void };
  refreshError: string | null;
  refreshOutcome: {
    checked: number; updated: number; skipped: number; failures: string[];
    area: boolean; tiles: { tx: number; tz: number }[];
  } | null;
  clearRefreshError: () => void;
}) {
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  // Phase 0 benchmark session (?bench=1): the panel mounts, frame
  // sampling records, and bench teleports neither award landmarks nor
  // move the saved place. Without the flag none of this exists.
  // Phase H's WebGPU spike flag (?webgpu=1) opens the same panel —
  // the panel is where the spike reports — and opts this session
  // into the WebGPU composite (phaseH.ts), phone and tablet
  // included since 2026-12-23. The city still renders through
  // WebGL either way. The persisted form is the City Guide
  // toggle below, off by default on every tier.
  const webgpuFlag = useMemo(
    () => webgpuSpikeEnabledFromUrl(window.location.search, window.location.hash), []);
  const benchMode = useMemo(
    () => benchEnabledFromUrl(window.location.search, window.location.hash) ||
      webgpuFlag, [webgpuFlag]);
  // Phase 1 profiler flags (?perf=1 + kill switches, perfProbe.ts).
  // The pane and the phone have no URL bar, so the same experiments
  // are toggles in City Guide → Debugging (below Sources and
  // About, no pill of its own); URL flags
  // only set the starting state. ?webgpu=0 forces the composite
  // off for the session whatever the saved opt-in says — confirming
  // it is off is itself one of the experiments.
  const perfFlags = useMemo(
    () => parsePerfFlags(window.location.search, window.location.hash), []);
  interface PerfUi {
    profiler: boolean; bench: boolean;
    noRender: boolean; noUpdate: boolean;
    lensOff: boolean; shadowsOff: boolean;
    pedsOff: boolean; trafficOff: boolean; webgpuOff: boolean;
    dpr: number | null; msaa: number | null;
    tiles: number | null; draw: DrawLayer | null;
  }
  const [perfUi, setPerfUi] = useState<PerfUi>(() => ({
    profiler: perfFlags.enabled,
    bench: benchMode,
    noRender: perfFlags.noRender,
    noUpdate: perfFlags.noUpdate,
    lensOff: perfFlags.lensOff,
    shadowsOff: perfFlags.shadowsOff,
    pedsOff: perfFlags.pedsOff,
    trafficOff: perfFlags.trafficOff,
    webgpuOff: perfFlags.webgpuOff,
    dpr: perfFlags.dpr,
    msaa: perfFlags.msaa,
    tiles: perfFlags.tiles,
    draw: perfFlags.draw,
  }));
  const perfUiRef = useRef(perfUi);
  perfUiRef.current = perfUi;
  useEffect(() => {
    setUiReactRecording(perfUi.profiler || perfUi.bench);
    return () => setUiReactRecording(false);
  }, [perfUi.profiler, perfUi.bench]);
  const topHudRef = useRef<HTMLDivElement>(null);
  const [topHud, setTopHud] = useState({ bottom: 326, width: 0 });
  const gameRef = useRef<GameHandle | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [hud, setHud] = useState<HudUpdate | null>(null);
  // Phase 1 UI/React timing: dispatch (game sendHud) to effect.
  const hudDispatchAtRef = useRef(0);
  useEffect(() => {
    if (hudDispatchAtRef.current > 0) {
      recordUiReactMs(performance.now() - hudDispatchAtRef.current);
      hudDispatchAtRef.current = 0;
    }
  }, [hud]);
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
  /** Exact chosen date (ISO), or null for today, under the slider. */
  const [customDate, setCustomDate] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem("rwnyc-custom-date");
      return parseSceneDate(raw) ? raw : null;
    } catch { return null; }
  });
  const customDateRef = useRef(customDate);
  const [running, setRunning] = useState(false);
  const [crouching, setCrouching] = useState(false);
  // The on-screen buttons answer the keyboard too: Shift lights RUN,
  // Ctrl/C lights CROUCH, Space/J/K light JUMP/PUNCH/KICK while held
  // (2026-12-21 — RUN only lit for the touch toggle and the tiptoe,
  // and the rest never lit at all). Touch presses light the same
  // state, so a button's face always says whether its verb is live.
  const [verbHeld, setVerbHeld] = useState({ run: false, crouch: false, jump: false, punch: false, kick: false });
  useEffect(() => {
    const verbOf = (code: string) =>
      code === "ShiftLeft" || code === "ShiftRight" ? "run" as const
      : code === "ControlLeft" || code === "ControlRight" || code === "KeyC" ? "crouch" as const
      : code === "Space" ? "jump" as const
      : code === "KeyJ" ? "punch" as const
      : code === "KeyK" ? "kick" as const : null;
    const set = (code: string, down: boolean) => {
      const verb = verbOf(code);
      if (verb) setVerbHeld((prev) => prev[verb] === down ? prev : { ...prev, [verb]: down });
    };
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      set(e.code, true);
    };
    const up = (e: KeyboardEvent) => set(e.code, false);
    const clear = () => setVerbHeld({ run: false, crouch: false, jump: false, punch: false, kick: false });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [panel, setPanel] = useState<"none" | "landmarks" | "info" | "go" | "time">("none");
  const [pauseOpen, setPauseOpen] = useState(false);
  // Report a problem with this place (accuracy Phase 4): the
  // pause sheet carries it, naming the venue the player is in
  // or beside. The target is snapshotted when the form opens so
  // a drifting HUD can never rename the place mid-report.
  const [reportTarget, setReportTarget] =
    useState<NonNullable<HudUpdate["reportPlace"]> | null>(null);
  const [reportCategory, setReportCategory] =
    useState<ReportCategory>("wrong_kind");
  const [reportNote, setReportNote] = useState("");
  const [reportStatus, setReportStatus] = useState<string | null>(null);
  // Mouse capture is the player's call, remembered on this device,
  // and off by default (2026-12-21): with this many on-screen
  // interactions and Esc closing things layer by layer, the drag
  // camera and a cursor that is always yours is the better default.
  // Only an explicit "on" — the player flipping the switch below —
  // enables it, for new and existing players alike; no saved value,
  // a saved "off", or no storage all mean off. The game reads the
  // same saved value when built.
  // Visible FPS counter: honest measured fps from the
  // frame-interval EMA, off by default (owner, 2026-12-30 — it
  // was on by default for the playtest stretch), toggleable in
  // City Guide → Debugging and remembered. Only an explicit
  // saved "on" shows it; no saved value, a saved "off", or no
  // storage all mean off, so existing players who never touched
  // the switch get the new default too.
  const [showFps, setShowFps] = useState(() => {
    try { return localStorage.getItem("rwnyc-show-fps") === "on"; }
    catch { return false; }
  });
  const [mouseCapture, setMouseCapture] = useState(() => {
    try { return localStorage.getItem("rwnyc-mouse-capture") === "on"; }
    catch { return false; }
  });
  // WebGPU composite: off by default, the player's explicit
  // opt-in, remembered per browser like mouse capture above —
  // no saved value means off on first visit, a saved "on"
  // restores it on reload. The ?webgpu=1 flag opts one session
  // in without persisting. Shown on every screen since
  // 2026-12-23; the game itself is the authority and refuses
  // a software GPU without allocating WebGPU, and holds a
  // compact auto-start after memory pressure. A
  // fallback (no adapter, device loss, governor) shows plain
  // WebGL for the session but never erases the opt-in: the
  // switch stays where the player left it, the next load tries
  // again, and only the toggle below writes the preference.
  // Renderer mode (renderMode.ts): Auto is the default again —
  // WebGPU where the machine can (laptop, tablet, phone), WebGL
  // where it cannot, the player's explicit switch persisted.
  // Legacy on/off migrate to webgpu/webgl; ?webgpu=1 forces
  // WebGPU for the session, ?webgpu=0 forces WebGL.
  const [rendererMode, setRendererMode] = useState<RendererMode>(() => {
    try {
      if (webgpuSpikeEnabledFromUrl(window.location.search, window.location.hash)) return "webgpu";
      if (new URLSearchParams(window.location.search).get("webgpu") === "0") return "webgl";
      return parseRendererMode(localStorage.getItem(WEBGPU_COMPOSITE_STORAGE_KEY));
    } catch { return "auto"; }
  });
  const webgpuComposite = rendererMode !== "webgl";
  // Flip one Perf experiment (City Guide → Debugging). The
  // game applies it live; before the city exists the state above
  // is the starting state createGame reads. WebGPU force-off also
  // drives the composite itself, and turning it back off restores
  // the saved opt-in above — the preference is never rewritten.
  const applyPerf = (partial: Partial<typeof perfUi>) => {
    setPerfUi((prev) => ({ ...prev, ...partial }));
    const experiment: Partial<PerfFlags> & { bench?: boolean } = {};
    if (partial.bench != null) experiment.bench = partial.bench;
    if (partial.noRender != null) experiment.noRender = partial.noRender;
    if (partial.noUpdate != null) experiment.noUpdate = partial.noUpdate;
    if (partial.lensOff != null) experiment.lensOff = partial.lensOff;
    if (partial.shadowsOff != null) experiment.shadowsOff = partial.shadowsOff;
    if (partial.pedsOff != null) experiment.pedsOff = partial.pedsOff;
    if (partial.trafficOff != null) experiment.trafficOff = partial.trafficOff;
    if (partial.webgpuOff != null) experiment.webgpuOff = partial.webgpuOff;
    if (partial.profiler != null) experiment.enabled = partial.profiler;
    if ("dpr" in partial) experiment.dpr = partial.dpr ?? null;
    if ("msaa" in partial) experiment.msaa = partial.msaa ?? null;
    if ("tiles" in partial) experiment.tiles = partial.tiles ?? null;
    if ("draw" in partial) experiment.draw = partial.draw ?? null;
    if (Object.keys(experiment).length > 0) {
      gameRef.current?.debug.perf.setExperiment(experiment);
    }
    if (partial.webgpuOff != null) {
      gameRef.current?.setWebGpuComposite(
        partial.webgpuOff ? false : webgpuComposite);
    }
  };
  const cursorReleasedAt = useRef(0);
  // The City Guide pill that is lit: the section actually on screen,
  // re-measured on scroll (once a frame at most), on opening, and
  // when the live feeds land and change the panel's length.
  const [guideSection, setGuideSection] = useState("info-overview");
  const guideSpyQueued = useRef(false);
  // A section jump still waiting for the panel to mount: until it
  // lands, it — not the panel's resting top — is where the player
  // is headed, so a fast second tap switches or closes honestly.
  const guidePending = useRef<{ section: string; timer: number } | null>(null);
  const syncGuideSection = () => {
    const id = guideSectionOnScreen();
    if (id) setGuideSection((prev) => (prev === id ? prev : id));
  };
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
  const tileFetches = useRef(new Map<string,
    { mode: TileFetchMode; promise: Promise<WorldData | null> }>());
  /** When the minimap may ask for a failed tile again, and how many
   * fetches in a row failed (exponential backoff). Explicit calls — a
   * teleport, a re-pull — always go through. */
  const tileFetchRetryAt = useRef(new Map<string, number>());
  const tileFetchStrikes = useRef(new Map<string, number>());
  /** Stale scenery tiles awaiting their current-recipe swap
   * (phaseF.ts stale-while-revalidate), one timer per tile. */
  const tileRevalidateTimers = useRef(new Map<string, number>());
  /** The minimap completeness check, callable on fetch
   * completion so a map-only tile does not wait out the poll
   * behind streamer fetches. */
  const minimapEnsureRef = useRef<(() => void) | null>(null);
  const [gameNonce, setGameNonce] = useState(0);
  const startedRef = useRef(false);
  const [startupRestore, setStartupRestore] = useState<{ x: number; z: number; y?: number } | null>(null);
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
  const [searchSecs, setSearchSecs] = useState(0);
  // Scenic Route GPS: the same destination, four ways to get there.
  // Jump teleports; a yellow cab, a rideshare or GPS in a car you
  // hopped into drives the real streets. Subway and buses stay manual.
  const [goMode, setGoMode] = useState<"jump" | "taxi" | "rideshare" | "own">("jump");
  const [rideQuote, setRideQuote] = useState<{
    label: string; mode: "taxi" | "rideshare" | "own";
    quote: Awaited<ReturnType<typeof api.getRideQuote>>;
  } | null>(null);
  const [traveling, setTraveling] = useState<string | null>(null);
  /** The trip in flight is the GPS super-speed arc, not a Jump
   * teleport: the card's words follow the mode, not whether the
   * body happens to be airborne (Jump while flying teleports). */
  const [travelSuper, setTravelSuper] = useState(false);
  const [inputReset, setInputReset] = useState(0);
  // Interaction picker state, keyed by what is in reach: walking up to a
  // new overlap (bus stop + subway stairs + a cart) starts compact again,
  // and a card the player collapsed stays collapsed while they stand there.
  const [cardState, setCardState] = useState<{ key: string; mode: "chip" | "compact" | "open" } | null>(null);
  // Reading cards and the expanded place menu belong to the spot
  // they opened at (hudLayers.ts): walk around the corner or a
  // block away and they put themselves away, instead of riding
  // along until hunted down and X'd. Anchors are taken from the
  // HUD frame the surface first shows on, with the footprints of
  // the tiles around it for the line-of-sight question; a surface
  // that closes clears its anchor, so the same words read again
  // across town anchor there, not where they were first read.
  const longNoticeAnchor = useRef<{ text: string; anchor: NoticeAnchor; footprints: number[][] } | null>(null);
  const cardAnchor = useRef<{ key: string; anchor: NoticeAnchor; footprints: number[][] } | null>(null);
  // A place-bound pill (a closed shutter's hours) belongs to its
  // door the same way: it was one character under the reading-card
  // threshold, so it had neither the card's walk-away rule nor its
  // X (Edible Arrangements, 2026-12-21). Now it has both.
  const placeNoticeAnchor = useRef<{ text: string; anchor: NoticeAnchor; footprints: number[][] } | null>(null);
  useEffect(() => {
    if (!hud) return;
    const here = { x: hud.x, z: hud.z, enclosed: hud.enclosed };
    const footprintsNear = () => tilesDataRef.current
      .filter((t) => hud.x > t.bounds.minX - 60 && hud.x < t.bounds.maxX + 60 &&
        hud.z > t.bounds.minZ - 60 && hud.z < t.bounds.maxZ + 60)
      .flatMap((t) => t.buildings.map((b) => b.pts));
    if (!visibleLongNotice) longNoticeAnchor.current = null;
    else if (longNoticeAnchor.current?.text !== visibleLongNotice) {
      longNoticeAnchor.current = { text: visibleLongNotice, anchor: here, footprints: footprintsNear() };
    } else if (noticeLeftBehind(longNoticeAnchor.current.anchor, here, longNoticeAnchor.current.footprints)) {
      longNoticeAnchor.current = null;
      dismissLongNotice(visibleLongNotice);
    }
    if (!hud.notice || !hud.noticeAt) placeNoticeAnchor.current = null;
    else if (placeNoticeAnchor.current?.text !== hud.notice) {
      placeNoticeAnchor.current = {
        text: hud.notice,
        anchor: { x: hud.noticeAt.x, z: hud.noticeAt.z, enclosed: false },
        footprints: footprintsNear(),
      };
    } else if (noticeLeftBehind(placeNoticeAnchor.current.anchor, here, placeNoticeAnchor.current.footprints)) {
      placeNoticeAnchor.current = null;
      gameRef.current?.dismissNotice(hud.notice);
    }
    // A driving or flying menu travels with the vehicle by design.
    if (cardState?.mode !== "open" || hud.driving || hud.flight) cardAnchor.current = null;
    else if (cardAnchor.current?.key !== cardState.key) {
      cardAnchor.current = { key: cardState.key, anchor: here, footprints: footprintsNear() };
    } else if (noticeLeftBehind(cardAnchor.current.anchor, here, cardAnchor.current.footprints)) {
      cardAnchor.current = null;
      setCardState({ key: cardState.key, mode: "compact" });
    }
    // dismissLongNotice is read from this render on purpose: it must
    // clear the exact card the player just walked away from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud, visibleLongNotice, cardState]);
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
  const report = useMutation({
    mutationFn: (args: Parameters<typeof api.reportPlace>[0]) =>
      api.reportPlace(args),
    onError: (error) => setReportStatus(
      `That did not go through: ${error.message}`),
    onSuccess: (result) => {
      setReportStatus(result.message);
      if (result.ok) setReportNote("");
    },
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
  // The live bundle is the heaviest answer the server builds
  // (dozens of feeds), and nothing on the title screen reads it:
  // it used to fire beside getWorld and compete with the first
  // tiles for a free host's shared CPU. It loads when play
  // starts, or when the City Guide — its other reader — opens
  // from the title. Weather still lands asynchronously, as it
  // always did; it just no longer queues ahead of the streets.
  const liveWanted = started || panel === "info";
  const liveQuery = useQuery({
    queryKey: ["live-city", Math.round(liveAt.x / 600), Math.round(liveAt.z / 600)],
    queryFn: () => api.getLiveCity({ x: liveAt.x, z: liveAt.z, sx: sanitationAt.x, sz: sanitationAt.z }),
    refetchInterval: 180_000,
    retry: 1,
    enabled: liveWanted,
  });
  const sanitationQuery = useQuery({
    queryKey: ["sanitation", sanitationAt.x, sanitationAt.z],
    queryFn: () => api.getSanitation({ x: sanitationAt.x, z: sanitationAt.z }),
    staleTime: 20 * 60_000,
    retry: 1,
    enabled: liveWanted,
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
    // A reopened guide starts at its top (or at Your city, from the
    // health bar's jump a moment later, whose scroll resyncs this),
    // and live data arriving mid-read moves every section under it.
    if (panel !== "info") return;
    const frame = window.requestAnimationFrame(syncGuideSection);
    return () => window.cancelAnimationFrame(frame);
    // syncGuideSection only measures the DOM and sets state by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, liveQuery.data]);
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
      // A reset clears the game, not the person: name and marker
      // survive it; fridge and home start over with everything else.
      const keepName = progressRef.current?.name;
      const keepMarker = progressRef.current?.marker;
      progressRef.current = result.progress;
      setLongNotice(null);
      setDismissedLongNotice(null);
      gameRef.current?.clearTransientEvents();
      gameRef.current?.setProgress(result.progress);
      if (keepName) gameRef.current?.setPlayerName(keepName);
      if (keepMarker != null) gameRef.current?.setPlayerMarker(keepMarker);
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
  const fetchTileData = (tx: number, tz: number, mode: TileFetchMode = "stale-ok"): Promise<WorldData | null> => {
    const key = `${tx},${tz}`;
    const held = tilesDataRef.current.find((t) => t.tx === tx && t.tz === tz);
    // Held answers by mode (phaseF.ts TileFetchMode): scenery
    // takes any held copy, arrival ground only the current
    // recipe, a replacement never the held copy.
    if (held && (mode === "stale-ok" ||
        (mode === "current" && (held.v ?? 0) >= (world.v ?? 0))))
      return Promise.resolve(held);
    const inFlight = tileFetches.current.get(key);
    if (inFlight) {
      // Dedupe only when the in-flight mode satisfies this
      // request: scenery may join anything, arrival ground may
      // not join a stale-ok fetch (it could answer the older
      // recipe), and a replacement joins only a replacement.
      // An unsatisfied request chains after the in-flight one
      // settles and asks again at its own mode.
      const satisfies = mode === "stale-ok" ||
        (mode === "current" && inFlight.mode !== "stale-ok") ||
        (mode === "force" && inFlight.mode === "force");
      if (satisfies) return inFlight.promise;
      return inFlight.promise.catch(() => null)
        .then(() => fetchTileData(tx, tz, mode));
    }
    const request = (async (): Promise<WorldData | null> => {
      try {
        // The device's own copy first (tileStore.ts): the current
        // recipe outright, a recent recipe as revalidating
        // scenery, stored within six hours, or it does not
        // answer. Raced against a short deadline so a wedged
        // store can never hold the streamer; a replacement
        // (force) always goes to the server and rewrites the
        // stored copy. On the hosted copies this is the
        // difference between streaming new ground and
        // re-downloading the same streets from a free instance
        // after every reload.
        let parsed: WorldData | null = null;
        if (mode !== "force") {
          const stored = await Promise.race([
            readStoredTile(tx, tz, world.v).catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 700)),
          ]);
          if (stored) {
            // A corrupt stored copy is a cache miss, never a
            // failed tile: the network answer below replaces it.
            try { parsed = await decodeTile(stored.payload); }
            catch { parsed = null; }
            // Arrival ground never stands on the older recipe:
            // a stale device copy is scenery only.
            if (parsed && mode === "current" &&
                (parsed.v ?? 0) < (world.v ?? 0)) parsed = null;
          }
        }
        if (parsed == null) {
          const { tile } = await api.getTile({ tx, tz, staleOk: mode === "stale-ok" });
          // Null is outside the mapped region only; a failed pull throws
          // below, so callers can tell geography from a transient.
          if (!tile) { tileFetchRetryAt.current.set(key, Date.now() + 300_000); return null; }
          // Only the current recipe is written to the device
          // store: a stale scenery answer must not overwrite a
          // current copy, and writeStoredTile's prefix fence
          // already refuses it — this keeps the intent legible.
          void writeStoredTile(tx, tz, world.v, tile.payload).catch(() => undefined);
          parsed = await decodeTile(tile.payload);
          if (!parsed) throw new Error("Invalid tile payload");
        }
        // Stale scenery revalidates: the server is already
        // re-pulling behind its answer (or the device copy is
        // older than the store), and in a few seconds the
        // current tile swaps in through the replacement path —
        // built streets, minimap and parsed cache alike. One
        // timer per tile; a failed swap leaves the scenery
        // standing and the next approach reschedules.
        if (mode === "stale-ok" &&
            tileNeedsRevalidation(parsed.v, world.v) &&
            !tileRevalidateTimers.current.has(key)) {
          const timer = window.setTimeout(() => {
            tileRevalidateTimers.current.delete(key);
            gameRef.current?.replaceTiles([{ tx, tz }], true);
          }, 5_000);
          tileRevalidateTimers.current.set(key, timer);
        }
        tileFetchRetryAt.current.delete(key);
        tileFetchStrikes.current.delete(key);
        // Retention by distance to the player, with every tile the
        // minimap can currently show ranked first (phaseF.ts
        // minimapRetentionOrder): a streamer lookahead tile outside
        // the span must not evict the far span tile from a
        // four-tile phone memory — that was the empty corner of
        // the map, refilled and re-emptied in turn. Desktop span
        // can touch nine tiles; phone four.
        setTilesData((prev) => {
          const at = hudRef.current;
          const px = at?.x ?? parsed.spawn.x;
          const pz = at?.z ?? parsed.spawn.z;
          // Only a hair beyond the drawn span: a generous margin makes
          // the phone's 560 m map touch three 600 m tiles on an axis,
          // naming nine "pinned" tiles for a five-tile memory cap.
          const half = (COMPACT_DEVICE ? 560 : 780) / 2 + 10;
          const all = [...prev.filter((t) => !(t.tx === parsed.tx && t.tz === parsed.tz)), parsed];
          const ranked = minimapRetentionOrder(all.map((t) => ({
            tile: t,
            dist: Math.hypot((t.bounds.minX + t.bounds.maxX) / 2 - px,
              (t.bounds.minZ + t.bounds.maxZ) / 2 - pz),
            inSpan: t.bounds.maxX >= px - half && t.bounds.minX <= px + half &&
              t.bounds.maxZ >= pz - half && t.bounds.minZ <= pz + half,
            justArrived: t === parsed,
          })));
          // Five on compact, not four: the span touches four
          // tiles, and the fifth is the transition/lookahead
          // tile — at four, a moving span evicted a shown tile
          // the minimap immediately refetched, in a loop.
          const next = ranked.slice(0, COMPACT_DEVICE ? 5 : 12).map((r) => r.tile);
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
        // A finished fetch is the minimap's cue: its next missing
        // tile starts now, not at the next poll behind streamer
        // fetches (the parse gate still holds — ensure re-checks
        // it). Deferred a tick so this request's own bookkeeping
        // is settled before the check reads it.
        window.setTimeout(() => minimapEnsureRef.current?.(), 0);
      }
    })();
    tileFetches.current.set(key, { mode, promise: request });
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
      // One large JSON parse at a time on a phone is the memory
      // rule (phaseF.ts minimapFetchAllowed): if a fetch is
      // already in flight the map waits for the next check.
      // Streamer activity alone no longer darkens the map —
      // gating on streaming > 0 (2026-12-26 reload route) left
      // the map dark for as long as neighbour streets took to
      // build after a teleport, and map tiles outside the
      // streamer's reach never fetched at all. Never behind
      // walls, under a panel/keyboard, or during a teleport.
      if (!minimapFetchAllowed({
        compact: COMPACT_DEVICE,
        fetchInFlight: tileFetches.current.size > 0,
        enclosed: !!at.enclosed,
        uiHold: uiHoldRef.current,
        traveling: travelingRef.current,
      })) return;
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
      // Map tiles are scenery: a recent-recipe stored copy fills
      // the span at once while the current recipe revalidates.
      for (const m of missing.slice(0, COMPACT_DEVICE ? 1 : 2))
        void fetchTileRef.current(m.tx, m.tz, "stale-ok").catch(() => null);
    };
    // Completion-triggered re-checks are throttled: a tile the
    // retention cap keeps evicting must not spin the fetch loop
    // at network speed on the thread that draws the game.
    let lastEnsureAt = 0;
    const throttledEnsure = () => {
      const now = Date.now();
      if (now - lastEnsureAt < 300) return;
      lastEnsureAt = now;
      ensure();
    };
    minimapEnsureRef.current = throttledEnsure;
    ensure();
    // The poll is the backstop (a teleport landing, a panel
    // closing); fetch completion re-checks at once, so a
    // map-only tile no longer waits out a 1.8 s poll behind
    // streamer fetches with an empty corner showing.
    const t = window.setInterval(ensure, 900);
    return () => {
      window.clearInterval(t);
      if (minimapEnsureRef.current === throttledEnsure) minimapEnsureRef.current = null;
    };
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
          hudDispatchAtRef.current = performance.now();
          setHud(next);
          // Where you are, in case the WebView reloads under memory
          // pressure: progress is already durable on the server, and a
          // reload should hand back the same sidewalk, not Times Square.
          if (!perfUiRef.current.bench && startedRef.current && next.restorable && Date.now() - placeSavedAt.current > 2000) {
            placeSavedAt.current = Date.now();
            try { sessionStorage.setItem("rwnyc-place", JSON.stringify({ x: next.x, z: next.z, y: next.y, at: Date.now() })); } catch { /* storage is best-effort */ }
          }
        }, {
        bench: perfUiRef.current.bench,
        perf: perfFlags,
        webgpu: perfFlags.webgpuOff ? false : webgpuComposite,
        fetchTile: (tx, tz, mode) => fetchTileRef.current(tx, tz, mode),
        fetchBuilding: async (x, z, hint) =>
          (await api.getBuilding({ x, z, name: hint?.name ?? null, address: hint?.address ?? null, height: hint?.height ?? null })).building,
        rerouteRide: async (ask) => {
          const quote = await api.getRideQuote({ mode: ask.mode, from: ask.from, to: ask.to, avoid: ask.avoid });
          const option = quote.options.find((o) => (o.id === "scenic") === ask.scenic) ?? quote.options[0];
          return option ? { points: option.points, steps: option.steps, distanceM: option.distanceM, durationS: option.durationS } : null;
        },
        onProgress: (progress) => {
          if (benchMode) return;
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
    if (benchMode) (window as Window & { __cityBench?: GameHandle }).__cityBench = game;
    // A rebuilt city inherits the session, never strands it: same light,
    // same beacon, and if you were playing, you are still playing. This is
    // the re-pull dead end, closed at the root.
    game.setMode(modeRef.current, customMinutesRef.current / 60, customDateRef.current);
    if (!benchMode && progressRef.current) game.setProgress(progressRef.current);
    if (targetRef.current) game.setBeacon({ x: targetRef.current.x, z: targetRef.current.z });
    if (startedRef.current) game.start();
    else if (benchMode) {
      // A bench session steps straight in: the bookmarks are the door,
      // and the saved place stays wherever ordinary play left it.
      startedRef.current = true; setStarted(true); game.start();
    } else {
      try {
        const saved = JSON.parse(sessionStorage.getItem("rwnyc-place") ?? "null") as { x: number; z: number; y?: number; at: number } | null;
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.z) && Date.now() - saved.at < 2 * 3600_000 &&
            Math.hypot(saved.x - world.spawn.x, saved.z - world.spawn.z) > 80) {
          // Keep the title artwork up while the first street and the saved
          // destination are built. Starting here exposes an empty canvas
          // while the renderer is suspended for the destination build.
          setStartupRestore({ x: saved.x, z: saved.z, y: Number.isFinite(saved.y) ? saved.y : undefined });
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

  useEffect(() => {
    const game = gameRef.current;
    if (!startupRestore || !hud?.spawnReady || !game) return;
    let cancelled = false;
    void game.restorePlace(startupRestore.x, startupRestore.z, startupRestore.y)
      .then(async (restored) => {
        // Let the game draw the restored camera before exposing the HUD.
        if (restored) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (cancelled || gameRef.current !== game) return;
        if (restored) {
          startedRef.current = true;
          setStarted(true);
          game.start();
        }
      })
      .catch(() => { /* Leave the title available for a normal start. */ })
      .finally(() => { if (!cancelled) setStartupRestore(null); });
    return () => { cancelled = true; };
  }, [startupRestore, hud?.spawnReady, gameNonce]);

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
          ? `Area refreshed. ${refreshOutcome.updated} of ${refreshOutcome.checked} areas updated; ${refreshOutcome.failures.length} kept the previous map`
          : refreshOutcome && refreshOutcome.updated === 0
            ? "This area is already up to date"
            : refreshOutcome
              ? `Area refreshed. ${refreshOutcome.updated} areas updated`
              : "Area refreshed",
    );
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [refresh.isPending, refreshError, refreshOutcome]);

  // Each place carries its own found radius: a theatre doorway is
  // found from its sidewalk, a park from anywhere inside it.
  useEffect(() => {
    // Bench teleports are measurement, not discovery.
    if (!hud || !started || perfUi.bench) return;
    // Free-fly above the rooftops finds nothing: a landmark is
    // discovered by arriving, not by passing over it.
    if (hud.freeFly && !hud.freeFly.grounded && hud.freeFly.aglFt > 65) return;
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
    const held = panel !== "none" || mapOpen || pauseOpen;
    uiHoldRef.current = held;
    gameRef.current?.setUiHold(held, pauseOpen);
  }, [panel, mapOpen, pauseOpen]);
  const start = () => {
    startedRef.current = true;
    setStarted(true);
    gameRef.current?.start();
  };
  const chooseMode = (next: TimeMode, minutes = customMinutesRef.current, date = customDateRef.current) => {
    setMode(next);
    modeRef.current = next;
    try {
      localStorage.setItem("rwnyc-time-mode", next);
      localStorage.setItem("rwnyc-custom-minutes", String(minutes));
      if (date) localStorage.setItem("rwnyc-custom-date", date);
      else localStorage.removeItem("rwnyc-custom-date");
    } catch { /* preference only */ }
    gameRef.current?.setMode(next, minutes / 60, date);
  };
  const chooseExactDate = (iso: string | null, minutes?: number) => {
    const date = parseSceneDate(iso) ? iso : null;
    setCustomDate(date);
    customDateRef.current = date;
    if (minutes != null) {
      setCustomMinutes(minutes);
      customMinutesRef.current = minutes;
    }
    chooseMode("custom", minutes ?? customMinutesRef.current, date);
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
  // CROUCH is a toggle on touch the way RUN is: holding a third finger
  // down while steering with the stick is not a control, it is a cramp.
  // Ctrl and C hold it on a keyboard, and the button lights for either.
  const toggleCrouch = () => {
    const next = !crouching;
    setCrouching(next);
    gameRef.current?.setCrouch(next);
  };
  // Held driving controls, each finger on its own pointer: gas and steering
  // together, brake mid-turn, exactly like the stick and JUMP.
  const held = useRef({ left: false, right: false, gas: false, brake: false });
  const freeFlyHeld = useRef({ up: false, down: false });
  const holdFreeFly = (key: "up" | "down") => (down: boolean) => {
    freeFlyHeld.current[key] = down;
    gameRef.current?.setFreeFlyVertical(
      freeFlyHeld.current.up, freeFlyHeld.current.down);
  };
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
    freeFlyHeld.current = { up: false, down: false };
    gameRef.current?.setFreeFlyVertical(false, false);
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
      // A phone panel collapses the bottom menu by not drawing it
      // (hudLayers.ts), so the card's state is left exactly alone
      // and the menu — expanded list included — is back the moment
      // the panel closes. Only a desktop, which draws both, slims
      // the menu down beside its tall panel.
      if (!compactHud)
        setCardState((prev) => (prev?.mode === "open" ? { key: prev.key, mode: "compact" } : prev));
    }
    setPanel(next);
    if (next === "none") window.setTimeout(() => gameRef.current?.focusGame(), 0);
  };
  /** One door rule for every button named for a guide section —
   * the title screen's City Guide (Overview) and Controls, the
   * pause sheet's pair, and the health/score bar (Your city).
   * Closed opens at the section, open elsewhere switches straight
   * there, open at that section closes (hudLayers.ts). Before this
   * both title buttons only opened "info", so City Guide did
   * nothing while Controls was up. The pause sheet passes
   * toggle: false: a menu handing over always lands where it says. */
  const openGuideSection = (section: string, toggle = true) => {
    const pending = guidePending.current;
    if (pending) { window.clearTimeout(pending.timer); guidePending.current = null; }
    const decision = guideSectionDoor({
      panel,
      activeSection: panel === "info"
        ? pending?.section ?? guideSectionOnScreen() ?? guideSection : null,
      wanted: section, toggle,
    });
    if (decision === "close") { showPanel("none"); return; }
    if (decision === "jump") {
      resetControls();
      jumpToInfoSection(section, false);
      setGuideSection(section);
      return;
    }
    showPanel("info");
    setGuideSection(section);
    const timer = window.setTimeout(() => {
      if (guidePending.current?.timer === timer) guidePending.current = null;
      jumpToInfoSection(section, false);
      setGuideSection(section);
    }, 60);
    guidePending.current = { section, timer };
  };
  /** Exact time is its own modal, and the upper-left clock is its one
   * door: an inline section of the info panel was tried and the
   * player preferred the modal, with no second copy of the slider
   * among the info pills. Tapping the clock again puts it away. */
  const openExactTime = () => showPanel(toggledPanel(panel, "time"));
  /** The pause sheet. PAUSE in the empty slot above CROUCH (and above
   * the steering in a vehicle), Esc on a keyboard — P stays pickup,
   * the verb it already owns. Explicit pause freezes every screen;
   * panels still only auto-pause mobile. */
  const openPause = () => {
    // No pause on a terminal screen: "The city wins this round" and
    // its kin own the moment, and there is nothing to freeze.
    if (hud?.setback) return;
    resetControls(); setReportTarget(null); setPauseOpen(true);
  };
  useEffect(() => {
    if (hud?.setback && pauseOpen) setPauseOpen(false);
  }, [hud?.setback, pauseOpen]);
  const resumeGame = () => {
    setPauseOpen(false); setReportTarget(null);
    window.setTimeout(() => gameRef.current?.focusGame(), 0);
  };
  useEffect(() => {
    // When the captured cursor came back, so the Esc that freed it
    // can never also pause (pointerLock.ts). Chrome usually keeps
    // that keydown; a pane may hand it over just after the release.
    const onLockChange = () => {
      if (!document.pointerLockElement) cursorReleasedAt.current = performance.now();
    };
    document.addEventListener("pointerlockchange", onLockChange);
    return () => document.removeEventListener("pointerlockchange", onLockChange);
  }, []);
  // The pill layer for Esc (pointerLock.ts): a message the player
  // did not ask for — "You found…", "Nothing to pick up", dog poop
  // in hand, any toast or reading card — is put away by Esc instead
  // of pausing over it. Only when it is the thing actually on top:
  // a failed save, a re-pull, a trip in flight or a setback outrank
  // it, and a panel or the pause sheet closes first, leaving the
  // message for the next press. Dismissal follows the top slot's
  // own order: reading card, then toast, then the game's pill.
  const pillOpen = !gameError && !traveling &&
    !(refreshError && !refresh.isPending) && !progressQuery.isError &&
    !hud?.setback &&
    !!(visibleLongNotice || toast || (noticeText && !isLongNotice(noticeText)));
  const dismissPill = () => {
    if (visibleLongNotice) dismissLongNotice(visibleLongNotice);
    else if (toast) setToast(null);
    else if (noticeText) gameRef.current?.dismissNotice(noticeText);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape") return;
      // One layer per press: captured, Esc only frees the cursor;
      // Esc again resumes, closes the panel, puts a pill message
      // away, or pauses. The map still closes itself.
      const decision = escapeDecision({
        locked: !!document.pointerLockElement,
        msSinceRelease: cursorReleasedAt.current
          ? performance.now() - cursorReleasedAt.current : Infinity,
        mapOpen, pauseOpen, panelOpen: panel !== "none", pillOpen, started,
      });
      if (decision === "release-cursor") document.exitPointerLock();
      else if (decision === "resume") resumeGame();
      else if (decision === "close-panel") showPanel("none");
      else if (decision === "dismiss-pill") dismissPill();
      else if (decision === "pause") openPause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pauseOpen, panel, mapOpen, started, pillOpen, visibleLongNotice, toast, noticeText]);
  /** Expanding the action menu on a compact screen puts the side
   * panel away first. Opening a panel already slims the menu down;
   * this is the same one-tall-surface rule from the other side, so
   * the full menu and the City Guide can never paint
   * over each other however the taps land. A desktop has room for
   * both and keeps both. */
  const expandCard = (key: string) => {
    if (compactHud && panel !== "none") setPanel("none");
    setCardState({ key, mode: "open" });
  };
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

  const travelTo = async (
    hit: { label: string; detail?: string; x: number; z: number; inCoverage: boolean },
    via: "jump" | "gps" = "jump",
  ) => {
    if (!hit.inCoverage) return;
    if ((hudRef.current?.progress.wanted ?? 0) > 0.02) {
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
    // Jump is teleport, always — even mid-flight, where arrival
    // switches free-fly off cleanly. Only GPS while flying is the
    // super-speed arc (game.ts), which takes as long as the city
    // is wide: bound that by distance instead of the tile-load
    // minute, and say flight words on the card, not building words.
    const flying = via === "gps" && !!(hudRef.current?.freeFly &&
      !hudRef.current.freeFly.grounded);
    setTravelSuper(flying);
    const flightDist = hudRef.current
      ? Math.hypot(hit.x - hudRef.current.x, hit.z - hudRef.current.z)
      : 0;
    // Bounded, always: a tile that will not come says so and hands the
    // controls back, instead of a loading card with no exit.
    const timer = window.setTimeout(() => controller.abort(),
      flying ? Math.min(600_000, 90_000 + flightDist * 45) : 90_000);
    // Label and detail travel separately: arrival judges decks by
    // the label alone, so a bridge park is never its bridge and a
    // bridge whose detail mentions a park is still its promenade.
    const ok = (await gameRef.current?.teleport(hit.x, hit.z, controller.signal, { label: hit.label, detail: hit.detail }, via)) ?? false;
    window.clearTimeout(timer);
    if (seq !== travelSeq.current) return; // a newer trip owns the card
    travelAbort.current = null;
    setTraveling(null); travelingRef.current = false;
    setTravelSuper(false);
    if (!ok && controller.signal.aborted) {
      setGoNote(flying
        ? `Flight to ${hit.label} stopped — you're still flying where you are. Pick the address again to resume the trip.`
        : `The streets around ${hit.label} took too long to load, so nothing moved. Tap it again to retry, or pick another address.`,
      );
      if (!flying) setPanel("go");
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
    } else if (flying) {
      // Landed short, cancelled from the card, or heat ended it:
      // the flight words already said which; no map-load story.
      setGoNote(`Flight to ${hit.label} ended short of the address.`);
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
  // A search that takes a while says so, counting: a silent
  // "Looking…" for minutes reads as a hang (Trevor Day,
  // 2026-12-25). The lookup itself is bounded server-side and
  // by the client deadline; this is the honest clock on it.
  useEffect(() => {
    if (!search.isPending) { setSearchSecs(0); return; }
    const started = Date.now();
    const tick = window.setInterval(
      () => setSearchSecs(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(tick);
  }, [search.isPending]);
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
    // Flying already: GPS alone means the super-speed flight —
    // it never asks a flying player for a car, the body is the
    // vehicle. Jump stays teleport even mid-flight, ending
    // free-fly cleanly on arrival (2026-12-23, the owner's call:
    // only GPS is super speed).
    const flyingNow = !!(hudRef.current?.freeFly &&
      !hudRef.current.freeFly.grounded);
    if (flyingNow && goMode === "own") {
      void travelTo(hit, "gps"); return;
    }
    if (flyingNow && goMode !== "jump") {
      setGoNote("You're flying — GPS flies you there at super speed, Jump teleports. Land first for a cab.");
      return;
    }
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
    // The hidden code, typed where an address goes — the only
    // unlock path, phone and desktop alike. No in-game key
    // sequence: F is interact and answers on the press. A refusal
    // keeps the panel open with the reason; success closes it and
    // the lift is the answer.
    if (isFlyCodeEntry(address)) {
      setAddressError(null);
      setGoNote(null);
      if (!startedRef.current && !started) {
        // On the title the code simply does nothing, silently:
        // every wording of "start first" read as a bug to a
        // player already looking at the city behind the title
        // (2026-12-23, three times). No message at all.
        return;
      }
      // In game, the toggle must land: re-sync every started
      // flag first (App ref, App state, the game's own), so a
      // rebuilt city or a stale ref can never strand the code
      // in a silent no-op while the HUD says otherwise. A
      // missing handle keeps the panel and the typed code, so
      // the next Go retries instead of pretending success.
      const game = gameRef.current;
      if (!game) return;
      start();
      const refusal = game.enterFreeFlyCode();
      if (refusal === "") return; // silent refusal: panel stays
      if (refusal) {
        setGoNote(refusal);
      } else {
        setAddress("");
        setGoNote(null);
        showPanel("none");
      }
      return;
    }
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
  // SAY HI lives in the card itself, so no friendly row lifts it.
  const cardBottom = hud?.freeFly ? 148 : !hud?.controls.fight ? 100 : hud.progress.heldItem ? 204 : 152;
  // One owner per HUD slot (hudLayers.ts): the interaction card, the
  // near-vehicle pill, the dead-engine card and the radio name used to
  // share the bottom center and paint over each other — the Hyatt
  // guest-corridor card over "Ride the motorcycle", the radio over
  // whatever card a car was showing. Top notices likewise stacked at
  // guessed offsets that wrapped text overran. Now each slot picks a
  // single winner and the rest wait their turn.
  // The title is a title: simulation behind it, no world UI over it.
  // Toasts, word pills, fare and error cards wait for the game to
  // start; only a city that could not start at all speaks on the
  // title, because nothing behind it works anyway (2026-12-21).
  const topSlot = topHudSlot({
    gameError: !!gameError, panelOpen: panel !== "none", mapOpen,
    setback: started && !!hud?.setback, traveling: started && !!traveling,
    refreshError: started && !!refreshError && !refresh.isPending,
    progressError: started && progressQuery.isError,
    longNotice: started && !!visibleLongNotice, toast: started && !!toast,
    notice: started && !!hud?.notice && !isLongNotice(hud.notice),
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
    // The joystick and buttons stay up under every panel, Landmarks
    // included — visible behind the pause scrim, taking no touches
    // while the city holds still (2026-12-21). Opening Walk
    // New York used to make the rest of the screen vanish while no
    // other panel did (2026-12-21). The bottom menu alone yields on
    // a phone, where panel and action bar met in the middle of the
    // screen; it returns exactly as it was when the panel closes,
    // because its state was never touched (hudLayers.ts).
    started, panelOpen: panelCollapsesBottomMenu(compactHud, panel !== "none"), mapOpen,
    setback: !!hud?.setback, transitCard: !!hud?.transit,
    nearVehicle: !!hud?.nearCar, driving,
    engineDead: !!hud?.engineDead, stuck: !!hud?.stuck, radio: !!hud?.radio,
  });
  // Reading panels are tall and cover the on-screen controls, the
  // way Walk New York always has (2026-12-21, the player's call):
  // the City Guide and Go anywhere used to stop above
  // PUNCH/KICK with their text cut mid-sentence, a scroll box
  // floating over a game you were not playing while reading it.
  // The panels sit above the pause scrim and the controls (z-30
  // over z-24 over z-20), so what they cover they also own the
  // touches for; close one and the stick is exactly where it was.
  // A phone keeps its feet: the same panels stop at about three
  // quarters of the room under the HUD, so the stick, buttons and a
  // strip of city stay on screen while you read (2026-12-21 — tall
  // on desktop was a wall on a phone). Desktop keeps the full height.
  const panelRoom = `100% - ${noticeTop + 12}px`;
  const panelHeight = compactHud ? `calc((${panelRoom}) * 0.74)` : `calc(${panelRoom})`;
  // On a phone title screen the open guide used to paint over the
  // tops of City Guide / Controls (2026-12-21) — the very doors
  // that switch and close it. The title stack sits lower there
  // (TitleBackdrop's phone padding, the caption's margin), and a
  // panel opened before the game starts stops clear of the doors
  // and the text under them whatever the pane height. In game, and
  // on every desktop, the heights are exactly what they were.
  //
  // Clear of the doors was not clear enough (2026-12-21, phone
  // screenshot): the plate is translucent and a phone has no
  // backdrop blur to spare, so the title copy and the Step button
  // read straight through the guide's stats. Making the sheet
  // opaque over a scrim was not enough either — its bottom edge
  // still landed on the City Guide / Controls doors, presentable
  // through the sheet's edge in a way the desktop never does
  // (2026-12-21, second phone screenshot). The player's call: on
  // mobile the open panel hides everything. The guide is now a
  // full-screen opaque sheet — no scrim, no title, no doors
  // peeking under its edge — and the whole lower title stack,
  // doors included, hides while it is open. The sheet's own close
  // and section pills switch Guide/Controls and put it away.
  // Desktop keeps the floating panel exactly as it was.
  const titleGuideOpen = !started && compactHud && panel === "info";
  const tallPanel = { top: noticeTop, height: !started && compactHud
    ? `min(${panelHeight}, calc(100% - ${noticeTop + 148}px))` : panelHeight };
  // On mobile a panel or the map pauses the world (hudLayers.ts):
  // the city holds still behind a dim scrim, the stick
  // and buttons stay visible under it but take no touches, and the
  // panel — feeds, search, time preview — stays live. The top HUD
  // sits above the scrim on purpose, so every toggle that opened a
  // panel still closes or switches it; zoom and Earn, which act on
  // the frozen city, go quiet with the rest of the controls. A
  // desktop is untouched: no pause, no scrim, keyboard and the
  // uncovered controls exactly as they were.
  const paused = worldPaused(started, panel !== "none" || mapOpen || pauseOpen, COMPACT_DEVICE, pauseOpen);
  const pausedChip = paused ? (
    <span className="ml-auto shrink-0 rounded-full border border-[#ffd166]/50 bg-[#ffd166]/12 px-2.5 py-1 text-[10.5px] font-extrabold tracking-[0.14em] text-[#ffd166]">❚❚ PAUSED</span>
  ) : null;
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

        {hud?.sleep && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black"
            style={{ opacity: hud.sleep.fade, transition: "opacity 130ms linear" }}>
            {hud.sleep.fade > 0.55 && (
              <p className="px-6 text-center text-lg font-extrabold tracking-wide text-[#e8e2d2]">
                {hud.sleep.label}
              </p>
            )}
          </div>
        )}

        {perfUi.bench && (
          <BenchPanel getGame={() => gameRef.current} started={started} onStart={start} />
        )}

        {perfUi.profiler && (
          <PerfOverlay getGame={() => gameRef.current} />
        )}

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
        <div ref={topHudRef} aria-hidden={!started || undefined} inert={!started} className={`hud-frame pointer-events-none absolute inset-x-0 top-0 ${paused ? "z-[26]" : "z-20"} flex items-start justify-between gap-2 ${started ? "" : "invisible"}`}>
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
                onClick={() => showPanel(toggledPanel(panel, "landmarks"))}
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
                onClick={() => showPanel(toggledPanel(panel, "go"))}
              >
                {compactHud ? "Go to…" : "Go to an address"}
              </button>
            </div>
          </div>
          {started && hud && (
            <button
              type="button"
              onClick={() => {
                // The bar is Your city's door: it opens there,
                // switches there from any other section, and closes
                // the guide when Your city is already on screen.
                openGuideSection("info-progress");
              }}
              aria-expanded={panel === "info" && guideSection === "info-progress"}
              aria-label={`Health ${Math.round(hud.progress.health)}, energy ${Math.round(hud.swimEnergy)} percent, score ${hud.progress.score}, cash ${hud.progress.cash} dollars. ${panel === "info" && guideSection === "info-progress" ? "Close" : "Open"} your city progress`}
              className={`${plate} pointer-events-auto max-w-full rounded-full px-3 py-1.5 text-left text-[11px] font-extrabold transition active:scale-[0.98]`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                {!compactHud && <span className="text-[8px] font-extrabold tracking-[0.14em] text-[#aab4d4]">HEALTH</span>}
                <span className={`h-2 overflow-hidden rounded-full bg-white/15 ${compactHud ? "w-8" : "w-16"}`}>
                  <span className={`block h-full ${hud.progress.health < 30 ? "bg-[#ff5d5d]" : "bg-[#2ee06e]"}`} style={{ width: `${Math.max(0, Math.min(100, hud.progress.health))}%` }} />
                </span>
                <span className={`tabular-nums ${hud.progress.health < 30 ? "text-[#ff8a8a]" : "text-[#2ee06e]"}`}>{Math.round(hud.progress.health)}</span>
                {!compactHud && <span className="text-[8px] font-extrabold tracking-[0.14em] text-[#aab4d4]">ENERGY</span>}
                <span className={`h-2 overflow-hidden rounded-full bg-white/15 ${compactHud ? "w-5" : "w-10"}`}>
                  <span className="block h-full bg-[#22d3ee]" style={{ width: `${Math.max(0, Math.min(100, hud.swimEnergy))}%` }} />
                </span>
                {!compactHud && <span className="text-[8px] font-extrabold tracking-[0.14em] text-[#aab4d4]">SCORE</span>}
                <span className="text-[#2ee06e] tabular-nums">{hud.progress.score.toLocaleString()}</span>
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
              className={`${paused ? "pointer-events-none opacity-45" : "pointer-events-auto"} max-w-full truncate rounded-full border border-[#2ee06e]/50 bg-[#0b0e1a]/85 px-3 py-1 text-left text-[11px] font-extrabold text-[#d8ffe4] backdrop-blur-md transition active:scale-95`}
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
                onClick={() => showPanel(toggledPanel(panel, "info"))}
                aria-expanded={panel === "info"}
                aria-label="City guide and controls"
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
                if (!compactHud) setCardState((prev) => (prev?.mode === "open" ? { key: prev.key, mode: "compact" } : prev));
                setMapOpen(true);
              }}
            >
              <Minimap tiles={tilesData} hud={hud} landmarks={landmarks} discoveries={discoveries} target={target} compact={compactHud} />
            </button>
            {started && (
              // Top cluster, clear of steering and pedals, and pointer-down
              // like the horn: a held driving finger can never swallow the
              // click a zoom tap was waiting for.
              <div className={`flex gap-1.5 ${paused ? "pointer-events-none opacity-45" : ""}`} role="group" aria-label="Camera zoom">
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
            {showFps && started && hud?.perf.fps ? (
              <div aria-label={`Frame rate ${hud.perf.fps} frames per second`}
                className="pointer-events-none rounded-full border border-white/14 bg-[#0b0e1a]/82 px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap text-[#eef1ff] backdrop-blur-md">
                {hud.perf.fps} fps{hud.perf.frameMs ? ` · ${hud.perf.frameMs} ms` : ""}{hud.perf.jsMs ? ` · js ${hud.perf.jsMs}` : ""}{hud.perf.drawCalls ? ` · ${hud.perf.drawCalls.toLocaleString()} calls` : ""}
              </div>
            ) : null}
          </div>
        </div>

        {/* The pause scrim: the frozen city and its controls stay
            visible under a dim sheet, and none of them take a touch.
            Tapping the scrim is closing the panel, the way sheets
            work everywhere. Mobile only; a desktop never sees it. */}
        {paused && !pauseOpen && panel !== "none" && (
          <div aria-hidden="true" onClick={() => showPanel("none")}
            className="absolute inset-0 z-[24] bg-[#070a16]/42" />
        )}

        {/* The pause sheet: the city frozen and dimmed behind it, on
            every screen, because the player asked outright. Resume,
            the Guide, or straight to Controls — on mobile the Guide
            keeps the auto-pause, on a desktop it opens live, exactly
            as its own button does. */}
        {pauseOpen && started && (
          <>
            <div aria-hidden="true" onClick={resumeGame} className="absolute inset-0 z-[34] bg-[#070a16]/52" />
            <div role="dialog" aria-label="Paused" className={`${plate} absolute top-1/2 left-1/2 z-[35] max-h-[calc(100%-32px)] w-[min(320px,calc(100%-40px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl p-5 text-center`}>
              <div className="text-base font-extrabold tracking-[0.34em] text-[#ffd166]">❚❚ PAUSED</div>
              <div className="font-display mt-1.5 truncate text-lg font-extrabold tracking-tight">{hud?.street ?? hud?.area ?? "New York City"}</div>
              <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">The city is holding still. Nothing is moving, timing out or running you over.</p>
              <button type="button" onClick={resumeGame} autoFocus
                className="mt-4 w-full rounded-full bg-[#22d3ee] px-4 py-3 text-sm font-extrabold text-[#06202a] transition active:scale-95">
                Resume
              </button>
              <button type="button" onClick={() => { setPauseOpen(false); openGuideSection("info-overview", false); }}
                className="mt-2 w-full rounded-full border border-white/20 px-4 py-2.5 text-sm font-bold transition active:scale-95">
                City Guide
              </button>
              <button type="button" onClick={() => { setPauseOpen(false); openGuideSection("info-controls", false); }}
                className="mt-2 w-full rounded-full border border-white/20 px-4 py-2.5 text-sm font-bold transition active:scale-95">
                Controls
              </button>
              {hud?.reportPlace && !reportTarget && (
                <button type="button"
                  onClick={() => {
                    setReportTarget(hud.reportPlace);
                    setReportStatus(null);
                  }}
                  className="mt-2 w-full rounded-full border border-[#ffd166]/40 px-4 py-2.5 text-sm font-bold text-[#ffd166] transition active:scale-95">
                  Report a problem with this place
                </button>
              )}
              {reportTarget && (
                <form
                  className="mt-3 rounded-2xl border border-white/12 bg-white/4 p-3 text-left"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!hud) return;
                    setReportStatus(null);
                    report.mutate({
                      placeId: reportTarget.placeId,
                      placeName: reportTarget.name,
                      kind: reportTarget.kind,
                      archetype: reportTarget.archetype,
                      reasons: reportTarget.reasons,
                      category: reportCategory,
                      note: reportNote.trim() || null,
                      playerX: hud.x, playerZ: hud.z,
                      placeX: reportTarget.x, placeZ: reportTarget.z,
                    });
                  }}>
                  <div className="text-sm font-extrabold">
                    Something look wrong at {reportTarget.name}?
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">
                    Tell us what you noticed and it goes on the fix
                    list. No name or account is attached — just the
                    place and where you are standing.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="What looks wrong">
                    {REPORT_CATEGORIES.map((c) => (
                      <button key={c.id} type="button"
                        aria-pressed={reportCategory === c.id}
                        onClick={() => setReportCategory(c.id)}
                        className={`rounded-full px-2.5 py-1.5 text-[11px] font-extrabold transition active:scale-95 ${reportCategory === c.id ? "bg-[#ffd166] text-[#2a1e02]" : "border border-white/18 text-[#c3cbe6]"}`}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <label className="mt-3 block text-xs font-bold text-[#c3cbe6]">
                    Anything else? (optional)
                    <textarea
                      {...FIELDS.reportPlace.note}
                      value={reportNote}
                      onChange={(e) => setReportNote(e.target.value)}
                      rows={2}
                      placeholder="For example: this is a karaoke place, not a nightclub"
                      className="mt-1.5 w-full rounded-xl border border-white/18 bg-[#0b0e1a]/70 px-3 py-2 text-sm font-normal text-[#eef1ff] placeholder:text-[#8b95b8]"
                    />
                  </label>
                  {reportStatus && (
                    <p role="status" className="mt-2 text-xs leading-relaxed font-bold text-[#ffd166]">
                      {reportStatus}
                    </p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button type="submit" disabled={report.isPending}
                      className="flex-1 rounded-full bg-[#ffd166] px-4 py-2.5 text-sm font-extrabold text-[#2a1e02] transition active:scale-95 disabled:opacity-50">
                      {report.isPending ? "Sending…" : "Send report"}
                    </button>
                    <button type="button"
                      onClick={() => { setReportTarget(null); setReportStatus(null); }}
                      className="rounded-full border border-white/20 px-4 py-2.5 text-sm font-bold transition active:scale-95">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              <p className="mt-3 text-[11px] font-bold text-[#8b95b8]">{COMPACT_DEVICE ? "Tap the dimmed city to resume" : "Esc resumes"}</p>
            </div>
          </>
        )}

        {/* Panels */}
        {panel === "landmarks" && (
          <div className={`${plate} absolute right-3 z-30 w-[min(320px,calc(100%-24px))] overflow-y-auto rounded-3xl p-4`} style={{ top: noticeTop, maxHeight: panelHeight }}>
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex items-baseline justify-between rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/95 px-4 pt-4 pb-2">
              <h2 className="font-display text-lg font-extrabold tracking-tight">Walk New York</h2>
              {pausedChip}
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
          <div role="dialog" aria-label="Exact time" className={`${plate} absolute left-3 z-30 w-[min(330px,calc(100%-24px))] overflow-y-auto rounded-3xl p-4 text-sm`} style={tallPanel}>
            {/* Title and close pin like every other panel's: the date
                section made this one scroll, and the way out scrolled
                away with it (2026-12-21). */}
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex items-center justify-between gap-2 rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/95 px-4 pt-4 pb-2">
              <h2 className="font-display min-w-0 text-lg font-extrabold tracking-tight">Exact time</h2>
              {pausedChip}
              <button type="button" aria-label="Close exact time" onClick={() => showPanel("none")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0 text-[#aab4d4] transition hover:bg-white/12 hover:text-white active:scale-95">
                <CloseIcon />
              </button>
            </div>
            <div className="font-display mt-1 text-3xl font-extrabold tracking-tight tabular-nums">
              {sceneClockLabel(mode, hud?.clock ?? "", customMinutes)}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">
              {mode === "custom" && customDate
                ? "New York on the date and at the time you pick — sun, season and opening hours follow it; the map and live feeds stay today's."
                : "Today in New York at the time you pick — sun, opening hours and crowds follow it; live feeds stay live. A date is below."}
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
            {/* The date half of the clock, under the slider: one
                exact day, or one tap for a day and the hour it is
                worth seeing at. Sun angle, season dressing and
                opening hours (holiday closures included) follow
                it; no weather is invented for a picked day, and
                the city stays today's map. */}
            <div className="mt-5 border-t border-white/8 pt-4">
              <h3 className="font-display text-base font-extrabold tracking-tight">Exact date</h3>
              {(() => {
                const chosen = mode === "custom" ? parseSceneDate(customDate) : null;
                const holiday = chosen ? holidayName(chosen) : null;
                return (
                  <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">
                    {chosen
                      ? <><span className="font-extrabold text-[#eef1ff]">{sceneDateLabel(chosen)}</span>
                          {" · "}{seasonForDate(chosen) === "holiday" ? "holiday season" : seasonForDate(chosen)}
                          {holiday ? ` · ${holiday}, so holiday hours close what they close` : ""}
                          {" · that weekday's opening hours, that date's sun."}</>
                      : "Today, until you pick a day. December gets its low afternoon and lights, June its long evening, a Sunday its Sunday closures."}
                  </p>
                );
              })()}
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="date"
                  aria-label="Exact date"
                  value={customDate ?? ""}
                  onChange={(e) => chooseExactDate(e.target.value || null)}
                  className="min-w-0 flex-1 rounded-full border border-white/18 bg-white/6 px-3.5 py-2 text-sm font-bold text-[#eef1ff] [color-scheme:dark]"
                />
                <button type="button" onClick={() => chooseExactDate(null)}
                  aria-pressed={mode === "custom" && !customDate}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-extrabold transition active:scale-95 ${mode === "custom" && !customDate ? "bg-[#22d3ee] text-[#04222b]" : "border border-white/18 text-[#c3cbe6]"}`}>
                  Today
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {datePresets(new Date().getFullYear()).map((preset) => {
                  const iso = sceneDateIso(preset.date);
                  const active = mode === "custom" && customDate === iso;
                  return (
                    <button key={preset.label} type="button"
                      onClick={() => chooseExactDate(iso, preset.minutes)}
                      aria-pressed={active}
                      className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${active ? "bg-[#22d3ee] text-[#04222b]" : "border border-white/18 text-[#c3cbe6]"}`}>
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-[#8b95b8]">
                A preset sets the day and a good hour for it in one tap; the slider still moves the hour after.
                No snow or rain is invented for a picked day — manual Winter in the info panel still snows.
              </p>
            </div>
            <button type="button" onClick={() => chooseMode("live")}
              className="mt-4 w-full rounded-full bg-[#ff2e88] py-2.5 text-sm font-extrabold text-white transition active:scale-95">
              Back to Live
            </button>
          </div>
        )}

        {panel === "info" && (
          <div id="info-panel" onScroll={() => {
              if (guideSpyQueued.current) return;
              guideSpyQueued.current = true;
              window.requestAnimationFrame(() => { guideSpyQueued.current = false; syncGuideSection(); });
            }} className={titleGuideOpen
              ? "guide-sheet absolute inset-0 z-40 w-full overflow-x-hidden overflow-y-auto bg-[#0b0e1a] p-4 text-sm text-[#eef1ff] [overflow-wrap:anywhere]"
              : `${plate} absolute right-3 z-30 w-[min(330px,calc(100%-24px))] sm:w-[382px] overflow-x-hidden overflow-y-auto rounded-3xl p-4 text-sm [overflow-wrap:anywhere]`}
            style={titleGuideOpen ? undefined : tallPanel}>
            {/* Title, close and the section pills pin as one block, the
                same shape as the Go panel: however deep into the city
                you have scrolled, the eight sections stay at hand
                to jump between, the one on screen lit,
                and the close never scrolls away either. Exact time
                is not a pill here: it is the clock's own modal. */}
            <div id="info-panel-header" className={`sticky -top-4 z-10 -mx-4 -mt-4 rounded-t-3xl border-b border-white/8 px-4 pt-4 pb-2.5 ${titleGuideOpen ? "guide-sheet-header bg-[#0b0e1a]" : "bg-[#0b0e1a]"}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-lg leading-tight font-extrabold tracking-tight">City Guide</h2>
                  <p className="truncate text-[11px] font-bold text-[#8b95b8]">All five boroughs, updated with real city data</p>
                </div>
                {pausedChip}
                <button type="button" aria-label="Close city guide" onClick={() => showPanel("none")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0 text-[#aab4d4] transition hover:bg-white/12 hover:text-white active:scale-95">
                  <CloseIcon />
                </button>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5" role="navigation" aria-label="City guide sections">
                {GUIDE_SECTIONS.map(([id, label]) => (
                  <button key={id} type="button" onClick={() => jumpToInfoSection(id)}
                    aria-current={guideSection === id ? "true" : undefined}
                    className={`rounded-full border px-0.5 py-1 text-[10.5px] font-extrabold whitespace-nowrap transition active:scale-95 sm:text-[11px] ${guideSection === id ? "border-[#22d3ee] bg-[#22d3ee] text-[#04222b]" : "border-white/18 text-[#c3cbe6] hover:bg-white/8"}`}>{label}</button>
                ))}
              </div>
            </div>
            <p id="info-overview" className="mt-3 text-[13px] leading-relaxed text-[#c3cbe6]">
              All five boroughs, plus Fort Lee across the George Washington Bridge — from
              Tottenville to Wakefield, the Rockaways to Riverdale. Drive the bridges, take the
              BQE toward Flushing, or enter an address in Go to travel straight there.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <GuideStat value={REGION_TILE_COUNT.toLocaleString()} label="areas to explore" />
              <GuideStat value={cityTotals.buildings.toLocaleString()} label="buildings nearby" />
              <GuideStat value={cityTotals.streets.toLocaleString()} label="named street segments" />
              <GuideStat value={cityTotals.places.toLocaleString()} label="named places nearby" />
            </div>
            <GuideCard title="A living map">
              <p className="mt-1 text-xs leading-relaxed text-[#c3cbe6]">
                The city is built from OpenStreetMap data dated {mapDate}. New areas load the
                first time you visit them. Saved areas are refreshed on a daily rotation,
                oldest first.
              </p>
            <div className="mt-3 text-xs text-[#aab4d4]">
              <RefreshStatusLine status={status} mutation={refresh} />
            </div>
            {refreshError && !refresh.isPending && (
              <p className="mt-2 text-xs font-bold text-[#ff9dbd]">Refresh failed: {refreshError}</p>
            )}
            {refreshOutcome && !refresh.isPending && (
              <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
                Last refresh checked {refreshOutcome.checked} areas and updated {refreshOutcome.updated}
                {refreshOutcome.skipped ? ` (${refreshOutcome.skipped} already current)` : ""}.
                {refreshOutcome.failures.length
                  ? ` The previous map is still in use for: ${refreshOutcome.failures.join("; ")}`
                  : ""}
              </p>
            )}
            <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
              Refresh covers your current neighborhood and the areas around it. Other saved
              areas update in the background, and new areas load as you reach them.
            </p>
            {started && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPanel("none");
                    gameRef.current?.start();
                  }}
                  className="col-span-2 rounded-full bg-[#22d3ee] px-4 py-2.5 text-[13px] font-extrabold text-[#06202a] transition active:scale-95"
                >
                  Back to the city
                </button>
                <button
                  type="button"
                  disabled={(hud?.progress.wanted ?? 0) > 0.02}
                  title={(hud?.progress.wanted ?? 0) > 0.02 ? "Not while you're wanted" : undefined}
                  onClick={() => {
                    if ((hudRef.current?.progress.wanted ?? 0) > 0.02) return;
                    if (gameRef.current?.goHome()) {
                      setPanel("none");
                      gameRef.current?.start();
                    }
                    gameRef.current?.focusGame();
                  }}
                  className="col-span-2 flex items-center justify-between gap-2 rounded-full border border-[#7dd3fc]/60 bg-[#7dd3fc]/12 px-4 py-2.5 text-left transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:saturate-0"
                >
                  <span className="min-w-0">
                    <span className="block text-[13px] font-extrabold text-[#d8f2ff]">Go home</span>
                    <span className="block truncate text-[11px] font-bold text-[#aab4d4]">
                      {(hud?.progress.wanted ?? 0) > 0.02
                        ? "Not while you're wanted — lose the heat first"
                        : hud?.home ? `${hud.home.label} · ${Math.round(hud.home.dist)} m away` : "Straight into your apartment"}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-extrabold text-[#7dd3fc]">Go in ›</span>
                </button>
                <button
                  type="button"
                  disabled={refresh.isPending}
                  onClick={repullArea}
                  className="rounded-full bg-[#ff2e88] px-3 py-2 text-[12px] font-extrabold text-white transition active:scale-95 disabled:opacity-50"
                >
                  {refresh.isPending ? "Refreshing…" : "Refresh this area"}
                </button>
                <button
                  type="button"
                  disabled={(hud?.progress.wanted ?? 0) > 0.02}
                  onClick={() => {
                    if ((hudRef.current?.progress.wanted ?? 0) > 0.02) return;
                    gameRef.current?.recenter();
                    setPanel("none");
                  }}
                  className="rounded-full border border-white/20 px-3 py-2 text-[12px] font-bold transition active:scale-95 disabled:opacity-45"
                >
                  {(hud?.progress.wanted ?? 0) > 0.02 ? "Wanted — no quick travel" : "Back to Times Square"}
                </button>
              </div>
            )}
            </GuideCard>
            <GuideHeading title="How the city works" />
            <GuideCard title="Streets & traffic">
              <p className="mt-1 text-xs leading-relaxed text-[#c3cbe6]">
                Building footprints, streets, traffic signals, crossings and subway entrances
                come from the real map. Traffic follows actual one-way streets, pedestrians use
                marked crosswalks, and drivers brake and steer around people in the road. People
                also move out of the way of approaching cars, including yours.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#c3cbe6]">
                Collisions have lasting effects: cars can be shoved aside, poles bend, hydrants
                spray, and body damage stays until you switch vehicles.
              </p>
            </GuideCard>
            <GuideCard title="Buildings & landmarks">
              <p className="mt-1 text-xs leading-relaxed text-[#c3cbe6]">
                {PHOTO_FACADES.length} theater, church and landmark fronts use freely licensed
                photographs of the real buildings, fitted to their mapped walls without
                stretching.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#c3cbe6]">
                Chain stores use their familiar colors at their real addresses. Delis, pubs and
                pizzerias carry their real names, and other buildings take their style from their
                mapped color, material and year built.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#c3cbe6]">
                Bridges and highways follow their real routes, with towers, cables and ramps;
                deck heights are adjusted for gameplay. The Vessel, Statue of Liberty, Empire
                State, Chrysler, One World Trade, Yankee Stadium, Cyclone, Parachute Jump and
                Unisphere are modeled in 3D at their real locations.
              </p>
            </GuideCard>
            <GuideHeading id="info-season" title="Season" />
            {/* Home Guide is read-only: season choices stay visible but
                greyed until the game starts (layout preserved). */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([["auto", "Live"], ["spring", "Spring"], ["summer", "Summer"], ["autumn", "Autumn"], ["winter", "Winter"], ["holiday", "Holiday"]] as [SeasonMode, string][]).map(([season, label]) => (
                <button key={season} type="button" disabled={!started} title={started ? undefined : "In game only"} onClick={() => gameRef.current?.setSeasonMode(season)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-extrabold capitalize transition active:scale-95 ${hud?.season.mode === season ? "border-[#ffd166] bg-[#ffd166]/20 text-[#ffd166]" : "border-white/20"} ${started ? "" : "cursor-not-allowed opacity-40 saturate-0"}`}>
                  {label}
                </button>
              ))}
            </div>
            <GuideHeading id="info-weather" title="Weather" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([["live", "Live"], ["clear", "Clear"], ["cloudy", "Cloudy"], ["rain", "Rain"], ["storm", "Storm"], ["snow", "Snow"], ["fog", "Fog"]] as [WeatherMode, string][]).map(([mode, label]) => (
                <button key={mode} type="button" disabled={!started} title={started ? undefined : "In game only"} onClick={() => gameRef.current?.setWeatherMode(mode)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-extrabold capitalize transition active:scale-95 ${(hud?.weather.mode ?? "live") === mode ? "border-[#ffd166] bg-[#ffd166]/20 text-[#ffd166]" : "border-white/20"} ${started ? "" : "cursor-not-allowed opacity-40 saturate-0"}`}>
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-[#aab4d4]">{(hud?.weather.mode ?? "live") === "live"
              ? "Live weather, as the city reports it."
              : "Fixed weather until you pick Live again. Rain brings the umbrellas out; Snow covers the ground and clears when you switch away."}</p>
            <p className="mt-1.5 text-xs text-[#aab4d4]">Showing {hud?.season.theme ?? "the real season"}{hud?.season.mode === "auto" ? " based on today's date in New York" : ", selected manually. Weather below is its own choice"}.
              {hud?.fair?.active ? ` Today's street fair: ${hud.fair.name}.` : ""}</p>
            <GuideHeading id="info-live" title="The city right now" note="Live data" />
            {liveQuery.data ? (
              <div className="guide-facts">
                <p className="guide-intro">Updated {new Date(liveQuery.data.fetchedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })} · astronomical season: {liveQuery.data.season} · holiday decorations run December 1–January 6{liveQuery.data.holiday ? ` · ${liveQuery.data.holiday}` : ""}</p>
                {!!(liveQuery.data.weather || liveQuery.data.tide) && <GuideSub>Weather &amp; water</GuideSub>}
                {liveQuery.data.weather && <p>Weather: {liveQuery.data.weather.description}{liveQuery.data.weather.temperature != null ? ` · ${Math.round(liveQuery.data.weather.temperature)}°${liveQuery.data.weather.unit}` : ""}{liveQuery.data.weather.airQualityIndex != null ? ` · AQI ${liveQuery.data.weather.airQualityIndex} ${liveQuery.data.weather.airQualityDescription ?? ""}` : ""}{liveQuery.data.weather.sunrise ? ` · sunrise ${liveQuery.data.weather.sunrise}` : ""}{liveQuery.data.weather.sunset ? ` · sunset ${liveQuery.data.weather.sunset}` : ""}</p>}
                {liveQuery.data.weather?.alerts.map((a) => <p key={a} className="font-bold text-[#ffd166]">{a}</p>)}
                {liveQuery.data.tide && <p>{liveQuery.data.tide.station} tide: {liveQuery.data.tide.feet.toFixed(2)} ft at {liveQuery.data.tide.observedAt} (NOAA)</p>}
                <GuideSub>Streets &amp; transit</GuideSub>
                <p>Citi Bike: {liveQuery.data.citibike.length} docks within about 2.3 miles, nearest first{liveQuery.data.citibikeAsOf ? ` · as of ${new Date(liveQuery.data.citibikeAsOf).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}` : ""} (GBFS)</p>
                <p>Construction permits within about a mile: {liveQuery.data.construction.length} (NYC DOT). Permits may cover only part of the day, so work zones are marked with cones rather than closed streets</p>
                {liveQuery.data.construction.slice(0, 3).map((w, i) => <p key={i}>· {w.street}{w.purpose ? ` — ${w.purpose}` : ""}</p>)}
                <GuideSub>On the calendar</GuideSub>
                <p>Permitted events: {liveQuery.data.events.length} · film shoots: {liveQuery.data.filmShoots.length} (NYC Open Data)</p>
                {liveQuery.data.events.slice(0, 3).map((e, i) => <p key={i}>· {e.name} — {e.location.slice(0, 180)}</p>)}
                {liveQuery.data.filmShoots.slice(0, 2).map((e, i) => <p key={`f${i}`}>· Film: {e.category} — {e.location}</p>)}
                {liveQuery.data.sports.slice(0, 4).map((e, i) => <p key={`s${i}`}>· {e.title}{e.status ? ` (${e.status})` : ""}</p>)}
                <GuideSub>Service alerts</GuideSub>
                <p>MTA service alerts right now: {liveQuery.data.transitAlerts.length} (MTA GTFS-Realtime; also shown on station boards and bus information)</p>
                {liveQuery.data.transitAlerts.slice(0, 5).map((a, i) => <p key={`a${i}`}>· {a.routes.join(" ")} — {a.headline}</p>)}
                {!!(sanitationHere || liveQuery.data.nearby.rats || liveQuery.data.nearby.calls311 || liveQuery.data.nearby.foodGrades.length || liveQuery.data.nearby.trees) && <GuideSub>Street life, within about a mile</GuideSub>}
                {sanitationHere && <p>Sanitation here: DSNY {sanitationHere.district ?? ""} {sanitationHere.section ?? ""} · refuse {sanitationHere.refuse ?? "—"}{sanitationHere.recycling ? ` · recycling ${sanitationHere.recycling}` : ""}{sanitationHere.organics ? ` · organics ${sanitationHere.organics}` : ""}{sanitationHere.bulk ? ` · bulk ${sanitationHere.bulk}` : ""} (DSNY schedule; bags go out the evening before collection, truck works the block 5–11am on collection day)</p>}
                {liveQuery.data.nearby.rats && <p>Rats: {liveQuery.data.nearby.rats.inspections} Health Department inspections within about a mile this year, {liveQuery.data.nearby.rats.active} failed for rat activity . Rat activity in the game is based on this record (NYC Rat Map)</p>}
                {liveQuery.data.nearby.calls311 && <p>311 within about a mile, last 7 days — street-life calls only (NYC Open Data, street types only): {liveQuery.data.nearby.calls311.total} street-life calls · {liveQuery.data.nearby.calls311.noise} noise · {liveQuery.data.nearby.calls311.rodent} rodent{liveQuery.data.nearby.calls311.top.length ? ` · most: ${liveQuery.data.nearby.calls311.top.map((t) => `${t.type} ${t.count}`).join(", ")}` : ""}</p>}
                {liveQuery.data.nearby.calls311?.recent.slice(0, 3).map((c, i) => <p key={`c${i}`}>· {c.date} {c.type}{c.descriptor ? ` — ${c.descriptor}` : ""}{c.address ? ` · ${c.address}` : ""}</p>)}
                {liveQuery.data.nearby.foodGrades.length > 0 && <p>Restaurant grades within about a mile: {liveQuery.data.nearby.foodGrades.length} inspected (DOHMH, latest grade each) · {liveQuery.data.nearby.foodGrades.slice(0, 4).map((f) => `${f.name} ${f.grade}`).join(" · ")}</p>}
                {liveQuery.data.nearby.trees && <p>Street trees: {liveQuery.data.nearby.trees.count} alive in the 2015 census within about half a mile{liveQuery.data.nearby.trees.top.length ? ` · ${liveQuery.data.nearby.trees.top.map((t) => `${t.name} ${t.count}`).join(", ")}` : ""}</p>}
                {!!(liveQuery.data.nearby.trafficSpeeds || liveQuery.data.nearby.collisions || liveQuery.data.nearby.counter || liveQuery.data.nearby.harbor || liveQuery.data.nearby.ferryRidership || liveQuery.data.nearby.meters) && <GuideSub>Traffic &amp; harbor</GuideSub>}
                {liveQuery.data.nearby.trafficSpeeds && <p>DOT traffic speeds: {liveQuery.data.nearby.trafficSpeeds.averageMph} mph average on the nearest links{liveQuery.data.nearby.trafficSpeeds.asOf ? `, as of ${liveQuery.data.nearby.trafficSpeeds.asOf.slice(0, 16).replace("T", " ")}${freshNote(liveQuery.data.nearby.trafficSpeeds.asOf, 15)}` : ""}. Dated DOT links, never dressed as live when stale</p>}
                {liveQuery.data.nearby.collisions && <p>Collisions within about a mile, last {liveQuery.data.nearby.collisions.days} days: {liveQuery.data.nearby.collisions.crashes} crashes, {liveQuery.data.nearby.collisions.injured} people injured, {liveQuery.data.nearby.collisions.killed} killed (NYPD{liveQuery.data.nearby.collisions.latest ? `, latest ${liveQuery.data.nearby.collisions.latest}` : ""})</p>}
                {liveQuery.data.nearby.counter && <p>Nearest DOT counter: {liveQuery.data.nearby.counter.name}, {liveQuery.data.nearby.counter.distM} m · {liveQuery.data.nearby.counter.latest.map((c) => `${c.mode}${c.direction ? ` ${c.direction}` : ""} ${c.count}`).join(", ")}{liveQuery.data.nearby.counter.at ? ` at ${liveQuery.data.nearby.counter.at.slice(0, 16).replace("T", " ")}${freshNote(liveQuery.data.nearby.counter.at, 15)}` : ""} (DOT 15-minute counts)</p>}
                {liveQuery.data.nearby.harbor && <p>Harbor water: station {liveQuery.data.nearby.harbor.station ?? "?"} sampled {liveQuery.data.nearby.harbor.date}{liveQuery.data.nearby.harbor.temperatureC != null ? ` · ${liveQuery.data.nearby.harbor.temperatureC}°C` : ""}{liveQuery.data.nearby.harbor.dissolvedOxygen != null ? ` · dissolved oxygen ${liveQuery.data.nearby.harbor.dissolvedOxygen} mg/L` : ""} (NYC DEP sample)</p>}
                {liveQuery.data.nearby.ferryRidership && <p>Staten Island Ferry ridership {liveQuery.data.nearby.ferryRidership.date}: {liveQuery.data.nearby.ferryRidership.whitehall?.toLocaleString()} from Whitehall, {liveQuery.data.nearby.ferryRidership.stGeorge?.toLocaleString()} from St. George (DOT) · you can ride the ferry from either terminal</p>}
                {liveQuery.data.nearby.meters && <p>Parking meters within about a mile: {liveQuery.data.nearby.meters.active} recorded active of {liveQuery.data.nearby.meters.count} in DOT's meter inventory (an inventory, not a live occupancy feed)</p>}
                {!!(liveQuery.data.nearby.cityAtWork || liveQuery.data.nearby.pavement || liveQuery.data.nearby.resurfacing.length || liveQuery.data.nearby.floodNet[0]) && <GuideSub>The city at work</GuideSub>}
                {liveQuery.data.nearby.cityAtWork && <p>The city at work, fiscal {liveQuery.data.nearby.cityAtWork.fiscalYear}: {liveQuery.data.nearby.cityAtWork.people.toLocaleString()} people on the payroll. Totals are shown by agency only: {liveQuery.data.nearby.cityAtWork.agencies.slice(0, 6).map((a) => `${a.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} ${a.people.toLocaleString()}`).join(" · ")}</p>}
                {!!liveQuery.data.nearby.cityAtWork?.titles?.length && <p>Who the city employs, by title (aggregate headcount and average base salary, no names): {liveQuery.data.nearby.cityAtWork.titles.slice(0, 6).map((t) => `${t.title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} ${t.people.toLocaleString()}${t.avgSalary ? ` · $${t.avgSalary.toLocaleString()}` : ""}`).join(" · ")}</p>}
                {!!liveQuery.data.nearby.cityAtWork?.titles?.length && <p>On the street, about three in ten neighbors carry a fictional city job in those proportions — teachers first, then paraprofessionals, police, firefighters, sanitation — uniformed where the work is uniformed, commuting on its shift, salary shown only as the band the title averages in. Venue doors are staffed by the hour: ushers and a line before the evening show, teachers at the school gate, couriers on the lunch rush, the bell desk all night. Walk up and ask about the shift.</p>}
                {liveQuery.data.nearby.pavement && <p>Pavement within about a mile: {liveQuery.data.nearby.pavement.average} average rating over {liveQuery.data.nearby.pavement.segments} DOT segments{liveQuery.data.nearby.pavement.worst[0] ? ` · roughest ${liveQuery.data.nearby.pavement.worst[0].street} at ${liveQuery.data.nearby.pavement.worst[0].rating}` : ""}</p>}
                {liveQuery.data.nearby.resurfacing.slice(0, 3).map((r, i) => <p key={`r${i}`}>· Recent resurfacing citywide {r.date}: {r.street}{r.from ? ` from ${r.from}` : ""}{r.to ? ` to ${r.to}` : ""}{r.shift ? ` · ${r.shift}` : ""}{r.distM ? ` · ${r.distM} m` : ""}</p>)}
                {liveQuery.data.nearby.floodNet[0] && <p>FloodNet latest street flooding: {liveQuery.data.nearby.floodNet[0].sensor}{liveQuery.data.nearby.floodNet[0].started ? ` · ${liveQuery.data.nearby.floodNet[0].started.slice(0, 16).replace("T", " ")}${freshNote(liveQuery.data.nearby.floodNet[0].started, 60 * 24)}` : ""} (FloodNet sensors){liveQuery.data.nearby.floodNet[0].maxInches != null ? ` · ${liveQuery.data.nearby.floodNet[0].maxInches} inches deep` : ""}</p>}
                {!!(liveQuery.data.nearby.linkNyc || liveQuery.data.nearby.markets[0] || liveQuery.data.nearby.gardens?.count || liveQuery.data.nearby.diningOut || liveQuery.data.nearby.storefronts || liveQuery.data.nearby.restrooms[0] || liveQuery.data.nearby.pops?.count || liveQuery.data.nearby.litterBaskets || liveQuery.data.nearby.facilities || liveQuery.data.nearby.openStreets?.current.length || liveQuery.data.nearby.beach[0] || liveQuery.data.nearby.publicArt?.nearest[0] || liveQuery.data.nearby.monuments?.nearest[0] || liveQuery.data.nearby.drinkingFountains?.count || liveQuery.data.nearby.busShelters?.count || liveQuery.data.nearby.hydrants || liveQuery.data.nearby.bikeRoutes?.count || liveQuery.data.nearby.coolingTowers?.count || liveQuery.data.nearby.openStreets || liveQuery.data.nearby.dogRuns?.nearest[0] || liveQuery.data.nearby.skateparks?.nearest[0] || liveQuery.data.nearby.pools?.nearest[0] || liveQuery.data.nearby.playgrounds?.nearest[0]) && <GuideSub>Near you</GuideSub>}
                {liveQuery.data.nearby.linkNyc && <p>LinkNYC kiosks within about half a mile: {liveQuery.data.nearby.linkNyc.count}, standing where OTI records them</p>}
                {liveQuery.data.nearby.markets[0] && <p>Nearest farmers market: {liveQuery.data.nearby.markets[0].name}, {liveQuery.data.nearby.markets[0].distM} m{liveQuery.data.nearby.markets[0].days ? ` · ${liveQuery.data.nearby.markets[0].days}` : ""}{liveQuery.data.nearby.markets[0].hours ? ` · ${formatOpeningHours(liveQuery.data.nearby.markets[0].hours)}` : ""}</p>}
                {liveQuery.data.nearby.gardens && liveQuery.data.nearby.gardens.count > 0 && <p>GreenThumb gardens within about a mile: {liveQuery.data.nearby.gardens.count}{liveQuery.data.nearby.gardens.nearest[0] ? ` · nearest ${liveQuery.data.nearby.gardens.nearest[0].name}, ${liveQuery.data.nearby.gardens.nearest[0].distM} m` : ""}</p>}
                {liveQuery.data.nearby.diningOut && <p>Dining Out NYC within about a mile: {liveQuery.data.nearby.diningOut.count} issued, unexpired licensed setups, tables standing at their frontages (roadway setups April–November) · {liveQuery.data.nearby.diningOut.roadway} roadway · {liveQuery.data.nearby.diningOut.sidewalk} sidewalk</p>}
                {liveQuery.data.nearby.storefronts && <p>Storefronts reported {liveQuery.data.nearby.storefronts.year ?? ""} within about a mile: {liveQuery.data.nearby.storefronts.reported}, {liveQuery.data.nearby.storefronts.vacant} vacant at year end (NYC Finance totals)</p>}
                {liveQuery.data.nearby.restrooms[0] && <p>Nearest public restroom: {liveQuery.data.nearby.restrooms[0].name}, {liveQuery.data.nearby.restrooms[0].distM} m{liveQuery.data.nearby.restrooms[0].hours ? ` · ${formatOpeningHours(liveQuery.data.nearby.restrooms[0].hours)}` : ""}</p>}
                {liveQuery.data.nearby.pops && liveQuery.data.nearby.pops.count > 0 && <p>Privately owned public spaces within about a mile: {liveQuery.data.nearby.pops.count}{liveQuery.data.nearby.pops.nearest[0] ? ` · ${liveQuery.data.nearby.pops.nearest[0].name}, ${liveQuery.data.nearby.pops.nearest[0].distM} m` : ""}. These spaces are open to the public by law</p>}
                {liveQuery.data.nearby.litterBaskets && <p>DSNY litter baskets within about a mile: {liveQuery.data.nearby.litterBaskets.count}</p>}
                {liveQuery.data.nearby.facilities && <p>Civic facilities within about a mile: {liveQuery.data.nearby.facilities.count} · {liveQuery.data.nearby.facilities.groups.slice(0, 4).map((g) => `${g.name} ${g.count}`).join(", ")}</p>}
                {liveQuery.data.nearby.openStreets?.current.slice(0, 3).map((o, i) => <p key={`o${i}`}>· Open Street: {o.street}{o.from ? ` from ${o.from}` : ""}{o.to ? ` to ${o.to}` : ""}{o.days ? ` · ${o.days}` : ""}{o.ends ? ` · approved to ${o.ends}` : ""}</p>)}
                {liveQuery.data.nearby.openStreets && liveQuery.data.nearby.openStreets.current.length === 0 && <p>Open Streets: none currently approved near you{liveQuery.data.nearby.openStreets.latestEnd ? ` — the last approved season in DOT's file ended ${liveQuery.data.nearby.openStreets.latestEnd}` : ""}. Expired approvals do not close streets here.</p>}
                {liveQuery.data.nearby.dogRuns?.nearest[0] && <p>Dog runs within about a mile: {liveQuery.data.nearby.dogRuns.count} in Parks records, fenced with owners and dogs by the hour · nearest {liveQuery.data.nearby.dogRuns.nearest[0].name}, {liveQuery.data.nearby.dogRuns.nearest[0].distM} m</p>}
                {liveQuery.data.nearby.skateparks?.nearest[0] && <p>Skateparks within about a mile: {liveQuery.data.nearby.skateparks.count}, ramps and skaters where Parks built them · nearest {liveQuery.data.nearby.skateparks.nearest[0].name}, {liveQuery.data.nearby.skateparks.nearest[0].distM} m</p>}
                {liveQuery.data.nearby.pools?.nearest[0] && <p>Pools within about a mile: {liveQuery.data.nearby.pools.count} in Parks records · nearest {liveQuery.data.nearby.pools.nearest[0].name}{liveQuery.data.nearby.pools.nearest[0].detail ? ` (${liveQuery.data.nearby.pools.nearest[0].detail})` : ""}, {liveQuery.data.nearby.pools.nearest[0].distM} m. Outdoor pools fill in summer and stand drained out of season.</p>}
                {liveQuery.data.nearby.playgrounds?.nearest[0] && <p>Playgrounds within about a mile: {liveQuery.data.nearby.playgrounds.count} with dedicated children's areas · nearest {liveQuery.data.nearby.playgrounds.nearest[0].name}, {liveQuery.data.nearby.playgrounds.nearest[0].distM} m, families by day</p>}
                {liveQuery.data.nearby.beach[0] && <p>Beach water latest sample: {liveQuery.data.nearby.beach[0].beach} {liveQuery.data.nearby.beach[0].date}{liveQuery.data.nearby.beach[0].enterococci != null ? ` · enterococci ${liveQuery.data.nearby.beach[0].enterococci}` : ""}</p>}
                {liveQuery.data.nearby.publicArt?.nearest[0] && <p>Public art within about a mile: {liveQuery.data.nearby.publicArt.count} works in the city's outdoor inventory, standing on plinths at their recorded points · nearest “{liveQuery.data.nearby.publicArt.nearest[0].title}”{liveQuery.data.nearby.publicArt.nearest[0].year ? ` (${liveQuery.data.nearby.publicArt.nearest[0].year})` : ""}, {liveQuery.data.nearby.publicArt.nearest[0].distM} m{liveQuery.data.nearby.publicArt.nearest[0].place ? ` at ${liveQuery.data.nearby.publicArt.nearest[0].place}` : ""}</p>}
                {liveQuery.data.nearby.monuments?.nearest[0] && <p>Monuments within about a mile: {liveQuery.data.nearby.monuments.count} standing in Parks records and on their pedestals here · nearest {liveQuery.data.nearby.monuments.nearest[0].name}{liveQuery.data.nearby.monuments.nearest[0].year ? `, dedicated ${liveQuery.data.nearby.monuments.nearest[0].year}` : ""}, {liveQuery.data.nearby.monuments.nearest[0].distM} m{liveQuery.data.nearby.monuments.nearest[0].park ? ` in ${liveQuery.data.nearby.monuments.nearest[0].park}` : ""}</p>}
                {liveQuery.data.nearby.drinkingFountains && liveQuery.data.nearby.drinkingFountains.count > 0 && <p>Drinking fountains within about a mile: {liveQuery.data.nearby.drinkingFountains.count} in the Parks inventory, drinkable where they stand{liveQuery.data.nearby.drinkingFountains.nearest[0] ? ` · nearest ${liveQuery.data.nearby.drinkingFountains.nearest[0].distM} m${liveQuery.data.nearby.drinkingFountains.nearest[0].park ? ` in ${liveQuery.data.nearby.drinkingFountains.nearest[0].park}` : ""}` : ""}</p>}
                {liveQuery.data.nearby.busShelters && liveQuery.data.nearby.busShelters.count > 0 && <p>Bus stop shelters within about a mile: {liveQuery.data.nearby.busShelters.count}, standing at their recorded corners{liveQuery.data.nearby.busShelters.nearest[0]?.street ? ` · nearest at ${liveQuery.data.nearby.busShelters.nearest[0].street}${liveQuery.data.nearby.busShelters.nearest[0].cross ? ` and ${liveQuery.data.nearby.busShelters.nearest[0].cross}` : ""}, ${liveQuery.data.nearby.busShelters.nearest[0].distM} m${liveQuery.data.nearby.busShelters.nearest[0].routes ? ` · routes ${liveQuery.data.nearby.busShelters.nearest[0].routes}` : ""}${liveQuery.data.nearby.busShelters.nearest[0].bench ? " · bench" : ""}${liveQuery.data.nearby.busShelters.nearest[0].leaningBar ? " · leaning bar" : ""}` : ""}</p>}
                {liveQuery.data.nearby.hydrants && <p>Fire hydrants within about half a mile: {liveQuery.data.nearby.hydrants.count.toLocaleString()} (FDNY inventory, 109,725 citywide), standing at their recorded points{liveQuery.data.nearby.hydrants.nearest[0] ? ` · nearest ${liveQuery.data.nearby.hydrants.nearest[0].distM} m` : ""}</p>}
                {liveQuery.data.nearby.bikeRoutes && liveQuery.data.nearby.bikeRoutes.count > 0 && <p>Bike routes near you: {liveQuery.data.nearby.bikeRoutes.count} current DOT segments; Class I/II lanes painted worn green on the asphalt, shared routes signed only{liveQuery.data.nearby.bikeRoutes.nearest[0]?.street ? ` · nearest ${liveQuery.data.nearby.bikeRoutes.nearest[0].street}${liveQuery.data.nearby.bikeRoutes.nearest[0].facilityClass ? ` (Class ${liveQuery.data.nearby.bikeRoutes.nearest[0].facilityClass})` : ""}, ${liveQuery.data.nearby.bikeRoutes.nearest[0].distM} m` : ""}</p>}
                {liveQuery.data.nearby.coolingTowers && liveQuery.data.nearby.coolingTowers.count > 0 && <p>Cooling towers on the roofs around you: {liveQuery.data.nearby.coolingTowers.count} in the city's planimetric capture, standing where they were drawn</p>}
                <p className="guide-note">About this data: each item keeps its source and date, and anything unavailable is left out rather than replaced with an estimate. Subway and bus countdowns are estimates based on service patterns; service alerts are published by the MTA. Air quality comes with the weather report because the city's NYCCAS figures are annual averages. Broadway schedules, MTA Bus Time and Mapillary are not included, and fire-dispatch data is published too late to show as current.</p>
              </div>
            ) : <p className="mt-1.5 text-xs text-[#aab4d4]">{liveQuery.isError ? "Live data is unavailable right now. The rest of the city remains playable." : "Loading live city data…"}</p>}
            {hud && (
              <>
                <GuideHeading id="info-progress" title="Your city" />
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <GuideStat value={String(Math.round(hud.progress.health))} label="health" tone={hud.progress.health < 30 ? "text-[#ff8a8a]" : "text-[#2ee06e]"} />
                  <GuideStat value={hud.progress.score.toLocaleString()} label="score" tone="text-[#2ee06e]" />
                  <GuideStat value={`$${hud.progress.cash}`} label="cash" tone="text-[#2ee06e]" />
                </div>
                <p className="mt-2.5 text-xs font-bold text-[#aab4d4]">
                  {hud.progress.achievements.length} achievements · {hud.progress.unlocks.length} landmark unlocks
                </p>
                {hud.progress.achievements.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Recent achievements">
                    {hud.progress.achievements.slice(-6).map((a) => (
                      <span key={a} className="rounded-full border border-[#ffd166]/40 bg-[#ffd166]/10 px-2.5 py-1 text-[11px] font-extrabold text-[#fff0d0]">{a}</span>
                    ))}
                  </div>
                )}
                <GuideCard title={`You are ${hud.progress.name ?? "Fred"}`}>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                    A soft ring of light at your feet and a faint name tag over your
                    head — on by default, lighter than the address pills, and hidden
                    while you fly — so you can always pick yourself out of the crowd.
                    Rename yourself whenever — the tag, your door plate and your
                    apartment sign follow, and the name is saved with your game.
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <label htmlFor="player-name" className="mr-1 text-xs font-extrabold text-[#c3cbe6]">Name</label>
                    <input id="player-name" type="text" maxLength={24} autoComplete="off"
                      value={nameDraft ?? hud.progress.name ?? "Fred"}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          gameRef.current?.setPlayerName(nameDraft ?? hud.progress.name ?? "Fred");
                          setNameDraft(null);
                        }
                      }}
                      className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/6 px-3.5 py-2 text-sm font-bold text-white outline-none focus:border-[#7dd3fc]" />
                    <button type="button"
                      onClick={() => {
                        gameRef.current?.setPlayerName(nameDraft ?? hud.progress.name ?? "Fred");
                        setNameDraft(null);
                      }}
                      className="rounded-full border border-[#7dd3fc]/70 px-3.5 py-2 text-xs font-extrabold text-[#d8f2ff] transition active:scale-95">
                      Save name
                    </button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-extrabold text-[#c3cbe6]">Feet ring &amp; name tag</span>
                    {([true, false] as boolean[]).map((on) => (
                      <button key={String(on)} type="button" aria-pressed={(hud.progress.marker !== false) === on}
                        aria-label={`Character marker ${on ? "on" : "off"}`}
                        onClick={() => gameRef.current?.setPlayerMarker(on)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${(hud.progress.marker !== false) === on ? "border-[#7dd3fc] bg-[#7dd3fc]/20 text-[#d8f2ff]" : "border-white/20"}`}>
                        {on ? "On" : "Off"}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#c3cbe6]">
                    {hud.home
                      ? <>Home is <span className="font-bold text-white">{hud.home.label}</span>, {Math.round(hud.home.dist)} m from you, marked with a pill over the door and a brass plaque beside it. Go home here takes you straight into the apartment, and Leave puts you back on the street; the building door does the same.</>
                      : "Your apartment is in a mapped residential building near where you spawn, marked with a pill over the door once its block has streamed in."}{" "}
                    Your fridge really holds what you put in it — open it and the things are
                    on the shelves, {Object.values(hud.progress.fridge ?? {}).reduce((a, b) => a + b, 0)} of 24 inside right now.
                    Rest in your bed — sit on the edge, lie down, lights out — and
                    health and energy come back, same day and clock. A hotel room and
                    a hospital bed do the same, for a price.
                  </p>
                </GuideCard>
                <GuideCard title="Score & resets">
                <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                  {hud.progress.score > 0
                    ? `Your score carries over between visits. Since your last reset it includes everything you have earned${scoreSources(hud.progress) ? `: ${scoreSources(hud.progress)}` : ""}.`
                    : "Your score starts at 0 and carries over between visits as you earn it through landmarks, achievements, fares and other city life."}{" "}
                  Reset everything returns your score to 0 and your cash to $80, and clears your items, achievements and landmark discoveries. Running out of health, getting busted or drowning has the same result.
                </p>
                <button type="button" disabled={!started || hud.progress.wanted > 0.02} title={!started ? "In game only" : hud.progress.wanted > 0.02 ? "Not while you're wanted" : undefined} onClick={() => { if ((hudRef.current?.progress.wanted ?? 0) > 0.02) return; reset.mutate(); }} className={`mt-2 rounded-full border border-[#ff5d5d]/70 px-4 py-2 text-[13px] font-extrabold text-[#ffd7d7] transition active:scale-95 ${started && hud.progress.wanted <= 0.02 ? "" : "cursor-not-allowed opacity-40 saturate-0"}`}>
                  {hud.progress.wanted > 0.02 ? "Reset everything — not while you're wanted" : "Reset everything"}
                </button>
                </GuideCard>
                <GuideHeading id="info-money" title="Money" note="$80 to start" />
                <p className="mt-2 text-xs leading-relaxed text-[#c3cbe6]">
                  You start with $80. The green Earn button below your cash always shows the
                  nearest opportunity and marks it for you.
                </p>
                <div className="mt-1">
                  <GuideRow label="Taxi fares">
                    Get in a taxi to pick up fares. Reach each destination before the clock runs
                    out; pay depends on distance and clean driving.
                  </GuideRow>
                  <GuideRow label="Shifts & deliveries">
                    Enter a store or restaurant to work a shift at the counter, or deliver an
                    order to another real place. Deliveries pay on arrival, with a bonus for
                    beating the clock.
                  </GuideRow>
                  <GuideRow label="Bank or ATM">
                    Banks and ATMs let you withdraw $60 from time to time.
                  </GuideRow>
                  <GuideRow label="Broke is never a dead end">
                    You can always busk on a corner, work a food-cart shift, or take a landmark
                    dash paid by distance.
                  </GuideRow>
                  <GuideRow label="Spending it">
                    Food, items, shows, training and hotel rooms.
                  </GuideRow>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {([["earn:guide", "Nearest earner"], ["earn:busk", "Busk here"], ["earn:challenge", "Landmark dash"]] as [string, string][]).map(([id, label]) => (
                    <button key={id} type="button" disabled={!started} title={started ? undefined : "In game only"} onClick={() => { showPanel("none"); gameRef.current?.transitAction(id); gameRef.current?.focusGame(); }}
                      className={`rounded-full border border-[#2ee06e]/60 px-3 py-1.5 text-[12px] font-extrabold text-[#d8ffe4] transition active:scale-95 ${started ? "" : "cursor-not-allowed opacity-40 saturate-0"}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <GuideSub>Small stakes</GuideSub>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                  Optional challenges around the city: deliver a pizza from a real pizzeria to
                  a home against the clock, race your own best run, or try to beat a crosstown
                  bus to its stop.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {([["challenge:pizza", "Pizza run"], ["challenge:ghost", "Ghost race"], ["challenge:bus", "Beat the bus"]] as [string, string][]).map(([id, label]) => (
                    <button key={id} type="button" disabled={!started} title={started ? undefined : "In game only"} onClick={() => { showPanel("none"); gameRef.current?.transitAction(id); gameRef.current?.focusGame(); }}
                      className={`rounded-full border border-[#ffd166]/60 px-3 py-1.5 text-[12px] font-extrabold text-[#fff0d0] transition active:scale-95 ${started ? "" : "cursor-not-allowed opacity-40 saturate-0"}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <GuideHeading id="info-passport" title="Neighborhood passport"
                  note={`${PASSPORT_HOODS.filter((h) => hud.progress.passport?.[h.name]).length} / ${PASSPORT_HOODS.length}`} />
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar"
                  aria-label="Neighborhoods stamped"
                  aria-valuenow={PASSPORT_HOODS.filter((h) => hud.progress.passport?.[h.name]).length}
                  aria-valuemax={PASSPORT_HOODS.length}>
                  <div className="h-full rounded-full bg-[#2ee06e]"
                    style={{ width: `${Math.round(100 * PASSPORT_HOODS.filter((h) => hud.progress.passport?.[h.name]).length / Math.max(1, PASSPORT_HOODS.length))}%` }} />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                  Earn a stamp by visiting a neighborhood outdoors. You must be within about 1.7 km and closer to it than any other neighborhood in the passport. Times Square counts as Midtown, and the Cyclone as Coney Island. Stamps show the New York date of your visit.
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
                <GuideHeading title="The city remembers you" />
                {Object.values(hud.progress.memory ?? {}).length ? (
                  <ul className="guide-list">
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
                    No one yet. Become a regular at a cart and the seller will start waving you
                    over. Hurt someone, and they may cross the street next time they see you.
                  </p>
                )}
                <GuideCard title="Go into any home">
                <p className="mt-1.5 text-xs leading-relaxed text-[#c3cbe6]">
                  Enter any residential building to explore its lobby, elevator or stairs,
                  hallways and apartments. Public records shape each building: PLUTO lot data
                  (address, class, floors, homes and year built), HPD registration, DOB NOW filings
                  and ACRIS documents. A 1900 walk-up feels different from a 2018 condominium,
                  and the lobby plaque shows the record behind it. Interiors are created from
                  public data only. They do not use listings or private photos, and they never
                  represent a real person's home. One building near spawn is yours,
                  though — marked, named, with a fridge that stores your things and a
                  bed that rests you (see Your city above).
                </p>
                </GuideCard>
              </>
            )}
            <GuideHeading id="info-controls" title="Controls" note="Touch & keyboard" />
            {!COMPACT_DEVICE && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-extrabold text-[#c3cbe6]">Mouse capture</span>
                {([true, false] as boolean[]).map((on) => (
                  <button key={String(on)} type="button" aria-pressed={mouseCapture === on}
                    onClick={() => {
                      setMouseCapture(on);
                      try { localStorage.setItem("rwnyc-mouse-capture", on ? "on" : "off"); } catch { /* this session still honors it */ }
                      gameRef.current?.setMouseCapture(on);
                    }}
                    className={`rounded-full border px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${mouseCapture === on ? "border-[#ffd166] bg-[#ffd166]/20 text-[#ffd166]" : "border-white/20"}`}>
                    {on ? "On" : "Off"}
                  </button>
                ))}
                <span className="text-[11px] text-[#8b95b8]">{mouseCapture ? "Click the city to look with the mouse · Esc frees it" : "Off by default · drag to look, cursor always yours"}</span>
              </div>
            )}
            {(
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-extrabold text-[#c3cbe6]">Renderer</span>
                {([["auto", "Auto"], ["webgpu", "WebGPU"], ["webgl", "WebGL"]] as const).map(([mode, label]) => (
                  <button key={mode} type="button" aria-pressed={rendererMode === mode}
                    aria-label={`Renderer ${label}`}
                    onClick={() => {
                      // The switch is the preference: it persists
                      // either way, even if this session's WebGPU
                      // start is refused or falls back to WebGL —
                      // the next load tries Auto/WebGPU again.
                      gameRef.current?.setWebGpuComposite(mode !== "webgl");
                      setRendererMode(mode);
                      try { localStorage.setItem(WEBGPU_COMPOSITE_STORAGE_KEY, mode); } catch { /* this session still honors it */ }
                    }}
                    className={`rounded-full border px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${rendererMode === mode ? "border-[#ffd166] bg-[#ffd166]/20 text-[#ffd166]" : "border-white/20"}`}>
                    {label}
                  </button>
                ))}
                <span className="text-[11px] text-[#8b95b8]">Auto by default: WebGPU where this device can do it — laptop, tablet or phone — plain WebGL where it cannot, and your switch is remembered · WebGPU applies a cinematic grade to the WebGL scene, with bloom, warm halation, local contrast and warm/cool color separation · the desktop modelling detail layer shows in Auto, WebGPU and WebGL alike — facade piers, sills, lintels, window jambs, keystones and dentils, window air-conditioners and blinds, window mullions and curtains, water-table plinths, storefront ledges, transoms, mid rails and door pulls, awning valances and blade signs, brownstone door surrounds, fire-escape iron, tar seams and trench patches, sealed cracks and utility paint marks in the asphalt, chrome, brake discs, glass roofs, hood creases, and mirror indicators on cars, hats, headphones and quilted layers with pocket zips on the crowd, denser tree crowns with iron pit grates over dark soil and mulch rings, framed ceiling panels, vents, chair rails and wall reveals indoors, manholes and solid street clutter — bundles, crates and planters you walk around, not through — contact grounding, finer clouds, and a first-person view over the bars when you zoom right in on a bike · only a hard failure falls back to plain WebGL, briefly — your choice stays and it retries itself · your choice is remembered on this browser · on a phone or tablet it is the grade only — the city keeps its lean budgets, the detail layer and lens stay desktop-only, and if the browser has no WebGPU, Auto simply stays on WebGL with your choice remembered · after a memory-pressure reload a phone holds the auto-start for one session so it cannot reload-loop, and this toggle tries again on demand</span>
              </div>
            )}
            <GuideSub>Getting around</GuideSub>
            <ul className="guide-list">
              <li>You are Fred — the ring at his feet and the name tag over his head are him, on unless you turn the marker off in Pause, where his name can be changed too. Everyone else is a New Yorker going about their day</li>
              <li>Left stick or WASD / arrows — walk</li>
              <li>Drag the city — look around, and drag up past level to look up a building from the pavement, street to rooftop · Q / E turn · scroll, pinch or − / + zooms, and the distance is remembered. That drag camera is the default on a desktop too, and your cursor is always yours for the on-screen controls: mouse capture is off unless you turn it on above. With capture on, click the city and the mouse or trackpad becomes the camera, cursor hidden — Chrome shows its own banner the first time. Esc only frees the cursor — Esc again closes a panel, puts a pill message away, or pauses, one layer at a time; with capture off, Esc closes and pauses exactly the same way, just without the cursor step. Opening a panel, the map or a text field releases capture too; click the city to capture it again. Inside an embedded pane the browser may refuse capture, and on the direct site Chrome may ask for a second after Esc: either way dragging works exactly as before, no dead mouse</li>
              <li>RUN or Shift — run · JUMP or Space — jump. One press, one jump: holding Space will not bunny-hop you down the avenue, so let go and press again. A press just before you land still counts</li>
              <li>R — recovery, and it always answers. On foot it puts you back on the nearest clear street, path or walkway, roof included; in a vehicle, back on the nearest road, stopped and upright; indoors, back at the door; in a station, back on the mezzanine. It names the street it found. It will not pull you out of the river, catch a fall, end a ride or take the wheel from your cab driver — press it there and it says so, and names the way out. On touch, a wedged vehicle offers Reset to road on its own, and stuck feet step clear by themselves</li>
              <li>On a phone or tablet, opening the City Guide, Go, Landmarks, Exact time or the city map pauses the city — traffic, crowds, timers and the game clock hold still behind the panel, and the controls wait with them. The panel stays live, and the time slider and season buttons preview on the street behind it. Close it, or tap the dimmed city, and everything resumes where it left off; Live time catches up to the real New York clock. On a desktop no panel pauses anything — the keyboard and the uncovered controls keep working beside it. PAUSE, above CROUCH or above the steering, and Esc on a keyboard freeze the city outright on any screen, with Resume, the City Guide and Controls on the sheet; P stays pickup</li>
              <li>CROUCH, Ctrl or C — crouch. Slower and quieter, harder for the police and bystanders to notice, and low enough to duck under overhangs you cannot walk under standing. You stay down until there is headroom to stand, and jumping out of a crouch stands you up. Hold run through the crouch — Shift+Ctrl on a keyboard, RUN and CROUCH both lit on touch — for a speedy tiptoe: faster than the crouch crawl, slower and quieter than a sprint, still low, noticed from farther than a crawl but nearer than standing</li>
            </ul>
            <GuideSub>Vehicles</GuideSub>
            <ul className="guide-list">
              <li>Walk up to any car or taxi, parked or in traffic. Drivers in traffic will stop and hand it over. F takes the vehicle beside you, Enter confirms the highlighted action, and Tab moves through the choices. Indoors, F applies to the room you are in</li>
              <li>Driving: W, Up or Shift — gas, or hold GAS and steer together · S, Down or Space — brake, and keep holding to reverse · A and D or Left and Right — steer. Bikes say PEDAL, scooters and motorcycles THROTTLE, and BRAKE slows the same way</li>
              <li>Shift is the fast key everywhere: run on foot, gas in a vehicle, throttle in the plane. Space jumps on foot and brakes and reverses in a vehicle. R recovers a wedged vehicle to the nearest road, and F gets you out, at any speed — the vehicle keeps rolling with everything it had</li>
              <li>Collisions matter: cars can be shoved aside, poles bend, hydrants spray and walls scrape paint</li>
              <li>Sanitation trucks on their collection rounds are real vehicles: solid, crewed on the back step, and drivable if you take one — the crew will have words. Bus-stop shelters are solid too; drive through one and both of you know it</li>
              <li>With the WebGPU look on (Controls above; the bike cockpit is desktop-only), zooming right in while riding a bicycle or Citi Bike puts you first-person over the bars — bell, speed display and your hands on the grips. Drag to look around; zoom back out and the third-person ride returns exactly as it was</li>
            </ul>
            <GuideSub>Time of day</GuideSub>
            <ul className="guide-list">
              <li>Day is 3:30 PM and Dusk is 6:42 PM on a weekday, when shops, ticket booths and restaurants are open — and by Dusk schools, banks and museums have closed, exactly as if you set 6:42 PM by hand. Live follows the real New York clock and sun, and places keep their real hours, including Sunday closures. Tap the clock in the upper left to choose an exact time, then use Back to Live to return to the real clock</li>
            </ul>
            <GuideSub>Subway, bus &amp; tram</GuideSub>
            <ul className="guide-list">
              <li>You can enter subway stations: walk down the entrance stairs themselves — green railings, treads dropping into the station — then through the mezzanine and turnstiles to the platform and arrival board. Ride real MTA routes, transfer inside complexes and get off anywhere</li>
              <li>Every MTA bus route follows its real stops and shape. Wait at a marked stop, walk aboard and walk off. The Roosevelt Island Tram takes passengers too</li>
            </ul>
            <GuideSub>Items, food &amp; fighting</GuideSub>
            <ul className="guide-list">
              <li>P — pick up the nearest trash can, traffic cone or item in reach (on touch, tap its “Pick up” button) · G does what the button says — SET DOWN, EAT, DRINK or USE, named for what is in your hand · T throws it</li>
              <li>PUNCH and KICK on touch · J punch · K kick · H horn or bike bell · M city map · N radio in cars and buses · cones and trash cans can be knocked over, picked up and thrown</li>
              <li>Walk up to anyone — a pedestrian, shop staff, a street performer, a neighbor — and their card offers Say hi by name (key 1 on a keyboard). No extra buttons: the card and the key are the verb. You wave, they wave back, and the bubble carries both lines. People remember: regulars warm up and greet you by name, a grudge declines, heat earns only a wary nod and a star blocks friendly outright. And it has stakes — some people are not in the mood and say so, a touchy few warn you off, and pestering someone who warned you can earn a shove or a swing. Staff and performers only ever warn; being attacked never earns you heat, but fighting back is a street fight like any other, and walking away ends it</li>
              <li>Enter stores to shop, eat, work and more. Cart food can be eaten, splashed or thrown</li>
            </ul>
            <GuideSub>Trouble &amp; the law</GuideSub>
            <ul className="guide-list">
              <li>Heat builds gradually from repeated or serious offenses. A single minor crash will not earn a star. At a full star, break line of sight and get distance, crouch low and quiet, lay low in a crowd or between buildings, change clothes at a clothing store, respray at a body shop, or escape by subway. Quick travel waits until you are clear</li>
            </ul>
            <GuideSub>Rides &amp; GPS</GuideSub>
            <ul className="guide-list">
              <li>In Go, jump straight to an address or travel the streets: hail a yellow cab on the TLC meter, call a rideshare, or use free Scenic Route GPS in a car you are driving</li>
              <li>Choose the scenic or fastest route. Prices reflect distance, time, rush hour, holidays and congestion. Rides can run at ×2 or ×4 speed, and you can get out at any time</li>
              <li>Your driver goes around crashed bikes, wrecks and buses at stops, changes lanes when traffic is barely moving (cabs move sooner, especially at ×4), stops at red lights, and detours around street fairs and permitted closures. In your own car, Take the wheel returns control to you; Resume GPS hands it back from wherever you drove</li>
              <li>Subway and bus trips are always under your control</li>
            </ul>
            <GuideSub>Street life</GuideSub>
            <ul className="guide-list">
              <li>New Yorkers answer in kind. Say hi and most wave back; some decline, a few warn you off — late at night more of them — and the city remembers every greeting, kind or pestering</li>
              <li>People walk their dogs throughout the city. Pet a dog, feed it what you are holding or throw it a hot dog. Hurt one, and expect the owner, the crowd and the law to respond</li>
              <li>Most owners clean up after their dogs. If one does not, stepping in it costs 75 points and dirties your shoes, but never hurts your health. You can bag it for karma, call the owner out, or throw it. Vehicle tires flatten any pile they roll over and leave a smear; a pile between the wheels survives</li>
              <li>Neighbors gather on stoops, with weekend sales in season. Shoe-shine stands clean your shoes for $7, alternate-side parking signs govern the parked rows, carts steam, hydrants open in summer, and doormen bring out umbrellas in the rain</li>
              <li>Bodega cats supervise the delis. Pet one, or feed it what you are holding and the store will remember. Chess hustlers play at the plaza tables, Nuts 4 Nuts carts serve honey-roasted peanuts, almonds and cashews, and a Mister Softee truck can be heard blocks away. Buy a cone at the window, or take the wheel, park anywhere and serve the block yourself for $6 a cone</li>
            </ul>
            <GuideSub>Flying</GuideSub>
            <ul className="guide-list">
              <li>JFK and LaGuardia offer flight school: a $40 discovery flight in a small plane with an instructor aboard, taking off and landing on a real runway</li>
              <li>Stick or WASD banks and pitches like a real flight stick (W or push forward, nose down; S or pull back, climb — walking and fighting keep W up), Shift/Space or the THR buttons work the throttle, and the card flies a scenic river tour, lands you, or opens the door: parachute out in free flight, fly the freefall with the stick, open the canopy from the card or with Space (an automatic device backs you up), then steer for a street, park, roof or river and land softly</li>
              <li>The instructor flies the plane home. The school keeps up to $75 and suspends you for five minutes, ATC records the tail number, and the block takes video</li>
              <li>Flight safety rules always apply: safe altitude over buildings, a high and quiet route over the 9/11 Memorial, stall protection, and landings only on an aligned runway. Break the rules and ATC may warn you, fine you, end the flight and suspend you</li>
            </ul>
            <GuideSub>Good to know</GuideSub>
            <ul className="guide-list">
              <li>Taxis pick up fares, and swimming uses limited energy. Getting busted, running out of health or drowning resets your score to 0 and your cash to $80</li>
              <li>Any residential building can be entered, from its lobby to its apartments, shaped by its PLUTO, HPD, DOB and ACRIS public records</li>
              <li>The city remembers you. Regulars are waved over and charged less, and people you hurt may cross the street. Visiting a neighborhood earns its passport stamp</li>
              <li>Each day brings MTA alerts on the boards, live sports on stadium boards and permitted events on their real blocks. Trains rumble under the grates, and the sax player is in Washington Square on Tuesdays</li>
              <li>Tap the minimap, or press M, for the whole city · F gets in and out of vehicles · Q / E turn the camera</li>
            </ul>
            <GuideHeading id="info-sources" title="Sources & credits" />
            <div>
              <GuideRow label="The map">
                Map data ©{" "}
                <a className="underline" href="http://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                  OpenStreetMap contributors
                </a>{" "}
                (ODbL), via {source === "overpass" ? "the Overpass API" : "the OpenStreetMap API"}.
                Place categories, cuisines and brands are enriched from{" "}
                <a className="underline" href="https://docs.overturemaps.org/guides/places/" target="_blank" rel="noreferrer">
                  Overture Maps Places
                </a>{" "}
                (release 2026-11-18.0, © Overture Maps Foundation and its sources — Meta, Microsoft,
                Foursquare, BrightQuery, AllThePlaces and others — under CDLA-Permissive-2.0,
                Apache-2.0 and CC0-1.0); OpenStreetMap determines the location of every place.
              </GuideRow>
              <GuideRow label="Transit & routes">
                Subway routes, stations and transfers, and the full MTA bus network of routes,
                stops and shapes, come from MTA GTFS data. Arrival times in the game are estimates
                based on service patterns, not real-time predictions. Cab, rideshare and GPS
                routes are calculated over the real street map by the public OSRM router.
                Yellow-cab fares use the TLC meter; rideshare prices are estimates.
              </GuideRow>
              <GuideRow label="People">
                Character bodies, hairstyles and beard are derived from{" "}
                <a className="underline" href="https://quaternius.com/packs/universalbasecharacters.html" target="_blank" rel="noreferrer">
                  Quaternius Universal Base Characters
                </a>{" "}
                (CC0 1.0 Universal), reshaped, clothed and decimated for the game.
              </GuideRow>
              <GuideRow label="City data">
                The city's own open data dresses the streets: PLUTO tax lots, FISP facade
                filings, LL84 energy grades, DOB NOW permits and sidewalk sheds, LPC landmark
                designations, HPD registrations, ACRIS documents, MTA alerts, Citi Bike docks,
                DOT construction and events, restaurant grades, rodent inspections, 311 street
                calls, tree census, tides and weather. The full catalog at{" "}
                <a className="underline" href="https://data.cityofnewyork.us" target="_blank" rel="noreferrer">
                  data.cityofnewyork.us
                </a>{" "}
                — 3,046 NYC Open Data assets, among them 2,427 NYC Open Data
                datasets — was swept whole for this game and classified by what makes the
                city feel alive: buildings, street furniture, jobs, venues, events,
                environment and minute data. What stands in the world is the feasible
                part, and person-level records (payroll names, violations on homes, health and
                school records) are used only as citywide aggregates or not at all.
              </GuideRow>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs font-extrabold text-[#c3cbe6]">The data audit, source by source</summary>
                <div className="guide-facts mt-1">
                  <p className="guide-intro">Standing in the world (joined to the building or street)</p>
                  <p>OpenStreetMap + Overture Places — footprints, streets, businesses (ODbL / CDLA). PLUTO tax lots by BBL — class, year, floors, historic flag. BUILDING footprints (1,082,840) by BIN — roof height and construction year, joined to DOB NOW elevator compliance (active elevators, escalators, lifts, latest inspection), boiler filings (filed count and pressure, names never read) and cooling-tower registrations. FISP facade filings (Local Law 11) — filed wall materials over six stories; colour from year and class, since filings record material, not tint. LL84 energy benchmarking — posted A–D grade at the entrance (43,016 buildings in the 2025 disclosure, 24,686 scored). DOB NOW filings — permitted sidewalk sheds and scaffolds standing today (8,956 shed and 4,729 scaffold filings citywide). LPC landmarks — 1,545 individual designations by name and year. HPD registration/class, ACRIS documents, Commons trait evidence and credited photo fronts.</p>
                  <p className="guide-intro">Live on the street</p>
                  <p>MTA GTFS routes and service alerts, Citi Bike docks, DOT construction, events and film permits, restaurant grades, rodent inspections, LinkNYC, farmers markets, gardens, restrooms, public spaces, sanitation schedule, weather and air quality, harbor tide, sports. Standing at their real points now: 780 outdoor public artworks on plinths, 839 Parks monuments on pedestals, 3,849 drinking fountains you can drink from, 3,312 bus stop shelters joined to Bus Stop Assets for routes, benches and leaning bars, 109,725 FDNY hydrants, DOT bike routes painted where DOT records them, and planimetric cooling towers on the roofs they were captured on. Density is capped and instanced so a phone stays smooth; where the mapped street already stands a hydrant, shelter or statue, the recorded point beside it is not doubled. Bench- or leaning-bar-only stops carry no coordinates in either feed, so they are named in the record, not guessed onto a corner.</p>
                  <p className="guide-intro">Information and aggregates</p>
                  <p>311 street-life calls, 2015 tree census, dated traffic speeds, collision counts, bike/pedestrian counters, harbor water quality, parking meters, ferry ridership, FloodNet, pavement ratings, resurfacing, Dining Out, vacant storefronts, facilities, schools by enrollment and rooms, and city payroll by agency and job title with average salary — aggregate only, names never read, so the city's workforce shape can dress fictional jobs.</p>
                  <p className="guide-intro">The six-segment sweep, shipped</p>
                  <p>NPC jobs, routines and venues from payroll proportions are in, and so are events and seasonal street life: permitted events and film shoots stand only inside their permit windows on the real date, Dining Out tables under live licenses, and dog runs, skateparks, pools and playgrounds fill by the scene's date and hour — outdoor pools drained out of season, nobody claimed at 3 AM. Seasonal dressing is reversible and never Christmas-locked: wreaths belong to December 1–January 6, spring gets planters, summer shade, autumn leaves. Open Streets stand only inside an approved season; DOT's last approved season ended in 2025, so none close a street today. Finally, minute data and this panel: 311 street-life calls, dated DOT traffic speeds, parking-meter inventory, ferry ridership, DOT counters and FloodNet, each line keeping its source, date and age — stale feeds named stale, unavailable ones left out rather than estimated. The Queens Library branch file was rejected in this slice: its coordinates are rounded to about a kilometre, too coarse to stand a librarian at the real door. LL97 emissions remain catalogued in the registry, not claimed in the world. Each dataset has a join key, coverage and a privacy read recorded; none is dressed up as present before it ships. The Parks events listing was rejected in this sweep: its rows froze in 2021, so it cannot pose as today's programming.</p>
                  <p className="guide-intro">Not used, on purpose</p>
                  <p>Person-level records — payroll names, evictions, bedbugs, violations on individual homes, crime incidents, health, student and social-service records, taxi trips, demographics. Listing photos and interior scans (not open data). Anything stale presented as current: the old DOB permit feed stopped in 2020 and the LL33 letter file froze in 2022; both were caught in this audit and replaced. Chamfered tower corners come from the mapped footprint where OpenStreetMap drew them; canopy lettering is not modeled yet.</p>
                </div>
              </details>
              <GuideRow label="Estimates & gameplay">
                Traffic signals use New York-scale timing because no free live signal feed is
                available. Vendor carts, street fairs, prices, departure boards and stadium or
                arena presentations are created for the game at real places and may not match that
                day's schedule.
              </GuideRow>
            </div>
            <GuideSub>Real facades</GuideSub>
            <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
              Photographs from Wikimedia Commons appear on {PHOTO_FACADES.length} theater and landmark
              fronts, fitted to their mapped walls without stretching. St. James keeps its modeled
              marquee, and posters appear as they did when each photograph was taken. A building
              over six stories with a usable facade filing wears the wall that filing recorded:
              New York's Façade Inspection &amp; Safety Program (FISP, Local Law 11) filings say
              whether the skin is glass curtain, brick masonry, terra cotta, natural stone,
              concrete, stucco or metal, joined to the footprint by tax lot — so a filed glass
              tower is not dressed in brick, and a filed stone prewar not in glass. The filing
              records the material, not its colour, so the recorded year and class carry the
              tint: a 1980s glass office wears the light reflective blue curtain wall that era
              built, thin mullions and all, not a navy slab. Buildings
              without a usable filing keep the recorded class, year and Commons evidence they
              had. When a building also has a verified Commons reference, its recorded color
              guides the tint. The photograph itself is credited and linked below.
            </p>
            <GuideSub>The lot record</GuideSub>
            <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
              Every building also carries what its tax lot's public record says, joined by
              borough, block and lot: the energy grade the law makes it post at the entrance
              (Local Law 84 benchmarking score, graded A–D under Local Law 33), a permitted
              sidewalk shed or scaffold standing today (DOB NOW job filings), and its
              Landmarks Preservation Commission designation when it is an individual landmark.
              Enter a building and its lobby plaque reads the whole record — PLUTO class and
              year, footprint BIN and roof height, active elevators and escalators, filed
              boilers, registered cooling towers, FISP facade, energy grade, HPD class,
              recent DOB NOW filings and ACRIS documents. The elevator bank you ride is
              sized by the recorded active count where one exists. No owner or applicant
              names are ever read.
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
            <GuideCard title="About">
              <p className="mt-1 text-xs leading-relaxed text-[#aab4d4]">
              Real World: New York City is an open-world game set across all five boroughs and
              into Fort Lee across the George Washington Bridge. Walk, drive, ride transit, enter
              buildings, work, fight and explore a city built from real streets, places and
              public data. Multiplayer is planned for a future update.
              </p>
            </GuideCard>
            {/* Debugging closes the guide, below Sources and About,
                with no pill of its own at the top (owner, 2026-12-30):
                everything that used to sit in Controls and Overview
                is still here for anyone interested, and nothing a
                player needs is behind it. Sources stays the lit pill
                while this is on screen, since GUIDE_SECTIONS — the
                pill list — deliberately does not name it. */}
            <GuideHeading id="info-debugging" title="Debugging" />
            <p className="mt-2 text-[11px] leading-relaxed text-[#8b95b8]">
              Frame rate, performance details and the measurement switches,
              for anyone curious how the city is running. Nothing here is
              needed to play.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-extrabold text-[#c3cbe6]">FPS counter</span>
              {([true, false] as boolean[]).map((on) => (
                <button key={String(on)} type="button" aria-pressed={showFps === on}
                  aria-label={`FPS counter ${on ? "on" : "off"}`}
                  onClick={() => {
                    setShowFps(on);
                    try { localStorage.setItem("rwnyc-show-fps", on ? "on" : "off"); } catch { /* this session still honors it */ }
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${showFps === on ? "border-[#ffd166] bg-[#ffd166]/20 text-[#ffd166]" : "border-white/20"}`}>
                  {on ? "On" : "Off"}
                </button>
              ))}
              <span className="text-[11px] text-[#8b95b8]">Off by default · measured frame rate under the minimap, updated as you play</span>
            </div>
            <GuideSub>Perf — measure, one switch at a time</GuideSub>
            <p className="mt-1 text-[11px] leading-relaxed text-[#8b95b8]">
              Phase 1 experiments on the pushed build plus instrumentation.
              Each switch disables exactly one thing; none is a fix and none
              is remembered. Same bookmark, Reset samples in the profiler,
              wait 10 seconds, Copy report. On the direct site the same
              switches exist as URL flags (?perf=1, ?noRender, ?lens=0…).
            </p>
            {([
              ["profiler", "Profiler overlay", "p50/p95 frame, CPU stages, GPU passes, wall hits, Copy report"],
              ["bench", "Bench routes", "Bookmarks plus scripted routes; driving routes pass only with zero wall hits"],
              ["noRender", "noRender", "Update runs, draw skipped — the CPU ceiling. The picture freezes; toggle back here"],
              ["noUpdate", "noUpdate", "Render only, simulation frozen — streaming still finishes loading"],
              ["lensOff", "Lens off", "Desktop lens (half-float target, blur, composite) disabled"],
              ["shadowsOff", "Shadows off", "Sun shadow map disabled; contact blobs stay. Reset samples after toggling"],
              ["pedsOff", "Pedestrians off", "Pedestrian update skipped; the crowd stays drawn, frozen"],
              ["trafficOff", "Traffic off", "Traffic update skipped; cars stay drawn, frozen"],
              ["webgpuOff", "WebGPU force off", "Composite forced off whatever Renderer in Controls says; off restores it"],
            ] as const).map(([key, label, note]) => (
              <div key={key} className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-extrabold text-[#c3cbe6]">{label}</span>
                {([true, false] as boolean[]).map((on) => (
                  <button key={String(on)} type="button" aria-pressed={perfUi[key] === on}
                    aria-label={`Perf ${label} ${on ? "on" : "off"}`}
                    onClick={() => applyPerf({ [key]: on })}
                    className={`rounded-full border px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${perfUi[key] === on ? "border-[#7ef0c9] bg-[#7ef0c9]/16 text-[#7ef0c9]" : "border-white/20"}`}>
                    {on ? "On" : "Off"}
                  </button>
                ))}
                <span className="text-[11px] text-[#8b95b8]">{note}</span>
              </div>
            ))}
            {([
              ["dpr", "Pixel ratio", "Pin internal resolution; Auto hands it back to the governor",
                [[null, "Auto"], [1, "1"], [1.25, "1.25"], [1.5, "1.5"], [2, "2"]]],
              ["msaa", "Lens MSAA", "Lens target samples (desktop); Auto is the shipped 4",
                [[null, "Auto"], [0, "0"], [2, "2"], [4, "4"]]],
              ["tiles", "Held tiles", "Built-tile cap; Auto is the tier plan",
                [[null, "Auto"], [4, "4"], [6, "6"], [9, "9"]]],
              ["draw", "Draw layer", "Render only one material layer; All restores the city",
                [[null, "All"], ["buildings", "Buildings"], ["roads", "Roads"], ["props", "Props"]]],
            ] as const).map(([key, label, note, choices]) => (
              <div key={key} className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-extrabold text-[#c3cbe6]">{label}</span>
                {choices.map(([value, text]) => (
                  <button key={text} type="button" aria-pressed={perfUi[key] === value}
                    aria-label={`Perf ${label} ${text}`}
                    onClick={() => applyPerf({ [key]: value })}
                    className={`rounded-full border px-3 py-1.5 text-xs font-extrabold transition active:scale-95 ${perfUi[key] === value ? "border-[#7ef0c9] bg-[#7ef0c9]/16 text-[#7ef0c9]" : "border-white/20"}`}>
                    {text}
                  </button>
                ))}
                <span className="text-[11px] text-[#8b95b8]">{note}</span>
              </div>
            ))}
            {hud && (
              <details className="mt-2.5 border-t border-white/7 pt-2">
                <summary className="cursor-pointer text-[11px] font-extrabold text-[#8b95b8]">Performance details</summary>
                <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                Runs on: {hud.perf.rendererLabel ?? "WebGL"} · world rendered{" "}
                {hud.perf.renderW ?? "—"}×{hud.perf.renderH ?? "—"}, shown{" "}
                {hud.perf.shownW ?? "—"}×{hud.perf.shownH ?? "—"} ·{" "}
                {hud.perf.fps ? `${hud.perf.fps} fps` : "fps not measured yet"}
                {hud.perf.heldMB ? ` · ${hud.perf.heldMB} MB of city held` : ""}
                </p>
                {hud.perf.profileLine && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                  Frame cost: {hud.perf.profileLine}
                  {hud.perf.jsMs ? ` · ${hud.perf.jsMs} ms of script a frame` : ""}
                  {hud.perf.drawCalls ? ` · ${hud.perf.drawCalls.toLocaleString()} draw calls` : ""}
                  {hud.perf.triangles ? ` · ${(hud.perf.triangles / 1_000_000).toFixed(2)}M triangles` : ""}
                  {hud.perf.shadowPerSec != null ? ` · shadows redrawn ${hud.perf.shadowPerSec}×/s` : ""}
                  {" · measured this session on this device; compare runs of the same route"}
                  </p>
                )}
                <p className="mt-1.5 text-xs leading-relaxed text-[#aab4d4]">
                This session: slowest frame {hud.perf.worstFrameMs ? `${Math.round(hud.perf.worstFrameMs)} ms` : "not measured yet"} · longest
                map-loading step {hud.perf.worstBuildStepMs ? `${Math.round(hud.perf.worstBuildStepMs)} ms` : "—"} · {hud.loadedTiles}{" "}
                map areas loaded{hud.perf.quality ? ` · graphics quality adjusted ${hud.perf.quality}× for smoother performance` : ""}
                {hud.perf.long25 != null ? ` · ${hud.perf.long25.toLocaleString()} frames over 25 ms, ${(hud.perf.long50 ?? 0).toLocaleString()} over 50 ms` : ""}
                </p>
              </details>
            )}
            <div className="h-2" />
          </div>
        )}

        {/* Go: any city address, corner or place */}
        {panel === "go" && (
          <div className={`${plate} absolute right-3 z-30 w-[min(340px,calc(100%-24px))] overflow-y-auto rounded-3xl p-4`} style={tallPanel}>
            {/* Title, close and the Jump/Cab/Rideshare/GPS row pin as one
                block: switching how you travel never means scrolling back
                up past the quick jumps. */}
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 rounded-t-3xl border-b border-white/8 bg-[#0b0e1a]/95 px-4 pt-4 pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display min-w-0 truncate text-lg font-extrabold tracking-tight">Go anywhere in the city</h2>
                {pausedChip}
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
            {hud?.freeFly && !hud.freeFly.grounded && (
              <p className="mt-2 text-xs leading-relaxed font-bold text-[#22d3ee]">
                You're flying: GPS flies you to the place at super speed — no car needed. Jump teleports, as always.
              </p>
            )}
            {goMode !== "jump" && (
              <p className="mt-2 text-xs leading-relaxed text-[#aab4d4]">
                {goMode === "taxi"
                  ? "Hail a yellow cab and ride the real streets on the real TLC meter — rush hour, overnight, holidays and congestion charges included."
                  : goMode === "rideshare"
                    ? "A car comes to you. In-game estimate: distance, time, and demand when the city is busy."
                    : hud?.freeFly && !hud.freeFly.grounded
                      ? "GPS while flying: pick a place and you fly there at super speed."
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
                {search.isPending ? (searchSecs >= 4 ? `Looking… ${searchSecs}s` : "Looking…") : "Go"}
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
                    {travelSuper ? `Flying to ${traveling}…` : `Building the streets around ${traveling}…`}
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
              <p className="text-xs font-bold text-[#aab4d4]">{travelSuper ? `Flying to ${traveling}…` : `Building the streets around ${traveling}…`}</p>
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

        {mapOpen && paused && (
          <div className="pointer-events-none absolute inset-x-0 top-[96px] z-[41] flex justify-center">
            <span className="rounded-full border border-[#ffd166]/60 bg-[#0b0e1a]/90 px-3.5 py-1.5 text-[11px] font-extrabold tracking-[0.2em] text-[#ffd166]">❚❚ PAUSED</span>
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
            <div className="pointer-events-auto flex max-w-[min(420px,100%)] items-start gap-2 rounded-[20px] border border-[#ff2e88]/60 bg-[#0b0e1a]/90 py-2 pr-2 pl-5 text-sm font-extrabold tracking-wide text-white shadow-[0_0_36px_rgba(255,46,136,0.45)]">
              <span className="min-w-0 flex-1 self-center text-center break-words [overflow-wrap:anywhere]">{toast}</span>
              <button type="button" aria-label="Close this message" onClick={() => setToast(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/18 text-[13px] font-extrabold text-[#aab4d4] transition active:scale-95"><CloseIcon /></button>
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
                  Try again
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
            {/* Every message the player did not ask for can be put
                away by hand: the pill, the toast and the reading
                card all carry the same X. What stays without one is
                a choice, not a message — a failed save or re-pull
                keeps its buttons, the fare banner its cancel, the
                radio name its few seconds. */}
            <div className="pointer-events-auto flex max-w-[min(420px,100%)] items-start gap-2 rounded-[20px] border border-white/16 bg-[#0b0e1a]/92 py-2 pr-2 pl-4 text-[13px] leading-snug font-bold text-[#eef1ff] shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md">
              <span className="min-w-0 flex-1 self-center text-center break-words [overflow-wrap:anywhere]">{hud.notice}</span>
              <button type="button" aria-label="Close this message"
                onClick={() => { if (hud.notice) gameRef.current?.dismissNotice(hud.notice); }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/18 text-[13px] font-extrabold text-[#aab4d4] transition active:scale-95"><CloseIcon /></button>
            </div>
          </div>
        )}
        {topSlot === "longNotice" && visibleLongNotice && (
          <div className="absolute inset-x-0 z-50 flex justify-center px-4" style={{ top: noticeStackTop }}>
            <NoticeCard text={visibleLongNotice} onClose={() => dismissLongNotice(visibleLongNotice)} />
          </div>
        )}
        {started && hud?.setback && (
          <div className="absolute inset-0 z-[60] flex touch-none items-center justify-center bg-[#12060d]/35 px-6" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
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
        {started && !driving && !mapOpen && (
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
            {/* PAUSE is anchored, not stacked (2026-12-21): in the
                column it rode up a whole row whenever USE / THROW
                appeared, so the button your thumb had learned was
                never quite there. This is its exact no-item spot —
                above CROUCH, 100px up (20 + JUMP's 72 + the gap),
                right edge 168px in (the cluster's 16 + PUNCH/KICK
                and their gaps) — and with an item in hand it sits
                in the empty slot left of USE while PUNCH and KICK
                move up without it. Flight rows, missing fight or
                crouch buttons, phone or desktop: same pixels.
                And it must be tappable in that slot: anchored, it
                landed under the cluster column's own box — the
                column is as wide as CROUCH+RUN+JUMP and as tall as
                every row, its empty top-left corner is exactly
                PAUSE's slot, and coming later in the tree at the
                same z it swallowed every tap on desktop and phone
                while Esc kept working (2026-12-21). The column
                now takes no touches itself, only its buttons do
                (the gaps drag the camera, as they should), and
                PAUSE sits one layer over it besides. */}
            {!hud?.setback && (
            <button type="button" aria-label="Pause" aria-pressed={pauseOpen} onPointerDown={(e) => { e.preventDefault(); openPause(); }}
              onClick={(e) => { if (e.detail === 0) openPause(); }}
              onContextMenu={(e) => e.preventDefault()}
              className={`absolute right-[168px] bottom-[100px] z-[21] h-11 w-12 touch-none rounded-full border text-[8px] font-extrabold tracking-wide backdrop-blur-md transition select-none active:scale-95 ${pauseOpen ? "border-[#ffd166] bg-[#ffd166]/30 text-white" : "border-white/30 bg-[#0b0e1a]/82 text-[#eef1ff]"}`}>❚❚ PAUSE</button>
            )}
            <div className="pointer-events-none absolute right-4 bottom-5 z-20 flex touch-none flex-col items-end gap-2 [&_button]:pointer-events-auto">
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
              {hud?.freeFly && (
                <div className="flex gap-2">
                  <HoldButton label="DOWN" ariaLabel="Descend" resetSignal={inputReset} onHold={holdFreeFly("down")}
                    className="h-14 w-[64px] rounded-[20px] border-[#ff9f43]/60 bg-[#ff9f43]/20 text-[10px] tracking-wide text-[#ffe3c2]"
                    heldClassName="border-[#ff9f43] bg-[#ff9f43]/45" />
                  <HoldButton label="UP" ariaLabel="Climb" resetSignal={inputReset} onHold={holdFreeFly("up")}
                    className="h-14 w-[64px] rounded-[20px] border-[#22d3ee]/60 bg-[#22d3ee]/20 text-[10px] tracking-wide text-[#cff6ff]"
                    heldClassName="border-[#22d3ee] bg-[#22d3ee]/45" />
                </div>
              )}
              {hud?.controls.fight && (
                <>
                  {/* The full moveset on touch, not one ambiguous HIT:
                      punch and kick are separate buttons, same as J/K. */}
                  <div className="flex gap-2">
                    <button type="button" aria-label="Punch" aria-pressed={verbHeld.punch}
                      onPointerDown={(e) => { e.preventDefault(); setVerbHeld((v) => ({ ...v, punch: true })); gameRef.current?.attack("punch"); }}
                      onPointerUp={() => setVerbHeld((v) => ({ ...v, punch: false }))}
                      onPointerLeave={() => setVerbHeld((v) => ({ ...v, punch: false }))}
                      onPointerCancel={() => setVerbHeld((v) => ({ ...v, punch: false }))}
                      onClick={(e) => { if (e.detail === 0) gameRef.current?.attack("punch"); }}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`h-11 w-[68px] touch-none rounded-full border text-[10px] font-extrabold tracking-widest backdrop-blur-md transition select-none active:scale-95 ${verbHeld.punch ? "border-[#ffd166] bg-[#ffd166]/45 text-white" : "border-[#ffd166]/80 bg-[#0b0e1a]/82 text-[#ffd166]"}`}>PUNCH</button>
                    <button type="button" aria-label="Kick" aria-pressed={verbHeld.kick}
                      onPointerDown={(e) => { e.preventDefault(); setVerbHeld((v) => ({ ...v, kick: true })); gameRef.current?.attack("kick"); }}
                      onPointerUp={() => setVerbHeld((v) => ({ ...v, kick: false }))}
                      onPointerLeave={() => setVerbHeld((v) => ({ ...v, kick: false }))}
                      onPointerCancel={() => setVerbHeld((v) => ({ ...v, kick: false }))}
                      onClick={(e) => { if (e.detail === 0) gameRef.current?.attack("kick"); }}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`h-11 w-[68px] touch-none rounded-full border text-[10px] font-extrabold tracking-widest backdrop-blur-md transition select-none active:scale-95 ${verbHeld.kick ? "border-[#ff9f43] bg-[#ff9f43]/45 text-white" : "border-[#ff9f43]/85 bg-[#0b0e1a]/82 text-[#ffc38a]"}`}>KICK</button>
                  </div>
                  {hud?.progress.heldItem && (
                    <div className="flex gap-2">
                      <button type="button" aria-label={`${hud.heldVerb ?? "Use"} held item`} onPointerDown={(e) => { e.preventDefault(); gameRef.current?.useItem(); }}
                        onClick={(e) => { if (e.detail === 0) gameRef.current?.useItem(); }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="h-11 w-[68px] touch-none rounded-full border border-[#2ee06e]/70 bg-[#0b0e1a]/82 text-[9px] font-extrabold tracking-wide text-[#2ee06e] backdrop-blur-md transition select-none active:scale-95">{hud.heldVerb ?? "USE"}</button>
                      <button type="button" aria-label="Throw held item" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.throwItem(); }}
                        onClick={(e) => { if (e.detail === 0) gameRef.current?.throwItem(); }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="h-11 w-[68px] touch-none rounded-full border border-[#ff2e88]/70 bg-[#0b0e1a]/82 text-[10px] font-extrabold tracking-widest text-[#ff9dbd] backdrop-blur-md transition select-none active:scale-95">THROW</button>
                    </div>
                  )}
                </>
              )}
              <div className="flex items-end gap-2.5">
              {hud?.controls.crouch && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  toggleCrouch();
                }}
                onClick={(e) => {
                  if (e.detail === 0) toggleCrouch();
                }}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="Crouch"
                aria-pressed={crouching || verbHeld.crouch || !!hud?.crouched}
                className={`h-12 w-12 touch-none rounded-full border text-[8px] font-extrabold tracking-wide backdrop-blur-md transition select-none active:scale-95 ${crouching || verbHeld.crouch || hud?.crouched ? "border-[#a78bfa] bg-[#a78bfa]/30 text-white" : "border-white/20 bg-[#0b0e1a]/70 text-[#c3cbe6]"}`}
              >
                CROUCH
              </button>
              )}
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
                aria-label={hud?.freeFly && !hud.freeFly.grounded ? "Boost" : hud?.tiptoe || (verbHeld.run && verbHeld.crouch) ? "Run (tiptoeing: run and crouch together)" : "Run"}
                aria-pressed={running || verbHeld.run || !!hud?.tiptoe}
                className={`h-14 w-14 touch-none rounded-full border text-[11px] font-extrabold tracking-widest backdrop-blur-md transition select-none active:scale-95 ${running || verbHeld.run || hud?.tiptoe ? "border-[#22d3ee] bg-[#22d3ee]/30 text-white" : "border-white/20 bg-[#0b0e1a]/70 text-[#c3cbe6]"}`}
              >
                {hud?.freeFly && !hud.freeFly.grounded ? "BOOST" : "RUN"}
              </button>
              )}
              {hud?.controls.jump && (
              <button
                type="button"
                aria-label="Jump"
                aria-pressed={verbHeld.jump}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setVerbHeld((v) => ({ ...v, jump: true }));
                  gameRef.current?.jump();
                }}
                onPointerUp={() => setVerbHeld((v) => ({ ...v, jump: false }))}
                onPointerLeave={() => setVerbHeld((v) => ({ ...v, jump: false }))}
                onPointerCancel={() => setVerbHeld((v) => ({ ...v, jump: false }))}
                onClick={(e) => {
                  if (e.detail === 0) gameRef.current?.jump();
                }}
                onContextMenu={(e) => e.preventDefault()}
                className={`h-[72px] w-[72px] touch-none rounded-full border text-xs font-extrabold tracking-widest text-white backdrop-blur-md transition select-none active:scale-95 ${verbHeld.jump ? "border-[#ff2e88] bg-[#ff2e88]/60" : "border-[#ff2e88]/70 bg-[#ff2e88]/28"}`}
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
          <div className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3 ${driving ? "bottom-[168px]" : compactHud ? "" : "bottom-3"}`} style={!driving && compactHud ? { bottom: `calc(${cardBottom}px + var(--rw-bottom-lift) + var(--rw-shell-gap, 0px))` } : undefined}>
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
                    onClick={() => expandCard(cardKey)}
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
                  <button type="button" aria-label={hud.transit.actions.length > 1 ? `Show all ${hud.transit.actions.length} things here` : "Show details"} onClick={() => expandCard(cardKey)} className="shrink-0 rounded-full border border-white/18 px-2.5 py-1.5 text-[11px] font-extrabold text-[#c3cbe6] transition active:scale-95">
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
          <div className={`pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4 ${compactHud ? "" : "bottom-3"}`} style={compactHud ? { bottom: `calc(${cardBottom}px + var(--rw-bottom-lift) + var(--rw-shell-gap, 0px))` } : undefined}>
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
            {!hud?.setback && (
            <div className="absolute bottom-[116px] left-4 z-[21] touch-none">
              <button type="button" aria-label="Pause" aria-pressed={pauseOpen} onPointerDown={(e) => { e.preventDefault(); openPause(); }}
                onClick={(e) => { if (e.detail === 0) openPause(); }}
                onContextMenu={(e) => e.preventDefault()}
                className={`h-11 w-14 touch-none rounded-full border text-[8px] font-extrabold tracking-wide backdrop-blur-md transition select-none active:scale-95 ${pauseOpen ? "border-[#ffd166] bg-[#ffd166]/30 text-white" : "border-white/30 bg-[#0b0e1a]/82 text-[#eef1ff]"}`}>❚❚ PAUSE</button>
            </div>
            )}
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

        {/* The title screen, over the city already living behind it */}
        {!started && (
          <div className="absolute inset-0 z-[22]">
            <TitleBackdrop>
              <p aria-hidden={titleGuideOpen || undefined} className={`mb-4 max-w-[380px] text-center text-[13.5px] leading-relaxed font-medium text-[#dbe2ff] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] ${titleGuideOpen ? "invisible" : ""}`}>
                Every street, bridge, train and storefront where it really is —
                Manhattan to Staten Island, at the hour the city is actually living.
              </p>
              <button
                type="button"
                autoFocus
                disabled={!!startupRestore || (!hud?.spawnReady && !hud?.spawnFailed)}
                onClick={hud?.spawnFailed ? () => window.location.reload() : start}
                aria-hidden={titleGuideOpen || undefined}
                tabIndex={titleGuideOpen ? -1 : undefined}
                className={`w-full rounded-full bg-[#ff2e88] py-4 text-[16px] font-extrabold tracking-wide text-white shadow-[0_12px_40px_rgba(255,46,136,0.5)] transition active:scale-[0.98] ${titleGuideOpen ? "invisible" : ""}`}
              >
                {startupRestore ? "Restoring your location…" : hud?.spawnFailed ? "Retry city loading" : hud?.spawnReady
                  ? "Step into the city" : "Preparing the city…"}
              </button>
              <div aria-hidden={titleGuideOpen || undefined} className={`mt-2.5 grid w-full grid-cols-2 gap-2.5 ${titleGuideOpen ? "invisible pointer-events-none" : ""}`}>
                {([["info-overview", "City Guide"], ["info-controls", "Controls"]] as [string, string][]).map(([section, label]) => {
                  // Lit while its section is the one on screen, so
                  // the tap that closes it reads as a toggle, and
                  // the other door always switches straight over.
                  const active = panel === "info" && guideSection === section;
                  return (
                    <button
                      key={section}
                      type="button"
                      aria-expanded={active}
                      tabIndex={titleGuideOpen ? -1 : undefined}
                      onClick={() => openGuideSection(section)}
                      className={`rounded-full border py-2.5 text-[13px] font-extrabold tracking-wide transition active:scale-[0.98] ${active ? "border-[#22d3ee] bg-[#22d3ee]/22 text-white" : "border-white/25 bg-[#10142b]/62 text-[#eef1ff]"}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p aria-hidden={titleGuideOpen || undefined} className={`mt-2 text-center text-[10.5px] leading-relaxed text-[#aab4d4] sm:mt-3.5 ${titleGuideOpen ? "invisible" : ""}`}>
                Stick or WASD to walk · any car is yours to drive · $80 to start
                <br />
                Live map, weather and trains · city as mapped {mapDate} · OpenStreetMap
              </p>
            </TitleBackdrop>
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


/** Station -> the routes that serve it, from the real GTFS stop
 * patterns, and transfer complexes from transfers.txt: the map's
 * bullets and white transfer rings are the actual service. */
const STATION_ROUTES = new Map<string, { name: string; color: string; textColor: string }[]>();
for (const line of SUBWAY_LINES) {
  const ids = new Set<string>();
  for (const dir of line.directions) for (const stop of dir.stops) ids.add(stop.id);
  for (const id of ids) {
    const list = STATION_ROUTES.get(id) ?? [];
    if (!list.some((r) => r.name === line.name))
      list.push({ name: line.name, color: line.color, textColor: line.textColor });
    STATION_ROUTES.set(id, list);
  }
}
const TRANSFER_COMPLEXES: { x: number; z: number }[][] = (() => {
  const seen = new Set<string>();
  const complexes: { x: number; z: number }[][] = [];
  for (const station of Object.values(SUBWAY_STATIONS)) {
    if (!station.transfers.length || seen.has(station.id)) continue;
    const members = [station, ...station.transfers
      .map((id) => SUBWAY_STATIONS[id]).filter((q) => q != null)];
    for (const m of members) seen.add(m.id);
    complexes.push(members.map((m) => ({ x: m.x, z: m.z })));
  }
  return complexes;
})();

/** Dataset bounding boxes, computed once: a pan redraw culls whole
 * roads, parks and shoreline polys by box instead of scanning every
 * point to decide (cityMapStyle.ts). */
const SHORE_BOXES = SHORELINE.map((a) => polylineBox(a));
const PARK_BOXES = CITY_PARKS.map((a) => polylineBox(a));
const ROAD_BOXES = CITY_ROADS.map((a) => polylineBox(a, 1));

/** Complete OSM geography, independent of streamed tiles: land,
 * parks and the major street network always draw, so neither map is
 * ever blank or stuck loading. Streamed tile detail draws over it
 * when available, and the subway draws over that — a line buried
 * under building footprints is not a map of the subway. Hierarchy
 * by zoom lives in cityMapStyle.ts: zoomed out, every station dot
 * and the park/water/road tiers carry the density; zoomed in, the
 * streets and buildings take over and labels thin by priority. */
function drawCityGeography(g: CanvasRenderingContext2D, px:(x:number)=>number, pz:(z:number)=>number, cx:number, cz:number, span:number) {
  const style = mapStyle(span);
  const R = span * 0.85 + 800;
  const trace = (a: number[], o = 0) => {
    g.beginPath();
    for (let i = o; i + 1 < a.length; i += 2) {
      const x = px(a[i] ?? 0), y = pz(a[i + 1] ?? 0);
      if (i === o) g.moveTo(x, y); else g.lineTo(x, y);
    }
  };
  g.fillStyle = style.land; g.strokeStyle = style.shore; g.lineWidth = style.shoreWidth;
  g.lineJoin = "round";
  for (let i = 0; i < SHORELINE.length; i++) {
    if (!boxVisible(SHORE_BOXES[i] as [number, number, number, number], cx, cz, R)) continue;
    trace(SHORELINE[i] as number[]); g.closePath(); g.fill(); g.stroke();
  }
  g.fillStyle = style.park; g.strokeStyle = style.parkEdge; g.lineWidth = 1;
  for (let i = 0; i < CITY_PARKS.length; i++) {
    if (!boxVisible(PARK_BOXES[i] as [number, number, number, number], cx, cz, R)) continue;
    trace(CITY_PARKS[i] as number[]); g.closePath(); g.fill();
    if (span < 30000) g.stroke();
  }
  // Minor classes first, highways last, so the hierarchy reads
  // motorway over primary over secondary at every zoom.
  for (let c = 3; c >= 0; c--) {
    const road = style.roads[c];
    if (!road) continue;
    g.strokeStyle = road.stroke; g.lineWidth = road.width; g.lineCap = "round";
    g.beginPath();
    for (let i = 0; i < CITY_ROADS.length; i++) {
      const a = CITY_ROADS[i] as number[];
      if (a[0] !== c || !boxVisible(ROAD_BOXES[i] as [number, number, number, number], cx, cz, R)) continue;
      for (let j = 1; j + 1 < a.length; j += 2) {
        const x = px(a[j] ?? 0), y = pz(a[j + 1] ?? 0);
        if (j === 1) g.moveTo(x, y); else g.lineTo(x, y);
      }
    }
    g.stroke();
  }
}

/** The subway over everything: official line colours with a dark
 * casing so they read over streets and rooftops, a white dot at
 * every station at every zoom, and transfer complexes as larger
 * ringed dots joined by their corridor. Density zoomed out comes
 * from the dots themselves — 496 of them — not from labels. */
function drawSubway(g: CanvasRenderingContext2D, px:(x:number)=>number, pz:(z:number)=>number, cx:number, cz:number, span:number) {
  const style = mapStyle(span);
  const R = span * 0.85 + 800;
  g.lineCap = "round"; g.lineJoin = "round";
  for (const casing of [true, false]) {
    for (const line of SUBWAY_LINES) {
      const dir = line.directions[0];
      if (!dir) continue;
      g.strokeStyle = casing ? "rgba(6,8,18,0.6)" : line.color;
      g.globalAlpha = casing ? 1 : style.subwayAlpha;
      g.lineWidth = style.subwayWidth + (casing ? 2 : 0);
      g.beginPath(); let started = false;
      for (const [x, z] of dir.shape) {
        if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) { started = false; continue; }
        if (started) g.lineTo(px(x), pz(z)); else { g.moveTo(px(x), pz(z)); started = true; }
      }
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  if (style.transferLinks) {
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = Math.max(3, style.transferRadius * 1.1);
    g.beginPath();
    for (const members of TRANSFER_COMPLEXES) {
      const first = members[0];
      if (!first || Math.abs(first.x - cx) > R || Math.abs(first.z - cz) > R) continue;
      g.moveTo(px(first.x), pz(first.z));
      for (const m of members.slice(1)) g.lineTo(px(m.x), pz(m.z));
    }
    g.stroke();
  }
  for (const station of Object.values(SUBWAY_STATIONS)) {
    if (Math.abs(station.x - cx) > R || Math.abs(station.z - cz) > R) continue;
    const transfer = station.transfers.length > 0;
    g.fillStyle = "#ffffff"; g.strokeStyle = "#10131f";
    g.lineWidth = transfer ? 1.6 : 1;
    g.beginPath();
    g.arc(px(station.x), pz(station.z),
      transfer ? style.transferRadius : style.stationRadius, 0, Math.PI * 2);
    g.fill(); g.stroke();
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

    drawSubway(g, px, pz, px0, pz0, SPAN);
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

/** Borough names for the zoomed-out map, anchored on their land. */
const BOROUGHS: { name: string; x: number; z: number }[] = [
  { name: "MANHATTAN", x: 2400, z: -4600 },
  { name: "THE BRONX", x: 9800, z: -10800 },
  { name: "QUEENS", x: 10800, z: -300 },
  { name: "BROOKLYN", x: 4200, z: 12200 },
  { name: "STATEN ISLAND", x: -15000, z: 21500 },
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
    g.fillStyle = "#0b1d33";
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
    // The subway over the streamed detail, then every label through
    // one collision pass, best first: boroughs, neighborhoods,
    // transfer stations, stations, streets. What drops out at a
    // crowded zoom is always the least important label, and nothing
    // prints over anything else (cityMapStyle.ts).
    drawSubway(g, px, pz, view.cx, view.cz, view.span);
    const style = mapStyle(view.span);
    const placer = new LabelPlacer(size.w, size.h);
    placer.reserve(0, 0, 210, 72); // legend plate
    placer.reserve(size.w - 230, 0, 230, 72); // Center on me / close
    placer.reserve(size.w - 70, size.h - 262, 70, 262); // zoom + scale
    placer.reserve(0, size.h - 44, 70, 44); // north mark
    if (hud) { const [hx, hy] = [px(hud.x), pz(hud.z)]; placer.reserve(hx - 16, hy - 16, 32, 32); }
    const labelText = (text: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = "center") => {
      g.font = font; g.textAlign = align;
      g.fillStyle = "rgba(8,11,24,0.85)"; g.fillText(text, x + 1, y + 1);
      g.fillStyle = fill; g.fillText(text, x, y);
    };
    if (style.boroughLabels) {
      for (const borough of BOROUGHS) {
        const [x, y] = [px(borough.x), pz(borough.z)];
        const font = `800 ${view.span > 26000 ? 16 : 13}px Archivo, system-ui, sans-serif`;
        g.font = font;
        const w = g.measureText(borough.name).width + 30;
        if (!placer.place(x - w / 2, y - 11, w, 22)) continue;
        labelText(borough.name, x, y + 5, font, "rgba(205,216,248,0.55)");
      }
    }
    if (style.hoodLabels !== "none") {
      const hoods = [...NEIGHBORHOODS]
        .filter((hood) => style.hoodLabels === "all" || hood.major)
        .sort((a, b) => Number(b.major ?? false) - Number(a.major ?? false));
      for (const hood of hoods) {
        const [x, y] = [px(hood.x), pz(hood.z)];
        if (x < -70 || x > size.w + 70 || y < -20 || y > size.h + 20) continue;
        const font = `${hood.major ? 800 : 700} ${view.span < 9000 ? 12 : 11}px Archivo, system-ui, sans-serif`;
        g.font = font;
        const text = hood.name.toUpperCase();
        const w = g.measureText(text).width;
        if (!placer.place(x - w / 2, y - 8, w, 16)) continue;
        labelText(text, x, y + 4, font,
          hood.major ? "rgba(220,228,255,0.92)" : "rgba(170,180,212,0.82)");
      }
    }
    if (style.stationLabels > 0) {
      const tier = mapTier(view.span);
      const candidates = Object.values(SUBWAY_STATIONS)
        .map((station) => ({ station, routes: STATION_ROUTES.get(station.id) ?? [] }))
        .filter(({ station, routes }) =>
          (tier === "street" || station.transfers.length > 0 || routes.length >= 3) &&
          Math.abs(station.x - view.cx) < view.span * 0.75 &&
          Math.abs(station.z - view.cz) < view.span * 0.75)
        .sort((a, b) =>
          Number(b.station.transfers.length > 0) - Number(a.station.transfers.length > 0) ||
          b.routes.length - a.routes.length ||
          Math.hypot(a.station.x - view.cx, a.station.z - view.cz) -
            Math.hypot(b.station.x - view.cx, b.station.z - view.cz));
      let placed = 0;
      for (const { station, routes } of candidates) {
        if (placed >= style.stationLabels) break;
        const [x, y] = [px(station.x), pz(station.z)];
        if (x < 0 || x > size.w || y < 0 || y > size.h) continue;
        const font = "700 11px Archivo, system-ui, sans-serif";
        g.font = font;
        const nameW = g.measureText(station.name).width;
        const bullets = routes.slice(0, 6);
        const w = nameW + bullets.length * 14 + 6;
        // Right of the dot first, then left; either way the whole
        // name-and-bullets box must clear what is already placed.
        let boxX = x + 9;
        if (!placer.place(boxX, y - 8, w, 16)) {
          boxX = x - 9 - w;
          if (!placer.place(boxX, y - 8, w, 16)) continue;
        }
        placed++;
        labelText(station.name, boxX, y + 4, font, "rgba(240,244,255,0.96)", "left");
        bullets.forEach((route, i) => {
          const bx = boxX + nameW + 10 + i * 14;
          g.fillStyle = route.color;
          g.beginPath(); g.arc(bx, y, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = route.textColor;
          const bullet = route.name.replace(/X$/, "");
          g.font = `800 ${bullet.length > 2 ? 5.5 : 7}px Archivo, system-ui, sans-serif`;
          g.textAlign = "center";
          g.fillText(bullet, bx, y + 2.5);
        });
      }
    }
    if (style.roadLabels > 0) {
      const seen = new Set<string>();
      const candidates: { name: string; x: number; y: number; pri: number }[] = [];
      for (const tile of tiles) for (const road of tile.roads) {
        if (!road.name || seen.has(road.name) || road.pts.length < 4) continue;
        const i = Math.floor(road.pts.length / 4) * 2;
        const x = px(road.pts[i] ?? 0), y = pz(road.pts[i + 1] ?? 0);
        if (x < 0 || x > size.w || y < 0 || y > size.h) continue;
        seen.add(road.name);
        candidates.push({ name: road.name, x, y, pri: roadLabelPriority(road.cls) });
      }
      candidates.sort((a, b) => a.pri - b.pri);
      let placed = 0;
      for (const cand of candidates) {
        if (placed >= style.roadLabels) break;
        const font = "700 10px Archivo, system-ui, sans-serif";
        g.font = font;
        const w = g.measureText(cand.name).width;
        if (!placer.place(cand.x - w / 2, cand.y - 7, w, 14)) continue;
        placed++;
        labelText(cand.name, cand.x, cand.y + 3.5, font, "rgba(214,224,250,0.88)");
      }
    }
    // Known places, then landmarks found and unfound
    for (const place of KNOWN_PLACES) {
      const [x, y] = [px(place.x), pz(place.z)];
      if (x < -10 || x > size.w + 10 || y < -10 || y > size.h + 10) continue;
      const diamond = view.span > 26000 ? 4 : 5.5;
      g.fillStyle = "#22d3ee";
      g.beginPath();
      g.moveTo(x, y - diamond - 1);
      g.lineTo(x + diamond, y);
      g.lineTo(x, y + diamond + 1);
      g.lineTo(x - diamond, y);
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
      g.arc(x, y, mapStyle(view.span).landmarkRadius, 0, Math.PI * 2);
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
    for (const station of Object.values(SUBWAY_STATIONS)) {
      const routes = (STATION_ROUTES.get(station.id) ?? []).map((r) => r.name).join(" ");
      consider(station.name,
        `Subway${routes ? ` · ${routes}` : ""}${station.transfers.length ? " · transfer" : ""}`,
        station.x, station.z);
    }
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
            <span className="text-[#22d3ee]">◆</span> place · <span className="text-white">○</span> station ·{" "}
            <span className="text-white">◎</span> transfer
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
          aria-label="Show the whole city"
          className={`${chipButton} h-11 w-11 justify-center px-0 text-[9px] tracking-wider`}
          onClick={() => setView(clampView({
            cx: (REGION_BOUNDS.minX + REGION_BOUNDS.maxX) / 2,
            cz: (REGION_BOUNDS.minZ + REGION_BOUNDS.maxZ) / 2,
            span: 56000,
          }))}
        >
          CITY
        </button>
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
