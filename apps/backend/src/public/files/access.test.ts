import type { ReintersectApiPrincipal } from "@reintersect/api";
import type { FileRow } from "#public/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  type FileUpload,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import { createFileUpload, createServerTestLayer, validParagraphContent } from "#__test__/index";
import { canAccessFile } from "#public/files/access";

const brunoPrincipal = {
  access: "readWrite",
  apiKeyId: "bruno-api-key",
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  workspaceId: REINTERSECT_ORG_ID,
} satisfies ReintersectApiPrincipal;

const fabiaPrincipal = {
  ...brunoPrincipal,
  apiKeyId: "fabia-api-key",
  memberId: FABIA_MEMBER_ID,
  userId: FABIA_USER_ID,
} satisfies ReintersectApiPrincipal;

const fileRow = (file: FileUpload) =>
  ({
    bucket: file.bucket,
    fileName: file.fileName,
    fileSize: file.fileSize,
    id: file.id,
    locationId: file.locationId,
    member: { organizationId: REINTERSECT_ORG_ID },
    memberId: file.memberId,
    mimeType: file.mimeType,
    objectUrl: file.objectUrl,
    status: file.status,
    uploadLocation: file.uploadLocation,
  }) satisfies FileRow;

const createReply = Effect.fn("test.publicFiles.createReply")(function* (postId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
      postId,
    },
  });

  return id;
});

const TestLayer = createServerTestLayer({ seed: true });

describe("public file access", () => {
  it.effect("limits unassociated uploads to their owner in the same workspace", () =>
    Effect.gen(function* () {
      const upload = fileRow(yield* createFileUpload());

      expect(yield* canAccessFile(upload, brunoPrincipal)).toBe(true);
      expect(yield* canAccessFile(upload, fabiaPrincipal)).toBe(false);
      expect(
        yield* canAccessFile(upload, {
          ...brunoPrincipal,
          workspaceId: "another-workspace",
        }),
      ).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("authorizes comment assets through current circle membership", () =>
    Effect.gen(function* () {
      const sharedReplyId = yield* createReply(ALL_HANDS_DISCUSSION_POST_ID);
      const shared = fileRow(
        yield* createFileUpload({ uploadLocation: "Comment", locationId: sharedReplyId }),
      );

      expect(yield* canAccessFile(shared, brunoPrincipal)).toBe(true);
      expect(yield* canAccessFile(shared, fabiaPrincipal)).toBe(true);

      const privateReplyId = yield* createReply(testPostId(0));
      const inaccessible = fileRow(
        yield* createFileUpload({ uploadLocation: "Comment", locationId: privateReplyId }),
      );

      expect(yield* canAccessFile(inaccessible, fabiaPrincipal)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("authorizes post assets by membership and rejects message assets", () =>
    Effect.gen(function* () {
      const postAsset = fileRow(
        yield* createFileUpload({ uploadLocation: "Post", locationId: testPostId(0) }),
      );
      const messageAsset = fileRow(
        yield* createFileUpload({ uploadLocation: "Message", locationId: createId() }),
      );

      expect(yield* canAccessFile(postAsset, brunoPrincipal)).toBe(true);
      expect(yield* canAccessFile(postAsset, fabiaPrincipal)).toBe(false);
      expect(yield* canAccessFile(messageAsset, brunoPrincipal)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects draft assets for public API principals", () =>
    Effect.gen(function* () {
      const draftAsset = fileRow(
        yield* createFileUpload({ uploadLocation: "PostDraft", locationId: createId() }),
      );

      expect(yield* canAccessFile(draftAsset, brunoPrincipal)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );
});
