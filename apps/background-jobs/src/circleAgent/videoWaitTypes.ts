import { Context, Duration, Option, Schema } from "effect";

export const CIRCLE_AGENT_VIDEO_WAIT_JOB_ID = "circle-agent-video-wait";

export const VIDEO_WAIT_RECHECK_DELAY = Duration.seconds(30);

export const VIDEO_WAIT_MAX_ATTEMPTS = 60;

export const videoAssetMarker = (assetId: string) => `(asset id ${assetId})`;

export interface VideoReadyAboutOptions {
  readonly title: Option.Option<string>;
  readonly assetId: string;
}

export const videoReadyAbout = ({ title, assetId }: VideoReadyAboutOptions) => {
  const video = Option.match(title, {
    onNone: () => "The video",
    onSome: (name) => `The video "${name}"`,
  });

  return `${video} ${videoAssetMarker(assetId)} that you were waiting for has finished processing. Look at it now with ViewAsset and answer the original question.`;
};

export const CircleAgentVideoWaitPayload = Schema.Struct({
  assetId: Schema.String,
  organizationId: Schema.String,
  postId: Schema.String,
  threadRootId: Schema.String,
  requestedByMemberId: Schema.String,
  turnId: Schema.String,
  attempt: Schema.Int.pipe(Schema.positive()),
});

export type CircleAgentVideoWaitPayload = typeof CircleAgentVideoWaitPayload.Type;

export type CircleAgentVideoWaitTurnValue = Omit<
  CircleAgentVideoWaitPayload,
  "assetId" | "attempt"
>;

export class CircleAgentVideoWaitTurn extends Context.Reference<CircleAgentVideoWaitTurn>()(
  "@reintersect/background-jobs/CircleAgentVideoWaitTurn",
  { defaultValue: () => Option.none<CircleAgentVideoWaitTurnValue>() },
) {}

export const circleAgentVideoWaitKey = ({
  turnId,
  assetId,
  attempt,
}: Pick<CircleAgentVideoWaitPayload, "turnId" | "assetId" | "attempt">) =>
  attempt === 1 ? `${turnId}-${assetId}` : `${turnId}-${assetId}-${attempt}`;

export interface ScheduleCircleAgentVideoWaitOptions {
  readonly payload: CircleAgentVideoWaitPayload;
  readonly delay: Duration.Duration;
}
