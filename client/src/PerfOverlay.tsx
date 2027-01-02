// Phase 1 profiler overlay (?perf=1, perfProbe.ts). Updates once a
// second from the game's perf report, headlines p50/p95 over the last
// ten seconds, and copies the full JSON report to the clipboard so
// the owner can paste evidence back instead of describing vibes.
// Mounted only in a perf session; ordinary play never renders it.

import { useEffect, useRef, useState } from "react";
import type { GameHandle } from "./game";
import { PERF_FLAG_DOCS, type SampleStats } from "./perfProbe";

type Report = Record<string, unknown>;

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function stats(v: unknown): SampleStats | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Partial<SampleStats>;
  return typeof s.p50Ms === "number" ? (s as SampleStats) : null;
}

function fmt(v: number | null, digits = 1): string {
  return v == null ? "—" : v.toFixed(digits);
}

function statLine(label: string, s: SampleStats | null): string {
  if (!s || s.count === 0) return `${label}: —`;
  return `${label}: p50 ${fmt(s.p50Ms)} · p95 ${fmt(s.p95Ms)} · max ${fmt(s.maxMs)} ms`;
}

export function PerfOverlay(props: { getGame: () => GameHandle | null }) {
  const [open, setOpen] = useState(true);
  const [report, setReport] = useState<Report | null>(null);
  const [copyState, setCopyState] = useState<string>("");
  const [showFlags, setShowFlags] = useState(false);
  const reportRef = useRef<Report | null>(null);

  useEffect(() => {
    const tick = () => {
      const game = props.getGame();
      if (!game?.debug.perf.enabled) return;
      const next = game.debug.perf.report();
      reportRef.current = next;
      setReport(next);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyReport = async () => {
    const game = props.getGame();
    const fresh = game?.debug.perf.report() ?? reportRef.current;
    if (!fresh) { setCopyState("No report yet — city still building."); return; }
    const text = JSON.stringify(fresh, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopyState(`Copied ${Math.round(text.length / 102.4) / 10} KB JSON — paste it back.`);
    } catch {
      // Clipboard can be refused in a pane; download the same JSON.
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "rwnyc-perf-report.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setCopyState("Clipboard refused — downloaded rwnyc-perf-report.json instead.");
    }
  };

  const downloadReport = () => {
    const game = props.getGame();
    const fresh = game?.debug.perf.report() ?? reportRef.current;
    if (!fresh) return;
    const blob = new Blob([JSON.stringify(fresh, null, 2)],
      { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rwnyc-perf-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setCopyState("Downloaded. Keep it with docs/perf/ rows.");
  };

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Open performance profiler"
        onClick={() => setOpen(true)}
        className="absolute left-2 top-2 z-40 rounded-full bg-[#0b0e1a]/90 px-3 py-1.5 text-[11px] font-extrabold text-[#7ef0c9]"
      >
        PERF
      </button>
    );
  }

  const frame = (report?.frame ?? {}) as Record<string, unknown>;
  const cpu = (report?.cpuStagesMs ?? {}) as Record<string, unknown>;
  const gpu = (report?.gpu ?? {}) as Record<string, unknown>;
  const gpuPasses = (gpu.passesMs ?? {}) as Record<string, { last10s?: unknown }>;
  const renderer = (report?.renderer ?? {}) as Record<string, unknown>;
  const governor = (report?.governor ?? {}) as Record<string, unknown>;
  const entities = (report?.entities ?? {}) as Record<string, unknown>;
  const machine = (report?.machine ?? {}) as Record<string, unknown>;
  const wallHits = num(report?.wallHitCount) ?? 0;
  const interval = stats(frame.intervalLast10s);
  const fps50 = num(frame.fpsAtP50Last10s);
  const fps95 = num(frame.fpsAtP95Last10s);
  const backing = (renderer.canvasBacking ?? {}) as Record<string, unknown>;
  const css = (renderer.canvasCss ?? {}) as Record<string, unknown>;
  const lens = (renderer.lens ?? {}) as Record<string, unknown>;
  const webgpu = (renderer.webgpuComposite ?? {}) as Record<string, unknown>;
  const shadows = (renderer.shadows ?? {}) as Record<string, unknown>;
  const shadowDerived = (gpu.shadowDerived ?? {}) as Record<string, unknown>;
  const longTasks = (report?.longTasks ?? {}) as Record<string, unknown>;
  const heap = (report?.heap ?? {}) as Record<string, unknown>;
  const tiles = (report?.tiles ?? {}) as Record<string, unknown>;
  const tileStages = (tiles.stageStatsMs ?? {}) as Record<string, unknown>;

  const buttonClass =
    "rounded-full border border-white/16 bg-white/8 px-2.5 py-1 text-[11px] font-bold text-[#eef1ff] active:scale-95";

  return (
    <section
      aria-label="Performance profiler"
      className="absolute left-2 top-2 z-40 flex max-h-[calc(100%-16px)] w-[min(360px,calc(100vw-16px))] flex-col overflow-hidden rounded-2xl border border-[#7ef0c9]/40 bg-[#0b0e1a]/94 text-[#eef1ff] shadow-[0_8px_30px_rgba(0,0,0,0.5)]"
    >
      <header className="flex items-center gap-2 px-3 pt-2.5">
        <h2 className="flex-1 text-[12px] font-extrabold tracking-wide text-[#7ef0c9]">
          PERF · PHASE 1 MEASURE
        </h2>
        <button type="button" aria-label="Collapse performance profiler"
          className={buttonClass} onClick={() => setOpen(false)}>
          Hide
        </button>
      </header>
      <div className="overflow-y-auto px-3 pb-3 font-mono text-[11px] leading-relaxed text-[#c3cbe6]">
        {!report ? (
          <p className="mt-2">Waiting for the city…</p>
        ) : (
          <>
            <p className="mt-2 text-[13px] font-extrabold text-white">
              {fps50 == null ? "—" : Math.round(fps50)} fps p50 ·{" "}
              {fps95 == null ? "—" : Math.round(fps95)} fps p95
              {interval ? ` · frame p50 ${fmt(interval.p50Ms)} / p95 ${fmt(interval.p95Ms)} ms` : ""}
            </p>
            <p>
              refresh est. {fmt(num(machine.refreshHzEstimate), 0)} Hz ·{" "}
              backing {fmt(num(backing.w), 0)}×{fmt(num(backing.h), 0)} ·{" "}
              css {fmt(num(css.w), 0)}×{fmt(num(css.h), 0)} ·{" "}
              ratio {fmt(num(renderer.pixelRatio), 2)} ·{" "}
              dpr {fmt(num(machine.devicePixelRatio), 2)}
            </p>
            <p>
              lens {lens.enabled ? `on (MSAA ${fmt(num(lens.samples), 0)})` : "off"} ·{" "}
              webgpu {webgpu.active ? "ACTIVE" : String(webgpu.status ?? "off")} ·{" "}
              shadows {shadows.castShadow ? `${fmt(num(shadows.mapSize), 0)}px` : "off"}{" "}
              ({fmt(num(shadows.refreshPerSecLast10s), 2)}/s)
            </p>
            <p className="mt-2 font-bold text-[#7ef0c9]">CPU stages (last 10 s)</p>
            <p>{statLine("js frame", stats(frame.jsFrameLast10s))}</p>
            <p>{statLine("streaming", stats((cpu.streaming as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("tile build slice", stats((cpu.tileBuildSlice as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("traffic+movement", stats((cpu.traffic as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("sim+physics", stats((cpu.sim as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("people", stats((cpu.people as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("camera+HUD", stats((cpu.cameraHud as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("sendHud", stats((cpu.sendHud as { last10s?: unknown })?.last10s))}</p>
            <p>{statLine("render submit", stats((cpu.renderSubmit as { last10s?: unknown })?.last10s))}</p>
            <p className="mt-2 font-bold text-[#7ef0c9]">
              GPU passes {gpu.timerAvailable ? "" : `(timer unavailable: ${String(gpu.timerReason ?? "")})`}
            </p>
            {Object.entries(gpuPasses).length === 0 ? (
              <p>no GPU samples yet</p>
            ) : Object.entries(gpuPasses).map(([label, v]) => (
              <p key={label}>{statLine(label, stats(v?.last10s))}</p>
            ))}
            <p>
              shadow derived Δp50: {fmt(num(shadowDerived.derivedP50DeltaMs), 2)} ms
            </p>
            <p className="mt-2 font-bold text-[#7ef0c9]">Renderer / governor / city</p>
            <p>
              calls {fmt(num(renderer.drawCallsNow), 0)} · tris{" "}
              {fmt((num(renderer.trianglesNow) ?? 0) / 1000, 0)}k · geo{" "}
              {fmt(num(renderer.geometries), 0)} · tex {fmt(num(renderer.textures), 0)} ·{" "}
              programs {fmt(num(renderer.programs), 0)} · meshes{" "}
              {fmt(num(renderer.sceneMeshes), 0)}
            </p>
            {(() => {
              const sc = (report.sceneCensus as { drawnEstimate?: { subCategories?: Record<string, number> } } | undefined)
                ?.drawnEstimate?.subCategories;
              if (!sc) return null;
              const top = Object.entries(sc).slice(0, 7).map(([k, v]) => `${k} ${v}`).join(" · ");
              return top ? <p className="text-[#cbd5e1]">draws: {top}</p> : null;
            })()}
            <p>
              governor steps {fmt(num(governor.qualitySteps), 0)} · ratio{" "}
              {fmt(num(governor.pixelRatio), 2)}/{fmt(num(governor.pixelRatioHome), 2)} ·{" "}
              radius {fmt(num(governor.loadRadius), 0)}m · tiles cap{" "}
              {fmt(num(governor.maxTiles), 0)} · peds cap{" "}
              {fmt(num(governor.pedQualityCap), 0)}
            </p>
            <p>
              tiles {fmt(num(entities.loadedTiles), 0)} loaded · streaming{" "}
              {fmt(num(entities.streaming), 0)} · fetchQ {fmt(num(entities.fetchQueue), 0)} ·{" "}
              buildQ {fmt(num(entities.buildQueue), 0)} · peds {fmt(num(entities.peds), 0)} ·{" "}
              traffic {fmt(num(entities.trafficActive), 0)} · held{" "}
              {fmt(num(entities.heldMB), 0)} MB
            </p>
            <p>
              tile fetch p50 {fmt(stats(tileStages.fetchMs)?.p50Ms ?? null, 0)} ms ·{" "}
              build wall p50 {fmt(stats(tileStages.buildWallMs)?.p50Ms ?? null, 0)} ms ·{" "}
              desired→installed p50{" "}
              {fmt(stats(tileStages.desiredToInstalledMs)?.p50Ms ?? null, 0)} ms
            </p>
            <p>
              long tasks &gt;50ms: {fmt(num(longTasks.countOver50ms), 0)} · heap{" "}
              {heap.supported ? `${fmt(num(heap.usedMB), 0)} MB` : "unreported"}
            </p>
            <p className={wallHits > 0
              ? "mt-2 rounded-lg bg-[#3a1020] px-2 py-1 font-extrabold text-[#ffd7e4]"
              : "mt-2"}>
              INVISIBLE WALL HITS (driving): {wallHits}
              {wallHits > 0 ? " — each one is a bug; copy the report." : ""}
            </p>
          </>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5 font-sans">
          <button type="button" className={buttonClass} onClick={() => void copyReport()}>
            Copy report
          </button>
          <button type="button" className={buttonClass} onClick={downloadReport}>
            Download JSON
          </button>
          <button type="button" className={buttonClass}
            onClick={() => { props.getGame()?.debug.perf.reset(); setCopyState("Samples reset."); }}>
            Reset samples
          </button>
          <button type="button" className={buttonClass}
            onClick={() => setShowFlags((v) => !v)}>
            {showFlags ? "Hide flags" : "Kill-switch flags"}
          </button>
        </div>
        {copyState && <p role="status" className="mt-2 font-sans text-[11.5px]">{copyState}</p>}
        {showFlags && (
          <div className="mt-2 font-sans text-[11px] leading-snug">
            <p className="font-bold text-[#7ef0c9]">
              One flag at a time, same bookmark, Reset samples, wait 10 s, Copy report.
            </p>
            {PERF_FLAG_DOCS.map((d) => (
              <p key={d.flag} className="mt-1">
                <span className="font-mono font-bold text-white">{d.flag}</span>{" "}
                — {d.meaning}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
