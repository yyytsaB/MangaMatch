# MangaMatch — Roadmap & Vertical Slices

> **Baseline (audited 2026-11-23):** 114/114 Vitest tests passing · `tsc --noEmit` passing · `npm run lint` failing (18 errors, 7 warnings; missing from CI) · Live Turso credentials currently exposed in tracked `scratch/` scripts.

## Model Routing Strategy

- **Neon (Planning & Design Contracts):** Audits codebase, clears FOG decisions, maintains `AGENTS.md`, `ROADMAP.md`, and `DESIGN.md`.
- **Codex (Slices 0, 1, and backend parts of Slice 3):** Security hardening, Prisma/Turso alignment, API validation, AniList/Gemini recommendation pipeline, and strict Red-Green Vitest TDD.
- **Claude (Slice 2 and UI parts of Slice 3):** Executing `DESIGN.md` anti-slop UI polish, decomposing monolithic React pages, accessibility/motion engineering, and Playwright E2E smoke tests.

---

## CLEAR — Ordered Vertical Slices

### Slice 0: Security, Hygiene & CI Gates
**Owner:** Codex *(after User completes manual token rotation)* · **Blocked by:** None

- [x] **[USER MANUAL]** Revoke/rotate the exposed Turso auth token (`turso db tokens invalidate`) leaked in `scratch/*-turso*.mjs` and update Vercel environment variables.
- [x] Delete tracked `scratch/` scripts from git and add `/scratch` to `.gitignore`.
- [x] Add `npm run lint` to `.github/workflows/ci.yml` and fix all 18 ESLint errors + 7 warnings (including React 19 synchronous `setState` in `app/search/page.tsx:65`).
- [x] Align `@prisma/adapter-libsql` with `@prisma/client` (`6.x`) in `package.json`, and reconcile `prisma/migrations/` with `prisma/schema.prisma` (`sessionId` columns & compound uniques).
- [x] **Security fixes (write failing tests first):**
  - [x] Scope `app/library/[id]/page.tsx` by `sessionId` and guard `parseId(id)` (return `notFound()` instead of 500 on invalid IDs).
  - [x] Verify `categoryId` belongs to `sessionId` in `app/api/manga/[id]/categories/route.ts` (close cross-session IDOR).
  - [x] Route `app/api/manga/import/route.ts` through `lib/validation.ts` (`parseHttpUrl`, `READING_STATUS_VALUES`, rating bounds, max item cap, preserve category `color`, clean up orphaned categories on `replace` mode).
  - [x] Route `app/api/recommend/route.ts` through `readJsonBody` + `lib/validation.ts` (400 on malformed JSON, bounded `customQuery`/`excludeTitles`/`genres`/`baseMangaIds`).
  - [x] Move `GEMINI_API_KEY` from query string to `x-goog-api-key` header in `lib/gemini.ts`.
  - [x] *(Found in review)* `getSessionId()` swallowed Next.js prerender bailouts, so `/` was statically prerendered with the `"default"` session for every visitor; now rethrows via `unstable_rethrow` (`/` is dynamic again).

**Exit Gate:** `npm test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` all pass; zero credentials in tracked files.

---

### Slice 1: Core Bug Fixes & Recommender Hardening (Red-Green TDD)
**Owner:** Codex · **Blocked by:** Slice 0

Write failing Vitest regression tests for each item before implementing:

- [x] **Fix base-manga community recs being sliced off** (`app/api/recommend/route.ts:74-116`): interleave or prioritize `getMediaRecommendations()` candidates at the front of the pool before slicing to 25.
- [x] **Include chapter counts in Gemini candidate rows** (`lib/gemini.ts:95-101`) so the prompt's chapter-length instruction actually works.
- [x] **Wire `contentRating` cleanly (resolved via `FOG-1`):** keep `isAdult: false` on all AniList queries (never pure adult/Hentai); `"safe"` excludes `Ecchi` & `Hentai`; `"any"` is unrestricted non-adult; `"mature"` targets borderline/Ecchi manga (ensure Ecchi candidates are queried/prioritized in `getCandidatePool` & prompt while still excluding `Hentai` / `isAdult: true`).
- [x] **Fix "Yes, Add as Completed" saving as `"planning"`** (`app/api/manga/add/route.ts` + `app/recommendations/page.tsx:169-196`): accept validated optional `readingStatus` on add (default `"planning"`) and pass `"completed"` from the Already Read modal.
- [x] **Preserve full metadata when saving recommendations** (`app/api/recommend/route.ts:138-149` + `app/recommendations/page.tsx:137-151`): include `authors`, `publishedFrom`, `publishedTo`, `volumes`, and `score` in recommendation responses and pass them to `addMangaToLibrary()`.
- [x] **Fix starter-pack data drift & sorting bugs:**
  - [x] Trim items in `parseList()` (`lib/manga.ts`) and normalize `lib/starter-data.ts` genres (`"Action,Fantasy"`) and dates (ISO `YYYY-MM-DD`).
  - [x] Sort `year-newest` / `year-oldest` by parsed date/timestamp rather than raw `.localeCompare()`.
