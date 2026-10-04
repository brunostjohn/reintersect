import { describe, expect, it } from "vitest";
import { normalizeSearchQuery, searchChannelIds, searchIndex } from "./draftSearch";

const INDEX = searchIndex([
  { id: "c1", name: "old-Platform" },
  { id: "c2", name: "platform-api" },
  { id: "c3", name: "api-gateway" },
  { id: "c4", name: "design" },
]);

describe("normalizeSearchQuery", () => {
  it("trims, drops leading hashes and lowercases", () => {
    expect(normalizeSearchQuery("  #Platform ")).toBe("platform");
    expect(normalizeSearchQuery("##")).toBe("");
  });
});

describe("searchChannelIds", () => {
  it("ranks prefix matches before other substring matches, each by name", () => {
    expect(searchChannelIds(INDEX, "plat")).toEqual(["c2", "c1"]);
    expect(searchChannelIds(INDEX, "#API")).toEqual(["c3", "c2"]);
  });

  it("matches nothing for an empty query or a miss", () => {
    expect(searchChannelIds(INDEX, " # ")).toEqual([]);
    expect(searchChannelIds(INDEX, "zzz")).toEqual([]);
  });
});
