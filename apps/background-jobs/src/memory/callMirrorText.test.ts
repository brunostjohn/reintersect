import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  counterpartFactText,
  counterpartPromiseText,
  lowerLead,
  promiserLabel,
  properNounTokens,
  toldCounterpartText,
} from "#memory/callMirrorText";

const NAMES = properNounTokens(["Alex Chen", "Northwind", "Bruno St John"]);

describe("lowerLead", () => {
  it("lowercases an ordinary first word and leaves names, acronyms and I alone", () => {
    expect(lowerLead("Send the SOC 2 report", NAMES)).toBe("send the SOC 2 report");
    expect(lowerLead("SOC 2 report is ready", NAMES)).toBe("SOC 2 report is ready");
    expect(lowerLead("Northwind processes 2M events a day", NAMES)).toBe(
      "Northwind processes 2M events a day",
    );
    expect(lowerLead("I can share the deck", NAMES)).toBe("I can share the deck");
    expect(lowerLead("iPhone support ships next", NAMES)).toBe("iPhone support ships next");
  });
});

describe("promiserLabel", () => {
  it("names the person and their company, whichever is known", () => {
    expect(promiserLabel({ company: Option.some("Northwind"), person: Option.some("Alex") })).toBe(
      "Alex (Northwind)",
    );
    expect(promiserLabel({ company: Option.none(), person: Option.some("Alex") })).toBe("Alex");
    expect(promiserLabel({ company: Option.some("Northwind"), person: Option.none() })).toBe(
      "Northwind",
    );
    expect(promiserLabel({ company: Option.none(), person: Option.none() })).toBe("A guest");
  });
});

describe("counterpartPromiseText", () => {
  it("reads as a sentence for a step that starts with a verb", () => {
    expect(
      counterpartPromiseText({
        promiser: "Alex (Northwind)",
        properNouns: NAMES,
        step: "Send the SOC 2 Type II report",
      }),
    ).toBe("Alex (Northwind) will send the SOC 2 Type II report");
  });

  it("falls back to the owner prefix when the step starts with a name", () => {
    expect(
      counterpartPromiseText({
        promiser: "Alex (Northwind)",
        properNouns: NAMES,
        step: "Northwind legal to review the MSA",
      }),
    ).toBe("Alex (Northwind): Northwind legal to review the MSA");
  });
});

describe("counterpart statements", () => {
  it("attributes a figure or claim to the company, or to us telling it", () => {
    const figure = {
      _tag: "figure" as const,
      label: "Price per seat",
      value: "$18 per month",
      statedBy: "g1",
      cites: ["s5"],
    };
    const claim = {
      _tag: "claim" as const,
      text: "Our churn is 3% monthly",
      statedBy: "m1",
      cites: ["s6"],
    };

    expect(
      counterpartFactText({ company: "Northwind", properNouns: NAMES, statement: figure }),
    ).toBe("Northwind said price per seat is $18 per month");
    expect(toldCounterpartText({ company: "Accel", properNouns: NAMES, statement: claim })).toBe(
      "We told Accel our churn is 3% monthly",
    );
  });
});
