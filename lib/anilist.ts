import { anilistStatusList, matchesContentRating } from "@/lib/filters";
import { anilistTagForTheme, isGenre, moodThemes, themeForTag } from "@/lib/genres";

export interface MangaResult {
  anilistId: number; // AniList numeric ID
  title: string;
  genres: string[];
  coverUrl: string | null;
  synopsis: string | null;
  status: string | null;
  authors: string[];
  publishedFrom: string | null;
  publishedTo: string | null;
  chapters: number | null;
  volumes: number | null;
  score: number | null; // normalized to a /10 scale
  siteUrl: string | null; // link to the full AniList page
  /** Carries strong adult-flagged themes (or nudity) despite a non-adult rating. */
  matureThemes?: boolean;
}

interface AniListDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

/** The `Media` selection shared by every query below. */
interface AniListMedia {
  id: number;
  isAdult: boolean;
  format?: string | null;
  siteUrl: string | null;
  title: { romaji: string | null; english: string | null; native?: string | null };
  genres: string[] | null;
  tags?: {
    name: string;
    rank?: number | null;
    isAdult?: boolean | null;
    isMediaSpoiler?: boolean | null;
    isGeneralSpoiler?: boolean | null;
  }[] | null;
  coverImage: { extraLarge: string | null; large: string | null } | null;
  description: string | null;
  status: string | null;
  chapters: number | null;
  volumes: number | null;
  averageScore: number | null;
  startDate: AniListDate | null;
  endDate: AniListDate | null;
  staff: {
    edges: { role: string; node: { name: { full: string } } }[];
  } | null;
}

// Every query selects exactly the fields `mapMediaToResult` reads, so the
// selection set is declared once and spliced into each query.
const MEDIA_FIELDS = `
  id
  isAdult
  format
  siteUrl
  title { romaji english native }
  genres
  tags { name rank isAdult isMediaSpoiler isGeneralSpoiler }
  coverImage { extraLarge large }
  description(asHtml: false)
  status
  chapters
  volumes
  averageScore
  startDate { year month day }
  endDate { year month day }
  staff(perPage: 5) {
    edges { role node { name { full } } }
  }
`;

// Search also needs every name a title goes by and how widely it's read.
const SEARCH_MEDIA_FIELDS = `${MEDIA_FIELDS}
  synonyms
  popularity
`;

/** Titles per Search/Browse page; "Load more" fetches the next one. */
export const CATALOG_PAGE_SIZE = 20;

export interface CatalogPage {
  results: MangaResult[];
  hasNextPage: boolean;
  /** Set when a mood search was topped up with popular titles carrying these themes. */
  themes?: string[];
}

const SEARCH_QUERY = `
query ($search: String, $page: Int) {
  Page(page: $page, perPage: ${CATALOG_PAGE_SIZE}) {
    pageInfo { hasNextPage }
    media(search: $search, type: MANGA, sort: SEARCH_MATCH, isAdult: false, genre_not_in: ["Hentai"], format_not_in: [NOVEL]) {
      ${SEARCH_MEDIA_FIELDS}
    }
  }
}
`;

const BROWSE_QUERY = `
query ($sort: [MediaSort], $genre: String, $page: Int) {
  Page(page: $page, perPage: ${CATALOG_PAGE_SIZE}) {
    pageInfo { hasNextPage }
    media(type: MANGA, sort: $sort, genre: $genre, isAdult: false, genre_not_in: ["Hentai"], format_not_in: [NOVEL]) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const MEDIA_RECOMMENDATIONS_QUERY = `