- [x] **Fix session bootstrap & starter-pack resurrection:**
  - [x] Establish a single consistent session cookie on first visit so `/` (SSR) and `/library` (client) never split into `"default"` vs UUID.
  - [x] Prevent `seedStarterLibraryIfEmpty()` from re-seeding after a user intentionally deletes all manga, and make seeding concurrency-safe (idempotent upsert/guard).
- [x] **Sync `/search` with saved library** (`app/search/page.tsx:38`): pre-populate `addedIds` from the user's library on mount; deduplicate exclusions in `/api/recommend` by `anilistId` rather than title string.
- [x] **API reliability & test speed:**
  - [x] Upgrade `lib/gemini.ts` to Gemini structured JSON output (`responseMimeType: "application/json"` + `responseSchema`).
  - [x] Add `AbortSignal.timeout()` to AniList & Gemini `fetch()` calls, plus short TTL caching on AniList browse/search endpoints.
  - [x] Use `vi.useFakeTimers()` in `tests/lib/anilist.test.ts` so the test suite runs in ~1s instead of sleeping real retry delays.

**Exit Gate:** Every bug has a regression test; all 4 CI gates green.

---

### Slice 2: Anti-Slop UI Polish, Design System Alignment & Modularization
**Owner:** Claude · **Blocked by:** Slice 1

Execute `DESIGN.md` (approved via `FOG-2`) systematically across the app:

- [x] **Tokens & Anti-Slop Cleanup:**
  - [x] Define canonical CSS custom properties and Tailwind `@theme` tokens in `app/globals.css` and simplify `lib/ui.ts`.
  - [x] Remove `components/AmbientBackground.tsx` drifting glow blobs, hero stacked glows, card shimmer sweeps, neon colored box-shadows, and `backdrop-blur-xl` on near-opaque surfaces.
  - [x] Replace all UI emojis (`✨`, `⚙️`, `🏷️`, `🔥`, `⭐`, `📥`, `📤`, `📚`, `🎭`, `🎯`, `📖`, `📁`, `⚡`, `🔍`, `🏆`) with one unified 16px stroke SVG icon set.
  - [x] Rewrite vendor-leaking UI copy (`"AniList GraphQL"`, `"Gemini AI"`, `"Why Gemini picks this"`) into natural product copy (`"Why this matches you"`, `"Extra preferences"`, `"Find recommendations"`).
