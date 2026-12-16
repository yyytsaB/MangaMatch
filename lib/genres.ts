// Genre vocabulary used by the recommendation filters and the browse tabs.
//
// AniList distinguishes real `genre` values from `tag` values, and its API
// treats them differently: `media(genre: "Isekai")` matches nothing, because
// Isekai is a tag, not a genre — it has to be queried through `tag_in`
// instead (see getCandidatePool in lib/anilist.ts). GENRE_OPTIONS and
// THEME_OPTIONS keep that split explicit so the UI and the AniList query
// layer never drift back out of sync.

// Real AniList genres.
export const GENRE_OPTIONS = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];

// AniList tags — queried via tag_in, not genre.
export const THEME_OPTIONS = [
  "Historical",
  "Isekai",
  "School",
  "Seinen",
  "Shoujo",
  "Shounen",
  "Josei",
  "Martial Arts",
  "Tragedy",
  "Harem",
];

// Theme labels whose AniList tag goes by other names. AniList has no plain
// "Harem" tag — `tag_in: ["Harem"]` matches nothing — only these variants.
// The first variant is the one queried (tag_in requires ALL listed tags, so
// they can't be OR-ed in one query); any of them earns the theme label.
const THEME_TAG_VARIANTS: Record<string, string[]> = {
  Harem: ["Female Harem", "Male Harem", "Mixed Gender Harem"],
};

/** The AniList tag to query for a theme picked in the UI. */
export function anilistTagForTheme(theme: string): string {
  return THEME_TAG_VARIANTS[theme]?.[0] ?? theme;
}

/** The UI theme an AniList tag stands for, if any. */
export function themeForTag(tag: string): string | null {
  if (THEME_OPTIONS.includes(tag)) return tag;
  for (const [theme, variants] of Object.entries(THEME_TAG_VARIANTS)) {
    if (variants.includes(tag)) return theme;
  }
  return null;
}

export function isGenre(value: string): boolean {
  return (GENRE_OPTIONS as string[]).includes(value);
}

export const STANDARD_GENRES = [...GENRE_OPTIONS, ...THEME_OPTIONS];

// Browsing exposes a shorter list — only the broad genres worth a top-level
// tab filter — plus an "All" pseudo-genre meaning "don't filter".
const BROWSE_GENRE_NAMES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Horror",
  "Mystery",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];

export const BROWSE_GENRES = [
  "All",
  ...STANDARD_GENRES.filter((g) => BROWSE_GENRE_NAMES.includes(g)),
];

// ---------------------------------------------------------------------------
// Free-text intent → AniList genres/tags. The "Extra preferences" box used to
// reach only the ranking step, so with nothing ticked "zombie apocalypse with
// a strong female lead" still drew its pool from the most popular manga
// overall. These cues let retrieval aim at what was asked for. Every value is
// a real AniList genre or tag name (checked against MediaTagCollection) or a
// UI theme mapped by anilistTagForTheme().
// ---------------------------------------------------------------------------

