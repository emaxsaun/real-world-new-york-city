// Work a venue would actually have. Every enterable place used to
// offer the same paid shift and the same delivery run, so Temple
// Beth-El was dispatching couriers and a hotel lobby was a pizza
// counter (2026-12-21). Deliveries now leave only from places orders
// really leave from — kitchens, counters, shops, pharmacies,
// laundries, post offices and docks. Shifts name the actual job:
// usher, bell desk, coat check, barback. Places nobody walks into
// and gets hired at offer volunteering where that is real (a food
// pantry, shelving, washing the rig) and nothing where it is not
// (a precinct, a courthouse, an ATM, a funeral home). Worship keeps
// sitting quietly, adds staying for the service, and never pays.

export interface VenueShift {
  label: string;
  paid: boolean;
  note: string;
}

export interface VenueWork {
  shift: VenueShift | null;
  delivery: boolean;
  /** A venue's own extra verb, beyond its service. */
  extra: "service" | null;
}

const paid = (label: string, note: string): VenueShift => ({ label, paid: true, note });
const volunteer = (label: string, note: string): VenueShift => ({ label, paid: false, note });

export function venueWork(kind: string, name = ""): VenueWork {
  const k = kind.toLowerCase();
  const n = name.toLowerCase();
  const is = (...kinds: string[]) => kinds.includes(k);

  // Worship first, by kind or by the name on the door: quiet, the
  // service, and the pantry — no wages, no courier dispatch.
  if (is("place_of_worship", "church", "mosque", "synagogue", "temple") ||
      /\b(temple|synagogue|mosque|masjid|cathedral|basilica|chapel|church|parish|shul|mandir|gurdwara)\b/.test(n)) {
    return {
      shift: volunteer("Volunteer — food pantry and chairs",
        "Chairs set, pantry boxes packed, names learned. Nobody here calls it a shift"),
      delivery: false, extra: "service",
    };
  }
  if (is("funeral") || /funeral/.test(n)) return { shift: null, delivery: false, extra: null };
  if (is("atm", "bank", "police", "courthouse", "embassy", "townhall", "casino", "gambling"))
    return { shift: null, delivery: false, extra: null };
  if (is("fire_station")) return {
    shift: volunteer("Help wash the rig", "Soap, ladders, and the crew inspecting your work like a probie"),
    delivery: false, extra: null };
  if (is("hotel", "hostel", "guest_house", "motel")) return {
    shift: paid("Work the bell desk", "Bags, cabs flagged, regulars greeted by name"),
    delivery: false, extra: null };
  if (is("hospital", "clinic", "doctors")) return {
    shift: paid("Work an orderly shift", "Wheelchairs, wards, and knowing which elevator is fast"),
    delivery: false, extra: null };
  if (is("pharmacy", "chemist")) return {
    shift: paid("Work the pharmacy counter", "Pickups, shelves, and the regulars' bags ready before they ask"),
    delivery: true, extra: null };
  if (is("theatre", "cinema", "arts_centre", "nightclub", "concert_hall")) return {
    shift: paid("Usher the house", "Flashlight, latecomers seated, house lights on your word"),
    delivery: false, extra: null };
  if (is("library")) return {
    shift: volunteer("Shelve the returns", "A cart of returns, the stacks quiet, everything back where the city left it"),
    delivery: false, extra: null };
  if (is("museum", "gallery", "amnh", "hayden", "aquarium", "zoo")) return {
    shift: paid("Work the coat check", "Tags, umbrellas, and one stroller nobody claims till close"),
    delivery: false, extra: null };
  if (is("school", "college", "university", "kindergarten")) return {
    shift: volunteer("Help in the library", "Reshelving, a reading group, and being called mister by mistake"),
    delivery: false, extra: null };
  if (is("community_centre", "social_centre", "social_facility", "public_building")) return {
    shift: volunteer("Volunteer at the front desk", "Sign-in sheets, coffee, and pointing the neighborhood the right way"),
    delivery: false, extra: null };
  if (is("gym", "fitness_centre", "sports_centre")) return {
    shift: paid("Work the desk and towels", "Check-ins, towels folded, racks re-racked"),
    delivery: false, extra: null };
  if (is("grand-central", "penn")) return {
    shift: paid("Work a concession stand", "Coffee at commuter speed, change without looking"),
    delivery: false, extra: null };
  if (is("msg")) return {
    shift: paid("Work a concession stand", "Hot dogs by the hundred, the roar through the wall"),
    delivery: false, extra: null };
  if (is("empire")) return {
    shift: paid("Work the elevator bank", "Doors, lines, and the same joke about the view, polished"),
    delivery: false, extra: null };
  if (is("post_office")) return {
    shift: paid("Sort the mail", "Bins by zip, parcels flying, the city in envelopes"),
    delivery: true, extra: null };
  if (is("warehouse", "storage", "construction")) return {
    shift: paid("Work the loading dock", "Pallets squared, forklift beeping, freight moving"),
    delivery: true, extra: null };
  if (is("laundry", "dry_cleaning")) return {
    shift: paid("Work the wash-and-fold", "Machines turning, shirts squared, regulars' bags by heart"),
    delivery: true, extra: null };
  if (is("restaurant", "fast_food")) return {
    shift: paid("Work a kitchen shift", "Tickets, plancha, and the dinner rush survived"),
    delivery: true, extra: null };
  if (is("cafe", "bakery", "deli", "ice_cream")) return {
    shift: paid("Work the counter", "Regulars' orders started before the door closes"),
    delivery: true, extra: null };
  if (is("bar", "pub")) return {
    shift: paid("Barback the night", "Ice, glassware, kegs, and the bartender never waiting"),
    delivery: false, extra: null };
  if (is("veterinary", "animal_boarding")) return {
    shift: volunteer("Help with the animals", "Fed, walked, and thanked in fur"),
    delivery: false, extra: null };
  if (is("parking_garage", "parking")) return {
    shift: paid("Work the garage booth", "Tickets, keys on the board, every regular's car known"),
    delivery: false, extra: null };
  if (is("car_repair", "car_wash", "bicycle", "repair", "tyres", "car_dealership", "fuel")) return {
    shift: paid("Help in the shop", "Tools handed before they're asked for, floor swept clean"),
    delivery: false, extra: null };
  if (is("hairdresser", "nail_salon", "beauty_salon", "massage", "spa", "dentist", "optician", "tattoo")) return {
    shift: paid("Work the front desk", "Appointments, towels, and the phone never ringing twice"),
    delivery: false, extra: null };
  if (is("office", "coworking", "internet_cafe")) return {
    shift: paid("Temp at a desk", "Inbox, copies, and a badge that says visitor"),
    delivery: false, extra: null };

  // Shops: orders really do go out the door, from florists to
  // supermarkets, and somebody stocks the shelves.
  if (/supermarket|convenience|greengrocer|butcher|seafood|florist|flowers|marketplace|organic|health_food|alcohol|wine|beverages|tobacco|cannabis|dispensary|clothes|shoes|fashion|boutique|department|mall|books|stationery|newsagent|gift|souvenir|toys|pet|hardware|furniture|electronics|computer|mobile_phone|jewelry|cosmetics|perfumery|bag|leather|sports|outdoor|music|video|general|variety|kiosk|second_hand|charity|pawnbroker|photo|copyshop|printing|ticket|travel/.test(k)) {
    return {
      shift: paid("Work the counter and shelves", "Register, stock, and the block coming through the door"),
      delivery: true, extra: null };
  }
  // Anything else with a counter can use a hand; nothing unknown
  // dispatches couriers on faith.
  return {
    shift: paid("Help out here", "Real work, at a real address"),
    delivery: false, extra: null };
}
