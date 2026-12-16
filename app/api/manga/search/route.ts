// GET /api/manga/search?q=...&page=1
// Searches manga via the AniList API, one page at a time.
import { NextRequest, NextResponse } from "next/server";
import { searchMangaPage } from "@/lib/anilist";
import { badRequest, serverError } from "@/lib/api";
import { MAX_CATALOG_PAGE, parsePageParam } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q");

  if (!query) {
    return badRequest("Missing query parameter 'q'");
  }
  const page = parsePageParam(req.nextUrl.searchParams.get("page"), MAX_CATALOG_PAGE);
  if (!page) {
    return badRequest(`page must be a whole number from 1 to ${MAX_CATALOG_PAGE}`);
  }

  try {
    const { results, hasNextPage: more, themes } = await searchMangaPage(query, page);
    // Page MAX_CATALOG_PAGE is the deepest a client may ask for.
    const hasNextPage = more && page < MAX_CATALOG_PAGE;
    return NextResponse.json({ query, page, hasNextPage, results, ...(themes ? { themes } : {}) });
  } catch (err) {
    return serverError(err, "Search is unavailable right now. Try again in a moment.");
  }
}
