// Real landmark facades: freely licensed photographs of the actual
// buildings, perspective-rectified by hand into flat facade textures and
// pinned to the street wall OpenStreetMap maps for that building. This is
// the middle path between procedural clones and photogrammetry: no tile
// API, no key, no melted candle — a crisp photograph taken at eye level,
// squared up, on geometry that is already the real footprint.
//
// Only fronts with a usable straight-enough photograph are here. Show
// posters are as they were the day the shutter clicked (the year is in the
// credits); the architecture, which is the point, does not change.
// Buildings without a usable photo keep their procedural facade and their
// real name in lights.
//
// Every photograph also has an exact half-size derivative. Times Square
// used to pull dozens of full-size theatre fronts just because their tiles
// had streamed in, most of them blocks away and hidden behind other
// buildings. The half-size front is what a tile loads; game.ts fetches the
// original only for the few fronts close enough for its detail to reach
// the screen, then lets it go again when the player leaves.

import church from "./assets/church.jpg";
import churchHalf from "./assets/church-half.jpg";
import hudson from "./assets/hudson.jpg";
import hudsonHalf from "./assets/hudson-half.jpg";
import lunt from "./assets/lunt.jpg";
import luntHalf from "./assets/lunt-half.jpg";
import lyceum from "./assets/lyceum.jpg";
import lyceumHalf from "./assets/lyceum-half.jpg";
import minskoff from "./assets/minskoff.jpg";
import minskoffHalf from "./assets/minskoff-half.jpg";
import musicbox from "./assets/musicbox.jpg";
import musicboxHalf from "./assets/musicbox-half.jpg";
import rodgers from "./assets/rodgers.jpg";
import rodgersHalf from "./assets/rodgers-half.jpg";
import shubert from "./assets/shubert.jpg";
import shubertHalf from "./assets/shubert-half.jpg";
import walterkerr from "./assets/walterkerr.jpg";
import walterkerrHalf from "./assets/walterkerr-half.jpg";
import majestic from "./assets/majestic.jpg";
import majesticHalf from "./assets/majestic-half.jpg";
import imperial from "./assets/imperial.jpg";
import imperialHalf from "./assets/imperial-half.jpg";
import broadhurst from "./assets/broadhurst.jpg";
import broadhurstHalf from "./assets/broadhurst-half.jpg";
import newamsterdam from "./assets/newamsterdam.jpg";
import newamsterdamHalf from "./assets/newamsterdam-half.jpg";
import wintergarden from "./assets/wintergarden.jpg";
import wintergardenHalf from "./assets/wintergarden-half.jpg";
import oneill from "./assets/oneill.jpg";
import oneillHalf from "./assets/oneill-half.jpg";
import hirschfeld from "./assets/hirschfeld.jpg";
import hirschfeldHalf from "./assets/hirschfeld-half.jpg";
import hayes from "./assets/hayes.jpg";
import hayesHalf from "./assets/hayes-half.jpg";
import longacre from "./assets/longacre.jpg";
import longacreHalf from "./assets/longacre-half.jpg";
import lenahorne from "./assets/lenahorne.jpg";
import lenahorneHalf from "./assets/lenahorne-half.jpg";
import schoenfeld from "./assets/schoenfeld.jpg";
import schoenfeldHalf from "./assets/schoenfeld-half.jpg";
import jacobs from "./assets/jacobs.jpg";
import jacobsHalf from "./assets/jacobs-half.jpg";
import johngolden from "./assets/johngolden.jpg";
import johngoldenHalf from "./assets/johngolden-half.jpg";
import belasco from "./assets/belasco.jpg";
import belascoHalf from "./assets/belasco-half.jpg";
import friedman from "./assets/friedman.jpg";
import friedmanHalf from "./assets/friedman-half.jpg";
import haimes from "./assets/haimes.jpg";
import haimesHalf from "./assets/haimes-half.jpg";
import lyric from "./assets/lyric.jpg";
import lyricHalf from "./assets/lyric-half.jpg";
import newvictory from "./assets/newvictory.jpg";
import newvictoryHalf from "./assets/newvictory-half.jpg";
import malachy from "./assets/malachy.jpg";
import malachyHalf from "./assets/malachy-half.jpg";
import booth from "./assets/booth.jpg";
import boothHalf from "./assets/booth-half.jpg";
import algonquin from "./assets/algonquin.jpg";
import algonquinHalf from "./assets/algonquin-half.jpg";
import marriott from "./assets/marriott.jpg";
import marriottHalf from "./assets/marriott-half.jpg";
import ambassador from "./assets/ambassador.jpg";
import ambassadorHalf from "./assets/ambassador-half.jpg";
import stjames from "./assets/stjames.jpg";
import stjamesHalf from "./assets/stjames-half.jpg";
import barrymore from "./assets/barrymore.jpg";
import barrymoreHalf from "./assets/barrymore-half.jpg";
import nederlander from "./assets/nederlander.jpg";
import nederlanderHalf from "./assets/nederlander-half.jpg";
import americanairlines from "./assets/americanairlines.jpg";
import americanairlinesHalf from "./assets/americanairlines-half.jpg";
import apollo from "./assets/apollo.jpg";
import apolloHalf from "./assets/apollo-half.jpg";
import trinity from "./assets/trinity.jpg";
import trinityHalf from "./assets/trinity-half.jpg";
import grandcentral from "./assets/grandcentral.jpg";
import grandcentralHalf from "./assets/grandcentral-half.jpg";
import nyse from "./assets/nyse.jpg";
import nyseHalf from "./assets/nyse-half.jpg";