query ($id: Int) {
  Media(id: $id, type: MANGA, isAdult: false, genre_not_in: ["Hentai"]) {
    recommendations(sort: RATING_DESC, perPage: 10) {
      nodes {
        mediaRecommendation {
          ${MEDIA_FIELDS}
        }
      }
    }
  }
}
`;

function formatDate(d: AniListDate | null): string | null {
  if (!d || !d.year) return null;
  const month = String(d.month ?? 1).padStart(2, "0");
  const day = String(d.day ?? 1).padStart(2, "0");
  return `${d.year}-${month}-${day}`;
}

function stripHtml(html: string | null): string | null {
  if (!html) return null;
  return html.replace(/<[^>]*>/g, "").trim();
}

// Tags at or above this rank are relevant enough to show as theme chips.
const RELEVANT_TAG_RANK = 40;
// Not adult-flagged on AniList, but still not "Safe / All Ages".
const MATURE_TAGS = ["Nudity"];

function mapMediaToResult(item: AniListMedia): MangaResult {
  const authors =
    item.staff?.edges
      ?.filter((e) => ["Story & Art", "Story", "Art"].includes(e.role))
      .map((e) => e.node.name.full) ?? [];

  const tags = item.tags ?? [];
  const matchedTags = tags.flatMap((t) => {
    // Spoiler and adult tags never become visible chips.
    if (t.isAdult || t.isMediaSpoiler || t.isGeneralSpoiler) return [];
    const theme = themeForTag(t.name);
    const names = theme ? [theme] : [];
    if ((t.rank ?? 0) >= RELEVANT_TAG_RANK && t.name !== theme) names.push(t.name);
    return names;
  });
  const matureThemes = tags.some(
    (t) => (t.isAdult || MATURE_TAGS.includes(t.name)) && (t.rank ?? 0) >= RELEVANT_TAG_RANK
  );
  const combinedGenres = Array.from(
    new Set([...(item.genres ?? []), ...matchedTags])
  );

  return {
    anilistId: item.id,
    title: item.title.english ?? item.title.romaji ?? "",
    genres: combinedGenres,
    coverUrl: item.coverImage?.extraLarge ?? item.coverImage?.large ?? null,
    synopsis: stripHtml(item.description),
    status: item.status ?? null,
    authors,
    publishedFrom: formatDate(item.startDate),
    publishedTo: formatDate(item.endDate),
    chapters: item.chapters ?? null,
    volumes: item.volumes ?? null,
    score: item.averageScore ? item.averageScore / 10 : null,
    siteUrl: item.siteUrl ?? null,
    ...(matureThemes ? { matureThemes } : {}),
  };
}

class AniListHttpError extends Error {
  constructor(readonly status: number, body: string) {
    super(`AniList API error: ${status} — ${body}`);
  }
}

/**
 * Posts a query to AniList and returns its `data` payload, retrying
 * transient failures.
 */
async function postAniList<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const maxRetries = 3;
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(5_000),
    });

    if (res.ok) {
      const json = await res.json();

      // GraphQL APIs often return HTTP 200 even when the query itself
      // is invalid — the real error lives in json.errors, not the
      // HTTP status. Without this check, an invalid query silently
      // returns an empty result instead of surfacing what broke.
      if (json.errors) {
        throw new Error(
          `AniList GraphQL error: ${JSON.stringify(json.errors)}`
        );
      }

      return json.data as T;
    }

    // Retry on rate limiting (429) or transient server errors
    const isTransient = [429, 500, 502, 503, 504].includes(res.status);
    const errBody = await res.text().catch(() => "");
    lastError = new AniListHttpError(res.status, errBody);

    if (!isTransient || attempt === maxRetries) break;

    await new Promise((resolve) => setTimeout(resolve, attempt * 800));
  }

  throw lastError;
}

async function fetchAniList(
  query: string,
  variables: Record<string, unknown>
): Promise<AniListMedia[]> {
  const data = await postAniList<{ Page?: { media: AniListMedia[] } }>(
    query,
    variables
  );
  return (data?.Page?.media ?? []).filter(isNonAdultMedia);
}

async function fetchMediaPage<M extends AniListMedia>(
  query: string,
  variables: Record<string, unknown>
): Promise<{ media: M[]; hasNextPage: boolean }> {
  const data = await postAniList<{
    Page?: { media: M[]; pageInfo?: { hasNextPage?: boolean | null } | null };
  }>(query, variables);
  return {
    media: (data?.Page?.media ?? []).filter(isNonAdultMedia),
    hasNextPage: data?.Page?.pageInfo?.hasNextPage === true,
  };
}

async function fetchAniListPage(
  query: string,
  variables: Record<string, unknown>
): Promise<CatalogPage> {
  const { media, hasNextPage } = await fetchMediaPage(query, variables);
  return { results: media.map(mapMediaToResult), hasNextPage };
}

function isNonAdultMedia<M extends AniListMedia>(item: M | null | undefined): item is M {
  return item != null && item.isAdult !== true && matchesContentRating(item.genres ?? []);
}

const CATALOG_CACHE_TTL_MS = 60_000;
const MAX_CATALOG_CACHE_ENTRIES = 128;
const catalogCache = new Map<string, { expiresAt: number; results: CatalogPage }>();

async function cachedCatalog(key: string, load: () => Promise<CatalogPage>): Promise<CatalogPage> {
  const cached = catalogCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;

  const results = await load();
  catalogCache.delete(key);
  if (catalogCache.size >= MAX_CATALOG_CACHE_ENTRIES) {
    const oldest = catalogCache.keys().next().value;
    if (oldest !== undefined) catalogCache.delete(oldest);
  }
  catalogCache.set(key, { expiresAt: Date.now() + CATALOG_CACHE_TTL_MS, results });
  return results;
}

function fetchCachedCatalog(query: string, variables: Record<string, unknown>): Promise<CatalogPage> {
  return cachedCatalog(JSON.stringify([query, variables]), () => fetchAniListPage(query, variables));
}

// ---------------------------------------------------------------------------
// Search typo fallback. AniList search has no fuzzy matching: "solo levling",
// "kimetsu no yaba" or "hunterxhunter" return nothing at all. When the exact
// search is empty, one extra request retries a few corrected or shortened
// terms, and only results that closely resemble what was typed are kept.
// ---------------------------------------------------------------------------

const MAX_FALLBACK_TERMS = 3; // each aliased search counts against AniList's rate limit
const MIN_FALLBACK_SIMILARITY = 0.6;
const MAX_SEARCH_RESULTS = 10;
const MIN_RUN_TOGETHER_LENGTH = 7;
// Mood searches with fewer title hits than this are topped up by theme.
const MIN_RESULTS_BEFORE_MOOD = 5;
const MAX_MOOD_THEMES = 2;
const MIN_MOOD_TAG_RANK = 60;

/** Lowercases and turns punctuation into spaces ("Kaguya-sama!" → "kaguya sama"). */
export function normalizeForMatch(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Corrected or shortened search terms to try when the exact search is empty. */
export function fallbackSearchTerms(search: string): string[] {
  const normalized = normalizeForMatch(search);
  const words = normalized.split(" ").filter(Boolean);
  const terms: string[] = [];
  const add = (term: string) => {
    if (term && term !== search.toLowerCase() && !terms.includes(term)) terms.push(term);
  };

  const fixedWords = words.map((word) => {
    // "hunterxhunter", "spyxfamily" → "hunter x hunter", "spy x family"
    const crossed = word.length >= 9 ? /^([a-z]{3,})x([a-z]{3,})$/.exec(word) : null;
    if (crossed) return `${crossed[1]} x ${crossed[2]}`;
    // "berserkk" → "berserk"; "jojos" (JoJo's typed without the apostrophe) → "jojo"
    return word.length >= 5 && /(.)\1$|[^s]s$/.test(word) ? word.slice(0, -1) : word;
  });
  add(fixedWords.join(" "));
  add(normalized);
  if (words.length > 1) {
    // One misspelled word sinks the whole phrase; the others alone still
    // find it ("one peice" → "one"; fallback results are most-read first).
    [...new Set(words)]
      .filter((word) => word.length >= 3)
      .sort((a, b) => b.length - a.length)
      .slice(0, 2)
      .forEach(add);
  } else if (words.length === 1 && words[0].length >= MIN_RUN_TOGETHER_LENGTH) {
    // "chainsawman", "deathnote": no title has that word, but the catalogue
    // matches the start of a word ("chainsa" → Chainsaw Man), and where the
    // words were joined is unknown, so try two cut points.
    const [word] = words;
    add(word.slice(0, Math.ceil(word.length * 0.6)));
    add(word.slice(0, Math.ceil(word.length / 2)));
  }
  return terms.slice(0, MAX_FALLBACK_TERMS);
}

function bigramCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (text.length < 2) {
    if (text) counts.set(text, 1);
    return counts;
  }
  for (let i = 0; i < text.length - 1; i++) {
    const gram = text.slice(i, i + 2);
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }
  return counts;
}

/** Sørensen–Dice similarity over character bigrams (0–1). */
function dice(a: string, b: string): number {
  const ga = bigramCounts(a);
  const gb = bigramCounts(b);
  let total = 0;
  let shared = 0;
  for (const n of ga.values()) total += n;
  for (const [gram, n] of gb) {
    total += n;
    shared += Math.min(n, ga.get(gram) ?? 0);
  }
  return total === 0 ? 0 : (2 * shared) / total;
}

/** How closely a title matches what was typed: whole-string or word-by-word. */
export function titleSimilarity(typed: string, title: string): number {
  const q = normalizeForMatch(typed);
  const t = normalizeForMatch(title);
  if (!q || !t) return 0;
  const tWords = t.split(" ");
  const qWords = q.split(" ");
  const perWord = qWords.reduce((sum, qw) => sum + Math.max(...tWords.map((tw) => dice(qw, tw))), 0) / qWords.length;
  return Math.max(dice(q.replace(/ /g, ""), t.replace(/ /g, "")), perWord);
}

type SearchMedia = AniListMedia & { synonyms?: string[] | null; popularity?: number | null };

function searchableTitles(media: SearchMedia): string[] {
  return [media.title.english, media.title.romaji, media.title.native, ...(media.synonyms ?? [])]
    .filter((title): title is string => Boolean(title))
    .map(normalizeForMatch);
}

/** Whether a normalised title contains the typed phrase from a word start (anywhere for CJK, which has no spaces). */
function containsPhrase(title: string, phrase: string): boolean {
  return ` ${title}`.includes(` ${phrase}`) || (/[^\x00-\x7f]/.test(phrase) && title.includes(phrase));
}

const byPopularity = (a: SearchMedia, b: SearchMedia) => (b.popularity ?? 0) - (a.popularity ?? 0);

/**
 * Catalogue relevance puts exact-but-obscure entries first: "Demon Slayer"
 * led with a 360-reader title whose synonym mentions it, and two "Haikyuu!!"
 * one-shots outranked the series. Titles that contain what was typed now
 * lead, most-read first; everything else keeps the catalogue's order.
 */
export function rankSearchMatches<M extends SearchMedia>(search: string, media: M[]): M[] {
  const phrase = normalizeForMatch(search);
  if (!phrase) return media;
  const matches = media.filter((m) => searchableTitles(m).some((title) => containsPhrase(title, phrase)));
  return [...[...matches].sort(byPopularity), ...media.filter((m) => !matches.includes(m))];
}

interface ThemeFilter {
  genres: string[];
  tags: string[];
}

/** Catalogue filters for the themes of a mood search (at most two: they must all match). */
function themeFilter(themes: string[]): ThemeFilter {
  const picked = themes.slice(0, MAX_MOOD_THEMES);
  return {
    genres: picked.filter(isGenre),
    tags: picked.filter((theme) => !isGenre(theme)).map(anilistTagForTheme),
  };
}

/** One request: an aliased search per fallback term, plus popular titles for a mood's themes. */
function buildFallbackSearchQuery(count: number, themes: ThemeFilter | null): string {
  const params = Array.from({ length: count }, (_, i) => `$s${i}: String`);
  const pages = Array.from({ length: count }, (_, i) => `
  v${i}: Page(perPage: ${MAX_SEARCH_RESULTS}) {
    media(search: $s${i}, type: MANGA, sort: POPULARITY_DESC, isAdult: false, genre_not_in: ["Hentai"], format_not_in: [NOVEL]) {
      ${SEARCH_MEDIA_FIELDS}
    }
  }`);
  if (themes) {
    const filters: string[] = [];
    if (themes.genres.length > 0) {
      params.push("$themeGenres: [String]");
      filters.push("genre_in: $themeGenres");
    }
    if (themes.tags.length > 0) {
      params.push("$themeTags: [String]");
      // A tag only answers the mood when the title is really about it
      // (Dandadan carries Tragedy at 55%; Tokyo Revengers at 91%).
      filters.push("tag_in: $themeTags", `minimumTagRank: ${MIN_MOOD_TAG_RANK}`);
    }
    pages.push(`
  themed: Page(perPage: ${CATALOG_PAGE_SIZE}) {
    media(${filters.join(", ")}, type: MANGA, sort: POPULARITY_DESC, isAdult: false, genre_not_in: ["Hentai"], format_in: [MANGA]) {
      ${SEARCH_MEDIA_FIELDS}
    }
  }`);
  }
  return `query (${params.join(", ")}) {${pages.join("")}\n}`;
}

async function searchWithFallback(search: string, page: number): Promise<CatalogPage> {
  let found: { media: SearchMedia[]; hasNextPage: boolean };
  try {
    found = await fetchMediaPage<SearchMedia>(SEARCH_QUERY, { search, page });
  } catch (err) {
    // The catalogue's firewall rejects some punctuation patterns outright
    // (403 for "'; DROP TABLE …" or "../../"), which used to read as an
    // outage. The words alone search fine; that retry is the one extra request.
    const words = normalizeForMatch(search);
    if (!(err instanceof AniListHttpError && err.status === 403) || !words || words === search.toLowerCase()) throw err;
    const retried = await fetchMediaPage<SearchMedia>(SEARCH_QUERY, { search: words, page });
    return { results: rankSearchMatches(words, retried.media).map(mapMediaToResult), hasNextPage: retried.hasNextPage };
  }
  const exact = { results: rankSearchMatches(search, found.media).map(mapMediaToResult), hasNextPage: found.hasNextPage };
  if (page > 1) return exact;

  // A search made only of mood words ("sad romance") is about themes, not a
  // misspelled title: when titles barely answer it, popular titles with
  // those themes do. Otherwise typos are only worth a retry when nothing
  // at all was found.
  const mood = exact.results.length < MIN_RESULTS_BEFORE_MOOD ? moodThemes(search) : [];
  const themes = mood.length > 0 ? themeFilter(mood) : null;
  const terms = !themes && exact.results.length === 0 ? fallbackSearchTerms(search) : [];
  if (terms.length === 0 && !themes) return exact;

  let data: Record<string, { media: SearchMedia[] } | null> | null;
  try {
    data = await postAniList(buildFallbackSearchQuery(terms.length, themes), {
      ...Object.fromEntries(terms.map((term, i) => [`s${i}`, term])),
      ...(themes?.genres.length ? { themeGenres: themes.genres } : {}),
      ...(themes?.tags.length ? { themeTags: themes.tags } : {}),
    });
  } catch (err) {
    console.error("AniList fallback search failed:", err);
    return exact;
  }

  if (themes) {
    const shown = new Set(exact.results.map((manga) => manga.anilistId));
    const themed = (data?.themed?.media ?? [])
      .filter((media) => isNonAdultMedia(media) && !shown.has(media.id))
      .map(mapMediaToResult);
    if (themed.length === 0) return exact;
    return {
      results: [...exact.results, ...themed].slice(0, CATALOG_PAGE_SIZE),
      hasNextPage: false,
      themes: mood.slice(0, MAX_MOOD_THEMES),
    };
  }

  const best = new Map<number, { media: SearchMedia; score: number }>();
  for (const media of terms.flatMap((_, i) => data?.[`v${i}`]?.media ?? [])) {
    if (!isNonAdultMedia(media)) continue;
    const titles = [media.title.english, media.title.romaji, ...(media.synonyms ?? [])].filter(
      (title): title is string => Boolean(title)
    );
    const score = Math.max(0, ...titles.map((title) => titleSimilarity(search, title)));
    if (score >= MIN_FALLBACK_SIMILARITY && score > (best.get(media.id)?.score ?? -1)) {
      best.set(media.id, { media, score });
    }
  }
  // Near-equal matches (within the same tenth) go to the most-read title:
  // "fullmetal alchemist brotherhood" is the series (0.76), not its
  // prototype one-shot (0.78).
  const tenth = (score: number) => Math.round(score * 10);
  const results = [...best.values()]
    .sort((a, b) => tenth(b.score) - tenth(a.score) || byPopularity(a.media, b.media))
    .slice(0, MAX_SEARCH_RESULTS)
    .map(({ media }) => mapMediaToResult(media));
  return { results, hasNextPage: false };
}

export async function searchMangaPage(query: string, page = 1): Promise<CatalogPage> {
  const search = query.trim().replace(/\s+/g, " ");
  if (!search) return { results: [], hasNextPage: false };
  // AniList search ignores case, so "Berserk" and "berserk " share an entry.
  return cachedCatalog(JSON.stringify(["search", search.toLowerCase(), page]), () => searchWithFallback(search, page));
}

export async function searchManga(query: string): Promise<MangaResult[]> {
  return (await searchMangaPage(query)).results;
}

export type BrowseSort = "trending" | "popular" | "top-rated";

const SORT_MAP: Record<BrowseSort, string[]> = {
  trending: ["TRENDING_DESC"],
  popular: ["POPULARITY_DESC"],
  "top-rated": ["SCORE_DESC"],
};

export function getBrowsePage(sort: BrowseSort, genre?: string, page = 1): Promise<CatalogPage> {
  return fetchCachedCatalog(BROWSE_QUERY, {
    sort: SORT_MAP[sort],
    genre: genre && genre !== "All" ? genre : null,
    page,
  });
}

export async function getBrowseManga(sort: BrowseSort, genre?: string): Promise<MangaResult[]> {
  return (await getBrowsePage(sort, genre)).results;
}

/**
 * Fetches AniList's own community-submitted "if you liked this, try that"
 * recommendations for a given manga (by its AniList id). This is a much
 * stronger similarity signal than genre-matching alone, since it reflects
 * real reader opinions about what's actually similar.
 */
export async function getMediaRecommendations(
  anilistId: number
): Promise<MangaResult[]> {
  try {
    const data = await postAniList<{
      Media?: {
        recommendations: { nodes: { mediaRecommendation: AniListMedia | null }[] };
      };
    }>(MEDIA_RECOMMENDATIONS_QUERY, { id: anilistId });
    const nodes = data?.Media?.recommendations?.nodes ?? [];
    return nodes
      .map((n) => n.mediaRecommendation)
      .filter(isNonAdultMedia)
      // Same rule as the candidate pool: series only, no novels/one-shots.
      .filter((media) => media.format == null || media.format === "MANGA")
      .map(mapMediaToResult);
  } catch {
    return [];
  }
}

export interface CandidatePoolFilters {
  genres: string[];
  completionStatus: string; // "any" | "ongoing" | "completed"
  chapterLength: string; // "any" | "short" | "medium" | "long"
  contentRating?: string;
  page?: number; // 1-based; bump it to pull a fresh batch instead of re-ranking round 1's leftovers
  /** Lesser-known, highly rated titles instead of the most popular ones (FOG-4). */
  hiddenGems?: boolean;
  /** Genres/tags inferred from the free-text wish; fill spare query slots. */
  keywordThemes?: string[];
}

// Hidden-gem band validated in the FOG-4 spike: below this popularity a
// score is too noisy to trust; above it the title isn't hidden.
export const HIDDEN_GEM_BAND = { popularityMin: 2000, popularityMax: 20000, minScore: 75 } as const;
// Known chapter counts below this are one-shots/specials, not series.
const MIN_GEM_CHAPTERS = 3;

const ARG_TYPES: Record<string, string> = {
  genre: "String",
  genre_in: "[String]",
  genre_not_in: "[String]",
  tag_in: "[String]",
  status_in: "[MediaStatus]",
  sort: "[MediaSort]",
  startDate_greater: "FuzzyDateInt",
  format_in: "[MediaFormat]",
  popularity_greater: "Int",
  popularity_lesser: "Int",
  averageScore_greater: "Int",
};

const CANDIDATES_PER_QUERY = 30;
const MAX_SELECTIONS_QUERIED = 4; // keeps us well inside AniList's rate limit
const MAX_KEYWORD_SELECTIONS = 2;
const MAX_POOL_SIZE = 60; // caps the prompt size sent to the ranking step

function buildCandidateQuery(activeArgs: string[]): string {
  return `
