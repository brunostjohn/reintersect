import { describe, expect, it } from "@effect/vitest";
import { numbersDisagree, spokenNumbers } from "./spokenNumbers";

describe("spokenNumbers", () => {
  it("reads money, percentages and plain counts the way people say them", () => {
    expect(spokenNumbers("We charge $18 per seat and churn is 3% a month")).toStrictEqual([
      { kind: "money", value: 18 },
      { kind: "percent", value: 3 },
    ]);
    expect(spokenNumbers("about 2.5 percent, on 1,200 seats for €40k")).toStrictEqual([
      { kind: "percent", value: 2.5 },
      { kind: "plain", value: 1200 },
      { kind: "money", value: 40_000 },
    ]);
  });

  it("finds nothing in words without digits", () => {
    expect(spokenNumbers("churn is about three percent")).toStrictEqual([]);
  });
});

describe("numbersDisagree", () => {
  it("disagrees only when a number of the same kind differs and none matches", () => {
    const before = spokenNumbers("We told Accel churn is 3% monthly");

    expect(numbersDisagree({ said: spokenNumbers("churn is 5%"), before })).toBe(true);
    expect(numbersDisagree({ said: spokenNumbers("churn went from 3% to 5%"), before })).toBe(
      false,
    );
    expect(numbersDisagree({ said: spokenNumbers("we have 5 customers"), before })).toBe(false);
    expect(numbersDisagree({ said: spokenNumbers("churn is 5%"), before: [] })).toBe(false);
  });
});
