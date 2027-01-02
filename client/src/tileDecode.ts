import type { WorldData } from "./game";

// Tile payloads are large JSON strings inside the API response. Decode
// away from the animation thread; the worker is shared by all fetch lanes.
let worker: Worker | null = null;
let failed = false;
let nextId = 0;
const pending = new Map<number, {
  payload: string;
  resolve: (value: WorldData | null) => void;
}>();

function local(payload: string): WorldData | null {
  try { return JSON.parse(payload) as WorldData; } catch { return null; }
}

export function decodeTile(payload: string): Promise<WorldData | null> {
  if (!failed && !worker) {
    try {
      const source = `self.onmessage = ({data:{id,payload}}) => {
        try { self.postMessage({id, tile: JSON.parse(payload)}); }
        catch { self.postMessage({id, tile: null}); }
      };`;
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
      worker.onmessage = ({ data }: MessageEvent<{ id: number; tile: WorldData | null }>) => {
        const job = pending.get(data.id);
        if (job) { pending.delete(data.id); job.resolve(data.tile); }
      };
      worker.onerror = () => {
        failed = true;
        worker?.terminate(); worker = null;
        for (const job of pending.values()) job.resolve(local(job.payload));
        pending.clear();
      };
    } catch { failed = true; }
  }
  if (!worker) return Promise.resolve(local(payload));
  return new Promise(resolve => {
    const id = nextId++;
    pending.set(id, { payload, resolve });
    try { worker!.postMessage({ id, payload }); }
    catch { pending.delete(id); resolve(local(payload)); }
  });
}
