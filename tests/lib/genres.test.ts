import { describe, expect, it } from "vitest";
import { inferThemesFromText } from "@/lib/genres";

describe("inferThemesFromText", () => {
  it.each([
    ["zombie apocalypse with a strong female lead", ["Zombie", "Post-Apocalyptic", "Female Protagonist"]],
    ["a cozy romcom", ["Slice of Life", "Romance", "Comedy"]],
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
