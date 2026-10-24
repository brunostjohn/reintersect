import type { Duration, Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Option, Schema } from "effect";

export const DM_AGENT_VIDEO_WAIT_JOB_ID = "dm-agent-video-wait";

export const DmAgentVideoWaitPayload = Schema.Struct({
  turnId: Schema.String,
  assetId: Schema.String,
  attempt: Schema.Int.pipe(Schema.positive()),
});

export type DmAgentVideoWaitPayload = typeof DmAgentVideoWaitPayload.Type;

export const dmAgentVideoWaitKey = ({ turnId, assetId, attempt }: DmAgentVideoWaitPayload) =>
  attempt === 1 ? `${turnId}-${assetId}` : `${turnId}-${assetId}-${attempt}`;

export const dmAgentVideoReadySourceKey = ({
  turnId,
  assetId,
}: Pick<DmAgentVideoWaitPayload, "turnId" | "assetId">) => `dm-agent-video:${turnId}:${assetId}`;

export interface ScheduleDmAgentVideoWaitOptions {
  readonly payload: DmAgentVideoWaitPayload;
  readonly delay: Duration.Duration;
}

export interface DmAgentVideoWaitSchedulingService {
  readonly scheduleVideoWait: (
    options: ScheduleDmAgentVideoWaitOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class DmAgentVideoWaitScheduling extends Context.Tag(
  "@reintersect/background-jobs/DmAgentVideoWaitScheduling",
)<DmAgentVideoWaitScheduling, DmAgentVideoWaitSchedulingService>() {}

export interface DmAgentVideoWaitTurnValue {
  readonly turnId: string;
  readonly scheduling: DmAgentVideoWaitSchedulingService;
}

export class DmAgentVideoWaitTurn extends Context.Reference<DmAgentVideoWaitTurn>()(
  "@reintersect/background-jobs/DmAgentVideoWaitTurn",
  { defaultValue: () => Option.none<DmAgentVideoWaitTurnValue>() },
) {}

export const dmComeBackSection = (about: string) =>
  `## Why you're back\n\nEarlier in this conversation you said you'd come back once a video finished processing. ${about}`;
