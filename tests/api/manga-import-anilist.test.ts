import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getUserMangaList = vi.fn();
class UserListNotFoundError extends Error {}
vi.mock("@/lib/anilist", () => ({
  getUserMangaList: (name: string) => getUserMangaList(name),
  UserListNotFoundError,
}));

const mangaFindMany = vi.fn();
const mangaCreateMany = vi.fn();
vi.mock("@/lib/db", () => ({
  prisma: { manga: { findMany: (a: unknown) => mangaFindMany(a), createMany: (a: unknown) => mangaCreateMany(a) } },
}));

const { POST } = await import("@/app/api/manga/import/anilist/route");

function importFrom(body: unknown, sessionId = "session-a") {
  return POST(new NextRequest("http://localhost/api/manga/import/anilist", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "x-session-id": sessionId },
  }));
}

function listEntry(anilistId: number, overrides: Record<string, unknown> = {}) {
  return {
    manga: {
      anilistId,
      title: `Title ${anilistId}`,
      genres: ["Action", "Drama"],
      coverUrl: "https://img.example/cover.jpg",
      synopsis: "Story",
      status: "RELEASING",
      authors: ["Writer"],
      publishedFrom: "2020-01-01",
      publishedTo: null,
      chapters: 50,
      volumes: 5,
      score: 8.1,
      siteUrl: `https://anilist.co/manga/${anilistId}`,
    },
    readingStatus: "reading",
    rating: 9,
    chaptersRead: 12,
    ...overrides,
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mangaFindMany.mockResolvedValue([]);
  mangaCreateMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
});

afterEach(() => {
  vi.restoreAllMocks();
  getUserMangaList.mockReset();
  mangaFindMany.mockReset();
  mangaCreateMany.mockReset();
});

describe("POST /api/manga/import/anilist", () => {
  it.each([
    ["malformed JSON", "{"],
    ["a missing username", {}],
    ["a non-string username", { username: 42 }],
    ["a username with spaces", { username: "two words" }],
    ["a username with markup", { username: "<b>me</b>" }],
    ["an overlong username", { username: "a".repeat(31) }],
  ])("400s on %s without calling the catalogue", async (_label, body) => {
    const res = await importFrom(body);

    expect(res.status).toBe(400);
    expect(getUserMangaList).not.toHaveBeenCalled();
  });

  it("adds only titles not already in this session's library, with status, rating and progress", async () => {
    getUserMangaList.mockResolvedValue([listEntry(1), listEntry(2, { readingStatus: "completed", rating: null, chaptersRead: 0 })]);
    mangaFindMany.mockResolvedValue([{ anilistId: 2 }]);

    const res = await importFrom({ username: "  reader_1  " });

    expect(getUserMangaList).toHaveBeenCalledWith("reader_1");
    expect(mangaFindMany).toHaveBeenCalledWith({
      where: { sessionId: "session-a", anilistId: { in: [1, 2] } },
      select: { anilistId: true },
    });
    expect(mangaCreateMany).toHaveBeenCalledTimes(1);
    expect(mangaCreateMany).toHaveBeenCalledWith({
      data: [{
        sessionId: "session-a",
        anilistId: 1,
        title: "Title 1",
        genres: "Action,Drama",
        authors: "Writer",
        coverUrl: "https://img.example/cover.jpg",
        siteUrl: "https://anilist.co/manga/1",
        synopsis: "Story",
        publicationStatus: "RELEASING",
        readingStatus: "reading",
        rating: 9,
        publishedFrom: "2020-01-01",
        publishedTo: null,
        chapters: 50,
        volumes: 5,
        malScore: 8.1,
        chaptersRead: 12,
      }],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      source: "anilist",
      mode: "merge",
      importedCount: 1,
      updatedCount: 0,
      skippedCount: 1,
      createdCategoriesCount: 0,
      totalProcessed: 1,
    });
  });

  it("keeps an over-long synopsis by trimming it instead of dropping the title", async () => {
    getUserMangaList.mockResolvedValue([listEntry(1, { manga: { ...listEntry(1).manga, synopsis: "x".repeat(6000) } })]);

    await importFrom({ username: "reader" });

    expect(mangaCreateMany.mock.calls[0][0].data[0].synopsis).toHaveLength(5000);
  });

  it("skips entries whose catalogue data fails validation", async () => {
    getUserMangaList.mockResolvedValue([
      listEntry(1, { manga: { ...listEntry(1).manga, coverUrl: "javascript:alert(1)" } }),
      listEntry(2),
    ]);

    const res = await importFrom({ username: "reader" });

    expect(mangaCreateMany.mock.calls[0][0].data.map((m: { anilistId: number }) => m.anilistId)).toEqual([2]);
    expect(await res.json()).toMatchObject({ importedCount: 1, skippedCount: 1 });
  });

  it("404s with a plain message when the list doesn't exist or is private", async () => {
    getUserMangaList.mockRejectedValue(new UserListNotFoundError("User not found"));

    const res = await importFrom({ username: "nobody" });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No public manga list found for “nobody”. Check the username, or make the list public." });
    expect(mangaCreateMany).not.toHaveBeenCalled();
  });

  it("writes nothing when every title is already in the library", async () => {
    getUserMangaList.mockResolvedValue([listEntry(1)]);
    mangaFindMany.mockResolvedValue([{ anilistId: 1 }]);

    const res = await importFrom({ username: "reader" });

    expect(mangaCreateMany).not.toHaveBeenCalled();
    expect(await res.json()).toMatchObject({ importedCount: 0, skippedCount: 1 });
  });

  it("500s with a plain-language message when the catalogue fails", async () => {
    getUserMangaList.mockRejectedValue(new Error("AniList API error: 503"));

    const res = await importFrom({ username: "reader" });

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Couldn’t reach that list right now. Try again in a moment." });
  });
});
