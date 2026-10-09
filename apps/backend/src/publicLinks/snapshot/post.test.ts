import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import {
  connectViewQuoteKey,
  getPublicLinkPermalink,
  publicLinkFilePath,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { createFileUpload, createServerTestLayer, seedDecision } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase, seedPost, seedReply, seedThreadEvent } from "#connect/viewTestFixtures";
import { buildPostSnapshot } from "./post";

const TestLayer = createServerTestLayer({ seed: true });

const TOKEN = "p".repeat(43);

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<object>) => ({
  type: "paragraph",
  content: [...content],
});

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

const postMention = (id: string, label: string) => ({
  type: "mention",
  attrs: { itemType: "post", id, text: label, emoji: null, contextLabel: null },
});

const replyQuote = (id: string, excerpt: string) => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id },
    anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 },
  },
  content: [paragraph(text(excerpt))],
});

const videoNode = (id: string) => ({
  type: "video",
  attrs: {
    id,
    title: "demo.mp4",
    size: 4096,
    type: "video/mp4",
    durationMs: 42_000,
    aspectRatio: "16:9",
  },
});

describe("public post snapshot", () => {
  it.effect("freezes the post and its public replies with public paths and no live secrets", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privateCircleId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const video = yield* createFileUpload({
        fileName: "demo.mp4",
        mimeType: "video/mp4",
        bucket: "mux",
        width: 1280,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch day",
        createdAt: minutesAfterBase(1),
        content: documentOf(
          paragraph(text("See "), postMention(privatePost.id, "Acquisition shortlist")),
          videoNode(video.id),
        ),
      });
      const opening = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Friday works",
      });

      yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Internal note",
        internal: true,
      });

      const decisionId = yield* seedDecision({
        postId: post.id,
        titleText: "Ship on Friday",
        createdAt: minutesAfterBase(4),
      });
      const resolved = yield* seedThreadEvent({
        postId: post.id,
        kind: "postResolved",
        createdAt: minutesAfterBase(4),
        actorMemberId: BRUNO_MEMBER_ID,
        decisionId,
      });
      const quoting = yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(5),
        text: "Agreed",
        content: documentOf(replyQuote(opening.id, "Friday works")),
      });

      yield* db.fileUpload.update({
        where: { id: video.id },
        data: { uploadLocation: "Post", locationId: post.id },
      });
      yield* db.videoAsset.create({
        data: {
          fileUploadId: video.id,
          orgId: REINTERSECT_ORG_ID,
          playbackId: "pb_demo",
          status: "Ready",
          durationMs: 42_000,
          aspectRatio: "16:9",
        },
      });

      const { payload, media } = yield* buildPostSnapshot({
        link: { postId: post.id, includeReplies: true },
        token: TOKEN,
      });
      const videoBase = publicLinkFilePath({ token: TOKEN, fileId: video.id });
      const pageUrl = getPublicLinkPermalink({ origin: shareUrl, kind: "post", token: TOKEN });

      expect(payload.replies?.items).toMatchObject([
        { kind: "reply", id: opening.id },
        { kind: "event", id: resolved.id, eventKind: "postResolved", decisionId },
        { kind: "reply", id: quoting.id },
      ]);
      expect(payload.replies).toMatchObject({
        previousCursor: null,
        nextCursor: null,
        anchorId: null,
      });
      expect(
        payload.replies?.resources.quotes[connectViewQuoteKey({ kind: "reply", id: opening.id })],
      ).toMatchObject({ visible: true, viewerPath: `#reply-${opening.id}` });
      expect(payload.conversation).toMatchObject({
        replyCount: 2,
        callIds: [],
        decision: { id: decisionId, url: `${pageUrl}#decision` },
      });
      expect(Array.map(payload.conversation.participants, ({ id }) => id).sort()).toStrictEqual(
        [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
      );
      expect(payload.conversation.resources.files[video.id]).toMatchObject({
        kind: "video",
        url: `${videoBase}?download=1`,
      });
      expect(payload.conversation.resources.videos[video.id]).toMatchObject({
        playbackId: null,
        tokens: null,
        expiresAt: null,
        posterUrl: `${videoBase}?w=1280&f=webp`,
      });
      expect(media).toStrictEqual([
        { fileId: video.id, kind: "videoPoster", name: "demo.mp4", size: 1024 },
      ]);

      const serialized = JSON.stringify(payload);

      expect(serialized).not.toContain("/connect/");
      expect(serialized).not.toContain("joinUrl");
      expect(serialized).not.toContain("pb_demo");
      expect(serialized).not.toContain("token:video");
      expect(serialized).not.toContain("Internal note");
      expect(serialized).not.toContain(privatePost.id);
      expect(serialized).not.toContain("Acquisition shortlist");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves replies out when the link does not include them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch day",
        createdAt: minutesAfterBase(0),
      });
      const reply = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Friday works",
      });

      yield* db.teamMessageBoardPost.update({
        where: { id: post.id },
        data: { content: documentOf(replyQuote(reply.id, "Friday works")) },
      });

      const { payload } = yield* buildPostSnapshot({
        link: { postId: post.id, includeReplies: false },
        token: TOKEN,
      });

      expect(payload.replies).toBeNull();
      expect(payload.conversation).toMatchObject({ replyCount: 0, participants: [] });
      expect(
        payload.conversation.resources.quotes[connectViewQuoteKey({ kind: "reply", id: reply.id })],
      ).toMatchObject({ visible: true, viewerPath: "" });
    }).pipe(Effect.provide(TestLayer)),
  );
});
