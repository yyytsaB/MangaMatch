// Recorded catalogue responses for the query-evaluation harness.
//
// Every upstream GraphQL request the code under test makes is keyed by a
// hash of its (whitespace-normalised) query text and variables. In the
// default "replay" mode the response comes from a committed fixture file and
// a request that was never recorded fails loudly — the unit tests never touch
// the network. "live" sends requests to the real catalogue (read-only public
// API) without saving anything; "record" does the same and rewrites the
// fixture file. Nothing here ever talks to a database.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type EvalMode = "replay" | "live" | "record";

export function evalMode(): EvalMode {
  const mode = process.env.EVAL_MODE;
  return mode === "live" || mode === "record" ? mode : "replay";
}

const FIXTURE_ROOT = fileURLToPath(new URL("./fixtures/", import.meta.url));
const CATALOGUE_URL = "https://graphql.anilist.co";

export interface Exchange {
  key: string;
  variables: Record<string, unknown>;
  status: number;
  body: unknown;
}

interface FixtureFile {
  caseId: string;
  recordedAt: string;
  exchanges: Exchange[];
}

export function requestKey(query: string, variables: Record<string, unknown>): string {
  const canonical = JSON.stringify([query.replace(/\s+/g, " ").trim(), variables]);
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

// Synopses are only displayed, never matched on; trimming them keeps the
// committed fixtures small without changing what the harness measures.
const MAX_FIXTURE_DESCRIPTION = 120;

function trimForFixture(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(trimForFixture);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        key === "description" && typeof inner === "string"
          ? inner.slice(0, MAX_FIXTURE_DESCRIPTION)
          : trimForFixture(inner),
      ])
    );
  }
  return value;
}

// The public catalogue allows ~30 requests a minute; recording stays under it.
const LIVE_REQUEST_GAP_MS = 2_200;
let lastLiveRequestAt = 0;
const realFetch: typeof fetch = globalThis.fetch.bind(globalThis);

async function liveRequest(init: RequestInit): Promise<{ status: number; body: unknown }> {
  for (let attempt = 0; ; attempt++) {
    const wait = lastLiveRequestAt + LIVE_REQUEST_GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastLiveRequestAt = Date.now();
    const { signal: _ignored, ...rest } = init;
    void _ignored;
    const res = await realFetch(CATALOGUE_URL, { ...rest, signal: AbortSignal.timeout(15_000) });
    if (res.status === 429 && attempt < 3) {
      const retryAfter = Number(res.headers.get("retry-after")) || 30;
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1_000));
      continue;
    }
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep the raw text
    }
    return { status: res.status, body };
  }
}

export interface CatalogueSession {
  fetch: typeof fetch;
  /** Variables of every upstream request made, in order. */
  requests: Record<string, unknown>[];
  /** Requests that had no recorded response (replay mode only). */
  misses: Record<string, unknown>[];
  /** Raw media objects seen in any response, by id (for leak checks). */
  media: Map<number, Record<string, unknown>>;
  /** Writes the fixture file in record mode; a no-op otherwise. */
  save(): void;
}

function collectMedia(body: unknown, into: Map<number, Record<string, unknown>>) {
  if (Array.isArray(body)) {
    body.forEach((item) => collectMedia(item, into));
  } else if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (typeof record.id === "number" && "title" in record) into.set(record.id, record);
    Object.values(record).forEach((inner) => collectMedia(inner, into));
  }
}

/** A fetch stand-in bound to one eval case's fixture file. */
export function catalogueSession(suite: string, caseId: string, mode: EvalMode = evalMode()): CatalogueSession {
  const file = path.join(FIXTURE_ROOT, suite, `${caseId}.json`);
  const recorded = new Map<string, Exchange>();
  if (mode === "replay" && existsSync(file)) {
    const fixture = JSON.parse(readFileSync(file, "utf8")) as FixtureFile;
    fixture.exchanges.forEach((exchange) => recorded.set(exchange.key, exchange));
  }
  const exchanges: Exchange[] = [];
  const session: CatalogueSession = {
    requests: [],
    misses: [],
    media: new Map(),
    fetch: async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url !== CATALOGUE_URL) throw new Error(`Eval harness blocked an unexpected request to ${url}`);
      const { query, variables = {} } = JSON.parse(String(init?.body ?? "{}"));
      session.requests.push(variables);
      const key = requestKey(query, variables);

      let exchange = recorded.get(key);
      if (!exchange) {
        if (mode === "replay") {
          session.misses.push(variables);
          throw new Error(
            `No recorded catalogue response for ${suite}/${caseId} ${JSON.stringify(variables)}. ` +
              "Run `npm run eval:record` to refresh the fixtures."
          );
        }
        const { status, body } = await liveRequest(init ?? {});
        exchange = { key, variables, status, body: trimForFixture(body) };
        exchanges.push(exchange);
      }
      collectMedia(exchange.body, session.media);
      return new Response(JSON.stringify(exchange.body), {
        status: exchange.status,
        headers: { "Content-Type": "application/json" },
      });
    },
    save() {
      if (mode !== "record") return;
      mkdirSync(path.dirname(file), { recursive: true });
      // One exchange per line keeps re-recorded fixtures reviewable as diffs.
      const header: Omit<FixtureFile, "exchanges"> = { caseId, recordedAt: new Date().toISOString().slice(0, 10) };
      const head = JSON.stringify(header).slice(0, -1);
      writeFileSync(file, `${head},"exchanges":[\n${exchanges.map((e) => JSON.stringify(e)).join(",\n")}\n]}\n`);
    },
  };
  return session;
}
