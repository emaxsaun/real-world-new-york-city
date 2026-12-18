// Real landmark facades: freely licensed photographs of the actual
// buildings, pinned to the street wall OpenStreetMap maps for that
// building. This is the middle path between procedural clones and
// photogrammetry: no tile API, no key, no melted candle.
//
// Thirty-eight of the original forty fronts are mounted (the Marquis
// angled scene came back off at the player's word, below). The player
// asked for the photographs back after a cautious 2026-12-17 audit had
// left only eighteen: most had looked like their buildings, and the
// black boxes that prompted the purge were an unproved GPU texture
// swap, now guarded in game.ts. St. James is the other exception: its
// photograph really was sky, street, a school bus and neighbours, so
// it keeps the fixed procedural facade and attached named marquee.
// The other fronts keep their best available crops and are fitted
// inside the measured host wall at each file's own aspect, never
// stretched to a registry rectangle. Details and upper walls are
// partials: the Majestic blade and Booth frieze sit above their named
// marquees, and the New 42nd Street Building glass starts above the
// Todd Haimes front at the same 227 West 42nd complex rather than
// z-fighting it. New Amsterdam no longer wears its 2007 Mary Poppins
// picture; a freely licensed Aladdin marquee photograph carries the
// current show identity, as the Minskoff glass carries The Lion King.
// Other show posters are as they were the day the shutter clicked
// (the year is in the credits); the architecture is the point.
//
// Every photograph also has an exact half-size derivative with the same
// aspect. The half-size front is what a tile loads; game.ts fetches the
// original at close range on desktop, proves it samples as a picture on
// the GPU before swapping, and never downgrades a proved original while
// its tile lives (the unproved swap was the 2026-12-17 black boxes).

import musicbox from "./assets/musicbox.jpg";
import musicboxHalf from "./assets/musicbox-half.jpg";
import oneill from "./assets/oneill.jpg";
import oneillHalf from "./assets/oneill-half.jpg";
import longacre from "./assets/longacre.jpg";
import longacreHalf from "./assets/longacre-half.jpg";
import haimes from "./assets/haimes.jpg";
import haimesHalf from "./assets/haimes-half.jpg";
import apollo from "./assets/apollo.jpg";
import apolloHalf from "./assets/apollo-half.jpg";
import nyse from "./assets/nyse.jpg";
import nyseHalf from "./assets/nyse-half.jpg";
import hudson from "./assets/hudson.jpg";
import hudsonHalf from "./assets/hudson-half.jpg";
import church from "./assets/church.jpg";
import churchHalf from "./assets/church-half.jpg";
import broadhurst from "./assets/broadhurst.jpg";
import broadhurstHalf from "./assets/broadhurst-half.jpg";
import friedman from "./assets/friedman.jpg";
import friedmanHalf from "./assets/friedman-half.jpg";
import hayes from "./assets/hayes.jpg";
import hayesHalf from "./assets/hayes-half.jpg";
import lenahorne from "./assets/lenahorne.jpg";
import lenahorneHalf from "./assets/lenahorne-half.jpg";
import lyric from "./assets/lyric.jpg";
import lyricHalf from "./assets/lyric-half.jpg";
import minskoff from "./assets/minskoff.jpg";
import minskoffHalf from "./assets/minskoff-half.jpg";
import newvictory from "./assets/newvictory.jpg";
import newvictoryHalf from "./assets/newvictory-half.jpg";
import rodgers from "./assets/rodgers.jpg";
import rodgersHalf from "./assets/rodgers-half.jpg";
import trinity from "./assets/trinity.jpg";
import trinityHalf from "./assets/trinity-half.jpg";
import wintergarden from "./assets/wintergarden.jpg";
import wintergardenHalf from "./assets/wintergarden-half.jpg";

