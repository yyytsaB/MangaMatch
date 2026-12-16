// Theme vocabulary check for the query-evaluation harness.
//
// Retrieval queries genres with `genre` and everything else with `tag_in`;
// a name the catalogue doesn't know silently matches nothing (plain "Harem"
// did exactly that). This suite checks every genre, theme and free-text cue
// the app can emit against the catalogue's recorded GenreCollection and
// MediaTagCollection.
import { beforeAll, describe, expect, it } from "vitest";
import { catalogueSession } from "./catalogue-replay";
import {
  GENRE_OPTIONS,
  KEYWORD_THEME_NAMES,
  THEME_OPTIONS,
  anilistTagForTheme,
  inferThemesFromText,
  isGenre,
} from "@/lib/genres";

const VOCABULARY_QUERY = "query { GenreCollection MediaTagCollection { name isAdult } }";

let genres: Set<string>;
let tags: Map<string, { isAdult: boolean }>;

beforeAll(async () => {
  const session = catalogueSession("vocabulary", "catalogue-vocabulary");
  try {
    const res = await session.fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: VOCABULARY_QUERY, variables: {} }),
    });
    const { data } = await res.json();
    genres = new Set(data.GenreCollection);
    tags = new Map(data.MediaTagCollection.map((t: { name: string; isAdult: boolean }) => [t.name, t]));
  } finally {
    session.save();
  }
}, 60_000);

/** Where the app would send a theme: `genre` for real genres, `tag_in` otherwise. */
function unknownToCatalogue(theme: string): boolean {
  return isGenre(theme) ? !genres.has(theme) : !tags.has(anilistTagForTheme(theme));
}

describe("theme vocabulary matches the catalogue", () => {
  it("knows every genre offered in the filters", () => {
    expect(GENRE_OPTIONS.filter((g) => !genres.has(g))).toEqual([]);
  });

  it("knows the tag behind every theme offered in the filters", () => {
    expect(THEME_OPTIONS.filter(unknownToCatalogue)).toEqual([]);
  });

  it("knows every genre or tag a free-text wish can map to", () => {
    expect(KEYWORD_THEME_NAMES.filter(unknownToCatalogue)).toEqual([]);
  });

  it("never maps a wish or filter to an adult-only tag", () => {
    const adult = [...THEME_OPTIONS, ...KEYWORD_THEME_NAMES].filter(
      (theme) => !isGenre(theme) && tags.get(anilistTagForTheme(theme))?.isAdult
    );
    expect(adult).toEqual([]);
  });
});

// Mood phrases readers type; each must reach the themes that answer it.
const INTENTS: [phrase: string, mustInclude: string[]][] = [
  ["sad romance", ["Tragedy", "Romance"]],
  ["cozy slice of life", ["Iyashikei", "Slice of Life"]],
  ["zombie apocalypse", ["Zombie", "Post-Apocalyptic"]],
  ["reincarnated as a villainess", ["Isekai", "Villainess"]],
  ["boys love", ["Boys' Love"]],
  ["girls' love", ["Yuri"]],
  ["a cooking manga", ["Food"]],
  ["basketball", ["Basketball"]],
  ["time travel mystery", ["Time Manipulation", "Mystery"]],
  ["no romance, just fights", ["Action"]],
];

describe("mood phrases reach their themes", () => {
  it.each(INTENTS)("%j", (phrase, mustInclude) => {
    expect(inferThemesFromText(phrase)).toEqual(expect.arrayContaining(mustInclude));
  });

  it("drops negated themes", () => {
    expect(inferThemesFromText("scary but no gore")).not.toContain("Gore");
  });
});
