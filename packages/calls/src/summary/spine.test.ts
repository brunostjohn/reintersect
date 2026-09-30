import type { CallPurpose, CallSummary } from "#schema/summary";
import type { CallSummarySpineSection } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { callSummarySpine } from "./spine";

const cites = ["s1"];

const summary: CallSummary = {
  schemaVersion: 2,
  headline: "Northwind pricing and our retro",
  overview: { text: "Covered pricing and the launch retro.", cites },
  purposes: ["decide"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { text: "Sign the NDA", owner: "m1", due: null, cites },
    { text: "Book a follow-up", owner: null, due: null, cites },
    { text: "Send the revised quote", owner: "g1", due: "2026-10-02", cites },
  ],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        { _tag: "figure", label: "Price", value: "$18 per seat per month", statedBy: "g1", cites },
        { _tag: "figure", label: "Budget", value: "$20k a year", statedBy: "m1", cites },
        { _tag: "claim", text: "We run 40 workspaces", statedBy: "m1", cites },
        { _tag: "claim", text: "SOC 2 Type II certified", statedBy: "g1", cites },
        { _tag: "concern", text: "Data residency", raisedBy: "m1", addressed: true, cites },
        { _tag: "concern", text: "Lock-in", raisedBy: "g1", addressed: false, cites },
        {
          _tag: "question",
          text: "Is there a volume discount?",
          askedBy: "m1",
          answer: { text: "Above 500 seats", by: "g1" },
          cites,
        },
        { _tag: "question", text: "When can you start?", askedBy: "g1", answer: null, cites },
      ],
    },
    {
      title: "Launch retro",
      purpose: "review",
      items: [
        { _tag: "lesson", text: "The beta list worked", tone: "worked", cites },
        { _tag: "lesson", text: "Docs shipped late", tone: "problem", cites },
        { _tag: "lesson", text: "Freeze docs a week early", tone: "change", cites },
        { _tag: "agreement", text: "Ship on Friday", cites },
        { _tag: "idea", text: "A launch webinar", by: "m1", backed: false, cites },
        { _tag: "idea", text: "A changelog page", by: "m1", backed: true, cites },
        { _tag: "update", text: "Billing fix", owner: "m1", status: "blocked", cites },
        { _tag: "update", text: "Pricing page", owner: "m1", status: "done", cites },
        { _tag: "quote", text: "Nobody reads the docs until launch day", by: "m1", cites },
        { _tag: "point", text: "Support load doubled", details: ["Mostly SSO"], cites },
      ],
    },
  ],
};

const refs = (section: CallSummarySpineSection) =>
  section.kind === "nextSteps"
    ? section.entries.map(({ target }) => `step ${target.index}`)
    : section.entries.map(({ target }) => `${target.topic}.${target.item}`);

const spine = (purposes: readonly CallPurpose[], value: CallSummary = summary) =>
  callSummarySpine({ ...value, purposes }).map((section) => [section.kind, refs(section)]);

describe("callSummarySpine", () => {
  it("orders decide as agreements, next steps and open questions", () => {
    expect(spine(["decide"])).toEqual([
      ["agreed", ["1.3"]],
      ["nextSteps", ["step 0", "step 1", "step 2"]],
      ["openQuestions", ["0.7"]],
    ]);
  });

  it("orders explore as backed ideas first, next steps and open questions", () => {
    expect(spine(["explore"])).toEqual([
      ["ideas", ["1.5", "1.4"]],
      ["nextSteps", ["step 0", "step 1", "step 2"]],
      ["openQuestions", ["0.7"]],
    ]);
  });

  it("orders review as lessons to change, then problems, then what worked", () => {
    expect(spine(["review"])).toEqual([
      ["lessons", ["1.2", "1.1", "1.0"]],
      ["agreed", ["1.3"]],
      ["nextSteps", ["step 0", "step 1", "step 2"]],
    ]);
  });

  it("orders sync as blocked updates, next steps and agreements", () => {
    expect(spine(["sync"])).toEqual([
      ["blocked", ["1.6"]],
      ["nextSteps", ["step 0", "step 1", "step 2"]],
      ["agreed", ["1.3"]],
    ]);
  });

  it("orders learn as quotes, concerns and next steps", () => {
    expect(spine(["learn"])).toEqual([
      ["quotes", ["1.8"]],
      ["concerns", ["0.4", "0.5"]],
      ["nextSteps", ["step 0", "step 1", "step 2"]],
    ]);
  });

  it("orders pitched as their steps first, unaddressed concerns first and open questions", () => {
    expect(spine(["pitched"])).toEqual([
      ["nextSteps", ["step 2", "step 0", "step 1"]],
      ["concerns", ["0.5", "0.4"]],
      ["openQuestions", ["0.7"]],
    ]);
  });

  it("orders assess as their offer, their steps first, claims and concerns", () => {
    expect(spine(["assess"])).toEqual([
      ["offer", ["0.0"]],
      ["nextSteps", ["step 2", "step 0", "step 1"]],
      ["claims", ["0.3", "0.2"]],
      ["concerns", ["0.4", "0.5"]],
    ]);
  });

  it("appends only the sections a secondary purpose adds, keeping the primary order", () => {
    expect(spine(["sync", "pitched", "explore"])).toEqual([
      ["blocked", ["1.6"]],
      ["nextSteps", ["step 0", "step 1", "step 2"]],
      ["agreed", ["1.3"]],
      ["concerns", ["0.5", "0.4"]],
      ["openQuestions", ["0.7"]],
      ["ideas", ["1.5", "1.4"]],
    ]);
  });

  it("drops empty sections and returns nothing for an empty call", () => {
    const agreedOnly: CallSummary = {
      ...summary,
      nextSteps: [],
      topics: [
        { title: "Launch", purpose: "decide", items: [{ _tag: "agreement", text: "Ship", cites }] },
      ],
    };
    const empty: CallSummary = { ...summary, counterpart: null, nextSteps: [], topics: [] };

    expect(spine(["assess"], agreedOnly)).toEqual([]);
    expect(spine(["decide", "assess"], agreedOnly)).toEqual([["agreed", ["0.0"]]]);
    expect(spine(["decide"], empty)).toEqual([]);
  });

  it("returns references into the summary instead of copies", () => {
    const [agreed, nextSteps] = callSummarySpine(summary);

    expect(agreed?.kind === "agreed" && agreed.entries[0]?.item).toBe(summary.topics[1]?.items[3]);
    expect(agreed?.kind === "agreed" && agreed.entries[0]?.topic).toBe(summary.topics[1]);
    expect(nextSteps?.kind === "nextSteps" && nextSteps.entries[2]?.nextStep).toBe(
      summary.nextSteps[2],
    );
  });
});
