import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { seedWebPage, webPageToolLayer } from "#testFixtures/webPages";
import { deriveWebPageParts } from "#webPages/deriveWebPageParts";
import { FindInLinkLive } from "./findInLink";

const URL = "https://example.com/handbook";

const TEXT = Array.join(
  Array.makeBy(
    5,
    (index) =>
      `Chapter ${index + 1}\n${"Filler about the office. ".repeat(80)}${index === 3 ? "Travel is reimbursed within 30 days. " : ""}${"More filler text here. ".repeat(80)}`,
  ),
  "\n\n",
);

describe("FindInLink", () => {
  it.effect("returns the sections that contain the words with an excerpt", () =>
    Effect.gen(function* () {
      const page = yield* seedWebPage({ url: URL, title: "Handbook", text: TEXT });

      yield* deriveWebPageParts(page.id);
      const found = yield* FindInLinkLive({ url: URL, query: "TRAVEL is reimbursed" });

      expect(found.url).toBe(URL);
      expect(found.title).toBe("Handbook");
      expect(found.matches).toHaveLength(1);
      expect(found.matches[0]?.label).toBe("Chapter 4");
      expect(found.matches[0]?.excerpt).toContain("Travel is reimbursed within 30 days.");
      expect(found.matches[0]?.excerpt.length).toBeLessThanOrEqual(242);
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("caps the matches at the limit and notes a miss", () =>
    Effect.gen(function* () {
      const page = yield* seedWebPage({ url: URL, text: TEXT });

      yield* deriveWebPageParts(page.id);
      const capped = yield* FindInLinkLive({ url: URL, query: "filler", limit: 2 });
      const missed = yield* FindInLinkLive({ url: URL, query: "parking" });

      expect(Array.map(capped.matches, ({ number }) => number)).toEqual([1, 2]);
      expect(missed.matches).toEqual([]);
      expect(missed.note).toContain("Nothing on this page matched");
    }).pipe(Effect.provide(webPageToolLayer())),
  );

  it.effect("finds nothing in a page this workspace never shared", () =>
    Effect.gen(function* () {
      yield* seedWebPage({ url: URL, text: TEXT, reference: false });

      const found = yield* FindInLinkLive({ url: URL, query: "Travel" });

      expect(found.matches).toEqual([]);
      expect(found.note).toContain("not a reference in this workspace");
    }).pipe(Effect.provide(webPageToolLayer())),
  );
});
