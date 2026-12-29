// Say hi checks: the one friendly verb, in the card and on
// key 1, with both halves — bubble dialogue and bodies answering
// in kind — and with stakes: declines, warnings, and a shove or
// swing only after pestering past a warning (2026-12-28 owner
// verdicts: the SAY HI/SHAKE/HUG HUD row mucked up the mobile
// UI and shake/hug added little, so both are gone; say hi stays
// and not everyone is okay with it). Pure logic first, then
// shipped wiring.
import { readFileSync } from "node:fs";
import {
  FRIENDLY_SHOW_RANGE, friendlyDecision, friendlyDialogue,
  friendlyDuration, friendlyPose, warmthFromSeed,
  type FriendlyInput,
} from "../client/src/friendly";

let checks = 0;
function check(name: string, condition: boolean) {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}

const base: FriendlyInput = {
  venue: "pedestrian", wanted: 0, affinity: 0,
  visits: 0, hostile: false, fleeing: false, down: false,
  busy: false, warmth: 0.5, repeat: false,
  pesters: 0, warned: false, hour: 10, escalation: "attack",
};
const decide = (over: Partial<FriendlyInput>) =>
  friendlyDecision({ ...base, ...over });

// --- Decisions: the city answers in kind ---------------------------
check("say hi accepted for an ordinary pedestrian",
  decide({}).outcome === "accept" && decide({}).reason === "warm");
check("say hi accepted across venues",
  (["staff", "performer", "vendor", "neighbor", "worksite",
    "ballplayer", "busstop", "customer"] as const)
    .every((venue) => decide({ venue }).outcome === "accept"));
check("a wanted star blocks friendly outright, no swing instead",
  decide({ wanted: 1, affinity: 8 }).outcome === "blocked" &&
  decide({ wanted: 1 }).reason === "wanted" &&
  decide({ wanted: 1, pesters: 3, warned: true }).outcome === "blocked" &&
  decide({ wanted: 1 }).affinity === 0 && decide({ wanted: 1 }).score === 0);
check("heat below a star: wary nod, pestering it warns",
  decide({ wanted: 0.5 }).outcome === "accept" &&
  decide({ wanted: 0.5 }).reason === "wary" &&
  decide({ wanted: 0.5, pesters: 1 }).outcome === "warn");
check("hostile, fleeing and down block friendly",
  decide({ hostile: true }).reason === "hostile" &&
  decide({ fleeing: true }).reason === "fleeing" &&
  decide({ down: true }).reason === "down" &&
  decide({ hostile: true }).outcome === "blocked");
check("a grudge declines cold, warns when pestered",
  decide({ affinity: -4 }).outcome === "decline" &&
  decide({ affinity: -4 }).reason === "grudge" &&
  decide({ affinity: -4, pesters: 1 }).outcome === "warn" &&
  decide({ affinity: -2 }).outcome === "accept");
check("busy people nod, they do not stop",
  decide({ busy: true, venue: "performer" }).reason === "busy-nod" &&
  decide({ busy: true, venue: "staff" }).outcome === "accept");
check("rewards never farm on repeat",
  decide({}).affinity === 0.5 && decide({}).score === 5 &&
  decide({ repeat: true }).score === 0 &&
  decide({ repeat: true }).outcome === "accept");
check("a wave carries 4.6 m, the card's reach",
  FRIENDLY_SHOW_RANGE === 4.6);
check("warmth is stable per person and spreads 0..1",
  warmthFromSeed(42) === warmthFromSeed(42) &&
  [1, 7, 99, 12345].every((s) => warmthFromSeed(s) >= 0 && warmthFromSeed(s) < 1));

// --- Stakes: decline, warn, shove, swing — fairly ------------------
check("a first hello never gets physical, whoever they are",
  [0, 0.03, 0.1, 0.2, 0.5, 0.95].every((warmth) =>
    (["pedestrian", "busstop", "customer", "neighbor",
      "ballplayer"] as const).every((venue) =>
      ![10, 23, 2].some((hour) => {
        const d = decide({ warmth, venue, hour });
        return d.outcome === "shove" || d.outcome === "attack";
      }))));
check("some strangers decline, a touchy few warn cold",
  decide({ warmth: 0.1 }).outcome === "decline" &&
  decide({ warmth: 0.1 }).reason === "not-in-mood" &&
  decide({ warmth: 0.03 }).outcome === "warn" &&
  decide({ warmth: 0.2 }).outcome === "accept" &&
  decide({ warmth: 0.2 }).reason === "cool");
