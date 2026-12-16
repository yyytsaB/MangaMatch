// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LibraryView from "@/components/library/LibraryView";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const shelf = [
  {
    id: 1, anilistId: 101, title: "Vinland Saga", genres: "Action,Drama", coverUrl: null, synopsis: null,
    publicationStatus: "FINISHED", readingStatus: "reading", rating: 9, publishedFrom: "2005-04-13",
    chapters: 100, chaptersRead: 12,
    createdAt: "2024-01-03T00:00:00.000Z", updatedAt: "2024-01-03T00:00:00.000Z", siteUrl: null,
    categories: [{ id: 7, name: "Masterpiece", color: "#F472B6" }],
  },
  {
    id: 2, anilistId: 102, title: "Blue Period", genres: "Drama", coverUrl: null, synopsis: null,
    publicationStatus: "RELEASING", readingStatus: "completed", rating: null, publishedFrom: "2017-06-24",
    chapters: null, chaptersRead: 0,
    createdAt: "2024-01-02T00:00:00.000Z", updatedAt: "2024-01-02T00:00:00.000Z", siteUrl: null,
    categories: [],
  },
];

let replaceState: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/manga/list") return Response.json({ manga: shelf });
    if (url === "/api/categories") return Response.json({ categories: [{ id: 7, name: "Masterpiece", color: "#F472B6" }] });
    throw new Error(`Unexpected request: ${url}`);
  }));
  replaceState = vi.spyOn(window.history, "replaceState");
});

afterEach(() => {
  vi.unstubAllGlobals();
  replaceState.mockRestore();
  window.history.pushState(null, "", "/library");
});

function lastUrl() {
  const call = replaceState.mock.calls.at(-1);
  return new URL(String(call?.[2]), "http://localhost");
}

describe("Library page", () => {
  it("restores filters from the URL and renders each card as a link to its detail page", async () => {
    window.history.pushState(null, "", "/library?status=reading");
    render(<LibraryView />);

    const link = await screen.findByRole("link", { name: /Vinland Saga/ });
    expect(link.getAttribute("href")).toBe("/library/1");
    expect(screen.queryByRole("link", { name: /Blue Period/ })).toBeNull();
  });

  it("writes filter, search, sort, and view changes back to the URL", async () => {
    window.history.pushState(null, "", "/library");
    render(<LibraryView />);
    await screen.findByRole("link", { name: /Vinland Saga/ });

    const filters = screen.getByRole("complementary", { name: "Library filters" });
    fireEvent.click(within(filters).getByRole("button", { name: /Completed/ }));
    expect(lastUrl().searchParams.get("status")).toBe("completed");
    expect(screen.queryByRole("link", { name: /Vinland Saga/ })).toBeNull();

    fireEvent.change(within(filters).getByRole("searchbox", { name: "Search your library" }), { target: { value: "blue" } });
    expect(lastUrl().searchParams.get("q")).toBe("blue");

    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "title-az" } });
    expect(lastUrl().searchParams.get("sort")).toBe("title-az");

    fireEvent.click(screen.getByRole("button", { name: "List view" }));
    expect(lastUrl().searchParams.get("view")).toBe("list");
    expect(lastUrl().pathname).toBe("/library");
  });

  it("follows the URL when it changes from outside, e.g. the Library nav link", async () => {
    window.history.pushState(null, "", "/library");
    const { rerender } = render(<LibraryView />);
    await screen.findByRole("link", { name: /Vinland Saga/ });

    const filters = screen.getByRole("complementary", { name: "Library filters" });
    fireEvent.click(within(filters).getByRole("button", { name: /Completed/ }));
    expect(screen.queryByRole("link", { name: /Vinland Saga/ })).toBeNull();

    act(() => window.history.pushState(null, "", "/library"));
    rerender(<LibraryView />);

    expect(await screen.findByRole("link", { name: /Vinland Saga/ })).toBeTruthy();
    expect(within(filters).getByRole("button", { name: /All manga/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("filters by category and shows the stored category colour", async () => {
    window.history.pushState(null, "", "/library");
    render(<LibraryView />);
    await screen.findByRole("link", { name: /Vinland Saga/ });

    const filters = screen.getByRole("complementary", { name: "Library filters" });
    const tag = within(filters).getByRole("button", { name: /Masterpiece/ });
    const dot = tag.querySelector("[aria-hidden='true'][style]") as HTMLElement | null;
    expect(dot?.style.backgroundColor).toBe("rgb(244, 114, 182)");

    fireEvent.click(tag);
    expect(lastUrl().searchParams.get("category")).toBe("Masterpiece");
    expect(screen.queryByRole("link", { name: /Blue Period/ })).toBeNull();
  });

  it("keeps remove actions as separate, named buttons outside the card link", async () => {
    window.history.pushState(null, "", "/library");
    render(<LibraryView />);
    const link = await screen.findByRole("link", { name: /Vinland Saga/ });

    const remove = screen.getByRole("button", { name: "Remove Vinland Saga from library" });
    expect(link.contains(remove)).toBe(false);

    fireEvent.click(remove);
    expect(await screen.findByRole("dialog", { name: "Remove from library?" })).toBeTruthy();
  });

  it("treats a finished import as a success even if the follow-up refresh fails", async () => {
    let imported = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/manga/import") {
        imported = true;
        return Response.json({ success: true, mode: "merge", importedCount: 2, updatedCount: 0, totalProcessed: 2, createdCategoriesCount: 0 });
      }
      if (url === "/api/manga/list") return Response.json({ manga: shelf });
      if (url === "/api/categories") {
        return imported ? Response.json({ error: "flaky" }, { status: 500 }) : Response.json({ categories: [] });
      }
      throw new Error(`Unexpected request: ${url}`);
    }));
    window.history.pushState(null, "", "/library");
    render(<LibraryView />);
    await screen.findByRole("link", { name: /Vinland Saga/ });

    fireEvent.click(within(screen.getByRole("complementary", { name: "Library filters" })).getByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Import a backup" });
    const backup = new File([JSON.stringify({ library: [{}, {}], categories: [] })], "backup.json", { type: "application/json" });
    fireEvent.change(within(dialog).getByLabelText("Choose backup file"), { target: { files: [backup] } });
    const restore = within(dialog).getByRole("button", { name: "Restore library" }) as HTMLButtonElement;
    await waitFor(() => expect(restore.disabled).toBe(false));
    fireEvent.click(restore);

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Import a backup" })).toBeNull());
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Restored/));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("imports a public AniList list by username and reports what was added", async () => {
    const requests: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      requests.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url === "/api/manga/import/anilist") {
        return Response.json({
          success: true, source: "anilist", mode: "merge", importedCount: 3, updatedCount: 0,
          skippedCount: 1, totalProcessed: 3, createdCategoriesCount: 0,
        });
      }
      if (url === "/api/manga/list") return Response.json({ manga: shelf });
      if (url === "/api/categories") return Response.json({ categories: [] });
      throw new Error(`Unexpected request: ${url}`);
    }));
    render(<LibraryView />);
    await screen.findByRole("link", { name: /Vinland Saga/ });

    fireEvent.click(within(screen.getByRole("complementary", { name: "Library filters" })).getByRole("button", { name: "Import" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "From AniList" }));
    const dialog = await screen.findByRole("dialog", { name: "Import from AniList" });
    const submit = within(dialog).getByRole("button", { name: "Import list" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("AniList username"), { target: { value: "reader_1" } });
    fireEvent.click(submit);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(requests.find((r) => r.url === "/api/manga/import/anilist")?.body).toEqual({ username: "reader_1" });
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Imported: 3 added, 1 skipped/));
  });

  it("keeps the AniList import open with the reason when the list can't be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/manga/import/anilist") {
        return Response.json({ error: "No public manga list found for “nobody”. Check the username, or make the list public." }, { status: 404 });
      }
      if (url === "/api/manga/list") return Response.json({ manga: shelf });
      if (url === "/api/categories") return Response.json({ categories: [] });
      throw new Error(`Unexpected request: ${url}`);
    }));
    render(<LibraryView />);
    await screen.findByRole("link", { name: /Vinland Saga/ });

    fireEvent.click(within(screen.getByRole("complementary", { name: "Library filters" })).getByRole("button", { name: "Import" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "From AniList" }));
    const dialog = await screen.findByRole("dialog", { name: "Import from AniList" });
    fireEvent.change(within(dialog).getByLabelText("AniList username"), { target: { value: "nobody" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Import list" }));

    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/No public manga list found for “nobody”/);
    expect(screen.getByRole("dialog", { name: "Import from AniList" })).toBeTruthy();
  });

  it("clears every filter from the empty-result state", async () => {
    window.history.pushState(null, "", "/library?q=zzz&genre=Drama");
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Blue Period/ })).toBeTruthy());
    expect(lastUrl().search).toBe("");
  });
});

