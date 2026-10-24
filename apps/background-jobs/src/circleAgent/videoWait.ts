import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option, Random, String } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { readVideoProcessing } from "#assets/videoReadiness";
import { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import { createCheckBack } from "./scheduleCheckBack";
import {
  type CircleAgentVideoWaitPayload,
  VIDEO_WAIT_MAX_ATTEMPTS,
  VIDEO_WAIT_RECHECK_DELAY,
  videoAssetMarker,
  videoReadyAbout,
} from "./videoWaitTypes";

const RECHECK_JITTER = 0.2;

export const nextVideoRecheckDelay = Random.nextRange(1 - RECHECK_JITTER, 1 + RECHECK_JITTER).pipe(
  Effect.map((factor) =>
    Duration.millis(Math.round(Duration.toMillis(VIDEO_WAIT_RECHECK_DELAY) * factor)),
  ),
);

export const loadVideoReadyAbout = Effect.fn("circleAgent.videoWait.about")(function* (
  assetId: string,
) {
  const db = yield* PrismaService;

  const upload = yield* db.fileUpload.findUnique({
    where: { id: assetId },
    select: { fileName: true },
  });
  const title = Option.fromNullable(upload).pipe(
    Option.map(({ fileName }) => promptContextValue(fileName)),
    Option.filter(String.isNonEmpty),
  );

  return videoReadyAbout({ title, assetId });
});

interface CheckBackOnVideoOptions {
  readonly payload: CircleAgentVideoWaitPayload;
  readonly promiseReplyId: string;
}

const checkBackOnVideo = Effect.fn("circleAgent.videoWait.checkBack")(function* ({
  payload,
  promiseReplyId,
}: CheckBackOnVideoOptions) {
  const db = yield* PrismaService;

  const pending = yield* db.circleAgentCheckBack
    .findFirst({
      where: {
        promiseReplyId,
        about: { contains: videoAssetMarker(payload.assetId) },
        status: "pending",
      },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(pending)) return pending.value.id;

  const about = yield* loadVideoReadyAbout(payload.assetId);
  const now = yield* Clock.currentTimeMillis;

  return yield* createCheckBack({
    organizationId: payload.organizationId,
    postId: payload.postId,
    threadRootId: payload.threadRootId,
    requestedByMemberId: payload.requestedByMemberId,
    promiseReplyId,
    about,
    dueAt: new Date(now),
    now,
  });
});

const waitAgain = Effect.fn("circleAgent.videoWait.again")(function* (
  payload: CircleAgentVideoWaitPayload,
) {
  const scheduling = yield* CircleAgentCheckBackScheduling;

  const delay = yield* nextVideoRecheckDelay;

  yield* scheduling.scheduleVideoWait({
    payload: { ...payload, attempt: payload.attempt + 1 },
    delay,
  });
});

export const runCircleAgentVideoWait = Effect.fn("circleAgent.videoWait")(function* (
  payload: CircleAgentVideoWaitPayload,
) {
  const db = yield* PrismaService;

  const outcome = yield* readVideoProcessing(payload.assetId);
  const turn = yield* db.circleAgentTurn
    .findUnique({ where: { id: payload.turnId }, select: { status: true, agentReplyId: true } })
    .pipe(Effect.map(Option.fromNullable));
  const turnCompleted = Option.exists(turn, ({ status }) => status === "completed");

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": payload.turnId,
    "circle_agent.video_wait_attempt": payload.attempt,
    "circle_agent.turn_completed": turnCompleted,
    "file.id": payload.assetId,
    "video.wait_outcome": outcome,
  });

  if (Option.isNone(turn)) {
    yield* Effect.logWarning("The circle agent turn waiting on a video is gone", {
      turnId: payload.turnId,
    });

    return;
  }
  if (outcome !== "still_processing" && turnCompleted) {
    const checkBackId = yield* checkBackOnVideo({
      payload,
      promiseReplyId: turn.value.agentReplyId,
    });

    yield* Effect.annotateCurrentSpan("circle_agent.check_back_id", checkBackId);

    return;
  }
  if (payload.attempt >= VIDEO_WAIT_MAX_ATTEMPTS) {
    yield* Effect.logWarning("Stopped waiting for a video the circle agent promised to revisit", {
      turnId: payload.turnId,
      assetId: payload.assetId,
      attempts: payload.attempt,
    });

    return;
  }

  yield* waitAgain(payload);
});
