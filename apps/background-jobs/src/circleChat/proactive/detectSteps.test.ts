import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { CallEvidence } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Option } from "effect";
import { pickScene } from "./detectSteps.ts";
import { SceneCandidate, StuckEvidence } from "./types.ts";

const SEGMENT: CallEvidence = {
  callId: "call-1",
  segmentId: "callturn_call-1_2",
  postId: "call-post",
  title: "Weekly sync",
  text: "We moved it last week.",
  speakerName: Option.none(),
  speakerProbable: false,
  speakerMemberId: Option.none(),
  permalink: "https://reintersect.test/call-1",
  score: 0.7,
};

const TRIAGE = SceneCandidate.triage({
  strength: 1,
  messageId: "message-1",
  authorMemberId: Option.none(),
});

const STUCK = SceneCandidate.stuck({
  strength: 0.95,
  stuck: StuckEvidence.Agreed({ sinceMs: 0, messageId: Option.none(), statement: Option.none() }),
});

const FOLLOW_UP = SceneCandidate.follow_up({ strength: 0.9, noteId: "note-1", text: "Check in" });

const CALL_RECALL = SceneCandidate.call_recall({ strength: 0.7, segment: SEGMENT });

const scenesOf = (picked: Option.Option<SceneCandidate>) => Option.map(picked, ({ _tag }) => _tag);

describe("pickScene", () => {
  it("picks exactly one scene, the one with the strongest evidence", () => {
    expect(
      scenesOf(
        pickScene({
          scenes: [CALL_RECALL, TRIAGE, FOLLOW_UP],
          level: "medium",
          quietKinds: HashSet.empty(),
        }),
      ),
    ).toEqual(Option.some("triage"));
  });

  it("skips scenes the level doesn't open and kinds calibration has quieted", () => {
    expect(
      scenesOf(
        pickScene({ scenes: [STUCK, FOLLOW_UP], level: "low", quietKinds: HashSet.empty() }),
      ),
    ).toEqual(Option.some("follow_up"));
    expect(
      scenesOf(
        pickScene({ scenes: [STUCK, FOLLOW_UP], level: "medium", quietKinds: HashSet.empty() }),
      ),
    ).toEqual(Option.some("stuck"));
    expect(
      scenesOf(
        pickScene({
          scenes: [TRIAGE, CALL_RECALL],
          level: "high",
          quietKinds: HashSet.fromIterable<ProactiveCase>(["triage"]),
        }),
      ),
    ).toEqual(Option.some("call_recall"));
  });

  it("picks nothing when every scene is closed or quiet", () => {
    expect(
      pickScene({
        scenes: Array.make(STUCK, TRIAGE),
        level: "low",
        quietKinds: HashSet.fromIterable<ProactiveCase>(["triage"]),
      }),
    ).toEqual(Option.none());
    expect(pickScene({ scenes: [], level: "high", quietKinds: HashSet.empty() })).toEqual(
      Option.none(),
    );
  });
});
