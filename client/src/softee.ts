// The Mister Softee truck as a working vehicle: pure rules for when it
// can serve, where the line stands, and what a cone earns. The game
// owns the truck, the customers and the jingle; this module owns the
// arithmetic so it can be guarded offline.

export const SOFTEE_CONE_PRICE = 6;
/** Serving is a parked verb: rolling, even slowly, closes the window. */
export const SOFTEE_SERVE_MAX_SPEED = 0.6;
/** The line never grows past what one window can honestly feed. */
export const SOFTEE_QUEUE_MAX = 4;

export interface SofteeSale {
  price: number;
  tip: number;
  total: number;
  /** What they ordered, for the notice line. */
  order: string;
}

const ORDERS = [
  "a vanilla cone with sprinkles",
  "a chocolate twist",
  "a vanilla cup with a dip",
  "a chocolate shake",
  "a twist with rainbow sprinkles",
  "a vanilla cone, extra napkins",
] as const;

/** One sale from a seed in [0, 1): the cone is always $6, about a
 * third of the line tips $1-$3, and the order rotates like a menu. */
export function softeeSale(seed: number): SofteeSale {
  const s = Number.isFinite(seed) ? Math.abs(seed) % 1 : 0;
  const tip = s < 0.34 ? 1 + Math.floor(s * 9) % 3 : 0;
  const order = ORDERS[Math.floor(s * ORDERS.length) % ORDERS.length] as string;
  return { price: SOFTEE_CONE_PRICE, tip, total: SOFTEE_CONE_PRICE + tip, order };
}

/** The window opens only parked, claimed, and with the player actually
 * at the truck — in the cab or standing at the serving side. */
export function softeeCanServe(opts: {
  claimed: boolean;
  speed: number;
  playerAtTruck: boolean;
  indoors: boolean;
}): boolean {
  return opts.claimed && opts.playerAtTruck && !opts.indoors &&
    Math.abs(opts.speed) <= SOFTEE_SERVE_MAX_SPEED;
}

/** Queue spots in truck-local space: the serving window is on the +x
 * side at z=-0.4, so the line stands off that flank and tails back
 * toward the rear, never across the cab or into the street side. */
export function softeeQueueSpot(index: number): { side: number; along: number } {
  const i = Math.max(0, Math.min(SOFTEE_QUEUE_MAX - 1, Math.floor(index)));
  return { side: 2.05, along: -0.4 - i * 1.15 };
}

/** Seconds until the next customer joins, from a seed in [0, 1) and a
 * demand factor (plazas and busy corners feed the line faster). */
export function softeeNextCustomerDelay(seed: number, demand = 1): number {
  const s = Number.isFinite(seed) ? Math.abs(seed) % 1 : 0.5;
  const d = Math.max(0.45, Math.min(1.8, demand));
  return (3.2 + s * 4.2) / d;
}