check("late night widens the touchy minority",
  decide({ warmth: 0.1, hour: 23 }).outcome === "warn" &&
  decide({ warmth: 0.2, hour: 2 }).outcome === "decline" &&
  decide({ warmth: 0.2, hour: 10 }).outcome === "accept");
check("staff, sellers, performers never warn cold or turn physical",
  (["staff", "vendor", "performer", "worksite"] as const).every((venue) =>
    decide({ venue, warmth: 0.01, escalation: "none" }).outcome === "accept" &&
    decide({ venue, warmth: 0.01, escalation: "attack",
      pesters: 3, warned: true }).outcome === "warn"));
check("pestering earns the warning before any hands",
  decide({ pesters: 1 }).outcome === "accept" &&
  decide({ pesters: 2 }).outcome === "warn" &&
  decide({ pesters: 2 }).reason === "pestered" &&
  decide({ pesters: 2, venue: "performer", escalation: "none" })
    .outcome === "warn");
check("pestering past a warning shoves, the worst of it swings",
  decide({ pesters: 1, warned: true }).outcome === "shove" &&
  decide({ pesters: 1, warned: true, warmth: 0.03 }).outcome === "attack" &&
  decide({ pesters: 1, warned: true, hour: 23 }).outcome === "attack" &&
  decide({ pesters: 3, warned: true }).outcome === "attack" &&
  decide({ pesters: 2, warned: true, affinity: -4 }).outcome === "attack");
check("a shove-only family caps at the shove",
  decide({ pesters: 3, warned: true, escalation: "shove" })
    .outcome === "shove" &&
  decide({ pesters: 3, warned: true, venue: "neighbor",
    escalation: "shove" }).outcome === "shove" &&
  decide({ pesters: 3, warned: true, escalation: "none" })
    .outcome === "warn");
check("regulars never turn, however often you say hi",
  decide({ affinity: 3, pesters: 4, warned: true }).outcome === "accept" &&
  decide({ visits: 4, warmth: 0.01, hour: 23 }).outcome === "accept" &&
  decide({ affinity: 2, warmth: 0.01 }).outcome === "accept");
check("bothering is remembered in the same ledger",
  decide({ pesters: 2 }).affinity < 0 &&
  decide({ pesters: 1, warned: true }).affinity === -1.5 &&
  decide({ pesters: 3, warned: true }).affinity === -2.5 &&
  decide({ warmth: 0.03 }).affinity < 0);

// --- Dialogue: both lines, venue-appropriate -----------------------
const talk = (over: Partial<Parameters<typeof friendlyDialogue>[0]>) =>
  friendlyDialogue({
    venue: "pedestrian", outcome: "accept", reason: "warm",
    playerName: "Fred", npcName: "Maya", venueName: null, hour: 10,
    affinity: 0, visits: 0, seed: 5, repeat: false, ...over,
  });
check("dialogue always carries both sides",
  [talk({}), talk({ outcome: "decline", reason: "not-in-mood" }),
   talk({ outcome: "warn", reason: "warning" }),
   talk({ outcome: "shove", reason: "pestered" }),
   talk({ outcome: "attack", reason: "pestered" }),
   talk({ outcome: "blocked", reason: "wanted" }),
  ].every((d) => d.player.length > 0 && d.npc.length > 0));
check("Fred introduces himself to strangers by his current name",
  talk({}).player.includes("Fred") &&
  talk({ playerName: "Sam" }).player.includes("Sam"));
check("regulars get their name back",
  talk({ visits: 2 }).npc.includes("Fred") ||
  talk({ visits: 2, seed: 6 }).npc.includes("Fred"));
check("staff answer like staff, performers like performers",
  /do for you|Come on in|friendly face|usual/.test(
    talk({ venue: "staff", npcName: null }).npc) &&
  /stopping|Requests|Stick around/.test(
    talk({ venue: "performer", npcName: null }).npc));
check("a warning reads as a warning, staff warn like staff",
  /Back off|Don't|done here/.test(
    talk({ outcome: "warn", reason: "warning" }).npc) &&
  /step back|Back up/.test(
    talk({ venue: "staff", outcome: "warn", reason: "pestered" }).npc));
check("shove and swing lines name the ignored warning",
  /told you|face|warning/.test(
    talk({ outcome: "shove", reason: "pestered" }).npc) &&
  /That's it|asked for it|back off/.test(
    talk({ outcome: "attack", reason: "pestered" }).npc));
check("wanted refusal names the police",
  /police|posters|keep/i.test(talk({ outcome: "blocked", reason: "wanted" }).npc));
