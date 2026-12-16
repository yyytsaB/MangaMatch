import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
let anilist: typeof import("@/lib/anilist");
let searchManga: typeof anilist.searchManga;
let getBrowseManga: typeof anilist.getBrowseManga;
let getMediaRecommendations: typeof anilist.getMediaRecommendations;
let getCandidatePool: typeof anilist.getCandidatePool;
let searchMangaPage: typeof anilist.searchMangaPage;
let getBrowsePage: typeof anilist.getBrowsePage;
let getUserMangaList: typeof anilist.getUserMangaList;

interface FetchCall {
  url: string;
  query: string;
  variables: Record<string, unknown>;
}

function mediaFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 30002,
    siteUrl: "https://anilist.co/manga/30002",
    title: { romaji: "Berserk", english: "Berserk EN" },
    genres: ["Action", "Drama"],
    coverImage: {
      extraLarge: "https://img/extra.jpg",
      large: "https://img/large.jpg",
    },
    description: "<p>A <i>dark</i> fantasy.</p>  ",
    status: "RELEASING",
    chapters: 374,
    volumes: 41,
    averageScore: 94,
    startDate: { year: 1989, month: 8, day: 25 },
    endDate: { year: null, month: null, day: null },
    staff: {
      edges: [
        { role: "Story & Art", node: { name: { full: "Kentarou Miura" } } },
        { role: "Assistant", node: { name: { full: "Ignore Me" } } },
      ],
    },
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

function pageResponse(media: unknown[]) {
  return jsonResponse({ data: { Page: { media } } });
}

let calls: FetchCall[];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  anilist = await import("@/lib/anilist");
  ({ searchManga, getBrowseManga, getMediaRecommendations, getCandidatePool, searchMangaPage, getBrowsePage, getUserMangaList } = anilist);
  calls = [];
  fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, query: body.query, variables: body.variables });
    return pageResponse([mediaFixture()]);
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("searchManga", () => {
  it("returns an empty list without calling the API for blank queries", async () => {
    expect(await searchManga("")).toEqual([]);
    expect(await searchManga("   ")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the search term to AniList and maps the response", async () => {
    const results = await searchManga("berserk");

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://graphql.anilist.co");
    expect(calls[0].variables).toEqual({ search: "berserk", page: 1 });
    expect(calls[0].query).toContain("isAdult: false");
    expect(results).toEqual([
      {
        anilistId: 30002,
        title: "Berserk EN",
        genres: ["Action", "Drama"],
        coverUrl: "https://img/extra.jpg",
        synopsis: "A dark fantasy.",
        status: "RELEASING",
        authors: ["Kentarou Miura"],
        publishedFrom: "1989-08-25",
        publishedTo: null,
        chapters: 374,
        volumes: 41,
        score: 9.4,
        siteUrl: "https://anilist.co/manga/30002",
      },
    ]);
  });

  it("falls back and normalizes missing fields", async () => {
    fetchMock.mockResolvedValueOnce(
      pageResponse([
        mediaFixture({
          title: { romaji: "Romaji Only", english: null },
          genres: null,
          coverImage: { extraLarge: null, large: "https://img/large.jpg" },
          description: null,
          status: null,
          chapters: null,
          volumes: null,
          averageScore: null,
          startDate: { year: 2001, month: null, day: null },
          endDate: { year: null, month: 3, day: 4 },
          staff: undefined,
          siteUrl: null,
        }),
      ])
    );

    const [result] = await searchManga("x");

    expect(result.title).toBe("Romaji Only");
    expect(result.genres).toEqual([]);
    expect(result.coverUrl).toBe("https://img/large.jpg");
    expect(result.synopsis).toBeNull();
    expect(result.authors).toEqual([]);
    expect(result.publishedFrom).toBe("2001-01-01");
    expect(result.publishedTo).toBeNull();
    expect(result.score).toBeNull();
    expect(result.siteUrl).toBeNull();
  });

  it("throws when AniList replies HTTP 200 with GraphQL errors", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ errors: [{ message: "Bad query" }] })
    );

    await expect(searchManga("x")).rejects.toThrow(/AniList GraphQL error/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry non-transient HTTP errors", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 404));

    await expect(searchManga("x")).rejects.toThrow(
      /AniList API error: 404/
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries transient errors and returns the eventual success", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 429))
      .mockResolvedValueOnce(pageResponse([mediaFixture({ id: 7 })]));

    const pending = searchManga("x");
    await vi.runAllTimersAsync();
    const results = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results[0].anilistId).toBe(7);
  });

  it("gives up after the retry limit on persistent transient errors", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(jsonResponse({}, 503));

    const failure = expect(searchManga("x")).rejects.toThrow(/AniList API error: 503/);
    await vi.runAllTimersAsync();
    await failure;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("caches successful searches briefly, without conflating different terms", async () => {
    vi.useFakeTimers();
    const first = await searchManga("berserk");
    expect(await searchManga("berserk")).toEqual(first);
    await searchManga("monster");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(120_000);
    await searchManga("berserk");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("shares one cache entry across case and spacing variants of the same term", async () => {
    await searchManga("Berserk");
    await searchManga("  berserk ");
    await searchManga("BERSERK");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps light novels out of search results", async () => {
    await searchManga("overlord");
    expect(calls[0].query).toMatch(/format_not_in:\s*\[NOVEL\]/);
  });

  it("never surfaces spoiler or adult tags as genre chips", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([mediaFixture({
      tags: [
        { name: "Gore", rank: 90 },
        { name: "Time Skip", rank: 80, isMediaSpoiler: true },
        { name: "Tragedy", rank: 70, isGeneralSpoiler: true },
        { name: "Large Breasts", rank: 60, isAdult: true },
      ],
    })]));

    const [result] = await searchManga("berserk");

    expect(result.genres).toEqual(["Action", "Drama", "Gore"]);
    expect(result.matureThemes).toBe(true);
  });

  it("retries a term the catalogue's firewall rejects as plain words, once", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}), text: async () => "<!DOCTYPE html>" } as Response)
      .mockResolvedValueOnce(pageResponse([]));

    const page = await searchMangaPage("'; DROP TABLE Manga; --");

    expect(page).toEqual({ results: [], hasNextPage: false });
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)).variables)).toEqual([
      { search: "'; DROP TABLE Manga; --", page: 1 },
      { search: "drop table manga", page: 1 },
    ]);
  });

  it("still reports a 403 for a term that has no punctuation to drop", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({}), text: async () => "blocked" } as Response);

    await expect(searchManga("berserk")).rejects.toThrow(/AniList API error: 403/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sets a fresh deadline for every upstream attempt", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 429));

    const pending = searchManga("x");
    await vi.runAllTimersAsync();
    await pending;

    expect(timeout).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([, init]) => init.signal)).toEqual(timeout.mock.results.map(({ value }) => value));
  });
});

