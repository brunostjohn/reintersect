import type { EvidenceSource } from "#stories/write/evidence/types";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { callSourceKey, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { callUnits } from "#stories/units/call";
import { loadCallEvidence } from "#stories/write/evidence/calls";
import { loadCallSegmentDrafts } from "#stories/write/readCallFacts";
import { callSummary, SUMMARY_AT } from "./testFixtures.ts";

const CALL_ID = "room-meeting";

const seedRoomMeeting = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedCall({ callId: CALL_ID, transcriptVersion: 1 });

  const voice = yield* db.callParticipant.create({
    data: {
      callId: CALL_ID,
      kind: "voice",
      identity: `voice:${CALL_ID}-member:0`,
      deviceParticipantId: `${CALL_ID}-member`,
      voiceIndex: 0,
      voiceResolution: "auto",
      memberId: FABIA_MEMBER_ID,
    },
    select: { id: true },
  });
  const session = yield* seedListenSession({ callId: CALL_ID, startedAt: SUMMARY_AT });

  yield* seedSegments({
    callId: CALL_ID,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: voice.id,
    trackSid: "TR_room",
    lines: [{ startMs: 1000, endMs: 4000, text: "Friday works for the launch." }],
  });
  yield* db.call.update({
    where: { id: CALL_ID },
    data: {
      origin: "room",
      summaryTranscriptVersion: 1,
      summaryAt: SUMMARY_AT,
      summary: callSummary({
        handles: { m1: [voice.id] },
        topics: [
          {
            title: "Launch date",
            purpose: "decide",
            items: [
              {
                _tag: "claim",
                text: "Friday works for the launch.",
                statedBy: "m1",
                cites: ["s0"],
              },
            ],
          },
        ],
      }),
    },
  });

  const fabia = yield* db.member.findUniqueOrThrow({
    where: { id: FABIA_MEMBER_ID },
    select: { user: { select: { name: true, firstName: true, lastName: true } } },
  });

  return userDisplayName(fabia.user);
});

const SOURCE: EvidenceSource = {
  storyId: "story-room",
  kind: "call",
  sourceKey: callSourceKey(CALL_ID),
  state: "active",
  gateKey: STORY_UNGATED_KEY,
  postId: null,
  callId: CALL_ID,
  decisionId: null,
  agentConversationId: null,
  codingSessionId: null,
  dmFirstMessageId: null,
  createdAt: new Date(0),
  stateChangedAt: null,
  gate: null,
};

describe("room meetings in stories", () => {
  it.effect("credits a guessed voice as probable in the call unit and keeps its member", () =>
    Effect.gen(function* () {
      const fabia = yield* seedRoomMeeting;

      const [unit] = yield* callUnits({ organizationId: REINTERSECT_ORG_ID, ids: [CALL_ID] });

      expect(unit?.text).toContain(`${fabia} (probably): Friday works for the launch.`);
      expect(unit?.draft.participantIds).toEqual(
        expect.arrayContaining([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]),
      );
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("cites a guessed voice's segment with its probable credit and person", () =>
    Effect.gen(function* () {
      const fabia = yield* seedRoomMeeting;

      const drafts = yield* loadCallEvidence({
        organizationId: REINTERSECT_ORG_ID,
        sources: [SOURCE],
        since: Option.none(),
      });
      const topic = Array.findFirst(drafts, ({ id }) => id.endsWith(":topic:0"));

      expect(drafts).toHaveLength(2);
      expect(Option.map(topic, ({ excerpt }) => excerpt)).toStrictEqual(
        Option.some(`Launch date. ${fabia} (probably): Friday works for the launch.`),
      );
      expect(
        Option.map(topic, ({ speakers }) =>
          Array.map(speakers ?? [], ({ name, credit }) => ({ name, credit })),
        ),
      ).toStrictEqual(Option.some([{ name: fabia, credit: "probable" }]));
      expect(
        Option.map(topic, ({ provenance }) =>
          provenance.kind === "resource" ? provenance.part.author : null,
        ),
      ).toStrictEqual(Option.some(m.calls_recap_voice_probably({ name: fabia })));
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("gives a read call segment the speaker's probable credit", () =>
    Effect.gen(function* () {
      const fabia = yield* seedRoomMeeting;

      const drafts = yield* loadCallSegmentDrafts({
        organizationId: REINTERSECT_ORG_ID,
        callId: CALL_ID,
        seqs: [0],
        gate: null,
      });

      expect(
        Array.map(Array.fromIterable(HashMap.values(drafts)), ({ speakers }) =>
          Array.map(speakers ?? [], ({ name, credit }) => ({ name, credit })),
        ),
      ).toStrictEqual([[{ name: fabia, credit: "probable" }]]);
    }).pipe(Effect.provide(CallTestLayer)),
  );
});
