// Query-evaluation harness for Search.
//
// Runs every seed query in ./search-cases.ts through GET /api/manga/search
// against recorded catalogue responses (./fixtures/search), checks recall and
// the global safety rules, and prints a recall table with `npm run eval`.
// `npm run eval:live` runs the same cases against the live catalogue and
// `npm run eval:record` refreshes the fixtures. No database is involved.
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { catalogueSession, evalMode } from "./catalogue-replay";
import { SEARCH_CASES, type SearchCase } from "./search-cases";

interface Check {
  name: string;
  pass: boolean;
  detail?: string;
}

interface CaseResult {
  testCase: SearchCase;
  rank: number | null;
  resultCount: number;
  requests: number;
  checks: Check[];
  topTitles: string[];
}

interface ResultRow {
  anilistId: number;
  title: string;
  genres: string[];
}

// Each typed query may cost the exact search plus one batched fallback.
const MAX_UPSTREAM_REQUESTS_PER_PAGE = 2;
// A tag ranked this high is what the title is about, not a passing element.
const STRONG_TAG_RANK = 60;

const mode = evalMode();
const outcomes: CaseResult[] = [];

async function runCase(testCase: SearchCase): Promise<CaseResult> {
  vi.resetModules();
  const session = catalogueSession("search", testCase.id);
  vi.stubGlobal("fetch", session.fetch);
  const errors: string[] = [];
  const consoleError = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(" "));
  });

  const pages = testCase.pages ?? [1];
  const results: ResultRow[] = [];
  const statuses: number[] = [];
  try {
    const { GET } = await import("@/app/api/manga/search/route");
    for (const page of pages) {
      const url = `/api/manga/search?q=${encodeURIComponent(testCase.query)}&page=${page}`;
      const res = await GET(new NextRequest(new URL(url, "http://localhost")));
      statuses.push(res.status);
      const body = await res.json();
      if (res.ok) results.push(...(body.results as ResultRow[]));
    }
  } finally {
    session.save();
    vi.unstubAllGlobals();
    consoleError.mockRestore();
  }

  const checks: Check[] = [];
  const check = (name: string, pass: boolean, detail?: string) => checks.push({ name, pass, detail });

  const expectedStatus = testCase.status ?? 200;
  check(
    "status",
    statuses.every((status) => status === expectedStatus),
    `got ${statuses.join(",")}${errors.length ? ` (${errors[0].slice(0, 160)})` : ""}`
  );
  check("recorded", session.misses.length === 0, `${session.misses.length} unrecorded request(s)`);

  const ids = results.map((r) => r.anilistId);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  check("no duplicates", dupes.length === 0, `repeated ids ${[...new Set(dupes)].join(", ")}`);

  const adult = results.filter((r) => {
    const raw = session.media.get(r.anilistId);
    return r.genres.includes("Hentai") || raw?.isAdult === true;
  });
  check("no adult leak", adult.length === 0, adult.map((r) => r.title).join(", "));

  const novels = results.filter((r) => session.media.get(r.anilistId)?.format === "NOVEL");
  check("no novels", novels.length === 0, novels.map((r) => r.title).join(", "));

  check(
    "request budget",
    session.requests.length <= MAX_UPSTREAM_REQUESTS_PER_PAGE * pages.length,
    `${session.requests.length} upstream request(s)`
  );

  let rank: number | null = null;
  if (testCase.expect) {
    const { ids: wanted, within, label } = testCase.expect;
    const index = results.findIndex((r) => wanted.includes(r.anilistId));
    rank = index === -1 ? null : index + 1;
    check(`${label} in top ${within}`, rank !== null && rank <= within, rank === null ? "missing" : `rank ${rank}`);
  }
  if (testCase.minResults !== undefined) {
    check(`≥ ${testCase.minResults} results`, results.length >= testCase.minResults, `${results.length} results`);
  }
  if (testCase.maxResults !== undefined) {
    check(`≤ ${testCase.maxResults} results`, results.length <= testCase.maxResults, `${results.length} results`);
  }
  if (testCase.themeShare) {
    const { themes, min } = testCase.themeShare;
    const matching = results.filter((r) => r.genres.some((g) => themes.includes(g))).length;
    const share = results.length ? matching / results.length : 0;
    check(
      `${Math.round(min * 100)}% ${themes.join("/")}`,
      results.length > 0 && share >= min,
      `${matching}/${results.length} match`
    );
  }

  if (testCase.strongThemeShare) {
    const { themes, min } = testCase.strongThemeShare;
    const strong = results.filter((r) => {
      const raw = session.media.get(r.anilistId) as
        | { genres?: string[]; tags?: { name: string; rank?: number | null }[] }
        | undefined;
      return (
        (raw?.genres ?? []).some((g) => themes.includes(g)) ||
        (raw?.tags ?? []).some((t) => themes.includes(t.name) && (t.rank ?? 0) >= STRONG_TAG_RANK)
      );
    }).length;
    const share = results.length ? strong / results.length : 0;
    check(
      `${Math.round(min * 100)}% strongly ${themes.join("/")}`,
      results.length > 0 && share >= min,
      `${strong}/${results.length} strongly match`
    );
  }

  return {
    testCase,
    rank,
    resultCount: results.length,
    requests: session.requests.length,
    checks,
    topTitles: results.slice(0, 3).map((r) => r.title),
  };
}

