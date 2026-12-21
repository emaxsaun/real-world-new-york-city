// Sitting on a seat instead of in it. The body: hip line 0.96 m over
// the feet, pelvis reaching 0.165 below it, thigh 0.44, shin 0.42.
// The old pose dropped the root 0.40 m for every seat, which put the
// pelvis 12 cm inside a standard bench slab and sloped the thighs
// down through it, shins hanging disconnected in front.

export const HIP_HEIGHT = 0.96;
export const PELVIS_BELOW_HIP = 0.165;
export const THIGH = 0.44;
export const SHIN = 0.42;

export interface SeatPose {
  /** How far the root drops from standing. */
  drop: number;
  /** Forward shift so knees and shins clear the seat front edge. */
  forward: number;
  thigh: number;
  shin: number;
}

/** seatTop is metres over the floor the root stands on. A bench or
 * train seat is about 0.52; the pelvis rests on it with a little
 * squash, thighs near level, shins near vertical, feet at the floor. */
export function seatPose(seatTop = 0.52): SeatPose {
  const hips = seatTop + PELVIS_BELOW_HIP - 0.02;
  return {
    drop: Math.min(0.46, Math.max(0.04, HIP_HEIGHT - hips)),
    forward: 0.13,
    thigh: -1.45,
    shin: 1.42,
  };
}

/** Knee and ankle in seat space (forward, height over floor), for the
 * guards: the knee must clear a 0.62 m deep bench whose center the
 * sitter started on, and the ankle must land near the floor. */
export function seatedLeg(pose: SeatPose): { kneeF: number; kneeY: number; ankleF: number; ankleY: number; pelvisY: number } {
  const hipY = HIP_HEIGHT - pose.drop - 0.04;
  const thighAngle = -pose.thigh; // from straight down, toward forward
  const kneeF = pose.forward + Math.sin(thighAngle) * THIGH;
  const kneeY = hipY - Math.cos(thighAngle) * THIGH;
  const shinAngle = thighAngle - pose.shin;
  return {
    kneeF, kneeY,
    ankleF: kneeF + Math.sin(shinAngle) * SHIN,
    ankleY: kneeY - Math.cos(shinAngle) * SHIN,
    pelvisY: HIP_HEIGHT - pose.drop - PELVIS_BELOW_HIP,
  };
}

/** The Roosevelt Island Tram cabin, in its own metres: floor 3.3 m
 * wide and 10.4 long, benches along both glass walls, stanchions
 * down the centre line. The player used to be placed at the cabin's
 * centre — which is where the middle stanchion stands, so the ride
 * was a pole through the head (2026-12-21). One bench seat is the
 * player's, clear of every pole and every rider; standing is the
 * aisle beside a pole, not on it. Riders sit on the benches too:
 * the old spacing walked the seventh rider past the bench end and
 * into the end glass. */
export const TRAM_POLES = [-4, -2, 0, 2, 4];
export const TRAM_BENCH_HALF = 4.3;
export const TRAM_SEAT = { x: -1.24, z: 1.0 };
export const TRAM_AISLE = { x: 0.45, z: 1.0 };
export const TRAM_RIDERS: [number, number][] = [
  [-1.22, -3.5], [1.22, -2.7], [-1.22, -1.4], [1.22, -0.4],
  [1.22, 1.8], [-1.22, 3.2], [1.22, 3.8],
];
