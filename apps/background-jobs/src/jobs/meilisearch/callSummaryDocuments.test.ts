import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { buildCallSummaryDocuments } from "./callSummaryDocuments";
import { CALL_ROW } from "./callTranscriptFixtures";

const SUMMARY = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch timing",
  overview: { text: "We agreed the launch plan.", cites: ["s3", "s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    { owner: "m1", text: "Tag the release", due: "2026-09-25", cites: ["s2"] },
    { owner: "g1", text: "Send the launch doc", due: null, cites: ["s5"] },
    { owner: null, text: "Post the notes", due: null, cites: ["s4"] },
  ],
  topics: [
    {
      title: "Launch date",
      purpose: "decide",
      items: [
        {
          _tag: "point",
          text: "Review lands Thursday.",
          details: ["Legal reads it first."],
          cites: ["s1"],
        },
        { _tag: "agreement", text: "Ship on Friday.", cites: ["s0"] },
        {
          _tag: "question",
          text: "Who tells support?",
          askedBy: "g1",
          answer: null,
          cites: ["s12"],
        },
      ],
    },
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        { _tag: "agreement", text: "Keep the launch price.", cites: ["s6"] },
        {
          _tag: "question",
          text: "Is there a partner discount?",
          askedBy: null,
          answer: { text: "Ten percent for a year.", by: "g1" },
          cites: ["s7"],
        },
        { _tag: "figure", label: "Seats", value: "$18 a month", statedBy: "g1", cites: ["s8"] },
        { _tag: "claim", text: "Most teams renew.", statedBy: "g1", cites: ["s9"] },
        {
          _tag: "concern",
          text: "The contract renews on its own.",
          raisedBy: "m1",
          addressed: false,
          cites: ["s10"],
        },
        { _tag: "idea", text: "Offer a pilot.", by: "m1", backed: true, cites: ["s11"] },
        { _tag: "lesson", text: "Ask for pricing earlier.", tone: "change", cites: ["s13"] },
        { _tag: "update", text: "Legal review", owner: "m1", status: "doing", cites: ["s14"] },
        { _tag: "quote", text: "We can bill monthly.", by: "g1", cites: ["s15"] },
      ],
    },
  ],
};

const build = (summary: unknown) =>
  buildCallSummaryDocuments({
    call: { ...CALL_ROW, summary },
    createdAt: 1_790_000_000_000,
    speakerIds: new Set(["participant-ada"]),
    title: "Launch plan",
  });

describe("buildCallSummaryDocuments", () => {
  it("indexes each summary item as a Circle document at its first cited segment", () => {
    const [overview] = build(SUMMARY);

    expect(overview).toStrictEqual({
      id: "callsum_call-1_overview_0",
      orgId: "org-1",
      circleIds: ["circle-1"],
      kind: "summary",
      callId: "call-1",
      postId: "post-1",
      teamSlug: "launch",
      title: "Launch plan",
      text: "Launch timing\nWe agreed the launch plan.",
      createdAt: 1_790_000_000_000,
      speakerName: null,
      speakerMemberId: null,
      summaryKind: "overview",
      segmentSeq: 3,
      startMs: null,
      messageId: null,
    });
  });

  it("indexes every item under its kind with an index stable within that kind, naming people", () => {
    expect(
      build(SUMMARY).map(({ id, summaryKind, segmentSeq, text }) => ({
        id,
        summaryKind,
        segmentSeq,
        text,
      })),
    ).toStrictEqual([
      {
        id: "callsum_call-1_overview_0",
        summaryKind: "overview",
        segmentSeq: 3,
        text: "Launch timing\nWe agreed the launch plan.",
      },
      {
        id: "callsum_call-1_nextStep_0",
        summaryKind: "nextStep",
        segmentSeq: 2,
        text: "Ada Lovelace: Tag the release",
      },
      {
        id: "callsum_call-1_nextStep_1",
        summaryKind: "nextStep",
        segmentSeq: 5,
        text: "Sam: Send the launch doc",
      },
      {
        id: "callsum_call-1_nextStep_2",
        summaryKind: "nextStep",
        segmentSeq: 4,
        text: "Post the notes",
      },
      {
        id: "callsum_call-1_point_0",
        summaryKind: "point",
        segmentSeq: 1,
        text: "Review lands Thursday.\nLegal reads it first.",
      },
      {
        id: "callsum_call-1_agreement_0",
        summaryKind: "agreement",
        segmentSeq: 0,
        text: "Ship on Friday.",
      },
      {
        id: "callsum_call-1_question_0",
        summaryKind: "question",
        segmentSeq: 12,
        text: "Sam: Who tells support?",
      },
      {
        id: "callsum_call-1_agreement_1",
        summaryKind: "agreement",
        segmentSeq: 6,
        text: "Keep the launch price.",
      },
      {
        id: "callsum_call-1_question_1",
        summaryKind: "question",
        segmentSeq: 7,
        text: "Is there a partner discount?\nSam: Ten percent for a year.",
      },
      {
        id: "callsum_call-1_figure_0",
        summaryKind: "figure",
        segmentSeq: 8,
        text: "Sam: Seats: $18 a month",
      },
      {
        id: "callsum_call-1_claim_0",
        summaryKind: "claim",
        segmentSeq: 9,
        text: "Sam: Most teams renew.",
      },
      {
        id: "callsum_call-1_concern_0",
        summaryKind: "concern",
        segmentSeq: 10,
        text: "Ada Lovelace: The contract renews on its own.",
      },
      {
        id: "callsum_call-1_idea_0",
        summaryKind: "idea",
        segmentSeq: 11,
        text: "Ada Lovelace: Offer a pilot.",
      },
      {
        id: "callsum_call-1_lesson_0",
        summaryKind: "lesson",
        segmentSeq: 13,
        text: "Ask for pricing earlier.",
      },
      {
        id: "callsum_call-1_update_0",
        summaryKind: "update",
        segmentSeq: 14,
        text: "Ada Lovelace: Legal review",
      },
      {
        id: "callsum_call-1_quote_0",
        summaryKind: "quote",
        segmentSeq: 15,
        text: "Sam: We can bill monthly.",
      },
    ]);
  });

  it("indexes nothing for a call without a readable summary", () => {
    expect(build(null)).toStrictEqual([]);
    expect(build({ ...SUMMARY, schemaVersion: -1 })).toStrictEqual([]);
  });
});
