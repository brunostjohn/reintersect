import type { StoryContextLine } from "#ai/types";
import type { OverlapBriefSide } from "./brief.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { fitBrief } from "#circleChat/proactive/brief";
import { overlapBriefLines } from "./brief.ts";

const sideIn = (circleName: string, postId: string): OverlapBriefSide => ({
  side: {
    scope: {
      teamId: `${postId}-circle`,
      organizationId: "org-id",
      kind: "chat",
      visibility: "public",
      external: false,
      connected: false,
      level: "high",
    },
    level: "high",
    postId,
    createdAtMs: 0,
    view: {
      circleName,
      title: `${circleName} work`,
      summary: Option.none(),
      permalink: `https://app.test/c/${postId}`,
    },
  },
  driverIds: ["member-ada"],
});

const STORY: StoryContextLine = {
  storyId: "story-id",
  url: "https://app.test/stories/story-id",
  text: "🚀 Billing migration: Doing. Metering lands next week.",
};

const linesFor = (story: Option.Option<StoryContextLine>) =>
  overlapBriefLines({
    home: sideIn("Product", "home-post"),
    other: sideIn("Billing", "other-post"),
    answer: { relation: "same", confidence: 0.95 },
    threshold: 0.9,
    story,
    people: { "member-ada": "Ada" },
  });

describe("overlapBriefLines", () => {
  it("names the story both conversations belong to and cites its permalink", () => {
    const { text, citations } = fitBrief(linesFor(Option.some(STORY)));

    expect(text).toContain(
      `Both conversations already belong to one story: ${STORY.text} (${STORY.url})`,
    );
    expect(citations).toStrictEqual([
      "https://app.test/c/home-post",
      "https://app.test/c/other-post",
      STORY.url,
    ]);
  });

  it("says nothing about a story when the conversations share none", () => {
    const lines = linesFor(Option.none());

    expect(Array.filter(lines, ({ text }) => text.includes("belong to one story"))).toStrictEqual(
      [],
    );
    expect(fitBrief(lines).citations).toStrictEqual([
      "https://app.test/c/home-post",
      "https://app.test/c/other-post",
    ]);
  });
});
