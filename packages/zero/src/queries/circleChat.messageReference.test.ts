import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";

const MESSAGE_ID = "reference-native-chat-message";
const ENTRY_ID = "reference-native-chat-entry";
const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID };

interface SeedMessageOptions {
  readonly teamId?: string;
  readonly postId?: string;
  readonly internal?: boolean;
}

const seedMessage = Effect.fn("test.seedReferenceMessage")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  postId,
  internal = false,
}: SeedMessageOptions = {}) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: MESSAGE_ID,
      teamId,
      postId,
      internal,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
      filing: "pending",
    },
  });
  yield* db.circleStreamEntry.create({
    data: { id: ENTRY_ID, teamId, kind: "message", messageId: MESSAGE_ID },
  });
});

const messageReference = (ctx = BRUNO_CTX, messageId = MESSAGE_ID) =>
  runZQL(circleChatQueries.messageReference.fn({ args: { messageId }, ctx }));

describe("circleChat.messageReference", () => {
  it.effect("reads native messages and actor identity before and after filing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessage();
      const unfiled = yield* messageReference();

      expect(unfiled?.id).toBe(MESSAGE_ID);
      expect(unfiled?.postId).toBeNull();
      expect(unfiled?.team?.id).toBe(ALL_HANDS_TEAM_ID);
      expect(unfiled?.author?.member?.user?.id).toBe(BRUNO_USER_ID);
      yield* db.teamMessageBoardPostComment.update({
        where: { id: MESSAGE_ID },
        data: { postId: DECISION_DEMO_POST_ID },
      });
      expect((yield* messageReference())?.postId).toBe(DECISION_DEMO_POST_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects ordinary conversation replies even when their parent is accessible", () =>
    Effect.gen(function* () {
      expect(yield* messageReference(BRUNO_CTX, DECISION_DEMO_PUSHBACK_REPLY_ID)).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects internal native messages", () =>
    Effect.gen(function* () {
      yield* seedMessage({ internal: true });
      expect(yield* messageReference()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("withdraws a reference as soon as the message leaves the stream", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessage();
      expect((yield* messageReference())?.id).toBe(MESSAGE_ID);
      yield* db.circleStreamEntry.delete({ where: { id: ENTRY_ID } });
      expect(yield* messageReference()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "requires membership in the message's own circle, not its parent conversation's circle",
    () =>
      Effect.gen(function* () {
        yield* seedMessage({ teamId: FABIA_TEAM_ID, postId: DECISION_DEMO_POST_ID });

        expect(yield* messageReference()).toBeUndefined();
        expect((yield* messageReference(FABIA_CTX))?.id).toBe(MESSAGE_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects disabled circle membership", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessage();
      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        data: { disabled: true },
      });
      expect(yield* messageReference()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects deactivated and cross-workspace sessions", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessage();
      expect(yield* messageReference({ ...BRUNO_CTX, orgId: SANDBOX_ORG_ID })).toBeUndefined();
      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });
      expect(yield* messageReference()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
