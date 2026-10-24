import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { CurrentUser } from "@reintersect/effect/services";
import type { Context } from "effect";
import type { DmAgentVideoWaitTurnValue } from "#dmExtras/agent/videoWaitTypes";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { CirclePlace } from "./toolkitTypes";
import type { CircleAgentVideoWaitPayload } from "./videoWaitTypes";
import { Effect, Option } from "effect";
import {
  CIRCLE_VIDEO_WAIT,
  videoWaitResult,
  WaitForVideo,
  waitForVideo,
  waitForVideoParameters,
} from "#ai/tools/waitForVideo";
import { DmAgentVideoWaitTurn } from "#dmExtras/agent/videoWaitTypes";
import { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import { circleAgentModeTraits } from "./modes";
import { CircleAgentVideoWaitTurn, VIDEO_WAIT_RECHECK_DELAY } from "./videoWaitTypes";

export const COMING_BACK_NOTE =
  "The video is still processing. You'll get another turn in this thread as soon as it's ready, so reply in one line that you'll come back once the video has finished processing.";

export const DM_COMING_BACK_NOTE =
  "The video is still processing. You'll get another turn in this conversation as soon as it's ready, so reply in one line that you'll come back once the video has finished processing.";

export const NOT_COMING_BACK_NOTE =
  "The video is still processing, so you can't see what's in it during this turn. Don't guess at its contents. If you reply about it, say in one line that it's still processing and to ask again once it's ready.";

export const CircleWaitForVideo = WaitForVideo.setParameters(
  waitForVideoParameters(CIRCLE_VIDEO_WAIT),
).addDependency(CircleAgentCheckBackScheduling);

interface CircleVideoWaitTurnOptions {
  readonly turnId: string;
  readonly currentUser: Context.Tag.Service<typeof CurrentUser>;
  readonly place: CirclePlace;
}

export const circleVideoWaitTurn = ({
  turnId,
  currentUser,
  place: { audience, mode, agentReply },
}: CircleVideoWaitTurnOptions) =>
  Option.liftPredicate(
    {
      turnId,
      organizationId: currentUser.orgId,
      postId: audience.sourcePostId,
      threadRootId: agentReply.threadRootId ?? agentReply.replyId,
      requestedByMemberId: currentUser.memberId,
    },
    () => circleAgentModeTraits(mode).requester === "member",
  );

interface ComeBackNoteOptions {
  readonly scheduled: Effect.Effect<void, AddJobError | GetQueueError>;
  readonly note: string;
  readonly turnId: string;
  readonly assetId: string;
}

const comeBackNote = ({ scheduled, note, turnId, assetId }: ComeBackNoteOptions) => {
  const notScheduled = (cause: AddJobError | GetQueueError) =>
    Effect.logError("Couldn't schedule the agent's video wait", { cause, turnId, assetId }).pipe(
      Effect.as(NOT_COMING_BACK_NOTE),
    );

  return scheduled.pipe(
    Effect.as(note),
    Effect.catchTags({ AddJobError: notScheduled, GetQueueError: notScheduled }),
  );
};

const comeBackInThread = Effect.fn("circleAgent.WaitForVideo.comeBackLater")(function* (
  payload: CircleAgentVideoWaitPayload,
) {
  const scheduling = yield* CircleAgentCheckBackScheduling;

  return yield* comeBackNote({
    scheduled: scheduling.scheduleVideoWait({ payload, delay: VIDEO_WAIT_RECHECK_DELAY }),
    note: COMING_BACK_NOTE,
    turnId: payload.turnId,
    assetId: payload.assetId,
  });
});

interface ComeBackInConversationOptions {
  readonly turn: DmAgentVideoWaitTurnValue;
  readonly assetId: string;
}

const comeBackInConversation = Effect.fn("circleAgent.WaitForVideo.comeBackInConversation")(
  ({ turn: { turnId, scheduling }, assetId }: ComeBackInConversationOptions) =>
    comeBackNote({
      scheduled: scheduling.scheduleVideoWait({
        payload: { turnId, assetId, attempt: 1 },
        delay: VIDEO_WAIT_RECHECK_DELAY,
      }),
      note: DM_COMING_BACK_NOTE,
      turnId,
      assetId,
    }),
);

export const CircleWaitForVideoLive = Effect.fn("circleAgent.WaitForVideoLive")(function* ({
  assetId,
  maxWaitSeconds,
}: Tool.Parameters<typeof CircleWaitForVideo>): EffectToolFn<typeof CircleWaitForVideo> {
  const circleTurn = yield* CircleAgentVideoWaitTurn;
  const directTurn = yield* DmAgentVideoWaitTurn;

  const { outcome, waitedSeconds } = yield* waitForVideo({
    assetId,
    maxWaitSeconds,
    bounds: CIRCLE_VIDEO_WAIT,
  });
  const offered = Option.orElse(
    Option.map(circleTurn, (waitTurn) => comeBackInThread({ ...waitTurn, assetId, attempt: 1 })),
    () => Option.map(directTurn, (turn) => comeBackInConversation({ turn, assetId })),
  );
  const continuation = Option.filter(offered, () => outcome === "still_processing");
  const stillProcessingNote = yield* Option.getOrElse(continuation, () =>
    Effect.succeed(NOT_COMING_BACK_NOTE),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.video_wait_offered": Option.isSome(offered),
    "circle_agent.video_wait_continued": Option.isSome(continuation),
    "circle_agent.video_wait_place": Option.isSome(directTurn) ? "direct" : "circle",
  });

  return yield* videoWaitResult({ assetId, outcome, waitedSeconds, stillProcessingNote });
});
