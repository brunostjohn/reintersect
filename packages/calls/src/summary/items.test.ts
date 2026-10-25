import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { vi } from "vitest";
import { CALL_SUMMARY_REINTERSECT_OWNER } from "#schema/summary";
import { callSummaryHandleSide, callSummaryItemText, callSummaryOwnerName } from "./items";

describe("callSummaryHandleSide", () => {
  it("reads guests as them, members as us and no owner as unassigned", () => {
    expect([
      callSummaryHandleSide("g2"),
      callSummaryHandleSide("m1"),
      callSummaryHandleSide(null),
    ]).toEqual(["them", "us", null]);
  });

  it("reads a step the call gave Reintersect as ours", () => {
    expect(callSummaryHandleSide(CALL_SUMMARY_REINTERSECT_OWNER)).toBe("us");
  });
});

describe("callSummaryOwnerName", () => {
  const names = new Map([
    ["m1", "Ada Lovelace"],
    ["g1", "Priya Shah"],
  ]);
  const ownerName = (owner: string | null) =>
    callSummaryOwnerName({
      owner,
      nameOf: (handle) => Option.fromNullable(names.get(handle)),
      reintersect: "Reintersect",
    });

  it("names a step the call gave Reintersect as Reintersect", () => {
    expect(ownerName(CALL_SUMMARY_REINTERSECT_OWNER)).toStrictEqual(Option.some("Reintersect"));
  });

  it("never looks the reserved owner up among the people on the call", () => {
    const nameOf = vi.fn((_handle: string) => Option.none<string>());

    callSummaryOwnerName({
      owner: CALL_SUMMARY_REINTERSECT_OWNER,
      nameOf,
      reintersect: "Reintersect",
    });

    expect(nameOf).not.toHaveBeenCalled();
  });

  it("names a member or guest by their handle", () => {
    expect([ownerName("m1"), ownerName("g1")]).toStrictEqual([
      Option.some("Ada Lovelace"),
      Option.some("Priya Shah"),
    ]);
  });

  it("leaves a step with no owner or an unknown handle unnamed", () => {
    expect([ownerName(null), ownerName("m9")]).toStrictEqual([Option.none(), Option.none()]);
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
