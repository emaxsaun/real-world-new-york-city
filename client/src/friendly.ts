// Say hi: the one friendly verb, with stakes. It began as say
// hi / shake hands / hug beside PUNCH and KICK (2026-12-18 iPad
// feedback), but the owner playtest of 2026-12-28 found the
// three-button HUD row mucked up the UI, especially on mobile,
// and that nobody mid-session stops to decide to hug someone.
// So the row and the shake/hug actions are gone; SAY HI lives
// in the person's card menu and on keyboard 1. And not everyone
// is okay with it: some decline, a touchy minority warn you
// off, and pestering someone who warned you can earn a shove
// or a swing. Both halves always play: a word bubble with both
// lines AND the bodies — Fred waves, and the New Yorker waves
// back, declines palms-up, warns, shoves or comes at him.
// Nothing here is bubble-only and nothing is animation-only.
//
// This module is the pure half: who answers how, what they say,
// and how the arms move. game.ts owns finding the person,
// staging the bodies, the knockback, the hostile chase and
// remembering it. The mood system stays underneath for NPC
// stories later: venue, busy-ness, affinity, visits, repeat
// greetings, per-person warmth, the hour, heat and the law all
// shape the answer.
//
// Fairness rules, so aggression is never a random tax:
// - A first ordinary greeting never gets physical. The worst a
//   stranger does cold is decline or warn, in words and body
//   language you can read.
// - Physical answers need a warning first and pestering after
//   it (or a grudge you earned, pestered again). Regulars who
//   like you never turn.
// - Friendly contexts never turn physical over a greeting:
//   staff, sellers, performers and worksite crews warn or
//   decline verbally. Only street contexts — pedestrians, the
//   bus-stop line, customers, ballplayers, neighbors — can
//   shove, and only some families can chase and swing; game.ts
//   caps each person at what their family can actually do.
// - Being attacked never earns Fred heat. Fighting back is a
//   street fight like any other and draws heat the same way;
//   walking away ends it.

/** Where the person stands in the city's life. The venue decides
 * how they answer: a performer pauses a set differently from a
 * cashier behind a counter or a neighbor on the stoop. */
export type FriendlyVenue =
  | "pedestrian" | "staff" | "customer" | "performer" | "vendor"
  | "worksite" | "neighbor" | "ballplayer" | "busstop";

export type FriendlyOutcome =
  | "accept" | "decline" | "warn" | "shove" | "attack" | "blocked";

export type FriendlyReason =
  | "warm" | "wary" | "cool" | "busy-nod" | "not-in-mood"
  | "warning" | "pestered" | "grudge"
  | "wanted" | "hostile" | "fleeing" | "down";

/** The most physical this person can get over a greeting, as
 * game.ts knows their family: verbal only, one shove, or a
 * chase-and-swing hostile turn. */
export type FriendlyEscalation = "none" | "shove" | "attack";

export interface FriendlyDecision {
  outcome: FriendlyOutcome;
  reason: FriendlyReason;
  /** Memory affinity change: positive on an accepted greeting,
   * negative when you bother someone past their answer. */
  affinity: number;
  score: number;
  goodwill: number;
}

export interface FriendlyInput {
  venue: FriendlyVenue;
  /** Fractional wanted level: heat below 1, stars at and above. */
  wanted: number;
  /** What the city remembers of you with this person, -12..12. */
  affinity: number;
  visits: number;
  hostile: boolean;
  fleeing: boolean;
  down: boolean;
  /** Mid-set, slammed register, at bat: a nod, not a stop. */
  busy: boolean;
  /** This person's own warmth, 0..1, stable per person. Low
   * warmth is the touchy minority, the same people every time. */
  warmth: number;
  /** Greeted this same person moments ago: still friendly, no farm. */
  repeat: boolean;
  /** Recent greetings to this same person before this one, inside
   * the pestering window. 0 is a first hello. */
  pesters: number;
  /** They already warned you off inside that window. */
  warned: boolean;
  /** Scene hour 0..24. Late night lowers everyone's patience. */
  hour: number;
  escalation: FriendlyEscalation;
}

/** Seconds the greeting plays, both bodies on the same clock. */
export const friendlyDuration = (outcome: FriendlyOutcome): number =>
  outcome === "accept" ? 1.7
    : outcome === "warn" ? 1.6
      : outcome === "decline" ? 1.5
        : outcome === "attack" ? 1.5
          : outcome === "shove" ? 1.3 : 1.4;

