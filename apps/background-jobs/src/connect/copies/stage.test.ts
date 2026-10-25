import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { S3Test } from "@reintersect/effect/test";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, HashMap, HashSet, Layer, Option } from "effect";
import { connectCopyId } from "#connect/copies/create";
import { stageCopies } from "#connect/copies/stage";
import {
  createOriginUpload,
  createSourceConversation,
  imageNode,
  momentNode,
  ORIGIN_PLAYBACK_ID,
  videoNode,
} from "#connect/copies/testFixtures";
import {
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  reintersectApplyLayer,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ConnectApplyRetryableError } from "#connect/types";

const copyFor = (originFileUploadId: string) =>
  connectCopyId({ originFileUploadId, targetPeerId: GUEST_PEER_ID });

const stageForGuest = (postId: string, content: JSONContent) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: GUEST_PEER_ID },
    });

    return yield* stageCopies({
      targetPeer,
      sourceOrgId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: { uploadLocation: "Post", locationId: postId },
      documents: [content],
    });
  });

const conversationWith = (content: JSONContent) =>
  Effect.gen(function* () {
    yield* seedConnectedCircles;

    const { postId } = yield* createSourceConversation(content);

    return postId;
  });

const MissingSourceObject = Layer.effect(
  S3Service,
  Effect.map(S3Service, (s3) =>
    S3Service.make({
      ...s3,
      copyFile: () =>
        Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "gone" }) })),
    }),
  ),
);

