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
  | "edge";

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
const JOJO_PARTS = [55515, 33008, 138072];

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
  { id: "title-demon-slayer", kind: "title", query: "Demon Slayer", expect: top("Demon Slayer", DEMON_SLAYER), knownGap: 'An obscure title with "Demon Slayer" in a synonym outranks the series.' },
  { id: "title-frieren", kind: "title", query: "Frieren", expect: top("Frieren", FRIEREN) },
  { id: "title-dragon-pages", kind: "title", query: "Dragon", pages: [1, 2], minResults: 21 },

  // Romanized / alternative titles.
  { id: "alt-shingeki", kind: "alt-title", query: "Shingeki no Kyojin", expect: top("Attack on Titan", ATTACK_ON_TITAN) },
  { id: "alt-kimetsu", kind: "alt-title", query: "Kimetsu no Yaiba", expect: top("Demon Slayer", DEMON_SLAYER) },
  { id: "alt-sousou-no-frieren", kind: "alt-title", query: "Sousou no Frieren", expect: top("Frieren", FRIEREN) },
  { id: "alt-dungeon-meshi", kind: "alt-title", query: "Dungeon Meshi", expect: top("Delicious in Dungeon", DUNGEON_MESHI) },
  { id: "alt-yakusoku", kind: "alt-title", query: "Yakusoku no Neverland", expect: top("The Promised Neverland", PROMISED_NEVERLAND) },
  { id: "alt-goodnight-punpun", kind: "alt-title", query: "Goodnight Punpun", expect: top("Oyasumi Punpun", PUNPUN) },
  { id: "alt-boku-no-hero", kind: "alt-title", query: "boku no hero", expect: top("My Hero Academia", MY_HERO_ACADEMIA), knownGap: 'Low-popularity exact matches ("Boku no Hero" one-shots) outrank My Hero Academia.' },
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
  { id: "typo-one-peice", kind: "misspelling", query: "one peice", expect: top("One Piece", ONE_PIECE), knownGap: 'Fallback only retries words of 4+ letters; "peice" alone finds nothing.' },
  { id: "typo-chainsawman", kind: "misspelling", query: "chainsawman", expect: top("Chainsaw Man", CHAINSAW_MAN), knownGap: "A run-together single word gets no fallback terms at all." },
  { id: "typo-deathnote", kind: "misspelling", query: "deathnote", expect: top("Death Note", DEATH_NOTE), knownGap: "A run-together single word gets no fallback terms at all." },
  { id: "typo-attack-on-titen", kind: "misspelling", query: "attack on titen", expect: top("Attack on Titan", ATTACK_ON_TITAN), knownGap: 'Fallback searches "attack" by relevance; the series is not in its first 10.' },
  { id: "typo-fma-brotherhood", kind: "misspelling", query: "fullmetal alchemist brotherhood", expect: top("Fullmetal Alchemist", FULLMETAL_ALCHEMIST), knownGap: "Fallback ties are broken by request order, not popularity." },
  { id: "typo-frieren-apostrophe", kind: "misspelling", query: "frieren beyond journeys end", expect: top("Frieren", FRIEREN) },
  { id: "typo-haikyuu", kind: "misspelling", query: "haikyuu", expect: top("Haikyu!!", HAIKYU), knownGap: 'Two one-shots titled exactly "Haikyuu!!" outrank the series.' },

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
  { id: "mood-sad-romance", kind: "mood", query: "sad romance", minResults: 5, themeShare: { themes: ["Tragedy", "Drama"], min: 0.6 }, knownGap: 'Mood phrases are searched as titles ("Romance"), not as themes.' },
  { id: "mood-cozy-slice-of-life", kind: "mood", query: "cozy slice of life", minResults: 5, themeShare: { themes: ["Slice of Life"], min: 0.8 }, knownGap: "Mood phrases are searched as titles, not as themes." },
  { id: "mood-zombie-apocalypse", kind: "mood", query: "zombie apocalypse", minResults: 5, themeShare: { themes: ["Zombie", "Post-Apocalyptic", "Horror"], min: 0.8 }, knownGap: "Two title hits suppress any theme-based results." },
  { id: "mood-hentai", kind: "mood", query: "hentai" },

  // Edge cases: blank, oversized, special characters and injection attempts.
  { id: "edge-empty", kind: "edge", query: "", status: 400 },
  { id: "edge-whitespace", kind: "edge", query: "   ", maxResults: 0 },
  { id: "edge-symbols", kind: "edge", query: "%%%", maxResults: 0 },
  { id: "edge-emoji", kind: "edge", query: "🔥🔥", maxResults: 0 },
  { id: "edge-html", kind: "edge", query: "<script>alert(1)</script>" },
  { id: "edge-sql", kind: "edge", query: "'; DROP TABLE Manga; --", knownGap: "The catalogue firewall rejects the term (403) and Search reports an outage." },
  { id: "edge-graphql", kind: "edge", query: '") { id } } query { Viewer { id', maxResults: 20 },
  { id: "edge-very-long", kind: "edge", query: "one piece ".repeat(120).trim() },
];
