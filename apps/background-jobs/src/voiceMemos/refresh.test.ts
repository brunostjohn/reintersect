import type { VoiceMemoSummary } from "@reintersect/voice";
import type { MemoSpeakerRow } from "./speakers.ts";
import { describe, expect, it } from "@effect/vitest";
import { memoCreditsChanged, refreshedTopics } from "./refresh.ts";
import { memoSummaryCredits } from "./speakers.ts";

const person = (
  id: string,
  name: string,
  mergedInto: null | { id: string; name: string } = null,
) => ({
  id,
  kind: "external" as const,
  name,
  member: null,
  mergedInto:
    mergedInto === null ? null : { ...mergedInto, kind: "external" as const, member: null },
});

const sender: MemoSpeakerRow = {
  index: 0,
  resolution: "confirmed",
  person: { ...person("person-user-1", "Test User 1"), kind: "member" },
};

const voice3 = (resolution: MemoSpeakerRow["resolution"], who: MemoSpeakerRow["person"]) => ({
  index: 2,
  resolution,
  person: who,
});

const SOW_TOPIC = {
  title: "Statement of work",
  summary: "Sam sends it Friday.",
  segmentSeqs: [0, 1],
};

const DPA_TOPIC = {
  title: "DPA review",
  summary: "Voice 3 reviews it next week.",
  segmentSeqs: [2],
};

const SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Signed statement of work and DPA review",
  gist: "Sam Patel will send the signed statement of work. Voice 3 will review the DPA next week.",
  topics: [SOW_TOPIC, DPA_TOPIC],
  items: [],
};

describe("memoCreditsChanged", () => {
  const unnamed = [sender, voice3("unknown", null)];
  const stored = { ...SUMMARY, credits: memoSummaryCredits(unnamed) };

  it("asks for a rewrite once a placeholder voice is named", () => {
    const named = [sender, voice3("labeled", person("person-samuel", "Samuel Patel"))];

    expect(memoCreditsChanged({ summary: stored, credits: memoSummaryCredits(named) })).toBe(true);
  });

  it("leaves the summary alone when the same people are credited", () => {
    expect(memoCreditsChanged({ summary: stored, credits: memoSummaryCredits(unnamed) })).toBe(
      false,
    );
  });

  it("follows a merge to the person the voice now belongs to", () => {
    const samuel = [sender, voice3("labeled", person("person-samuel", "Samuel Patel"))];
    const merged = [
      sender,
      voice3(
        "labeled",
        person("person-samuel", "Samuel Patel", { id: "person-sam", name: "Sam Patel" }),
      ),
    ];

    expect(
      memoCreditsChanged({
        summary: { ...SUMMARY, credits: memoSummaryCredits(samuel) },
        credits: memoSummaryCredits(merged),
      }),
    ).toBe(true);
  });

  it("rewrites a summary stored before credits were kept", () => {
    expect(memoCreditsChanged({ summary: SUMMARY, credits: memoSummaryCredits(unnamed) })).toBe(
      true,
    );
  });
});

describe("refreshedTopics", () => {
  it("takes the rewritten topics when they line up with the ones already fanned out", () => {
    const rewritten = {
      ...SUMMARY,
      topics: [SOW_TOPIC, { ...DPA_TOPIC, summary: "Samuel Patel reviews it next week." }],
    } satisfies VoiceMemoSummary;

    expect(refreshedTopics({ stored: SUMMARY, rewritten })).toBe(rewritten.topics);
  });

  it("keeps the stored topics when the rewrite split or merged them", () => {
    const rewritten = { ...SUMMARY, topics: [SOW_TOPIC] } satisfies VoiceMemoSummary;

    expect(refreshedTopics({ stored: SUMMARY, rewritten })).toBe(SUMMARY.topics);
  });
});
