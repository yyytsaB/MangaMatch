import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const categoryFindMany = vi.fn();
const mangaFindMany = vi.fn();
const txDeleteMany = vi.fn();
const txCategoryDeleteMany = vi.fn();
const txCategoryFindUnique = vi.fn();
const txCategoryCreate = vi.fn();
const txCategoryUpdate = vi.fn();
const txMangaFindUnique = vi.fn();
const txMangaUpdate = vi.fn();
const txMangaCreate = vi.fn();
const tx = {
    manga: {
      deleteMany: txDeleteMany,
      findUnique: txMangaFindUnique,
      update: txMangaUpdate,
      create: txMangaCreate,
    },
    category: {
      deleteMany: txCategoryDeleteMany,
      findUnique: txCategoryFindUnique,
      create: txCategoryCreate,
      update: txCategoryUpdate,
    },
};
const txCallback = vi.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx));

vi.mock("@/lib/db", () => ({
  prisma: {
    category: { findMany: (a: unknown) => categoryFindMany(a) },
    manga: { findMany: (a: unknown) => mangaFindMany(a) },
    $transaction: (cb: (client: typeof tx) => Promise<unknown>) => txCallback(cb),
  },
}));

const { GET } = await import("@/app/api/manga/export/route");
const { POST } = await import("@/app/api/manga/import/route");

function getExportRequest() {
  return new NextRequest("http://localhost/api/manga/export");
}

function importBackup(payload: unknown, sessionId = "default") {
  return POST(new NextRequest("http://localhost/api/manga/import", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "x-session-id": sessionId },
  }));
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  categoryFindMany.mockReset();
  mangaFindMany.mockReset();
  txDeleteMany.mockReset();
  txCategoryDeleteMany.mockReset();
  txCategoryFindUnique.mockReset();
  txCategoryCreate.mockReset();
  txCategoryUpdate.mockReset();
  txMangaFindUnique.mockReset();
  txMangaUpdate.mockReset();
  txMangaCreate.mockReset();
  txCallback.mockClear();
});

