import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Layer } from "effect";
import { createFileUpload, createServerTestLayer, testPostId } from "#__test__/index";
import { prepareFileDownload } from "#utils/fileDownload";

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

describe("prepareFileDownload", () => {
  it.effect(
    "returns a live file when the member can access its location",
    Effect.fn(function* () {
      const file = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: testPostId(0),
      });

      const prepared = yield* prepareFileDownload({
        fileId: file.id,
        memberId: BRUNO_MEMBER_ID,
      });

      expect(prepared.id).toBe(file.id);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "rejects a file whose Post is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const postId = testPostId(0);
      const file = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });

      yield* db.teamMessageBoardPost.delete({ where: { id: postId } });
      const error = yield* prepareFileDownload({
        fileId: file.id,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error._tag).toBe("NotFoundError");
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "applies the agent conversation grant to chat attachments located on their message",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversation = yield* db.memberAgentConversation.create({
        data: {
          id: createId(),
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          sharedWithMembers: { create: { memberId: FABIA_MEMBER_ID, permission: "read" } },
        },
      });
      const userMessage = yield* db.memberAgentConversationUserMessage.create({
        data: { conversationId: conversation.id, authorId: FABIA_MEMBER_ID, content: {} },
      });
      const assistantMessageId = createId();
      const assistantMessage = yield* db.memberAgentConversationAssistantMessage.create({
        data: {
          id: assistantMessageId,
          conversationId: conversation.id,
          message: { id: assistantMessageId, role: "assistant", parts: [] },
        },
      });
      const fabiaUpload = yield* createFileUpload({
        memberId: FABIA_MEMBER_ID,
        uploadLocation: null,
        locationId: userMessage.id,
      });
      const agentUpload = yield* createFileUpload({
        agentAttachmentSource: "Agent",
        uploadLocation: null,
        locationId: assistantMessage.id,
      });

      yield* db.memberAgentConversationAttachment.createMany({
        data: [
          { fileUploadId: fabiaUpload.id, userMessageId: userMessage.id, position: 0 },
          { fileUploadId: agentUpload.id, assistantMessageId: assistantMessage.id, position: 0 },
        ],
      });

      const ownerRead = yield* prepareFileDownload({
        fileId: fabiaUpload.id,
        memberId: BRUNO_MEMBER_ID,
      });
      const sharedRead = yield* prepareFileDownload({
        fileId: agentUpload.id,
        memberId: FABIA_MEMBER_ID,
      });
      const outsiderUserMessageError = yield* prepareFileDownload({
        fileId: fabiaUpload.id,
        memberId: AUSTIN_MEMBER_ID,
      }).pipe(Effect.flip);
      const outsiderAssistantMessageError = yield* prepareFileDownload({
        fileId: agentUpload.id,
        memberId: AUSTIN_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(ownerRead.id).toBe(fabiaUpload.id);
      expect(sharedRead.id).toBe(agentUpload.id);
      expect(outsiderUserMessageError._tag).toBe("NotFoundError");
      expect(outsiderAssistantMessageError._tag).toBe("NotFoundError");
    }, Effect.provide(createTestLayer())),
  );
});
