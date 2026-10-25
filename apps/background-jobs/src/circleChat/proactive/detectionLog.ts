import type { UnpromptedDetection, UnpromptedScheduleOutcome } from "#circleAgent/unpromptedTypes";
import type { CircleScope } from "#circleChat/types";
import type { ProactiveCandidate } from "./candidate.ts";
import type { DetectionAct, DetectionLane, JudgeCall, SceneCandidate } from "./types.ts";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { ProactiveSceneSchema } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Equivalence, Match, Option, Order, Schema } from "effect";
import { markCircleTaskApplied } from "#circleChat/circleTaskLog";
import { utcDay } from "#circleChat/periodicJobs";
import { ProactiveTaskOutcomeSchema } from "./budgets.ts";
import { STRUCTURING_REOPENS_PROMPT_VERSION } from "./prompts.ts";

export const DETECTION_VERSION = "2026-10-22.1";

export const REOPENS_JUDGE_COOLDOWN = Duration.hours(24);

const REOPENS_JUDGEMENT_LOOKBACK = 20;

const DETECTION_PROMPT_NAME = "proactive_detection";

const DETECTION_PIPELINE = "proactive";

const RULES_PROVIDER = "rules";

interface AnchoredKeyOptions {
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly nowMs: number;
}

const anchorOrDay = ({ anchorMessageId, nowMs }: AnchoredKeyOptions) =>
  Option.getOrElse(anchorMessageId, () => utcDay(nowMs));

export interface DetectionKeyPrefixOptions {
  readonly lane: DetectionLane;
  readonly act: DetectionAct;
  readonly postId: string;
}

export const detectionKeyPrefix = ({ lane, act, postId }: DetectionKeyPrefixOptions) =>
  `${lane}-${act}-${postId}-`;

export interface DetectionKeyOptions extends AnchoredKeyOptions {
  readonly lane: DetectionLane;
  readonly act: DetectionAct;
}

export const detectionKey = (options: DetectionKeyOptions) =>
  `${detectionKeyPrefix(options)}${anchorOrDay(options)}`;

export const candidateAnchor = (candidate: ProactiveCandidate) =>
  candidate._tag === "unanswered" ? Option.some(candidate.messageId) : Option.none<string>();

export const proactiveCandidateKey = (candidate: ProactiveCandidate, nowMs: number) =>
  detectionKey({
    lane: "sweep",
    act: candidate._tag,
    postId: candidate.postId,
    anchorMessageId: candidateAnchor(candidate),
    nowMs,
  });

export interface SceneSourceKeyOptions extends AnchoredKeyOptions {
  readonly scene: SceneCandidate;
}

const sceneKeyPart = (scene: SceneCandidate) =>
  scene._tag === "follow_up" ? `${scene._tag}-${scene.noteId}` : scene._tag;

export const sceneSourceKey = (options: SceneSourceKeyOptions) =>
  `${options.postId}-${sceneKeyPart(options.scene)}-${anchorOrDay(options)}`;

export const DetectionVerdictSchema = Schema.Struct({
  verdict: ProactiveTaskOutcomeSchema,
  reason: Schema.String,
  scene: Schema.NullOr(ProactiveSceneSchema),
});

export type DetectionVerdict = typeof DetectionVerdictSchema.Type;

const sceneInput = (scene: SceneCandidate) =>
  scene._tag === "reopens"
    ? {
        scene: scene._tag,
        strength: scene.strength,
        decisionIds: Array.map(scene.decisions, ({ decisionId }) => decisionId),
      }
    : { scene: scene._tag, strength: scene.strength };

export const detectionInput = (act: DetectionAct, scenes: ReadonlyArray<SceneCandidate>) => ({
  act,
  scenes: Array.map(scenes, sceneInput),
});

const JudgedReopensInputSchema = Schema.Struct({
  scenes: Schema.Array(
    Schema.Struct({
      scene: Schema.String,
      decisionIds: Schema.optional(Schema.Array(Schema.String)),
    }),
  ),
});

const decisionIdSet = (ids: ReadonlyArray<string>) => Array.sort(Array.dedupe(ids), Order.string);

const sameDecisionIds = Array.getEquivalence(Equivalence.string);

const judgedDecisionIds = (input: unknown) =>
  Option.match(Schema.decodeUnknownOption(JudgedReopensInputSchema)(input), {
    onNone: () => [],
    onSome: ({ scenes }) =>
      Array.filterMap(scenes, ({ scene, decisionIds }) =>
        Option.filter(Option.fromNullable(decisionIds), () => scene === "reopens"),
      ),
  });

export interface ReopensJudgedRecentlyOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly decisionIds: ReadonlyArray<string>;
  readonly nowMs: number;
}

export const reopensJudgedRecently = Effect.fn("circleChat.proactive.detectionLog.reopensJudged")(
  function* ({ teamId, postId, decisionIds, nowMs }: ReopensJudgedRecentlyOptions) {
    const db = yield* PrismaService;

    const rows = yield* db.circleTaskLog.findMany({
      where: {
        teamId,
        task: "ambient",
        promptName: DETECTION_PROMPT_NAME,
        promptVersion: STRUCTURING_REOPENS_PROMPT_VERSION,
        postIds: { has: postId },
        createdAt: { gt: new Date(nowMs - Duration.toMillis(REOPENS_JUDGE_COOLDOWN)) },
      },
      orderBy: { createdAt: "desc" },
      take: REOPENS_JUDGEMENT_LOOKBACK,
      select: { input: true },
    });
    const wanted = decisionIdSet(decisionIds);
    const judged = Array.some(rows, ({ input }) =>
      Array.some(judgedDecisionIds(input), (ids) => sameDecisionIds(decisionIdSet(ids), wanted)),
    );

    yield* Effect.annotateCurrentSpan({ "circle_chat.proactive.reopens_judged_recently": judged });

    return judged;
  },
);

export interface WriteDetectionLogOptions {
  readonly scope: CircleScope;
  readonly lane: DetectionLane;
  readonly requestKey: string;
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly nowMs: number;
  readonly input: ReturnType<typeof detectionInput>;
  readonly output: UnpromptedDetection | DetectionVerdict;
  readonly call: Option.Option<JudgeCall>;
  readonly privacy: boolean;
}

export const writeDetectionLog = Effect.fn("circleChat.proactive.detectionLog.write")(function* ({
  scope,
  lane,
  requestKey,
  postId,
  anchorMessageId,
  nowMs,
  input,
  output,
  call,
  privacy,
}: WriteDetectionLogOptions) {
  const db = yield* PrismaService;

  const row = yield* db.circleTaskLog.create({
    data: {
      teamId: scope.teamId,
      task: "ambient",
      role: "primary",
      pass: lane,
      requestKey,
      day: utcDay(nowMs),
      provider: Option.match(call, {
        onNone: () => RULES_PROVIDER,
        onSome: (judge) => judge.provider,
      }),
      pipeline: DETECTION_PIPELINE,
      model: Option.getOrNull(Option.flatMap(call, ({ model }) => model)),
      promptName: DETECTION_PROMPT_NAME,
      promptVersion: Option.match(call, {
        onNone: () => DETECTION_VERSION,
        onSome: (judge) => judge.promptVersion,
      }),
      rulesVersion: RULES_VERSION,
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      privacy,
      postIds: [postId],
      messageIds: Option.toArray(anchorMessageId),
      input,
      output,
      outcome: "logged",
      fallbackReason: Option.getOrNull(
        Option.flatMap(call, ({ fallbackReason }) => fallbackReason),
      ),
      latencyMs: Option.getOrNull(Option.map(call, ({ latencyMs }) => Math.round(latencyMs))),
      costUsd: Option.getOrNull(Option.flatMap(call, ({ costUsd }) => costUsd)),
      createdAt: new Date(nowMs),
    },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.detection_id": row.id,
    "circle_chat.proactive.verdict": output.verdict,
  });

  return row.id;
});

export interface SettleDetectionLogOptions {
  readonly id: string;
  readonly outcome: UnpromptedScheduleOutcome;
}

export const failDetectionLog = Effect.fn("circleChat.proactive.detectionLog.fail")(function* (
  id: string,
) {
  const db = yield* PrismaService;

  return yield* db.circleTaskLog.updateMany({
    where: { id, outcome: { in: ["logged", "applied"] } },
    data: { outcome: "failed" },
  });
});

export const settleDetectionLog = Effect.fn("circleChat.proactive.detectionLog.settle")(function* ({
  id,
  outcome,
}: SettleDetectionLogOptions) {
  yield* Match.value(outcome).pipe(
    Match.when("scheduled", () => markCircleTaskApplied(id)),
    Match.when("unavailable", () => failDetectionLog(id)),
    Match.when("duplicate", () => Effect.void),
    Match.exhaustive,
  );
});
