import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Option, TestClock } from "effect";
import {
  CHANGE,
  captured,
  checkRow,
  dueCheck,
  FRIDAY,
  inWorker,
  MINUTE,
  MONDAY,
  movedTo,
  NOW,
  notices,
  promiseRow,
  revisions,
  SAID_AT,
  say,
  startScript,
  verdict,
} from "./checkRunTestFixtures.ts";
import { promiseSourceKey, writePromises } from "./write.ts";

const CALL_ID = "call-promise";

const CALL_STARTED_AT = new Date(SAID_AT - 30 * MINUTE);

const seedCallPromise = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      id: CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      dmMemberAId: BRUNO_MEMBER_ID,
      dmMemberBId: FABIA_MEMBER_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${CALL_ID}-share`,
      roomName: `call_${CALL_ID}`,
      startedAt: CALL_STARTED_AT,
      endedAt: new Date(CALL_STARTED_AT.getTime() + 10 * MINUTE),
      transcriptVersion: 1,
      participants: {
        create: [
          {
            id: `${CALL_ID}-bruno`,
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
          },
          {
            id: `${CALL_ID}-fabia`,
            kind: "member",
            identity: `member:${FABIA_MEMBER_ID}`,
            memberId: FABIA_MEMBER_ID,
          },
        ],
      },
    },
  });

  const session = yield* db.callListenSession.create({
    data: {
      callId: CALL_ID,
      runId: `${CALL_ID}-run`,
      startedAt: CALL_STARTED_AT,
      endedAt: null,
      pausedMs: 0,
    },
  });

  yield* db.callTranscriptSegment.createMany({
    data: [
      {
        callId: CALL_ID,
        listenSessionId: session.id,
        transcriptVersion: 1,
        participantId: `${CALL_ID}-bruno`,
        trackSid: "TR_bruno",
        seq: 0,
        startMs: 60_000,
        endMs: 64_000,
        text: "Can you send me the venue shortlist after this?",
        wordCount: 9,
      },
      {
        callId: CALL_ID,
        listenSessionId: session.id,
        transcriptVersion: 1,
        participantId: `${CALL_ID}-fabia`,
        trackSid: "TR_fabia",
        seq: 1,
        startMs: 66_000,
        endMs: 70_000,
        text: "Yes, I'll send you the venue shortlist by Friday",
        wordCount: 9,
      },
    ],
  });

  const [created] = yield* writePromises([
    {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: FABIA_MEMBER_ID,
      counterpartMemberIds: [BRUNO_MEMBER_ID],
      text: "Send Bruno the venue shortlist",
      dueAt: Option.some(FRIDAY),
      source: "call",
      sourceKey: promiseSourceKey("call", `${CALL_ID}:1`, 0),
      dmMessageId: null,
      chatMessageId: null,
      callId: CALL_ID,
      teamId: null,
      postId: null,
      pairMemberAId: BRUNO_MEMBER_ID,
      pairMemberBId: FABIA_MEMBER_ID,
      confidence: 0.9,
      probable: false,
      taskLogId: null,
    },
  ]);

  return created?.id ?? "";
});

describe("a promise made on a call", () => {
  it.effect(
    "is read from its transcript turns and the DM since, and moves onto the DM line that re-dated it",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedCallPromise;
        const { check, prompts } = yield* startScript;

        yield* say(CHANGE);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [movedTo(CHANGE)]));

        const [prompt] = yield* prompts;

        expect(prompt).toContain("a call, followed by what was written after it");
        expect(prompt).toContain("[call-promise:0]");
        expect(prompt).toContain("PROMISE [call-promise:1]");
        expect(prompt).toContain("Yes, I'll send you the venue shortlist by Friday");
        expect(prompt).toContain("[dm-change]");
        expect(prompt).toContain("in message call-promise:1");
        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          dueAt: MONDAY,
          source: "dm",
          sourceKey: "dm:dm-change:0",
          dmMessageId: CHANGE.id,
          movedFromDueAt: FRIDAY,
          movedAt: new Date(NOW),
        });
        expect(yield* revisions(promiseId)).toStrictEqual([
          { kind: "revised", changeKey: "dm:dm-change", byMemberId: FABIA_MEMBER_ID },
        ]);
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "moved",
          evidenceKey: "dm:dm-change",
          messageCount: 3,
          readThroughAt: new Date(SAID_AT + CHANGE.minute * MINUTE),
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({
            source: "call",
            verdict: "moved",
            outcome: "applied",
            messages: 3,
          }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "stands, with its turn marked, when nothing was written after the call",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedCallPromise;
        const { check, prompts } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [verdict()]));

        const [prompt] = yield* prompts;

        expect(prompt).toContain("PROMISE [call-promise:1]");
        expect(prompt).not.toContain("[dm-");
        expect(yield* notices).toHaveLength(1);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          dueAt: FRIDAY,
          source: "call",
          sourceKey: "call:call-promise:1:0",
        });
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "stands",
          messageCount: 2,
          readThroughAt: new Date(CALL_STARTED_AT.getTime() + 66_000),
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});
