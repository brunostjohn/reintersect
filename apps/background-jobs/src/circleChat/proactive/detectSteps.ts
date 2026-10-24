import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { CircleScope } from "#circleChat/types";
import type { VoiceSpeaker } from "#circleChat/voice/types";
import type { ProactiveLevel } from "./types.ts";
import { Array, Effect, HashSet, Option, Order, pipe } from "effect";
import { messageVoiceUnits, voiceFree } from "#circleChat/voice/claim";
import { VoiceUnit } from "#circleChat/voice/types";
import { proactiveBudget } from "./budgets.ts";
import { loadCalibration } from "./calibration.ts";
import { reopensJudgedRecently } from "./detectionLog.ts";
import { judgeReopens, reopensDecisionId } from "./judges.ts";
import { isProactiveLevel, sceneAllowed } from "./levels.ts";
import { spendAllowed } from "./spend.ts";
import { DetectionGate, JudgedScene, SceneCandidate } from "./types.ts";

export const DETECTION_SPEAKER: VoiceSpeaker = "ambient";

const strongestFirst = Order.reverse(
  Order.mapInput(Order.number, ({ strength }: SceneCandidate) => strength),
);

export const detectionVoiceUnits = (postId: string, anchorMessageId: Option.Option<string>) =>
  Option.match(anchorMessageId, {
    onNone: () => [VoiceUnit.Conversation({ postId })],
    onSome: (messageId) => messageVoiceUnits({ messageId, postId }),
  });

export interface OpenGateOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly nowMs: number;
}

export const openGate = Effect.fn("circleChat.proactive.detect.gate")(function* ({
  scope,
  postId,
  anchorMessageId,
  nowMs,
}: OpenGateOptions) {
  const calibration = yield* loadCalibration({ teamId: scope.teamId, nowMs });
  const level = calibration.effectiveLevel(scope.level);

  if (!isProactiveLevel(level)) return DetectionGate.Closed({ reason: "mentions" });

  const voice = yield* voiceFree({
    units: detectionVoiceUnits(postId, anchorMessageId),
    speaker: DETECTION_SPEAKER,
    now: new Date(nowMs),
  });

  if (voice._tag === "VoiceHeld") return DetectionGate.Closed({ reason: "voice" });

  const spend = yield* spendAllowed(scope.organizationId);

  if (!spend) return DetectionGate.Closed({ reason: "spend" });

  const budget = yield* proactiveBudget({
    organizationId: scope.organizationId,
    teamId: scope.teamId,
    postId: Option.some(postId),
    level,
    lane: "ambient",
    stage: "detection",
    nowMs,
    mentionedMemberIds: [],
  });

  if (!budget.allowed) return DetectionGate.Closed({ reason: budget.reason });

  return DetectionGate.Open({ level, calibration });
});

export interface PickSceneOptions {
  readonly scenes: ReadonlyArray<SceneCandidate>;
  readonly level: ProactiveLevel;
  readonly quietKinds: HashSet.HashSet<ProactiveCase>;
}

export const pickScene = ({ scenes, level, quietKinds }: PickSceneOptions) =>
  pipe(
    scenes,
    Array.filter(({ _tag }) => sceneAllowed(level, _tag) && !HashSet.has(quietKinds, _tag)),
    Array.sort(strongestFirst),
    Array.head,
  );

export interface JudgeSceneOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly scene: SceneCandidate;
  readonly requestKey: string;
  readonly nowMs: number;
}

export const judgeScene = Effect.fn("circleChat.proactive.detect.judge")(function* ({
  scope,
  postId,
  scene,
  requestKey,
  nowMs,
}: JudgeSceneOptions) {
  if (scene._tag !== "reopens") {
    return JudgedScene.Accepted({ scene, call: Option.none(), reopens: Option.none() });
  }

  const judgedRecently = yield* reopensJudgedRecently({
    teamId: scope.teamId,
    postId,
    decisionIds: Array.map(scene.decisions, ({ decisionId }) => decisionId),
    nowMs,
  });

  if (judgedRecently) {
    return JudgedScene.Rejected({ reason: "judged_recently", call: Option.none() });
  }

  const result = yield* judgeReopens({
    scope,
    message: scene.message,
    decisions: scene.decisions,
    requestKey,
  });

  if (result._tag === "JudgeFailed") {
    return JudgedScene.Rejected({ reason: "judge_failed", call: result.call });
  }

  const reopened = Option.flatMap(reopensDecisionId(result.answer), (decisionId) =>
    Array.findFirst(scene.decisions, (decision) => decision.decisionId === decisionId),
  );

  return Option.match(reopened, {
    onNone: () =>
      JudgedScene.Rejected({ reason: "judge_rejected", call: Option.some(result.call) }),
    onSome: (decision) =>
      JudgedScene.Accepted({
        scene: SceneCandidate.reopens({
          strength: scene.strength,
          message: scene.message,
          decisions: [decision],
        }),
        call: Option.some(result.call),
        reopens: Option.some(result.answer),
      }),
  });
});
