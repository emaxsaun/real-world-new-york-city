# Route measurements

Chrome headless on Apple M4 Pro, ANGLE Metal, 1440 × 813 viewport. The phone run uses Chrome touch, viewport and user agent emulation on the same Mac; it does not measure iPhone or iPad hardware. Runs used the isolated local server, not a cold Render or Fly instance. The browser used the existing WebGPU presentation pass over the WebGL scene.

FPS is sampled frames divided by route elapsed time. Percentiles include streaming. Calls, triangles, heap and tiles are end of route snapshots; heap is JS heap, not total resident or GPU memory. The recorder reports peak queue depth. The baseline predates the seeded random option, and its Broadway start was obstructed (12 m versus 61 m); compare that route cautiously. The baseline had no Enter readiness timestamp. The earlier desktop and emulated phone tables predate the crowd initialization fix and are not acceptance evidence. The populated run below is the relevant final measurement. These are local, single-run results.

The bus exterior uses a shared distance mesh with the full articulated interior restored nearby. Stationary fittings, cart panels and bus fittings are merged; distant auxiliary characters share a skinned instanced draw. Frozen tile matrices are solved before updates are disabled, and the renderer skips traversing frozen tiles for character transforms. Tile JSON decoding runs in a worker; startup and some tile preparation are sliced across frames. The HTML response cache no longer pins the first build's entry page.

The final populated run uses five seconds per route. Its p95 was 21.9 ms at spawn, 39.2 ms on Broadway, 18.0 ms on Seventh, 28.7 ms crosstown and 139.0 ms in Brooklyn. These results do not meet acceptance.

## Remaining limits

Acceptance is not complete. The following figures describe the earlier run before the crowd initialization fix. Broadway and Seventh p95 improved, but crosstown still reached 51.3 ms p95 and 222.9 ms p99, with 52 frames over 33.4 ms. Spawn p95 was 26.1 ms. Draw calls fell from 2,053 to 861 at spawn and 3,682 to 1,259 on Broadway, short of a tenfold reduction. The Seventh run traveled only 117 m and crosstown 271 m; this does not prove sustained travel without walls or voids. A mobile emulation run recorded a multi-second stall on Broadway. The Mac's GPU and JS heap cannot establish phone memory pressure or device performance.

The full geometry builder remains on the main thread. The city still uses 600 m tiles and JSON rather than offline binary packs; the scene is not a native WebGPU scene. No real device, hosted cold start, or comprehensive interactive regression pass was available. The texture changes refine plaza pavers and asphalt, but the paired shots do not establish a broad visual improvement. Comparison screenshots were captured locally in `captures/look-before`, `captures/look-after` and `captures/populated-final`; PNGs are excluded from Git. The existing test suite and typecheck passed.

Reproduce with `node tools/route-bench.mjs <output-directory>` against an isolated Chrome debugging port 19222 and the local server. Set `BENCH_URL`, `BENCH_PROFILE=phone`, `BENCH_SECONDS`, `BENCH_ROUTES`, or `BENCH_SHOTS=1` as needed. Summarize with `node tools/bench-report.mjs <capture-directory>`.

## Captured tables
### docs/perf/captures/baseline-road

Navigation to ready (recorder polling): 2726 ms; spawn ready: — ms; population first observed: — ms.

| Route | FPS | p50 ms | p95 ms | p99 ms | JS p95 ms | Calls | Triangles | Heap MB | Tiles | Peak queue | >33.4 ms | Distance m |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| spawn | 47.2 | 20.2 | 27.1 | 38.5 | 23.0 | 2053 | 5491950 | 491.0 | 1 | 1 | 4 | 0.0 |
| broadway | 35.4 | 21.9 | 40.3 | 176.0 | 35.3 | 3682 | 7758041 | 1187.0 | 4 | 3 | 57 | 12.3 |
| seventh | 42.5 | 20.7 | 32.0 | 85.8 | 27.1 | 2420 | 9314089 | 944.0 | 4 | 1 | 29 | 145.9 |
| crosstown | 26.5 | 26.9 | 79.5 | 233.6 | 65.4 | 2496 | 8805082 | 1003.0 | 3 | 5 | 104 | 265.5 |
| brooklyn | 40.0 | 21.0 | 37.6 | 122.6 | 35.3 | 1985 | 8825493 | 905.0 | 2 | 2 | 49 | 56.7 |

