// GET /api/manga/trending?sort=trending|popular|top-rated&genre=Romance&page=1
// Returns manga from AniList sorted by trending/popularity/score, optionally filtered by genre.
import { NextRequest, NextResponse } from "next/server";
import { getBrowsePage, type BrowseSort } from "@/lib/anilist";
import { badRequest, serverError } from "@/lib/api";
import { MAX_CATALOG_PAGE, parsePageParam } from "@/lib/validation";

const VALID_SORTS: BrowseSort[] = ["trending", "popular", "top-rated"];

export async function GET(req: NextRequest) {
  const sortParam = req.nextUrl.searchParams.get("sort") ?? "trending";
  const genre = req.nextUrl.searchParams.get("genre") ?? undefined;

  if (!VALID_SORTS.includes(sortParam as BrowseSort)) {
    return badRequest(`sort must be one of: ${VALID_SORTS.join(", ")}`);
  }

  const page = parsePageParam(req.nextUrl.searchParams.get("page"), MAX_CATALOG_PAGE);
  if (!page) {
    return badRequest(`page must be a whole number from 1 to ${MAX_CATALOG_PAGE}`);
  }

  try {
    const { results, hasNextPage: more } = await getBrowsePage(sortParam as BrowseSort, genre, page);
    // Page MAX_CATALOG_PAGE is the deepest a client may ask for.
    const hasNextPage = more && page < MAX_CATALOG_PAGE;
    return NextResponse.json({ page, hasNextPage, results });
  } catch (err) {
    return serverError(err, "Couldn’t load titles right now. Try again in a moment.");
  }
}