export interface PhotoFacade {
  /** Exact OpenStreetMap building name this photograph belongs to. */
  building: string;
  /** The street its front faces, used to pick the right wall. */
  road: string;
  /** The full-size rectified photograph, fetched only at close range. */
  image: string;
  /** The same photograph at half width and height: the streaming default. */
  imageHalf: string;
  /** Facade width in meters; null takes the full mapped street front. */
  width: number | null;
  /** Height of the photographed front in meters. */
  height: number;
  /** Meters above the sidewalk the photograph starts. */
  y0?: number;
  /** The photograph covers only part of the front (an entrance, a frieze,
   * the tower above the marquee), so the procedural marquee, screens and
   * storefronts still dress the rest of the building. */
  partial?: boolean;
  /** Shift along the front, for a gable that is only part of a long wall. */
  along?: number;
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
    building: "Lyceum Theatre",
    road: "West 45th Street",
    image: lyceum,
    imageHalf: lyceumHalf,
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
    width: null,
    height: 24,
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
    width: null,
    height: 21.5,
    label: "Shubert Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Shubert_Theatre_(48295953896).jpg",
  },
  {
    building: "Music Box Theatre",
    road: "West 45th Street",
    image: musicbox,
    imageHalf: musicboxHalf,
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
    building: "Walter Kerr Theatre",
    road: "West 48th Street",
    image: walterkerr,
    imageHalf: walterkerrHalf,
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
    building: "Hudson Theatre",
    road: "West 44th Street",
    image: hudson,
    imageHalf: hudsonHalf,
    width: 13.6,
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
    width: 16,
    height: 27,
    along: 9,
    label: "Church of Saint Mary the Virgin",
    author: "Americasroof",
    license: "CC BY-SA 3.0",
    year: "2008",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg",
  },
  {
    // The Minskoff's glass front is the base of One Astor Place; the
    // photograph is the theatre glass above the storefronts.
    building: "One Astor Place",
    road: "West 45th Street",
    image: minskoff,
    imageHalf: minskoffHalf,
    width: 31,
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
    building: "Majestic Theatre",
    road: "West 44th Street",
    image: majestic,
    imageHalf: majesticHalf,
    width: 22,
    height: 17,
    y0: 5,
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
    width: 17,
    height: 19,
    label: "Imperial Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_45_St_Oct_2021_100.jpg",
  },
  {
    building: "Broadhurst Theatre",
    road: "West 44th Street",
    image: broadhurst,
    imageHalf: broadhurstHalf,
    width: null,
    height: 18.5,
    label: "Broadhurst Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2025",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_44_St_Jun_2025_12.jpg",
  },
  {
    building: "New Amsterdam Theatre",
    road: "West 42nd Street",
    image: newamsterdam,
    imageHalf: newamsterdamHalf,
    width: 26,
    height: 32,
    label: "New Amsterdam Theatre",
    author: "Andreas Praefcke",
    license: "CC BY 3.0",
    year: "2007",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_Amsterdam_Theatre_Mary_Poppins_2007_NYC.jpg",
  },
  {
    building: "Winter Garden Theatre",
    road: "Broadway",
    image: wintergarden,
    imageHalf: wintergardenHalf,
    width: 34,
    height: 18,
    label: "Winter Garden Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Winter_Garden_-_Beetlejuice_the_Musical_(48193414951).jpg",
  },
  {
    building: "Eugene O'Neill Theatre",
    road: "West 49th Street",
    image: oneill,
    imageHalf: oneillHalf,
    width: 28,
    height: 18.5,
    label: "Eugene O'Neill Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Eugene_O%27Neill_Theatre_-_Book_of_Mormon_(48295951286).jpg",
  },
  {
    building: "Al Hirschfeld Theatre",
    road: "West 45th Street",
    image: hirschfeld,
    imageHalf: hirschfeldHalf,
    width: null,
    height: 16.5,
    label: "Al Hirschfeld Theatre",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Al_Hirschfeld_Theatre_-_Moulin_Rouge_(48296061427).jpg",
  },
  {
    building: "Helen Hayes Theatre",
    road: "West 44th Street",
    image: hayes,
    imageHalf: hayesHalf,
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
    building: "Longacre Theatre",
    road: "West 48th Street",
    image: longacre,
    imageHalf: longacreHalf,
    width: 22,
    height: 6.5,
    partial: true,
    label: "Longacre Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_48_St_Dec_2021_21.jpg",
  },
  {
    building: "Lena Horne Theatre",
    road: "West 47th Street",
    image: lenahorne,
    imageHalf: lenahorneHalf,
    width: null,
    height: 18.5,
    label: "Lena Horne Theatre",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2022",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_47_St_Nov_2022_08.jpg",
  },
  {
    building: "Gerald Schoenfeld Theatre",
    road: "West 45th Street",
    image: schoenfeld,
    imageHalf: schoenfeldHalf,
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
    width: 24,
    height: 19.5,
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
    width: 26,
    height: 18,
    label: "Belasco Theatre",
    author: "Jazz Guy",
    license: "CC BY 2.0",
    year: "2008",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:A_great_day_in_Manhattan,_NYC._(2954271497).jpg",
  },
  {
    building: "Samuel J. Friedman Theatre",
    road: "West 47th Street",
    image: friedman,
    imageHalf: friedmanHalf,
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
    building: "Todd Haimes Theatre",
    road: "West 42nd Street",
    image: haimes,
    imageHalf: haimesHalf,
    width: 24,
    height: 26,
    label: "Todd Haimes Theatre",
    author: AJAY,
    license: "CC BY 4.0",
    year: "2026",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Todd_Haimes_Theatre_(55283572766).jpg",
  },
  {
    building: "Lyric Theatre",
    road: "West 43rd Street",
    image: lyric,
    imageHalf: lyricHalf,
    width: 30,
    height: 21,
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
    width: 26,
    height: 20,
    label: "New Victory Theater",
    author: AJAY,
    license: "CC BY 2.0",
    year: "2019",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_Victory_Theater_(48296064687).jpg",
  },
  {
    building: "Saint Malachy Catholic Church",
    road: "West 49th Street",
    image: malachy,
    imageHalf: malachyHalf,
    width: 22,
    height: 19,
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
    width: null,
    height: 9.5,
    y0: 10.5,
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
    width: 20,
    height: 36,
    y0: 6,
    partial: true,
    label: "The Algonquin Hotel",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:W_44_St_Sep_2021_14.jpg",
  },
  {
    building: "New York Marriott Marquis",
    road: "West 45th Street",
    image: marriott,
    imageHalf: marriottHalf,
    width: 30,
    height: 12.5,
    partial: true,
    label: "New York Marriott Marquis, Marquis Theatre front",
    author: "Epicgenius",
    license: "CC BY-SA 4.0",
    year: "2021",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Times_Sq_Nov_2021_09.jpg",
  },
  {
    building: "Ambassador Theatre",
    road: "West 49th Street",
    image: ambassador,
    imageHalf: ambassadorHalf,
    width: 20,
    height: 18.5,
    label: "Ambassador Theatre",
    author: "OptimumPx",
    license: "Public domain",
    year: "2010",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ambassador_Theatre_May_2010.jpg",
  },
  {
    building: "St. James Theatre",
    road: "West 44th Street",
    image: stjames,
    imageHalf: stjamesHalf,
    width: 28,
    height: 23.5,
    label: "St. James Theatre",
    author: "Andreas Praefcke",
    license: "CC BY 3.0",
    year: "2007",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:St_James_Theatre_NYC_2007.jpg",
  },
  {
    building: "Barrymore Theatre",
    road: "West 47th Street",
    image: barrymore,
    imageHalf: barrymoreHalf,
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
    width: 26,
    height: 17,
    partial: true,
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
    width: 24,
    height: 50,
    label: "American Airlines Theatre, New 42nd Street Building",
    author: "Beyond My Ken",
    license: "CC BY-SA 4.0",
    year: "2010",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_42nd_Street_Building.jpg",
  },
  // Beyond Midtown, as the island opened up: the same rule — a usable
  // straight-enough freely licensed photograph, or the procedural facade.
  {
    building: "Apollo Theater",
    road: "West 125th Street",
    image: apollo,
    imageHalf: apolloHalf,
    width: 17,
    height: 21,
    partial: true,
    label: "Apollo Theater, Harlem",
    author: "Witchblue",
    license: "CC BY 3.0",
    year: "2006",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Apollo_Theater,_Harlem_(November_2006).jpg",
  },
  {
    building: "Grand Central Terminal",
    road: "East 42nd Street",
    image: grandcentral,
    imageHalf: grandcentralHalf,
    width: 72,
    height: 27,
    partial: true,
    label: "Grand Central Terminal, 42nd Street front",
    author: "Fcb981",
    license: "CC BY-SA 3.0",
    year: "2008",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Grand_central_Station_Outside_Night.jpg",
  },
  {
    building: "Trinity Church",
    road: "Broadway",
    image: trinity,
    imageHalf: trinityHalf,
    width: 15,
    height: 32,
    partial: true,
    label: "Trinity Church, Broadway tower",
    author: "Gryffindor",
    license: "CC BY-SA 3.0",
    year: "2010",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Trinity_Church_NYC_003.JPG",
  },
  {
    building: "New York Stock Exchange",
    road: "Broad Street",
    image: nyse,
    imageHalf: nyseHalf,
    width: 30,
    height: 27,
    partial: true,
    label: "New York Stock Exchange, Broad Street colonnade",
    author: "Arild Vågen",
    license: "CC BY-SA 4.0",
    year: "2017",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:New_York_Stock_Exchange_August_2017_01.jpg",
  },
];

/** Buildings whose whole front is a photograph; partial fronts keep their
 * procedural marquee, screens and storefronts around the picture. */
export const PHOTO_BUILDINGS = new Set(
  PHOTO_FACADES.filter((f) => !f.partial).map((f) => f.building),
);