describe("search ranking", () => {
  const ayashiya = mediaFixture({
    id: 86209,
    title: { romaji: "Ayashiya", english: null, native: "あやしや" },
    synonyms: ["Ayashiya The Demon Slayer"],
    popularity: 360,
  });
  const unrelated = mediaFixture({ id: 5, title: { romaji: "Something Else", english: null }, popularity: 900000 });
  const kimetsu = mediaFixture({
    id: 87216,
    title: { romaji: "Kimetsu no Yaiba", english: "Demon Slayer: Kimetsu no Yaiba", native: "鬼滅の刃" },
    popularity: 214029,
  });

  it("leads with the most-read titles containing the search, keeping the rest in catalogue order", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([ayashiya, unrelated, kimetsu]));

    const results = await searchManga("Demon Slayer");

    expect(results.map((r) => r.anilistId)).toEqual([87216, 86209, 5]);
  });

  it("prefers a popular series over obscure exact-title one-shots", async () => {
    const oneShot = mediaFixture({ id: 1, title: { romaji: "Haikyuu!!", english: null }, popularity: 575 });
    const series = mediaFixture({ id: 65243, title: { romaji: "Haikyuu!!", english: "Haikyu!!" }, popularity: 103707 });
    fetchMock.mockResolvedValueOnce(pageResponse([oneShot, series]));

    expect((await searchManga("haikyuu")).map((r) => r.anilistId)).toEqual([65243, 1]);
  });

  it("matches native-script searches inside unspaced titles", async () => {
    const gaiden = mediaFixture({ id: 2, title: { romaji: "Kimetsu no Yaiba: Gaiden", english: null, native: "鬼滅の刃 外伝" }, popularity: 7960 });
    fetchMock.mockResolvedValueOnce(pageResponse([unrelated, gaiden, kimetsu]));

    expect((await searchManga("鬼滅の刃")).map((r) => r.anilistId)).toEqual([87216, 2, 5]);
  });

  it("asks the catalogue for popularity, synonyms and native titles", async () => {
    await searchManga("berserk");
    expect(calls[0].query).toMatch(/\bpopularity\b/);
    expect(calls[0].query).toMatch(/\bsynonyms\b/);
    expect(calls[0].query).toMatch(/\bnative\b/);
  });
});

