import type { CallDebrief } from "#schema/debrief";
import type { CallSummary } from "#schema/summary";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { callSummaryQuotableTexts, callSummaryQuoteMatches } from "#summaryQuoteText";
import { CALL_SUMMARY_SCHEMA_VERSION } from "#versions";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind pricing and security review",
  overview: { text: "Northwind walked through pricing and the SOC 2 timeline.", cites: ["s1"] },
  purposes: ["assess"],
  counterpart: { name: "Northwind" },
  nextSteps: [{ text: "Send the SOC 2 report.", owner: "g1", due: null, cites: ["s4"] }],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Seat price",
          value: "$18 per seat per month",
          statedBy: "g1",
          cites: ["s2"],
        },
        {
          _tag: "point",
          text: "Volume discounts start at fifty seats,",
          details: ["Annual prepay adds another 10%.", "Multi-year deals get custom terms."],
          cites: ["s3"],
        },
        {
          _tag: "question",
          text: "Can the pilot run on the free tier?",
          askedBy: "m1",
          answer: { text: "Only for thirty days.", by: "g1" },
          cites: ["s5"],
        },
        {
          _tag: "question",
          text: "Who signs the order form?",
          askedBy: "m1",
          answer: null,
          cites: ["s6"],
        },
      ],
    },
  ],
};

const DEBRIEF: CallDebrief = {
  schemaVersion: 1,
  lede: { text: "Pricing moved up since the intro call.", cites: ["s2"] },
  annotations: [
    {
      target: { _tag: "item", topic: 0, item: 0 },
      kind: "changed",
      text: "Northwind quoted $15 per seat in September.",
      cites: ["mem_pricefact1"],
    },
  ],
  carried: [
    {
      memoryId: "pilotpricing",
      side: "them",
      text: "Alex will share the pilot pricing by Friday.",
      due: null,
      overdue: false,
      source: { callId: null, at: new Date("2026-09-01T00:00:00Z") },
    },
  ],
};

type QuoteTarget = Parameters<typeof callSummaryQuoteMatches>[0]["target"];

const OVERVIEW = { _tag: "overview" } as const;

const FIGURE = { _tag: "item", topic: 0, item: 0 } as const;

const POINT = { _tag: "item", topic: 0, item: 1 } as const;

const PILOT = { _tag: "item", topic: 0, item: 2 } as const;

const SIGNER = { _tag: "item", topic: 0, item: 3 } as const;

const STEP = { _tag: "nextStep", index: 0 } as const;

const LEDE = { _tag: "debriefLede" } as const;

const CARRIED = { _tag: "debriefCarried", memoryId: "pilotpricing" } as const;

const SUMMARY_ROWS = [
  ["overview", ["northwind walked through pricing and the soc 2 timeline."]],
  ["t0.i0", ["seat price", "$18 per seat per month"]],
  [
    "t0.i1",
    [
      "volume discounts start at fifty seats",
      "annual prepay adds another 10%.",
      "multi-year deals get custom terms.",
    ],
  ],
  ["t0.i2", ["can the pilot run on the free tier?", "only for thirty days."]],
  ["t0.i3", ["who signs the order form?"]],
  ["n0", ["send the soc 2 report."]],
];

const ROWS = callSummaryQuotableTexts({ summary: SUMMARY, debrief: DEBRIEF });

const SUMMARY_ONLY_ROWS = callSummaryQuotableTexts({ summary: SUMMARY, debrief: null });

const matches = (target: QuoteTarget, ...lines: ReadonlyArray<string>) =>
  callSummaryQuoteMatches({ rows: ROWS, target, lines });

const keyedTexts = (rows: typeof ROWS) => Array.map(rows, ({ key, texts }) => [key, texts]);

describe("callSummaryQuotableTexts", () => {
  it("lists the overview, every item's fields and the next steps in recap order", () => {
    expect(keyedTexts(SUMMARY_ONLY_ROWS)).toStrictEqual(SUMMARY_ROWS);
  });

  it("adds the debrief lede, annotations and carried items", () => {
    expect(keyedTexts(ROWS)).toStrictEqual([
      ...SUMMARY_ROWS,
      ["lede", ["pricing moved up since the intro call."]],
      ["annotation:0", ["northwind quoted $15 per seat in september."]],
      ["carried:pilotpricing", ["alex will share the pilot pricing by friday."]],
    ]);
  });
});

