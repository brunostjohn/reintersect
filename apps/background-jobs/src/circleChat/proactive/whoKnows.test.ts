import type { CallEvidence } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database";
import { Array, Option } from "effect";
import { searchLeads } from "./whoKnows.ts";

const spokenBy = (memberId: string, speakerProbable: boolean): CallEvidence => ({
  callId: "call-1",
  segmentId: `callturn_call-1_${memberId}`,
  postId: "call-post",
  title: "Weekly sync",
  text: "We moved the export job to the new queue last Tuesday.",
  speakerName: Option.some(memberId),
  speakerProbable,
  speakerMemberId: Option.some(memberId),
  permalink: "https://reintersect.test/call-1",
  score: 0.8,
});

describe("searchLeads", () => {
  it("leads with a call speaker only when the voice was named for sure", () => {
    const leads = searchLeads({
      decisions: [],
      conversations: [],
      calls: [spokenBy(FABIA_MEMBER_ID, false), spokenBy(AUSTIN_MEMBER_ID, true)],
    });

    expect(Array.map(leads, ({ memberId }) => memberId)).toEqual([FABIA_MEMBER_ID]);
  });
});