const KEYWORD_THEMES: [RegExp, string[]][] = [
  [/sci[- ]?fi|science[- ]fiction|futuristic|cyberpunk/, ["Sci-Fi"]],
  [/slice[- ]of[- ]life/, ["Slice of Life"]],
  // "Cozy" is narrower than Slice of Life (which also holds Goodnight Punpun):
  // the catalogue's "healing story" tag.
  [/cozy|cosy|wholesome|relaxing|heartwarming|iyashikei/, ["Iyashikei"]],
  [/rom[- ]?coms?|romantic comed(y|ies)/, ["Romance", "Comedy"]],
  [/romance|romantic|love stor(y|ies)/, ["Romance"]],
  [/comedy|comedies|funny|hilarious/, ["Comedy"]],
  [/action|fights?|fighting|battles?/, ["Action"]],
  [/adventures?/, ["Adventure"]],
  [/drama|dramatic|emotional|tearjerker/, ["Drama"]],
  [/horror|scary|creepy|terrifying|spooky/, ["Horror"]],
  [/myster(y|ies)|detectives?|whodunn?its?/, ["Mystery"]],
  [/psychological|mind games?/, ["Psychological"]],
  [/thrillers?|suspense(ful)?/, ["Thriller"]],
  [/fantasy|magic(al)?|wizards?|witch(es)?/, ["Fantasy"]],
  [/supernatural|ghosts?|spirits|youkai|yokai|demons?/, ["Supernatural"]],
  [/mecha|giant robots?|robots?/, ["Mecha"]],
  [/music(al)?|bands?|idols?/, ["Music"]],
  [/sports?|athletes?/, ["Sports"]],
  [/basketball/, ["Basketball"]],
  [/soccer|football/, ["Football"]],
  [/baseball/, ["Baseball"]],
  [/volleyball/, ["Volleyball"]],
  [/boxing/, ["Boxing"]],
  [/isekai|another world|other ?worlds?|transported to|reincarnat\w*|summoned/, ["Isekai"]],
  [/villainess(es)?/, ["Villainess"]],
  [/zombies?/, ["Zombie"]],
  [/post[- ]?apocalyptic|apocalypse|apocalyptic/, ["Post-Apocalyptic"]],
  [/female (lead|protagonist|mc|main character)|strong (female|woman|women|girl)|heroine/, ["Female Protagonist"]],
  [/time[- ]loops?/, ["Time Loop"]],
  [/time[- ]travel(l?ing)?/, ["Time Manipulation"]],
  [/revenge|vengeance/, ["Revenge"]],
  [/vampires?/, ["Vampire"]],
  [/survival|survive/, ["Survival"]],
  [/death games?|battle royale/, ["Death Game"]],
  [/murim|martial arts?|kung[- ]?fu/, ["Martial Arts"]],
  [/cultivation|cultivators?/, ["Cultivation"]],
  [/wuxia/, ["Wuxia"]],
  [/dungeons?/, ["Dungeon"]],
  [/video games?|gamers?|vrmmo\w*|virtual reality/, ["Video Games"]],
  [/historical|history|samurai|feudal/, ["Historical"]],
  [/school|high[- ]school|academy|classroom/, ["School"]],
  [/reverse harem/, ["Male Harem"]],
  [/(?<!reverse )harem/, ["Harem"]],
  [/yuri|girls'? love/, ["Yuri"]],
  [/bl|boys'? love|yaoi/, ["Boys' Love"]],
  [/tragedy|tragic|sad|depressing|heartbreaking/, ["Tragedy"]],
  [/gore|gory|bloody/, ["Gore"]],
  [/cooking|food|chefs?/, ["Food"]],
  [/wars?/, ["War"]],
  [/military|soldiers?|army/, ["Military"]],
  [/crime|mafia|yakuza|gangsters?/, ["Crime"]],
  [/office|workplace|salary ?man/, ["Office"]],
  [/seinen/, ["Seinen"]],
  [/shounen|shonen/, ["Shounen"]],
  [/shoujo|shojo/, ["Shoujo"]],
  [/josei/, ["Josei"]],
];

/** Every genre/theme a free-text wish can map to (checked against the catalogue in tests/eval). */
export const KEYWORD_THEME_NAMES: string[] = [...new Set(KEYWORD_THEMES.flatMap(([, themes]) => themes))];

// "no romance", "less gore", "without the harem stuff", "not too scary"…
// A negation reaches at most two words ahead and never past punctuation, so
// "no romance, just fights" still asks for fights.
const NEGATION_BEFORE = /\b(no|not|without|less|avoid|avoiding|hate|dislike|don'?t|nothing|never|non|zero|minus)\b(\s+[^\s,.;:!?]+){0,2}\s*$/;
// …and "war-free", "gore free".
const NEGATION_AFTER = /^[- ]?free\b/;

/** Every non-negated theme cue in lower-cased text, with where it sits. */
function themeCues(lower: string): { at: number; end: number; themes: string[] }[] {
  const found: { at: number; end: number; themes: string[] }[] = [];
  for (const [pattern, themes] of KEYWORD_THEMES) {
    for (const match of lower.matchAll(new RegExp(`\\b(?:${pattern.source})\\b`, "g"))) {
      const at = match.index;
      const end = at + match[0].length;
      const negated = NEGATION_BEFORE.test(lower.slice(0, at)) || NEGATION_AFTER.test(lower.slice(end));
      if (!negated) found.push({ at, end, themes });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** AniList genres/tags a free-text wish asks for, in the order it mentions them. */
export function inferThemesFromText(text: string): string[] {
  return [...new Set(themeCues(text.toLowerCase()).flatMap(({ themes }) => themes))];
}

// Words that carry no title or theme of their own in a search like
// "a cozy slice of life manga" or "something with zombies".
const MOOD_FILLER = new Set([
  "a", "an", "the", "of", "and", "or", "with", "about", "some", "something", "anything",
  "manga", "manhwa", "manhua", "comic", "comics", "series", "story", "stories", "stuff", "vibes",
]);

/**
 * The themes of a search made only of mood words ("sad romance", "cozy
 * slice of life", "zombie apocalypse"); empty when any word could be part
 * of a title ("Demon Slayer", "Vampire Knight"), so title search stays in charge.
 */
export function moodThemes(text: string): string[] {
  const lower = text.toLowerCase();
  const cues = themeCues(lower);
  if (cues.length === 0) return [];
  for (const word of lower.matchAll(/[\p{L}\p{N}']+/gu)) {
    const start = word.index;
    const end = start + word[0].length;
    if (!MOOD_FILLER.has(word[0]) && !cues.some((cue) => cue.at <= start && end <= cue.end)) return [];
  }
  return inferThemesFromText(text);
}
