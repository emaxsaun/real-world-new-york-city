// The canvas camera's pointer bookkeeping, pure so the leak that killed
// one-finger rotation on a phone can be tested without a phone.
//
// 2026-12-17 report: twice, mobile only, after a lot of other testing
// and noticed while holding a trash can, one finger on the screen only
// zoomed in and out and free camera rotation was "done for". Held items
// never touch input (a mesh, a HUD line and two buttons), so the trash
// can was the moment it was noticed, not the cause. The cause was the
// one touch family with no watchdog: the joystick and held buttons
// already knew iOS can interrupt a touch without a pointerup and
// reconciled against pointer capture, but the canvas kept its pointer
// map forever. One interrupted canvas touch left a ghost finger in the
// map, and from then on every fresh single finger made the map size
// two — a pinch against a finger that was not there. Moving it changed
// the spread, so it zoomed; look was never armed again. That is the
// report exactly, and it needed a long session only because an
// interrupted touch is rare.
//
// Three independent reconciliations now, any one of which heals it:
//  - a primary pointerdown anywhere means the browser admits no other
//    active touch, so every remembered canvas pointer is a ghost;
//  - a move with no buttons down means the up was missed;
//  - a watchdog drops captured pointers the canvas no longer captures.
// Plus pointerup/cancel are heard on the window, not only the canvas,
// a pinch names its two fingers, a third finger changes nothing, and
// the finger a pinch leaves behind stays spent until it lifts.

export interface CameraPointer {
  id: number;
  x: number;
  y: number;
  /** True only when setPointerCapture actually succeeded, so the
   * watchdog never prunes a pointer capture never claimed. */
  captured: boolean;
}

export interface CameraTouchState {
  pointers: Map<number, CameraPointer>;
  lookId: number | null;
  pinch: { a: number; b: number; startDistance: number; startSpread: number } | null;
}

export type CameraTouchAction =
  | { kind: "look"; dx: number; dy: number }
  | { kind: "pinch"; startDistance: number; startSpread: number; spread: number }
  | null;

export function newCameraTouch(): CameraTouchState {
  return { pointers: new Map(), lookId: null, pinch: null };
}

export function resetCameraTouch(state: CameraTouchState): void {
  state.pointers.clear();
  state.lookId = null;
  state.pinch = null;
}

/** A primary pointer is, by definition, the first active one: whatever
 * the map still remembers when one arrives is not on the glass. */
export function cameraPrimaryDown(state: CameraTouchState): void {
  resetCameraTouch(state);
}

export function cameraPointerDown(
  state: CameraTouchState,
  pointer: CameraPointer,
  cameraDistance: number,
): void {
  state.pointers.delete(pointer.id);
  if (state.pointers.size >= 2) return; // a third finger changes nothing
  state.pointers.set(pointer.id, { ...pointer });
  if (state.pointers.size === 2) {
    const [a, b] = [...state.pointers.values()];
    state.pinch = a && b
      ? { a: a.id, b: b.id, startDistance: cameraDistance, startSpread: Math.hypot(a.x - b.x, a.y - b.y) }
      : null;
    state.lookId = null;
    return;
  }
  state.pinch = null;
  state.lookId = pointer.id;
}

export function cameraPointerEnd(state: CameraTouchState, id: number): void {
  if (!state.pointers.delete(id)) return;
  if (state.pinch && (state.pinch.a === id || state.pinch.b === id)) {
    state.pinch = null;
    state.lookId = null; // the leftover finger is spent until it lifts
  }
  if (state.lookId === id) state.lookId = null;
}

export function cameraPointerMove(
  state: CameraTouchState,
  id: number,
  x: number,
  y: number,
  buttons: number,
): CameraTouchAction {
  const pointer = state.pointers.get(id);
  if (!pointer) return null;
  if (buttons === 0) {
    // Moving with nothing down: the up happened somewhere we never heard.
    cameraPointerEnd(state, id);
    return null;
  }
  const dx = x - pointer.x;
  const dy = y - pointer.y;
  pointer.x = x;
  pointer.y = y;
  if (state.pinch && (state.pinch.a === id || state.pinch.b === id)) {
    const a = state.pointers.get(state.pinch.a);
    const b = state.pointers.get(state.pinch.b);
    if (!a || !b) { state.pinch = null; return null; }
    return {
      kind: "pinch",
      startDistance: state.pinch.startDistance,
      startSpread: state.pinch.startSpread,
      spread: Math.hypot(a.x - b.x, a.y - b.y),
    };
  }
  if (state.lookId !== id) return null;
  return { kind: "look", dx, dy };
}

/** Drop captured pointers the canvas no longer captures — the same
 * watchdog the joystick and pedals already had. Returns how many. */
export function cameraWatchdog(
  state: CameraTouchState,
  hasCapture: (id: number) => boolean,
): number {
  let dropped = 0;
  for (const pointer of [...state.pointers.values()]) {
    if (pointer.captured && !hasCapture(pointer.id)) {
      cameraPointerEnd(state, pointer.id);
      dropped++;
    }
  }
  return dropped;
}
