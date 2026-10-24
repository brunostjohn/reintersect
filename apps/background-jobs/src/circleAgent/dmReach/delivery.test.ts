import type { DirectMessagePair } from "#services/reintersectSearch/types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { circleAgentSourceKey, claimTurn, recordActionStarted } from "#circleAgent/turnState";
import { resolveReplyDelivery } from "./delivery.ts";
import { recordDmReads } from "./ledger.ts";
import { ReplyDelivery } from "./types.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const WITH_FABIA: DirectMessagePair = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID];

const WITH_AUSTIN: DirectMessagePair = [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID];

const claimDmTurn = claimTurn({
  sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "dm-delivery-reply" }),
  organizationId: REINTERSECT_ORG_ID,
  postId: testPostId(0),
  sourceReplyId: "dm-delivery-reply",
  threadRootId: null,
  triggeredByMemberId: BRUNO_MEMBER_ID,
  trigger: "explicit",
});

const deliveryAfterReading = (pairs: ReadonlyArray<DirectMessagePair>) =>
  Effect.gen(function* () {
    const turn = yield* claimDmTurn;

    yield* recordDmReads({ turnId: turn.id, toolName: "ReadMyDirectMessages", pairs });

    return yield* resolveReplyDelivery({
      turnId: turn.id,
      circleId: ALL_HANDS_TEAM_ID,
      askerMemberId: BRUNO_MEMBER_ID,
    });
  });

const updateTeamMember = (id: string, data: { joinedAt?: null; disabled?: boolean }) =>
  Effect.flatMap(PrismaService, (db) => db.teamMember.update({ where: { id }, data }));

describe("resolveReplyDelivery", () => {
  it.effect(
    "posts publicly when the turn read no direct messages, even after other reads",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;

        yield* recordActionStarted({
          turnId: turn.id,
          kind: "connection",
          effect: "read",
          toolkit: "linear",
          toolName: "LINEAR_LIST_ISSUES",
        });

        expect(
          yield* resolveReplyDelivery({
            turnId: turn.id,
            circleId: ALL_HANDS_TEAM_ID,
            askerMemberId: BRUNO_MEMBER_ID,
          }),
        ).toStrictEqual(ReplyDelivery.Public());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts publicly when everyone in the conversations read has joined the circle",
    () =>
      Effect.gen(function* () {
        expect(yield* deliveryAfterReading([WITH_FABIA, WITH_AUSTIN])).toStrictEqual(
          ReplyDelivery.Public(),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "goes private when a conversation partner only peeks at the circle",
    () =>
      Effect.gen(function* () {
        yield* updateTeamMember(ALL_HANDS_MEMBER_TEAM_MEMBER_ID, { joinedAt: null });

        expect(yield* deliveryAfterReading([WITH_FABIA, WITH_AUSTIN])).toStrictEqual(
          ReplyDelivery.Private({ outsideMemberIds: [FABIA_MEMBER_ID] }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "goes private when a conversation partner isn't in the circle at all",
    () =>
      Effect.gen(function* () {
        expect(
          yield* deliveryAfterReading([WITH_FABIA, [BRUNO_MEMBER_ID, BRUNO_RE_MEMBER_ID]]),
        ).toStrictEqual(ReplyDelivery.Private({ outsideMemberIds: [BRUNO_RE_MEMBER_ID] }));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "goes private when a conversation partner is deactivated or was removed from the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });
        yield* updateTeamMember(ALL_HANDS_MEMBER_TEAM_MEMBER_ID, { disabled: true });

        const delivery = yield* deliveryAfterReading([WITH_FABIA, WITH_AUSTIN]);

        expect(ReplyDelivery.$is("Private")(delivery)).toBe(true);
        expect(
          ReplyDelivery.$is("Private")(delivery) ? [...delivery.outsideMemberIds].sort() : [],
        ).toEqual([AUSTIN_MEMBER_ID, FABIA_MEMBER_ID].sort());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "goes private when the asker only peeks at the circle",
    () =>
      Effect.gen(function* () {
        yield* updateTeamMember(ALL_HANDS_OWNER_TEAM_MEMBER_ID, { joinedAt: null });

        expect(yield* deliveryAfterReading([WITH_FABIA])).toStrictEqual(
          ReplyDelivery.Private({ outsideMemberIds: [BRUNO_MEMBER_ID] }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "never treats a peeking partner as joined because another partner has joined",
    () =>
      Effect.gen(function* () {
        yield* updateTeamMember(ALL_HANDS_ADMIN_TEAM_MEMBER_ID, { joinedAt: null });

        expect(yield* deliveryAfterReading([WITH_FABIA, WITH_AUSTIN])).toStrictEqual(
          ReplyDelivery.Private({ outsideMemberIds: [AUSTIN_MEMBER_ID] }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
