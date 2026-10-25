import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runMutator } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import {
  circleChatClientMutators,
  commentClientMutators,
  commentReactionClientMutators,
  postClientMutators,
} from "#mutations/index";
import { QUEUED_BEHIND_REFUSAL, STAGED_MESSAGE_REFUSAL } from "#mutations/stagedMessages";

const STAGED_UPLOADS = [
  {
    localId: "local-image",
    deviceId: "device-test",
    kind: "image",
    fileName: "a.png",
    mimeType: "image/png",
    size: 10,
  },
] as const;

const PUBLISHED_CONTENT = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Look at this" }] },
    { type: "image", attrs: { id: "upload-image", src: "upload-image" } },
  ],
};

const stillUploading = Exit.fail(new NotAllowedException({ message: STAGED_MESSAGE_REFUSAL }));

const notQueueable = Exit.fail(
  new InvalidArgumentException({ argumentName: "queuedBehind", message: QUEUED_BEHIND_REFUSAL }),
);

const createConversation = Effect.fn("test.createConversation")(function* () {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const sendArgs = (postId?: string, createdAt = Date.now()) => ({
  teamId: ALL_HANDS_TEAM_ID,
  id: createId(),
  eventId: createUlid(createdAt),
  createdAt,
  content: textDocument("Look at this"),
  postId,
  postSubscriberId: postId === undefined ? undefined : createId(),
});

const sendStaged = Effect.fn("test.sendStaged")(function* (postId?: string) {
  const args = {
    ...sendArgs(postId, Date.now() - 60_000),
    uploadStaged: true,
    stagedUploads: STAGED_UPLOADS,
  };

  yield* runMutator(circleChatClientMutators.send, { args, ctx: BRUNO_CTX });

  return args;
});

const queueArgs = (queuedBehind: string, postId?: string) => ({
  ...sendArgs(postId),
  content: textDocument("And this"),
  uploadStaged: true,
  stagedUploads: [],
  queuedBehind,
});

const latestStreamEntryId = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({
    where: { id: ALL_HANDS_TEAM_ID },
    select: teamHeadSelect,
  });

  return teamHead(team).latestStreamEntryId;
});

