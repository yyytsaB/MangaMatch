// PATCH /api/manga/[id]   -> { readingStatus, rating, chaptersRead | chaptersReadDelta, notes }
// DELETE /api/manga/[id]  -> removes a manga from the library
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { badRequest, notFound, serverError, type IdRouteContext } from "@/lib/api";
import { READING_STATUS_VALUES } from "@/lib/manga";
import { MAX_CHAPTERS_READ, MAX_TEXT_LENGTH, parseId, readJsonBody } from "@/lib/validation";

const MAX_CHAPTER_STEP = 1000;

function isWholeNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
import { getSessionId } from "@/lib/session";

export async function PATCH(req: Request, { params }: IdRouteContext) {
  const { id } = await params;
  const mangaId = parseId(id);
  if (!mangaId) {
    return badRequest("Invalid manga id");
  }

  const body = await readJsonBody(req);
  if (!body) {
    return badRequest("Invalid JSON body");
  }
  const { readingStatus, rating, chaptersRead, chaptersReadDelta, notes } = body;

  const data: {
    readingStatus?: string;
    rating?: number | null;
    chaptersRead?: number;
    notes?: string | null;
  } = {};
  let chapterStep: number | null = null;

  if (readingStatus !== undefined) {
    if (
      typeof readingStatus !== "string" ||
      !READING_STATUS_VALUES.includes(readingStatus)
    ) {
      return badRequest(
        `readingStatus must be one of: ${READING_STATUS_VALUES.join(", ")}`
      );
    }
    data.readingStatus = readingStatus;
  }

  if (rating !== undefined) {
    if (rating !== null && (typeof rating !== "number" || rating < 1 || rating > 10)) {
      return badRequest("rating must be a number between 1 and 10, or null");
    }
    data.rating = rating as number | null;
  }

  if (chaptersRead !== undefined && chaptersReadDelta !== undefined) {
    return badRequest("Send either chaptersRead or chaptersReadDelta, not both");
  }
  if (chaptersRead !== undefined) {
    if (!isWholeNumber(chaptersRead, 0, MAX_CHAPTERS_READ)) {
      return badRequest(`chaptersRead must be a whole number from 0 to ${MAX_CHAPTERS_READ}`);
    }
    data.chaptersRead = chaptersRead;
  }
  if (chaptersReadDelta !== undefined) {
    if (!isWholeNumber(chaptersReadDelta, -MAX_CHAPTER_STEP, MAX_CHAPTER_STEP) || chaptersReadDelta === 0) {
      return badRequest(`chaptersReadDelta must be a non-zero whole number from -${MAX_CHAPTER_STEP} to ${MAX_CHAPTER_STEP}`);
    }
    chapterStep = chaptersReadDelta;
  }

  if (notes !== undefined) {
    if (notes !== null && (typeof notes !== "string" || notes.trim().length > MAX_TEXT_LENGTH)) {
      return badRequest(`notes must be text of at most ${MAX_TEXT_LENGTH} characters, or null`);
    }
    data.notes = notes?.trim() || null;
  }

  if (Object.keys(data).length === 0 && chapterStep === null) {
    return badRequest("Nothing to update: provide readingStatus, rating, chaptersRead or notes");
  }

  try {
    const sessionId = await getSessionId(req);
    const existing = await prisma.manga.findFirst({
      where: { id: mangaId, sessionId },
    });

    if (!existing) {
      return notFound("Manga not found in current library");
    }

    let chapterUpdate: { chaptersRead?: number | { increment: number } } = {};
    if (chapterStep !== null) {
      const current = typeof existing.chaptersRead === "number" ? existing.chaptersRead : 0;
      const next = current + chapterStep;
      // Steps are atomic increments so rapid +1 taps can't overwrite each
      // other; only a step past either bound is written as a plain value.
      chapterUpdate = next < 0 ? { chaptersRead: 0 }
        : next > MAX_CHAPTERS_READ ? { chaptersRead: MAX_CHAPTERS_READ }
        : { chaptersRead: { increment: chapterStep } };
    }

    const manga = await prisma.manga.update({
      where: { id: mangaId },
      data: { ...data, ...chapterUpdate },
    });
    return NextResponse.json({ success: true, manga });
  } catch (err) {
    return serverError(err, "Failed to update manga");
  }
}

export async function DELETE(req: Request, { params }: IdRouteContext) {
  const { id } = await params;
  const mangaId = parseId(id);
  if (!mangaId) {
    return badRequest("Invalid manga id");
  }

  try {
    const sessionId = await getSessionId(req);
    const existing = await prisma.manga.findFirst({
      where: { id: mangaId, sessionId },
    });

    if (!existing) {
      return notFound("Manga not found in current library");
    }

    await prisma.manga.delete({ where: { id: mangaId } });
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, "Failed to delete manga");
  }
}
