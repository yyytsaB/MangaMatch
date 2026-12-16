<p align="center">
  <img src="public/logo.png" alt="MangaMatch Logo" width="500" />
</p>

##

MangaMatch is a personal manga tracker with grounded recommendations. Search or browse real catalogue data, keep a shelf of what you're reading, organise it with your own colour-coded categories, and get five picks at a time that are ranked against your taste — every pick is a real manga from [AniList](https://anilist.co/), never a title an AI made up.

No account needed: each browser gets an anonymous session, and a starter shelf is seeded on the first visit so there's something to explore.

## Features

- **Library** — poster grid or compact list, filters for reading status, category, and genre, in-library title search, and six sort orders. Filters, search, sort, and layout live in the URL, so Back from a title (or a shared link) returns to the exact same shelf. On phones the filters move into a slide-over drawer.
- **Reading progress & notes** — titles you're reading show *Ch. 12 / 120* with a one-tap **+1** on every library card and row; the title page has a chapter counter (type a number or step it) and a private notes field.
- **Title pages** — reading status, a 1–10 rating, colour-coded categories, publication metadata, synopsis, quick links to online readers, and a one-click **Find similar**.
- **Search & browse** — title search plus Trending / Most popular / Top rated tabs with a genre filter (light novels are left out), 20 titles at a time with **Load more**. Titles that contain what you typed lead, most-read first ("Demon Slayer" opens with the series, not an obscure namesake). Misspelled or run-together searches ("solo levling", "one peice", "chainsawman") retry corrected terms, most-read first, and keep only close title matches. A search made only of mood words ("sad romance", "cozy slice of life") is topped up with popular titles carrying those themes. Titles already on your shelf show as *In library*.
- **Recommendations** — a three-step flow: pick genres, themes, completion status, length, content rating, and free-text extra preferences; optionally anchor on favourites from your library; then get five picks, each with a *Why this matches you* rationale. Your own ratings are used automatically: titles you rated 8–10 steer picks toward them, titles you rated 1–4 steer away. Save a pick, mark it as already read (saved as *Completed*), mark it *Not interested* (never suggested again — with Undo, and restorable any time from **Hidden picks**), ask for more, or ask for **something different** — lesser-known, highly rated hidden gems.
- **Backup & restore** — export your library (including progress and notes) and categories as JSON, then import it later in *Merge & update* or *Replace library* mode.
- **Import from AniList** — enter the username of a public AniList manga list to add its titles with status, score, and chapter progress. Titles already on your shelf are left exactly as they are; dropped titles, light novels, and adult entries are skipped.

## Tech Stack

