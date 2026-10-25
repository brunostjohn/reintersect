import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  createTextAnchor,
  projectAnchorText,
  quoteNode,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createFileUpload,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const STAGED_UPLOADS = [
  {
    localId: "local-image",
    deviceId: "device-test",
    kind: "image",
    fileName: "a.png",
    mimeType: "image/png",
    size: 10,
  },
  {
    localId: "local-memo",
    deviceId: "device-test",
    kind: "voice",
    fileName: "memo.webm",
    mimeType: "audio/webm",
    size: 2048,
    durationMs: 42_000,
    peaks: [0.2, 0.6],
  },
] as const;

const TEXT = textDocument("Listen to this");

const publishedContent = (imageId: string, memoId: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Listen to this" }] },
    { type: "image", attrs: { id: imageId, src: imageId } },
    {
      type: "voiceMemo",
      attrs: {
        id: memoId,
        durationMs: 42_000,
        peaks: [0.2, 0.6],
        mimeType: "audio/webm",
        size: 2048,
      },
    },
  ],
});

const sendStaged = Effect.fn("test.sendStaged")(function* (content: JSONContent = TEXT) {
  const createdAt = Date.now() - 60_000;
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content,
      uploadStaged: true,
      stagedUploads: STAGED_UPLOADS,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const uploads = Effect.fn("test.uploads")(function* (memberId = BRUNO_MEMBER_ID) {
  const image = yield* createFileUpload({ fileName: "a.png", mimeType: "image/png", memberId });
  const memo = yield* createFileUpload({
    fileName: "memo.webm",
    mimeType: "audio/webm",
    memberId,
  });

  return { imageId: image.id, memoId: memo.id };
});

const jobsFor = Effect.fn("test.jobsFor")(function* (messageId: string) {
  const bgJobs = yield* BackgroundJobsTest;

  const jobs = yield* bgJobs.getScheduledJobs;

  return Array.filter(jobs, (job) => JSON.stringify(job.payload).includes(messageId));
});

const sentEvents = Effect.fn("test.sentEvents")(function* (messageId: string) {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(
    events,
    ({ event, properties }) =>
      event === "circle_chat_message_sent" && properties?.message_id === messageId,
  );
});

describe("[zero.server] circleChat staged send", () => {
  it.effect(
    "writes the staged row and runs none of the send's effects",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = yield* sendStaged();

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } }),
        ).toMatchObject({ uploadStaged: true, stagedUploads: STAGED_UPLOADS });
        expect(yield* jobsFor(id)).toEqual([]);
        expect(yield* sentEvents(id)).toEqual([]);
        expect(yield* db.voiceMemo.findMany({ where: { commentId: id } })).toEqual([]);
        expect(yield* db.circleStreamEntry.findUnique({ where: { messageId: id } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat staged send without text", () => {
  it.effect(
    "accepts uploads with no text and still refuses an empty send without uploads",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = yield* sendStaged({ type: "doc", content: [{ type: "paragraph" }] });
        const createdAt = Date.now() - 30_000;
        const empty = yield* runMutator(circleChatServerMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: createId(),
            eventId: createUlid(createdAt),
            createdAt,
            content: { type: "doc", content: [{ type: "paragraph" }] },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } }),
        ).toMatchObject({ uploadStaged: true, stagedUploads: STAGED_UPLOADS });
        expect(Exit.isFailure(empty)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat.publishStaged", () => {
  it.effect(
    "runs the send's effects, places the uploads and records the voice memo at the publish time",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { imageId, memoId } = yield* uploads();
        const id = yield* sendStaged();

        yield* runMutator(circleChatServerMutators.publishStaged, {
          args: { messageId: id, content: publishedContent(imageId, memoId) },
          ctx: BRUNO_CTX,
        });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId: id } });
        const image = yield* db.fileUpload.findUniqueOrThrow({ where: { id: imageId } });
        const memos = yield* db.voiceMemo.findMany({ where: { commentId: id } });
        const jobs = Array.map(yield* jobsFor(id), ({ jobId }) => jobId);

        expect(message).toMatchObject({ uploadStaged: false, stagedUploads: null });
        expect(message.createdAt.getTime()).toBe(decodeUlidTime(entry.id));
        expect(message.publishedAt?.getTime()).toBe(decodeUlidTime(entry.id));
        expect(image).toMatchObject({ uploadLocation: "Comment", locationId: id });
        expect(memos).toMatchObject([
          { fileUploadId: memoId, senderMemberId: BRUNO_MEMBER_ID, status: "pending" },
        ]);
        expect(jobs).toEqual(
          expect.arrayContaining(["create-comment-notifications", "sync-comment-to-meilisearch"]),
        );
        expect(yield* sentEvents(id)).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ message_id: id, attachment_count: 2 }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses an upload that hasn't finished or belongs to someone else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* sendStaged();
        const pending = yield* createFileUpload({
          fileName: "a.png",
          mimeType: "image/png",
          status: "Pending",
        });
        const theirs = yield* uploads(FABIA_MEMBER_ID);

        const unfinished = yield* runMutator(circleChatServerMutators.publishStaged, {
          args: {
            messageId: id,
            content: {
              type: "doc",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Listen to this" }] },
                { type: "image", attrs: { id: pending.id, src: pending.id } },
              ],
            },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const foreign = yield* runMutator(circleChatServerMutators.publishStaged, {
          args: { messageId: id, content: publishedContent(theirs.imageId, theirs.memoId) },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const refusal = Exit.fail(
          new InvalidArgumentException({
            argumentName: "content",
            message: "Every attachment must be one of your uploads that has finished",
          }),
        );

        expect(Equal.equals(unfinished, refusal)).toBe(true);
        expect(Equal.equals(foreign, refusal)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } }),
        ).toMatchObject({ uploadStaged: true });
        expect(yield* jobsFor(id)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a quote of a staged message",
    Effect.fn(
      function* () {
        const quotedId = yield* sendStaged();
        const createdAt = Date.now();
        const quoted = projectAnchorText(TEXT);

        const sent = yield* runMutator(circleChatServerMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: createId(),
            eventId: createUlid(createdAt),
            createdAt,
            content: {
              type: "doc",
              content: [
                quoteNode({
                  source: { kind: "reply", id: quotedId },
                  anchor: createTextAnchor({ text: quoted, start: 0, end: "Listen".length }),
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Listen" }] }],
                }),
                { type: "paragraph", content: [{ type: "text", text: "Same" }] },
              ],
            },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            sent,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quotes must reference a conversation you can read",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat.dropStaged", () => {
  it.effect(
    "deletes the staged row and schedules nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* sendStaged();

        yield* runMutator(circleChatServerMutators.dropStaged, {
          args: { messageId: id },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.teamMessageBoardPostComment.findUnique({ where: { id } })).toBeNull();
        expect(yield* jobsFor(id)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
