// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChapterProgressEditor from "@/components/ChapterProgressEditor";
import NotesEditor from "@/components/NotesEditor";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

let patches: unknown[];
let fail: boolean;

beforeEach(() => {
  patches = [];
  fail = false;
  refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== "/api/manga/7" || init?.method !== "PATCH") throw new Error(`Unexpected request: ${url}`);
    patches.push(JSON.parse(String(init.body)));
    return fail ? Response.json({ error: "nope" }, { status: 500 }) : Response.json({ success: true, manga: {} });
  }));
});

afterEach(() => vi.unstubAllGlobals());

describe("ChapterProgressEditor", () => {
  it("shows progress against the known chapter count", () => {
    render(<ChapterProgressEditor mangaId={7} chaptersRead={12} totalChapters={100} />);

    expect((screen.getByRole("spinbutton", { name: "Chapters read" }) as HTMLInputElement).value).toBe("12");
    expect(screen.getByText("12 / 100")).toBeTruthy();
  });

  it("steps up and down one chapter at a time", async () => {
    render(<ChapterProgressEditor mangaId={7} chaptersRead={12} totalChapters={null} />);

    fireEvent.click(screen.getByRole("button", { name: "One more chapter read" }));
    await waitFor(() => expect(patches).toEqual([{ chaptersReadDelta: 1 }]));
    expect((screen.getByRole("spinbutton", { name: "Chapters read" }) as HTMLInputElement).value).toBe("13");

    fireEvent.click(screen.getByRole("button", { name: "One chapter fewer" }));
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toEqual({ chaptersReadDelta: -1 });
  });

  it("can't step below zero", () => {
    render(<ChapterProgressEditor mangaId={7} chaptersRead={0} totalChapters={null} />);

    expect((screen.getByRole("button", { name: "One chapter fewer" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves a typed count on Enter", async () => {
    render(<ChapterProgressEditor mangaId={7} chaptersRead={12} totalChapters={100} />);
    const input = screen.getByRole("spinbutton", { name: "Chapters read" });

    fireEvent.change(input, { target: { value: "30" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(patches).toEqual([{ chaptersRead: 30 }]));
    expect(refresh).toHaveBeenCalled();
  });

  it.each(["", "-4", "2.5", "100001"])("restores the saved count instead of sending %j", async (value) => {
    render(<ChapterProgressEditor mangaId={7} chaptersRead={12} totalChapters={100} />);
    const input = screen.getByRole("spinbutton", { name: "Chapters read" }) as HTMLInputElement;

    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);

    expect(input.value).toBe("12");
    expect(patches).toEqual([]);
  });

  it("rolls back and explains when a save fails", async () => {
    fail = true;
    render(<ChapterProgressEditor mangaId={7} chaptersRead={12} totalChapters={100} />);

    fireEvent.click(screen.getByRole("button", { name: "One more chapter read" }));

    expect(await screen.findByText("Couldn’t save your progress. Try again.")).toBeTruthy();
    expect((screen.getByRole("spinbutton", { name: "Chapters read" }) as HTMLInputElement).value).toBe("12");
  });
});

describe("NotesEditor", () => {
  it("only offers Save once the notes change", () => {
    render(<NotesEditor mangaId={7} notes="Stopped at vol. 3" />);

    const save = screen.getByRole("button", { name: "Save notes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Your notes" }), { target: { value: "Stopped at vol. 4" } });
    expect(save.disabled).toBe(false);
  });

  it("saves the notes and confirms it", async () => {
    render(<NotesEditor mangaId={7} notes={null} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Your notes" }), { target: { value: "Ask Sam about the anime" } });
    fireEvent.click(screen.getByRole("button", { name: "Save notes" }));

    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(patches).toEqual([{ notes: "Ask Sam about the anime" }]);
    expect((screen.getByRole("button", { name: "Save notes" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves with Ctrl/Cmd+Enter", async () => {
    render(<NotesEditor mangaId={7} notes={null} />);
    const box = screen.getByRole("textbox", { name: "Your notes" });

    fireEvent.change(box, { target: { value: "Reread arc 2" } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });

    await waitFor(() => expect(patches).toEqual([{ notes: "Reread arc 2" }]));
  });

  it("keeps the draft and explains when saving fails", async () => {
    fail = true;
    render(<NotesEditor mangaId={7} notes={null} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Your notes" }), { target: { value: "Draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Save notes" }));

    expect(await screen.findByText("Couldn’t save your notes. Try again.")).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement).value).toBe("Draft");
  });

  it("caps notes at 5,000 characters and shows how much room is left", () => {
    render(<NotesEditor mangaId={7} notes="abc" />);

    expect(screen.getByRole("textbox", { name: "Your notes" }).getAttribute("maxlength")).toBe("5000");
    expect(screen.getByText("3 / 5000")).toBeTruthy();
  });
});
