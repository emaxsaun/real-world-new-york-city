// Facade materials from the city's own inspection filings.
//
// New York's Façade Inspection & Safety Program (FISP, Local Law 11)
// makes every building over six stories file an exterior-wall
// inspection every five years, and the DOB NOW: Safety filings record
// what the wall is actually made of — masonry, terra cotta, natural
// stone, concrete, stucco/EIFS, glass, metal — and how it is built:
// brick masonry, load-bearing masonry, cavity wall, curtain wall,
// metal & glass. That is the trait layer the old offices were missing
// (2026-12-23): PLUTO says a 1962 O4 office, FISP says whether its
// skin is a glass curtain or brick piers, and the two must never be
// dressed alike. The server joins the latest filing to each footprint
// by tax lot (BIN/BBL, address as fallback) and ships the recorded
// strings in the tile; this module turns them into the procedural
// style whose wall drawing, window size and bay width match — glass
// curtain at 94% window, punched stone at 46%, brick at 44% — with
// PLUTO class/year/height only breaking the ties the filing itself
// leaves (which brick, which glass, ribbon or punched concrete).
// No photograph is ever a skin; a filing that records only OTHER
// with nothing readable in its description returns null and the
// PLUTO/Commons/context layers decide exactly as before.

export interface FispFiling {
  /** Exterior wall material(s) as filed, e.g. "GLASS; METAL". */
  m: string;
  /** Exterior wall type(s) as filed, e.g. "CURTAIN WALL". */
  w?: string;
  /** Free-text "other" descriptions, when the filing used OTHER. */
  o?: string;
  /** FISP cycle of the filing the materials came from. */
  c?: number;
  /** Building Identification Number of the filing. */
  bin?: string;
}

export interface FacadeMaterialContext {
  /** PLUTO building class of the matched lot, when known. */
  cls?: string | null;
  year?: number | null;
  height: number;
  kind: string;
  /** The building's own seed, 0..1: which brick of its family. */
  r: number;
  /** Recorded wall colour when a source states one: the OSM
   * building:colour tag, a Commons/Wikidata colour, or a colour
   * word in the filing's own description. Colour is evidence and
   * outranks every era table below — ignoring 875 Third Avenue's
   * mapped black is how a black-glass tower was dressed light
   * reflective blue (2026-12-23). */
  colour?: string | null;
}

/** The glass skin a recorded colour describes, or null when the
 * colour says nothing a curtain wall can wear. Shared by the FISP
 * resolver and the mapped-material path so a black tag means the
 * same building in both. Hex values are read by luminance and hue;
 * plain colour words by name. */
export function glassStyleForColour(colour: string | null | undefined): string | null {
  const c = (colour ?? "").trim().toLowerCase();
  if (!c) return null;
  if (/^(black|near[- ]?black|charcoal|jet|onyx)$/.test(c)) return "glass-black";
  if (/^(bronze|brown|dark ?brown|copper)$/.test(c)) return "glass-bronze";
  if (/^(teal|green|dark ?green|emerald)$/.test(c)) return "glass-teal";
  if (/^(silver|grey|gray|light ?grey|light ?gray|white|off[- ]?white)$/.test(c)) return "glass-silver";
  if (/^(light ?blue|sky ?blue|pale ?blue|blue|azure)$/.test(c)) return "glass-light";
  if (/^(dark ?blue|navy|dark ?grey|dark ?gray|slate)$/.test(c)) return "glass-dark";
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c)?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? hex.split("").map((ch) => ch + ch).join("") : hex;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.3 * r + 0.55 * g + 0.15 * b) / 255;
  if (lum < 0.14) return "glass-black";
  if (r > g + 18 && g > b + 8) return "glass-bronze"; // warm dark metal glass
  if (g > r + 14 && g >= b - 6) return "glass-teal";
  if (lum < 0.34) return "glass-dark";
  if (b > r + 16 && lum > 0.5) return "glass-light";
  if (lum > 0.42) return "glass-silver";
  return "glass-dark";
}

