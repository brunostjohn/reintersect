import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AddJobError, BackgroundJobs } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Option } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const MIME_TYPES = ["image/png", "video/mp4"] as const;

const startGenerationArgs = (conversationId: string, attachmentIds: readonly string[]) => ({
  conversationId,
  streamId: createId(),
  eventId: createUlid(Date.now()),
  assistantMessageId: createId(),
  assistantEventId: createUlid(Date.now() + 1),
  startedAt: Date.now() + 2500,
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5.5",
  userMessage: { id: createId(), content: validParagraphContent },
  attachmentIds: [...attachmentIds],
});

const startWithImageAndVideo = Effect.fn("test.startWithImageAndVideo")(function* () {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;
  const bgJobs = yield* BackgroundJobsTest;

  const conversationId = createId();
  const attachmentIds = [createId(), createId()];
  const args = startGenerationArgs(conversationId, attachmentIds);

  yield* Effect.forEach(
    attachmentIds,
    (id, position) =>
      db.fileUpload.create({
        data: {
          id,
          fileName: `attachment-${position}`,
          mimeType: MIME_TYPES[position] ?? "image/png",
          fileSize: position + 1,
          memberId: BRUNO_MEMBER_ID,
          uploadLocation: null,
          locationId: args.userMessage.id,
          bucket: "agent-attachments-test",
          objectUrl: `${REINTERSECT_ORG_ID}/${conversationId}/${args.userMessage.id}/${id}-attachment-${position}`,
          status: "Uploaded",
          agentAttachmentSource: "Picker",
        },
      }),
    { discard: true },
  );

  yield* runMutator(aiServerMutators.startGeneration, { args, ctx: brunoContext });

  const relations = yield* db.memberAgentConversationAttachment.findMany({
    where: { userMessageId: args.userMessage.id },
    orderBy: { position: "asc" },
  });
  const jobs = yield* bgJobs.getScheduledJobs;
  const { unlockId } = (jobs.find((job) => job.jobId === "run-generation")?.payload ?? {}) as {
    unlockId: string;
  };

  yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;

  return { attachmentIds, relations, jobs };
});

describe("commitMessageAttachments video ingest", () => {
  it.effect(
    "schedules one ingest per committed video and none for images",
    Effect.fn(
      function* () {
        const { attachmentIds, relations, jobs } = yield* startWithImageAndVideo();

        expect(relations.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(
          jobs.filter((job) => job.jobId === "ingest-video-to-mux").map(({ payload }) => payload),
        ).toStrictEqual([{ fileUploadId: attachmentIds[1] }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "commits the attachments when the ingest cannot be scheduled",
    Effect.fn(
      function* () {
        const record = (yield* BackgroundJobs) as unknown as (
          jobId: string,
          request: unknown,
        ) => Effect.Effect<unknown, AddJobError>;
        const failIngest = ((jobId: string, request: unknown) =>
          jobId === "ingest-video-to-mux"
            ? Effect.fail(new AddJobError({ jobId, originalError: Option.none() }))
            : record(jobId, request)) as unknown as BackgroundJobs;

        const { attachmentIds, relations, jobs } = yield* startWithImageAndVideo().pipe(
          Effect.provideService(BackgroundJobs, failIngest),
        );

        expect(relations.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(jobs.filter((job) => job.jobId === "ingest-video-to-mux")).toStrictEqual([]);
        expect(jobs.filter((job) => job.jobId === "run-generation")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
