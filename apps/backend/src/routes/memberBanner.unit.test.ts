import {
  FileSystem,
  HttpServerRequest,
  HttpServerResponse,
  type Multipart,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer, PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { getMemberBanner, updateMemberBanner } from "./memberBanner";

vi.mock("#effects", () => ({ ReintersectRuntime: {} }));
vi.mock("#middleware/index", async () => ({
  ...(await import("#middleware/org/definition")),
  ...(await import("#middleware/paid/definition")),
}));

const PAID = new Paid({
  paid: true,
  org: { id: "org-1", name: "Workspace" },
  member: {
    id: "member-1",
    role: "owner",
    userId: "user-1",
    organizationId: "org-1",
    createdAt: new Date(0),
  },
  user: { id: "user-1", email: "test@example.test" },
  session: { userId: "user-1", activeOrganizationId: "org-1" },
});
const KEY = "member-1/profile-banner/original";
const STAMP = new Date("2026-10-16T00:00:00Z");
const FIXTURES = Layer.mergeAll(
  BackgroundJobsTestLayer,
  S3TestLayer,
  AnalyticsTestLayer,
  FileSystem.layerNoop({ readFile: () => Effect.succeed(new Uint8Array([1, 2, 3])) }),
  Layer.succeed(CurrentPaid, PAID),
  Layer.succeed(CurrentOrgAndMember, PAID),
);

const bannerPayload = (contentType = "image/png") => ({
  banner: [
    {
      _tag: "PersistedFile",
      key: "banner",
      name: "cover.png",
      path: "/upload/cover",
      contentType,
    } as Multipart.PersistedFile,
  ],
  accent: "#773aed",
});

const bannerRequest = (query: string) =>
  HttpServerRequest.fromWeb(new Request(`https://backend.test/asset/member-banner/${KEY}${query}`));

describe("member banner variants without services", () => {
  it.effect(
    "selects a completed banner variant and retains same-workspace active-member authorization",
    () =>
      Effect.gen(function* () {
        const s3 = yield* S3Test;
        const findFirst = vi.fn(() => Effect.succeed({ bannerTransformedAt: STAMP }));
        const response = yield* getMemberBanner.pipe(
          Effect.provideService(PrismaService, { memberProfile: { findFirst } } as never),
          Effect.provideService(
            HttpServerRequest.HttpServerRequest,
            bannerRequest("?w=1024&f=webp"),
          ),
        );

        expect(response.status).toBe(302);
        expect(response.headers.location).toBe(
          `https://aphrodite.cdn.reintersect.com/${KEY}__v/w1024.webp`,
        );
        expect(findFirst).toHaveBeenCalledWith({
          where: { bannerImage: KEY, member: { organizationId: "org-1", deactivated: false } },
          select: { bannerTransformedAt: true },
        });
        expect(yield* s3.getSignedFiles).toEqual([
          { cdn: "aphrodite", key: `${KEY}__v/w1024.webp` },
        ]);
      }).pipe(Effect.provide(FIXTURES)),
  );

  it.effect("serves pending originals without caching in redirect and presign JSON modes", () =>
    Effect.gen(function* () {
      const prisma = {
        memberProfile: { findFirst: () => Effect.succeed({ bannerTransformedAt: null }) },
      } as never;
      const response = yield* getMemberBanner.pipe(
        Effect.provideService(PrismaService, prisma),
        Effect.provideService(HttpServerRequest.HttpServerRequest, bannerRequest("?w=640&f=webp")),
      );
      const json = yield* getMemberBanner.pipe(
        Effect.provideService(PrismaService, prisma),
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          bannerRequest("?w=640&f=webp&redirect=false"),
        ),
      );

      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(response.headers.location).toBe(`https://aphrodite.cdn.reintersect.com/${KEY}`);
      expect(json.headers["cache-control"]).toBe("no-store");
      expect(yield* Effect.promise(() => HttpServerResponse.toWeb(json).json())).toEqual({
        url: `https://aphrodite.cdn.reintersect.com/${KEY}`,
        pending: true,
      });
    }).pipe(Effect.provide(FIXTURES)),
  );

  it.effect("refuses an inaccessible key or invalid variant without presigning", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      const missing = yield* Effect.flip(
        getMemberBanner.pipe(
          Effect.provideService(PrismaService, {
            memberProfile: { findFirst: () => Effect.succeed(null) },
          } as never),
          Effect.provideService(
            HttpServerRequest.HttpServerRequest,
            bannerRequest("?w=640&f=webp"),
          ),
        ),
      );
      const invalid = yield* Effect.flip(
        getMemberBanner.pipe(
          Effect.provideService(PrismaService, {
            memberProfile: { findFirst: () => Effect.succeed({ bannerTransformedAt: STAMP }) },
          } as never),
          Effect.provideService(HttpServerRequest.HttpServerRequest, bannerRequest("?w=0&f=svg")),
        ),
      );

      expect(missing).toEqual(new NotFoundError({ message: "Asset not found" }));
      expect(invalid).toEqual(new NotFoundError({ message: "Asset not found" }));
      expect(yield* s3.getSignedFiles).toEqual([]);
    }).pipe(Effect.provide(FIXTURES)),
  );

  it.effect("invalidates a replacement stamp and schedules only after storing the upload", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;
      const jobs = yield* BackgroundJobsTest;
      const analytics = yield* PosthogTest;

      const upsert = vi.fn(() => Effect.succeed({}));

      yield* updateMemberBanner({ payload: bannerPayload() }).pipe(
        Effect.provideService(PrismaService, {
          memberProfile: { findUnique: () => Effect.succeed({ bannerImage: KEY }), upsert },
        } as never),
      );

      const [upload] = yield* s3.getUploadedFiles;
      expect(upload).toMatchObject({ bucket: "aphrodite", contentType: "image/png" });
      expect(upsert).toHaveBeenCalledWith({
        where: { memberId: "member-1" },
        create: { memberId: "member-1", bannerImage: upload?.key, bannerAccent: "#773aed" },
        update: { bannerImage: upload?.key, bannerAccent: "#773aed", bannerTransformedAt: null },
      });
      expect(yield* jobs.getScheduledJobs).toMatchObject([
        {
          jobId: "transform-image",
          payload: { target: { _tag: "member-banner", id: "member-1", previousImageKey: KEY } },
          options: {
            attempts: 3,
            deduplication: {
              id: expect.stringMatching(/^transform-image:member-1:[0-9a-f]{16}$/u),
            },
          },
        },
      ]);
      expect(yield* analytics.getCapturedEvents).toMatchObject([
        { event: "member_profile_updated", properties: { fields: ["banner"] } },
      ]);
    }).pipe(Effect.provide(FIXTURES)),
  );

  it.effect("rejects a non-raster upload without storage, database writes or jobs", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;
      const jobs = yield* BackgroundJobsTest;

      const upsert = vi.fn(() => Effect.succeed({}));
      const error = yield* Effect.flip(
        updateMemberBanner({ payload: bannerPayload("image/svg+xml") }).pipe(
          Effect.provideService(PrismaService, { memberProfile: { upsert } } as never),
        ),
      );

      expect(error._tag).toBe("BadRequestError");
      expect(upsert).not.toHaveBeenCalled();
      expect(yield* s3.getUploadedFiles).toEqual([]);
      expect(yield* jobs.getScheduledJobs).toEqual([]);
    }).pipe(Effect.provide(FIXTURES)),
  );
});
