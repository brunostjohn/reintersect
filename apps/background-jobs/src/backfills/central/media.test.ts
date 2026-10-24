import type { BackfillScope, DiscoverBackfillOptions, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import {
  FailedVideoIngestsBackfill,
  ImageTransformBackfill,
  PageRenderBackfill,
  VideoFileNodesBackfill,
} from "./media";

const CUTOFF = new Date("2100-01-01T00:00:00Z");
const BEFORE = new Date("2000-01-01T00:00:00Z");
const AFTER = new Date("2200-01-01T00:00:00Z");
const OTHER_ORG = "backfill-media-other-org";
const OTHER_MEMBER = "backfill-media-other-member";

const searchLayer = Layer.succeed(SearchSyncScheduler, {
  scheduleAgentConversationMessagesSync: () => Effect.void,
  schedulePostSync: () => Effect.void,
  schedulePostDecisionSync: () => Effect.void,
  scheduleMemorySync: () => Effect.void,
  scheduleMemoriesSync: () => Effect.void,
  scheduleAssetSync: () => Effect.void,
  scheduleLinkSync: () => Effect.void,
  scheduleCallTranscriptSync: () => Effect.void,
});

const request = (scope: BackfillScope): DiscoverBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  cursor: null,
  parameters: {},
});

const seedOtherWorkspace = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });
  yield* db.organization.create({
    data: { id: OTHER_ORG, name: "Backfill other", createdAt: BEFORE },
  });
  yield* db.member.create({
    data: { id: OTHER_MEMBER, organizationId: OTHER_ORG, userId: member.userId, role: "member" },
  });

  return member.userId;
});

interface SeedUploadOptions {
  readonly kind: "pdf" | "image" | "rewrite" | "failed";
  readonly memberId: string;
  readonly createdAt?: Date;
  readonly locationId?: string;
}

const seedUpload = Effect.fn("test.central.seedMedia")(function* (options: SeedUploadOptions) {
  const db = yield* PrismaService;

  const video = options.kind === "rewrite" || options.kind === "failed";
  const mimeType = video ? "video/mp4" : "image/png";
  const upload = yield* db.fileUpload.create({
    data: {
      id: createId(),
      memberId: options.memberId,
      bucket: "aphrodite",
      objectUrl: `backfill/${createId()}`,
      fileName: options.kind === "pdf" ? "file.pdf" : "file.bin",
      mimeType: options.kind === "pdf" ? "application/pdf" : mimeType,
      fileSize: 100,
      status: "Uploaded",
      createdAt: options.createdAt ?? BEFORE,
      uploadLocation: video ? "Post" : undefined,
      locationId: options.locationId ?? "missing-post",
      pageCount: options.kind === "pdf" ? 3 : undefined,
      renderedPageCount: options.kind === "pdf" ? 1 : 0,
      transformStatus: options.kind === "pdf" ? "Completed" : "Pending",
    },
  });
  if (options.kind === "failed") {
    yield* db.videoAsset.create({
      data: {
        fileUploadId: upload.id,
        status: "Errored",
        createdAt: options.createdAt ?? BEFORE,
        orgId: options.memberId === OTHER_MEMBER ? OTHER_ORG : REINTERSECT_ORG_ID,
      },
    });
  }

  return upload.id;
});