describe("mood searches", () => {
  function aliasResponse(byAlias: Record<string, unknown[]>) {
    return jsonResponse({
      data: Object.fromEntries(Object.entries(byAlias).map(([alias, media]) => [alias, { media }])),
    });
  }
  const yourLie = mediaFixture({ id: 10, title: { romaji: "Shigatsu wa Kimi no Uso", english: "Your Lie in April" }, genres: ["Drama", "Romance"] });
  const orange = mediaFixture({ id: 11, title: { romaji: "orange", english: "Orange" }, genres: ["Drama", "Romance"] });

  it("answers a mood phrase that matches no title with popular titles carrying its themes, in one extra request", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([])).mockResolvedValueOnce(aliasResponse({ themed: [yourLie, orange] }));

    const page = await searchMangaPage("sad romance");

    expect(page).toEqual({ results: [expect.objectContaining({ anilistId: 10 }), expect.objectContaining({ anilistId: 11 })], hasNextPage: false, themes: ["Tragedy", "Romance"] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const themed = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(themed.variables).toEqual({ themeGenres: ["Romance"], themeTags: ["Tragedy"] });
    expect(themed.query).toMatch(/sort:\s*\[?POPULARITY_DESC/);
    expect(themed.query).toMatch(/format_in:\s*\[MANGA\]/);
    expect(themed.query).toContain("isAdult: false");
    // A tag only answers the mood when the title is really about it.
    expect(themed.query).toMatch(/minimumTagRank:\s*60/);
  });

  it("tops up a sparse mood search after its title hits, without repeats", async () => {
    const walkingCat = mediaFixture({ id: 12, title: { romaji: "The Walking Cat", english: null }, synonyms: ["zombie apocalypse cat"] });
    fetchMock
      .mockResolvedValueOnce(pageResponse([walkingCat, yourLie]))
      .mockResolvedValueOnce(aliasResponse({ themed: [yourLie, orange] }));

    const page = await searchMangaPage("zombie apocalypse");

    expect(page.results.map((r) => r.anilistId)).toEqual([12, 10, 11]);
    expect(page.themes).toEqual(["Zombie", "Post-Apocalyptic"]);
    const themed = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(themed.variables).toEqual({ themeTags: ["Zombie", "Post-Apocalyptic"] });
  });

  it("leaves title searches with few results alone", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([orange]));

    const page = await searchMangaPage("Goodnight Punpun");

    expect(page).toEqual({ results: [expect.objectContaining({ anilistId: 11 })], hasNextPage: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("catalogue pagination", () => {
  function pagedResponse(media: unknown[], hasNextPage: boolean) {
    return jsonResponse({ data: { Page: { pageInfo: { hasNextPage }, media } } });
  }

  it("fetches a later search page and reports whether more remain", async () => {
    fetchMock.mockResolvedValueOnce(pagedResponse([mediaFixture({ id: 5 })], true));

    const page = await searchMangaPage("berserk", 2);

    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).variables).toEqual({ search: "berserk", page: 2 });
    expect(page).toEqual({ results: [expect.objectContaining({ anilistId: 5 })], hasNextPage: true });
  });

  it("asks AniList for page info and 20 titles per page", async () => {
    await searchMangaPage("berserk");
    await getBrowsePage("trending");

    for (const call of calls) {
      expect(call.query).toContain("pageInfo { hasNextPage }");
      expect(call.query).toContain("perPage: 20");
    }
  });

  it("only falls back on typos for the first page", async () => {
    fetchMock.mockResolvedValueOnce(pagedResponse([], false));

    expect(await searchMangaPage("solo levling", 2)).toEqual({ results: [], hasNextPage: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("pages browse tabs and caches each page separately", async () => {
    fetchMock.mockResolvedValue(pagedResponse([mediaFixture()], true));

    await getBrowsePage("popular", "Romance", 1);
    await getBrowsePage("popular", "Romance", 2);
    const again = await getBrowsePage("popular", "Romance", 2);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)).variables.page)).toEqual([1, 2]);
    expect(again.hasNextPage).toBe(true);
  });

  it("treats missing page info as the last page", async () => {
    expect((await getBrowsePage("trending")).hasNextPage).toBe(false);
  });
});

describe("searchManga typo fallback", () => {
  function aliasResponse(byAlias: Record<string, unknown[]>) {
    return jsonResponse({
      data: Object.fromEntries(Object.entries(byAlias).map(([alias, media]) => [alias, { media }])),
    });
  }
  const soloLeveling = mediaFixture({ id: 1, title: { romaji: "Na Honjaman Level Up", english: "Solo Leveling" } });
  const swordMaster = mediaFixture({ id: 2, title: { romaji: "Na Honja Sword Master", english: null } });
  const demonSlayer = mediaFixture({ id: 3, title: { romaji: "Kimetsu no Yaiba", english: "Demon Slayer: Kimetsu no Yaiba" } });

  it("retries a misspelled multi-word search by its longest words, keeping only close matches", async () => {
    fetchMock
      .mockResolvedValueOnce(pageResponse([]))
      .mockResolvedValueOnce(aliasResponse({ v0: [], v1: [swordMaster, soloLeveling] }));

    const results = await searchManga("Solo Levling");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const fallback = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(fallback.variables).toEqual({ s0: "levling", s1: "solo" });
    expect(fallback.query).toMatch(/format_not_in:\s*\[NOVEL\]/);
    expect(results.map((r) => r.title)).toEqual(["Solo Leveling"]);
  });

  it("matches alternate (romaji) titles when ranking fallback results", async () => {
    fetchMock
      .mockResolvedValueOnce(pageResponse([]))
      .mockResolvedValueOnce(aliasResponse({ v0: [demonSlayer], v1: [] }));

    const results = await searchManga("kimetsu no yaba");

    expect(results.map((r) => r.anilistId)).toEqual([3]);
  });

  it("splits run-together 'X x Y' titles and trims a doubled last letter", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([])).mockResolvedValueOnce(aliasResponse({}));
    await searchManga("hunterxhunter");
    fetchMock.mockResolvedValueOnce(pageResponse([])).mockResolvedValueOnce(aliasResponse({}));
    await searchManga("berserkk");

    const variants = fetchMock.mock.calls
      .map(([, init]) => JSON.parse(String(init.body)).variables)
      .filter((v) => !("search" in v))
      .flatMap((v) => Object.values(v));
    expect(variants).toEqual(expect.arrayContaining(["hunter x hunter", "berserk"]));
  });

  it("tries a typed possessive without its apostrophe ('jojos' → 'jojo') first", () => {
    expect(anilist.fallbackSearchTerms("jojos bizarre adventure")[0]).toBe("jojo bizarre adventure");
  });

  it("tries prefixes of a run-together word ('chainsawman', 'deathnote')", () => {
    expect(anilist.fallbackSearchTerms("chainsawman")).toContain("chainsa");
    expect(anilist.fallbackSearchTerms("deathnote")).toContain("death");
  });

  it("retries short words alone too ('one peice' → 'one')", () => {
    expect(anilist.fallbackSearchTerms("one peice")).toContain("one");
  });

  it("orders fallback searches by popularity, so the famous series is within reach", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([])).mockResolvedValueOnce(aliasResponse({}));
    await searchManga("attack on titen");

    const fallback = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(fallback.query).toMatch(/sort:\s*\[?POPULARITY_DESC/);
    expect(fallback.query).toMatch(/\bpopularity\b/);
  });

  it("breaks near-equal fallback matches by popularity", async () => {
    // Scores 0.778 against the series' 0.756 — a hair, not a better match.
    const prototype = mediaFixture({
      id: 62409,
      title: { romaji: "Hagane no Renkinjutsushi: Prototype", english: null },
      synonyms: ["Fullmetal Alchemist: The Prototype"],
      popularity: 1674,
    });
    const fma = mediaFixture({ id: 30025, title: { romaji: "Hagane no Renkinjutsushi", english: "Fullmetal Alchemist" }, popularity: 82140 });
    fetchMock
      .mockResolvedValueOnce(pageResponse([]))
      .mockResolvedValueOnce(aliasResponse({ v0: [], v1: [prototype, fma] }));

    const results = await searchManga("fullmetal alchemist brotherhood");

    expect(results.map((r) => r.anilistId)).toEqual([30025, 62409]);
  });

  it("does not spend extra requests when the first search finds something", async () => {
    await searchManga("berserk");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches the fallback outcome so repeated typos cost nothing extra", async () => {
    fetchMock
      .mockResolvedValueOnce(pageResponse([]))
      .mockResolvedValueOnce(aliasResponse({ v0: [], v1: [soloLeveling] }));

    await searchManga("solo levling");
    const again = await searchManga("Solo  Levling");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(again.map((r) => r.anilistId)).toEqual([1]);
  });

  it("still returns an empty list when the fallback request fails", async () => {
    fetchMock.mockResolvedValueOnce(pageResponse([])).mockResolvedValueOnce(jsonResponse({}, 400));
    expect(await searchManga("solo levling")).toEqual([]);
  });
});