describe("callSummaryQuoteMatches", () => {
  it("accepts a word-aligned slice of one of the target's fields", () => {
    expect(matches(OVERVIEW, "SOC 2 timeline")).toBe(true);
    expect(matches(POINT, "prepay adds another")).toBe(true);
    expect(matches(CARRIED, "Share the pilot pricing by Friday")).toBe(true);
  });

  it("accepts a selection through consecutive fields of several rows", () => {
    expect(
      matches(
        POINT,
        "start at fifty seats",
        "Annual prepay adds another 10%.",
        "Multi-year deals get custom terms.",
        "Can the pilot run on the free tier?",
        "Only for",
      ),
    ).toBe(true);
    expect(
      matches(
        FIGURE,
        "Seat price",
        "$18 per seat per month",
        "Northwind quoted $15 per seat in September.",
        "Send the SOC 2 report.",
        "Share the pilot pricing by Friday.",
      ),
    ).toBe(true);
    expect(matches(OVERVIEW, "and the SOC 2 timeline.", "Pricing moved up")).toBe(true);
    expect(
      matches(STEP, "Send the SOC 2 report.", "Share the pilot pricing by Friday.", "Seat price"),
    ).toBe(true);
  });

  it("tolerates the pause the recap drops before a point's details", () => {
    expect(matches(POINT, "Volume discounts start at fifty seats", "Annual prepay")).toBe(true);
    expect(matches(POINT, "Volume discounts start at fifty seats,", "Annual prepay")).toBe(true);
  });

  it("refuses reordered fragments", () => {
    expect(matches(POINT, "Annual prepay adds another 10%.", "Volume discounts start")).toBe(false);
    expect(matches(PILOT, "Only for thirty days.", "Can the pilot run on the free tier?")).toBe(
      false,
    );
    expect(matches(FIGURE, "$18 per seat per month", "Seat price")).toBe(false);
  });

  it("refuses fragments from fields that are not consecutive", () => {
    expect(matches(POINT, "fifty seats", "Multi-year deals")).toBe(false);
    expect(matches(FIGURE, "Seat price", "$18 per seat per month", "Only for thirty days.")).toBe(
      false,
    );
    expect(matches(FIGURE, "per month", "pilot run on the free tier")).toBe(false);
  });

  it("keeps debrief notes beside the rows they render with", () => {
    expect(
      matches(SIGNER, "Who signs the order form?", "Northwind quoted $15 per seat in September."),
    ).toBe(false);
    expect(matches(STEP, "Send the SOC 2 report.", "Pricing moved up since the intro call.")).toBe(
      false,
    );
    expect(matches(STEP, "SOC 2 report.", "Northwind walked through")).toBe(false);
  });

  it("refuses a target that does not own the first line", () => {
    expect(matches(OVERVIEW, "Seat price")).toBe(false);
    expect(matches(STEP, "SOC 2 timeline")).toBe(false);
    expect(matches(PILOT, "Seat price", "$18 per seat per month")).toBe(false);
    expect(matches({ _tag: "item", topic: 0, item: 9 }, "Seat price")).toBe(false);
  });

  it("refuses a line that starts or ends inside a word", () => {
    expect(matches(OVERVIEW, "orthwind walked")).toBe(false);
    expect(matches(OVERVIEW, "Northwind walk")).toBe(false);
    expect(matches(FIGURE, "eat price")).toBe(false);
    expect(matches(FIGURE, "eat price", "$18 per seat per month")).toBe(false);
    expect(matches(FIGURE, "Seat price", "$18 per se")).toBe(false);
  });

  it("finds a word-aligned occurrence after a misaligned one", () => {
    const rows = callSummaryQuotableTexts({
      summary: { ...SUMMARY, overview: { text: "Mathematics is the theme.", cites: ["s1"] } },
      debrief: null,
    });

    expect(callSummaryQuoteMatches({ rows, target: OVERVIEW, lines: ["the"] })).toBe(true);
    expect(callSummaryQuoteMatches({ rows, target: OVERVIEW, lines: ["he"] })).toBe(false);
  });

  it("ignores spacing, compatibility forms and letter case", () => {
    expect(matches(FIGURE, "  seat   PRICE ")).toBe(true);
    expect(matches(POINT, "Volume discounts start at ﬁfty seats")).toBe(true);
  });

  it("refuses altered words, a line spanning two fields and an empty quote", () => {
    expect(matches(FIGURE, "Seat price", "$20 per seat per month")).toBe(false);
    expect(matches(FIGURE, "Seat price $18 per seat")).toBe(false);
    expect(matches(FIGURE)).toBe(false);
    expect(matches(FIGURE, " ")).toBe(false);
    expect(matches(FIGURE, "Seat price", " ")).toBe(false);
  });

  it("refuses debrief lines when the debrief is not available", () => {
    expect(
      callSummaryQuoteMatches({
        rows: SUMMARY_ONLY_ROWS,
        target: LEDE,
        lines: ["Pricing moved up since the intro call."],
      }),
    ).toBe(false);
    expect(
      callSummaryQuoteMatches({
        rows: SUMMARY_ONLY_ROWS,
        target: FIGURE,
        lines: ["$18 per seat per month", "Northwind quoted $15 per seat in September."],
      }),
    ).toBe(false);
  });
});
