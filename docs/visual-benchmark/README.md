# Visual benchmark captures

Before/after evidence for the second polish pass (`docs/VISUAL_PLAN.md`).
The harness is `?bench=1` in the game; bookmarks, budgets, and the
tier classifier live in `client/src/bench.ts`.

Layout:

- `current/` — the latest accepted baseline: one JSON export per
  device (`visual-benchmark-<device>.json`) and one PNG per bookmark
  per device (`<bookmark>-<device>.png`), captured with the panel's
  Run-all plus the three manual bookmarks finished by hand.
- Phase folders (`phase-a/`, `phase-b/`, …) hold that phase's
  captures the same way, so before/after is a diff, not a memory.
  `phase-c/` is awaiting owner device captures (see its README).

Devices: iPad 9th gen (baseline), iPhone 15 Pro Max, iPhone XR,
Moto G Play, MacBook M4 Pro, Windows Ryzen/GTX. A phase does not pass
its gate on desktop numbers alone; the lean rows must hold or improve
and no device may reload under memory pressure.

Numbers from a software renderer (headless/audit browser) are
correctness evidence only and are never filed here as frame times.