describe("[zero.client] circleChat.send staged", () => {
  it.effect(
    "writes the comment row only, with no stream entry, head advance or reply rows",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const headBefore = yield* latestStreamEntryId;
        const countsBefore = yield* db.teamMessageBoardPostCounts.findUnique({
          where: { id: postId },
        });

        const loose = yield* sendStaged();
        const filed = yield* sendStaged(postId);

        const rows = yield* db.teamMessageBoardPostComment.findMany({
          where: { id: { in: [loose.id, filed.id] } },
          orderBy: { createdAt: "asc" },
        });
        const counts = yield* db.teamMessageBoardPostCounts.findUnique({ where: { id: postId } });

        expect(rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: loose.id,
              postId: null,
              filing: "pending",
              uploadStaged: true,
              publishedAt: null,
              stagedUploads: STAGED_UPLOADS,
              authorId: BRUNO_MEMBER_ID,
            }),
            expect.objectContaining({
              id: filed.id,
              postId,
              filing: "explicit",
              uploadStaged: true,
            }),
          ]),
        );
        expect(
          yield* db.circleStreamEntry.findMany({
            where: { messageId: { in: [loose.id, filed.id] } },
          }),
        ).toEqual([]);
        expect(
          yield* db.teamMessageBoardPostEvent.findMany({ where: { replyId: filed.id } }),
        ).toEqual([]);
        expect(
          yield* db.teamMessageBoardActivity.findMany({ where: { replyId: filed.id } }),
        ).toEqual([]);
        expect(yield* latestStreamEntryId).toBe(headBefore);
        expect(counts?.commentCount ?? null).toBe(countsBefore?.commentCount ?? null);
        expect(
          yield* db.teamMessageBoardPostSubscriber.findFirst({
            where: { id: filed.postSubscriberId },
          }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "takes a staged send with no text, such as a voice memo, and still refuses an empty normal send",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const bare = { ...sendArgs(), content: { type: "doc", content: [] } };

        yield* runMutator(circleChatClientMutators.send, {
          args: { ...bare, uploadStaged: true, stagedUploads: STAGED_UPLOADS },
          ctx: BRUNO_CTX,
        });

        const empty = yield* runMutator(circleChatClientMutators.send, {
          args: { ...sendArgs(), content: { type: "doc", content: [] } },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({
            where: { id: bare.id },
            select: { uploadStaged: true },
          }),
        ).toEqual({ uploadStaged: true });
        expect(Exit.isFailure(empty)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses upload nodes in a staged send and staged uploads on a normal send",
    Effect.fn(
      function* () {
        const withNodes = yield* runMutator(circleChatClientMutators.send, {
          args: {
            ...sendArgs(),
            content: PUBLISHED_CONTENT,
            uploadStaged: true,
            stagedUploads: STAGED_UPLOADS,
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const unstaged = yield* runMutator(circleChatClientMutators.send, {
          args: { ...sendArgs(), stagedUploads: STAGED_UPLOADS },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            withNodes,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "A staged message holds only its text until its uploads finish",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          Equal.equals(
            unstaged,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "stagedUploads",
                message: "Only a staged message lists its uploads",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.send queued behind an upload", () => {
  it.effect(
    "stages a message with no uploads behind the caller's pending message in the same place",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const streamHead = yield* sendStaged();
        const paneHead = yield* sendStaged(postId);
        const headBefore = yield* latestStreamEntryId;

        const inStream = queueArgs(streamHead.id);
        const inPane = queueArgs(paneHead.id, postId);

        yield* runMutator(circleChatClientMutators.send, { args: inStream, ctx: BRUNO_CTX });
        yield* runMutator(circleChatClientMutators.send, { args: inPane, ctx: BRUNO_CTX });

        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: [inStream.id, inPane.id] } },
            select: { id: true, postId: true, uploadStaged: true, stagedUploads: true },
          }),
        ).toEqual(
          expect.arrayContaining([
            { id: inStream.id, postId: null, uploadStaged: true, stagedUploads: [] },
            { id: inPane.id, postId, uploadStaged: true, stagedUploads: [] },
          ]),
        );
        expect(
          yield* db.circleStreamEntry.findMany({
            where: { messageId: { in: [inStream.id, inPane.id] } },
          }),
        ).toEqual([]);
        expect(yield* latestStreamEntryId).toBe(headBefore);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an empty upload list unless it names one of the caller's pending messages there",
    Effect.fn(
      function* () {
        const postId = yield* createConversation();
        const head = yield* sendStaged();
        const published = yield* sendStaged();
        const fabiaHead = {
          ...sendArgs(),
          uploadStaged: true,
          stagedUploads: STAGED_UPLOADS,
        };

        yield* runMutator(circleChatClientMutators.send, { args: fabiaHead, ctx: FABIA_CTX });
        yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: published.id, content: PUBLISHED_CONTENT },
          ctx: BRUNO_CTX,
        });

        const send = (args: ReturnType<typeof queueArgs>) =>
          runMutator(circleChatClientMutators.send, { args, ctx: BRUNO_CTX }).pipe(Effect.exit);

        const unqueued = yield* runMutator(circleChatClientMutators.send, {
          args: { ...sendArgs(), uploadStaged: true, stagedUploads: [] },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const behindFabia = yield* send(queueArgs(fabiaHead.id));
        const behindPublished = yield* send(queueArgs(published.id));
        const otherPlace = yield* send(queueArgs(head.id, postId));
        const notStaged = yield* runMutator(circleChatClientMutators.send, {
          args: { ...sendArgs(), queuedBehind: head.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const empty = yield* send({ ...queueArgs(head.id), content: { type: "doc", content: [] } });

        expect(
          Equal.equals(
            unqueued,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "stagedUploads",
                message: "A staged message lists the uploads it waits for",
              }),
            ),
          ),
        ).toBe(true);
        expect(Equal.equals(behindFabia, notQueueable)).toBe(true);
        expect(Equal.equals(behindPublished, notQueueable)).toBe(true);
        expect(Equal.equals(otherPlace, notQueueable)).toBe(true);
        expect(
          Equal.equals(
            notStaged,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "queuedBehind",
                message: "Only a staged message queues behind another",
              }),
            ),
          ),
        ).toBe(true);
        expect(Exit.isFailure(empty)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "queues a message that has uploads of its own behind the caller's pending message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const head = yield* sendStaged();
        const args = { ...queueArgs(head.id), stagedUploads: STAGED_UPLOADS };

        yield* runMutator(circleChatClientMutators.send, { args, ctx: BRUNO_CTX });

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: args.id },
            select: { uploadStaged: true, stagedUploads: true },
          }),
        ).toEqual({ uploadStaged: true, stagedUploads: STAGED_UPLOADS });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.publishStaged", () => {
  it.effect(
    "publishes below the newest entry and moves createdAt to the publish position",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const staged = yield* sendStaged();
        const later = sendArgs();

        yield* runMutator(circleChatClientMutators.send, { args: later, ctx: BRUNO_CTX });

        yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: staged.id, content: PUBLISHED_CONTENT },
          ctx: BRUNO_CTX,
        });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: staged.id },
        });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: staged.id },
        });

        expect(entry.id > later.eventId).toBe(true);
        expect(yield* latestStreamEntryId).toBe(entry.id);
        expect(message).toMatchObject({
          content: PUBLISHED_CONTENT,
          uploadStaged: false,
          stagedUploads: null,
          filing: "pending",
        });
        expect(message.createdAt.getTime()).toBe(decodeUlidTime(entry.id));
        expect(message.publishedAt?.getTime()).toBe(decodeUlidTime(entry.id));
        expect(message.createdAt.getTime()).toBeGreaterThan(staged.createdAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "files a staged pane reply through the reply path with its counts and follow",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const staged = yield* sendStaged(postId);
        const countsBefore = yield* db.teamMessageBoardPostCounts.findUnique({
          where: { id: postId },
        });

        yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: staged.id, content: PUBLISHED_CONTENT },
          ctx: BRUNO_CTX,
        });

        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: staged.id },
        });
        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: postId },
        });
        const follow = yield* db.teamMessageBoardPostSubscriber.findFirst({
          where: { postId, teamMember: { memberId: BRUNO_MEMBER_ID } },
        });

        expect(event).toMatchObject({ rootPostId: postId });
        expect(counts.commentCount).toBe((countsBefore?.commentCount ?? 0) + 1);
        expect(follow).not.toBeNull();
        expect(
          yield* db.circleStreamEntry.findUnique({ where: { messageId: staged.id } }),
        ).toMatchObject({ id: event.id, kind: "message" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses another member's staged message and a message that already published",
    Effect.fn(
      function* () {
        const staged = yield* sendStaged();

        const byFabia = yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: staged.id, content: PUBLISHED_CONTENT },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: staged.id, content: PUBLISHED_CONTENT },
          ctx: BRUNO_CTX,
        });

        const twice = yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: staged.id, content: PUBLISHED_CONTENT },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(byFabia)).toBe(true);
        expect(Exit.isFailure(twice)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.dropStaged", () => {
  it.effect(
    "deletes the caller's staged row and leaves anyone else's alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const staged = yield* sendStaged();

        yield* runMutator(circleChatClientMutators.dropStaged, {
          args: { messageId: staged.id },
          ctx: FABIA_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: staged.id } }),
        ).not.toBeNull();

        yield* runMutator(circleChatClientMutators.dropStaged, {
          args: { messageId: staged.id },
          ctx: BRUNO_CTX,
        });

        const again = yield* runMutator(circleChatClientMutators.dropStaged, {
          args: { messageId: staged.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(again)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: staged.id } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does not drop a message that already published",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const staged = yield* sendStaged();

        yield* runMutator(circleChatClientMutators.publishStaged, {
          args: { messageId: staged.id, content: PUBLISHED_CONTENT },
          ctx: BRUNO_CTX,
        });

        yield* runMutator(circleChatClientMutators.dropStaged, {
          args: { messageId: staged.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: staged.id } }),
        ).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] staged message guards", () => {
  it.effect(
    "refuses edits, reactions, inline replies and deletes on a staged message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const staged = yield* sendStaged();

        const edited = yield* runMutator(commentClientMutators.edit, {
          args: { id: staged.id, content: textDocument("Changed") },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const reacted = yield* runMutator(commentReactionClientMutators.create, {
          args: { emoji: "🎉", commentId: staged.id, id: createId(), createdAt: Date.now() },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const replied = yield* runMutator(circleChatClientMutators.send, {
          args: { ...sendArgs(), replyToMessageId: staged.id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const deleted = yield* runMutator(commentClientMutators.delete, {
          args: { id: staged.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(edited, stillUploading)).toBe(true);
        expect(Equal.equals(reacted, stillUploading)).toBe(true);
        expect(Equal.equals(replied, stillUploading)).toBe(true);
        expect(Equal.equals(deleted, stillUploading)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: staged.id } }),
        ).toMatchObject({ uploadStaged: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