describe("stageCopies", () => {
  it.effect("copies a file into the peer workspace once, owned by one of its members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const content = documentNode([imageNode("originimage", "Diagram")]);
      const postId = yield* conversationWith(content);

      yield* createOriginUpload({
        id: "originimage",
        kind: "image",
        location: { uploadLocation: "Post", locationId: postId },
      });

      const first = yield* stageForGuest(postId, content);
      const retried = yield* stageForGuest(postId, content);
      const copyId = copyFor("originimage");
      const copy = yield* db.fileUpload.findUniqueOrThrow({ where: { id: copyId } });

      expect(HashMap.toEntries(first.targets)).toEqual([["originimage", copyId]]);
      expect(HashSet.toValues(first.owned)).toEqual([copyId]);
      expect(HashMap.toEntries(retried.targets)).toEqual([["originimage", copyId]]);
      expect(copy).toMatchObject({
        memberId: GUEST_MEMBER_ID,
        fileName: "diagram.png",
        mimeType: "image/png",
        bucket: "aphrodite",
        objectUrl: `${SANDBOX_ORG_ID}/files/${copyId}`,
        status: "Pending",
        uploadLocation: null,
        transformStatus: "Pending",
        width: 800,
        height: 600,
      });
      expect(yield* s3.getCopiedFiles).toEqual([
        {
          sourceBucket: "aphrodite",
          sourceKey: `${REINTERSECT_ORG_ID}/files/originimage`,
          bucket: "aphrodite",
          key: `${SANDBOX_ORG_ID}/files/${copyId}`,
        },
      ]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("gives a video a new row that plays the same Mux asset", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const content = documentNode([videoNode("originvideo")]);
      const postId = yield* conversationWith(content);

      yield* createOriginUpload({
        id: "originvideo",
        kind: "video",
        location: { uploadLocation: "Post", locationId: postId },
      });
      yield* stageForGuest(postId, content);

      const copyId = copyFor("originvideo");
      const copy = yield* db.videoAsset.findUniqueOrThrow({
        where: { fileUploadId: copyId },
        include: { cues: { orderBy: { seq: "asc" }, select: { seq: true, text: true } } },
      });
      const file = yield* db.fileUpload.findUniqueOrThrow({ where: { id: copyId } });

      expect(copy).toMatchObject({
        orgId: SANDBOX_ORG_ID,
        playbackId: ORIGIN_PLAYBACK_ID,
        muxAssetId: null,
        muxUploadId: null,
        status: "Ready",
        transcriptStatus: "Ready",
        staticRenditionStatus: "Ready",
        cues: [
          { seq: 0, text: "Welcome to the walkthrough." },
          { seq: 1, text: "Here is the plan." },
        ],
      });
      expect(file).toMatchObject({ bucket: "mux", memberId: GUEST_MEMBER_ID, status: "Pending" });
      expect(yield* s3.getCopiedFiles, "a video is never re-uploaded").toEqual([]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("waits for a video that is still processing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const content = documentNode([videoNode("originvideo")]);
      const postId = yield* conversationWith(content);

      yield* createOriginUpload({
        id: "originvideo",
        kind: "video",
        location: { uploadLocation: "Post", locationId: postId },
        videoStatus: "Preparing",
      });

      const failure = yield* Effect.flip(stageForGuest(postId, content));

      expect(failure).toEqual(new ConnectApplyRetryableError({ code: "video_processing" }));
      expect(yield* db.fileUpload.count({ where: { id: copyFor("originvideo") } })).toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("only copies uploads that belong to the mirrored row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const content = documentNode([imageNode("strayimage", "Stray")]);
      const postId = yield* conversationWith(content);

      yield* createOriginUpload({
        id: "strayimage",
        kind: "image",
        location: { uploadLocation: "Post", locationId: "another-post" },
      });

      const staged = yield* stageForGuest(postId, content);

      expect(HashMap.size(staged.targets)).toBe(0);
      expect(yield* db.fileUpload.count({ where: { id: copyFor("strayimage") } })).toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("never copies a voice memo's audio to the peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const content = documentNode([
        imageNode("originimage", "Diagram"),
        {
          type: "voiceMemo",
          attrs: {
            id: "originmemo",
            durationMs: 4000,
            peaks: [],
            mimeType: "audio/webm",
            size: 1024,
          },
        },
      ]);
      const postId = yield* conversationWith(content);
      yield* createOriginUpload({
        id: "originimage",
        kind: "image",
        location: { uploadLocation: "Post", locationId: postId },
      });
      yield* createOriginUpload({
        id: "originmemo",
        kind: "file",
        location: { uploadLocation: "Post", locationId: postId },
      });

      const staged = yield* stageForGuest(postId, content);

      expect(HashMap.toEntries(staged.targets)).toEqual([["originimage", copyFor("originimage")]]);
      expect(yield* db.fileUpload.count({ where: { id: copyFor("originmemo") } })).toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("links a moment to the video the peer already plays", () =>
    Effect.gen(function* () {
      const content = documentNode([
        paragraphNode([textNode("At "), momentNode("originvideo", "Intro")]),
      ]);
      const postId = yield* conversationWith(content);

      yield* createOriginUpload({
        id: "originvideo",
        kind: "video",
        location: { uploadLocation: "Post", locationId: "earlier-post" },
      });
      yield* createOriginUpload({
        id: "guestvideo",
        kind: "video",
        location: { uploadLocation: "Post", locationId: "guest-post" },
        orgId: SANDBOX_ORG_ID,
        memberId: GUEST_MEMBER_ID,
        muxAssetId: null,
      });

      const staged = yield* stageForGuest(postId, content);

      expect(HashMap.toEntries(staged.targets)).toEqual([["originvideo", "guestvideo"]]);
      expect(HashSet.size(staged.owned), "a linked video is never attached here").toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("names an upload whose stored object is gone instead of copying it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const content = documentNode([imageNode("originimage", "Diagram")]);
      const postId = yield* conversationWith(content);

      yield* createOriginUpload({
        id: "originimage",
        kind: "image",
        location: { uploadLocation: "Post", locationId: postId },
      });

      const staged = yield* stageForGuest(postId, content);

      expect(Option.isNone(HashMap.get(staged.targets, "originimage"))).toBe(true);
      expect(yield* db.fileUpload.count({ where: { id: copyFor("originimage") } })).toBe(0);
    }).pipe(Effect.provide(MissingSourceObject.pipe(Layer.provideMerge(reintersectApplyLayer)))),
  );
});
