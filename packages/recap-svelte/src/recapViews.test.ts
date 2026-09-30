import { Array, Option, Order } from "effect";
import { describe, expect, it } from "vitest";
import { RECAP_KIND_GLYPHS, RECAP_OFFER_GLYPH } from "./recapGlyphs";
import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";
import {
  parseRecapSummaryView,
  RECAP_SUMMARY_KINDS,
  recapViewChips,
  recapViewItems,
  recapViewSteps,
  recapViewTitle,
} from "./recapViews";

const chipsOf = (fixture: keyof typeof RECAP_SUMMARY_FIXTURES) =>
  Array.map(recapViewChips(RECAP_SUMMARY_FIXTURES[fixture]), ({ view, label, count }) => [
    view,
    label,
    count,
  ]);

describe("parseRecapSummaryView", () => {
  it("reads a known slug and falls back to All for anything else", () => {
    expect(parseRecapSummaryView("to-confirm")).toBe("to-confirm");
    expect(parseRecapSummaryView("all")).toBe("all");
    expect(parseRecapSummaryView("claims")).toBe("all");
    expect(parseRecapSummaryView(null)).toBe("all");
  });
});

describe("recapViewChips", () => {
  it("lists each kind the call has, in the fixed order, with its count", () => {
    expect(chipsOf("assess")).toEqual([
      ["next-steps", "Next steps", 2],
      ["to-confirm", "To confirm", 2],
      ["concerns", "Concerns", 1],
      ["open-questions", "Open questions", 1],
      ["figures", "Offer", 3],
    ]);
  });

  it("splits lessons by tone and never gives plain points a chip", () => {
    expect(chipsOf("review")).toEqual([
      ["next-steps", "Next steps", 1],
      ["agreed", "Agreed", 1],
      ["what-worked", "What worked", 1],
      ["problems", "Problems", 1],
      ["changes", "Changes", 2],
    ]);
  });

  it("counts blocked updates apart from the rest and skips answered questions", () => {
    expect(chipsOf("sync")).toEqual([
      ["next-steps", "Next steps", 1],
      ["agreed", "Agreed", 1],
      ["blocked", "Blocked", 1],
      ["updates", "Updates", 2],
    ]);
    expect(chipsOf("decide")).toContainEqual(["open-questions", "Open questions", 1]);
  });

  it("gives each chip the glyph its section heading uses", () => {
    const iconOf = (fixture: keyof typeof RECAP_SUMMARY_FIXTURES, kind: string) =>
      Option.getOrUndefined(
        Option.map(
          Array.findFirst(
            recapViewChips(RECAP_SUMMARY_FIXTURES[fixture]),
            ({ view }) => view === kind,
          ),
          ({ icon }) => icon,
        ),
      );

    expect(iconOf("decide", "next-steps")).toBe(RECAP_KIND_GLYPHS["next-steps"]);
    expect(iconOf("assess", "figures")).toBe(RECAP_OFFER_GLYPH);
    expect(iconOf("learn", "figures")).toBe(RECAP_KIND_GLYPHS.figures);
    expect(Array.sort([...RECAP_SUMMARY_KINDS], Order.string)).toEqual(
      Array.sort(Object.keys(RECAP_KIND_GLYPHS), Order.string),
    );
  });
});

describe("recapViewItems", () => {
  it("collects one kind from every topic in call order, keeping the topic", () => {
    const items = recapViewItems(RECAP_SUMMARY_FIXTURES.pitched, "concerns");

    expect(Array.map(items, ({ topic, target }) => [topic.title, target])).toEqual([
      ["The demo", { _tag: "item", topic: 0, item: 1 }],
      ["The demo", { _tag: "item", topic: 0, item: 2 }],
    ]);
  });

  it("keeps next steps in the order they were said", () => {
    expect(
      Array.map(recapViewSteps(RECAP_SUMMARY_FIXTURES.pitched), ({ target }) => target.index),
    ).toEqual([0, 1, 2, 3]);
  });
});

describe("recapViewTitle", () => {
  it("names the figures after the company's offer only when they quoted one", () => {
    expect(recapViewTitle(RECAP_SUMMARY_FIXTURES.assess, "figures")).toBe("Offer from Northwind");
    expect(recapViewTitle(RECAP_SUMMARY_FIXTURES.learn, "figures")).toBe("Figures");
    expect(recapViewTitle(RECAP_SUMMARY_FIXTURES.review, "what-worked")).toBe("What worked");
  });
});
