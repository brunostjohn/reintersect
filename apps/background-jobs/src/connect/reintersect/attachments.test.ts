import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Test } from "@reintersect/effect/test";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { connectCopyId } from "#connect/copies/create";
import { stageCopies } from "#connect/copies/stage";
import {
  createOriginUpload,
  createSourceConversation,
  fileNode,
  imageNode,
  momentNode,
  VIDEO_ATTRS,
  videoNode,
} from "#connect/copies/testFixtures";
import {
  applyDelivery,
  applyToGuest,
  deliveryFor,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  inTransaction,
  minutesAgo,
  reintersectApplyLayer,
  replicaFor,
  scheduledJobs,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const VIEWER_LINK = /\/connect\/[^/"]+\/[^/"]+/u;

const copyFor = (originFileUploadId: string) =>
  connectCopyId({ originFileUploadId, targetPeerId: GUEST_PEER_ID });

interface OriginAttachment {
  readonly id: string;
  readonly kind: "image" | "file" | "video";
}

const conversationWith = (content: JSONContent, attachments: ReadonlyArray<OriginAttachment>) =>
  Effect.gen(function* () {
    yield* seedConnectedCircles;

    const { postId } = yield* createSourceConversation(content);

    yield* Effect.forEach(
      attachments,
      ({ id, kind }) =>
        createOriginUpload({ id, kind, location: { uploadLocation: "Post", locationId: postId } }),
      { discard: true },
    );

    return postId;
  });

const mirrorOf = (sourcePostId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { replica } = yield* guestMirrorOf(sourcePostId);

    return yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: replica.postId ?? "" },
      select: { id: true, content: true },
    });
  });

const copyStates = (ids: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.findMany({
      where: { id: { in: [...ids] } },
      orderBy: { fileName: "asc" },
      select: { id: true, status: true, uploadLocation: true, locationId: true, memberId: true },
    }),
  );

const copyPlacements = (ids: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, teamId: true, commentId: true },
    }),
  );

const everyAttachment = documentNode([
  paragraphNode([textNode("Start at "), momentNode("originvideo", "Intro")]),
  imageNode("originimage", "Diagram"),
  fileNode("originfile", "plan.pdf"),
  videoNode("originvideo"),
]);

const EVERY_ATTACHMENT: ReadonlyArray<OriginAttachment> = [
  { id: "originimage", kind: "image" },
  { id: "originfile", kind: "file" },
  { id: "originvideo", kind: "video" },
];

