# Profiler and benchmark — how to run

Phase 1 measurement for the performance program, on the pushed
GitHub head plus instrumentation (last night's perf attempts
reverted-unproven; see `LOG.md`). Findings and the owner
step-by-step live in `FINDINGS.md`; every experiment is logged
in `LOG.md`. Option 2 (architecture replacement) measurements,
owner Bike NYC evidence, budgets and clean-base disposition
live in `BIKE-NYC-MEASUREMENTS.md`. (This note lives here rather than the repo root so
it cannot clobber the project README when zipped; move the two
lines below into the root README on the next push if wanted.)

> **Profiler:** City Guide → Controls → **Perf** → Profiler
> overlay On (the pane and phone have no URL bar), or open the
> game with `?perf=1` on the direct site. Live overlay (p50/p95
> frame, CPU stages, GPU passes, draw calls, governor, wall
> hits) and a **Copy report** button that puts the full JSON
> evidence on the clipboard. The Perf switches (noRender,
> noUpdate, Lens off, Shadows off, Pedestrians off, Traffic
> off, WebGPU force off) each disable exactly one thing and
> flip live; the URL kill switches (`?noRender`, `?dpr=1.25`,
> `?lens=0`, `?shadows=0`, `?peds=0`, `?draw=buildings`, …)
> are the same experiments and are documented in the overlay;
> the `#perf=1&noRender` hash form works where a shell strips
> the query.
>
> **Benchmark:** Perf → Bench routes On (or `?bench=1`) adds
> scripted routes (Times Square standing, Broadway walk,
> Seventh Avenue and BQE drives, crowded sidewalk, interior)
> beside the visual bookmarks. Each route downloads its full
> perf JSON — file it under `docs/perf/`. Driving routes pass
> only with zero invisible-wall hits. The same kill-switch
> flags combine with `?bench=1`.

Rules that keep the numbers honest: production build, Chrome
with hardware acceleration confirmed (`chrome://gpu`
Metal/ANGLE, not SwiftShader), plugged in, Low Power Mode off,
DevTools closed while measuring, zoom 100%, one switch at a
time at the same bookmark, Reset samples then 10 s before
copying. A fix that does not move p95 frame time by at least
5% or 1.5 ms is reverted.

Ground-up pass (2026-12-29): proxy ground (loading never walls
the car; crossings counted in the report), direction-aware
queues + GPS route prefetch + build preemption, frame-budgeted
build slices, static matrix freeze, desktop governor that sheds
pixels under the lens to a floor and recovers. Perf toggles now
also cover pixel ratio, lens MSAA, held-tile cap and draw layer
in-game. Owner runs and pass conditions: FINDINGS.md update at
the top; every fix and its revert rule: LOG.md.
