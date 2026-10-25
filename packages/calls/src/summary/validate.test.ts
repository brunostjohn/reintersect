import type { CallSummaryWireGeneration } from "#schema/generation";
import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { describeCallSummaryIssues, validateCallSummary } from "./validate";

const summary: CallSummaryWireGeneration = {
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          kind: "figure",
          label: "Price",
          value: "$18 per seat per month",
          statedBy: "g1",
          cites: ["s1"],
        },
        {
          kind: "question",
          text: "Is there a volume discount?",
          askedBy: "m1",
          answer: { text: "Yes, above 500 seats", by: "g1" },
          cites: ["s2"],
        },
      ],
    },
    {
      title: "Security",
      purpose: "assess",
      items: [{ kind: "claim", text: "SOC 2 Type II certified", statedBy: "g1", cites: ["s3"] }],
    },
  ],
  nextSteps: [{ text: "Send the revised quote", owner: "g1", due: "2026-10-02", cites: ["s4"] }],
  purposes: ["assess"],
  counterpart: { name: "Northwind" },
  headline: "Northwind pricing and security",
  overview: { text: "Northwind quoted per seat and claimed SOC 2.", cites: ["s1", "s3"] },
};

const validate = (value: CallSummaryWireGeneration, external = true) =>
  validateCallSummary({
    summary: value,
    segmentSeqs: new Set([0, 1, 2, 3, 4]),
    handles: new Set(["m1", "g1"]),
    external,
  });

