import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { AddJobError } from "#exports/errors/index";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { VideoScheduling } from "#videos/scheduling";
import { VideoSchedulerLive } from "#videos/videoScheduler";
import { commitQueuedMessageAttachments, QueuedAttachmentsUnavailableError } from "./messageQueue";

const doc = { type: "doc", content: [] } as PrismaJson.TiptapDocument;

const seedQueuedDelivery = Effect.fn("test.seedQueuedDelivery")(function* (options: {
  readonly attachmentCount: number;
  readonly fileMemberId?: string;
  readonly mimeTypes?: ReadonlyArray<string>;
}) {
  const db = yield* PrismaService;

  const conversationId = createId();
  const queuedMessageId = createId();
  const attachmentIds = Array.from({ length: options.attachmentCount }, () => createId());

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Queued delivery",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: "gpt-5.5",
    },
  });

  yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      id: queuedMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      kind: "Queued",
      status: "Claimed",
      content: doc,
      position: "a1",
      attachmentIds,
    },
  });

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: queuedMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: doc,
    },
  });

  yield* Effect.forEach(
    attachmentIds,
    (id, position) =>
      db.fileUpload.create({
        data: {
          id,
          fileName: `queued-${position}.png`,
          mimeType: options.mimeTypes?.[position] ?? "image/png",
          fileSize: position + 1,
          memberId: options.fileMemberId ?? BRUNO_MEMBER_ID,
          uploadLocation: null,
          locationId: queuedMessageId,
          bucket: "attachments",
          objectUrl: `${REINTERSECT_ORG_ID}/${conversationId}/${queuedMessageId}/${id}-queued.png`,
          status: "Uploaded",
          agentAttachmentSource: "Picker",
        },
      }),
    { discard: true },
  );

  return { conversationId, queuedMessageId, attachmentIds };
});

const delivery = (conversationId: string, queuedMessageId: string) => ({
  queuedMessageId,
  conversationId,
  memberId: BRUNO_MEMBER_ID,
  organizationId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
});

describe("commitQueuedMessageAttachments", () => {
  it.effect(
    "commits the queued row's attachments in order under the delivered message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, queuedMessageId, attachmentIds } = yield* seedQueuedDelivery({
          attachmentCount: 2,
        });

        const committed = yield* commitQueuedMessageAttachments(
          delivery(conversationId, queuedMessageId),
        );

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId: queuedMessageId },
          orderBy: { position: "asc" },
        });

        expect(relations.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(committed).toStrictEqual(attachmentIds);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "fails without committing anything when a file no longer belongs to the author",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, queuedMessageId } = yield* seedQueuedDelivery({
          attachmentCount: 1,
          fileMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* commitQueuedMessageAttachments(
          delivery(conversationId, queuedMessageId),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new QueuedAttachmentsUnavailableError({ queuedMessageId, attachmentCount: 1 })),
        );
        expect(
          yield* db.memberAgentConversationAttachment.findMany({
            where: { userMessageId: queuedMessageId },
          }),
        ).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does nothing for a queued row without attachments",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, queuedMessageId } = yield* seedQueuedDelivery({
          attachmentCount: 0,
        });

        expect(
          yield* commitQueuedMessageAttachments(delivery(conversationId, queuedMessageId)),
        ).toStrictEqual([]);

        expect(
          yield* db.memberAgentConversationAttachment.findMany({
            where: { userMessageId: queuedMessageId },
          }),
        ).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("commitQueuedMessageAttachments video ingest", () => {
  const withRecordingScheduler = Effect.provide(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      VideoSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
    ),
  );

  it.effect(
    "schedules one ingest per committed video and none for images",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;
      const { conversationId, queuedMessageId, attachmentIds } = yield* seedQueuedDelivery({
        attachmentCount: 2,
        mimeTypes: ["image/png", "video/mp4"],
      });

      yield* commitQueuedMessageAttachments(delivery(conversationId, queuedMessageId));

      expect(
        (yield* bgJobs.getScheduledJobs)
          .filter(({ jobId }) => jobId === "ingest-video-to-mux")
          .map(({ payload }) => payload),
      ).toStrictEqual([{ fileUploadId: attachmentIds[1] }]);
    }, withRecordingScheduler),
  );

  it.effect(
    "commits the attachments when the ingest cannot be scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, queuedMessageId, attachmentIds } = yield* seedQueuedDelivery({
          attachmentCount: 1,
          mimeTypes: ["video/mp4"],
        });

        expect(
          yield* commitQueuedMessageAttachments(delivery(conversationId, queuedMessageId)),
        ).toStrictEqual(attachmentIds);
        expect(
          (yield* db.memberAgentConversationAttachment.findMany({
            where: { userMessageId: queuedMessageId },
          })).map(({ fileUploadId }) => fileUploadId),
        ).toStrictEqual(attachmentIds);
      },
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          Layer.succeed(VideoScheduling, {
            scheduleIngest: (fileUploadId) =>
              Effect.fail(
                new AddJobError({
                  jobId: "ingest-video-to-mux",
                  originalError: Option.some(fileUploadId),
                }),
              ),
            scheduleTranscriptFetch: () => Effect.void,
          }),
        ),
      ),
    ),
  );
});
