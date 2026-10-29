import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  testPostId,
} from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  grantMemberShare,
  seedConversation,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { Audience, ChatReaders, ToolAudience } from "#ai/tools/audience";
import { loadChatReaders } from "#ai/tools/chatReaders";
import { loadAccessibleAsset } from "./accessibleAsset";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const testLayer = Layer.merge(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(CurrentUser, brunoContext),
);

const inAllHands = Effect.provideService(
  ToolAudience,
  Audience.Circle({
    allowedCircleIds: [ALL_HANDS_TEAM_ID],
    circleId: ALL_HANDS_TEAM_ID,
    sourcePostId: ALL_HANDS_DISCUSSION_POST_ID,
    sourceReplyId: Option.none(),
  }),
);

interface UploadOptions {
  readonly memberId: string;
  readonly locationId?: string;
  readonly uploadLocation?: "Comment" | "Message" | "Post" | "PostDraft";
}

const createUpload = Effect.fn("test.createUpload")(function* ({
  locationId,
  memberId,
  uploadLocation,
}: UploadOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.fileUpload.create({
    data: {
      id,
      bucket: "attachments",
      fileName: `${id}.png`,
      fileSize: 24,
      locationId,
      memberId,
      mimeType: "image/png",
      objectUrl: `${id}.png`,
      status: "Uploaded",
      uploadLocation,
      ...(uploadLocation === undefined && { agentAttachmentSource: "Picker" as const }),
    },
  });

  return id;
});

const attachToConversation = Effect.fn("test.attachToConversation")(function* (
  ownerMemberId: string,
) {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({ lastMessageAt: at(1), memberId: ownerMemberId });
  const fileId = yield* createUpload({ memberId: ownerMemberId });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: createId(),
      authorId: ownerMemberId,
      content: doc("Have a look at this."),
      conversationId,
      attachments: { create: { fileUploadId: fileId, position: 0 } },
    },
  });

  return { conversationId, fileId };
});

const seedFiles = Effect.gen(function* () {
  const db = yield* PrismaService;

  const allowedReplyId = createId();
  const outsideReplyId = createId();
  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: allowedReplyId,
        authorId: BRUNO_MEMBER_ID,
        content: doc("Attached."),
        postId: ALL_HANDS_DISCUSSION_POST_ID,
      },
      {
        id: outsideReplyId,
        authorId: BRUNO_MEMBER_ID,
        content: doc("Attached."),
        postId: testPostId(0),
      },
    ],
  });
  const messageId = createId();
  yield* db.memberChatMessage.create({
    data: {
      id: messageId,
      content: doc("Private."),
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
    },
  });
  const draftId = createId();
  yield* db.postDraft.create({
    data: { id: draftId, content: doc("Draft."), memberId: BRUNO_MEMBER_ID, title: doc("Draft") },
  });

  const ownAgentFile = yield* attachToConversation(BRUNO_MEMBER_ID);
  const sharedAgentFile = yield* attachToConversation(FABIA_MEMBER_ID);
  yield* grantMemberShare({
    conversationId: sharedAgentFile.conversationId,
    memberId: BRUNO_MEMBER_ID,
    permission: "read",
  });
  const circleSharedAgentFile = yield* attachToConversation(FABIA_MEMBER_ID);
  yield* db.sharedCircleToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId: circleSharedAgentFile.conversationId,
      grantedById: FABIA_MEMBER_ID,
      permission: "read",
      teamId: ALL_HANDS_TEAM_ID,
    },
  });

  return {
    allowedPost: yield* createUpload({
      locationId: ALL_HANDS_DISCUSSION_POST_ID,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "Post",
    }),
    allowedReply: yield* createUpload({
      locationId: allowedReplyId,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "Comment",
    }),
    circleSharedAgent: circleSharedAgentFile.fileId,
    directMessage: yield* createUpload({
      locationId: messageId,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "Message",
    }),
    draft: yield* createUpload({
      locationId: draftId,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "PostDraft",
    }),
    outsidePost: yield* createUpload({
      locationId: testPostId(0),
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "Post",
    }),
    outsideReply: yield* createUpload({
      locationId: outsideReplyId,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "Comment",
    }),
    ownAgent: ownAgentFile.fileId,
    ownUnplaced: yield* createUpload({ memberId: BRUNO_MEMBER_ID }),
    sharedAgent: sharedAgentFile.fileId,
    sharedChatId: sharedAgentFile.conversationId,
  };
});

