// Where the player stands when a room loads, as a pure decision the
// offline suite can run.
//
// Every interior used to spawn at the same fixed point — door centre,
// 1.35 m in — whatever furniture the room builder had put there. The
// 2026-12-19 Dos Caminos screenshot is the result: wedged between a
// round table and its chairs, obstacle push-out fighting itself, "I
// enter and then I can't actually move". Room builders citywide place
// tables, counters, shelves and people without a shared entry-clear
// rule, so the spawn itself is solved here instead: the nearest point
// to the door that is clear of every obstacle and reachable from the
// threshold without crossing one, preferring a point that can also
// reach the room's action spot. The door stays where it was; the
// player simply steps in beside the table, not inside it.
//
// The arena concourse is the second lesson (owner 2026-12-28):
// counters stood on the door wall, so the nearest reachable cell
// was the slot between the centre counter and the door — clear by
// 3 cm, planters at both shoulders, "blocked right when i enter
// by a table" at Barclays and Ashe alike. Nearest-to-door is not
// inside the room. When the flood proves a path to the action
// spot, the spawn is the nearest reachable cell at least 2.6 m
// past the threshold: stepped in, facing the room, never wedged
// behind the furniture that guards the door.

export interface InteriorObstacle {
  u: number;
  v: number;
  r: number;
  hw?: number;
  hd?: number;
}

/** Player radius the interior collision solver uses. */
const PLAYER_R = 0.32;

/** Clearance from the nearest obstacle surface, minus the player. */
export function interiorClearance(
  u: number, v: number, obstacles: InteriorObstacle[],
): number {
  let best = Infinity;
  for (const o of obstacles) {
    const gap = o.hw && o.hd
      ? Math.max(Math.abs(u - o.u) - o.hw, Math.abs(v - o.v) - o.hd)
      : Math.hypot(u - o.u, v - o.v) - o.r;
    if (gap < best) best = gap;
  }
  return best - PLAYER_R;
}

