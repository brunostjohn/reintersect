import { describe, expect, it } from "vitest";
import { recapSectionTitle, recapSummaryCounts } from "./recapSections";
import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";

describe("recapSummaryCounts", () => {
  it("counts the top spine sections in the order the call's purpose puts them", () => {
    expect(recapSummaryCounts(RECAP_SUMMARY_FIXTURES.decide, 3)).toEqual([
      "2 agreed",
      "3 next steps",
      "1 open question",
    ]);
    expect(recapSummaryCounts(RECAP_SUMMARY_FIXTURES.assess, 3)).toEqual([
      "3 offer terms",
      "2 next steps",
      "2 to confirm",
    ]);
    expect(recapSummaryCounts(RECAP_SUMMARY_FIXTURES.sync, 1)).toEqual(["1 blocked"]);
  });

  it("falls back to the topics when no spine section has items", () => {
    expect(recapSummaryCounts(RECAP_SUMMARY_FIXTURES.notesOnly, 3)).toEqual(["2 topics"]);
    expect(
      recapSummaryCounts({ ...RECAP_SUMMARY_FIXTURES.notesOnly, topics: [] }, 3),
    ).toStrictEqual([]);
  });
});

describe("recapSectionTitle", () => {
  it("names the offer after the company when the call had one", () => {
    expect(recapSectionTitle("offer", { name: "Northwind" })).toBe("Offer from Northwind");
    expect(recapSectionTitle("offer", null)).toBe("The offer");
    expect(recapSectionTitle("claims", null)).toBe("To confirm");
  });
});
