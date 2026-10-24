import type { ProactiveLevel, SameTopicAnswer } from "#circleChat/proactive/types";
import type { OverlapCandidate, OverlapSource, PairResult } from "./types.ts";
import { Array, Effect, Either, Option } from "effect";
import { judgeSameTopic } from "#circleChat/proactive/judges";
import { PROACTIVE_LEVEL_POLICY } from "#circleChat/proactive/levels";
import { loadDrivers } from "./drivers.ts";
import { OverlapMatch } from "./types.ts";

export const overlapThreshold = (a: ProactiveLevel, b: ProactiveLevel) =>
  Math.max(
    PROACTIVE_LEVEL_POLICY[a].overlapMinConfidence,
    PROACTIVE_LEVEL_POLICY[b].overlapMinConfidence,
  );

export const isOverlapMatch = ({ relation, confidence }: SameTopicAnswer, threshold: number) =>
  relation === "same" && confidence >= threshold;

interface PairEntryOptions {
  readonly candidate: OverlapCandidate;
  readonly result: PairResult;
  readonly confidence: number | null;
  readonly threshold: number | null;
}

const pairEntry = ({ candidate, result, confidence, threshold }: PairEntryOptions) => ({
  postId: candidate.postId,
  teamId: candidate.scope.teamId,
  score: candidate.score,
  result,
  confidence,
  threshold,
});

interface JudgeCandidateOptions {
  readonly state: OverlapMatch;
  readonly source: OverlapSource;
  readonly candidate: OverlapCandidate;
  readonly requestKey: string;
  readonly nowMs: number;
}

const judgeCandidate = Effect.fn("circleChat.overlap.match.pair")(function* ({
  state,
  source,
  candidate,
  requestKey,
  nowMs,
}: JudgeCandidateOptions) {
  if (state._tag !== "Looking") return state;

  const drivers = yield* loadDrivers({ source, other: candidate, nowMs });

  if (Either.isLeft(drivers)) {
    return OverlapMatch.Looking({
      calls: state.calls,
      pairs: Array.append(
        state.pairs,
        pairEntry({ candidate, result: drivers.left, confidence: null, threshold: null }),
      ),
    });
  }

  const threshold = overlapThreshold(source.level, candidate.level);
  const judged = yield* judgeSameTopic({
    scope: source.scope,
    postId: source.postId,
    otherPostId: candidate.postId,
    requestKey: `${requestKey}-${candidate.postId}`,
    nowMs,
  });

  if (judged._tag === "JudgeFailed") {
    return OverlapMatch.JudgeFailed({
      pairs: Array.append(
        state.pairs,
        pairEntry({ candidate, result: "judge_failed", confidence: null, threshold }),
      ),
      calls: Array.appendAll(state.calls, Option.toArray(judged.call)),
    });
  }

  const { answer, call } = judged;
  const next = {
    pairs: Array.append(
      state.pairs,
      pairEntry({ candidate, result: answer.relation, confidence: answer.confidence, threshold }),
    ),
    calls: Array.append(state.calls, call),
  };

  if (!isOverlapMatch(answer, threshold)) return OverlapMatch.Looking(next);

  return OverlapMatch.Matched({
    ...next,
    other: candidate,
    answer,
    threshold,
    drivers: drivers.right,
  });
});

export interface MatchPairOptions {
  readonly source: OverlapSource;
  readonly candidates: ReadonlyArray<OverlapCandidate>;
  readonly requestKey: string;
  readonly nowMs: number;
}

export const matchPair = Effect.fn("circleChat.overlap.match")(function* ({
  source,
  candidates,
  requestKey,
  nowMs,
}: MatchPairOptions) {
  return yield* Effect.reduce(
    candidates,
    OverlapMatch.Looking({ pairs: [], calls: [] }),
    (state: OverlapMatch, candidate) =>
      judgeCandidate({ state, source, candidate, requestKey, nowMs }),
  );
});