query ($page: Int, ${activeArgs.map((a) => `$${a}: ${ARG_TYPES[a]}`).join(", ")}) {
  Page(page: $page, perPage: ${CANDIDATES_PER_QUERY}) {
    media(
      type: MANGA
      isAdult: false
      ${activeArgs.map((a) => `${a}: $${a}`).join("\n      ")}
    ) {
      ${MEDIA_FIELDS}
    }
  }
}
`;
}

/**
 * Builds a pool of real candidate manga matching the given filters,
 * pulled directly from AniList (not generated from an LLM's memory).
 *
 * Each selected genre/theme gets its own query, and the results are
 * interleaved. A single genre_in/tag_in query would only match media
 * carrying ALL the listed values at once, collapsing the pool to near
 * nothing for more than one selection — one query per selection gives
 * the "any of these" behaviour the UI implies, and interleaving keeps
 * every selection represented instead of letting the first one fill
 * the whole pool. Real AniList genres are queried with `genre`; AniList
 * *tags* (Isekai, Harem, Seinen, etc.) are queried with `tag_in`, since
 * `media(genre: "Isekai")` matches nothing — see isGenre() in
 * lib/genres.ts for which is which.
 *
 * Half the requests are recency-restricted (still popularity-sorted, so
 * they surface recent titles people actually read) so newer releases
 * are represented, since an LLM's own knowledge skews toward older,
 * more famous titles.
 *
 * Chapter length is intentionally NOT a server-side filter here:
 * chapters_lesser/greater exclude any manga with an unknown chapter
 * count (common for ongoing series), so applying it here can wipe out
 * an otherwise good, legitimate pool. It's applied leniently by the
 * caller instead. Completion status IS a hard filter, since it's
 * reliably populated.
 */
export async function getCandidatePool(
  filters: CandidatePoolFilters
): Promise<MangaResult[]> {
  const status = anilistStatusList(filters.completionStatus);
  const { contentRating = "any", hiddenGems = false } = filters;
  const page = Math.max(1, Math.floor(filters.page ?? 1));

  const currentYear = new Date().getFullYear();
  const recentCutoff = (currentYear - 2) * 10000 + 101; // e.g. 20240101

  function buildRequest(selection: string | null, recentOnly: boolean) {
    // format_in keeps light novels and one-shots (also type MANGA on
    // AniList) out of the pool.
    const activeArgs = ["sort", "genre_not_in", "format_in"];
    const vars: Record<string, unknown> = {
      page,
      sort: [hiddenGems ? "SCORE_DESC" : "POPULARITY_DESC"],
      genre_not_in: contentRating === "safe" ? ["Hentai", "Ecchi"] : ["Hentai"],
      format_in: ["MANGA"],
    };
    if (hiddenGems) {
      activeArgs.push("popularity_greater", "popularity_lesser", "averageScore_greater");
      vars.popularity_greater = HIDDEN_GEM_BAND.popularityMin;
      vars.popularity_lesser = HIDDEN_GEM_BAND.popularityMax;
      vars.averageScore_greater = HIDDEN_GEM_BAND.minScore;
    }

    const selectedGenre = selection && isGenre(selection) ? selection : null;
    if (contentRating === "mature" && selectedGenre && selectedGenre !== "Ecchi") {
      activeArgs.push("genre_in");
      vars.genre_in = ["Ecchi", selectedGenre];
    } else if (contentRating === "mature" || selectedGenre) {
      activeArgs.push("genre");
      vars.genre = contentRating === "mature" ? "Ecchi" : selectedGenre;
    }
    if (selection && !selectedGenre) {
      activeArgs.push("tag_in");
      vars.tag_in = [anilistTagForTheme(selection)];
    }
    if (status) {
      activeArgs.push("status_in");
      vars.status_in = status;
    }
    if (recentOnly) {
      activeArgs.push("startDate_greater");
      vars.startDate_greater = recentCutoff;
    }

    return { query: buildCandidateQuery(activeArgs), variables: vars };
  }

  const selections = filters.genres
    .filter((genre) => contentRating !== "safe" || genre !== "Ecchi")
    .slice(0, MAX_SELECTIONS_QUERIED);
  const inferred = [...new Set(filters.keywordThemes ?? [])]
    .filter((theme) => !selections.includes(theme) && (contentRating !== "safe" || theme !== "Ecchi"))
    .slice(0, Math.min(MAX_KEYWORD_SELECTIONS, MAX_SELECTIONS_QUERIED - selections.length));
  const requests =
    selections.length > 0
      ? [
          ...[...selections, ...inferred].map((s) => buildRequest(s, false)),
          buildRequest(selections[0], true),
        ]
      : inferred.length > 0
        ? [
            ...inferred.map((s) => buildRequest(s, false)),
            buildRequest(inferred[0], true),
            // Inference can misread a wish; one broad query keeps the pool sane.
            buildRequest(null, false),
          ]
        : [buildRequest(null, false), buildRequest(null, true)];

  const batches = await Promise.all(
    requests.map((req) =>
      fetchAniList(req.query, req.variables).catch((err) => {
        console.error("AniList candidate query failed:", err);
        return [];
      })
    )
  );

  const seen = new Set<number>();
  const merged: MangaResult[] = [];

  // Round-robin across batches so no single genre/theme dominates the pool.
  for (let i = 0; i < CANDIDATES_PER_QUERY; i++) {
    for (const batch of batches) {
      const item = batch[i];
      if (!item || seen.has(item.id)) continue;
      const candidate = mapMediaToResult(item);
      if (!matchesContentRating(candidate.genres, contentRating, candidate.matureThemes)) continue;
      // Score-sorted low-popularity results are crowded by one-shots and
      // specials; one-per-franchise is applied by the caller after its
      // own filters, so a filtered-out entry can't claim the slot.
      if (hiddenGems && candidate.chapters !== null && candidate.chapters < MIN_GEM_CHAPTERS) continue;
      seen.add(item.id);
      merged.push(candidate);
      if (merged.length >= MAX_POOL_SIZE) return merged;
    }
  }

  return merged;
}

// ---------------------------------------------------------------------------
// Library import from a public list (Slice 3C). One request per 500 titles,
// at most two, so an import costs what two searches do.
// ---------------------------------------------------------------------------

const LIST_CHUNK_SIZE = 500;
const MAX_LIST_CHUNKS = 2;

const USER_LIST_QUERY = `
query ($userName: String, $chunk: Int) {
  MediaListCollection(userName: $userName, type: MANGA, chunk: $chunk, perChunk: ${LIST_CHUNK_SIZE}, forceSingleCompletedList: true) {
    hasNextChunk
    lists {
      entries {
        status
        progress
        score(format: POINT_10)
        media {
          ${MEDIA_FIELDS}
        }
      }
    }
  }
}
`;

/** The list doesn't exist, or its owner keeps it private. */
export class UserListNotFoundError extends Error {}

export interface UserListEntry {
  manga: MangaResult;
  readingStatus: "planning" | "reading" | "completed";
  rating: number | null;
  chaptersRead: number;
}

// Paused and rewatched titles are still in progress; dropped ones are left out.
const LIST_STATUS: Record<string, UserListEntry["readingStatus"]> = {
  CURRENT: "reading",
  REPEATING: "reading",
  PAUSED: "reading",
  COMPLETED: "completed",
  PLANNING: "planning",
};

interface ListEntry {
  status: string | null;
  progress: number | null;
  score: number | null;
  media: AniListMedia | null;
}

/** A user's public manga list, mapped onto MangaMatch's reading statuses. */
export async function getUserMangaList(userName: string): Promise<UserListEntry[]> {
  const entries: ListEntry[] = [];
  for (let chunk = 1; chunk <= MAX_LIST_CHUNKS; chunk++) {
    let data: { MediaListCollection?: { hasNextChunk?: boolean | null; lists?: { entries?: ListEntry[] | null }[] | null } | null };
    try {
      data = await postAniList(USER_LIST_QUERY, { userName, chunk });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if ((err instanceof AniListHttpError && err.status === 404) || /user not found|private user/i.test(message)) {
        throw new UserListNotFoundError(message);
      }
      throw err;
    }
    const collection = data?.MediaListCollection;
    entries.push(...(collection?.lists ?? []).flatMap((list) => list.entries ?? []));
    if (!collection?.hasNextChunk) break;
  }

  const seen = new Set<number>();
  return entries.flatMap((entry) => {
    const readingStatus = LIST_STATUS[entry.status ?? ""];
    const media = entry.media;
    // Custom lists repeat titles; novels and adult entries stay out of the library.
    if (!readingStatus || !isNonAdultMedia(media) || media.format === "NOVEL" || seen.has(media.id)) return [];
    seen.add(media.id);
    const score = Math.round(entry.score ?? 0);
    return [{
      manga: mapMediaToResult(media),
      readingStatus,
      rating: score >= 1 && score <= 10 ? score : null,
      chaptersRead: Math.max(0, Math.floor(entry.progress ?? 0)),
    }];
  });
}
