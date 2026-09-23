import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { ilikeContains, SearchTermSchema } from "#helpers/search";

const decodeSearchTerm = Schema.decodeUnknownEither(SearchTermSchema);

describe("ilikeContains", () => {
  it("wraps plain text in a contains pattern", () => {
    expect(ilikeContains("launch")).toBe("%launch%");
  });

  it("escapes LIKE wildcards and the escape character", () => {
    expect(ilikeContains(String.raw`50%_off\now`)).toBe(String.raw`%50\%\_off\\now%`);
  });
});

describe("SearchTermSchema", () => {
  it("accepts a trimmed term within bounds", () => {
    expect(decodeSearchTerm("launch retro")).toStrictEqual(Either.right("launch retro"));
  });

  it.each(["", "  launch", "launch ", "x".repeat(101)])("rejects %j", (value) => {
    expect(Either.isLeft(decodeSearchTerm(value))).toBe(true);
  });
});
