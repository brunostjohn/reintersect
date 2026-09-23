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
import { Effect, Exit } from "effect";
import { commitQueuedMessageAttachments, QueuedAttachmentsUnavailableError } from "./messageQueue";

const doc = { type: "doc", content: [] } as PrismaJson.TiptapDocument;

const seedQueuedDelivery = Effect.fn("test.seedQueuedDelivery")(function* (options: {
  readonly attachmentCount: number;
  readonly fileMemberId?: string;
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
          mimeType: "image/png",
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
