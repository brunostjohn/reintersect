import type { CallSummary } from "#schema/summary";
import type { ProbableParticipant, SummaryProbableContext } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_REINTERSECT_OWNER } from "#schema/summary";
import { CALL_SUMMARY_SCHEMA_VERSION } from "#versions";
import { summaryItemProbable, summaryProbableRefs } from "./probable";

const member = (id: string): ProbableParticipant => ({ id, kind: "member", voiceResolution: null });

const voice = (
  id: string,
  voiceResolution: ProbableParticipant["voiceResolution"] = "auto",
): ProbableParticipant => ({ id, kind: "voice", voiceResolution });

const sharedRoom: SummaryProbableContext = {
  handles: new Map([
    ["bruno", "m1"],
    ["room-voice-0", "m1"],
    ["room-voice-1", "g1"],
  ]),
  participants: [member("bruno"), voice("room-voice-0"), voice("room-voice-1", "confirmed")],
  segments: [
    { seq: 1, participantId: "bruno" },
    { seq: 2, participantId: "room-voice-0" },
    { seq: 3, participantId: "room-voice-1" },
  ],
};

const roomOnly: SummaryProbableContext = {
  handles: new Map([
    ["fabia", "m1"],
    ["room-voice-0", "m2"],
  ]),
  participants: [member("fabia"), voice("room-voice-0")],
  segments: [{ seq: 1, participantId: "fabia" }],
};

describe("summaryItemProbable", () => {
  it("is probable when every cited line of the handle came from a guessed voice", () => {
    expect(summaryItemProbable({ ...sharedRoom, handle: "m1", segmentSeqs: [2] })).toBe(true);
  });

  it("is not probable when the person's own device said a cited line", () => {
    expect(summaryItemProbable({ ...sharedRoom, handle: "m1", segmentSeqs: [1] })).toBe(false);
    expect(summaryItemProbable({ ...sharedRoom, handle: "m1", segmentSeqs: [1, 2] })).toBe(false);
  });

  it("falls back to every participant of the handle when none of the cited lines is theirs", () => {
    expect(summaryItemProbable({ ...roomOnly, handle: "m2", segmentSeqs: [1] })).toBe(true);
    expect(summaryItemProbable({ ...sharedRoom, handle: "m1", segmentSeqs: [3] })).toBe(false);
  });

  it("keeps a confirmed voice and an unknown handle certain", () => {
    expect(summaryItemProbable({ ...sharedRoom, handle: "g1", segmentSeqs: [3] })).toBe(false);
    expect(summaryItemProbable({ ...sharedRoom, handle: "g9", segmentSeqs: [3] })).toBe(false);
    expect(summaryItemProbable({ ...sharedRoom, handle: null, segmentSeqs: [2] })).toBe(false);
  });

  it("keeps a step the call gave Reintersect certain", () => {
    expect(
      summaryItemProbable({
        ...sharedRoom,
        handle: CALL_SUMMARY_REINTERSECT_OWNER,
        segmentSeqs: [2],
      }),
    ).toBe(false);
  });
});

describe("summaryProbableRefs", () => {
  const summary: CallSummary = {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline: "Launch",
    overview: { text: "The launch moved.", cites: ["s1"] },
    purposes: ["sync"],
    counterpart: null,
    nextSteps: [
      { text: "Send the deck", owner: "m1", due: null, cites: ["s2"] },
      { text: "Book the room", owner: "m1", due: null, cites: ["s1"] },
    ],
    topics: [
      {
        title: "Launch",
        purpose: "sync",
        items: [
          { _tag: "agreement", text: "Ship on Friday", cites: ["s2"] },
          { _tag: "quote", text: "We ship Friday", by: "m1", cites: ["s2"] },
          {
            _tag: "question",
            text: "Who books the room?",
            askedBy: "g1",
            answer: { text: "Bruno does", by: "m1" },
            cites: ["s2", "s3"],
          },
        ],
      },
    ],
  };

  it("lists the next steps and items whose credited person is a guessed voice", () => {
    expect(summaryProbableRefs({ ...sharedRoom, summary })).toStrictEqual(["n0", "t0.i1", "t0.i2"]);
  });
});