### docs/perf/captures/final

Navigation to ready (recorder polling): 5145 ms; spawn ready: 4192.0 ms; population first observed: 1030.0 ms.

| Route | FPS | p50 ms | p95 ms | p99 ms | JS p95 ms | Calls | Triangles | Heap MB | Tiles | Peak queue | >33.4 ms | Distance m |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| spawn | 54.6 | 16.6 | 26.1 | 48.0 | 22.2 | 861 | 4568325 | 1066.0 | 1 | 3 | 5 | 0.0 |
| broadway | 55.4 | 16.7 | 18.9 | 59.2 | 16.5 | 1259 | 5998997 | 861.0 | 4 | 2 | 14 | 60.7 |
| seventh | 56.6 | 16.7 | 18.3 | 57.4 | 16.0 | 1354 | 7667132 | 1171.0 | 4 | 0 | 12 | 117.4 |
| crosstown | 38.8 | 17.1 | 51.3 | 222.9 | 44.6 | 839 | 7017709 | 908.0 | 3 | 2 | 52 | 271.1 |
| brooklyn | 50.0 | 16.7 | 30.4 | 92.5 | 26.0 | 718 | 7338300 | 915.0 | 2 | 3 | 31 | 57.1 |

### docs/perf/captures/phone-emulated

Navigation to ready (recorder polling): 8502 ms; spawn ready: 4418.8 ms; population first observed: 1042.5 ms.

| Route | FPS | p50 ms | p95 ms | p99 ms | JS p95 ms | Calls | Triangles | Heap MB | Tiles | Peak queue | >33.4 ms | Distance m |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| spawn | 57.0 | 16.7 | 17.6 | 21.0 | 11.7 | 384 | 2161816 | 293.0 | 1 | 0 | 2 | 0.0 |
| broadway | 26.6 | 17.0 | 60.2 | 139.7 | 37.6 | 553 | 2505035 | 987.0 | 1 | 2 | 21 | 20.9 |
| seventh | 58.8 | 16.7 | 17.6 | 33.9 | 14.1 | 275 | 2125892 | 1390.0 | 1 | 3 | 4 | 91.7 |
| crosstown | 59.0 | 16.7 | 17.6 | 28.4 | 14.1 | 297 | 2222321 | 688.0 | 1 | 2 | 2 | 91.4 |
| brooklyn | 55.0 | 16.7 | 17.7 | 108.7 | 14.2 | 288 | 3569339 | 1253.0 | 1 | 3 | 8 | 22.1 |



### docs/perf/captures/populated-final

Navigation to ready (recorder polling): 4533 ms; spawn ready: 3782.7 ms; population first observed: 4531.1 ms.

| Route | FPS | p50 ms | p95 ms | p99 ms | JS p95 ms | Calls | Triangles | Heap MB | Tiles | Peak queue | >33.4 ms | Distance m |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| spawn | 57.0 | 16.7 | 21.9 | 37.7 | 18.6 | 905 | 4563593 | 805.0 | 1 | 2 | 4 | 0.0 |
| broadway | 38.4 | 20.4 | 39.2 | 206.5 | 35.2 | 1611 | 6079775 | 2064.0 | 5 | 1 | 18 | 17.3 |
| seventh | 56.6 | 16.7 | 18.0 | 62.3 | 16.4 | 1019 | 7786844 | 858.0 | 5 | 0 | 4 | 63.0 |
| crosstown | 46.5 | 16.7 | 28.7 | 207.7 | 26.0 | 1105 | 7482765 | 1659.0 | 3 | 3 | 10 | 48.7 |
| brooklyn | 24.1 | 24.3 | 139.0 | 285.9 | 105.1 | 740 | 7266530 | 1324.0 | 2 | 7 | 27 | 13.0 |
