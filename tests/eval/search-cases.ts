// Seed queries for the Search evaluation harness (tests/eval/search-eval.test.ts).
//
// Each case is what a reader might type into Search. Expected AniList ids
// were checked against the live catalogue on 2026-12-16. Every successful
// response is also held to the global checks in the harness (no duplicate
// entries, no adult or Hentai entries, no novels, a bounded number of
// upstream requests), so edge cases only need to state what's special.

export type SearchCaseKind =
  | "title"
  | "alt-title"
  | "native"
  | "misspelling"
  | "punctuation"
  | "abbreviation"
  | "mood"
  | "edge"
  | "held-out";

export interface SearchCase {
  /** Stable slug; also the fixture file name. */
  id: string;
  kind: SearchCaseKind;
  query: string;
  /** Pages to request in order (default [1]); later pages must not repeat earlier entries. */
  pages?: number[];
  /** Recall target: any of these AniList ids must appear within the top `within` results. */
  expect?: { label: string; ids: number[]; within: number };
  /** HTTP status the route should answer with (default 200). */
  status?: number;
  minResults?: number;
  maxResults?: number;
  /** Share of results whose genres/themes include any of `themes`. */
  themeShare?: { themes: string[]; min: number };
  /**
   * Share of results that really carry one of `themes`: a listed genre, or a
   * listed tag the catalogue ranks at least STRONG_TAG_RANK for that title.
   */
  strongThemeShare?: { themes: string[]; min: number };
  /**
   * A gap the harness knows about but the app does not (yet) handle. The
   * suite fails if such a case starts passing, so it gets promoted.
   */
  knownGap?: string;
}

const BERSERK = 30002;
const ONE_PIECE = 30013;
const ATTACK_ON_TITAN = 53390;
const DEMON_SLAYER = 87216;
const FRIEREN = 118586;
const SPY_X_FAMILY = 108556;
const HUNTER_X_HUNTER = 30026;
const KAGUYA_SAMA = 86635;
const DR_STONE = 98416;
const CHAINSAW_MAN = 105778;
const JUJUTSU_KAISEN = 101517;
const MY_HERO_ACADEMIA = 85486;
const OSHI_NO_KO = 117195;
const FULLMETAL_ALCHEMIST = 30025;
const MONSTER = 30001;
const VAGABOND = 30656;
const SOLO_LEVELING = 105398;
const TOWER_OF_GOD = 85143;
const VINLAND_SAGA = 30642;
const DEATH_NOTE = 30021;
const HAIKYU = 65243;
const YOTSUBA = 30104;
const MOB_PSYCHO = 85189;
const DUNGEON_MESHI = 86082;
const PROMISED_NEVERLAND = 87423;
const PUNPUN = 34632;
const ONE_PUNCH_MAN = 74347;
// JoJo's parts are separate entries; any main part answers the query.
const JOJO_PARTS = [31517, 31630, 30872, 33006, 33008, 33009, 31706, 55515, 138072];

const top = (label: string, id: number | number[], within = 1) => ({
  label,
  ids: Array.isArray(id) ? id : [id],
  within,
});