import lyceum from "./assets/lyceum.jpg";
import lyceumHalf from "./assets/lyceum-half.jpg";
import lunt from "./assets/lunt.jpg";
import luntHalf from "./assets/lunt-half.jpg";
import shubert from "./assets/shubert.jpg";
import shubertHalf from "./assets/shubert-half.jpg";
import walterkerr from "./assets/walterkerr.jpg";
import walterkerrHalf from "./assets/walterkerr-half.jpg";
import majestic from "./assets/majestic.jpg";
import majesticHalf from "./assets/majestic-half.jpg";
import imperial from "./assets/imperial.jpg";
import imperialHalf from "./assets/imperial-half.jpg";
import newamsterdam from "./assets/newamsterdam.jpg";
import newamsterdamHalf from "./assets/newamsterdam-half.jpg";
import hirschfeld from "./assets/hirschfeld.jpg";
import hirschfeldHalf from "./assets/hirschfeld-half.jpg";
import schoenfeld from "./assets/schoenfeld.jpg";
import schoenfeldHalf from "./assets/schoenfeld-half.jpg";
import jacobs from "./assets/jacobs.jpg";
import jacobsHalf from "./assets/jacobs-half.jpg";
import johngolden from "./assets/johngolden.jpg";
import johngoldenHalf from "./assets/johngolden-half.jpg";
import belasco from "./assets/belasco.jpg";
import belascoHalf from "./assets/belasco-half.jpg";
import malachy from "./assets/malachy.jpg";
import malachyHalf from "./assets/malachy-half.jpg";
import booth from "./assets/booth.jpg";
import boothHalf from "./assets/booth-half.jpg";
import algonquin from "./assets/algonquin.jpg";
import algonquinHalf from "./assets/algonquin-half.jpg";
import ambassador from "./assets/ambassador.jpg";
import ambassadorHalf from "./assets/ambassador-half.jpg";
import barrymore from "./assets/barrymore.jpg";
import barrymoreHalf from "./assets/barrymore-half.jpg";
import nederlander from "./assets/nederlander.jpg";
import nederlanderHalf from "./assets/nederlander-half.jpg";
import americanairlines from "./assets/americanairlines.jpg";
import americanairlinesHalf from "./assets/americanairlines-half.jpg";
import grandcentral from "./assets/grandcentral.jpg";
import grandcentralHalf from "./assets/grandcentral-half.jpg";

export interface PhotoFacade {
  /** Exact OpenStreetMap building name this photograph belongs to. */
  building: string;
  /** The mapped place whose door this photograph is, when the place
   * and its host building carry different names (the Minskoff inside
   * One Astor Place). Defaults to the building name. */
  place?: string;
  /** The street its front faces, used to pick the right wall. */
  road: string;
  /** The full-size photograph, fetched only at close range. */
  image: string;
  /** The same photograph at half width and height: the streaming default. */
  imageHalf: string;
  /** Actual image width / height. The mounted plane must preserve it. */
  aspect: number;
  /** Desired facade width in meters; null takes the mapped street front.
   * This is a ceiling for the aspect-preserving fit, not a forced shape. */
  width: number | null;
  /** Desired height of the photographed front in meters. */
  height: number;
  /** Meters above the sidewalk the photograph starts. */
  y0?: number;
  /** The photograph covers only part of the front, so an entrance below
   * or beside it may still be dressed. Screens and fire escapes are
   * nevertheless kept off every photo host: neither belongs across a
   * picture. */
  partial?: boolean;
  /** Shift along the front, for a gable that is only part of a long wall. */
  along?: number;
  /** Metres the plane may exceed a mapped entrance sliver (fronts.ts). */
  overhang?: number;
  label: string;
  author: string;
  license: string;
  year: string;
  sourceUrl: string;
}

const AJAY = "Ajay Suresh";