describe("Library reading progress", () => {
  function stubPatch(respond: () => Response) {
    const patches: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/manga/list") return Response.json({ manga: shelf });
      if (url === "/api/categories") return Response.json({ categories: [] });
      if (init?.method === "PATCH") {
        patches.push({ url, body: JSON.parse(String(init.body)) });
        return respond();
      }
      throw new Error(`Unexpected request: ${url}`);
    }));
    return patches;
  }

  it.each(["grid", "list"])("offers a +1 step on reading titles only (%s view)", async (layout) => {
    window.history.pushState(null, "", `/library?view=${layout}`);
    render(<LibraryView />);

    expect(await screen.findByRole("button", { name: "Mark chapter 13 of Vinland Saga as read" })).toBeTruthy();
    expect(screen.getByText("Ch. 12 / 100")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /of Blue Period as read/ })).toBeNull();
  });

  it("steps progress straight away and saves it as an atomic +1", async () => {
    const patches = stubPatch(() => Response.json({ success: true, manga: {} }));
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole("button", { name: "Mark chapter 13 of Vinland Saga as read" }));

    expect(screen.getByText("Ch. 13 / 100")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mark chapter 14 of Vinland Saga as read" })).toBeTruthy();
    await waitFor(() => expect(patches).toEqual([{ url: "/api/manga/1", body: { chaptersReadDelta: 1 } }]));
  });

  it("undoes the step and says so when it can't be saved", async () => {
    stubPatch(() => Response.json({ error: "nope" }, { status: 500 }));
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole("button", { name: "Mark chapter 13 of Vinland Saga as read" }));

    expect(await screen.findByText("Couldn’t save your progress. Try again.")).toBeTruthy();
    expect(screen.getByText("Ch. 12 / 100")).toBeTruthy();
  });
});
