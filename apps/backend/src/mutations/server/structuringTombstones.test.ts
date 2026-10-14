import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_TYPOGRAPHY_POST_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";

const tombstones = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.structuringTombstone.findMany({
    select: { organizationId: true, teamId: true, kind: true, entityId: true, exportedAt: true },
  });
});

describe("[zero.server] structuring tombstones", () => {
  it.effect(
    "writes a message tombstone when a chat message is deleted",
    Effect.fn(
      function* () {
        const id = createId();
        const createdAt = Date.now();

        yield* runMutator(circleChatServerMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id,
            eventId: createUlid(createdAt),
            createdAt,
            content: textDocument("Typo, ignore me"),
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(commentServerMutators.delete, { args: { id }, ctx: BRUNO_CTX });

        expect(yield* tombstones).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "message",
            entityId: id,
            exportedAt: null,
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes one conversation tombstone when a conversation is deleted",
    Effect.fn(
      function* () {
        yield* runMutator(postServerMutators.delete, {
          args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* tombstones).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "conversation",
            entityId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            exportedAt: null,
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes no tombstone when a chat conversation is deleted, since that is a label",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: textDocument("Launch plan"),
            content: textDocument("Launch plan"),
            fromChat: true,
          },
        });
        yield* runMutator(postServerMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } })).toBeNull();
        expect(yield* tombstones).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes nothing when the delete is refused",
    Effect.fn(
      function* () {
        const exit = yield* runMutator(postServerMutators.delete, {
          args: { postId: AUSTIN_TYPOGRAPHY_POST_ID, teamSlug: "all-hands" },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* tombstones).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