export const PHOTO_FACADES: PhotoFacade[] = [
  {
    building: "Richard Rodgers Theatre",
    road: "West 46th Street",
    image: rodgers,
    imageHalf: rodgersHalf,
    aspect: 1024 / 700,
    width: null,
    height: 22,
    label: "Richard Rodgers Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Rodgers_Theater_-_Hamilton_(48193460677).jpg",
  },
  {
    // The Minskoff's glass front is the base of One Astor Place; the
    // photograph is the theatre glass above the storefronts.
    building: "One Astor Place",
    place: "Minskoff Theatre",
    road: "West 45th Street",
    image: minskoff,
    imageHalf: minskoffHalf,
    aspect: 930 / 362,
    width: 28.2,
    height: 12,
    y0: 4.2,
    label: "Minskoff Theatre, One Astor Place",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:The_Lion_King_at_the_Minskoff_Theatre_(48105883758).jpg",
  },
  {
    building: "Broadhurst Theatre",
    road: "West 44th Street",
    image: broadhurst,
    imageHalf: broadhurstHalf,
    aspect: 960 / 620,
    width: null,
    height: 18.5,
    label: "Broadhurst Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2025",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_44_St_Jun_2025_12.jpg",
  },
  {
    building: "Winter Garden Theatre",
    road: "Broadway",
    image: wintergarden,
    imageHalf: wintergardenHalf,
    aspect: 960 / 540,
    width: 34,
    height: 18,
    label: "Winter Garden Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Winter_Garden_-_Beetlejuice_the_Musical_(48193414951).jpg",
  },
  {
    building: "Helen Hayes Theatre",
    road: "West 44th Street",
    image: hayes,
    imageHalf: hayesHalf,
    aspect: 864 / 642,
    width: 24,
    height: 16.5,
    y0: 1.6,
    label: "Helen Hayes Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Hayes_Theater_(51495253685).jpg",
  },
  {
    building: "Lena Horne Theatre",
    road: "West 47th Street",
    image: lenahorne,
    imageHalf: lenahorneHalf,
    aspect: 960 / 660,
    width: null,
    height: 18.5,
    label: "Lena Horne Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2022",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_47_St_Nov_2022_08.jpg",
  },
  {
    building: "Samuel J. Friedman Theatre",
    road: "West 47th Street",
    image: friedman,
    imageHalf: friedmanHalf,
    aspect: 888 / 600,
    width: null,
    height: 15.5,
    y0: 4.2,
    partial: true,
    label: "Samuel J. Friedman Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_47_St_Dec_2021_19.jpg",
  },
  {
    building: "Lyric Theatre",
    road: "West 43rd Street",
    image: lyric,
    imageHalf: lyricHalf,
    aspect: 822 / 898,
    width: null,
    height: 23.4,
    label: "Lyric Theatre",
    author: "Americasroof",
    license: "CC BY-SA 3.0",
    year: "2008",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ny-lyric-theatre.jpg",
  },
  {
    building: "New Victory Theater",
    road: "West 42nd Street",
    image: newvictory,
    imageHalf: newvictoryHalf,
    aspect: 846 / 738,
    width: 26,
    height: 20,
    label: "New Victory Theater",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_Victory_Theater_(48296064687).jpg",
  },
  {
    building: "Trinity Church",
    road: "Broadway",
    image: trinity,
    imageHalf: trinityHalf,
    aspect: 462 / 1014,
    width: 11.5,
    height: 32,
    partial: true,
    label: "Trinity Church, Broadway tower",
    author: "Gryffindor",
    license: "CC BY-SA 3.0",
    year: "2010",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Trinity_Church_NYC_003.JPG",
  },
  {
    building: "Music Box Theatre",
    road: "West 45th Street",
    image: musicbox,
    imageHalf: musicboxHalf,
    aspect: 1024 / 648,
    width: null,
    height: 19.5,
    label: "Music Box Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Music_Box_Theater_-_Dear_Evan_Hansen_(48193412871).jpg",
  },
  {
    building: "Eugene O'Neill Theatre",
    road: "West 49th Street",
    image: oneill,
    imageHalf: oneillHalf,
    aspect: 844 / 640,
    width: 26,
    height: 18.5,
    label: "Eugene O'Neill Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Eugene_O%27Neill_Theatre_-_Book_of_Mormon_(48295951286).jpg",
  },
  {
    building: "Longacre Theatre",
    road: "West 48th Street",
    image: longacre,
    imageHalf: longacreHalf,
    aspect: 420 / 324,
    width: null,
    height: 20.5,
    label: "Longacre Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:The_Longacre_Theatre_-_The_Prom_(48193461707).jpg",
  },
  {
    building: "Todd Haimes Theatre",
    road: "West 42nd Street",
    image: haimes,
    imageHalf: haimesHalf,
    aspect: 620 / 884,
    width: 20,
    height: 26,
    label: "Todd Haimes Theatre",
    author: AJAY,
    license: "CC BY 4.0",
    year: "2026",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Todd_Haimes_Theatre_(55283572766).jpg",
  },
  {
    building: "Apollo Theater",
    road: "West 125th Street",
    image: apollo,
    imageHalf: apolloHalf,
    aspect: 564 / 900,
    width: null,
    height: 19.8,
    label: "Apollo Theater, Harlem",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Harlem_-_Apollo_Theater_(48555309512).jpg",
  },
  {
    building: "New York Stock Exchange",
    road: "Wall Street",
    image: nyse,
    imageHalf: nyseHalf,
    aspect: 450 / 640,
    width: null,
    height: 14.4,
    y0: 4.4,
    partial: true,
    label: "New York Stock Exchange colonnade",
    author: "Arild Vågen",
    license: "CC BY-SA 4.0",
    year: "2017",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_York_Stock_Exchange_August_2017_01.jpg",
  },
  {
    building: "Hudson Theatre",
    road: "West 44th Street",
    image: hudson,
    imageHalf: hudsonHalf,
    aspect: 750 / 954,
    width: 13,
    height: 17.5,
    label: "Hudson Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_44_St_Oct_2021_183.jpg",
  },
  {
    building: "Church of Saint Mary the Virgin",
    road: "West 46th Street",
    image: church,
    imageHalf: churchHalf,
    aspect: 564 / 840,
    width: 14,
    height: 24,
    along: 7,
    label: "Church of Saint Mary the Virgin",
    author: "Americasroof",
    license: "CC BY-SA 3.0",
    year: "2008",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg",
  },
  {
    building: "Lyceum Theatre",
    road: "West 45th Street",
    image: lyceum,
    imageHalf: lyceumHalf,
    aspect: 900 / 1024,
    width: null,
    height: 28,
    label: "Lyceum Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Lyceum_Theatre_(48295950156).jpg",
  },
  {
    building: "Lunt-Fontanne Theatre",
    road: "West 46th Street",
    image: lunt,
    imageHalf: luntHalf,
    aspect: 1024 / 680,
    width: null,
    height: 22,
    label: "Lunt-Fontanne Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Lunt-Fontanne_Theatre_-_Dave_Chappelle_(48296060697).jpg",
  },
  {
    building: "Shubert Theatre",
    road: "West 44th Street",
    image: shubert,
    imageHalf: shubertHalf,
    aspect: 1024 / 800,
    width: null,
    height: 21,
    label: "Shubert Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Shubert_Theatre_(48295953896).jpg",
  },
  {
    building: "Walter Kerr Theatre",
    road: "West 48th Street",
    image: walterkerr,
    imageHalf: walterkerrHalf,
    aspect: 1024 / 760,
    width: null,
    height: 18.5,
    label: "Walter Kerr Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Walter_Kerr_Theatre_-_Hadestown_(48295952136).jpg",
  },
  {
    building: "Majestic Theatre",
    road: "West 44th Street",
    image: majestic,
    imageHalf: majesticHalf,
    aspect: 500 / 705,
    width: 18,
    height: 17.4,
    y0: 5.0,
    partial: true,
    label: "Majestic Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_44_St_Oct_2021_260.jpg",
  },
  {
    building: "Imperial Theatre",
    road: "West 45th Street",
    image: imperial,
    imageHalf: imperialHalf,
    aspect: 680 / 875,
    width: 13,
    height: 19.2,
    overhang: 7.5,
    label: "Imperial Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_45_St_Oct_2021_100.jpg",
  },
  {
    building: "New Amsterdam Theatre",
    road: "West 42nd Street",
    image: newamsterdam,
    imageHalf: newamsterdamHalf,
    aspect: 800 / 1080,
    width: 20,
    height: 24,
    y0: 3.2,
    label: "New Amsterdam Theatre, Aladdin",
    author: "BroadwaySpain",
    license: "CC BY-SA 4.0",
    year: "2020",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Aladdin_at_New_Amsterdam_Theatre_in_Broadway.jpg",
  },
  {
    building: "Al Hirschfeld Theatre",
    road: "West 45th Street",
    image: hirschfeld,
    imageHalf: hirschfeldHalf,
    aspect: 960 / 640,
    width: null,
    height: 16.5,
    label: "Al Hirschfeld Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Al_Hirschfeld_Theatre_-_Moulin_Rouge_(48296061427).jpg",
  },
  {
    building: "Gerald Schoenfeld Theatre",
    road: "West 45th Street",
    image: schoenfeld,
    imageHalf: schoenfeldHalf,
    aspect: 900 / 720,
    width: null,
    height: 19,
    label: "Gerald Schoenfeld Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Schoenfeld_Theater_-_Come_From_Away_(48193460457).jpg",
  },
  {
    building: "Bernard B. Jacobs Theatre",
    road: "West 45th Street",
    image: jacobs,
    imageHalf: jacobsHalf,
    aspect: 960 / 680,
    width: null,
    height: 19.5,
    label: "Bernard B. Jacobs Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Jacobs_Theater_-_The_Ferryman_(48193412316).jpg",
  },
  {
    building: "John Golden Theatre",
    road: "West 45th Street",
    image: johngolden,
    imageHalf: johngoldenHalf,
    aspect: 760 / 820,
    width: 20,
    height: 20,
    label: "John Golden Theatre",
    author: AJAY,
    license: "CC BY 4.0",
    year: "2026",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:John_Golden_Theatre_-_Operation_Mincemeat_(55282653092).jpg",
  },
  {
    building: "Belasco Theatre",
    road: "West 44th Street",
    image: belasco,
    imageHalf: belascoHalf,
    aspect: 760 / 820,
    width: 22,
    height: 18.5,
    label: "Belasco Theatre",
    author: "Jazz Guy",
    license: "CC BY 2.0",
    year: "2008",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:A_great_day_in_Manhattan,_NYC._(2954271497).jpg",
  },
  {
    building: "Saint Malachy Catholic Church",
    road: "West 49th Street",
    image: malachy,
    imageHalf: malachyHalf,
    aspect: 760 / 900,
    width: 20,
    height: 18,
    label: "Saint Malachy's Church",
    author: "Jim Henderson",
    license: "Public domain",
    year: "2008",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Saint_Malachy%27s_Roman_Catholic_Church_239_W_49_St_jeh.jpg",
  },
  {
    building: "Booth Theatre",
    road: "West 45th Street",
    image: booth,
    imageHalf: boothHalf,
    aspect: 960 / 360,
    width: null,
    height: 11,
    y0: 5.2,
    partial: true,
    label: "Booth Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2022",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_45_St_Nov_2022_13.jpg",
  },
  {
    building: "The Algonquin Hotel Times Square Autograph Collection",
    road: "West 44th Street",
    image: algonquin,
    imageHalf: algonquinHalf,
    aspect: 680 / 960,
    width: null,
    height: 37,
    y0: 4.6,
    partial: true,
    label: "The Algonquin Hotel",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_44_St_Sep_2021_14.jpg",
  },
  // No Marriott Marquis photograph: the only credited front is an
  // angled street scene, and mounted flat it read as a giant leaning
  // billboard across the curved Broadway wall (2026-12-17, "marquis
  // looks worse now with image"). The procedural hotel front and its
  // shops are the honest version.
  {
    building: "Ambassador Theatre",
    road: "West 49th Street",
    image: ambassador,
    imageHalf: ambassadorHalf,
    aspect: 640 / 600,
    width: null,
    height: 18.8,
    label: "Ambassador Theatre",
    author: "OptimumPx",
    license: "Public domain",
    year: "2010",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ambassador_Theatre_May_2010.jpg",
  },
  {
    building: "Barrymore Theatre",
    road: "West 47th Street",
    image: barrymore,
    imageHalf: barrymoreHalf,
    aspect: 680 / 860,
    width: 18,
    height: 21,
    label: "Ethel Barrymore Theatre",
    author: "Andreas Praefcke",
    license: "CC BY 3.0",
    year: "2007",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ethel_Barrymore_Theatre_NYC.jpg",
  },
  {
    building: "Nederlander Theatre",
    road: "West 41st Street",
    image: nederlander,
    imageHalf: nederlanderHalf,
    aspect: 860 / 680,
    width: null,
    height: 20,
    label: "Nederlander Theatre",
    author: "BallofyaRn",
    license: "CC0",
    year: "2023",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Shucked_Marquee.jpg",
  },
  {
    building: "American Airlines Theatre",
    road: "West 42nd Street",
    image: americanairlines,
    imageHalf: americanairlinesHalf,
    aspect: 660 / 620,
    width: 24,
    height: 28,
    y0: 26.5,
    partial: true,
    label: "New 42nd Street Building above the Todd Haimes Theatre",
    author: "Beyond My Ken",
    license: "CC BY-SA 4.0",
    year: "2010",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_42nd_Street_Building.jpg",
  },
  {
    building: "Grand Central Terminal",
    road: "East 42nd Street",
    image: grandcentral,
    imageHalf: grandcentralHalf,
    aspect: 1071 / 915,
    width: 34,
    height: 25,
    y0: 4,
    partial: true,
    label: "Grand Central Terminal, 42nd Street front",
    author: "Fcb981",
    license: "CC BY-SA 3.0",
    year: "2008",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Grand_central_Station_Outside_Night.jpg",
  },
];

/** Buildings whose whole front is a photograph. These do not also get a
 * procedural theatre marquee or awning drawn through the picture. */
export const PHOTO_BUILDINGS = new Set(
  PHOTO_FACADES.filter((f) => !f.partial).map((f) => f.building),
);

/** Every building carrying a photograph, partial or not. Times Square
 * screens and fire escapes stay off all of them. */
export const PHOTO_HOST_BUILDINGS = new Set(PHOTO_FACADES.map((f) => f.building));
