import type { TransformTarget } from "@reintersect/background-jobs";
import type { FilePreviewKindOptions } from "@reintersect/effect/types";
import {
  BackgroundJobs,
  IMAGE_TRANSFORM_JOB_OPTIONS,
  imageTransformDeduplication,
  transformDeduplicationId,
  transformTargetId,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { isTransformableFile } from "@reintersect/effect/imageVariants";
import { runAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { ReintersectRuntime } from "#effects";

export const clearImageTransformStamp = (image: string | undefined) => ({
  imageTransformedAt: image === undefined ? undefined : null,
});

export const pendingTransformStatus = (file: FilePreviewKindOptions) =>
  isTransformableFile(file) ? { transformStatus: "Pending" as const } : {};

export const previousUserImage = Effect.fn("imageTransforms.previousUserImage")(function* (
  userId: string,
) {
  const db = yield* PrismaService;

  const user = yield* db.user.findUnique({ where: { id: userId }, select: { image: true } });

  return Option.getOrUndefined(Option.fromNullable(user?.image));
});

export const previousOrganizationLogo = Effect.fn("imageTransforms.previousOrganizationLogo")(
  function* (organizationId: string) {
    const db = yield* PrismaService;

    const organization = yield* db.organization.findUnique({
      where: { id: organizationId },
      select: { logo: true },
    });

    return Option.getOrUndefined(Option.fromNullable(organization?.logo));
  },
);

export const scheduleImageTransform = Effect.fn("imageTransforms.scheduleImageTransform")(
  function* (target: TransformTarget, imageKey?: string) {
    const schedule = yield* BackgroundJobs;
    const targetFields = { targetId: transformTargetId(target), targetKind: target._tag };

    yield* Effect.annotateCurrentSpan(targetFields);

    yield* schedule("transform-image", {
      payload: { target },
      ...IMAGE_TRANSFORM_JOB_OPTIONS,
      deduplication: imageTransformDeduplication(transformDeduplicationId(target, imageKey)),
    }).pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logError("Failed to schedule image transform", { cause, ...targetFields }),
        GetQueueError: (cause) =>
          Effect.logError("Failed to schedule image transform", { cause, ...targetFields }),
      }),
    );
  },
);

export const runImageTransformSchedule = (target: TransformTarget, imageKey?: string) =>
  runAndIgnoreFailure(
    scheduleImageTransform(target, imageKey),
    {
      label: "Failed to schedule image transform",
      context: { targetId: transformTargetId(target), targetKind: target._tag },
    },
    ReintersectRuntime.runPromise,
  );
