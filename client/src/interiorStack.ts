// Which interior rooms a transition may dispose.
//
// Some rooms are stacked on a parent the player returns to: a hotel's
// guest-room floor over its lobby (every commercial elevator), a kitchen
// behind its dining room. Going up hides the parent; it must never
// dispose it. enterInterior used to dispose whatever room was current
// unconditionally, so the elevator ride up destroyed the ground floor
// and the ride back down restored a disposed, scene-less group — the
// player standing in a black void at the Hyatt Regency Times Square
// (2026-12-19). Residential and office elevators rebuild each stage
// from scratch and were never affected; this rule covers every stack.

export interface InteriorNode<G> {
  group: G;
  parent?: InteriorNode<G>;
}

/** Every group in a stack, leaf first, each once. Cycle-safe: a parent
 * chain that somehow loops still terminates instead of hanging a frame. */
export function interiorChainGroups<G>(state: InteriorNode<G> | null | undefined): G[] {
  const groups: G[] = [];
  const seen = new Set<InteriorNode<G>>();
  for (let node = state ?? undefined; node && !seen.has(node); node = node.parent) {
    seen.add(node);
    if (!groups.includes(node.group)) groups.push(node.group);
  }
  return groups;
}

/** Groups entering `next` may dispose. When the new room is stacked on
 * the current one, the current room is the way back down: dispose
 * nothing and let the caller hide it. Any other entry replaces the
 * whole stack, ancestors included, so a hidden parent never leaks. */
export function replacedInteriorGroups<G>(
  current: InteriorNode<G> | null | undefined,
  nextParent: InteriorNode<G> | null | undefined,
): G[] {
  if (!current || nextParent === current) return [];
  return interiorChainGroups(current);
}
