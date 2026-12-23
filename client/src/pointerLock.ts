/** Desktop pointer lock, opt-in and off by default (2026-12-21):
 * with capture turned on in Controls, click the city and the mouse
 * or trackpad is the camera, cursor hidden, the way a shooter does
 * it. Off — the default — a click never captures and the drag
 * camera is the camera. Esc is the
 * browser's own release — Chrome shows its banner the first time and
 * never delivers that Esc to the page, so Esc while captured frees
 * the cursor and Esc again, uncaptured, is the pause sheet.
 *
 * Only a plain click on the live city asks for it. A panel, the map,
 * the pause sheet or a text field up means the cursor belongs to the
 * UI: opening any of them releases the lock, and clicking the city
 * beside a desktop panel still just drags the camera, exactly as
 * before. Mobile never asks at all.
 *
 * Refusal is normal, not an error: an embedded pane may not allow
 * pointer lock, and Chrome refuses a recapture for about a second
 * after Esc. Either way the drag camera is still there under the same
 * click, and the next click can ask again.
 */

export interface PointerLockContext {
  started: boolean;
  mobile: boolean;
  /** A panel, the map or the pause sheet is up. */
  uiHeld: boolean;
  locked: boolean;
  pointerType: string;
  button: number;
  /** The player's own switch (City Guide, Controls): only an
   * explicit true asks for capture. Omitted or false — the default
   * for new and existing players who never flipped it — means the
   * drag camera always, no capture ever asked for. */
  enabled?: boolean;
}

export function pointerLockWanted(ctx: PointerLockContext): boolean {
  return ctx.enabled === true && ctx.started && !ctx.mobile && !ctx.uiHeld && !ctx.locked &&
    ctx.pointerType === "mouse" && ctx.button === 0;
}

/** One captured mouse move, in camera terms. The signs are the drag
 * camera's own — mouse right turns right, mouse down looks down — at
 * a shooter's sensitivity instead of a drag's, with each event
 * clamped so a trackpad flick or a driver hiccup cannot spin the
 * city in one frame. Pitch keeps the drag camera's exact limits. */

import { clampCameraPitch } from "./cameraStability";
export const LOCK_YAW_PER_PX = 0.0028;
export const LOCK_PITCH_PER_PX = 0.0024;
export const LOCK_MAX_EVENT_PX = 140;

export function pointerLockLook(
  camYaw: number, camPitch: number, movementX: number, movementY: number,
): { camYaw: number; camPitch: number } {
  const clamp = (v: number) =>
    Number.isFinite(v) ? Math.max(-LOCK_MAX_EVENT_PX, Math.min(LOCK_MAX_EVENT_PX, v)) : 0;
  return {
    camYaw: camYaw - clamp(movementX) * LOCK_YAW_PER_PX,
    // The drag camera's exact limits, look-up included: mouse up
    // tilts from the street to the rooftop, no level lock.
    camPitch: clampCameraPitch(camPitch + clamp(movementY) * LOCK_PITCH_PER_PX),
  };
}

/** Esc, one layer at a time (2026-12-21). Captured, Esc frees the
 * cursor and does nothing else — no pause sheet appearing under a
 * cursor the player only wanted back. Esc again, uncaptured, is the
 * old rule: resume the pause sheet, else close the panel, else
 * pause. Chrome usually swallows the captured Esc itself and just
 * releases the lock, but a browser or an embedded pane may deliver
 * that same keydown a breath after the release; an Esc landing
 * inside ESC_RELEASE_GRACE_MS of the cursor coming back is that
 * same press, not a second one, and is let go. The city map closes
 * itself, so it is not a layer here — unless the cursor is somehow
 * still captured, which outranks everything.
 *
 * The pill messages are a layer too (2026-12-21): "You found…",
 * "Nothing to pick up", dog poop in hand, any toast or reading card
 * the player did not ask for — Esc puts the message away instead of
 * pausing over it. It sits below the cursor, the map, the pause
 * sheet and any open panel (a message waiting behind a panel is
 * still waiting when the panel closes, and the next Esc takes it),
 * and above opening pause, which is what Esc does once nothing is
 * left to dismiss. */
export const ESC_RELEASE_GRACE_MS = 300;

export type EscapeDecision =
  | "release-cursor" | "swallow" | "resume" | "close-panel"
  | "dismiss-pill" | "pause" | "none";

export function escapeDecision(input: {
  locked: boolean;
  /** Milliseconds since the cursor was released, Infinity if never. */
  msSinceRelease: number;
  mapOpen: boolean;
  pauseOpen: boolean;
  panelOpen: boolean;
  /** A pill message, toast or reading card is up (or waiting behind
   * a panel) and can be put away by hand. */
  pillOpen?: boolean;
  started: boolean;
}): EscapeDecision {
  if (input.locked) return "release-cursor";
  if (input.msSinceRelease < ESC_RELEASE_GRACE_MS) return "swallow";
  if (input.mapOpen) return "none";
  if (input.pauseOpen) return "resume";
  if (input.panelOpen) return "close-panel";
  if (input.pillOpen) return "dismiss-pill";
  return input.started ? "pause" : "none";
}
