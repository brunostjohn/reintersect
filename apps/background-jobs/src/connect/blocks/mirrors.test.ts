import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  BLOCK_SUMMARY_AT_INSERT,
  BLOCK_TITLE,
  connectBlockNode,
  renderConnectBlock,
  SLOT_TEXT,
  seedConnectBlock,
  seedConnectBlockApp,
} from "#connect/blocks/testFixtures";
import { createOriginUpload } from "#connect/copies/testFixtures";
import { integrationBlockMirrorId } from "#connect/ids";
import {
  applyDelivery,
  applyToGuest,
  CONNECTION_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  inTransaction,
  minutesAgo,
  reintersectApplyLayer,
  reintersectChatApplyLayer,
  seedConnectedCircles,
  sendSourceMessage,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const SUMMARY_AT_SEND = "Ship web? Two of three voted.";

interface SourcePostOptions {
  readonly imageAssetId?: string;
}

const sourcePostWithBlock = ({ imageAssetId }: SourcePostOptions = {}) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    yield* seedConnectedCircles;

    const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
    const blockId = createId();
    const { postId } = yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: HOST_TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch plan"),
        content: documentNode([
          paragraphNode([textNode("Vote before Thursday.")]),
          connectBlockNode(app, blockId),
        ]),
        createdAt: minutesAgo(30),
      }),
    );

    yield* seedConnectBlock({
      app,
      id: blockId,
      teamId: HOST_TEAM_ID,
      postId,
      summary: SUMMARY_AT_SEND,
      imageAssetId,
    });

    return {
      app,
      blockId,
      postId,
      mirrorId: integrationBlockMirrorId({ originBlockId: blockId, targetPeerId: GUEST_PEER_ID }),
    };
  });

const queueUpdate = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.create({
      data: {
        connectionId: CONNECTION_ID,
        sourcePeerId: HOST_PEER_ID,
        targetPeerId: GUEST_PEER_ID,
        objectKind: "post",
        op: "update",
        sourceRowId: postId,
        sourceRootId: postId,
      },
    }),
  );

const guestPost = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { replica } = yield* guestMirrorOf(postId);

    return yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: replica.postId ?? "" },
      select: { id: true, content: true, editedAt: true },
    });
  });

const mirrorRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.integrationBlockMirror.findUnique({ where: { id } }));

