import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { commentClientMutators } from "#mutations/index";

type PeerStatus = "active" | "disconnected" | "revoked" | "gone";

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* (
  status: PeerStatus,
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status,
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

const seedComment = Effect.fn("test.seedComment")(function* (postId: string) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.create({
    data: { postId, authorId: BRUNO_MEMBER_ID, content: validParagraphContent },
  });

  return comment.id;
});

interface CreateCommentOptions {
  id: string;
  postId: string;
  internal?: boolean;
  repliesToId?: string;
}

const createComment = ({ id, postId, internal, repliesToId }: CreateCommentOptions) => {
  const now = Date.now();

  return runMutator(commentClientMutators.create, {
    args: {
      id,
      postId,
      content: validParagraphContent,
      createdAt: now,
      eventId: createUlid(now),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
      ...(internal === undefined ? {} : { internal }),
      ...(repliesToId === undefined ? {} : { repliesToId }),
    },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);
};

const readOnly = Exit.fail(new ConnectCircleReadOnlyError());

describe("[zero.client] comment.create internal flag", () => {
  it.effect("persists an internal reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = createId();

      const result = yield* createComment({ id, postId: testPostId(0), internal: true });
      const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });

      expect(result).toStrictEqual(Exit.succeed(undefined));
      expect(stored.internal).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("shares a reply by default", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = createId();

      const result = yield* createComment({ id, postId: testPostId(0) });
      const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });

      expect(result).toStrictEqual(Exit.succeed(undefined));
      expect(stored.internal).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each([{ internal: undefined }, { internal: false }])(
    "keeps a reply under an internal reply internal when sent with internal $internal",
    ({ internal }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const parentId = createId();
        const id = createId();

        yield* createComment({ id: parentId, postId: testPostId(0), internal: true });

        const result = yield* createComment({
          id,
          postId: testPostId(0),
          repliesToId: parentId,
          internal,
        });
        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(stored.internal).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps a reply under a shared reply shared by default", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const parentId = createId();
      const id = createId();

      yield* createComment({ id: parentId, postId: testPostId(0) });

      const result = yield* createComment({ id, postId: testPostId(0), repliesToId: parentId });
      const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });

      expect(result).toStrictEqual(Exit.succeed(undefined));
      expect(stored.internal).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.client] comment writes in connected circles", () => {
  it.effect.each(["disconnected", "revoked", "gone"] as const)(
    "refuses create, edit and delete in a %s peer circle",
    (status) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const commentId = yield* seedComment(ALL_HANDS_DISCUSSION_POST_ID);
        const newId = createId();

        yield* connectAllHandsAsPeer(status);

        const created = yield* createComment({ id: newId, postId: ALL_HANDS_DISCUSSION_POST_ID });
        const edited = yield* runMutator(commentClientMutators.edit, {
          args: { id: commentId, content: validParagraphContent },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const deleted = yield* runMutator(commentClientMutators.delete, {
          args: { id: commentId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const inserted = yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: newId },
        });
        const kept = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: commentId },
        });

        expect(created).toStrictEqual(readOnly);
        expect(edited).toStrictEqual(readOnly);
        expect(deleted).toStrictEqual(readOnly);
        expect(inserted).toBeNull();
        expect(kept.editedAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps an active peer circle writable", () =>
    Effect.gen(function* () {
      const commentId = yield* seedComment(ALL_HANDS_DISCUSSION_POST_ID);

      yield* connectAllHandsAsPeer("active");

      const created = yield* createComment({
        id: createId(),
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        internal: true,
      });
      const edited = yield* runMutator(commentClientMutators.edit, {
        args: { id: commentId, content: validParagraphContent },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);
      const deleted = yield* runMutator(commentClientMutators.delete, {
        args: { id: commentId },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);

      expect(created).toStrictEqual(Exit.succeed(undefined));
      expect(edited).toStrictEqual(Exit.succeed(undefined));
      expect(deleted).toStrictEqual(Exit.succeed(undefined));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
