import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { editorDraftId } from "@reintersect/zero/helpers";
import { Effect, Exit, Option } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
  seedConversation,
} from "#__test__/index";
import { editorDraftServerMutators } from "#mutations/server/editorDraft";

type SaveArgs = Parameters<typeof editorDraftServerMutators.save.effect>[0]["args"];

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const DAY_MS = 24 * 60 * 60 * 1000;

const save = (args: Omit<SaveArgs, "content"> & Partial<Pick<SaveArgs, "content">>) =>
  runMutator(editorDraftServerMutators.save, {
    args: { content: doc("a draft"), ...args },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);

const storedDraft = Effect.fn("test.storedDraft")(function* (
  scope: SaveArgs["scope"],
  targetId: string,
) {
  const db = yield* PrismaService;

  return yield* db.editorDraft
    .findUnique({ where: { id: editorDraftId({ memberId: BRUNO_MEMBER_ID, scope, targetId }) } })
    .pipe(Effect.andThen(Option.fromNullable));
});

const withServer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  );

describe("[zero.server] editorDraft.save", () => {
  it.effect("saves a circle chat draft and files it under that circle", () =>
    withServer(
      Effect.gen(function* () {
        const result = yield* save({ scope: "circleChat", targetId: BRUNO_TEAM_ID });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect((yield* storedDraft("circleChat", BRUNO_TEAM_ID)).teamId).toBe(BRUNO_TEAM_ID);
      }),
    ),
  );

  it.effect("saves nothing for a circle the member is not in", () =>
    withServer(
      Effect.gen(function* () {
        const result = yield* save({ scope: "circleChat", targetId: AUSTIN_TEAM_ID });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* Effect.option(storedDraft("circleChat", AUSTIN_TEAM_ID))).toStrictEqual(
          Option.none(),
        );
      }),
    ),
  );

  it.effect("files a reply draft under the post's circle, whatever the client sent", () =>
    withServer(
      Effect.gen(function* () {
        const result = yield* save({
          scope: "reply",
          targetId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: BRUNO_TEAM_ID,
          targetReplyId: "thread1",
        });

        const draft = yield* storedDraft("reply", ALL_HANDS_DISCUSSION_POST_ID);
        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(draft.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(draft.targetReplyId).toBe("thread1");
      }),
    ),
  );

  it.effect("saves nothing for a conversation in a circle the member cannot see", () =>
    withServer(
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = createId();

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            teamId: AUSTIN_TEAM_ID,
            authorId: AUSTIN_MEMBER_ID,
            title: {},
            content: {},
          },
        });

        const result = yield* save({ scope: "circleChatPane", targetId: postId });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* Effect.option(storedDraft("circleChatPane", postId))).toStrictEqual(
          Option.none(),
        );
      }),
    ),
  );

  it.effect("saves a DM draft for a workspace member and nothing for an unknown one", () =>
    withServer(
      Effect.gen(function* () {
        const partner = yield* save({ scope: "message", targetId: AUSTIN_MEMBER_ID });
        const strangerId = createId();
        const stranger = yield* save({ scope: "message", targetId: strangerId });

        expect(partner).toStrictEqual(Exit.succeed(undefined));
        expect((yield* storedDraft("message", AUSTIN_MEMBER_ID)).teamId).toBeNull();
        expect(stranger).toStrictEqual(Exit.succeed(undefined));
        expect(yield* Effect.option(storedDraft("message", strangerId))).toStrictEqual(
          Option.none(),
        );
      }),
    ),
  );

  it.effect("saves a prompt for the member's own agent chat and nothing for someone else's", () =>
    withServer(
      Effect.gen(function* () {
        const own = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(),
        });
        const theirs = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: new Date(),
        });

        expect(yield* save({ scope: "agentPrompt", targetId: own })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* save({ scope: "agentPrompt", targetId: theirs })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* Effect.option(storedDraft("agentPrompt", theirs))).toStrictEqual(
          Option.none(),
        );
      }),
    ),
  );

  it.effect("refuses an empty draft and one still uploading", () =>
    withServer(
      Effect.gen(function* () {
        const empty = yield* save({
          scope: "circleChat",
          targetId: BRUNO_TEAM_ID,
          content: { type: "doc", content: [{ type: "paragraph" }] },
        });
        const uploading = yield* save({
          scope: "circleChat",
          targetId: BRUNO_TEAM_ID,
          content: { type: "doc", content: [{ type: "filePlaceholder" }] },
        });

        expectParseError(empty, "A draft requires content");
        expectParseError(uploading, "Content has placeholder nodes");
      }),
    ),
  );

  it.effect("refuses a draft too long to sync", () =>
    withServer(
      Effect.gen(function* () {
        const result = yield* save({
          scope: "circleChat",
          targetId: BRUNO_TEAM_ID,
          content: doc("x".repeat(300_000)),
        });

        expectParseError(result, "The draft is too long to sync");
      }),
    ),
  );

  it.effect("prunes the member's drafts untouched for two weeks", () =>
    withServer(
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const staleId = editorDraftId({
          memberId: BRUNO_MEMBER_ID,
          scope: "message",
          targetId: AUSTIN_MEMBER_ID,
        });

        yield* db.editorDraft.create({
          data: {
            id: staleId,
            memberId: BRUNO_MEMBER_ID,
            scope: "message",
            targetId: AUSTIN_MEMBER_ID,
            content: doc("forgotten"),
            updatedAt: new Date(Date.now() - 15 * DAY_MS),
          },
        });

        yield* save({ scope: "circleChat", targetId: BRUNO_TEAM_ID });

        expect(yield* db.editorDraft.findUnique({ where: { id: staleId } })).toBeNull();
      }),
    ),
  );
});
