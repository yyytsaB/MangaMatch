import { describe, expect, it } from "vitest";
import { inferThemesFromText, moodThemes } from "@/lib/genres";

describe("inferThemesFromText", () => {
  it.each([
    ["zombie apocalypse with a strong female lead", ["Zombie", "Post-Apocalyptic", "Female Protagonist"]],
    ["a cozy romcom", ["Iyashikei", "Romance", "Comedy"]],
    ["Reincarnated into another world as a villainess", ["Isekai", "Villainess"]],
    ["sci fi with giant robots", ["Sci-Fi", "Mecha"]],
    ["murim cultivation revenge", ["Martial Arts", "Cultivation", "Revenge"]],
    ["scary, a bit like a detective story", ["Horror", "Mystery"]],
  ])("maps %j to AniList genres and tags", (text, expected) => {
    expect(inferThemesFromText(text)).toEqual(expected);
  });

  it("skips negated wishes", () => {
    expect(inferThemesFromText("no romance please, something scary")).toEqual(["Horror"]);
    expect(inferThemesFromText("less gore than Berserk, without the harem stuff")).toEqual([]);
  });

  it("keeps a negation inside its own clause", () => {
    expect(inferThemesFromText("no romance, just fights")).toEqual(["Action"]);
    expect(inferThemesFromText("not too scary. mystery please")).toEqual(["Mystery"]);
  });

  it("returns nothing for text without recognisable themes", () => {
    expect(inferThemesFromText("")).toEqual([]);
    expect(inferThemesFromText("something like Monster")).toEqual([]);
  });

  it("matches whole words only", () => {
    expect(inferThemesFromText("a scholarly war-free gentle story")).toEqual([]);
  });
});

describe("moodThemes", () => {
  it.each([
    ["sad romance", ["Tragedy", "Romance"]],
    ["cozy slice of life", ["Iyashikei", "Slice of Life"]],
    ["Zombie apocalypse manga", ["Zombie", "Post-Apocalyptic"]],
    ["something with a villainess", ["Villainess"]],
  ])("reads %j as a mood search", (text, expected) => {
    expect(moodThemes(text)).toEqual(expected);
  });

  it.each(["Demon Slayer", "Vampire Knight", "no romance", "solo levling", "", "isekai ojisan"])(
    "leaves %j to title search (some words aren't mood words)",
    (text) => {
      expect(moodThemes(text)).toEqual([]);
    }
  );
});