/** How far a wave carries: the card offers SAY HI, and key 1
 * answers, inside this reach of a person. */
export const FRIENDLY_SHOW_RANGE = 4.6;

/** Stable per-person warmth from any seed the family already has. */
export const warmthFromSeed = (seed: number): number => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Venues where a greeting is part of the job or the set: they
 * warn or decline, they never shove a greeter. */
const VERBAL_ONLY: ReadonlySet<FriendlyVenue> =
  new Set(["staff", "vendor", "performer", "worksite"]);

export function friendlyDecision(input: FriendlyInput): FriendlyDecision {
  const no = (outcome: FriendlyOutcome, reason: FriendlyReason,
    affinity = 0): FriendlyDecision =>
    ({ outcome, reason, affinity, score: 0, goodwill: 0 });
  const yes = (reason: FriendlyReason): FriendlyDecision =>
    input.repeat
      ? { outcome: "accept", reason, affinity: 0, score: 0, goodwill: 0 }
      : { outcome: "accept", reason, affinity: 0.5, score: 5, goodwill: 1 };

  // A body on the ground, a fight, a flight: not a greeting mood.
  if (input.down) return no("blocked", "down");
  if (input.hostile) return no("blocked", "hostile");
  if (input.fleeing) return no("blocked", "fleeing");
  // The law is the law: at a star nobody greets the wanted man,
  // and being friendly never buys heat down. The police are the
  // consequence there, not a bystander's swing.
  if (input.wanted >= 1) return no("blocked", "wanted");

  const regular = input.affinity >= 1.5 || input.visits >= 3;
  const grudge = input.affinity <= -3;
  const night = input.hour >= 23 || input.hour < 5;
  const canShove = input.escalation !== "none" &&
    !VERBAL_ONLY.has(input.venue);
  const canAttack = input.escalation === "attack" &&
    !VERBAL_ONLY.has(input.venue);
  // A swing needs the worst of it: a grudge, the small hours, a
  // truly touchy temper, or pestering well past the warning.
  const swingWorthy = grudge || night || input.warmth < 0.05 ||
    input.pesters >= 3;

  // Warned, and you came back anyway: the warning was the fair
  // chance. Regulars never get here — they never warn you.
  if (input.warned && input.pesters >= 1 && !regular) {
    if (canAttack && swingWorthy) return no("attack", "pestered", -2.5);
    if (canShove) return no("shove", "pestered", -1.5);
    return no("warn", "pestered", -0.5);
  }
  // Pestering without a warning yet earns the warning, whoever
  // they are — the third hello in a minute is not friendliness.
  if (input.pesters >= 2 && !regular)
    return no("warn", "pestered", -0.5);
  // They remember what you did to them. Once is a cold decline;
  // again is the warning before hands.
  if (grudge)
    return input.pesters >= 1
      ? no("warn", "grudge", -0.5)
      : no("decline", "grudge");
  // Heat below a star: a wary nod from a distance, nothing
  // warmer — and leaning on that nod earns a warning.
  if (input.wanted >= 0.35)
    return input.pesters >= 1 && !regular
      ? no("warn", "warning", -0.5)
      : yes("wary");
  if (input.busy) return yes("busy-nod");

  // A first hello to a stranger on the street: most answer, some
  // are not in the mood, a touchy few warn you off cold — wider
  // at night, when a stranger's hello reads differently. Staff,
  // performers and neighbors at their post do not warn cold.
  const street = input.venue === "pedestrian" ||
    input.venue === "busstop" || input.venue === "customer";
  if (street && !regular && input.affinity < 1) {
    if (input.warmth < (night ? 0.14 : 0.06))
      return no("warn", "warning", -0.25);
    if (input.warmth < (night ? 0.24 : 0.16))
      return no("decline", "not-in-mood");
  }
  // Cool is not a wall: a sour history, or one New Yorker in ten
  // who is simply not a greeter, answers short — but answers.
  const cool = input.affinity <= -1.5 ||
    ((input.venue === "pedestrian" || input.venue === "busstop") &&
      input.warmth < 0.26 && input.affinity < 1);
  return yes(cool ? "cool" : "warm");
}

export interface FriendlyDialogueInput {
  venue: FriendlyVenue;
  outcome: FriendlyOutcome;
  reason: FriendlyReason;
  playerName: string;
  /** Their name when the city knows it; null for a role label. */
  npcName: string | null;
  /** The shop, cart or corner, when there is one. */
  venueName: string | null;
  /** Scene hour 0..24, for a greeting that knows the time. */
  hour: number;
  affinity: number;
  visits: number;
  seed: number;
  repeat: boolean;
}

