import type { StatusChangeNotificationRequest } from "#notifications/circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Duration, Effect, Layer, Option, TestClock } from "effect";
import { fileImportedConversation } from "#chatImport/chat/conversations";
import {
  archiveSeed,
  CHAT_IMPORT_ID,
  ChatImportTestLayer,
  MEMBER_PERSON,
  runCircleToEnd,
  seedChatImport,
} from "#chatImport/chat/testFixtures";
import { settleImportedCard } from "#chatImport/structure/cards";
import { circleScope } from "#circleChat/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";

const TEAM_ID = ALL_HANDS_TEAM_ID;

const CIRCLE = circleScope({
  teamId: TEAM_ID,
  organizationId: REINTERSECT_ORG_ID,
  visibility: "private",
});

const OLD_TS = "1785578400.000100";

const OLD_REPLY_TS = "1785578460.000200";

const scheduled: Array<StatusChangeNotificationRequest> = [];

const RecordingNotifications = Layer.succeed(CircleChatNotificationScheduling, {
  statusChanged: (request) =>
    Effect.sync(() => {
      scheduled.push(request);
    }),
  flushLoopDigest: () => Effect.void,
});

const testLayer = Layer.merge(ChatImportTestLayer, RecordingNotifications);

const atWallClock = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.andThen(TestClock.setTime(Date.now()), effect);

const secondsAgo = (seconds: number) => `${Math.floor(Date.now() / 1000) - seconds}.000100`;

interface ImportedConversationOptions {
  readonly firstTs: string;
  readonly secondTs: string;
}

const importedConversation = Effect.fn("test.importedConversation")(function* ({
  firstTs,
  secondTs,
}: ImportedConversationOptions) {
  const db = yield* PrismaService;

  yield* seedChatImport({ teamId: TEAM_ID });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveSeed({
        id: "sam_cards_first",
        ts: firstTs,
        text: "Can we ship the pricing page on Friday?",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_cards_second",
        ts: secondTs,
        authorId: MEMBER_PERSON,
        text: "Yes, copy is ready",
        teamId: TEAM_ID,
      }),
    ],
  });
  yield* runCircleToEnd({ teamId: TEAM_ID });

  const rows = yield* db.chatArchiveMessage.findMany({
    where: { importId: CHAT_IMPORT_ID },
    orderBy: { createdAt: "asc" },
    select: { commentId: true },
  });
  const filed = yield* fileImportedConversation({
    circle: CIRCLE,
    requestKey: "test-imported-conversation",
    title: "Pricing page launch",
    commentIds: rows.flatMap(({ commentId }) => (commentId === null ? [] : [commentId])),
  });

  return Option.getOrThrow(filed.postId);
});

describe("settleImportedCard", () => {
  it.effect(
    "dates an old conversation's quiet status by its history and tells nobody",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        const postId = yield* importedConversation({ firstTs: OLD_TS, secondTs: OLD_REPLY_TS });
        const quietAt = new Date(Number(OLD_REPLY_TS) * 1000 + Duration.toMillis(QUIET_AFTER));
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const changes = yield* db.conversationStatusChange.findMany({
          where: { postId },
          orderBy: { createdAt: "asc" },
        });

        expect(card).toMatchObject({ phase: "quiet", phaseChangedAt: quietAt });
        expect(changes).toEqual([
          expect.objectContaining({ toPhase: "quiet", evidenceAt: quietAt, createdAt: quietAt }),
        ]);
        expect(scheduled).toEqual([]);
        expect(yield* db.conversationMember.count({ where: { postId, waitingOn: true } })).toBe(0);
      }).pipe(
        atWallClock,
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a conversation from the last few days open, and dismisses its Agreed nudge",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        const postId = yield* importedConversation({
          firstTs: secondsAgo(7200),
          secondTs: secondsAgo(3600),
        });

        expect(
          (yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } })).phase,
        ).toBe("discussing");

        yield* db.conversationCard.update({ where: { id: postId }, data: { phase: "agreed" } });
        yield* settleImportedCard({
          circle: CIRCLE,
          postId,
          requestKey: "test-settle-again",
          refresh: false,
        });

        const participants = yield* db.conversationMember.findMany({
          where: { postId, participant: true },
          select: { memberId: true },
          orderBy: { memberId: "asc" },
        });

        expect(participants.length).toBeGreaterThan(0);
        expect(
          yield* db.memberConversationNudgeDismissal.findMany({
            where: { postId, nudge: "agreed" },
            select: { memberId: true },
            orderBy: { memberId: "asc" },
          }),
        ).toEqual(participants);
        expect(scheduled).toEqual([]);
      }).pipe(
        atWallClock,
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a conversation alone once someone has written in it since the import",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* importedConversation({ firstTs: OLD_TS, secondTs: OLD_REPLY_TS });

        yield* db.chatArchiveMessage.updateMany({
          where: { id: "sam_cards_second" },
          data: { commentId: null },
        });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { phase: "discussing", phaseChangedAt: new Date() },
        });
        yield* settleImportedCard({
          circle: CIRCLE,
          postId,
          requestKey: "test-settle-native",
          refresh: false,
        });

        expect(
          (yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } })).phase,
        ).toBe("discussing");
      }).pipe(
        atWallClock,
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );
});
