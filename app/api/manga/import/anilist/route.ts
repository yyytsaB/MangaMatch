// POST /api/manga/import/anilist  { username }
// Adds the titles on a public AniList manga list that aren't in this
// session's library yet, with their reading status, rating (out of 10) and
// chapter progress. Titles already on the shelf are left untouched, so local
// ratings, progress and notes are never overwritten; dropped titles, novels
// and adult entries are left out.
import { NextRequest, NextResponse } from "next/server";
import { getUserMangaList, UserListNotFoundError, type UserListEntry } from "@/lib/anilist";
import { badRequest, notFound, serverError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { parseLibraryBackup } from "@/lib/library-backup";
import { getSessionId } from "@/lib/session";
import { MAX_CHAPTERS_READ, MAX_TEXT_LENGTH, readJsonBody } from "@/lib/validation";

const USERNAME = /^[A-Za-z0-9_-]{1,30}$/;

/** Runs a list entry through the same validation as a restored backup. */
function toLibraryItem({ manga, readingStatus, rating, chaptersRead }: UserListEntry) {
  const parsed = parseLibraryBackup({
    library: [{
      anilistId: manga.anilistId,
      title: manga.title,
      genres: manga.genres.length > 0 ? manga.genres.join(",") : null,
      authors: manga.authors.length > 0 ? manga.authors.join(",") : null,
      coverUrl: manga.coverUrl,
      siteUrl: manga.siteUrl,
      synopsis: manga.synopsis?.slice(0, MAX_TEXT_LENGTH) || null,
      publicationStatus: manga.status,
      readingStatus,
      rating,
      publishedFrom: manga.publishedFrom,
      publishedTo: manga.publishedTo,
      chapters: manga.chapters,
      volumes: manga.volumes,
      malScore: manga.score,
      chaptersRead: Math.min(chaptersRead, MAX_CHAPTERS_READ),
    }],
  });
  const item = parsed?.manga[0];
  if (!item) return [];
  return [{
    anilistId: item.anilistId,
    title: item.title,
    genres: item.genres ?? "",
    authors: item.authors,
    coverUrl: item.coverUrl,
    siteUrl: item.siteUrl,
    synopsis: item.synopsis,
    publicationStatus: item.publicationStatus,
    readingStatus: item.readingStatus ?? "planning",
    rating: item.rating ?? null,
    publishedFrom: item.publishedFrom,
    publishedTo: item.publishedTo,
    chapters: item.chapters,
    volumes: item.volumes,
    malScore: item.malScore,
    chaptersRead: item.chaptersRead ?? 0,
  }];
}

export async function POST(req: NextRequest) {
  const body = await readJsonBody(req);
  if (!body) return badRequest("Invalid JSON body");
  const username = typeof body.username === "string" ? body.username.trim() : "";
  if (!USERNAME.test(username)) {
    return badRequest("Enter a username: letters, numbers, - or _, up to 30 characters.");
  }

  let list: UserListEntry[];
  try {
    list = await getUserMangaList(username);
  } catch (err) {
    if (err instanceof UserListNotFoundError) {
      return notFound(`No public manga list found for “${username}”. Check the username, or make the list public.`);
    }
    return serverError(err, "Couldn’t reach that list right now. Try again in a moment.");
  }

  try {
    const sessionId = await getSessionId(req);
    const items = list.flatMap(toLibraryItem);
    const existing = items.length === 0 ? [] : await prisma.manga.findMany({
      where: { sessionId, anilistId: { in: items.map((item) => item.anilistId) } },
      select: { anilistId: true },
    });
    const shelved = new Set(existing.map((manga) => manga.anilistId));
    const fresh = items.filter((item) => !shelved.has(item.anilistId));
    // One statement, so a long list can't outlive a transaction timeout.
    const importedCount = fresh.length === 0
      ? 0
      : (await prisma.manga.createMany({ data: fresh.map((item) => ({ sessionId, ...item })) })).count;

    return NextResponse.json({
      success: true,
      source: "anilist",
      mode: "merge",
      importedCount,
      updatedCount: 0,
      skippedCount: list.length - importedCount,
      createdCategoriesCount: 0,
      totalProcessed: importedCount,
    });
  } catch (err) {
    return serverError(err, "Couldn’t import that list. Try again in a moment.");
  }
}
