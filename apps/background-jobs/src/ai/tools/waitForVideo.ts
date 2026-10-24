import type { EffectToolFn } from "@reintersect/effect/ai";
import type { VideoProcessingOutcome } from "#assets/videoReadiness";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Match, Schema } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { ToolExecutionFailedError } from "#ai/tools/lib";
import { AssetViewContext, ViewAsset, ViewAssetLive } from "#ai/tools/viewAsset";
import { AssetNotFoundError } from "#assets/accessibleAsset";
import { awaitVideoReady } from "#assets/videoReadiness";

export interface VideoWaitBounds {
  readonly defaultSeconds: number;
  readonly maxSeconds: number;
}

export const AGENT_VIDEO_WAIT = { defaultSeconds: 300, maxSeconds: 600 } satisfies VideoWaitBounds;

export const CIRCLE_VIDEO_WAIT = { defaultSeconds: 60, maxSeconds: 60 } satisfies VideoWaitBounds;

export const AGENT_STILL_PROCESSING_NOTE =
  "The video is still processing, so you can't see what's in it yet. Call WaitForVideo again if the answer can wait, otherwise tell them it isn't ready and don't guess at its contents.";

export const FAILED_VIDEO_NOTE =
  "This video couldn't be processed, so there's no transcript or frames to look at. Tell them plainly and don't guess at what's in it.";

export const waitForVideoParameters = ({ defaultSeconds, maxSeconds }: VideoWaitBounds) => ({
  assetId: ViewAsset.parametersSchema.fields.assetId,
  maxWaitSeconds: Schema.optional(Schema.Int.pipe(Schema.between(1, maxSeconds))).annotations({
    description: `How long to wait for processing, in seconds, from 1 to ${maxSeconds}. Defaults to ${defaultSeconds}.`,
  }),
});

const VideoFailed = Schema.Struct({
  status: Schema.Literal("failed"),
  assetId: Schema.String,
  note: Schema.String,
});

const VideoStillProcessing = Schema.Struct({
  status: Schema.Literal("still_processing"),
  assetId: Schema.String,
  waitedSeconds: Schema.NonNegativeInt.annotations({
    description: "How long this call waited before giving up.",
  }),
  note: Schema.String,
});

export const WaitForVideo = Tool.make("WaitForVideo", {
  parameters: waitForVideoParameters(AGENT_VIDEO_WAIT),
  description:
    "Wait for a video that's still processing, then see it the way ViewAsset shows it: a timestamped transcript plus a few still frames. Call it when a video is still processing and the answer depends on what's in it. It checks every few seconds and stops after maxWaitSeconds. If the video still isn't ready by then it returns status still_processing; if processing failed it returns status failed.",
  dependencies: [CurrentUser, PrismaService, S3Service, AssetViewContext],
  success: Schema.Union(ViewAsset.successSchema, VideoFailed, VideoStillProcessing),
  failure: Schema.Union(AssetNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Wait for video")
  .annotate(InvocationStatus, {
    invoking: "Waiting for a video",
    invoked: "Waited for a video",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const MS_PER_SECOND = 1000;

export interface WaitForVideoOptions {
  readonly assetId: string;
  readonly maxWaitSeconds: number | undefined;
  readonly bounds: VideoWaitBounds;
}

export const waitForVideo = Effect.fn("ai.waitForVideo")(function* ({
  assetId,
  maxWaitSeconds,
  bounds,
}: WaitForVideoOptions) {
  const audience = yield* ToolAudience;

  const waitSeconds = Math.min(maxWaitSeconds ?? bounds.defaultSeconds, bounds.maxSeconds);
  const { outcome, waitedMs } = yield* awaitVideoReady({
    assetId,
    audience,
    maxWait: Duration.seconds(waitSeconds),
  });

  return { outcome, waitedSeconds: Math.round(waitedMs / MS_PER_SECOND) };
});

export interface VideoWaitResultOptions {
  readonly assetId: string;
  readonly outcome: VideoProcessingOutcome;
  readonly waitedSeconds: number;
  readonly stillProcessingNote: string;
}

export const videoWaitResult = ({
  assetId,
  outcome,
  waitedSeconds,
  stillProcessingNote,
}: VideoWaitResultOptions) =>
  Match.value(outcome).pipe(
    Match.when("ready", () => ViewAssetLive({ assetId })),
    Match.when("failed", () =>
      Effect.succeed({ status: "failed" as const, assetId, note: FAILED_VIDEO_NOTE }),
    ),
    Match.when("still_processing", () =>
      Effect.succeed({
        status: "still_processing" as const,
        assetId,
        waitedSeconds,
        note: stillProcessingNote,
      }),
    ),
    Match.exhaustive,
  );

export const WaitForVideoLive = Effect.fn("ai.WaitForVideoLive")(function* ({
  assetId,
  maxWaitSeconds,
}: Tool.Parameters<typeof WaitForVideo>): EffectToolFn<typeof WaitForVideo> {
  const { outcome, waitedSeconds } = yield* waitForVideo({
    assetId,
    maxWaitSeconds,
    bounds: AGENT_VIDEO_WAIT,
  });

  return yield* videoWaitResult({
    assetId,
    outcome,
    waitedSeconds,
    stillProcessingNote: AGENT_STILL_PROCESSING_NOTE,
  });
});
