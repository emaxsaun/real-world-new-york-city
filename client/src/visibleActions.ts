// No bubble-only actions. A service used to be a sentence and a score:
// "Sit quietly a while" in a church left the player standing in the
// aisle while a bubble claimed otherwise (2026-12-21). Every interior
// service, shift and counter purchase now stages the body where the
// thing happens and plays it — seated in the pew with bowed head,
// reading in the stacks, training on the gym floor, loading the
// laundry machines, talking to the person who runs the place. The
// bubble stays; it just stops being the whole event.

export type VisibleAction =
  | "quiet"   // seated, head bowed, hands together
  | "read"    // seated with a book, pages turning
  | "rest"    // seated, reclined, breathing slow
  | "groom"   // seated while someone works: hair, nails, ink, teeth
  | "treat"   // seated, arm out, being patched up
  | "train"   // squats and curls on the floor
  | "play"    // machines, pool, bowling, a class
  | "sing"    // microphone up, room applauding mostly
  | "wash"    // loading and folding at the machines
  | "work"    // behind the counter rhythm: scan, wipe, turn
  | "counter" // lean in, card tapped, receipt taken
  | "browse"  // shelves and racks, reaching and weighing
  | "talk"    // facing a person, hands in the conversation
  | "look"    // slow pan of head and shoulders, taking it in
  | "tip"     // bend to the case, bill dropped, hand raised back
  | "pet"     // down at dog height, hand working the ears
  | "offer"   // arm out with what you are giving, a small nod
  | "scatter" // crumbs swept out in an arc for the pigeons
  | "scrape"  // each shoe dragged on the curb in turn, poop fading
  | "drink";  // bent over a Parks fountain, hand on the button, mouth to the bubbler

/** Seated actions need a real seat; without one they fall back to
 * looking, never to sitting on air. */
export const SEATED_ACTIONS: ReadonlySet<VisibleAction> =
  new Set(["quiet", "read", "rest", "groom", "treat"]);

export const ACTION_SECONDS: Record<VisibleAction, number> = {
  quiet: 9, read: 8, rest: 8, groom: 6, treat: 6, train: 7, play: 6,
  sing: 6, wash: 6, work: 7, counter: 3.2, browse: 5, talk: 5, look: 5,
  tip: 2.8, pet: 4.6, offer: 2.8, scatter: 3.2, scrape: 3.4, drink: 3.6,
};

/** How a place's service is staged, from its kind and the label the
 * button actually carried. Label first where it names the verb, kind
 * as the floor, and looking around as the honest last resort. */
export function serviceStaging(kind: string, label = ""): VisibleAction {
  const l = label.toLowerCase();
  if (/sit quietly|pay your respects/.test(l)) return "quiet";
  if (/read|learn|lesson|browse the shelves/.test(l) && !/browse/.test(l)) return "read";
  if (/rest|sleep|take the heat/.test(l)) return "rest";
  if (/haircut|manicure|beauty|massage|inked|dentist|eyes checked|sorted/.test(l)) return "groom";
  if (/patched|treated|triage|checked out/.test(l)) return "treat";
  if (/train|class|get in and move|laps/.test(l)) return "train";
  if (/bowl|pool|machines|play/.test(l)) return "play";
  if (/sing/.test(l)) return "sing";
  if (/wash and fold/.test(l)) return "wash";
  if (/loading dock|exam rooms|animals|storage unit|shift/.test(l)) return "work";
  if (/browse|try things|shopping|plan the room|walk the showroom|watch the floor/.test(l)) return "browse";
  if (/talk|ask|join what|meeting|shop with/.test(l)) return "talk";
  if (/look|take it in|take in|watch|check the|desks/.test(l)) return "look";
  if (/mail|print|book|paperwork|report|calendar|window|counter|booth|repair|fixed|withdraw|order|desk and get/.test(l)) return "counter";
  switch (kind) {
    case "place_of_worship": case "church": case "funeral": return "quiet";
    case "library": case "school": case "college": case "university": return "read";
    case "hotel": case "hostel": return "rest";
    case "hairdresser": case "nail_salon": case "beauty_salon":
    case "massage": case "spa": case "dentist": case "optician": return "groom";
    case "hospital": case "clinic": case "doctors": return "treat";
    case "gym": case "fitness_centre": case "sports_centre": return "train";
    case "laundry": case "dry_cleaning": return "wash";
    case "museum": case "gallery": case "grand-central": case "penn":
    case "msg": case "empire": case "amnh": case "hayden": return "look";
    case "bank": case "atm": case "post_office": case "pharmacy":
    case "chemist": return "counter";
    default: return "talk";
  }
}