describe("getBrowseManga", () => {
  it.each([
    ["trending", ["TRENDING_DESC"]],
    ["popular", ["POPULARITY_DESC"]],
    ["top-rated", ["SCORE_DESC"]],
  ] as const)("maps sort %s to %j", async (sort, expected) => {
    await getBrowseManga(sort);
    expect(calls[0].variables.sort).toEqual(expected);
  });

  it("passes a real genre through and treats 'All' / undefined as no filter", async () => {
    await getBrowseManga("trending", "Romance");
    await getBrowseManga("trending", "All");
    await getBrowseManga("trending");

    expect(calls[0].variables.genre).toBe("Romance");
    expect(calls[1].variables.genre).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("keeps light novels out of browse tabs", async () => {
    await getBrowseManga("popular");
    expect(calls[0].query).toMatch(/format_not_in:\s*\[NOVEL\]/);
  });

  it("caches browse by sort and genre, but not after the TTL", async () => {
    vi.useFakeTimers();
    await getBrowseManga("trending", "Romance");
    await getBrowseManga("trending", "Romance");
    await getBrowseManga("trending", "Action");
    await getBrowseManga("popular", "Romance");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(120_000);
    await getBrowseManga("trending", "Romance");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("getMediaRecommendations", () => {
  function recResponse(nodes: unknown[]) {
    return jsonResponse({ data: { Media: { recommendations: { nodes } } } });
  }

  it("maps community recommendations, skipping null entries", async () => {
    fetchMock.mockResolvedValueOnce(
      recResponse([
        { mediaRecommendation: mediaFixture({ id: 1 }) },
        { mediaRecommendation: mediaFixture({ id: 2, isAdult: true }) },
        { mediaRecommendation: mediaFixture({ id: 3, genres: ["Hentai"] }) },
        { mediaRecommendation: null },
        {},
      ])
    );

    const results = await getMediaRecommendations(30002);

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sentBody.variables).toEqual({ id: 30002 });
    expect(sentBody.query).toMatch(/Media\(.*isAdult: false/);
    expect(sentBody.query).toMatch(/mediaRecommendation\s*\{[^}]*\bisAdult\b/);
    expect(results.map((r) => r.anilistId)).toEqual([1]);
  });

  it("keeps only real manga series out of community recommendations", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      data: { Media: { recommendations: { nodes: [
        { mediaRecommendation: mediaFixture({ id: 1, format: "MANGA" }) },
        { mediaRecommendation: mediaFixture({ id: 2, format: "NOVEL" }) },
        { mediaRecommendation: mediaFixture({ id: 3, format: "ONE_SHOT" }) },
      ] } } },
    }));

    const results = await getMediaRecommendations(30002);
    expect(results.map((r) => r.anilistId)).toEqual([1]);
    const sentQuery: string = JSON.parse(String(fetchMock.mock.calls[0][1].body)).query;
    expect(sentQuery.split(/\s+/)).toContain("format");
  });

  it("returns an empty list when the media has no recommendations", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { Media: null } }));
    expect(await getMediaRecommendations(1)).toEqual([]);
  });

  it("swallows HTTP errors, GraphQL errors and network failures", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 404));
    expect(await getMediaRecommendations(1)).toEqual([]);

    fetchMock.mockResolvedValueOnce(jsonResponse({ errors: [{}] }));
    expect(await getMediaRecommendations(1)).toEqual([]);

    fetchMock.mockRejectedValueOnce(new Error("network down"));
    expect(await getMediaRecommendations(1)).toEqual([]);
  });
});

