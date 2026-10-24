import { PrismaService } from "@reintersect/database";
import { dmPairKey } from "@reintersect/zero/mutations";
import { Effect, Either, Option } from "effect";
import { readVideoProcessing } from "#assets/videoReadiness";
import { loadVideoReadyAbout, nextVideoRecheckDelay } from "#circleAgent/videoWait";
import { VIDEO_WAIT_MAX_ATTEMPTS } from "#circleAgent/videoWaitTypes";
import { openPair } from "#dmExtras/pair";
import { failTriggeredDmAgentTurn, runTriggeredDmAgentTurn } from "./turn.ts";
import {
  type DmAgentVideoWaitPayload,
  DmAgentVideoWaitScheduling,
  dmAgentVideoReadySourceKey,
} from "./videoWaitTypes.ts";

interface WaitingDmTurn {
  readonly organizationId: string;
  readonly sourceMessageId: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
}

const pairStillOpen = Effect.fn("dmExtras.agent.videoWait.pairOpen")(function* ({
  organizationId,
  fromMemberId,
  toMemberId,
}: WaitingDmTurn) {
  const pair = yield* openPair(dmPairKey(fromMemberId, toMemberId));

  return Either.isRight(pair) && pair.right.organizationId === organizationId;
});

interface ComeBackOptions {
  readonly payload: DmAgentVideoWaitPayload;
  readonly turn: WaitingDmTurn;
}

const comeBack = Effect.fn("dmExtras.agent.videoWait.comeBack")(function* ({
  payload,
  turn,
}: ComeBackOptions) {
  const open = yield* pairStillOpen(turn);

  yield* Effect.annotateCurrentSpan("dm_agent.pair_open", open);

  if (!open) {
    yield* Effect.logInfo("Skipped a DM video come back because the pair is no longer open", {
      turnId: payload.turnId,
    });

    return "skipped" as const;
  }

  const about = yield* loadVideoReadyAbout(payload.assetId);

  return yield* runTriggeredDmAgentTurn({
    sourceKey: dmAgentVideoReadySourceKey(payload),
    messageId: turn.sourceMessageId,
    comeBack: Option.some(about),
  });
});

const waitAgain = Effect.fn("dmExtras.agent.videoWait.again")(function* (
  payload: DmAgentVideoWaitPayload,
) {
  const scheduling = yield* DmAgentVideoWaitScheduling;

  const delay = yield* nextVideoRecheckDelay;

  yield* scheduling.scheduleVideoWait({
    payload: { ...payload, attempt: payload.attempt + 1 },
    delay,
  });
});

export const runDmAgentVideoWait = Effect.fn("dmExtras.agent.videoWait")(function* (
  payload: DmAgentVideoWaitPayload,
) {
  const db = yield* PrismaService;

  const outcome = yield* readVideoProcessing(payload.assetId);
  const turn = yield* db.dmAgentTurn
    .findUnique({
      where: { id: payload.turnId },
      select: {
        status: true,
        organizationId: true,
        sourceMessageId: true,
        fromMemberId: true,
        toMemberId: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const turnCompleted = Option.exists(turn, ({ status }) => status === "completed");

  yield* Effect.annotateCurrentSpan({
    "dm_agent.turn_id": payload.turnId,
    "dm_agent.video_wait_attempt": payload.attempt,
    "dm_agent.turn_completed": turnCompleted,
    "file.id": payload.assetId,
    "video.wait_outcome": outcome,
  });

  if (Option.isNone(turn)) {
    yield* Effect.logWarning("The DM agent turn waiting on a video is gone", {
      turnId: payload.turnId,
    });

    return;
  }
  if (outcome !== "still_processing" && turnCompleted) {
    const cameBack = yield* comeBack({ payload, turn: turn.value });

    yield* Effect.annotateCurrentSpan("dm_agent.come_back_outcome", cameBack);

    return;
  }
  if (payload.attempt >= VIDEO_WAIT_MAX_ATTEMPTS) {
    yield* Effect.logWarning("Stopped waiting for a video the DM agent promised to revisit", {
      turnId: payload.turnId,
      assetId: payload.assetId,
      attempts: payload.attempt,
    });

    return;
  }

  yield* waitAgain(payload);
});

export const failDmAgentVideoWait = (payload: DmAgentVideoWaitPayload) =>
  failTriggeredDmAgentTurn(dmAgentVideoReadySourceKey(payload));
