import type { CallSummary } from "#schema/summary";
import type { CallSummaryLiveItem } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { applyLiveCorrections } from "./liveCorrections";

const summary: CallSummary = {
  schemaVersion: 2,
  headline: "Launch sync",
  overview: { text: "Covered the deck, pricing and churn.", cites: ["s1", "s3"] },
  purposes: ["sync"],
  counterpart: null,
  nextSteps: [
    { text: "Send the investor deck", owner: "m1", due: "2026-10-01", cites: ["s3"] },
    { text: "Leave Fabia a note about the new tiers", owner: null, due: null, cites: ["s0", "s1"] },
    { text: "Pull last month's churn by plan", owner: null, due: null, cites: ["s2"] },
  ],
  topics: [
    {
      title: "Launch",
      purpose: "sync",
      items: [{ _tag: "point", text: "Pricing needs the new tiers", details: [], cites: ["s1"] }],
    },
  ],
};

const item = (overrides: Partial<CallSummaryLiveItem>): CallSummaryLiveItem => ({
  kind: "action",
  seq: 3,
  ownerHandle: null,
  ownerSetOnCall: false,
  addresseeName: null,
  text: "Send the investor deck tomorrow morning",
  ...overrides,
});

const deckSetToAustin = item({ ownerHandle: "m2", ownerSetOnCall: true });

const struckNote = item({ kind: "note", seq: 1, addresseeName: "Fabia", text: "New tiers" });

const owners = (value: CallSummary) => value.nextSteps.map(({ text, owner }) => [text, owner]);

describe("applyLiveCorrections", () => {
  it("gives a step the owner someone set on the call", () => {
    const corrected = applyLiveCorrections({
      summary,
      input: { liveItems: [deckSetToAustin], struckLiveItems: [] },
    });

    expect(owners(corrected)[0]).toEqual(["Send the investor deck", "m2"]);
    expect(corrected.topics).toBe(summary.topics);
  });

  it("keeps the model's owner when the step also cites another segment", () => {
    const corrected = applyLiveCorrections({
      summary: {
        ...summary,
        nextSteps: [
          { text: "Prep the talking points", owner: "m1", due: null, cites: ["s8", "s3"] },
        ],
      },
      input: { liveItems: [deckSetToAustin], struckLiveItems: [] },
    });

    expect(owners(corrected)).toEqual([["Prep the talking points", "m1"]]);
  });

  it("keeps the model's owner when the listener only guessed it", () => {
    const corrected = applyLiveCorrections({
      summary,
      input: { liveItems: [item({ ownerHandle: "m2" })], struckLiveItems: [] },
    });

    expect(owners(corrected)).toEqual(owners(summary));
  });

  it("leaves a shared segment alone when more than one commitment came from it", () => {
    const corrected = applyLiveCorrections({
      summary,
      input: {
        liveItems: [deckSetToAustin, item({ text: "Draft the memo", ownerHandle: "m1" })],
        struckLiveItems: [],
      },
    });

    expect(owners(corrected)).toEqual(owners(summary));
  });

  it("drops a step written from a struck note or action", () => {
    const corrected = applyLiveCorrections({
      summary,
      input: { liveItems: [], struckLiveItems: [struckNote] },
    });

    expect(corrected.nextSteps.map(({ text }) => text)).toEqual([
      "Send the investor deck",
      "Pull last month's churn by plan",
    ]);
  });

  it("keeps steps from a segment that still holds a live item", () => {
    const corrected = applyLiveCorrections({
      summary,
      input: {
        liveItems: [item({ kind: "ask", seq: 1, text: "Who owns pricing?" })],
        struckLiveItems: [struckNote],
      },
    });

    expect(corrected.nextSteps).toEqual(summary.nextSteps);
  });

  it("keeps a step that also cites a segment someone kept", () => {
    const deck = { text: "Send the deck", owner: "m1", due: null, cites: ["s3", "s7"] };
    const corrected = applyLiveCorrections({
      summary: { ...summary, nextSteps: [deck] },
      input: {
        liveItems: [item({ seq: 3 })],
        struckLiveItems: [item({ seq: 7, text: "Send the deck again" })],
      },
    });

    expect(corrected.nextSteps).toEqual([deck]);
  });

  it("never drops a step for a struck ask or agreement", () => {
    const corrected = applyLiveCorrections({
      summary,
      input: {
        liveItems: [],
        struckLiveItems: [item({ kind: "ask", seq: 2 }), item({ kind: "agreement", seq: 3 })],
      },
    });

    expect(corrected.nextSteps).toEqual(summary.nextSteps);
  });
});