describe("GET /api/manga/export", () => {
  it("exports library and categories formatted as a backup JSON payload", async () => {
    categoryFindMany.mockResolvedValue([{ id: 1, name: "Favorites", color: "#123ABC" }]);
    mangaFindMany.mockResolvedValue([
      {
        id: 10,
        anilistId: 30002,
        title: "Berserk",
        genres: "Action, Dark Fantasy",
        coverUrl: "https://example.com/berserk.jpg",
        synopsis: "Guts is a wanderer...",
        publicationStatus: "FINISHED",
        readingStatus: "completed",
        rating: 10,
        authors: "Kentaro Miura",
        publishedFrom: "1989-08-25",
        publishedTo: null,
        chapters: 364,
        volumes: 41,
        malScore: 9.4,
        siteUrl: "https://anilist.co/manga/30002",
        categories: [{ name: "Favorites" }],
      },
    ]);

    const res = await GET(getExportRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");

    const data = await res.json();
    expect(data.version).toBe(1);
    expect(data.categories).toEqual([{ name: "Favorites", color: "#123ABC" }]);
    expect(data.library).toHaveLength(1);
    expect(data.library[0]).toMatchObject({
      anilistId: 30002,
      title: "Berserk",
      categories: ["Favorites"],
      rating: 10,
    });
  });

  it("backs up reading progress and notes", async () => {
    categoryFindMany.mockResolvedValue([]);
    mangaFindMany.mockResolvedValue([{
      anilistId: 30002, title: "Berserk", genres: "Action", readingStatus: "reading",
      chaptersRead: 120, notes: "Eclipse next", categories: [],
    }]);

    const data = await (await GET(getExportRequest())).json();

    expect(data.library[0]).toMatchObject({ chaptersRead: 120, notes: "Eclipse next" });
  });

  it("returns 500 when database export query fails", async () => {
    categoryFindMany.mockRejectedValue(new Error("db down"));
    const res = await GET(getExportRequest());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Failed to export library backup" });
  });
});

describe("POST /api/manga/import", () => {
  it("returns 400 for malformed JSON", async () => {
    const res = await POST(new NextRequest("http://localhost/api/manga/import", {
      method: "POST",
      body: "{",
    }));
    expect(res.status).toBe(400);
    expect(txCallback).not.toHaveBeenCalled();
  });

  it.each([
    { siteUrl: "ftp://example.com/title" },
    { coverUrl: "file:///cover.png" },
    { readingStatus: "unrecognized" },
    { rating: 11 },
    { rating: 1.5 },
    { chapters: -1 },
    { publishedFrom: "2025-02-30" },
  ])("rejects invalid manga fields %j before modifying the library", async (fields) => {
    const res = await importBackup({ mode: "replace", library: [
      { anilistId: 1, title: "Manga", ...fields },
    ] });
    expect(res.status).toBe(400);
    expect(txCallback).not.toHaveBeenCalled();
  });

  it("rejects an oversized library before opening a transaction", async () => {
    const library = Array.from({ length: 1001 }, (_, i) => ({ anilistId: i + 1, title: "Manga" }));
    const res = await importBackup({ library });
    expect(res.status).toBe(400);
    expect(txCallback).not.toHaveBeenCalled();
  });

  it("restores colors for new and existing categories and prunes stale ones within the session", async () => {
    txCategoryFindUnique.mockResolvedValueOnce({ id: 1, color: "#E8C77E" }).mockResolvedValueOnce(null);
    txCategoryCreate.mockResolvedValue({ id: 2 });
    const res = await importBackup({
      mode: "replace",
      categories: [{ name: "Favorites", color: "#123ABC" }, { name: "Classics", color: "#ABC123" }],
      library: [],
    }, "reader-a");

    expect(res.status).toBe(200);
    expect(txCategoryUpdate).toHaveBeenCalledWith({
      where: { id: 1, sessionId: "reader-a" },
      data: { color: "#123ABC" },
    });
    expect(txCategoryCreate).toHaveBeenCalledWith({
      data: { sessionId: "reader-a", name: "Classics", color: "#ABC123" },
    });
    expect(txCategoryDeleteMany).toHaveBeenCalledWith({
      where: { sessionId: "reader-a", name: { notIn: ["Favorites", "Classics"] } },
    });
  });

  it("normalizes dates and comma-separated fields from older backups", async () => {
    const res = await importBackup({ library: [{
      anilistId: 30002,
      title: "Manga",
      publishedFrom: "December 28, 2023",
      publishedTo: "Unknown",
      genres: "Action, Fantasy",
      authors: " Author One , Author Two ",
    }] });
    expect(res.status).toBe(200);
    expect(txMangaCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      publishedFrom: "2023-12-28",
      publishedTo: null,
      genres: "Action,Fantasy",
      authors: "Author One,Author Two",
    }) });
  });

  it("returns 400 when invalid payload is passed", async () => {
    const req = new NextRequest("http://localhost/api/manga/import", {
      method: "POST",
      body: JSON.stringify({ invalid: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Invalid backup format. Expected a JSON object with a 'library' array.",
    });
  });

  it("imports new manga and creates missing categories in merge mode", async () => {
    txCategoryFindUnique.mockResolvedValue(null);
    txCategoryCreate.mockResolvedValue({ id: 1, name: "Classics" });
    txMangaFindUnique.mockResolvedValue(null);
    txMangaCreate.mockResolvedValue({ id: 100 });

    const payload = {
      version: 1,
      categories: [{ name: "Classics" }],
      library: [
        {
          anilistId: 30002,
          title: "Berserk",
          readingStatus: "completed",
          rating: 10,
          categories: ["Classics"],
        },
      ],
      mode: "merge" as const,
    };

    const req = new NextRequest("http://localhost/api/manga/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({
      success: true,
      mode: "merge",
      importedCount: 1,
      updatedCount: 0,
      createdCategoriesCount: 1,
    });

    expect(txDeleteMany).not.toHaveBeenCalled();
    expect(txCategoryCreate).toHaveBeenCalledWith({
      data: { sessionId: "default", name: "Classics" },
    });
    expect(txMangaCreate).toHaveBeenCalled();
  });

  it("restores reading progress and notes, for new and existing titles", async () => {
    txMangaFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 10 });
    txMangaCreate.mockResolvedValue({ id: 100 });
    txMangaUpdate.mockResolvedValue({ id: 10 });

    const res = await importBackup({
      library: [
        { anilistId: 1, title: "Berserk", chaptersRead: 120, notes: "  Eclipse next  " },
        { anilistId: 2, title: "Monster", chaptersRead: 0, notes: null },
      ],
    });

    expect(res.status).toBe(200);
    expect(txMangaCreate.mock.calls[0][0].data).toMatchObject({ chaptersRead: 120, notes: "Eclipse next" });
    expect(txMangaUpdate.mock.calls[0][0].data).toMatchObject({ chaptersRead: 0 });
    expect(txMangaUpdate.mock.calls[0][0].data.notes).toBeUndefined();
  });

  it.each([{ chaptersRead: -1 }, { chaptersRead: 1.5 }, { notes: 42 }, { notes: "x".repeat(5001) }])(
    "rejects a backup with invalid progress or notes (case %#)", async (fields) => {
      const res = await importBackup({ library: [{ anilistId: 1, title: "Berserk", ...fields }] });

      expect(res.status).toBe(400);
      expect(txCallback).not.toHaveBeenCalled();
    }
  );

  it("updates existing manga when anilistId already exists", async () => {
    txCategoryFindUnique.mockResolvedValue({ id: 1, name: "Favorites" });
    txMangaFindUnique.mockResolvedValue({
      id: 10,
      anilistId: 30002,
      title: "Berserk",
      rating: 8,
    });
    txMangaUpdate.mockResolvedValue({ id: 10 });

    const payload = {
      library: [
        {
          anilistId: 30002,
          title: "Berserk",
          rating: 10,
          categories: ["Favorites"],
        },
      ],
      mode: "merge" as const,
    };

    const req = new NextRequest("http://localhost/api/manga/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.importedCount).toBe(0);
    expect(data.updatedCount).toBe(1);
    expect(txMangaUpdate).toHaveBeenCalled();
  });

  it("clears existing manga when mode is replace", async () => {
    txMangaFindUnique.mockResolvedValue(null);
    txMangaCreate.mockResolvedValue({ id: 101 });

    const payload = {
      library: [
        {
          anilistId: 30005,
          title: "Monster",
        },
      ],
      mode: "replace" as const,
    };

    const req = new NextRequest("http://localhost/api/manga/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(txDeleteMany).toHaveBeenCalledWith({ where: { sessionId: "default" } });
  });
});
