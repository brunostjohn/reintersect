import type { CallSummary, CallSummaryTopic } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { Array, HashSet, Option } from "effect";
import {
  matchTopic,
  matchTopicTitle,
  planTopics,
  topicAgreements,
} from "#circleChat/callTopics/match";

const liveIds = HashSet.make("post-live", "post-other");

const pointTopic = (title: string, text: string): CallSummaryTopic => ({
  title,
  purpose: "sync",
  items: [{ _tag: "point", text, details: [], cites: ["s1"] }],
});

describe("matchTopic", () => {
  it("picks the best confident hit among live conversations", () => {
    expect(
      matchTopic({
        index: 0,
        title: "Pricing page launch",
        liveIds,
        titled: [],
        hits: [
          { messageId: "topic-0", postId: "post-other", score: 0.82 },
          { messageId: "topic-0", postId: "post-live", score: 0.95 },
          { messageId: "topic-0", postId: "post-merged", score: 0.99 },
          { messageId: "topic-1", postId: "post-live", score: 0.97 },
        ],
      }),
    ).toEqual(Option.some("post-live"));
  });

  it("starts a conversation when nothing clears the bar", () => {
    expect(
      matchTopic({
        index: 0,
        title: "Pricing page launch",
        liveIds,
        titled: [],
        hits: [{ messageId: "topic-0", postId: "post-live", score: 0.6 }],
      }),
    ).toEqual(Option.none());
  });

  it("files a topic into the live conversation with its title before any search hit", () => {
    expect(
      matchTopic({
        index: 0,
        title: "Analytics Demo",
        liveIds,
        titled: [{ id: "post-analytics-demo", titleText: "Analytics Demo" }],
        hits: [{ messageId: "topic-0", postId: "post-live", score: 0.95 }],
      }),
    ).toEqual(Option.some("post-analytics-demo"));
  });
});

describe("matchTopicTitle", () => {
  const titled = [
    { id: "post-untitled", titleText: "" },
    { id: "post-launch-support-hours", titleText: "Launch Support Hours" },
    { id: "post-launch-support-hours-later", titleText: "launch support hours" },
  ];

  it("takes the first live conversation with the same title, ignoring case and spacing", () => {
    expect(matchTopicTitle("  launch support  HOURS ", titled)).toEqual(
      Option.some("post-launch-support-hours"),
    );
  });

  it("never files an untitled topic into an untitled conversation", () => {
    expect(matchTopicTitle(" ", titled)).toEqual(Option.none());
  });

  it("leaves a different title to search", () => {
    expect(matchTopicTitle("Launch Support Rota", titled)).toEqual(Option.none());
  });
});

describe("topicAgreements", () => {
  it("keeps only agreed items, addressed by transcript, topic and item", () => {
    const topic: CallSummaryTopic = {
      title: "Ship date",
      purpose: "decide",
      items: [
        { _tag: "point", text: "Copy is ready.", details: [], cites: ["s1"] },
        { _tag: "agreement", text: "Ship on Friday.", cites: ["s2"] },
      ],
    };

    expect(topicAgreements({ topic, index: 2, transcriptVersion: 1 })).toEqual([
      { itemId: "t1-2-1", statement: "Ship on Friday." },
    ]);
  });
});

describe("planTopics", () => {
  const summary: CallSummary = {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline: "Pricing page ships Friday",
    overview: { text: "The circle agreed the pricing page date.", cites: ["s1"] },
    purposes: ["decide"],
    counterpart: null,
    nextSteps: [],
    topics: [
      {
        title: "Pricing page launch",
        purpose: "decide",
        items: [{ _tag: "point", text: "Copy is ready.", details: [], cites: ["s1"] }],
      },
      {
        title: "Rollout plan",
        purpose: "sync",
        items: [{ _tag: "point", text: "Design partners go first.", details: [], cites: ["s2"] }],
      },
    ],
  };
  const hits = [
    { messageId: "topic-0", postId: "post-live", score: 0.95 },
    { messageId: "topic-1", postId: "post-other", score: 0.9 },
  ];

  it("files the lead topic into the call's own conversation, whatever the search found", () => {
    const plans = planTopics({
      summary,
      transcriptVersion: 0,
      hits,
      liveIds,
      titled: [],
      ownPostId: Option.some("post-call"),
    });

    expect(Array.map(plans, ({ match }) => match)).toEqual([
      Option.some("post-call"),
      Option.some("post-other"),
    ]);
  });

  it("matches every topic by search when the call has no live conversation", () => {
    const plans = planTopics({
      summary,
      transcriptVersion: 0,
      hits,
      liveIds,
      titled: [],
      ownPostId: Option.none(),
    });

    expect(Array.map(plans, ({ match }) => match)).toEqual([
      Option.some("post-live"),
      Option.some("post-other"),
    ]);
  });

  it("files a later meeting's topics into the conversations an earlier meeting started", () => {
    const plans = planTopics({
      summary: {
        ...summary,
        headline: "Planning the November launch and team off-site",
        topics: [
          pointTopic(
            "Enterprise Pricing",
            "The enterprise tier price is a step up from the old tier.",
          ),
          pointTopic("Public Launch Date", "The public launch moves to Wednesday, November 12."),
          pointTopic(
            "Vendor Contract",
            "Legal flagged the cancellation clause in the vendor contract.",
          ),
          pointTopic("Analytics Demo", "Schedule the dashboard demo for the week after launch."),
          pointTopic(
            "Launch Support Hours",
            "Extend support hours to 10PM eastern for launch week.",
          ),
        ],
      },
      transcriptVersion: 1,
      hits: [],
      liveIds: HashSet.empty(),
      titled: [
        { id: "post-enterprise-pricing", titleText: "Enterprise Pricing" },
        { id: "post-analytics-demo", titleText: "Analytics Demo" },
        { id: "post-launch-support-hours", titleText: "Launch Support Hours" },
      ],
      ownPostId: Option.some("post-meeting-2"),
    });

    expect(Array.map(plans, ({ title, match }) => ({ title, match }))).toEqual([
      { title: "Enterprise Pricing", match: Option.some("post-meeting-2") },
      { title: "Public Launch Date", match: Option.none() },
      { title: "Vendor Contract", match: Option.none() },
      { title: "Analytics Demo", match: Option.some("post-analytics-demo") },
      { title: "Launch Support Hours", match: Option.some("post-launch-support-hours") },
    ]);
  });
});
