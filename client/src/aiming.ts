// Where a throw or a shot goes. A throw leaves along the
// character's facing — the body is the aim, and movement already
// turns it toward the stick within a tenth of a second, so facing
// is the player's intent made visible. The camera does not get a
// vote: orbiting it around to the character's face used to dictate
// the throw, snapping the body 180° and sending the poop backwards
// from where the character stood facing (2026-12-21, on the train:
// "throw direction camera dictates backwards poop, should
// character facing/aim intent"). viewYaw is the yaw from the player
// to the camera, so the camera looks the opposite way; that read
// survives only for picking the hoop the player is looking at.

export interface Aim { x: number; z: number }

/** The way the character faces: forward is (sin, cos), the same
 * convention movement, seats and vehicles already share. */
export function facingAim(facing: number): Aim {
  return { x: Math.sin(facing), z: Math.cos(facing) };
}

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
