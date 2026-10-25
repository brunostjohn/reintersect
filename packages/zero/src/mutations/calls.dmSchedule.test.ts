import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { callDmScheduleClientMutators } from "#mutations/calls.dmSchedule";

const DAY_MS = 86_400_000;

const scheduleArgs = (callId: string) => ({
  callId,
  partnerMemberId: FABIA_MEMBER_ID,
  callerParticipantId: createId(),
  partnerParticipantId: createId(),
  messageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
  scheduledFor: Date.now() + DAY_MS,
  durationMinutes: 30,
  timeZone: "Europe/Dublin",
});

describe("[zero.client] calls.scheduleDm caller checks", () => {
  it.effect(
    "refuses a caller who is no longer an active member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const result = yield* runMutator(callDmScheduleClientMutators.scheduleDm, {
          args: scheduleArgs(callId),
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.call.findUnique({ where: { id: callId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a call id that belongs to someone else's call instead of reporting it",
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
            createdById: FABIA_MEMBER_ID,
            status: "scheduled",
            shareToken: `${callId}-share`,
            roomName: `call_${callId}`,
          },
        });

        const result = yield* runMutator(callDmScheduleClientMutators.scheduleDm, {
          args: scheduleArgs(callId),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "That call id is already taken",
              argumentName: "callId",
            }),
          ),
        );
        expect(yield* db.memberChatMessage.count({ where: { callId } })).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