const pick = (seed: number, lines: string[]): string =>
  lines[Math.abs(Math.floor(seed)) % lines.length] as string;

const dayGreeting = (hour: number): string =>
  hour < 5 ? "Evening" : hour < 12 ? "Morning"
    : hour < 17 ? "Afternoon" : "Evening";

/** Both lines, always: what Fred says and what they answer. Short
 * enough to read at a glance over two moving bodies. A warning
 * reads as a warning — that is what makes the shove after it
 * fair. */
export function friendlyDialogue(
  input: FriendlyDialogueInput,
): { player: string; npc: string } {
  const { venue, outcome, reason, playerName, npcName } = input;
  const seed = input.seed * 7 + outcome.length * 17;
  const known = input.visits > 0 || input.affinity >= 1;
  const greet = dayGreeting(input.hour);

  if (outcome === "blocked") {
    const npc = reason === "wanted"
      ? pick(seed, [
          "Not with the police looking for you. Keep moving.",
          "Nope. I saw the posters. Keep walking.",
          "Hands where I can see them — and keep moving.",
        ])
      : reason === "hostile"
        ? pick(seed, ["Back off.", "You want some more? Come on, then."])
        : reason === "fleeing"
          ? pick(seed, ["Stay away from me!", "No — leave me alone!"])
          : "…";
    return { player: "Hi—", npc };
  }

  if (outcome === "warn") {
    const npc = venue === "staff" || venue === "vendor" ||
        venue === "worksite"
      ? pick(seed, [
          "I need you to step back now.",
          "That's enough. Back up, please.",
        ])
      : venue === "performer"
        ? "Hey. Not while I'm working — back up."
        : reason === "grudge"
          ? "I told you to keep walking. Last time."
          : pick(seed, [
              "Back off. I mean it.",
              "Don't. Walk away.",
              "We're done here. Move.",
            ]);
    return { player: "Hey—", npc };
  }

  if (outcome === "shove") {
    return {
      player: "Hey!",
      npc: pick(seed, [
        "I told you. Back off!",
        "Get outta my face!",
        "That's your warning and your shove. Go.",
      ]),
    };
  }

  if (outcome === "attack") {
    return {
      player: "Hey—!",
      npc: pick(seed, [
        "That's it!",
        "You asked for it!",
        "I said back off!",
      ]),
    };
  }

  if (outcome === "decline") {
    return {
      player: `${greet}!`,
      npc: reason === "grudge"
        ? "I remember you. Keep walking."
        : pick(seed, [
            "Not today.",
            "Headphones in, friend.",
            "Nope. Keep it moving.",
          ]),
    };
  }

  // Accepted. Fred introduces himself to strangers; regulars get
  // their name back.
  if (input.repeat) {
    return {
      player: "Hey again.",
      npc: pick(seed, [
        `Ha. Again, ${playerName}?`,
        "We just did this. Still good.",
        "Twice in one day. Lucky me.",
      ]),
    };
  }
  const player = known ? `${greet}!` : `${greet}! I'm ${playerName}.`;
  const npc = reason === "busy-nod"
    ? venue === "performer" ? "Hey — thanks for stopping."
      : "Hey! One sec, right with you."
    : reason === "wary"
      ? "…Hey. You good?"
      : reason === "cool"
        ? "Hey."
        : venue === "staff" || venue === "vendor" || venue === "worksite"
          ? pick(seed, [
              `${greet}! What can I do for you?`,
              known ? `Hey, ${playerName}. The usual?` : `${greet}! Come on in.`,
              `${greet}! Good to see a friendly face.`,
            ])
          : venue === "performer"
            ? pick(seed, [
                "Hey — thanks for stopping.",
                known ? `${playerName}! Stick around.` : "Hey! Requests after this one.",
              ])
            : venue === "neighbor"
              ? pick(seed, [
                  known ? `Hey, ${playerName}. Block's quiet today.` : `${greet}, neighbor.`,
                  "Hey. You live around here?",
                ])
              : venue === "ballplayer"
                ? pick(seed, ["Hey. Nice day for it.", "How's it going?"])
                : pick(seed, [
                    known ? `Hey, ${playerName}. Nice day for it.` : `${greet}! Nice day for it.`,
                    npcName && !known ? `${greet}! I'm ${npcName}.` : `${greet}!`,
                    "Hey! Beautiful out, right?",
                  ]);
  return { player, npc };
}

