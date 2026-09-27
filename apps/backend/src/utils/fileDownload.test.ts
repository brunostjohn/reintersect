import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { MuxTest, S3Test } from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { createFileUpload, createServerTestLayer, testPostId } from "#__test__/index";
import {
  createDownloadShareId,
  resolveDownloadLink,
  storeDownloadLink,
} from "#utils/downloadLinks";
import { issueFileDownloadUrl, prepareFileDownload } from "#utils/fileDownload";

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

const PLAYBACK_ID = "playback-quarterly-walkthrough";

const RENDITION_URL = `https://stream.mux.com/${PLAYBACK_ID}/highest.mp4?token=token:video:${PLAYBACK_ID}`;

type RenditionStatus = "Pending" | "Ready";

const seedMuxVideo = Effect.fn("test.seedMuxVideo")(function* (
  staticRenditionStatus: RenditionStatus,
) {
  const db = yield* PrismaService;

  const file = yield* createFileUpload({
    bucket: "mux",
    fileName: "Quarterly planning walkthrough.mov",
    mimeType: "video/quicktime",
    objectUrl: "",
    uploadLocation: "Post",
    locationId: testPostId(0),
  });

  yield* db.videoAsset.create({
    data: {
      fileUploadId: file.id,
      orgId: REINTERSECT_ORG_ID,
      status: "Ready",
      playbackId: PLAYBACK_ID,
      staticRenditionStatus,
    },
  });

  return file;
});

describe("issueFileDownloadUrl", () => {
  it.effect(
    "signs the Mux rendition with an mp4 name once the rendition is ready",
    Effect.fn(function* () {
      const s3 = yield* S3Test;
      const mux = yield* MuxTest;

      const video = yield* seedMuxVideo("Ready");

      const file = yield* prepareFileDownload({ fileId: video.id, memberId: BRUNO_MEMBER_ID });
      const issued = yield* issueFileDownloadUrl({ file });

      expect(issued).toEqual({
        url: RENDITION_URL,
        fileName: "Quarterly planning walkthrough.mp4",
        mimeType: "video/mp4",
        format: "original",
      });
      expect(yield* s3.getSignedFiles).toEqual([]);
      expect(yield* mux.calls).toEqual([
        { operation: "signedStaticRenditionUrl", args: { playbackId: PLAYBACK_ID } },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "reports a Mux video as still processing while its rendition is pending",
    Effect.fn(function* () {
      const s3 = yield* S3Test;
      const video = yield* seedMuxVideo("Pending");

      const file = yield* prepareFileDownload({ fileId: video.id, memberId: BRUNO_MEMBER_ID });
      const exit = yield* issueFileDownloadUrl({ file }).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The video is still processing" })),
      );
      expect(yield* s3.getSignedFiles).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "keeps the stored original for a video in the agent attachments bucket",
    Effect.fn(function* () {
      const s3 = yield* S3Test;
      const mux = yield* MuxTest;

      const video = yield* createFileUpload({
        bucket: "agent-attachments-test",
        fileName: "screen-recording.webm",
        mimeType: "video/webm",
        uploadLocation: "Post",
        locationId: testPostId(0),
      });

      const file = yield* prepareFileDownload({ fileId: video.id, memberId: BRUNO_MEMBER_ID });
      const issued = yield* issueFileDownloadUrl({ file });

      expect(issued).toEqual({
        url: `https://agent-attachments-test.cdn.reintersect.com/${video.objectUrl}`,
        fileName: "screen-recording.webm",
        mimeType: "video/webm",
        format: "original",
      });
      expect(yield* s3.getSignedFiles).toEqual([
        { cdn: "agent-attachments-test", key: video.objectUrl },
      ]);
      expect(yield* mux.calls).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "resolves a share link for a Mux video to the signed rendition",
    Effect.fn(function* () {
      const ready = yield* seedMuxVideo("Ready");
      const pending = yield* seedMuxVideo("Pending");
      const readyShareId = createDownloadShareId();
      const pendingShareId = createDownloadShareId();

      yield* storeDownloadLink(readyShareId, { fileId: ready.id });
      yield* storeDownloadLink(pendingShareId, { fileId: pending.id });
      const readyFile = yield* resolveDownloadLink({
        shareId: readyShareId,
        userId: FABIA_USER_ID,
      });
      const pendingFile = yield* resolveDownloadLink({
        shareId: pendingShareId,
        userId: FABIA_USER_ID,
      });
      const issued = yield* issueFileDownloadUrl({ file: readyFile, expireIn: 300 });
      const pendingExit = yield* issueFileDownloadUrl({ file: pendingFile, expireIn: 300 }).pipe(
        Effect.exit,
      );

      expect(issued).toEqual({
        url: RENDITION_URL,
        fileName: "Quarterly planning walkthrough.mp4",
        mimeType: "video/mp4",
        format: "original",
      });
      expect(pendingExit).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The video is still processing" })),
      );
    }, Effect.provide(createTestLayer())),
  );
});