describe("getCandidatePool", () => {
  const baseFilters = {
    genres: ["Action"],
    completionStatus: "any",
    chapterLength: "any",
  };

  it.each([["safe", [1]], ["mature", [2]]] as const)(
    "queries and filters %s content upstream", async (contentRating, expected) => {
      fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)));
        return pageResponse([
          mediaFixture({ id: 1 }),
          mediaFixture({ id: 2, genres: ["Action", "Ecchi"] }),
          mediaFixture({ id: 3, genres: ["Ecchi", "Hentai"] }),
          mediaFixture({ id: 4, genres: ["Ecchi"], isAdult: true }),
        ]);
      });
      const ratingFilters = { ...baseFilters, contentRating };
      const pool = await getCandidatePool(ratingFilters);

      expect(pool.map((result) => result.anilistId)).toEqual(expected);
      expect(calls[0].variables.genre_not_in).toEqual(contentRating === "safe" ? ["Hentai", "Ecchi"] : ["Hentai"]);
      if (contentRating === "mature") expect(calls[0].variables.genre_in).toEqual(["Ecchi", "Action"]);
    }
  );

  it("issues a popularity query per selection, plus a recency-biased query", async () => {
    await getCandidatePool(baseFilters);

    // One selection ("Action") -> one popularity query + one recency query.
    expect(calls).toHaveLength(2);
    const sorts = calls.map((c) => c.variables.sort);
    expect(sorts).toEqual([["POPULARITY_DESC"], ["POPULARITY_DESC"]]);

    const recent = calls.find((c) => "startDate_greater" in c.variables)!;
    const popular = calls.find((c) => !("startDate_greater" in c.variables))!;
    const expectedCutoff = (new Date().getFullYear() - 2) * 10000 + 101;
    expect(recent.variables.startDate_greater).toBe(expectedCutoff);
    expect(recent.query).toContain("$startDate_greater: FuzzyDateInt");
    expect(popular.query).not.toContain("startDate_greater");
  });

  it("queries each selected genre/theme individually (any-of, not all-of), and never applies chapter length server-side", async () => {
    await getCandidatePool({
      genres: ["Action", "Isekai"],
      completionStatus: "any",
      chapterLength: "short",
    });

    // "Action" is a real genre -> queried via `genre`.
    // "Isekai" is an AniList tag, not a genre -> queried via `tag_in`.
    const genreCalls = calls.filter((c) => c.variables.genre === "Action");
    const tagCalls = calls.filter((c) =>
      Array.isArray(c.variables.tag_in)
    );
    expect(genreCalls.length).toBeGreaterThan(0);
    expect(tagCalls.length).toBeGreaterThan(0);
    expect(tagCalls[0].variables.tag_in).toEqual(["Isekai"]);

    for (const call of calls) {
      // genre_in requires matching ALL listed values at once — never used.
      expect(call.variables).not.toHaveProperty("genre_in");
      expect(call.variables).not.toHaveProperty("chapters_lesser");
      expect(call.variables).not.toHaveProperty("chapters_greater");
    }
  });

  it.each([
    ["completed", ["FINISHED"]],
    ["ongoing", ["RELEASING", "HIATUS"]],
  ] as const)(
    "applies completion status %s as a hard status filter",
    async (completionStatus, expected) => {
      await getCandidatePool({ ...baseFilters, completionStatus });

      for (const call of calls) {
        expect(call.variables.status_in).toEqual(expected);
        expect(call.query).toContain("$status_in: [MediaStatus]");
      }
    }
  );

  it("omits the status filter when completion status is 'any'", async () => {
    await getCandidatePool(baseFilters);
    for (const call of calls) {
      expect(call.variables).not.toHaveProperty("status_in");
    }
  });

  it("passes the page through to every query, defaulting to 1, so Suggest More/Diverge can reach fresh candidates", async () => {
    await getCandidatePool(baseFilters);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.variables.page).toBe(1);
    }

    const callsAfterFirstFetch = calls.length;
    await getCandidatePool({ ...baseFilters, page: 3 });
    for (const call of calls.slice(callsAfterFirstFetch)) {
      expect(call.variables.page).toBe(3);
    }
  });

  it("merges both batches and de-duplicates by AniList id, round-robin", async () => {
    fetchMock
      .mockResolvedValueOnce(
        pageResponse([mediaFixture({ id: 1 }), mediaFixture({ id: 2 })])
      )
      .mockResolvedValueOnce(
        pageResponse([mediaFixture({ id: 2 }), mediaFixture({ id: 3 })])
      );

    const results = await getCandidatePool(baseFilters);

    // Round-robin across batches (popularity query, then recency query),
    // so no single query dominates the pool: 1 (batch0[0]), 2 (batch1[0],
    // batch0[1] already seen), 3 (batch1[1]).
    expect(results.map((r) => r.anilistId)).toEqual([1, 2, 3]);
  });

  it("still returns the other batch when one query fails", async () => {
    fetchMock
      .mockResolvedValueOnce(pageResponse([mediaFixture({ id: 1 })]))
      .mockResolvedValueOnce(jsonResponse({ errors: [{ message: "boom" }] }));

    const results = await getCandidatePool(baseFilters);

    expect(results.map((r) => r.anilistId)).toEqual([1]);
  });

  it.each([["safe", [1]], ["any", [1, 2]]] as const)(
    "%s content keeps titles carrying adult-flagged themes out of the pool", async (contentRating, expected) => {
      fetchMock.mockResolvedValue(pageResponse([
        mediaFixture({ id: 1, tags: [{ name: "Nudity", rank: 10 }, { name: "Rape", rank: 20, isAdult: true }] }),
        mediaFixture({ id: 2, tags: [{ name: "Nudity", rank: 55 }] }),
      ]));

      const pool = await getCandidatePool({ ...baseFilters, contentRating });

      expect(pool.map((m) => m.anilistId)).toEqual(expected);
    }
  );

  describe("themes inferred from free text", () => {
    const selectionOf = (call: FetchCall) =>
      (call.variables.genre as string | undefined) ?? (call.variables.tag_in as string[] | undefined)?.[0] ?? null;

    it("aims the pool at them when nothing is ticked, keeping one broad query as a safety net", async () => {
      await getCandidatePool({ ...baseFilters, genres: [], keywordThemes: ["Zombie", "Female Protagonist", "Revenge"] });

      expect(calls.map((c) => [selectionOf(c), "startDate_greater" in c.variables])).toEqual([
        ["Zombie", false],
        ["Female Protagonist", false],
        ["Zombie", true],
        [null, false],
      ]);
    });

    it("only fills spare query slots after the ticked genres, skipping repeats", async () => {
      await getCandidatePool({ ...baseFilters, genres: ["Romance", "Comedy"], keywordThemes: ["Romance", "Villainess", "School", "Food"] });

      expect(calls.map(selectionOf)).toEqual(["Romance", "Comedy", "Villainess", "School", "Romance"]);
    });

    it("adds nothing when four genres are already ticked", async () => {
      await getCandidatePool({ ...baseFilters, genres: ["Action", "Drama", "Comedy", "Horror"], keywordThemes: ["Zombie"] });

      expect(calls.map(selectionOf)).not.toContain("Zombie");
    });
  });

  it("queries Harem through AniList's real tag name (there is no plain 'Harem' tag)", async () => {
    await getCandidatePool({ ...baseFilters, genres: ["Harem"] });

    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call.variables.tag_in).toEqual(["Female Harem"]);
  });

  it("labels any harem-tagged result with the Harem theme so it counts as a match", async () => {
    fetchMock.mockResolvedValue(pageResponse([
      mediaFixture({ id: 1, tags: [{ name: "Female Harem", rank: 20 }] }),
      mediaFixture({ id: 2, tags: [{ name: "Male Harem", rank: 90 }] }),
      mediaFixture({ id: 3, tags: [{ name: "Mixed Gender Harem", rank: 10 }] }),
    ]));

    const pool = await getCandidatePool({ ...baseFilters, genres: ["Harem"] });

    expect(pool.map((m) => m.genres.includes("Harem"))).toEqual([true, true, true]);
    expect(pool[1].genres).toContain("Male Harem");
  });

  it("only pools real manga (no light novels or one-shots)", async () => {
    await getCandidatePool(baseFilters);
    for (const call of calls) {
      expect(call.variables.format_in).toEqual(["MANGA"]);
      expect(call.query).toContain("$format_in: [MediaFormat]");
    }
  });

  describe("hidden gems", () => {
    const gemFilters = { ...baseFilters, hiddenGems: true };

    it("ranks by score inside the lesser-known popularity band", async () => {
      await getCandidatePool(gemFilters);

      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) {
        expect(call.variables).toMatchObject({
          sort: ["SCORE_DESC"],
          popularity_greater: 2000,
          popularity_lesser: 20000,
          averageScore_greater: 75,
          format_in: ["MANGA"],
          genre: "Action",
        });
        expect(call.query).toContain("$popularity_greater: Int");
        expect(call.query).toContain("$averageScore_greater: Int");
      }
    });

    it("keeps the normal popularity pool unchanged when off", async () => {
      await getCandidatePool(baseFilters);
      for (const call of calls) {
        expect(call.variables.sort).toEqual(["POPULARITY_DESC"]);
        expect(call.variables).not.toHaveProperty("popularity_lesser");
      }
    });

    it("drops known stubs but keeps unknown chapter counts (franchise dedup happens after route filters)", async () => {
      fetchMock.mockResolvedValue(pageResponse([
        mediaFixture({ id: 1, title: { english: "Umineko When They Cry Episode 8: Twilight", romaji: null }, chapters: 42 }),
        mediaFixture({ id: 2, title: { english: "Umineko When They Cry Episode 7: Requiem", romaji: null }, chapters: 48 }),
        mediaFixture({ id: 3, title: { english: "Vagabond: Saigo no Manga-ten", romaji: null }, chapters: 2 }),
        mediaFixture({ id: 4, title: { english: "Medalist", romaji: null }, chapters: null }),
      ]));

      const pool = await getCandidatePool(gemFilters);

      expect(pool.map((m) => m.anilistId)).toEqual([1, 2, 4]);
    });
  });
});

