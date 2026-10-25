import type {
  DetectAndScheduleOptions,
  DetectionSkipReason,
  JudgeCall,
  ProactiveScene,
  SceneCandidate,
} from "./types.ts";
import { Array, Clock, Effect, Match, Option } from "effect";
import { CircleAgentUnpromptedScheduling, UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import { buildBrief } from "./brief.ts";
import {
  detectionInput,
  detectionKey,
  sceneSourceKey,
  settleDetectionLog,
  writeDetectionLog,
} from "./detectionLog.ts";
import { judgeScene, openGate, pickScene } from "./detectSteps.ts";
import { loadDetectionAudience } from "./signalSources.ts";
import { gatherSignals } from "./signals.ts";
import { circleAgentProactiveEnabled } from "./spend.ts";
import { DetectionResult } from "./types.ts";

type LoggedSkipReason = Exclude<DetectionSkipReason, "disabled">;

const skipVerdict = (reason: LoggedSkipReason) =>
  Match.value(reason).pipe(
    Match.when("voice", () => "voice" as const),
    Match.whenOr("mentions", "no_signal", () => "below" as const),
    Match.whenOr("judge_rejected", "judged_recently", () => "judge_rejected" as const),
    Match.when("judge_failed", () => "jev_failed" as const),
    Match.orElse(() => "budget" as const),
  );

const triageAuthor = (scene: SceneCandidate) =>
  scene._tag === "triage" ? scene.authorMemberId : Option.none<string>();

export const detectionLabel = DetectionResult.$match({
  Scheduled: () => "scheduled",
  Skipped: ({ reason }) => reason,
  Duplicate: () => "duplicate",
  Unavailable: () => "unavailable",
});

interface SkipLog {
  readonly scenes: ReadonlyArray<SceneCandidate>;
  readonly scene: ProactiveScene | null;
  readonly call: Option.Option<JudgeCall>;
  readonly privacy: boolean;
}

const NOTHING_LOOKED_AT: SkipLog = { scenes: [], scene: null, call: Option.none(), privacy: false };

export const detectAndSchedule = Effect.fn("circleChat.proactive.detect")(function* (
  options: DetectAndScheduleOptions,
) {
  const scheduling = yield* CircleAgentUnpromptedScheduling;

  const enabled = yield* circleAgentProactiveEnabled;

  if (!enabled) return DetectionResult.Skipped({ reason: "disabled" });

  const { lane, scope, postId, anchorMessageId, act } = options;
  const nowMs = yield* Clock.currentTimeMillis;
  const requestKey = detectionKey({ lane, act, postId, anchorMessageId, nowMs });
  const logged = { scope, lane, requestKey, postId, anchorMessageId, nowMs };
  const skip = (reason: LoggedSkipReason, looked: SkipLog = NOTHING_LOOKED_AT) =>
    writeDetectionLog({
      ...logged,
      input: detectionInput(act, looked.scenes),
      output: { verdict: skipVerdict(reason), reason, scene: looked.scene },
      call: looked.call,
      privacy: looked.privacy,
    }).pipe(Effect.as(DetectionResult.Skipped({ reason })));

  const gate = yield* openGate({ scope, postId, anchorMessageId, nowMs });

  if (gate._tag === "Closed") return yield* skip(gate.reason);

  const audienceCircleIds = yield* loadDetectionAudience(scope);
  const found = yield* gatherSignals({ scope, postId, anchorMessageId, act, audienceCircleIds });

  if (Option.isNone(found)) return yield* skip("no_signal");

  const signals = found.value;
  const seen = { ...NOTHING_LOOKED_AT, scenes: signals.scenes, privacy: signals.privacy };
  const picked = pickScene({
    scenes: signals.scenes,
    level: gate.level,
    quietKinds: gate.calibration.quietKinds,
  });

  if (Option.isNone(picked)) return yield* skip("no_signal", seen);

  const judged = yield* judgeScene({ scope, postId, scene: picked.value, requestKey, nowMs });

  if (judged._tag === "Rejected") {
    return yield* skip(judged.reason, {
      ...seen,
      scene: picked.value._tag,
      call: judged.call,
    });
  }

  const { scene, call } = judged;
  const detection = yield* buildBrief({
    organizationId: scope.organizationId,
    act,
    signals,
    scene,
    reopens: judged.reopens,
    evidence: options.evidence ?? [],
    nowMs,
  });

  if (scene._tag === "who_knows" && !Array.isNonEmptyReadonlyArray(detection.candidateMemberIds)) {
    return yield* skip("person_mentions", { ...seen, scene: scene._tag, call });
  }

  const detectionId = yield* writeDetectionLog({
    ...logged,
    input: detectionInput(act, signals.scenes),
    output: detection,
    call,
    privacy: signals.privacy,
  });
  const connectionMemberId = Option.orElse(triageAuthor(scene), () => options.connectionMemberId);
  const outcome = yield* scheduling.schedule({
    organizationId: scope.organizationId,
    circleId: scope.teamId,
    sourceKey: sceneSourceKey({ postId, scene, anchorMessageId, nowMs }),
    anchor: UnpromptedAnchor.Thread({ postId, anchorMessageId }),
    origin: {
      _tag: "Proactive",
      lane,
      scene: scene._tag,
      detectionId,
      anchorMessageId: Option.getOrNull(anchorMessageId),
      connectionMemberId: Option.getOrNull(connectionMemberId),
    },
    connectionMemberId,
  });

  yield* settleDetectionLog({ id: detectionId, outcome });
  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.scene": scene._tag,
    "circle_chat.proactive.schedule": outcome,
  });

  return Match.value(outcome).pipe(
    Match.when("scheduled", () => DetectionResult.Scheduled({ detectionId, scene: scene._tag })),
    Match.when("duplicate", () => DetectionResult.Duplicate({ detectionId, scene: scene._tag })),
    Match.when("unavailable", () =>
      DetectionResult.Unavailable({ detectionId, scene: scene._tag }),
    ),
    Match.exhaustive,
  );
});
