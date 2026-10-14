import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { AUSTIN_CTX, BRUNO_CTX } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import {
  resolveChatBurstRecipients,
  resolveConversationActivityRecipients,
  resolveLoopDigestRecipients,
} from "#notifications/circleChat/recipients";
import {
  CHAT_TEAM_ID,
  ChatNotificationsOff,
  ChatNotificationsTestLayer,
  fileIntoNewConversation,
  sendChat,
  setChatMode,
} from "#notifications/circleChat/testFixtures";

const sorted = (memberIds: ReadonlyArray<string>) => Array.sort(memberIds, Order.string);

const openConversation = Effect.gen(function* () {
  const opener = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("shall we ship the pricing page on friday?"),
  });

  return yield* fileIntoNewConversation([opener]);
});

describe("circle chat notification recipients", () => {
  it.effect(
    "bursts reach everything and conversations I'm in, never mentions only",
    () =>
      Effect.gen(function* () {
        const postId = yield* openConversation;

        yield* setChatMode(FABIA_MEMBER_ID, "everything");
        yield* setChatMode(AUSTIN_MEMBER_ID, "conversations");

        const burst = () =>
          resolveChatBurstRecipients({
            teamId: CHAT_TEAM_ID,
            postId,
            repliesToId: null,
            actorId: BRUNO_MEMBER_ID,
          });

        expect(yield* burst()).toEqual([FABIA_MEMBER_ID]);

        yield* sendChat({ ctx: AUSTIN_CTX, content: textDocument("friday works"), postId });

        expect(sorted(yield* burst())).toEqual(sorted([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID]));

        yield* setChatMode(AUSTIN_MEMBER_ID, "mentions");

        expect(yield* burst()).toEqual([FABIA_MEMBER_ID]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "sends the loop digest to everything and conversations, not mentions",
    () =>
      Effect.gen(function* () {
        yield* setChatMode(FABIA_MEMBER_ID, "everything");
        yield* setChatMode(AUSTIN_MEMBER_ID, "mentions");

        expect(sorted(yield* resolveLoopDigestRecipients(CHAT_TEAM_ID))).toEqual(
          sorted([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]),
        );
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves peeking members out of bursts and the loop digest",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = yield* openConversation;

        yield* setChatMode(FABIA_MEMBER_ID, "everything");
        yield* db.teamMember.updateMany({
          where: { teamId: CHAT_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { joinedAt: null },
        });

        expect(
          yield* resolveChatBurstRecipients({
            teamId: CHAT_TEAM_ID,
            postId,
            repliesToId: null,
            actorId: BRUNO_MEMBER_ID,
          }),
        ).toEqual([]);
        expect(yield* resolveLoopDigestRecipients(CHAT_TEAM_ID)).not.toContain(FABIA_MEMBER_ID);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the circle's legacy reply recipients while the switch is off",
    () =>
      Effect.gen(function* () {
        const postId = yield* openConversation;
        const replyId = yield* sendChat({
          ctx: AUSTIN_CTX,
          content: textDocument("friday works"),
          postId,
        });

        yield* setChatMode(FABIA_MEMBER_ID, "mentions");

        const recipients = (actorId: string) =>
          resolveConversationActivityRecipients({
            teamId: CHAT_TEAM_ID,
            postId,
            replyId,
            repliesToId: null,
            actorId,
          });
        const chatOn = yield* recipients(AUSTIN_MEMBER_ID);
        const chatOff = yield* recipients(AUSTIN_MEMBER_ID).pipe(
          Effect.provide(ChatNotificationsOff),
        );

        expect(chatOn).toEqual([BRUNO_MEMBER_ID]);
        expect(sorted(chatOff)).toEqual(sorted([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]));
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );
});