export function findInteriorEntry(input: {
  w: number;
  d: number;
  obstacles: InteriorObstacle[];
  actionU?: number;
  actionV?: number;
}): { u: number; v: number } {
  const { w, d, obstacles } = input;
  const ideal = { u: 0, v: d / 2 - 1.35 };
  if (![w, d].every(Number.isFinite) || w < 2 || d < 2) return ideal;
  // Movement clamps: |u| <= w/2-0.7, v <= d/2-0.25 with the exit
  // trigger at v > d/2-0.48 near the door. Spawn inside the clamps
  // and clear of the trigger, so entering never instantly exits.
  const uMin = -w / 2 + 0.7;
  const uMax = w / 2 - 0.7;
  const vMin = -d / 2 + 0.7;
  const vMax = d / 2 - 0.9;
  if (uMax <= uMin || vMax <= vMin) return ideal;
  if (interiorClearance(ideal.u, ideal.v, obstacles) >= 0.25) return ideal;

  const cell = 0.3;
  const cols = Math.max(1, Math.floor((uMax - uMin) / cell) + 1);
  const rows = Math.max(1, Math.floor((vMax - vMin) / cell) + 1);
  const at = (i: number, j: number) => ({ u: uMin + i * cell, v: vMin + j * cell });
  const free = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const { u, v } = at(i, j);
      free[j * cols + i] = interiorClearance(u, v, obstacles) >= 0.02 ? 1 : 0;
    }
  }
  // Reachable from the threshold: seed the door row's free cells and
  // flood. A spawn the player cannot walk to from the door — or back
  // out of — is the trap this exists to prevent.
  const reached = new Uint8Array(cols * rows);
  const queue: number[] = [];
  const doorRow = rows - 1;
  for (let i = 0; i < cols; i++) {
    const { u } = at(i, doorRow);
    if (Math.abs(u) <= 1.8 && free[doorRow * cols + i]) {
      reached[doorRow * cols + i] = 1;
      queue.push(doorRow * cols + i);
    }
  }
  // The threshold itself may be furnished: seed the nearest free cells
  // to the ideal spawn as well, so a table across the door still
  // yields the clear ground beside it rather than no answer.
  if (!queue.length) {
    let bestDist = Infinity;
    let bestCell = -1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (!free[j * cols + i]) continue;
        const { u, v } = at(i, j);
        const dist = Math.hypot(u - ideal.u, v - ideal.v);
        if (dist < bestDist) { bestDist = dist; bestCell = j * cols + i; }
      }
    }
    if (bestCell >= 0) { reached[bestCell] = 1; queue.push(bestCell); }
  }
  const flood = (seen: Uint8Array, seeds: number[]) => {
    const q = [...seeds];
    for (const index of q) seen[index] = 1;
    for (let head = 0; head < q.length; head++) {
      const index = q[head] as number;
      const i = index % cols;
      const j = Math.floor(index / cols);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
        const next = nj * cols + ni;
        if (!free[next] || seen[next]) continue;
        seen[next] = 1;
        q.push(next);
      }
    }
    return seen;
  };
  flood(reached, queue);
  // Prefer a spawn that can reach the room's action spot; fall back to
  // any reachable clear ground near the door.
  const actionU = input.actionU ?? 0;
  const actionV = input.actionV ?? 0;
  let best: { u: number; v: number } | null = null;
  let bestScore = Infinity;
  let fallback: { u: number; v: number } | null = null;
  let fallbackScore = Infinity;
  // The most open ground the threshold flood can reach. A sealed
  // pocket behind door furniture never gets near half a metre.
  let openGround = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const index = j * cols + i;
      if (!reached[index]) continue;
      const { u, v } = at(i, j);
      const clearance = interiorClearance(u, v, obstacles);
      if (clearance < 0.02) continue;
      if (clearance > openGround) openGround = clearance;
      // Near the door first, with a small reward for breathing room.
      const score = Math.hypot(u - ideal.u, v - ideal.v) - Math.min(clearance, 0.6) * 0.35;
      if (score < fallbackScore) { fallbackScore = score; fallback = { u, v }; }
      const nearAction = Math.hypot(u - actionU, v - actionV) < 2.6;
      // The action spot is usually deep in the room; a spawn that can
      // walk there shares the flood with cells near it. Approximate by
      // requiring the flood to reach the action neighbourhood at all,
      // checked once below — here, depth into the room is the proxy:
      // a reachable cell at least 2 m past the threshold proves a path.
      void nearAction;
      if (v <= d / 2 - 2.6 && score < bestScore) { bestScore = score; best = { u, v }; }
    }
  }
  // If the flood reaches the action neighbourhood, a spawn stepped
  // into the room can walk there too — and only that spawn is
  // inside: the nearest reachable cell to the door can be the slot
  // behind a door-wall counter (the arena trap above), reachable
  // and clear and still a wedge. Prefer the stepped-in cell;
  // fall back to plain reachable ground only when no cell that
  // deep is reachable (a counter across the room keeps the spawn
  // on the door side of it, as it should).
  let actionReached = false;
  for (let j = 0; j < rows && !actionReached; j++) {
    for (let i = 0; i < cols; i++) {
      if (!reached[j * cols + i]) continue;
      const { u, v } = at(i, j);
      if (Math.hypot(u - actionU, v - actionV) < 2.6) { actionReached = true; break; }
    }
  }
  if (actionReached && best) return best;
  if (!actionReached && openGround < 0.45) {
    // A sealed pocket: the threshold flood reaches no open ground
    // and cannot walk to the action spot — the arena slot, where
    // counter, planters and door wall closed every gap at player
    // width. Spawning there is the trap, however clear the cell.
    // Step through into the room proper instead: flood from the
    // action neighbourhood and take its nearest stepped-in cell
    // to the door. A room merely divided by a counter keeps its
    // door-side spawn above, because that side has open ground.
    const seeds: number[] = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (!free[j * cols + i]) continue;
        const { u, v } = at(i, j);
        if (Math.hypot(u - actionU, v - actionV) < 2.6)
          seeds.push(j * cols + i);
      }
    }
    if (seeds.length) {
      const roomSide = flood(new Uint8Array(cols * rows), seeds);
      let roomBest: { u: number; v: number } | null = null;
      let roomScore = Infinity;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          if (!roomSide[j * cols + i]) continue;
          const { u, v } = at(i, j);
          if (v > d / 2 - 2.6) continue;
          const clearance = interiorClearance(u, v, obstacles);
          if (clearance < 0.02) continue;
          const score = Math.hypot(u - ideal.u, v - ideal.v) -
            Math.min(clearance, 0.6) * 0.35;
          if (score < roomScore) { roomScore = score; roomBest = { u, v }; }
        }
      }
      if (roomBest) return roomBest;
    }
  }
  return best ?? fallback ?? ideal;
}
