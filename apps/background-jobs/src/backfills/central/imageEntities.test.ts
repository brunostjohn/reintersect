import type { DiscoverBackfillOptions, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { vi } from "vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { ImageTransformBackfill } from "./imageDefinitions";
import { discoverImageTransforms } from "./mediaDiscovery";

const CUTOFF = new Date("2026-10-16T00:00:00Z");
const CONTEXT = {
  scope: { kind: "workspaces", workspaceIds: ["org-1"] },
  cutoff: CUTOFF,
  parameters: {},
} as const;
const BANNER = "member-1/profile-banner/image";
const AVATAR = "team-1/app-stream/stream-1/image.png";

describe("backfill member banners and app stream avatars", () => {
  it.effect("appends discovery phases without changing persisted cursor phases", () =>
    Effect.gen(function* () {
      const findBanners = vi.fn(() =>
        Effect.succeed([
          { memberId: "member-1", bannerImage: BANNER, member: { organizationId: "org-1" } },
        ]),
      );
      const findStreams = vi.fn(() =>
        Effect.succeed([{ id: "stream-1", avatarKey: AVATAR, team: { orgId: "org-1" } }]),
      );
      const prisma = {
        memberProfile: { findMany: findBanners },
        appStream: { findMany: findStreams },
      } as never;
      const request: DiscoverBackfillOptions = {
        ...CONTEXT,
        cursor: { phase: 5, after: "member-0" },
      };
      const banners = yield* discoverImageTransforms(request).pipe(
        Effect.provideService(PrismaService, prisma),
      );
      const streams = yield* discoverImageTransforms({
        ...request,
        cursor: { phase: 6, after: "stream-0" },
      }).pipe(Effect.provideService(PrismaService, prisma));

      expect(banners).toEqual({
        items: [
          {
            kind: "member-banner",
            id: "member-1",
            workspaceIds: ["org-1"],
            attributes: { image: BANNER },
          },
        ],
        nextCursor: { phase: 6, after: null },
      });
      expect(streams).toEqual({
        items: [
          {
            kind: "app-stream",
            id: "stream-1",
            workspaceIds: ["org-1"],
            attributes: { image: AVATAR },
          },
        ],
        nextCursor: null,
      });
      expect(findBanners).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            memberId: { gt: "member-0" },
            createdAt: { lte: CUTOFF },
            member: { organizationId: { in: ["org-1"] } },
            bannerTransformedAt: null,
          }),
        }),
      );
      expect(findStreams).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { gt: "stream-0" },
            createdAt: { lte: CUTOFF },
            team: { orgId: { in: ["org-1"] } },
            avatarTransformedAt: null,
            avatarKey: { not: null },
          }),
        }),
      );
    }),
  );

  it.effect("requeues unstamped originals but skips replaced or already completed images", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;
      const findBanner = vi.fn(() =>
        Effect.succeed({ bannerImage: BANNER, bannerTransformedAt: null }),
      );
      const findStream = vi.fn(() =>
        Effect.succeed<{ avatarKey: string; avatarTransformedAt: Date | null }>({
          avatarKey: AVATAR,
          avatarTransformedAt: null,
        }),
      );
      const prisma = {
        memberProfile: { findFirst: findBanner },
        appStream: { findFirst: findStream },
      } as never;
      const request: ProcessBackfillOptions = {
        ...CONTEXT,
        target: {
          kind: "member-banner",
          id: "member-1",
          workspaceIds: ["org-1"],
          attributes: { image: BANNER },
        },
        checkpoint: null,
        itemId: "item-1",
        runId: "run-1",
      };

      expect(
        (yield* ImageTransformBackfill.process(request).pipe(
          Effect.provideService(PrismaService, prisma),
        )).status,
      ).toBe("pending");

      const streamRequest = {
        ...request,
        itemId: "item-2",
        target: {
          kind: "app-stream",
          id: "stream-1",
          workspaceIds: ["org-1"],
          attributes: { image: AVATAR },
        },
      };

      expect(
        (yield* ImageTransformBackfill.process(streamRequest).pipe(
          Effect.provideService(PrismaService, prisma),
        )).status,
      ).toBe("pending");
      findStream.mockReturnValue(
        Effect.succeed({ avatarKey: "replacement.png", avatarTransformedAt: null }),
      );
      expect(
        yield* ImageTransformBackfill.process(streamRequest).pipe(
          Effect.provideService(PrismaService, prisma),
        ),
      ).toEqual({ status: "skipped", reason: "image_replaced" });
      findStream.mockReturnValue(
        Effect.succeed({ avatarKey: AVATAR, avatarTransformedAt: CUTOFF }),
      );
      expect(
        yield* ImageTransformBackfill.process(streamRequest).pipe(
          Effect.provideService(PrismaService, prisma),
        ),
      ).toEqual({ status: "succeeded" });
      expect(yield* jobs.getScheduledJobs).toMatchObject([
        {
          jobId: "transform-image",
          payload: { target: { _tag: "member-banner", id: "member-1" } },
        },
        { jobId: "transform-image", payload: { target: { _tag: "app-stream", id: "stream-1" } } },
      ]);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );
});