describe("Backfill Central media", () => {
  it.effect(
    "applies workspace sets and the creation cutoff to every media definition",
    () =>
      Effect.gen(function* () {
        yield* seedOtherWorkspace;

        const fixtures = [
          { kind: "pdf", definition: PageRenderBackfill },
          { kind: "image", definition: ImageTransformBackfill },
          { kind: "rewrite", definition: VideoFileNodesBackfill },
          { kind: "failed", definition: FailedVideoIngestsBackfill },
        ] as const;

        yield* Effect.forEach(fixtures, ({ kind, definition }) =>
          Effect.gen(function* () {
            const first = yield* seedUpload({ kind, memberId: BRUNO_MEMBER_ID });
            const second = yield* seedUpload({ kind, memberId: OTHER_MEMBER });
            const later = yield* seedUpload({ kind, memberId: BRUNO_MEMBER_ID, createdAt: AFTER });
            const scopes: ReadonlyArray<BackfillScope> = [
              { kind: "all" },
              { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] },
              { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID, OTHER_ORG] },
            ];

            yield* Effect.forEach(scopes, (scope) =>
              Effect.gen(function* () {
                const page = yield* definition.discover(request(scope));
                const ids = Array.map(page.items, ({ id }) => id);

                expect(ids).toContain(first);
                expect(ids).not.toContain(later);
                if (scope.kind === "all" || scope.workspaceIds.length === 2)
                  expect(ids).toContain(second);
                else expect(ids).not.toContain(second);
              }),
            );
          }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it.effect(
    "includes one shared avatar for multiple selected workspaces",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const userId = yield* seedOtherWorkspace;
        yield* db.user.update({
          where: { id: userId },
          data: { image: `userProfiles/${userId}/avatar.png`, imageTransformedAt: null },
        });
        const page = yield* ImageTransformBackfill.discover({
          ...request({ kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID, OTHER_ORG] }),
          cursor: { phase: 3, after: null },
        });
        const avatars = Array.filter(page.items, ({ id }) => id === userId);

        expect(avatars).toHaveLength(1);
        expect(avatars[0]?.workspaceIds).toEqual(
          expect.arrayContaining([REINTERSECT_ORG_ID, OTHER_ORG]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps an image pending after dispatch and finishes only after output is persisted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const id = yield* seedUpload({ kind: "image", memberId: BRUNO_MEMBER_ID });
        const options: ProcessBackfillOptions = {
          ...request({ kind: "all" }),
          target: { kind: "file", id, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
          itemId: createId(),
          runId: createId(),
          checkpoint: null,
        };
        const started = yield* ImageTransformBackfill.process(options);

        expect(started.status).toBe("pending");
        expect(yield* jobs.getScheduledJobs).toHaveLength(1);

        yield* db.fileUpload.update({
          where: { id },
          data: { transformRevision: LADDER_REVISION, transformStatus: "Completed" },
        });
        const complete = yield* ImageTransformBackfill.process({
          ...options,
          checkpoint: started.status === "pending" ? started.checkpoint : null,
        });

        expect(complete).toEqual({ status: "succeeded" });
        expect(yield* jobs.getScheduledJobs).toHaveLength(1);
      }).pipe(
        Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer)),
      ),
    { timeout: 120_000 },
  );

  it.effect(
    "recovers a rewritten video, preserves document time, and waits for playable output",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const postId = createId();
        const id = yield* seedUpload({
          kind: "rewrite",
          memberId: BRUNO_MEMBER_ID,
          locationId: postId,
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Recording" }] }],
            },
            content: {
              type: "doc",
              content: [
                { type: "file", attrs: { id, title: "video", type: "video/mp4", size: 100 } },
              ],
            },
            updatedAt: BEFORE,
          },
        });
        const options: ProcessBackfillOptions = {
          ...request({ kind: "all" }),
          target: { kind: "video", id, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
          itemId: createId(),
          runId: createId(),
          checkpoint: null,
        };
        const first = yield* VideoFileNodesBackfill.process(options);
        const rewritten = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: postId },
        });

        expect(first.status).toBe("pending");
        expect(rewritten.updatedAt).toEqual(BEFORE);
        expect(rewritten.content.content?.[0]?.type).toBe("video");

        yield* db.videoAsset.create({
          data: {
            fileUploadId: id,
            orgId: REINTERSECT_ORG_ID,
            status: "Ready",
            playbackId: "playable",
            muxAssetId: "mux-asset",
          },
        });
        const completed = yield* VideoFileNodesBackfill.process({ ...options, itemId: createId() });

        expect(completed).toEqual({ status: "succeeded" });
        expect(yield* jobs.getScheduledJobs).toHaveLength(1);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer, searchLayer),
        ),
      ),
    { timeout: 120_000 },
  );
});