check("repeat greeting knows it is a repeat",
  /Again|just did|Twice/.test(talk({ repeat: true }).npc));

// --- Poses: bodies doing it ----------------------------------------
const mid = (outcome: Parameters<typeof friendlyPose>[0],
    role: "npc" | "player" = "npc", t = 0.9) =>
  friendlyPose(outcome, 0.5, t, role);
check("wave: right arm up and oscillating",
  mid("accept").shoulderR < -2 &&
  Math.abs(mid("accept", "npc", 0.9).rollR -
    mid("accept", "npc", 1.2).rollR) > 0.1);
check("decline and warning: palms up, head shaking, leaning back",
  mid("decline").shoulderL < -0.6 && mid("decline").lean < 0 &&
  mid("warn").shoulderL < mid("decline").shoulderL &&
  Math.abs(mid("warn", "npc", 0.9).headYaw -
    mid("warn", "npc", 1.15).headYaw) > 0.1);
check("shove: both hands thrust through; Fred recoils, not shoves",
  friendlyPose("shove", 0.4, 0.5).shoulderL < -1.3 &&
  friendlyPose("shove", 0.4, 0.5).shoulderR < -1.3 &&
  friendlyPose("shove", 0.4, 0.5).lean > 0.1 &&
  mid("shove", "player").lean < 0 &&
  mid("attack", "player").lean < 0);
check("swing: windup high, then across",
  friendlyPose("attack", 0.3, 0.45).shoulderR < -2 &&
  friendlyPose("attack", 0.65, 0.9).shoulderR >
    friendlyPose("attack", 0.3, 0.45).shoulderR + 1);
check("poses start and end near neutral, never pop",
  (["accept", "decline", "warn", "shove", "attack", "blocked"] as const)
    .every((outcome) => {
      const start = friendlyPose(outcome, 0, 0);
      const end = friendlyPose(outcome, 1, 3);
      return Math.abs(start.shoulderR) < 0.2 &&
        Math.abs(end.shoulderR) < 0.2;
    }));
check("durations: the wave lingers, the shove is quick",
  friendlyDuration("accept") > friendlyDuration("shove") &&
  friendlyDuration("warn") > friendlyDuration("blocked"));

// --- Wiring ---------------------------------------------------------
const game = readFileSync("client/src/game.ts", "utf8");
const app = readFileSync("client/src/App.tsx", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  scripts: Record<string, string>;
};
check("game wires decision, dialogue and pose together",
  game.includes("friendlyDecision({") &&
  game.includes("friendlyDialogue({") &&
  game.includes("friendlyPose(") &&
  game.includes("startFriendlyReaction"));
check("no HUD row: no friendly buttons above PUNCH/KICK",
  !app.includes("hud.friendly") &&
  !app.includes(">SAY HI<") && !app.includes(">SHAKE<") &&
  !app.includes(">HUG<") &&
  !game.includes("friendly: { name: string"));
check("shake and hug actions are gone everywhere",
  !game.includes("friendly:handshake") && !game.includes("friendly:hug") &&
  !game.includes('"Digit2"') && !game.includes('"Digit3"') &&
  !app.includes("Shake hands with") && !app.includes("Hug ${"));
check("card carries SAY HI by name, and only SAY HI",
  game.includes("friendly:hi") &&
  game.includes("Say hi to ${target.label}") &&
  game.includes("friendlyCardActions"));
check("keyboard 1 beside J/K",
  game.includes('"Digit1"') && game.includes("doFriendly()"));
check("pestering memory and the warning gate the physical answers",
  game.includes("friendlyRecent") && game.includes("warned:") &&
  game.includes("pendingHostile") &&
  game.includes("escalation: target.escalation"));
check("families cap escalation: staff verbal, neighbor shove, ped swing",
  game.includes('escalation: q.staff ? "none" : "attack"') &&
  game.includes('escalation: "shove"') &&
  game.includes("ped.hostileT = 10"));
check("guide explains say hi, the card, and the stakes",
  app.includes("their card offers Say hi by name (key 1") &&
  app.includes("pestering someone who warned you can earn a shove") &&
  app.includes("You are Fred"));
check("pedestrians pause and answer; avoidance yields to a greeting",
  game.includes("ped.friendly = { outcome, t: 0, dur }") &&
  game.includes("!ped.friendly && awayD < 1.8"));
check("test script runs the friendly suite and the audit gate",
  pkg.scripts.test?.includes("friendly.check") === true &&
  pkg.scripts.check?.includes("tools/audit-city.ts --check") === true);

console.log(`friendly: ${checks} checks passed`);