| Layer | Choice |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org/) (App Router, Turbopack, `proxy.ts` for session cookies) + React 19 + TypeScript |
| Styling | Tailwind CSS v4 with design tokens in `app/globals.css` (see `DESIGN.md`) |
| Fonts | Space Grotesk (display), Inter (body), JetBrains Mono (labels) via `next/font/google` |
| Database | Prisma 6 — local SQLite in development, [Turso](https://turso.tech/) (libSQL) in production |
| Catalogue data | [AniList GraphQL API](https://docs.anilist.co/) (public, no key) |
| Ranking | [Gemini API](https://ai.google.dev/) (Flash) with structured JSON output |
| Testing | [Vitest](https://vitest.dev/) + Testing Library (unit, API route, and component suites), [Playwright](https://playwright.dev/) (E2E smoke) |
| CI | GitHub Actions — typecheck, Vitest, lint, build, Playwright (`.github/workflows/ci.yml`) |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 20+
- A free [Gemini API key](https://aistudio.google.com/apikey) (only needed for recommendations)

### Setup

1. Install dependencies (this also runs `prisma generate`):

   ```bash
   npm install
   ```

2. Create `.env.local` in the project root:

   ```bash
   GEMINI_API_KEY=your_key_here
   DATABASE_URL=file:./dev.db
   ```

   For production on Turso, set `DATABASE_URL=libsql://<your-db>.turso.io` and `TURSO_AUTH_TOKEN` in your host's environment instead. Never commit either value.

3. Create the local database:

   ```bash
   npx prisma migrate deploy
   ```

4. Start the dev server and open [http://localhost:3000](http://localhost:3000):

   ```bash
   npm run dev
   ```

> **Windows:** if PowerShell blocks the `npm.ps1` / `npx.ps1` shims, use `npm.cmd` and `npx.cmd`.

### Quality gates

Every change should leave all of these green (CI runs the same steps):

```bash
npm test                          # Vitest: lib/, app/api/, components, and page flows
npx tsc --noEmit                  # strict typecheck
npm run lint -- --max-warnings=0  # ESLint (Next.js + React 19 rules)
npm run build                     # prisma generate && next build
npm run test:e2e                  # Playwright smoke (needs a build first)
```

The Playwright suite (`e2e/smoke.spec.ts`) covers the four core flows — library filter → detail → back, search → add, recommend → save, and export → import — plus the mobile filter drawer. It starts `next start` on port 3100 against a throwaway SQLite file (`prisma/e2e.db`, recreated each run) and stubs the catalogue and ranking endpoints in the browser, so it needs no API keys and never touches a remote database. Install the browser once with `npx playwright install chromium`.

### Query evaluation harness

`tests/eval/` replays a fixed set of seed queries — exact, romanized, native-script and fan-abbreviated titles, misspellings, punctuation/width variants, mood phrases, hostile edge cases, and a held-out group added after the fixes to check they generalise — through `GET /api/manga/search` against catalogue responses recorded in `tests/eval/fixtures/`. Each case checks recall ("the series is in the top N") plus global rules: no duplicate entries, no adult/Hentai entries, no novels, and at most two upstream requests per page. Mood cases also check that results really carry the theme (a genre, or a tag the catalogue ranks ≥ 60% for that title). A second suite checks every genre/theme the app can query against the catalogue's recorded genre and tag vocabulary. It runs offline inside `npm test`; cases marked `knownGap` must keep failing until they are fixed and promoted.

```bash
npm run eval         # offline, prints the recall table
npm run eval:live    # same cases against the live catalogue (read-only, throttled); prints the table
npm run eval:record  # live, and rewrites the fixtures (add `-- -t <case-id>` to refresh one case)
```

None of these touch a database.

## Project Structure

```
app/
  page.tsx                 landing page + recently added (server component)
  library/page.tsx         Suspense shell for the URL-driven library view
  library/[id]/page.tsx    title page (session-scoped server component)
  search/page.tsx          search + browse
  recommendations/page.tsx three-step recommendation flow
  api/                     manga CRUD, search/browse, export/import, categories, recommend, dismissed
components/
  library/                 LibraryView, LibrarySidebar, LibraryToolbar, LibraryGrid, LibraryList,
                           ManageCategoriesModal, ImportLibraryModal, BackToLibraryLink
  search/                  MangaPosterCard, AddToLibraryModal
  recommendations/         StepIndicator, FilterStep, BaseMangaStep, RecommendationResults,
                           RecommendationCard
  Icons.tsx                the single 16px stroke icon set
  Modal.tsx                accessible dialog / sheet (focus trap, Escape, backdrop, focus restore)
  …                        PageHeader, CoverImage, Toast, ConfirmModal, StatusBadge, CategoryChip, editors
lib/
  anilist.ts               AniList queries, retries, candidate pool
  gemini.ts                ranking prompt, Gemini client, structured-output parsing
  library-view.ts          library URL state, filtering/sorting, facet counts
  session.ts, http.ts      anonymous session lookup, client fetch helper
  validation.ts            request validation shared by every write route
  ui.ts                    Tailwind recipes built on the design tokens
prisma/                    schema + migrations (Manga, Category, StarterLibrary, DismissedManga — all session-scoped)
proxy.ts                   issues the session cookie on first visit
tests/                     Vitest suites (api/, lib/, components/, pages/, eval/ query harness)
e2e/                       Playwright smoke tests
```

## How Recommendations Work

1. `getCandidatePool()` (`lib/anilist.ts`) fetches real manga (format `MANGA` only — no light novels or one-shots) that match your filters, sorted by popularity. Content rating maps to AniList genres: *Safe* excludes Ecchi (and titles strongly tagged with adult-flagged themes or nudity), *Mature* targets Ecchi, and adult/Hentai titles are always excluded. Themes named in *Extra preferences* ("zombie apocalypse", "villainess", "no romance") are mapped to AniList genres/tags and fill spare query slots.
2. **Something different** switches the pool to hidden gems: sorted by score within a 2,000–20,000 popularity band (score > 75), dropping stubs under 3 chapters and keeping one title per franchise, skipping franchises already on your shelf.
3. Otherwise, AniList's community "readers also liked" picks go to the front of the pool — for the favourites you anchored on, or, if you didn't anchor, for your two highest-rated titles (kept within any genres you selected).
4. Titles already in your library, picks you've already seen this session, and anything you marked *Not interested* are excluded by AniList ID, and the pool keeps one entry per series (no "Jujutsu Kaisen" next to "Jujutsu Kaisen 0").
5. Gemini receives the numbered candidate list (with chapter counts and scores) plus your taste signals — up to 8 titles you rated 8–10 and 5 you rated 1–4 — and returns structured JSON selecting five by index, each with a short rationale. It can only rank what it was given.

## Known Limitations

- Anonymous sessions only: your library lives with the session cookie in one browser. Use **Export** to move it elsewhere (optional accounts are planned in `ROADMAP.md`).
- Search and Browse load 20 titles at a time (**Load more**, up to page 50); search runs on submit rather than as you type.
- Content rating is based on AniList genres and tags, not a per-chapter rating.
- Covers load straight from AniList's CDN (lazy-loaded, with a title fallback if one fails).
- Recommendations need a `GEMINI_API_KEY`; everything else works without one.
