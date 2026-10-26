import type { ActivityMemberSignal } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { recordActivityMemberSignals } from "./recordSignals";
import { markActivityUnavailable, settleActivityRequests } from "./settleRows";

const SUBJECT_KEY = `conversation:${ALL_HANDS_DISCUSSION_POST_ID}`;

const T0 = 1_760_000_000_000;

const waiting = (memberId: string): ActivityMemberSignal => ({
  kind: "conversation-waiting-on-you",
  memberId,
  subject: { kind: "conversation", id: ALL_HANDS_DISCUSSION_POST_ID },
  occurrenceKey: `status:change-1:${memberId}`,
  position: null,
  actorId: null,
  occurredAt: T0,
  readThroughKey: null,
  repliedThroughKey: null,
  readAt: null,
  repliedAt: null,
  watching: false,
  reason: "waitingOnYou",
  tier: "needsYou",
  verb: "answer",
  target: null,
  request: { identity: `status:change-1:${memberId}`, mode: "conversational" },
});

const CONTEXT = {
  circleId: ALL_HANDS_TEAM_ID,
  cardId: null,
  title: null,
  titleByMachine: false,
  agentKind: null,
};

const seed = recordActivityMemberSignals(
  Array.map([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], (memberId) => ({
    signal: waiting(memberId),
    context: CONTEXT,
    deleteKeys: [],
  })),
);

const itemOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: { memberId_subjectKey: { memberId, subjectKey: SUBJECT_KEY } },
      select: { hasOpenRequest: true, tier: true, unread: true, unavailableAt: true },
    }),
  );

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), FlagOn)));

describe("activity settlement helpers", () => {
  it.effect(
    "settles a reason for members no longer waiting without reading their rows",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* seed;
          yield* settleActivityRequests({
            subjectKeys: [SUBJECT_KEY],
            settles: ({ reason }, row) =>
              reason === "waitingOnYou" && row.memberId !== FABIA_MEMBER_ID,
          });

          expect(yield* itemOf(BRUNO_MEMBER_ID)).toMatchObject({
            hasOpenRequest: false,
            tier: "worthKnowing",
            unread: true,
          });
          expect(yield* itemOf(FABIA_MEMBER_ID)).toMatchObject({
            hasOpenRequest: true,
            tier: "needsYou",
          });

          const db = yield* PrismaService;
          const records = yield* db.activityRequestRecord.findMany({
            select: { memberId: true, requestIdentity: true, kind: true },
          });

          expect(records).toEqual([
            {
              memberId: BRUNO_MEMBER_ID,
              requestIdentity: `status:change-1:${BRUNO_MEMBER_ID}`,
              kind: "settled",
            },
          ]);

          const replay = yield* recordActivityMemberSignals([
            { signal: waiting(BRUNO_MEMBER_ID), context: CONTEXT, deleteKeys: [] },
          ]);

          expect(Array.map(replay, ({ outcome, request }) => ({ outcome, request }))).toEqual([
            { outcome: "replayed", request: "none" },
          ]);
          expect(yield* itemOf(BRUNO_MEMBER_ID)).toMatchObject({ hasOpenRequest: false });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "marks a revoked member's circle rows unavailable and clears their requests",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* seed;
          yield* markActivityUnavailable({
            memberId: BRUNO_MEMBER_ID,
            circleId: ALL_HANDS_TEAM_ID,
            at: T0 + 10,
          });

          expect(yield* itemOf(BRUNO_MEMBER_ID)).toMatchObject({
            hasOpenRequest: false,
            unavailableAt: new Date(T0 + 10),
          });
          expect(yield* itemOf(FABIA_MEMBER_ID)).toMatchObject({
            hasOpenRequest: true,
            unavailableAt: null,
          });
        }),
      ),
    { timeout: 60_000 },
  );
});
