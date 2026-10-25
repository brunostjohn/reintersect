import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createFileUpload,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";
import { messageServerMutators } from "#mutations/server/message";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const memoNode = (id: string) => ({
  type: "voiceMemo",
  attrs: { id, durationMs: 42_000, peaks: [0.2, 0.6, 0.4], mimeType: "audio/webm", size: 2048 },
});

const memoContent = (...ids: ReadonlyArray<string>) => ({
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Listen to this" }] },
    ...Array.map(ids, memoNode),
  ],
});

const textOnly = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Listen to this" }] }],
};

const audioUpload = (memberId = BRUNO_MEMBER_ID) =>
  createFileUpload({ fileName: "memo.webm", mimeType: "audio/webm", memberId }).pipe(
    Effect.map(({ id }) => id),
  );

const sendToCircle = (content: ReturnType<typeof memoContent>) => {
  const createdAt = Date.now();
  const id = createId();

  return runMutator(circleChatServerMutators.send, {
    args: { teamId: ALL_HANDS_TEAM_ID, id, eventId: createUlid(createdAt), createdAt, content },
    ctx: BRUNO_CTX,
  }).pipe(Effect.as(id));
};

const scheduledTranscriptions = Effect.flatMap(
  BackgroundJobsTest,
  (jobs) => jobs.getScheduledJobs,
).pipe(Effect.map(Array.filter(({ jobId }) => jobId === "transcribe-voice-memo")));

describe("[zero.server] voice memo writes", () => {
  it.effect(
    "creates a pending memo per voice memo node on a circle send and schedules its transcription",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const first = yield* audioUpload();
        const second = yield* audioUpload();
        const id = yield* sendToCircle(memoContent(first, second));

        const memos = yield* db.voiceMemo.findMany({
          where: { commentId: id },
          orderBy: { durationMs: "asc" },
          select: {
            id: true,
            fileUploadId: true,
            status: true,
            teamId: true,
            memberChatMessageId: true,
            senderMemberId: true,
            durationMs: true,
          },
        });
        const jobs = yield* scheduledTranscriptions;
        const sent = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "voice_memo_sent",
        );

        expect(Array.map(memos, ({ fileUploadId }) => fileUploadId).sort()).toEqual(
          [first, second].sort(),
        );
        expect(memos).toMatchObject([
          {
            status: "pending",
            teamId: ALL_HANDS_TEAM_ID,
            memberChatMessageId: null,
            senderMemberId: BRUNO_MEMBER_ID,
            durationMs: 42_000,
          },
          { status: "pending" },
        ]);
        expect(Array.map(jobs, ({ idempotencyKey }) => idempotencyKey).sort()).toEqual(
          Array.map(memos, ({ id: memoId }) => `voice-memo:${memoId}:0`).sort(),
        );
        expect(sent).toMatchObject([
          {
            properties: expect.objectContaining({
              memo_surface: "circle",
              duration_bucket: "30s_2m",
            }),
          },
          { properties: expect.objectContaining({ memo_surface: "circle" }) },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "creates a memo for a direct message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const upload = yield* audioUpload();
        const id = createId();

        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: memoContent(upload),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const memo = yield* db.voiceMemo.findUniqueOrThrow({ where: { fileUploadId: upload } });

        expect(memo).toMatchObject({
          memberChatMessageId: id,
          commentId: null,
          teamId: null,
          status: "pending",
        });
        expect(yield* scheduledTranscriptions).toMatchObject([
          { payload: { memoId: memo.id }, idempotencyKey: `voice-memo:${memo.id}:0` },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a voice memo recorded by someone else or already sent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const theirs = yield* audioUpload(FABIA_MEMBER_ID);
        const mine = yield* audioUpload();

        const foreign = yield* Effect.exit(sendToCircle(memoContent(theirs)));

        yield* sendToCircle(memoContent(mine));

        const resent = yield* Effect.exit(sendToCircle(memoContent(mine)));

        expect(Exit.isFailure(foreign)).toBe(true);
        expect(Exit.isFailure(resent)).toBe(true);
        expect(yield* db.voiceMemo.count({ where: { fileUploadId: theirs } })).toBe(0);
        expect(yield* db.voiceMemo.count({ where: { fileUploadId: mine } })).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to add a memo by editing and removes the memo of a dropped node",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const upload = yield* audioUpload();
        const later = yield* audioUpload();
        const id = yield* sendToCircle(memoContent(upload));

        const added = yield* Effect.exit(
          runMutator(commentServerMutators.edit, {
            args: { id, content: memoContent(upload, later) },
            ctx: BRUNO_CTX,
          }),
        );

        yield* runMutator(commentServerMutators.edit, {
          args: { id, content: textOnly },
          ctx: BRUNO_CTX,
        });

        expect(Exit.isFailure(added)).toBe(true);
        expect(yield* db.voiceMemo.count({ where: { commentId: id } })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