describe("getUserMangaList", () => {
  function listResponse(entries: unknown[], hasNextChunk = false) {
    return jsonResponse({
      data: { MediaListCollection: { hasNextChunk, lists: [{ entries }] } },
    });
  }
  const entry = (status: string, media: Record<string, unknown>, progress = 0, score = 0) => ({
    status, progress, score, media: mediaFixture(media),
  });

  it("reads a public manga list and maps it onto reading statuses, ratings and progress", async () => {
    fetchMock.mockResolvedValueOnce(listResponse([
      entry("CURRENT", { id: 1, format: "MANGA" }, 12, 8),
      entry("COMPLETED", { id: 2, format: "MANGA" }, 120, 10),
      entry("PLANNING", { id: 3, format: "ONE_SHOT" }),
      entry("PAUSED", { id: 4, format: "MANGA" }, 3),
      entry("REPEATING", { id: 5, format: "MANGA" }, 40, 7),
    ]));

    const list = await getUserMangaList("reader_1");

    const sent = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sent.variables).toEqual({ userName: "reader_1", chunk: 1 });
    expect(sent.query).toMatch(/MediaListCollection\(userName: \$userName, type: MANGA/);
    expect(sent.query).toContain("score(format: POINT_10)");
    expect(list.map(({ manga, readingStatus, rating, chaptersRead }) => [manga.anilistId, readingStatus, rating, chaptersRead])).toEqual([
      [1, "reading", 8, 12],
      [2, "completed", 10, 120],
      [3, "planning", null, 0],
      [4, "reading", null, 3],
      [5, "reading", 7, 40],
    ]);
    expect(list[0].manga.title).toBe("Berserk EN");
  });

  it("leaves out dropped titles, novels, adult entries and repeats from custom lists", async () => {
    fetchMock.mockResolvedValueOnce(listResponse([
      entry("DROPPED", { id: 1, format: "MANGA" }),
      entry("COMPLETED", { id: 2, format: "NOVEL" }),
      entry("COMPLETED", { id: 3, format: "MANGA", isAdult: true }),
      entry("COMPLETED", { id: 4, format: "MANGA", genres: ["Hentai"] }),
      entry("COMPLETED", { id: 5, format: "MANGA" }),
      entry("CURRENT", { id: 5, format: "MANGA" }),
    ]));

    const list = await getUserMangaList("reader");

    expect(list.map((e) => [e.manga.anilistId, e.readingStatus])).toEqual([[5, "completed"]]);
  });

  it("reads a second chunk of a long list, and no more", async () => {
    fetchMock
      .mockResolvedValueOnce(listResponse([entry("CURRENT", { id: 1 })], true))
      .mockResolvedValueOnce(listResponse([entry("CURRENT", { id: 2 })], true));

    const list = await getUserMangaList("reader");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).variables).toEqual({ userName: "reader", chunk: 2 });
    expect(list.map((e) => e.manga.anilistId)).toEqual([1, 2]);
  });

  it("reports a missing or private list as not found", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ errors: [{ message: "User not found", status: 404 }], data: null }, 404));
    await expect(getUserMangaList("nobody")).rejects.toBeInstanceOf(anilist.UserListNotFoundError);

    fetchMock.mockResolvedValueOnce(jsonResponse({ errors: [{ message: "Private User", status: 403 }], data: null }, 200));
    await expect(getUserMangaList("hidden")).rejects.toBeInstanceOf(anilist.UserListNotFoundError);
  });
});
