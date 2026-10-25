import type { VoiceMemoSummary } from "@reintersect/voice";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Option } from "effect";
import { mainTopic, memoTopicQueries, planMemoTopics } from "#circleChat/callTopics/memoMatch";

const SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Launch and hiring",
  gist: "Launch moves to May, and we open the design role.",
  topics: [
    { title: "Launch date", summary: "The launch moves to May.", segmentSeqs: [0, 1] },
    { title: "Design hire", summary: "Open the senior design role.", segmentSeqs: [2, 3] },
    { title: "Offsite", summary: "Offsite in Lisbon.", segmentSeqs: [4] },
  ],
  items: [
    {
      kind: "agreement",
      text: "Launch in May",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 1,
    },
    {
      kind: "agreement",
      text: "Hire a senior designer",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 3,
    },
    {
      kind: "agreement",
      text: "Keep Fridays meeting free",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 9,
    },
    {
      kind: "action",
      text: "Book the venue",
      speaker: 0,
      owner: 0,
      addressee: null,
      segmentSeq: 4,
    },
  ],
};

const hit = (topic: number, postId: string, score: number) => ({
  messageId: `topic-${topic}`,
  postId,
  score,
});

describe("memoTopicQueries", () => {
  it("searches by each topic's title and summary", () => {
    expect(memoTopicQueries(SUMMARY)[1]).toEqual({
      messageId: "topic-1",
      text: "Design hire\nOpen the senior design role.",
    });
  });
});

describe("mainTopic", () => {
  it("is the topic that best matches the conversation the memo was filed in", () => {
    expect(
      mainTopic({
        hits: [hit(0, "post-launch", 0.4), hit(2, "post-filed", 0.5), hit(1, "post-filed", 0.7)],
        filedPostId: Option.some("post-filed"),
        topicCount: 3,
      }),
    ).toEqual(Option.some({ index: 1, matched: true }));
  });

  it("keeps the lead topic in a filed conversation no topic matched, and says so", () => {
    expect(
      mainTopic({
        hits: [hit(1, "post-other", 0.9)],
        filedPostId: Option.some("post-filed"),
        topicCount: 3,
      }),
    ).toEqual(Option.some({ index: 0, matched: false }));
  });

  it("has no main topic for a memo that is not in a conversation", () => {
    expect(mainTopic({ hits: [], filedPostId: Option.none(), topicCount: 3 })).toEqual(
      Option.none(),
    );
  });
});

describe("planMemoTopics", () => {
  it("fans out the other topics and keeps the filed conversation's agreements home", () => {
    const plan = planMemoTopics({
      summary: SUMMARY,
      transcriptRevision: 1,
      hits: [hit(0, "post-filed", 0.9), hit(1, "post-hiring", 0.85)],
      liveIds: HashSet.fromIterable(["post-filed", "post-hiring"]),
      titled: [],
      filedPostId: Option.some("post-filed"),
    });

    expect(
      Array.map(plan.fanOut, ({ index, match, agreements }) => ({ index, match, agreements })),
    ).toEqual([
      {
        index: 1,
        match: Option.some("post-hiring"),
        agreements: [{ itemId: "r1-1", statement: "Hire a senior designer" }],
      },
      { index: 2, match: Option.none(), agreements: [] },
    ]);
    expect(plan.ownAgreements).toEqual([
      { itemId: "r1-0", statement: "Launch in May" },
      { itemId: "r1-2", statement: "Keep Fridays meeting free" },
    ]);
  });

  it("skips a topic that matches the memo's own conversation", () => {
    const plan = planMemoTopics({
      summary: SUMMARY,
      transcriptRevision: 1,
      hits: [hit(0, "post-filed", 0.9), hit(2, "post-filed", 0.85)],
      liveIds: HashSet.fromIterable(["post-filed"]),
      titled: [],
      filedPostId: Option.some("post-filed"),
    });

    expect(Array.map(plan.fanOut, ({ index }) => index)).toEqual([1]);
  });

  it("fans out every topic and keeps no agreements home for an unfiled memo", () => {
    const plan = planMemoTopics({
      summary: SUMMARY,
      transcriptRevision: 1,
      hits: [],
      liveIds: HashSet.empty(),
      titled: [],
      filedPostId: Option.none(),
    });

    expect(Array.map(plan.fanOut, ({ index }) => index)).toEqual([0, 1, 2]);
    expect(plan.main).toEqual(Option.none());
    expect(plan.ownAgreements).toEqual([]);
  });

  it("files a topic into the conversation an earlier memo started for it", () => {
    const plan = planMemoTopics({
      summary: {
        ...SUMMARY,
        topics: [
          {
            title: "Harbor Street office move",
            summary: "Movers arrive January 14 and the new lease starts February 1.",
            segmentSeqs: [0],
          },
          {
            title: "Senior designer hiring",
            summary: "The senior designer role should open next week.",
            segmentSeqs: [1],
          },
        ],
        items: [],
      },
      transcriptRevision: 1,
      hits: [hit(0, "post-filed", 0.9)],
      liveIds: HashSet.fromIterable(["post-filed"]),
      titled: [{ id: "post-senior-designer-hiring", titleText: "Senior designer hiring" }],
      filedPostId: Option.some("post-filed"),
    });

    expect(Array.map(plan.fanOut, ({ index, match }) => ({ index, match }))).toEqual([
      { index: 1, match: Option.some("post-senior-designer-hiring") },
    ]);
  });

  it("keeps a topic home when the memo's own conversation has its title", () => {
    const plan = planMemoTopics({
      summary: SUMMARY,
      transcriptRevision: 1,
      hits: [hit(0, "post-filed", 0.9)],
      liveIds: HashSet.fromIterable(["post-filed"]),
      titled: [{ id: "post-filed", titleText: "Offsite" }],
      filedPostId: Option.some("post-filed"),
    });

    expect(Array.map(plan.fanOut, ({ index }) => index)).toEqual([1]);
  });
});
