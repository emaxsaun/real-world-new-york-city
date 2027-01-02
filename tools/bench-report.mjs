// Summarize the end-of-route snapshots and whole-route frame samples.
import { readFile } from 'node:fs/promises';
const folders = process.argv.slice(2);
for (const folder of folders) {
  const data = JSON.parse(await readFile(`${folder}/results.json`, 'utf8'));
  const n = x => typeof x === 'number' ? x.toFixed(1) : '—';
  console.log(`\n### ${folder}\n`);
  console.log(`Navigation to ready (recorder polling): ${data.initializedMs} ms; spawn ready: ${n(data.spawnReadyAt)} ms; population first observed: ${n(data.populatedAt)} ms.\n`);
  console.log('| Route | FPS | p50 ms | p95 ms | p99 ms | JS p95 ms | Calls | Triangles | Heap MB | Tiles | Peak queue | >33.4 ms | Distance m |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of data.rows) {
    const s = r.snapshot, f = r.frame;
    console.log(`| ${r.name} | ${n(f.count / (r.elapsedMs / 1000))} | ${n(f.p50)} | ${n(f.p95)} | ${n(f.p99)} | ${n(r.report?.frame?.jsFrameSession?.p95Ms)} | ${s.drawCalls} | ${s.triangles} | ${n(s.heapMB)} | ${s.loadedTiles} | ${r.peakQueue} | ${f.longFrames} | ${n(r.distanceM)} |`);
  }
}