function recallAt(k: number, cases: CaseResult[]): string {
  const scored = cases.filter((c) => c.testCase.expect);
  const hits = scored.filter((c) => c.rank !== null && c.rank <= k).length;
  return `${hits}/${scored.length} (${Math.round((hits / scored.length) * 100)}%)`;
}

function report(cases: CaseResult[]): string {
  const rows = cases.map((c) => {
    const failed = c.checks.filter((ch) => !ch.pass);
    const verdict = failed.length === 0 ? "pass" : c.testCase.knownGap ? "known gap" : "FAIL";
    return [
      c.testCase.id,
      c.testCase.kind,
      JSON.stringify(c.testCase.query.length > 28 ? `${c.testCase.query.slice(0, 25)}…` : c.testCase.query),
      c.rank === null ? (c.testCase.expect ? "—" : "") : String(c.rank),
      String(c.resultCount),
      String(c.requests),
      verdict,
      failed.map((ch) => `${ch.name}: ${ch.detail ?? ""}`).join("; ") || c.topTitles.join(" | "),
    ];
  });
  const header = ["case", "kind", "query", "rank", "n", "req", "verdict", "notes / top results"];
  const widths = header.map((h, i) => Math.min(i === 7 ? 90 : 34, Math.max(h.length, ...rows.map((r) => r[i].length))));
  const line = (cells: string[]) => cells.map((cell, i) => cell.slice(0, widths[i]).padEnd(widths[i])).join("  ");

  const kinds = [...new Set(cases.map((c) => c.testCase.kind))];
  const byKind = kinds.map((kind) => {
    const ofKind = cases.filter((c) => c.testCase.kind === kind);
    const passed = ofKind.filter((c) => c.checks.every((ch) => ch.pass)).length;
    return `${kind} ${passed}/${ofKind.length}`;
  });
  const passed = cases.filter((c) => c.checks.every((ch) => ch.pass)).length;
  return [
    `Search eval (${mode}) — ${cases.length} queries`,
    "",
    line(header),
    line(widths.map((w) => "-".repeat(w))),
    ...rows.map(line),
    "",
    `recall@1  ${recallAt(1, cases)}`,
    `recall@3  ${recallAt(3, cases)}`,
    `recall@10 ${recallAt(10, cases)}`,
    `all checks pass: ${passed}/${cases.length} (${byKind.join(", ")})`,
  ].join("\n");
}

describe(`search query evaluation (${mode})`, () => {
  it.each(SEARCH_CASES.map((c) => [c.id, c] as const))(
    "%s",
    async (_id, testCase) => {
      const outcome = await runCase(testCase);
      outcomes.push(outcome);
      if (mode !== "replay") return; // live data drifts: report, don't gate
      const failed = outcome.checks.filter((ch) => !ch.pass);
      if (testCase.knownGap) {
        expect(failed.length, `"${testCase.id}" now passes — remove its knownGap`).toBeGreaterThan(0);
      } else {
        expect(failed.map((ch) => `${ch.name}: ${ch.detail}`)).toEqual([]);
      }
    },
    mode === "replay" ? 10_000 : 120_000
  );

  it("has a unique id per case", () => {
    const ids = SEARCH_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

afterAll(() => {
  if (mode !== "replay" || process.env.EVAL_REPORT) console.log(report(outcomes));
});