describe("mirroring attachments to a Reintersect peer", () => {
  it.effect("renders images, files, videos and moments against the peer's own copies", () =>
    Effect.gen(function* () {
      const postId = yield* conversationWith(everyAttachment, EVERY_ATTACHMENT);
      const outcome = yield* applyToGuest(postId, "insert");
      const mirror = yield* mirrorOf(postId);
      const copies = yield* copyStates([
        copyFor("originimage"),
        copyFor("originfile"),
        copyFor("originvideo"),
      ]);
      const jobs = yield* scheduledJobs;

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(mirror.content).toEqual(
        documentNode([
          paragraphNode([textNode("Start at "), momentNode(copyFor("originvideo"), "Intro")]),
          imageNode(copyFor("originimage"), "Diagram"),
          fileNode(copyFor("originfile"), "plan.pdf"),
          { type: "video", attrs: { id: copyFor("originvideo"), ...VIDEO_ATTRS } },
        ]),
      );
      expect(copies).toEqual(
        Array.map(
          [copyFor("originimage"), copyFor("originfile"), copyFor("originvideo")],
          (id) => ({
            id,
            status: "Uploaded",
            uploadLocation: "Post",
            locationId: mirror.id,
            memberId: GUEST_MEMBER_ID,
          }),
        ),
      );
      expect(jobs).toEqual(
        expect.arrayContaining([
          ...Array.map(copies, ({ id }) =>
            expect.objectContaining({
              jobId: "sync-asset-to-meilisearch",
              payload: { fileUploadId: id },
            }),
          ),
          expect.objectContaining({
            jobId: "transform-image",
            payload: { target: { _tag: "file", fileUploadId: copyFor("originimage") } },
          }),
        ]),
      );
      expect(JSON.stringify(mirror.content)).not.toMatch(VIEWER_LINK);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("files a peer's copies under its circle and, for a reply, under the message", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      const postId = yield* conversationWith(documentNode([imageNode("originimage", "Diagram")]), [
        { id: "originimage", kind: "image" },
      ]);

      expect(yield* applyToGuest(postId, "insert")).toEqual(ApplyOutcome.delivered());

      const reply = yield* inTransaction((tx) =>
        writer.appendReply({
          tx,
          postId,
          authorActorId: BRUNO_MEMBER_ID,
          content: documentNode([fileNode("originfile", "plan.pdf")]),
          createdAt: minutesAgo(5),
        }),
      );

      yield* createOriginUpload({
        id: "originfile",
        kind: "file",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });

      expect(yield* applyToGuest(reply.commentId, "insert")).toEqual(ApplyOutcome.delivered());

      const { replica } = yield* guestMirrorOf(reply.commentId);
      const placements = yield* copyPlacements([copyFor("originimage"), copyFor("originfile")]);

      expect(replica.commentId).not.toBeNull();
      expect(placements).toEqual(
        expect.arrayContaining([
          { id: copyFor("originimage"), teamId: GUEST_TEAM_ID, commentId: null },
          { id: copyFor("originfile"), teamId: GUEST_TEAM_ID, commentId: replica.commentId },
        ]),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("reuses copies staged by an attempt that never committed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const content = documentNode([imageNode("originimage", "Diagram")]);
      const postId = yield* conversationWith(content, [{ id: "originimage", kind: "image" }]);
      const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
        where: { id: GUEST_PEER_ID },
      });

      yield* stageCopies({
        targetPeer,
        sourceOrgId: REINTERSECT_ORG_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
        source: { uploadLocation: "Post", locationId: postId },
        documents: [content],
      });

      const first = yield* applyToGuest(postId, "insert");
      const redelivered = yield* applyToGuest(postId, "insert");
      const copies = yield* db.fileUpload.count({
        where: { memberId: GUEST_MEMBER_ID, fileName: "diagram.png" },
      });

      expect(first).toEqual(ApplyOutcome.delivered());
      expect(redelivered).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(copies).toBe(1);
      expect(yield* s3.getCopiedFiles).toHaveLength(1);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("copies attachments an edit adds and releases the ones it removes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* conversationWith(
        documentNode([imageNode("originimage", "Diagram"), fileNode("originfile", "plan.pdf")]),
        [
          { id: "originimage", kind: "image" },
          { id: "originfile", kind: "file" },
        ],
      );

      expect(yield* applyToGuest(postId, "insert")).toEqual(ApplyOutcome.delivered());

      yield* createOriginUpload({
        id: "originchart",
        kind: "image",
        location: { uploadLocation: "Post", locationId: postId },
      });
      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: {
          content: documentNode([
            imageNode("originimage", "Diagram"),
            imageNode("originchart", "Chart"),
          ]),
          editedAt: minutesAgo(1),
        },
      });

      const outcome = yield* applyToGuest(postId, "update");
      const mirror = yield* mirrorOf(postId);
      const states = yield* copyStates([
        copyFor("originimage"),
        copyFor("originfile"),
        copyFor("originchart"),
      ]);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(mirror.content).toEqual(
        documentNode([
          imageNode(copyFor("originimage"), "Diagram"),
          imageNode(copyFor("originchart"), "Chart"),
        ]),
      );
      expect(Array.map(states, ({ id, status }) => [id, status])).toEqual(
        expect.arrayContaining([
          [copyFor("originimage"), "Uploaded"],
          [copyFor("originchart"), "Uploaded"],
          [copyFor("originfile"), "MarkedForDeletion"],
        ]),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("releases the peer's copies when the origin retracts the conversation", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      const postId = yield* conversationWith(
        documentNode([imageNode("originimage", "Diagram"), videoNode("originvideo")]),
        [
          { id: "originimage", kind: "image" },
          { id: "originvideo", kind: "video" },
        ],
      );

      expect(yield* applyToGuest(postId, "insert")).toEqual(ApplyOutcome.delivered());

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));

      const outcome = yield* applyToGuest(postId, "delete");
      const states = yield* copyStates([copyFor("originimage"), copyFor("originvideo")]);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(states, ({ status }) => status)).toEqual([
        "MarkedForDeletion",
        "MarkedForDeletion",
      ]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("points a peer's moment back at the origin's own video", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      const postId = yield* conversationWith(documentNode([videoNode("originvideo")]), [
        { id: "originvideo", kind: "video" },
      ]);

      expect(yield* applyToGuest(postId, "insert")).toEqual(ApplyOutcome.delivered());

      const mirror = yield* mirrorOf(postId);
      const guestReply = yield* inTransaction((tx) =>
        writer.appendReply({
          tx,
          postId: mirror.id,
          authorActorId: GUEST_MEMBER_ID,
          content: documentNode([
            paragraphNode([textNode("Loved "), momentNode(copyFor("originvideo"), "Intro")]),
          ]),
          createdAt: minutesAgo(5),
        }),
      );
      const outcome = yield* applyDelivery(
        yield* deliveryFor({
          sourceRowId: guestReply.commentId,
          op: "insert",
          targetPeerId: HOST_PEER_ID,
        }),
      );
      const { replica } = yield* replicaFor({
        originPeerId: GUEST_PEER_ID,
        originRowId: guestReply.commentId,
        peerId: HOST_PEER_ID,
      });
      const hostReply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: replica.commentId ?? "" },
        select: { content: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(hostReply.content).toEqual(
        documentNode([paragraphNode([textNode("Loved "), momentNode("originvideo", "Intro")])]),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
