import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_REINTERSECT_OWNER, CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { renderDiscordSummaryCard } from "#connect/discord/summaryCard";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing ships on Thursday",
  overview: { text: "Both teams agreed the pricing page ships on Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    { text: "Send the deck", owner: "m1", due: null, cites: ["s1"] },
    {
      text: "Draft the pricing sheet",
      owner: CALL_SUMMARY_REINTERSECT_OWNER,
      due: null,
      cites: ["s1"],
    },
    { text: "Book the room", owner: null, due: null, cites: ["s1"] },
  ],
  topics: [],
};

describe("renderDiscordSummaryCard", () => {
  it("names Reintersect as the owner of a step the call gave it", () => {
    const rendering = renderDiscordSummaryCard({
      summary: SUMMARY,
      ownerNames: { names: new Map([["m1", "Bruno"]]), probableRefs: new Set(["n1"]) },
      recapUrl: "https://share.example.com/recap",
    });
    const description = rendering.embeds[0]?.description ?? "";

    expect(description).toContain("- Send the deck · Bruno");
    expect(description).toContain("- Draft the pricing sheet · Reintersect");
    expect(description).not.toContain("Reintersect (probably)");
    expect(description).toMatch(/- Book the room$/);
  });
});
