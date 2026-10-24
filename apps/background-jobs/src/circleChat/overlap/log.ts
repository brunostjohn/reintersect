import type { UnpromptedDetection } from "#circleAgent/unpromptedTypes";
import type { JudgeCall } from "#circleChat/proactive/types";
import type {
  OverlapCandidate,
  OverlapLogInput,
  OverlapSource,
  OverlapVerdict,
  PairTrail,
} from "./types.ts";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { utcDay } from "#circleChat/periodicJobs";

export const OVERLAP_DETECTION_VERSION = "2026-10-22.1";

const OVERLAP_PROMPT_NAME = "overlap_detection";

const OVERLAP_PIPELINE = "proactive";

const RULES_PROVIDER = "rules";

const total = (values: ReadonlyArray<number>) =>
  Array.match(values, {
    onEmpty: () => null,
    onNonEmpty: (all) => Array.reduce(all, 0, (sum, value) => sum + value),
  });

const overlapPrivacy = Effect.fn("circleChat.overlap.log.privacy")(function* (
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(postIds)) return false;

  const imported = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      postId: { in: [...postIds] },
      OR: [{ chatArchiveMessage: { isNot: null } }, { connectReplica: { isNot: null } }],
    },
    select: { id: true },
  });

  return imported !== null;
});

interface WriteOverlapLogOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly input: OverlapLogInput;
  readonly output: UnpromptedDetection | OverlapVerdict;
  readonly calls: ReadonlyArray<JudgeCall>;
  readonly privacy: boolean;
}

const writeOverlapLog = Effect.fn("circleChat.overlap.log.write")(function* ({
  teamId,
  requestKey,
  nowMs,
  input,
  output,
  calls,
  privacy,
}: WriteOverlapLogOptions) {
  const db = yield* PrismaService;

  const last = Array.last(calls);
  const latency = total(Array.map(calls, ({ latencyMs }) => latencyMs));
  const row = yield* db.circleTaskLog.create({
    data: {
      teamId,
      task: "overlap",
      role: "primary",
      pass: "overlap",
      requestKey,
      day: utcDay(nowMs),
      provider: Option.match(last, {
        onNone: () => RULES_PROVIDER,
        onSome: ({ provider }) => provider,
      }),
      pipeline: OVERLAP_PIPELINE,
      model: Option.getOrNull(Option.flatMap(last, ({ model }) => model)),
      promptName: OVERLAP_PROMPT_NAME,
      promptVersion: Option.match(last, {
        onNone: () => OVERLAP_DETECTION_VERSION,
        onSome: ({ promptVersion }) => promptVersion,
      }),
      rulesVersion: RULES_VERSION,
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      privacy,
      postIds: Array.dedupe([
        input.source.postId,
        ...Array.map(input.candidates, ({ postId }) => postId),
      ]),
      messageIds: [],
      input,
      output,
      outcome: "logged",
      fallbackReason: Option.getOrNull(
        Option.flatMap(last, ({ fallbackReason }) => fallbackReason),
      ),
      latencyMs: latency === null ? null : Math.round(latency),
      costUsd: total(Array.getSomes(Array.map(calls, ({ costUsd }) => costUsd))),
      createdAt: new Date(nowMs),
    },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_chat.overlap.detection_id": row.id,
    "circle_chat.overlap.verdict": output.verdict,
  });

  return row.id;
});

export interface OverlapPassLog {
  readonly source: OverlapSource;
  readonly teamId: string;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly candidates: ReadonlyArray<OverlapCandidate>;
  readonly trail: PairTrail;
}

export interface RecordOverlapPassOptions extends OverlapPassLog {
  readonly output: UnpromptedDetection | OverlapVerdict;
}

export const overlapLogInput = ({ source, candidates, trail }: OverlapPassLog) =>
  ({
    source: { teamId: source.scope.teamId, postId: source.postId },
    candidates: Array.map(candidates, ({ scope, postId, score }) => ({
      teamId: scope.teamId,
      postId,
      score,
    })),
    pairs: trail.pairs,
  }) satisfies OverlapLogInput;

export const recordOverlapPass = Effect.fn("circleChat.overlap.log.record")(function* (
  options: RecordOverlapPassOptions,
) {
  const { source, trail } = options;
  const judged = Array.isNonEmptyReadonlyArray(trail.calls)
    ? [source.postId, ...Array.map(trail.pairs, ({ postId }) => postId)]
    : [];
  const privacy = yield* overlapPrivacy(judged);

  return yield* writeOverlapLog({
    teamId: options.teamId,
    requestKey: options.requestKey,
    nowMs: options.nowMs,
    input: overlapLogInput(options),
    output: options.output,
    calls: trail.calls,
    privacy,
  });
});