export const SEARCH_CASES: SearchCase[] = [
  // Exact English / primary titles: the series itself should lead.
  { id: "title-berserk", kind: "title", query: "Berserk", expect: top("Berserk", BERSERK) },
  { id: "title-one-piece", kind: "title", query: "One Piece", expect: top("One Piece", ONE_PIECE) },
  { id: "title-chainsaw-man", kind: "title", query: "Chainsaw Man", expect: top("Chainsaw Man", CHAINSAW_MAN) },
  { id: "title-vagabond", kind: "title", query: "Vagabond", expect: top("Vagabond", VAGABOND) },
  { id: "title-monster", kind: "title", query: "Monster", expect: top("Monster", MONSTER) },
  { id: "title-solo-leveling", kind: "title", query: "Solo Leveling", expect: top("Solo Leveling", SOLO_LEVELING) },
  { id: "title-tower-of-god", kind: "title", query: "Tower of God", expect: top("Tower of God", TOWER_OF_GOD) },
  { id: "title-death-note", kind: "title", query: "Death Note", expect: top("Death Note", DEATH_NOTE) },
  { id: "title-mob-psycho", kind: "title", query: "Mob Psycho 100", expect: top("Mob Psycho 100", MOB_PSYCHO) },
  { id: "title-demon-slayer", kind: "title", query: "Demon Slayer", expect: top("Demon Slayer", DEMON_SLAYER) },
  { id: "title-frieren", kind: "title", query: "Frieren", expect: top("Frieren", FRIEREN) },
  { id: "title-dragon-pages", kind: "title", query: "Dragon", pages: [1, 2], minResults: 21 },

  // Romanized / alternative titles.
  { id: "alt-shingeki", kind: "alt-title", query: "Shingeki no Kyojin", expect: top("Attack on Titan", ATTACK_ON_TITAN) },
  { id: "alt-kimetsu", kind: "alt-title", query: "Kimetsu no Yaiba", expect: top("Demon Slayer", DEMON_SLAYER) },
  { id: "alt-sousou-no-frieren", kind: "alt-title", query: "Sousou no Frieren", expect: top("Frieren", FRIEREN) },
  { id: "alt-dungeon-meshi", kind: "alt-title", query: "Dungeon Meshi", expect: top("Delicious in Dungeon", DUNGEON_MESHI) },
  { id: "alt-yakusoku", kind: "alt-title", query: "Yakusoku no Neverland", expect: top("The Promised Neverland", PROMISED_NEVERLAND) },
  { id: "alt-goodnight-punpun", kind: "alt-title", query: "Goodnight Punpun", expect: top("Oyasumi Punpun", PUNPUN) },
  { id: "alt-boku-no-hero", kind: "alt-title", query: "boku no hero", expect: top("My Hero Academia", MY_HERO_ACADEMIA) },
  { id: "alt-hagane", kind: "alt-title", query: "Hagane no Renkinjutsushi", expect: top("Fullmetal Alchemist", FULLMETAL_ALCHEMIST) },
  { id: "alt-jojo", kind: "alt-title", query: "JoJo's Bizarre Adventure", expect: top("a JoJo part", JOJO_PARTS, 3) },

  // Native-script titles.
  { id: "native-shingeki", kind: "native", query: "進撃の巨人", expect: top("Attack on Titan", ATTACK_ON_TITAN) },
  { id: "native-berserk", kind: "native", query: "ベルセルク", expect: top("Berserk", BERSERK) },
  { id: "native-kimetsu", kind: "native", query: "鬼滅の刃", expect: top("Demon Slayer", DEMON_SLAYER) },
  { id: "native-one-piece", kind: "native", query: "ワンピース", expect: top("One Piece", ONE_PIECE) },
  { id: "native-frieren", kind: "native", query: "葬送のフリーレン", expect: top("Frieren", FRIEREN) },
  { id: "native-jujutsu", kind: "native", query: "呪術廻戦", expect: top("Jujutsu Kaisen", JUJUTSU_KAISEN) },
  { id: "native-solo-leveling", kind: "native", query: "나 혼자만 레벨업", expect: top("Solo Leveling", SOLO_LEVELING) },

  // Misspellings and run-together words.
  { id: "typo-berserkk", kind: "misspelling", query: "berserkk", expect: top("Berserk", BERSERK) },
  { id: "typo-solo-levling", kind: "misspelling", query: "solo levling", expect: top("Solo Leveling", SOLO_LEVELING) },
  { id: "typo-kimetsu-no-yaba", kind: "misspelling", query: "kimetsu no yaba", expect: top("Demon Slayer", DEMON_SLAYER) },
  { id: "typo-hunterxhunter", kind: "misspelling", query: "hunterxhunter", expect: top("Hunter x Hunter", HUNTER_X_HUNTER) },
  { id: "typo-jojos", kind: "misspelling", query: "jojos bizarre adventure", expect: top("a JoJo part", JOJO_PARTS, 3) },
  { id: "typo-vinland-sega", kind: "misspelling", query: "vinland sega", expect: top("Vinland Saga", VINLAND_SAGA) },
  { id: "typo-one-peice", kind: "misspelling", query: "one peice", expect: top("One Piece", ONE_PIECE) },
  { id: "typo-chainsawman", kind: "misspelling", query: "chainsawman", expect: top("Chainsaw Man", CHAINSAW_MAN) },
  { id: "typo-deathnote", kind: "misspelling", query: "deathnote", expect: top("Death Note", DEATH_NOTE) },
  { id: "typo-attack-on-titen", kind: "misspelling", query: "attack on titen", expect: top("Attack on Titan", ATTACK_ON_TITAN) },
  { id: "typo-fma-brotherhood", kind: "misspelling", query: "fullmetal alchemist brotherhood", expect: top("Fullmetal Alchemist", FULLMETAL_ALCHEMIST) },
  { id: "typo-frieren-apostrophe", kind: "misspelling", query: "frieren beyond journeys end", expect: top("Frieren", FRIEREN) },
  { id: "typo-haikyuu", kind: "misspelling", query: "haikyuu", expect: top("Haikyu!!", HAIKYU) },

  // Punctuation, case, spacing and character width.
  { id: "punct-kaguya", kind: "punctuation", query: "Kaguya-sama: Love is War", expect: top("Kaguya-sama", KAGUYA_SAMA) },
  { id: "punct-kaguya-plain", kind: "punctuation", query: "kaguya sama love is war", expect: top("Kaguya-sama", KAGUYA_SAMA) },
  { id: "punct-dr-stone", kind: "punctuation", query: "dr stone", expect: top("Dr. Stone", DR_STONE) },
  { id: "punct-times-sign", kind: "punctuation", query: "Hunter × Hunter", expect: top("Hunter x Hunter", HUNTER_X_HUNTER) },
  { id: "punct-spy-family", kind: "punctuation", query: "spy family", expect: top("Spy x Family", SPY_X_FAMILY) },
  { id: "punct-oshi-no-ko", kind: "punctuation", query: "oshi no ko", expect: top("[Oshi no Ko]", OSHI_NO_KO) },
  { id: "punct-yotsuba", kind: "punctuation", query: "yotsuba", expect: top("Yotsuba&!", YOTSUBA) },
  { id: "punct-fullwidth", kind: "punctuation", query: "ＢＥＲＳＥＲＫ", expect: top("Berserk", BERSERK) },
  { id: "punct-padded-caps", kind: "punctuation", query: "   BERSERK   ", expect: top("Berserk", BERSERK) },

  // Fan abbreviations (the catalogue lists many as synonyms).
  { id: "abbr-aot", kind: "abbreviation", query: "AoT", expect: top("Attack on Titan", ATTACK_ON_TITAN) },
  { id: "abbr-jjk", kind: "abbreviation", query: "JJK", expect: top("Jujutsu Kaisen", JUJUTSU_KAISEN) },
  { id: "abbr-mha", kind: "abbreviation", query: "MHA", expect: top("My Hero Academia", MY_HERO_ACADEMIA) },
  { id: "abbr-hxh", kind: "abbreviation", query: "HxH", expect: top("Hunter x Hunter", HUNTER_X_HUNTER) },
  { id: "abbr-opm", kind: "abbreviation", query: "OPM", expect: top("One-Punch Man", ONE_PUNCH_MAN) },

  // Genre and mood phrases typed into Search.
  { id: "mood-isekai", kind: "mood", query: "isekai", minResults: 10, themeShare: { themes: ["Isekai"], min: 0.5 } },
  { id: "mood-sad-romance", kind: "mood", query: "sad romance", minResults: 5, themeShare: { themes: ["Romance"], min: 0.8 }, strongThemeShare: { themes: ["Tragedy"], min: 0.8 } },
  { id: "mood-cozy-slice-of-life", kind: "mood", query: "cozy slice of life", minResults: 5, themeShare: { themes: ["Slice of Life"], min: 0.8 }, strongThemeShare: { themes: ["Iyashikei"], min: 0.6 } },
  { id: "mood-zombie-apocalypse", kind: "mood", query: "zombie apocalypse", minResults: 5, themeShare: { themes: ["Zombie", "Post-Apocalyptic", "Horror"], min: 0.8 }, strongThemeShare: { themes: ["Zombie"], min: 0.8 } },
  { id: "mood-hentai", kind: "mood", query: "hentai" },

  // Held out: added after the fixes above, to check they generalise rather
  // than fit the cases they were designed against.
  { id: "held-atack-on-titan", kind: "held-out", query: "atack on titan", expect: top("Attack on Titan", ATTACK_ON_TITAN) },
  { id: "held-jujutsu-kaisn", kind: "held-out", query: "jujutsu kaisn", expect: top("Jujutsu Kaisen", JUJUTSU_KAISEN) },
  { id: "held-tokyo-goul", kind: "held-out", query: "tokyo goul", expect: top("Tokyo Ghoul", 63327) },
  { id: "held-bluelock", kind: "held-out", query: "bluelock", expect: top("Blue Lock", 106130) },
  { id: "held-onepunchman", kind: "held-out", query: "onepunchman", expect: top("One-Punch Man", ONE_PUNCH_MAN), knownGap: "The title is hyphenated (\"One-Punch\"), so neither prefix retry (\"onepunc\", \"onepun\") starts a title word." },
  { id: "held-slamdunk", kind: "held-out", query: "slamdunk", expect: top("Slam Dunk", 30051) },
  { id: "held-sakamoto-dayz", kind: "held-out", query: "sakamoto dayz", expect: top("Sakamoto Days", 125828) },
  { id: "held-dandandan", kind: "held-out", query: "dandandan", expect: top("Dandadan", 132029), knownGap: "Exact search leads with an obscure \"Dandan\"; ranking only lifts titles containing the typed phrase." },
  { id: "held-spy-x-famly", kind: "held-out", query: "spy x famly", expect: top("Spy x Family", SPY_X_FAMILY) },
  { id: "held-naruot", kind: "held-out", query: "naruot", expect: top("Naruto", 30011), knownGap: "Transposed letters in a 6-letter word: too short for prefix retries, and no other word to fall back on." },
  { id: "held-vagabound", kind: "held-out", query: "vagabound", expect: top("Vagabond", VAGABOND) },
  { id: "held-monstr", kind: "held-out", query: "monstr", expect: top("Monster", MONSTER), knownGap: "Exact search finds one unrelated title, so the typo fallback never runs." },
  { id: "held-berzerk", kind: "held-out", query: "berzerk", expect: top("Berserk", BERSERK), knownGap: "A substituted letter early in a single word; the prefixes tried (\"berze\", \"berz\") start no title." },
  { id: "held-dress-up-darling", kind: "held-out", query: "my dress up darling", expect: top("My Dress-Up Darling", 101583) },
  { id: "held-kagurabachi", kind: "held-out", query: "Kagurabachi", expect: top("Kagurabachi", 169355) },
  { id: "held-bleach", kind: "held-out", query: "bleach", expect: top("Bleach", 30012) },
  { id: "held-gachiakuta", kind: "held-out", query: "gachiakuta", expect: top("Gachiakuta", 144946) },
  { id: "held-akira", kind: "held-out", query: "Akira", expect: top("Akira", 30664) },
  { id: "held-time-loop-mystery", kind: "held-out", query: "time loop mystery", minResults: 5, strongThemeShare: { themes: ["Time Loop"], min: 0.6 } },
  { id: "held-cooking-manga", kind: "held-out", query: "cooking manga", minResults: 5, strongThemeShare: { themes: ["Food"], min: 0.6 } },
  { id: "held-vampire-romance", kind: "held-out", query: "vampire romance", minResults: 5, strongThemeShare: { themes: ["Vampire"], min: 0.6 } },

  // Edge cases: blank, oversized, special characters and injection attempts.
  { id: "edge-empty", kind: "edge", query: "", status: 400 },
  { id: "edge-whitespace", kind: "edge", query: "   ", maxResults: 0 },
  { id: "edge-symbols", kind: "edge", query: "%%%", maxResults: 0 },
  { id: "edge-emoji", kind: "edge", query: "🔥🔥", maxResults: 0 },
  { id: "edge-html", kind: "edge", query: "<script>alert(1)</script>" },
  { id: "edge-sql", kind: "edge", query: "'; DROP TABLE Manga; --" },
  { id: "edge-graphql", kind: "edge", query: '") { id } } query { Viewer { id', maxResults: 20 },
  { id: "edge-path-traversal", kind: "edge", query: "../../etc/passwd" },
  { id: "edge-very-long", kind: "edge", query: "one piece ".repeat(120).trim() },
];