- [x] **Layout & Visual Consistency:**
  - [x] Standardize container width to `max-w-7xl` across `Nav.tsx` and every page route.
  - [x] Unify page headers (`PageHeader`), border radii (`rounded-xl` cards/panels, `rounded-lg` inputs/list items, `rounded-full` pills/buttons), and `1px` borders.
  - [x] Render actual stored `category.color` on category chips and filter pills instead of hardcoded blue/gold.
  - [x] Match `MangaCardSkeletons` grid columns (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5`) to the real poster grids; remove invalid utility classes (`py-0.2`).
- [x] **Decompose Monolithic Pages:**
  - [x] Split `app/library/page.tsx` (964L) into `LibrarySidebar`, `LibraryToolbar`, `LibraryGrid`, `LibraryList`, `ManageCategoriesModal`, and `ImportLibraryModal`.
  - [x] Split `app/recommendations/page.tsx` (713L) into `FilterStep`, `BaseMangaStep`, `RecommendationResults`, and `RecommendationCard`.
  - [x] Extract `MangaPosterCard` and `AddToLibraryModal` from `app/search/page.tsx` (486L).
- [x] **UX, Accessibility & Motion Craft:**
  - [x] Sync Library filters, search, sort, and view mode to URL search params so navigating back from `/library/[id]` preserves state.
  - [x] Convert `<div onClick={() => router.push(...)}>` cards to semantic `<Link>` elements.
  - [x] Upgrade `components/Modal.tsx` with `role="dialog"`, `aria-modal="true"`, Escape & backdrop close, and focus management; add mobile filter drawer on `/library` and responsive step bar on `/recommendations`.
  - [x] Make card quick-actions accessible on touch and keyboard focus (no hover-only controls); add `loading="lazy"` + `onError` fallback to `CoverImage`.
  - [x] Replace `transition-all duration-300` and 600ms entrance keyframes with targeted GPU transitions (`150-220ms`, `cubic-bezier(0.23, 1, 0.32, 1)`), `:active { scale(0.97) }`, `@media (hover: hover) and (pointer: fine)`, and complete `prefers-reduced-motion` handling.
- [x] **Verification & Docs:**
  - [x] Add a lean Playwright E2E smoke test covering the 4 core flows (Library filter/detail, Search → Add, Recommend → Save, Export/Import).
  - [x] Update `README.md` to match current architecture (Turso + sessions, real commands, accurate limitations).
  - [x] *(Found in review)* Modal focus trap leaked on Shift+Tab from a focused sheet; library view went stale on same-route navigation (Nav → Library while filtered); covers that failed before hydration never showed the title fallback; a failed category tag, toggle, or post-import refresh was reported as (or hid) a failure. All fixed with regression tests.
  - [x] *(Added)* Playwright smoke wired into CI (`npm run test:e2e` after the build; throwaway `prisma/e2e.db`, catalogue/ranking stubbed at the browser boundary). Page-flow regressions from Slice 1 ported from the hook-mock harness to Testing Library + jsdom.

**Exit Gate:** Desktop + mobile visual check matches `DESIGN.md`; lint, typecheck, Vitest, Playwright smoke, and production build all green.

---

### Slice 3: Feature Evolution (Post-Polish)
**Owner:** Codex (API/DB) + Claude (UI) · **Blocked by:** Slice 2 (and `FOG-4` for 3A)

Confirmed execution order (`3A → 3B → 3C → 3D`, locked via `FOG-3`):

- [x] **Slice 3A — Smarter Recommendation Engine:** Auto-feed user's high-rated (8–10★) and low-rated (1–4★) titles as taste signals; real hidden-gems retrieval in `diverge` mode; persistent per-session `DismissedManga` table; 1-click *"Find Similar"* CTA on `/library/[id]`.
  - [x] Taste signals: up to 8 loved / 5 disliked titles in the ranking prompt; when no anchor is chosen, the two highest-rated titles seed AniList community picks (kept inside selected genres).
  - [x] Hidden gems per `FOG-4` (score-sorted popularity band, `format_in: [MANGA]` on every pool query, stub + one-per-franchise guards, shelf franchises skipped).
  - [x] `DismissedManga` model + migration `20261125000000_add_dismissed_manga`; `GET/POST/DELETE /api/dismissed` (validated, session-scoped); excluded from every pool. *Not interested* (with Undo) and *Just dismiss* both persist.
  - [x] *Find similar* on `/library/[id]` → `/recommendations?similarTo=<id>` auto-runs anchored on that title.
  - [x] *(Found in review)* Diverge shared a page counter with Suggest more (skipped the best gems); community picks could include novels; franchise dedup ran before route filters; `Re:`-style titles collapsed to one franchise; Undo could restore into a newer batch; toasts closed under the pointer/focus; "Just dismiss" became permanent without a way back (added **Hidden picks** with Restore); `/api/recommend` now degrades gracefully if the dismissed table is missing. All fixed with regression tests.
  - [x] **[USER MANUAL]** Apply `prisma/migrations/20261125000000_add_dismissed_manga/migration.sql` to Turso before deploying.
- [x] **Slice 3B — Reading Progress & Notes:** Track `chaptersRead` with quick `+1` stepper on `"reading"` cards + personal notes field on detail page.
  - [x] `chaptersRead` (default 0) + `notes` on `Manga`; migration `20261216101414_add_reading_progress_and_notes` is two plain `ALTER TABLE … ADD COLUMN` statements (no table rebuild).
  - [x] `PATCH /api/manga/[id]` validates `chaptersRead` (0–100000), an atomic `chaptersReadDelta` step (rapid taps can't overwrite each other; clamped at 0), and `notes` (trimmed, ≤ 5000 chars, blank clears). Backups export/restore both.
  - [x] *Ch. 12 / 120* + **+1** on reading cards (grid footer with a progress hairline, list rows), optimistic with rollback + toast; detail page gets a −/input/+ chapter editor and a notes editor (Save, Ctrl/Cmd+Enter, live "Saved" status). Playwright smoke covers step → reload → edit → reload.
  - [ ] **[USER MANUAL]** Apply `prisma/migrations/20261216101414_add_reading_progress_and_notes/migration.sql` to Turso before deploying.
- [x] *(Added — query hardening, 2026-12-16)* Harem theme queried via AniList's real tag (`Female Harem`; plain `Harem` matched nothing); novels kept out of Search/Browse; spoiler/adult tags never shown as chips and *Safe* drops strongly adult-tagged titles; misspelled-search fallback (one aliased request, Dice-ranked); case-insensitive search cache; one entry per series in every pool; free-text preferences mapped to genres/tags for retrieval.
- [ ] **Slice 3C — Search Pagination & External Import:** Paginated Search/Browse + debounced search + AniList username library import.
  - [x] Paginated Search/Browse: `?page=` (validated 1–50) on `/api/manga/search` and `/api/manga/trending`, 20 per page from AniList `pageInfo.hasNextPage`, each page cached separately; **Load more** appends without duplicates. Typo fallback runs on page 1 only.
  - [ ] Debounced search — *deferred (2026-12-16):* AniList is rate-limited to 30 req/min (degraded), and partial words return empty results that would trigger the 3-term typo fallback on most keystrokes. Revisit with exact-only search while typing + fallback on submit.
  - [x] AniList username library import: `POST /api/manga/import/anilist` reads a public list (≤ 2 requests, 1,000 titles) and adds only titles not already on the shelf, with status (CURRENT/REPEATING/PAUSED → reading, COMPLETED, PLANNING; DROPPED skipped), score /10 and chapter progress; novels/adult entries skipped; every entry runs through the backup validator. *From AniList* tab in the Import dialog. No schema change.
- [x] *(Added — query evaluation harness, 2026-12-16)* `tests/eval/`: 90 seed queries replayed offline from recorded catalogue fixtures inside `npm test` (`npm run eval` prints the recall table; `eval:live` / `eval:record` hit the live catalogue, read-only), plus a genre/tag vocabulary check. Fixes it drove, each with a failing test first: popularity-aware ranking of title matches; popularity-sorted typo fallback with short-word and run-together-word retries; firewall-rejected (403) punctuation retried as plain words; mood phrases topped up with strongly themed popular titles; *cozy* → Iyashikei; negation no longer crosses punctuation. Seed recall@1 46/54 → 54/54; held-out recall@1 9/18 → 13/18 (5 held-out gaps recorded as `knownGap`).
- [ ] **Slice 3D — Optional Accounts:** Auth (Better Auth / Auth.js) with seamless "claim anonymous session library" migration.

---

## FOG — Open Decisions & Spikes

Resolve each item before starting the slice it blocks:

- [x] **`[DECISION] FOG-1` (Slice 1 — Resolved):** Keep `isAdult: false` everywhere (never literal adult/Hentai content). Wire `"mature"` specifically for borderline/Ecchi manga (prioritize/filter Ecchi candidates while still rejecting `Hentai`), `"safe"` to hide Ecchi/Hentai, and `"any"` for standard non-adult browsing.
- [x] **`[DECISION] FOG-2` (Slice 2 — Resolved):** Refine and elevate the existing **Midnight Ink (`#0B1220`) + Warm Brass (`#E8C77E`)** dark editorial palette as specified in `DESIGN.md`.
- [x] **`[DECISION] FOG-3` (Slice 3 — Resolved):** Execute Slice 3 in exact order: **`3A → 3B → 3C → 3D`**.
- [x] **`[SPIKE] FOG-4` (Slice 3A — Resolved 2026-11-24):** Hidden Gems are viable via `sort: SCORE_DESC` + `popularity_greater: 2000` / `popularity_lesser: 20000` + `averageScore_greater: 75`; quality holds across genres and deeper pages (e.g. *Medalist*, *Ikoku Nikki*, *Hirayasumi*, *Ping Pong*, *Space Brothers*, *Blue Giant*). Two guards are mandatory: (1) `format_in: [MANGA]` — without it light novels are ~⅔ of the band (also applied to every recommendation-pool query); (2) drop known stubs (< 3 chapters) and keep one title per franchise, skipping franchises already on the shelf (spin-off arcs like *Umineko* episodes otherwise crowd the pool).

---

## DEFERRED — Parked Out of Scope

- Normalized `Genre` and `Author` relational join tables (trimmed comma strings are fast and simple well past 1,000 titles/session).
- Multi-LLM provider abstraction layer (stick to Gemini Flash until there is a concrete reason to swap).
- Self-hosted cover image proxy/cache (AniList CDN + client `loading="lazy"` + fallback is sufficient).
- Public social profiles, shared lists, or native mobile apps.