describe("integration block snapshots for a Reintersect peer", () => {
  it.effect("keeps the block in the copy, pointing at a read-only snapshot", () =>
    Effect.gen(function* () {
      const { app, blockId, postId, mirrorId } = yield* sourcePostWithBlock();

      const outcome = yield* applyToGuest(postId, "insert");
      const copy = yield* guestPost(postId);
      const mirror = yield* mirrorRow(mirrorId);
      const content = JSON.stringify(copy.content);
      const tree = JSON.stringify(mirror?.tree);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(copy.content).toEqual(
        documentNode([
          paragraphNode([textNode("Vote before Thursday.")]),
          {
            type: "integrationBlock",
            attrs: {
              blockId: mirrorId,
              appId: app.appId,
              blockType: "go-no-go",
              title: BLOCK_TITLE,
              summary: BLOCK_SUMMARY_AT_INSERT,
            },
          },
        ]),
      );
      expect(content).not.toContain(blockId);
      expect(mirror).toMatchObject({
        originBlockId: blockId,
        peerId: GUEST_PEER_ID,
        teamId: GUEST_TEAM_ID,
        postId: copy.id,
        commentId: null,
        appId: app.appId,
        appName: "Acme Deploys",
        appSystem: false,
        originWorkspaceName: expect.any(String),
        title: BLOCK_TITLE,
        summary: SUMMARY_AT_SEND,
        revision: 1,
        final: false,
      });
      expect(tree).toContain(SUMMARY_AT_SEND);
      expect(tree).toContain("Promote");
      expect(tree).not.toMatch(/"ref"/u);
      expect(tree).not.toContain("uiAudienceSlot");
      expect(tree).not.toContain(SLOT_TEXT);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect(
    "marks the snapshot of a block Reintersect's agent made, so peers drop its attribution",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { app, postId, mirrorId } = yield* sourcePostWithBlock();

        yield* db.app.update({ where: { id: app.appId }, data: { system: true } });
        yield* applyToGuest(postId, "insert");

        expect(yield* mirrorRow(mirrorId)).toMatchObject({ appId: app.appId, appSystem: true });
      }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("refreshes the snapshot through the post's lane without marking the copy edited", () =>
    Effect.gen(function* () {
      const { blockId, postId, mirrorId } = yield* sourcePostWithBlock();

      yield* applyToGuest(postId, "insert");

      const unchanged = yield* applyDelivery(yield* queueUpdate(postId));

      yield* renderConnectBlock({ id: blockId, summary: "Ship web? Approved." });

      const refreshed = yield* applyDelivery(yield* queueUpdate(postId));
      const mirror = yield* mirrorRow(mirrorId);
      const copy = yield* guestPost(postId);

      expect(unchanged).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(refreshed).toEqual(ApplyOutcome.delivered());
      expect(mirror).toMatchObject({ summary: "Ship web? Approved.", revision: 2 });
      expect(copy.editedAt).toBeNull();
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("copies the block's images into the peer workspace for the snapshot", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const imageId = createId();
      const { blockId, postId, mirrorId } = yield* sourcePostWithBlock({ imageAssetId: imageId });

      yield* createOriginUpload({
        id: imageId,
        kind: "image",
        location: { uploadLocation: "IntegrationBlock", locationId: blockId },
      });
      yield* applyToGuest(postId, "insert");

      const copies = yield* db.fileUpload.findMany({
        where: { uploadLocation: "IntegrationBlockMirror", locationId: mirrorId },
        select: { id: true, status: true },
      });
      const tree = JSON.stringify((yield* mirrorRow(mirrorId))?.tree);

      expect(copies).toHaveLength(1);
      expect(copies[0]?.status).toBe("Uploaded");
      expect(tree).toContain(copies[0]?.id ?? "missing");
      expect(tree).not.toContain(imageId);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("drops the snapshot and its images when the conversation is deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const imageId = createId();
      const { blockId, postId, mirrorId } = yield* sourcePostWithBlock({ imageAssetId: imageId });

      yield* createOriginUpload({
        id: imageId,
        kind: "image",
        location: { uploadLocation: "IntegrationBlock", locationId: blockId },
      });
      yield* applyToGuest(postId, "insert");
      yield* db.teamMessageBoardPost.delete({ where: { id: postId } });

      const outcome = yield* applyToGuest(postId, "delete");
      const copies = yield* db.fileUpload.findMany({
        where: { uploadLocation: "IntegrationBlockMirror", locationId: mirrorId },
        select: { status: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* mirrorRow(mirrorId)).toBeNull();
      expect(copies).toStrictEqual([{ status: "MarkedForDeletion" }]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("removes the snapshot when the block leaves the conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, mirrorId } = yield* sourcePostWithBlock();

      yield* applyToGuest(postId, "insert");
      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { content: textDocument("No block any more"), editedAt: minutesAgo(1) },
      });

      const outcome = yield* applyToGuest(postId, "update");

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* mirrorRow(mirrorId)).toBeNull();
      expect(JSON.stringify((yield* guestPost(postId)).content)).toContain("No block any more");
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});

const sourceChatMessageWithBlock = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConnectedCircles;

  const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
  const blockId = createId();
  const { commentId } = yield* sendSourceMessage({
    text: "Vote before Thursday.",
    content: documentNode([
      paragraphNode([textNode("Vote before Thursday.")]),
      connectBlockNode(app, blockId),
    ]),
    createdAt: minutesAgo(5),
  });

  yield* seedConnectBlock({
    app,
    id: blockId,
    teamId: HOST_TEAM_ID,
    postId: null,
    commentId,
    summary: SUMMARY_AT_SEND,
  });
  yield* applyToGuest(commentId, "insert");
  yield* db.connectDelivery.updateMany({
    where: { sourceRowId: commentId, targetPeerId: GUEST_PEER_ID },
    data: { state: "delivered" },
  });

  return {
    blockId,
    commentId,
    mirrorId: integrationBlockMirrorId({ originBlockId: blockId, targetPeerId: GUEST_PEER_ID }),
  };
});

const guestChatCopy = (commentId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { replica } = yield* guestMirrorOf(commentId);

    return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id: replica.commentId ?? "" },
      select: { id: true, content: true, editedAt: true },
    });
  });

describe("integration block snapshots in a mirrored chat message", () => {
  it.effect("lands a live snapshot on the unfiled copy of the message", () =>
    Effect.gen(function* () {
      const { blockId, commentId, mirrorId } = yield* sourceChatMessageWithBlock;

      const copy = yield* guestChatCopy(commentId);
      const content = JSON.stringify(copy.content);

      expect(content).toContain(mirrorId);
      expect(content).not.toContain(blockId);
      expect(yield* mirrorRow(mirrorId)).toMatchObject({
        originBlockId: blockId,
        peerId: GUEST_PEER_ID,
        teamId: GUEST_TEAM_ID,
        postId: null,
        commentId: copy.id,
        summary: SUMMARY_AT_SEND,
        revision: 1,
      });
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("refreshes the snapshot when the block changes, without marking the copy edited", () =>
    Effect.gen(function* () {
      const { blockId, commentId, mirrorId } = yield* sourceChatMessageWithBlock;

      yield* renderConnectBlock({ id: blockId, summary: "Ship web? Approved." });

      const refreshed = yield* applyToGuest(commentId, "update");

      expect(refreshed).toEqual(ApplyOutcome.delivered());
      expect(yield* mirrorRow(mirrorId)).toMatchObject({
        summary: "Ship web? Approved.",
        revision: 2,
      });
      expect((yield* guestChatCopy(commentId)).editedAt).toBeNull();
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );
});