/** One pose for both bodies, in the crowd's own convention:
 * shoulder negative is arm forward/up, elbow positive is bend,
 * roll outward is negative on the left and positive on the right,
 * lean positive is toward each other. game.ts converts for the
 * player's joints and the group bodies' elbows. The role matters
 * when it turns physical: they shove or swing, Fred recoils —
 * he does not shove himself. */
export interface FriendlyPose {
  shoulderL: number; elbowL: number; rollL: number;
  shoulderR: number; elbowR: number; rollR: number;
  lean: number; headPitch: number; headYaw: number;
}

const NEUTRAL: FriendlyPose = {
  shoulderL: 0.04, elbowL: 0.3, rollL: -0.13,
  shoulderR: 0.04, elbowR: 0.3, rollR: 0.13,
  lean: 0, headPitch: 0, headYaw: 0,
};

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function friendlyPose(
  outcome: FriendlyOutcome, t01: number, elapsed: number,
  role: "npc" | "player" = "npc",
): FriendlyPose {
  const u = Math.min(1, Math.max(0, t01));
  // In fast, hold, out clean: no pose ever pops on or off.
  const env = smooth(0, 0.18, u) * (1 - smooth(0.78, 1, u));
  const mix = (target: Partial<FriendlyPose>): FriendlyPose => {
    const pose = { ...NEUTRAL };
    for (const key of Object.keys(target) as (keyof FriendlyPose)[]) {
      const value = target[key];
      if (value != null) pose[key] = NEUTRAL[key] + (value - NEUTRAL[key]) * env;
    }
    return pose;
  };

  if (outcome === "shove" || outcome === "attack") {
    if (role === "player") {
      // The recoil: guard up, leaning away, head turned from it.
      return mix({
        shoulderL: -1.05, elbowL: 1.25, rollL: -0.4,
        shoulderR: -1.05, elbowR: 1.25, rollR: 0.4,
        lean: -0.17, headPitch: -0.08, headYaw: 0.3,
      });
    }
    if (outcome === "shove") {
      // Both hands thrust out and through, then back to guard.
      const thrust = Math.sin(Math.min(1, u * 1.25) * Math.PI);
      return mix({
        shoulderL: -0.7 - 0.85 * thrust, elbowL: 0.7 - 0.62 * thrust,
        rollL: -0.18,
        shoulderR: -0.7 - 0.85 * thrust, elbowR: 0.7 - 0.62 * thrust,
        rollR: 0.18,
        lean: 0.05 + 0.15 * thrust, headPitch: 0.06, headYaw: 0,
      });
    }
    // The swing: windup high, then across. The chase and the
    // damage run on the shared melee clock in game.ts; this is
    // the readable first swing that starts it.
    const swing = smooth(0.35, 0.62, u);
    return mix({
      shoulderR: -2.55 + 1.85 * swing, elbowR: 1.15 - 0.9 * swing,
      rollR: 0.35 - 0.55 * swing,
      shoulderL: -0.85, elbowL: 1.3, rollL: -0.35,
      lean: 0.04 + 0.13 * swing, headPitch: 0.08,
      headYaw: -0.15 + 0.3 * swing,
    });
  }

  if (outcome !== "accept") {
    // Palms up, head shake, a step's worth of lean back. Blocked
    // reads strongest, a warning next, a polite decline softest.
    const guard = outcome === "blocked" ? 1
      : outcome === "warn" ? 0.8 : 0.55;
    return mix({
      shoulderL: -0.55 - 0.55 * guard, elbowL: 0.35 + 1.1 * guard,
      rollL: -0.3 - 0.3 * guard,
      shoulderR: -0.55 - 0.55 * guard, elbowR: 0.35 + 1.1 * guard,
      rollR: 0.3 + 0.3 * guard,
      lean: -0.03 - 0.09 * guard,
      headPitch: 0.04,
      headYaw: Math.sin(elapsed * (5 + 4 * guard)) * 0.26,
    });
  }
  // Right arm up and waving, a nod with it.
  return mix({
    shoulderR: -2.45, elbowR: 0.35,
    rollR: 0.45 + Math.sin(elapsed * 10) * 0.3,
    shoulderL: -0.15, elbowL: 0.45, rollL: -0.2,
    lean: 0.03,
    headPitch: 0.1 + Math.sin(elapsed * 5) * 0.05,
    headYaw: 0,
  });
}