describe("validateCallSummary", () => {
  it("returns the stored v3 shape with tagged items", () => {
    expect(validate(summary)).toEqual(
      Either.right({
        schemaVersion: 3,
        headline: "Northwind pricing and security",
        overview: summary.overview,
        purposes: ["assess"],
        counterpart: { name: "Northwind" },
        nextSteps: summary.nextSteps,
        topics: [
          {
            title: "Pricing",
            purpose: "assess",
            items: [
              {
                _tag: "figure",
                label: "Price",
                value: "$18 per seat per month",
                statedBy: "g1",
                cites: ["s1"],
              },
              {
                _tag: "question",
                text: "Is there a volume discount?",
                askedBy: "m1",
                answer: { text: "Yes, above 500 seats", by: "g1" },
                cites: ["s2"],
              },
            ],
          },
          {
            title: "Security",
            purpose: "assess",
            items: [
              { _tag: "claim", text: "SOC 2 Type II certified", statedBy: "g1", cites: ["s3"] },
            ],
          },
        ],
      }),
    );
  });

  it("strips stray cite tokens, dedupes within a topic and next steps, and drops empty topics", () => {
    const result = validate({
      ...summary,
      topics: [
        {
          title: "Pricing [s1]",
          purpose: "assess",
          items: [
            {
              kind: "point",
              text: "Seats [s1] are billed yearly (s1, s2).",
              details: ["[s2]", "Monthly costs more", "monthly costs  more"],
              cites: ["s1", "s1"],
            },
            { kind: "agreement", text: "seats are billed yearly.", cites: ["s2"] },
          ],
        },
        { title: "Nothing", purpose: "decide", items: [] },
      ],
      nextSteps: [
        { text: "Send the quote", owner: null, due: null, cites: ["s4"] },
        { text: "send the  quote", owner: "g1", due: null, cites: ["s3"] },
      ],
    });

    expect(Either.map(result, ({ topics, nextSteps }) => ({ topics, nextSteps }))).toEqual(
      Either.right({
        topics: [
          {
            title: "Pricing",
            purpose: "assess",
            items: [
              {
                _tag: "point",
                text: "Seats are billed yearly.",
                details: ["Monthly costs more"],
                cites: ["s1"],
              },
            ],
          },
        ],
        nextSteps: [{ text: "Send the quote", owner: null, due: null, cites: ["s4"] }],
      }),
    );
  });

  it("keeps a next step the call gave Reintersect, and still rejects a made-up handle", () => {
    const forReintersect = {
      text: "Draft the pricing sheet",
      owner: "reintersect",
      due: null,
      cites: ["s4"],
    };
    const misnamed = { text: "Send the deck", owner: "Reintersect", due: null, cites: ["s4"] };

    expect(validate({ ...summary, nextSteps: [forReintersect, misnamed] })).toEqual(
      Either.left([{ kind: "unknown_handle", path: "nextSteps[1].owner", handle: "Reintersect" }]),
    );
    expect(
      Either.map(
        validate({ ...summary, nextSteps: [forReintersect] }),
        ({ nextSteps }) => nextSteps,
      ),
    ).toEqual(Either.right([forReintersect]));
  });

  it("replaces em dashes the model writes", () => {
    expect(
      Either.map(
        validate({ ...summary, headline: "Northwind pricing — and security" }),
        ({ headline }) => headline,
      ),
    ).toEqual(Either.right("Northwind pricing, and security"));
  });

  it("falls back to decide when the model names no purpose", () => {
    expect(Either.map(validate({ ...summary, purposes: [] }), ({ purposes }) => purposes)).toEqual(
      Either.right(["decide"]),
    );
  });

  it("dedupes purposes and clears the counterpart when no outside guest attended", () => {
    const internal = validate(
      {
        ...summary,
        topics: [
          {
            title: "Plan",
            purpose: "sync",
            items: [{ kind: "agreement", text: "Ship Friday", cites: ["s1"] }],
          },
        ],
        nextSteps: [],
        purposes: ["sync", "sync", "decide"],
      },
      false,
    );

    expect(
      Either.map(internal, ({ purposes, counterpart }) => ({ purposes, counterpart })),
    ).toEqual(Either.right({ purposes: ["sync", "decide"], counterpart: null }));
  });

  it("reports every issue kind with the model's original paths", () => {
    const result = validate({
      ...summary,
      overview: { text: "Covered pricing.", cites: [] },
      topics: [
        {
          title: "Pricing",
          purpose: "assess",
          items: [
            { kind: "point", text: "[s1]", details: [], cites: ["s1"] },
            {
              kind: "question",
              text: "Is there a discount?",
              askedBy: "Bruno",
              answer: { text: "(s2)", by: "g7" },
              cites: ["s9"],
            },
          ],
        },
        {
          title: "Again",
          purpose: "decide",
          items: [{ kind: "agreement", text: "Is there a discount?", cites: ["s2"] }],
        },
      ],
      nextSteps: [
        { text: "Tag the release", owner: "m7", due: "2026-02-30", cites: ["segment 3"] },
      ],
    });

    expect(result).toEqual(
      Either.left([
        { kind: "overview_without_cites" },
        { kind: "stray_cite_token", path: "topics[0].items[0].text" },
        { kind: "stray_cite_token", path: "topics[0].items[1].answer.text" },
        { kind: "unknown_handle", path: "topics[0].items[1].askedBy", handle: "Bruno" },
        { kind: "unknown_handle", path: "topics[0].items[1].answer.by", handle: "g7" },
        { kind: "unresolved_cite", path: "topics[0].items[1].cites[0]", cite: "s9" },
        { kind: "duplicate_item", path: "topics[1].items[0]" },
        { kind: "unknown_handle", path: "nextSteps[0].owner", handle: "m7" },
        { kind: "invalid_due", path: "nextSteps[0].due", due: "2026-02-30" },
        { kind: "unresolved_cite", path: "nextSteps[0].cites[0]", cite: "segment 3" },
      ]),
    );
  });

  it("describes issues as a numbered list", () => {
    expect(
      describeCallSummaryIssues([
        { kind: "overview_without_cites" },
        { kind: "unresolved_cite", path: "topics[0].items[1].cites[1]", cite: "s40" },
      ]),
    ).toBe(
      [
        "1. overview.cites: the overview must cite at least one segment id.",
        '2. topics[0].items[1].cites[1]: "s40" is not a segment id from the transcript. Cite only [s<n>] ids shown in <transcript>.',
      ].join("\n"),
    );
  });
});