const inSharedChat =
  (conversationId: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(loadChatReaders({ conversationId, user: brunoContext }), (readers) =>
      Effect.provideService(effect, ChatReaders, Option.some(readers)),
    );

const openedId = (assetId: string) => loadAccessibleAsset(assetId).pipe(Effect.map(({ id }) => id));

const refusal = (assetId: string) =>
  loadAccessibleAsset(assetId).pipe(
    Effect.flip,
    Effect.map(({ _tag, message }) => ({ _tag, message: message.replace(assetId, "<id>") })),
  );

describe("loadAccessibleAsset under the caller audience", () => {
  it.effect(
    "opens every file the member can reach through their own access",
    () =>
      Effect.gen(function* () {
        const files = yield* seedFiles;
        const reachable = [
          files.allowedPost,
          files.allowedReply,
          files.directMessage,
          files.draft,
          files.outsidePost,
          files.outsideReply,
          files.ownAgent,
          files.ownUnplaced,
          files.sharedAgent,
        ];

        expect(yield* Effect.forEach(reachable, openedId)).toStrictEqual(reachable);
        expect(yield* refusal("missing-asset")).toMatchObject({ _tag: "AssetNotFoundError" });
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );
});

describe("loadAccessibleAsset under a circle audience", () => {
  it.effect(
    "opens files on conversations and replies in an allowed circle",
    () =>
      Effect.gen(function* () {
        const files = yield* seedFiles;

        expect(yield* openedId(files.allowedPost).pipe(inAllHands)).toBe(files.allowedPost);
        expect(yield* openedId(files.allowedReply).pipe(inAllHands)).toBe(files.allowedReply);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect(
    "refuses every other file exactly as it refuses a missing one",
    () =>
      Effect.gen(function* () {
        const files = yield* seedFiles;
        const refused = [
          files.outsidePost,
          files.outsideReply,
          files.directMessage,
          files.draft,
          files.ownUnplaced,
          files.ownAgent,
          files.sharedAgent,
          files.circleSharedAgent,
        ];

        const missing = yield* refusal("missing-asset").pipe(inAllHands);
        const refusals = yield* Effect.forEach(refused, (assetId) =>
          refusal(assetId).pipe(inAllHands),
        );

        expect(missing).toMatchObject({ _tag: "AssetNotFoundError" });
        expect(refusals).toStrictEqual(Array.map(refused, () => missing));
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );
});

describe("loadAccessibleAsset in a shared agent chat", () => {
  it.effect(
    "opens files every reader can see, including the chat's own attachments",
    () =>
      Effect.gen(function* () {
        const files = yield* seedFiles;
        const shared = inSharedChat(files.sharedChatId);
        const opened = [
          files.allowedPost,
          files.allowedReply,
          files.sharedAgent,
          files.circleSharedAgent,
        ];

        expect(
          yield* Effect.forEach(opened, (assetId) => openedId(assetId).pipe(shared)),
        ).toStrictEqual(opened);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect(
    "refuses files only the asker can see exactly as it refuses a missing one",
    () =>
      Effect.gen(function* () {
        const files = yield* seedFiles;
        const shared = inSharedChat(files.sharedChatId);
        const refused = [
          files.outsidePost,
          files.outsideReply,
          files.directMessage,
          files.draft,
          files.ownUnplaced,
          files.ownAgent,
        ];

        const missing = yield* refusal("missing-asset").pipe(shared);
        const refusals = yield* Effect.forEach(refused, (assetId) => refusal(assetId).pipe(shared));

        expect(missing).toMatchObject({ _tag: "AssetNotFoundError" });
        expect(refusals).toStrictEqual(Array.map(refused, () => missing));
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );
});
