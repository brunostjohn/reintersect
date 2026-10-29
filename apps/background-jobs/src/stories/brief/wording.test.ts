import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, HashSet, Order } from "effect";
import { distinctWording, wordingGrams, wordingReusedIn } from "./wording.ts";

const FINANCE = circleStoryGate("circle-finance");

const DISCOUNT_LINE = "Finance wants a fifteen percent annual discount for Acme.";

const sortedGrams = (text: string) =>
  Array.sort(Array.fromIterable(wordingGrams(text)), Order.string);

describe("wordingGrams", () => {
  it("runs of four content words, lowercased, with stop words and short words dropped", () => {
    expect(sortedGrams(DISCOUNT_LINE)).toStrictEqual([
      "fifteen percent annual discount",
      "finance want fifteen percent",
      "percent annual discount acme",
      "want fifteen percent annual",
    ]);
    expect(HashSet.size(wordingGrams("The launch is on track."))).toBe(0);
  });
});

describe("distinctWording", () => {
  it("keeps only the gated wording that no open line shares, and only lines that carry a gate", () => {
    const wording = distinctWording({
      gated: [
        { handle: "n1", gates: [FINANCE], text: DISCOUNT_LINE },
        { handle: "n2", gates: [FINANCE], text: "Annual plans are agreed for every customer." },
        { handle: "s1", gates: [], text: "Pricing settles the fifteen percent annual discount." },
      ],
      open: ["Annual plans are agreed for every customer this week."],
    });

    expect(Array.map(wording, ({ handle }) => handle)).toStrictEqual(["n1"]);
    expect(wording[0]?.gates).toStrictEqual([FINANCE]);
  });
});

describe("wordingReusedIn", () => {
  it("finds the gated wording a sentence repeats, whatever its case and plurals", () => {
    const wording = distinctWording({
      gated: [{ handle: "n1", gates: [FINANCE], text: DISCOUNT_LINE }],
      open: [],
    });

    expect(
      Array.map(
        wordingReusedIn(wording, "Pricing waits while FINANCE WANT fifteen percents off."),
        ({ handle }) => handle,
      ),
    ).toStrictEqual(["n1"]);
    expect(wordingReusedIn(wording, "Pricing waits on a discount from finance.")).toStrictEqual([]);
  });
});

describe("wordingReusedIn on short details", () => {
  const wording = distinctWording({
    gated: [
      {
        handle: "n1",
        gates: [FINANCE],
        text: "Grace offered Acme a 15% discount on the KESTREL-7 plan.",
      },
    ],
    open: ["Pricing moved to annual plans.", "Grace is reviewing the plan."],
  });
  const handlesIn = (text: string) =>
    Array.map(wordingReusedIn(wording, text), ({ handle }) => handle);

  it("matches a private number, id or name the sentence repeats", () => {
    expect(handlesIn("Pricing could land at 15% off.")).toStrictEqual(["n1"]);
    expect(handlesIn("Pricing waits on kestrel-7.")).toStrictEqual(["n1"]);
    expect(handlesIn("Pricing now depends on Acme.")).toStrictEqual(["n1"]);
    expect(handlesIn("Acme is the open question for Pricing.")).toStrictEqual(["n1"]);
  });

  it("ignores names already open in the material, plain words and single digits", () => {
    expect(handlesIn("Pricing waits on Grace.")).toStrictEqual([]);
    expect(handlesIn("Pricing waits on a discount decision.")).toStrictEqual([]);
    expect(handlesIn("Pricing has 3 open questions.")).toStrictEqual([]);
  });
});