export interface FacadeMaterialStyle {
  styleId: string;
  /** Window bay width override, metres, when the material's own
   * rhythm differs from the style's default (residential glass
   * bays are narrower than office curtain bays). */
  bayW?: number;
}

const pick = (options: string[], r: number): string =>
  options[Math.min(options.length - 1, Math.floor(r * options.length))] ?? options[0] ?? "limestone";

const tokens = (text: string | undefined): string[] =>
  (text ?? "").toUpperCase().split(";").map((t) => t.trim()).filter(Boolean);

/** The procedural style a FISP filing describes, or null when the
 * filing records nothing this layer can honestly read. */
export function fispFacadeStyle(
  filing: FispFiling, ctx: FacadeMaterialContext,
): FacadeMaterialStyle | null {
  const materials = tokens(filing.m);
  const walls = tokens(filing.w);
  const other = (filing.o ?? "").toUpperCase();
  const has = (list: string[], ...names: string[]) =>
    names.some((name) => list.includes(name));
  const otherHas = (...words: string[]) =>
    words.some((word) => new RegExp(`\\b${word}\\b`).test(other));

  const glass = has(materials, "GLASS") || has(walls, "GLASS", "METAL & GLASS");
  const metal = has(materials, "METAL", "SHEET METAL") || otherHas("ALUMINUM", "ALUMINIUM");
  const curtain = has(walls, "CURTAIN WALL", "METAL & GLASS");
  const terra = has(materials, "TERRA COTTA") || has(walls, "TERRA COTTA");
  const stone = has(materials, "NATURAL STONE", "CAST STONE") ||
    has(walls, "STONE MARBLE", "STONE LIMESTONE") ||
    otherHas("LIMESTONE", "MARBLE", "STONE");
  const granite = otherHas("GRANITE");
  const brownstone = otherHas("BROWNSTONE");
  const castIron = has(materials, "CAST IRON") || has(walls, "CAST IRON");
  const concrete = has(materials, "CONCRETE", "GFRC") || otherHas("PRECAST");
  const stucco = has(materials, "STUCCO/EIFS", "STUCCO") ||
    has(walls, "STUCCO") || otherHas("EIFS", "STUCCO");
  const masonry = has(materials, "MASONRY") ||
    has(walls, "BRICK MASONRY", "MASONRY LOAD-BEARING WALL",
      "MASONRY CAVITY WALL", "CONCRETE BLOCK MASONRY") ||
    otherHas("BRICK", "MASONRY");
  const first = materials[0] ?? "";
  const head = (ctx.cls ?? "")[0] ?? "";
  const year = ctx.year ?? 0;
  const residential = "CDRS".includes(head) ||
    ["apartments", "residential"].includes(ctx.kind);
  const officeLike = head === "O" || head === "H" || ctx.kind === "office" || ctx.kind === "hotel";

  // The filing records glass, not its colour, so colour evidence
  // first and era second. The era tables used to claim the whole
  // 1980s office stock was light reflective blue and actively
  // ignored 875 Third Avenue's mapped black; the owner's
  // photographs (2026-12-23) show black beams and black glass,
  // and the same skin stands across the 1970s-90s stock. Every
  // glass era is a mix, seeded per building, with black/dark
  // carrying the share it carries on the skyline:
  //   pre-1946 curtain (rare): bronze and dark;
  //   1946-69: bronze first (Seagram), dark, silver, teal-green
  //     (Lever/UN) as minorities;
  //   1970-79: black and dark lead, bronze and silver behind;
  //   1980-95: black, dark, light reflective and silver share
  //     the stock, teal the minority;
  //   1996+: teal/light/silver lead, dark and black minorities.
  // Residential glass runs lighter and narrower-bayed.
  const filedColour = otherHas("BLACK") ? "black"
    : otherHas("BRONZE") ? "bronze"
    : otherHas("TEAL", "GREEN") ? "teal"
    : otherHas("SILVER") ? "silver" : null;
  const colourStyle = glassStyleForColour(ctx.colour) ??
    glassStyleForColour(filedColour);
  const glassStyle = (): FacadeMaterialStyle => ({
    styleId: colourStyle ?? (year > 0 && year < 1946
      ? pick(["glass-bronze", "glass-bronze", "glass-dark"], ctx.r)
      : year >= 1946 && year < 1970
        ? pick(["glass-bronze", "glass-bronze", "glass-dark", "glass-silver", "glass-teal"], ctx.r)
        : year >= 1970 && year < 1980
          ? pick(["glass-black", "glass-dark", "glass-bronze", "glass-black", "glass-silver"], ctx.r)
          : year >= 1980 && year < 1996
            ? officeLike
              ? pick(["glass-black", "glass-light", "glass-dark", "glass-silver", "glass-black", "glass-light"], ctx.r)
              : pick(["glass-light", "glass-silver", "glass-dark", "glass-teal", "glass-black"], ctx.r)
            : year >= 1996
              ? pick(["glass-teal", "glass-light", "glass-silver", "glass-light", "glass-dark", "glass-black"], ctx.r)
              : pick(["glass-dark", "glass-light", "glass-silver", "glass-black", "glass-teal"], ctx.r)),
    // A residential curtain is punched into narrower bays than an
    // office floor plate; the window ratio stays curtain either way.
    bayW: residential && !officeLike ? 2.0 : undefined,
  });

  // Glass first, because it is the family a seeded table most often
  // got wrong in both directions. A curtain wall, metal & glass, or
  // glass filed with metal is a glass building whatever else trims
  // it (Seagram files METAL; GLASS; NATURAL STONE; MASONRY and is
  // bronze glass to the sky). Glass filed beside masonry on a modern
  // or office tower is the curtain over a masonry base. But a prewar
  // filing that lists glass without a curtain type is recording
  // windows, not a skin — Chrysler's cycle 7/8 filings said GLASS;
  // OTHER before cycle 9 corrected it to masonry and stone — so
  // pre-1946 glass needs the wall type to say curtain.
  if (glass && (curtain || (year >= 1946 || year === 0) &&
      (metal || !masonry || year >= 1970 || officeLike || ctx.height > 65))) {
    return glassStyle();
  }
  if (brownstone && !glass) return { styleId: "brownstone" };
  if (granite && !masonry && !terra) return { styleId: "granite" };
  // Stone without terra cotta trim is a stone building: limestone
  // avenue houses, civic stone, prewar office stone. A tall prewar
  // office in stone wears the deco pier drawing.
  if (stone && !terra && (first === "NATURAL STONE" || first === "CAST STONE" ||
      !masonry || officeLike || "MPQW".includes(head))) {
    return {
      styleId: officeLike && year > 0 && year < 1946 && ctx.height > 55
        ? pick(["deco", "limestone", "deco"], ctx.r)
        : "limestone",
    };
  }
  // Terra cotta filed first or alone is the skin (the Woolworth
  // family); filed after masonry on a prewar office it is the
  // cladding over the frame. On a prewar residence with stone it is
  // trim on buff brick — the Dakota files NATURAL STONE; TERRA
  // COTTA; MASONRY and is buff brick with stone and terra trim.
  if (terra && (first === "TERRA COTTA" || !masonry ||
      (officeLike && year > 0 && year < 1946))) {
    return {
      styleId: officeLike && year > 0 && year < 1946 && ctx.height > 55
        ? pick(["terracotta", "deco"], ctx.r)
        : "terracotta",
    };
  }
  if (stone && terra && masonry) {
    return {
      styleId: officeLike
        ? pick(["deco", "terracotta", "limestone"], ctx.r)
        : pick(["brick-buff", "brick-buff", "terracotta"], ctx.r),
    };
  }
  if (castIron && !masonry) return { styleId: "limestone" };
  // Concrete filed alone or first is the skin: a residential
  // concrete grid is punched windows in panel (432 Park files
  // CONCRETE and nothing else), an office slab is ribbon glass in
  // concrete. Concrete beside masonry on a postwar residence is
  // the brick-and-panel tower stock, seeded between the two.
  if (concrete && (first === "CONCRETE" || !masonry)) {
    return residential && !officeLike
      ? { styleId: "panel", bayW: 2.7 }
      : { styleId: "concrete" };
  }
  if (concrete && masonry && year >= 1946) {
    return { styleId: pick(["panel", "apartment", "brick-buff"], ctx.r) };
  }
  // Stucco/EIFS filed as the skin is a light panel wall; beside
  // masonry it is a coating and the brick underneath decides below.
  if (stucco && (first.startsWith("STUCCO") || !masonry)) {
    return { styleId: "panel" };
  }
  // Metal without glass or masonry is a panel skin. Sheet metal
  // beside masonry and stone is a crown or a cornice (Chrysler),
  // and the masonry below decides.
  if (metal && !masonry && !stone && !terra) {
    return { styleId: year > 0 && year < 1970 ? pick(["granite", "panel"], ctx.r) : "panel" };
  }
  if (!masonry && !stone && !terra && !concrete && !stucco) return null;
  if (stone && !masonry) return { styleId: "limestone" };
  if (terra && !masonry) return { styleId: "terracotta" };

  // Masonry is the skin. Which brick is the lot's class and era,
  // exactly the PLUTO table's job — the filing has already settled
  // the question that table used to guess: it is brick, not glass,
  // not panel, not stone.
  if (head === "W" || ["school", "college", "university"].includes(ctx.kind)) {
    return { styleId: "schoolhouse" };
  }
  if (head === "J" || ctx.kind === "theatre") return { styleId: "theatre" };
  if ("LEFG".includes(head) || ["industrial", "warehouse"].includes(ctx.kind)) {
    return { styleId: "industrial" };
  }
  if (head === "O" || ctx.kind === "office") {
    if (year >= 1970) return { styleId: pick(["brick-buff", "panel", "granite"], ctx.r) };
    if (year >= 1946) return { styleId: pick(["brick-buff", "brick-red", "panel"], ctx.r) };
    if (year >= 1920) return { styleId: pick(["brick-buff", "deco", "brick-ironspot"], ctx.r) };
    return { styleId: pick(["brick-ironspot", "brick-brown", "terracotta"], ctx.r) };
  }
  if (head === "H" || ctx.kind === "hotel") {
    return { styleId: year >= 1970 ? pick(["panel", "hotel"], ctx.r) : pick(["hotel", "brick-buff"], ctx.r) };
  }
  if (head === "D" || head === "R") {
    if (year >= 1996) return { styleId: pick(["brick-buff", "panel", "apartment"], ctx.r) };
    if (year >= 1946) return { styleId: pick(["apartment", "brick-buff", "brick-red"], ctx.r) };
    if (year >= 1925) return { styleId: pick(["brick-buff", "apartment", "hotel"], ctx.r) };
    return { styleId: pick(["apartment", "brick-red", "brick-buff"], ctx.r) };
  }
  if (head === "C" || head === "S") {
    return {
      styleId: year >= 1946
        ? pick(["apartment", "brick-buff"], ctx.r)
        : pick(["apartment", "brick-brown", "brick-red"], ctx.r),
    };
  }
  if (head === "A" || head === "B") {
    return { styleId: ctx.height > 16 ? "rowhouse" : pick(["rowhouse", "house-brick"], ctx.r) };
  }
  if (ctx.height > 55) return { styleId: pick(["brick-buff", "brick-ironspot", "deco"], ctx.r) };
  if (ctx.height > 24) return { styleId: pick(["apartment", "brick-buff", "brick-red"], ctx.r) };
  return { styleId: pick(["brick-brown", "brick-red", "apartment"], ctx.r) };
}
