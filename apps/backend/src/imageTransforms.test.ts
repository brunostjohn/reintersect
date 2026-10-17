import { describe, expect, it } from "@effect/vitest";
import {
  AddJobError,
  BackgroundJobs,
  IMAGE_TRANSFORM_JOB_OPTIONS,
  transformDeduplicationId,
} from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  clearImageTransformStamp,
  pendingTransformStatus,
  scheduleImageTransform,
} from "#imageTransforms";

vi.mock("#effects", () => ({ ReintersectRuntime: {} }));

const scheduledTransform = (target: object, deduplicationId: string) => ({
  idempotencyKey: undefined,
  jobId: "transform-image",
  options: { ...IMAGE_TRANSFORM_JOB_OPTIONS, deduplication: { id: deduplicationId } },
  payload: { target },
});

const FailingBackgroundJobsLayer = Layer.succeed(BackgroundJobs, (() =>
  Effect.fail(
    new AddJobError({ jobId: "transform-image", originalError: Option.none() }),
  )) as unknown as BackgroundJobs);

describe("image transform scheduling", () => {
  it.effect(
    "schedules a file transform deduplicated by the upload id",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;

      yield* scheduleImageTransform({ _tag: "file", fileUploadId: "file_1" });

      expect(yield* bgJobs.getScheduledJobs).toEqual([
        scheduledTransform({ _tag: "file", fileUploadId: "file_1" }, "transform-image:file_1"),
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect(
    "deduplicates entity targets by their id and the image key",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;
      const user = {
        _tag: "user",
        id: "user_1",
        previousImageKey: "userProfiles/user_1/a.png",
      } as const;
      const org = { _tag: "org", id: "org_1" } as const;
      const team = { _tag: "team", id: "team_1" } as const;
      const banner = { _tag: "member-banner", id: "member_1" } as const;
      const stream = { _tag: "app-stream", id: "stream_1" } as const;

      yield* scheduleImageTransform(user, "userProfiles/user_1/b.png");
      yield* scheduleImageTransform(org, "orgProfiles/org_1/c.png");
      yield* scheduleImageTransform(team, "team_1/banner/d");
      yield* scheduleImageTransform(banner, "member_1/profile-banner/e");
      yield* scheduleImageTransform(stream, "team_1/app-stream/stream_1/f.png");

      expect(yield* bgJobs.getScheduledJobs).toEqual([
        scheduledTransform(
          user,
          transformDeduplicationId({ _tag: "user", id: "user_1" }, "userProfiles/user_1/b.png"),
        ),
        scheduledTransform(org, transformDeduplicationId(org, "orgProfiles/org_1/c.png")),
        scheduledTransform(team, transformDeduplicationId(team, "team_1/banner/d")),
        scheduledTransform(banner, transformDeduplicationId(banner, "member_1/profile-banner/e")),
        scheduledTransform(
          stream,
          transformDeduplicationId(stream, "team_1/app-stream/stream_1/f.png"),
        ),
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );

  it("gives distinct image keys distinct deduplication ids", () => {
    const target = { _tag: "user", id: "user_1" } as const;
    const first = transformDeduplicationId(target, "userProfiles/a.png");

    expect(first).not.toBe(transformDeduplicationId(target, "userProfiles/b.png"));
    expect(first).toBe(transformDeduplicationId(target, "userProfiles/a.png"));
    expect(first).toMatch(/^transform-image:user_1:[0-9a-f]{16}$/u);
    expect(transformDeduplicationId(target)).toBe("transform-image:user_1");
  });

  it.effect(
    "swallows an enqueue failure so the request still succeeds",
    Effect.fn(function* () {
      const exit = yield* Effect.exit(
        scheduleImageTransform({ _tag: "file", fileUploadId: "file_1" }),
      );

      expect(exit).toStrictEqual(Exit.void);
    }, Effect.provide(FailingBackgroundJobsLayer)),
  );
});

describe("image transform row fields", () => {
  it("marks only raster, PDF and iWork uploads as pending", () => {
    const pending = (fileName: string, mimeType: string) =>
      pendingTransformStatus({ fileName, mimeType });

    expect(pending("a.png", "image/png")).toEqual({ transformStatus: "Pending" });
    expect(pending("a.jpg", "IMAGE/JPEG")).toEqual({ transformStatus: "Pending" });
    expect(pending("a.pdf", "application/pdf")).toEqual({ transformStatus: "Pending" });
    expect(pending("Plan.pages", "")).toEqual({ transformStatus: "Pending" });
    expect(pending("a.svg", "image/svg+xml")).toEqual({});
    expect(pending("a.mp4", "video/mp4")).toEqual({});
  });

  it("clears the entity stamp only when the image changes", () => {
    expect(clearImageTransformStamp("userProfiles/a.png")).toEqual({ imageTransformedAt: null });
    expect(clearImageTransformStamp(undefined)).toEqual({ imageTransformedAt: undefined });
  });
});
