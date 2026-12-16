import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const searchMangaPage = vi.fn();
vi.mock("@/lib/anilist", () => ({ searchMangaPage: (q: string, page: number) => searchMangaPage(q, page) }));

const { GET } = await import("@/app/api/manga/search/route");

function request(url: string) {
  return new NextRequest(new URL(url, "http://localhost"));
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  searchMangaPage.mockReset();
});

describe("GET /api/manga/search", () => {
  it("400s when 'q' is missing", async () => {
    const res = await GET(request("/api/manga/search"));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Missing query parameter 'q'",
    });
    expect(searchMangaPage).not.toHaveBeenCalled();
  });

  it("returns the query alongside the first page of results", async () => {
    searchMangaPage.mockResolvedValue({ results: [{ anilistId: 1, title: "Berserk" }], hasNextPage: false });

    const res = await GET(request("/api/manga/search?q=berserk"));

    expect(searchMangaPage).toHaveBeenCalledWith("berserk", 1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      query: "berserk",
      page: 1,
      hasNextPage: false,
      results: [{ anilistId: 1, title: "Berserk" }],
    });
  });

  it("passes on the themes a mood search was topped up with", async () => {
    searchMangaPage.mockResolvedValue({ results: [{ anilistId: 1, title: "Orange" }], hasNextPage: false, themes: ["Tragedy", "Romance"] });

    const res = await GET(request("/api/manga/search?q=sad%20romance"));

    expect(await res.json()).toMatchObject({ themes: ["Tragedy", "Romance"] });
  });

  it("forwards a requested page", async () => {
    searchMangaPage.mockResolvedValue({ results: [], hasNextPage: true });

    const res = await GET(request("/api/manga/search?q=berserk&page=3"));

    expect(searchMangaPage).toHaveBeenCalledWith("berserk", 3);
    expect(await res.json()).toMatchObject({ page: 3, hasNextPage: true });
  });

  it("reports no next page on the last page clients may request", async () => {
    searchMangaPage.mockResolvedValue({ results: [], hasNextPage: true });

    const res = await GET(request("/api/manga/search?q=berserk&page=50"));

    expect(await res.json()).toMatchObject({ page: 50, hasNextPage: false });
  });

  it.each(["0", "-1", "1.5", "abc", "51"])("400s on the invalid page %j without searching", async (page) => {
    const res = await GET(request(`/api/manga/search?q=berserk&page=${page}`));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "page must be a whole number from 1 to 50" });
    expect(searchMangaPage).not.toHaveBeenCalled();
  });

  it("500s with a plain-language message, keeping vendor errors out of the response", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    searchMangaPage.mockRejectedValue(new Error("AniList API error: 503"));

    const res = await GET(request("/api/manga/search?q=x"));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Search is unavailable right now. Try again in a moment." });
  });
});
