import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Layer } from "effect";
import { createFileUpload, createServerTestLayer, testPostId } from "#__test__/index";
import {
  createDownloadShareId,
  resolveDownloadLink,
  storeDownloadLink,
} from "#utils/downloadLinks";
import { FILE_DOWNLOAD_RATE_LIMIT } from "#utils/fileDownload";

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const storeLinkForFile = Effect.fn("test.storeLinkForFile")(function* (fileId: string) {
  const shareId = createDownloadShareId();
  yield* storeDownloadLink(shareId, { fileId });
  return shareId;
});

const expectExpired = (error: { readonly _tag: string }) => {
  expect(error._tag).toBe("NotFoundError");
};

describe("resolveDownloadLink", () => {
  it.effect(
    "returns the same expired error for an unknown share id",
    Effect.fn(function* () {
      const error = yield* resolveDownloadLink({
        shareId: createDownloadShareId(),
        userId: FABIA_USER_ID,
      }).pipe(Effect.flip);

      expectExpired(error);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "allows a workspace member outside the file's circle to resolve the link",
    Effect.fn(function* () {
      const file = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const shareId = yield* storeLinkForFile(file.id);

      const resolved = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID });

      expect(resolved.id).toBe(file.id);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "returns the same expired error for an unassociated upload",
    Effect.fn(function* () {
      const file = yield* createFileUpload();
      const shareId = yield* storeLinkForFile(file.id);

      const error = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID }).pipe(
        Effect.flip,
      );

      expectExpired(error);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "returns the same expired error when the file's Post is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const postId = testPostId(1);
      const file = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });
      const shareId = yield* storeLinkForFile(file.id);

      yield* db.teamMessageBoardPost.delete({ where: { id: postId } });
      const error = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID }).pipe(
        Effect.flip,
      );

      expectExpired(error);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "returns the same expired error for a pruned file",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const file = yield* createFileUpload({ status: "MarkedForDeletion" });
      const shareId = yield* storeLinkForFile(file.id);

      const error = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID }).pipe(
        Effect.flip,
      );

      expectExpired(error);
      expect(yield* db.fileUpload.findUnique({ where: { id: file.id } })).not.toBeNull();
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "returns the same expired error when the file workspace is unpaid",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const file = yield* createFileUpload({
        memberId: FABIA_MEMBER_ID,
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const shareId = yield* storeLinkForFile(file.id);

      yield* db.subscription.updateMany({
        where: { referenceId: REINTERSECT_ORG_ID },
        data: { status: "canceled", trialEnd: new Date(0) },
      });

      const error = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID }).pipe(
        Effect.flip,
      );

      expectExpired(error);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "does not charge bandwidth until after access is authorized",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const file = yield* createFileUpload({
        fileSize: FILE_DOWNLOAD_RATE_LIMIT,
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const shareId = yield* storeLinkForFile(file.id);
      const outsiderUserId = createId();
      const outsiderOrganizationId = createId();

      yield* db.user.create({
        data: {
          id: outsiderUserId,
          name: "Outside User",
          email: `${outsiderUserId}@example.com`,
          emailVerified: true,
        },
      });
      yield* db.organization.create({
        data: {
          id: outsiderOrganizationId,
          name: "Outside Workspace",
        },
      });
      yield* db.member.create({
        data: {
          id: createId(),
          organizationId: outsiderOrganizationId,
          userId: outsiderUserId,
          role: "member",
        },
      });

      const denied = yield* resolveDownloadLink({ shareId, userId: outsiderUserId }).pipe(
        Effect.flip,
      );
      expectExpired(denied);

      yield* db.member.create({
        data: {
          id: createId(),
          organizationId: REINTERSECT_ORG_ID,
          userId: outsiderUserId,
          role: "member",
        },
      });

      const resolved = yield* resolveDownloadLink({ shareId, userId: outsiderUserId });
      expect(resolved.id).toBe(file.id);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "charges successful resolutions to the requester's bandwidth bucket",
    Effect.fn(function* () {
      const file = yield* createFileUpload({
        fileSize: FILE_DOWNLOAD_RATE_LIMIT,
        memberId: FABIA_MEMBER_ID,
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const shareId = yield* storeLinkForFile(file.id);

      const resolved = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID });
      expect(resolved.id).toBe(file.id);

      const error = yield* resolveDownloadLink({ shareId, userId: FABIA_USER_ID }).pipe(
        Effect.flip,
      );
      expect(error._tag).toBe("RateLimitError");
    }, Effect.provide(createTestLayer())),
  );
});
