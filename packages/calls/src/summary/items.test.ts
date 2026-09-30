import { describe, expect, it } from "@effect/vitest";
import { callSummaryHandleSide, callSummaryItemText } from "./items";

describe("callSummaryHandleSide", () => {
  it("reads guests as them, members as us and no owner as unassigned", () => {
    expect([
      callSummaryHandleSide("g2"),
      callSummaryHandleSide("m1"),
      callSummaryHandleSide(null),
    ]).toEqual(["them", "us", null]);
  });
});

describe("callSummaryItemText", () => {
  it("reads a figure as its label and value and every other item as its text", () => {
    expect([
      callSummaryItemText({
        _tag: "figure",
        label: "Price",
        value: "$18 per seat per month",
        statedBy: "g1",
        cites: ["s1"],
      }),
      callSummaryItemText({ _tag: "agreement", text: "Ship on Friday", cites: ["s2"] }),
    ]).toEqual(["Price: $18 per seat per month", "Ship on Friday"]);
  });
});
