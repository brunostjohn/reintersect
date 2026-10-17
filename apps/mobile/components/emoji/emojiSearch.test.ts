/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { searchCustomEmoji, searchEmoji } from "./emojiSearch";

const ids = (query: string) => searchEmoji(query).map((emoji) => emoji.id);

describe("searchEmoji", () => {
  it("ranks name matches first and drops keyword noise from unrelated categories", () => {
    const party = ids("party");

    expect(party.slice(0, 2)).toEqual(["tada", "partying_face"]);
    expect(party).toEqual(expect.arrayContaining(["balloon", "confetti_ball", "mirror_ball"]));
    expect(party).not.toContain("pizza");
    expect(party).not.toContain("beer");
  });

  it("keeps keyword matches from the categories the name matches live in", () => {
    expect(ids("sad")).toEqual(expect.arrayContaining(["cry", "sob"]));
  });

  it("keeps keyword matches from any category when only one emoji matches by name", () => {
    expect(ids("rocket")).toEqual(["rocket", "male-astronaut", "female-astronaut"]);
  });

  it("puts the exact name first", () => {
    expect(ids("fire")[0]).toBe("fire");
  });

  it("falls back to keyword matches when nothing matches by name", () => {
    expect(ids("celebrate")).toContain("clinking_glasses");
  });

  it("falls back to fuzzy matching for typos", () => {
    expect(ids("rockt")).toContain("rocket");
  });
});

describe("searchCustomEmoji", () => {
  const item = (id: string, aliases: string[] = []) => ({
    id,
    name: id,
    aliases,
    teamId: null,
    uri: undefined,
  });
  const items = [item("partyparrot", ["parrot"]), item("shipit"), item("blobwave")];

  it("matches custom emoji by name and alias", () => {
    expect(searchCustomEmoji(items, "party").map(({ id }) => id)).toEqual(["partyparrot"]);
    expect(searchCustomEmoji(items, "parrot").map(({ id }) => id)).toContain("partyparrot");
  });

  it("returns nothing for an unrelated query", () => {
    expect(searchCustomEmoji(items, "zzzz")).toEqual([]);
  });
});
