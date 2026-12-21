// Where a throw or a shot goes. viewYaw is the yaw from the player to
// the camera, so the camera looks the opposite way; movement already
// reads it this way, and a throw that read stale facing instead went
// wherever the player last walked, often straight at the camera.

export interface Aim { x: number; z: number }

export function cameraAim(viewYaw: number): Aim {
  return { x: -Math.sin(viewYaw), z: -Math.cos(viewYaw) };
}

export function aimYaw(aim: Aim): number {
  return Math.atan2(aim.x, aim.z);
}

/** The hoop the player is looking at, not merely the nearest one.
 * Nearest-first sent every shot from past half court behind the
 * player's back. Facing wins; distance only breaks a near tie, so a
 * player square to the court still gets the closer rim. */
export function pickHoop<T extends { u: number; v: number }>(
  hoops: T[], fromU: number, fromV: number, aim: Aim,
): T | undefined {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const hoop of hoops) {
    const dx = hoop.u - fromU, dz = hoop.v - fromV;
    const dist = Math.hypot(dx, dz) || 1;
    const facing = (dx * aim.x + dz * aim.z) / dist;
    const score = facing * 4 - Math.min(dist, 30) / 30;
    if (score > bestScore) { bestScore = score; best = hoop; }
  }
  return best;
}
