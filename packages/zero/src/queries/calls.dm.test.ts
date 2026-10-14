import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { callRecapQueries } from "#queries/callRecap";
import { callQueries, sortedCallPair } from "#queries/calls";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

interface SeedDmCallOptions {
  readonly status: "scheduled" | "live" | "ended" | "cancelled";
  readonly ringOutcome?: "answered" | "declined" | "missed";
}

const seedDmCall = Effect.fn("test.seedDmCall")(function* ({
  status,
  ringOutcome,
}: SeedDmCallOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      ...sortedCallPair(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
      ringOutcome,
      createdById: BRUNO_MEMBER_ID,
      status,
      shareToken: id,
      roomName: `call_${id}`,
    },
  });

  return id;
});

describe("calls.byId for a DM call", () => {
  it.effect(
    "shows the call to both people and to nobody else",
    Effect.fn(
      function* () {
        const callId = yield* seedDmCall({ status: "live" });
        const read = (ctx: typeof brunoCtx) =>
          runZQL(callQueries.byId.fn({ args: { callId }, ctx }));

        expect((yield* read(brunoCtx))?.id).toBe(callId);
        expect((yield* read(fabiaCtx))?.id).toBe(callId);
        expect(yield* read(austinCtx)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.dmReference", () => {
  it.effect(
    "reads the call for both people of the pair and for nobody else",
    Effect.fn(
      function* () {
        const callId = yield* seedDmCall({ status: "ended", ringOutcome: "answered" });
        const read = (ctx: typeof brunoCtx) =>
          runZQL(callQueries.dmReference.fn({ args: { callId }, ctx }));

        expect(yield* read(brunoCtx)).toMatchObject({
          id: callId,
          ...sortedCallPair(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
        });
        expect((yield* read(fabiaCtx))?.id).toBe(callId);
        expect(yield* read(austinCtx)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does not read a circle call, even for a member of its circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();

        yield* db.call.create({
          data: {
            id: callId,
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            createdById: BRUNO_MEMBER_ID,
            status: "ended",
            shareToken: callId,
            roomName: `call_${callId}`,
          },
        });

        expect(
          yield* runZQL(callQueries.dmReference.fn({ args: { callId }, ctx: brunoCtx })),
        ).toBeUndefined();
        expect(
          (yield* runZQL(callQueries.reference.fn({ args: { callId }, ctx: brunoCtx })))?.id,
        ).toBe(callId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.ringingForMe", () => {
  it.effect(
    "rings the callee only while the ring is unresolved and the call is open",
    Effect.fn(
      function* () {
        const ringingId = yield* seedDmCall({ status: "scheduled" });
        yield* seedDmCall({ status: "live", ringOutcome: "answered" });
        yield* seedDmCall({ status: "ended", ringOutcome: "missed" });

        const forCallee = yield* runZQL(callQueries.ringingForMe.fn({ args: {}, ctx: fabiaCtx }));
        const forCaller = yield* runZQL(callQueries.ringingForMe.fn({ args: {}, ctx: brunoCtx }));
        const forOutsider = yield* runZQL(
          callQueries.ringingForMe.fn({ args: {}, ctx: austinCtx }),
        );

        expect(forCallee.map(({ id }) => id)).toStrictEqual([ringingId]);
        expect(forCallee[0]?.createdBy?.id).toBe(BRUNO_MEMBER_ID);
        expect(forCaller).toStrictEqual([]);
        expect(forOutsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.dmOpen", () => {
  it.effect(
    "finds the pair's open call from either side",
    Effect.fn(
      function* () {
        yield* seedDmCall({ status: "ended", ringOutcome: "answered" });
        const openId = yield* seedDmCall({ status: "live", ringOutcome: "answered" });

        const fromBruno = yield* runZQL(
          callQueries.dmOpen.fn({ args: { partnerMemberId: FABIA_MEMBER_ID }, ctx: brunoCtx }),
        );
        const fromFabia = yield* runZQL(
          callQueries.dmOpen.fn({ args: { partnerMemberId: BRUNO_MEMBER_ID }, ctx: fabiaCtx }),
        );
        const fromAustin = yield* runZQL(
          callQueries.dmOpen.fn({ args: { partnerMemberId: FABIA_MEMBER_ID }, ctx: austinCtx }),
        );

        expect(fromBruno?.id).toBe(openId);
        expect(fromFabia?.id).toBe(openId);
        expect(fromAustin).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("callRecap queries for a DM call", () => {
  it.effect(
    "serve the pair with a null team and refuse an outsider",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = yield* seedDmCall({ status: "ended", ringOutcome: "answered" });
        const participantId = createId();
        const listenSessionId = createId();

        yield* db.callParticipant.create({
          data: {
            id: participantId,
            callId,
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
          },
        });
        yield* db.callListenSession.create({
          data: { id: listenSessionId, callId, runId: createId(), startedAt: new Date() },
        });
        yield* db.callTranscriptSegment.create({
          data: {
            callId,
            transcriptVersion: 1,
            seq: 0,
            participantId,
            listenSessionId,
            trackSid: "TR_1",
            startMs: 0,
            endMs: 1000,
            text: "Shall we ship it on Friday?",
            wordCount: 6,
          },
        });

        const read = (ctx: typeof brunoCtx) =>
          runZQL(
            callRecapQueries.transcriptSegment.fn({
              args: { callId, teamId: null, transcriptVersion: 1, seq: 0 },
              ctx,
            }),
          );

        expect((yield* read(fabiaCtx))?.text).toBe("Shall we ship it on Friday?");
        expect(yield* read(austinCtx)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
