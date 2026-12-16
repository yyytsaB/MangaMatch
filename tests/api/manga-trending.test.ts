import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getBrowsePage = vi.fn();
vi.mock("@/lib/anilist", () => ({
  getBrowsePage: (sort: string, genre: string | undefined, page: number) => getBrowsePage(sort, genre, page),
}));

const { GET } = await import("@/app/api/manga/trending/route");

function request(url: string) {
  return new NextRequest(new URL(url, "http://localhost"));
}

beforeEach(() => {
  getBrowsePage.mockResolvedValue({ results: [{ anilistId: 1, title: "Berserk" }], hasNextPage: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  getBrowsePage.mockReset();
});

describe("GET /api/manga/trending", () => {
  it("defaults to the trending sort with no genre", async () => {
    const res = await GET(request("/api/manga/trending"));

    expect(getBrowsePage).toHaveBeenCalledWith("trending", undefined, 1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ page: 1, hasNextPage: true, results: [{ anilistId: 1, title: "Berserk" }] });
  });

  it.each(["trending", "popular", "top-rated"])(
    "accepts the %s sort and forwards the genre",
    async (sort) => {
      const res = await GET(
        request(`/api/manga/trending?sort=${sort}&genre=Romance`)
      );

      expect(getBrowsePage).toHaveBeenCalledWith(sort, "Romance", 1);
      expect(res.status).toBe(200);
    }
  );

  it("forwards a requested page", async () => {
    await GET(request("/api/manga/trending?sort=popular&page=2"));

    expect(getBrowsePage).toHaveBeenCalledWith("popular", undefined, 2);
  });

  it("reports no next page on the last page clients may request", async () => {
    const res = await GET(request("/api/manga/trending?page=50"));

    expect(await res.json()).toMatchObject({ page: 50, hasNextPage: false });
  });

  it.each(["0", "x", "51"])("400s on the invalid page %j", async (page) => {
    const res = await GET(request(`/api/manga/trending?page=${page}`));

    expect(res.status).toBe(400);
    expect(getBrowsePage).not.toHaveBeenCalled();
  });

  it("400s on an unknown sort without hitting AniList", async () => {
    const res = await GET(request("/api/manga/trending?sort=bogus"));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "sort must be one of: trending, popular, top-rated",
    });
    expect(getBrowsePage).not.toHaveBeenCalled();
  });

  it("500s with a plain-language message, keeping upstream errors out of the response", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getBrowsePage.mockRejectedValue(new Error("AniList API error: 503"));

    const res = await GET(request("/api/manga/trending"));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Couldn’t load titles right now. Try again in a moment." });
  });
});
