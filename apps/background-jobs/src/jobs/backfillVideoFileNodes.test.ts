import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref } from "effect";
import { BackfillVideoFileNodes } from "#jobs/backfillVideoFileNodes";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoScheduling } from "#videos/scheduling";

const POST_ID = "backfill-video-post";

const COMMENT_ID = "backfill-video-reply";

const POST_VIDEO_ID = "backfill-video-post-upload";

const REPLY_VIDEO_ID = "backfill-video-reply-upload";

const IMAGE_ID = "backfill-video-image-upload";

const MUX_VIDEO_ID = "backfill-video-mux-upload";

interface SeedUploadOptions {
  readonly id: string;
  readonly mimeType: string;
  readonly uploadLocation: "Post" | "Comment";
  readonly locationId: string;
  readonly bucket?: "aphrodite" | "apollo" | "mux";
}

const seedUpload = Effect.fn("test.seedUpload")(function* ({
  bucket = "aphrodite",
  ...options
}: SeedUploadOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      ...options,
      bucket,
      fileName: `${options.id}.bin`,
      fileSize: 4096,
      memberId: BRUNO_MEMBER_ID,
      objectUrl: `${REINTERSECT_ORG_ID}/uploads/${options.id}`,
      status: "Uploaded",
    },
  });
});

const fileNode = (id: string, type: string): JSONContent => ({
  type: "file",
  attrs: { id, title: `${id} title`, size: 4096, type },
});

const videoNode = (id: string): JSONContent => ({
  type: "video",
  attrs: {
    id,
    title: `${id} title`,
    size: 4096,
    type: "video/mp4",
    durationMs: null,
    aspectRatio: null,
  },
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const seedDocuments = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc(paragraph("Standup recording")),
      content: doc(
        paragraph("Here is the recording"),
        fileNode(POST_VIDEO_ID, "video/mp4"),
        fileNode(IMAGE_ID, "image/png"),
        fileNode(MUX_VIDEO_ID, "video/mp4"),
      ),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: COMMENT_ID,
      postId: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc(paragraph("And the follow-up"), fileNode(REPLY_VIDEO_ID, "video/mp4")),
    },
  });
  yield* seedUpload({
    id: POST_VIDEO_ID,
    mimeType: "video/mp4",
    uploadLocation: "Post",
    locationId: POST_ID,
  });
  yield* seedUpload({
    id: IMAGE_ID,
    mimeType: "image/png",
    uploadLocation: "Post",
    locationId: POST_ID,
  });
  yield* seedUpload({
    id: REPLY_VIDEO_ID,
    mimeType: "video/mp4",
    uploadLocation: "Comment",
    locationId: COMMENT_ID,
    bucket: "apollo",
  });
  yield* seedUpload({
    id: MUX_VIDEO_ID,
    mimeType: "video/mp4",
    uploadLocation: "Post",
    locationId: POST_ID,
    bucket: "mux",
  });
});

const runBackfill = Effect.fn("test.runBackfill")(function* (dryRun: boolean) {
  const ingests = yield* Ref.make<ReadonlyArray<string>>([]);
  const postSyncs = yield* Ref.make<ReadonlyArray<string>>([]);

  const schedulers = Layer.mergeAll(
    Layer.succeed(VideoScheduling, {
      scheduleIngest: (fileUploadId) => Ref.update(ingests, (ids) => [...ids, fileUploadId]),
      scheduleTranscriptFetch: () => Effect.void,
    }),
    Layer.succeed(SearchSyncScheduler, {
      scheduleAgentConversationMessagesSync: () => Effect.void,
      schedulePostSync: (postId) => Ref.update(postSyncs, (ids) => [...ids, postId]),
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync: () => Effect.void,
      scheduleMemoriesSync: () => Effect.void,
      scheduleAssetSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
      scheduleCallTranscriptSync: () => Effect.void,
    }),
  );

  yield* BackfillVideoFileNodes.run(
    { organizationId: REINTERSECT_ORG_ID, dryRun },
    Option.none(),
  ).pipe(Effect.provide(schedulers));

  return { ingests: yield* Ref.get(ingests), postSyncs: yield* Ref.get(postSyncs) };
});

const loadDocuments = Effect.gen(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: POST_ID } });
  const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: COMMENT_ID },
  });

  return { post: post.content, reply: reply.content };
});

describe("BackfillVideoFileNodes", () => {
  it.effect(
    "rewrites aphrodite and apollo video file nodes, ignores mux uploads, schedules ingest and search, then finds nothing left",
    () =>
      Effect.gen(function* () {
        yield* seedDocuments;

        const first = yield* runBackfill(false);

        expect(yield* loadDocuments).toEqual({
          post: doc(
            paragraph("Here is the recording"),
            videoNode(POST_VIDEO_ID),
            fileNode(IMAGE_ID, "image/png"),
            fileNode(MUX_VIDEO_ID, "video/mp4"),
          ),
          reply: doc(paragraph("And the follow-up"), videoNode(REPLY_VIDEO_ID)),
        });
        expect(first.ingests).toEqual([POST_VIDEO_ID, REPLY_VIDEO_ID]);
        expect(first.postSyncs).toEqual([POST_ID, POST_ID]);

        const second = yield* runBackfill(false);

        expect(second).toEqual({ ingests: [], postSyncs: [] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it.effect(
    "writes and schedules nothing on a dry run",
    () =>
      Effect.gen(function* () {
        yield* seedDocuments;

        const before = yield* loadDocuments;
        const run = yield* runBackfill(true);

        expect(yield* loadDocuments).toEqual(before);
        expect(run).toEqual({ ingests: [], postSyncs: [] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );
});
