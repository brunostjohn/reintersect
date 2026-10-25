import type { MemoCaseRun, MemoSummaryAttempt } from "./types.ts";
import { AiError } from "@effect/ai";
import { Duration, Effect, Option } from "effect";
import { MEMORY_EVAL_ZERO_USAGE, memoryEvalModelUsage } from "#evals/memory/runs/usage";
import { MEMO_SUMMARY_REASONING, memoSummaryRequest, shortMemoSummary } from "#voiceMemos/summary";
import { judgeMemoGist } from "./judge.ts";
import { scoreMemoSummary } from "./score.ts";

export const MEMO_SUMMARY_EVAL_REASONING = MEMO_SUMMARY_REASONING;

const isMalformedOutput = (error: unknown) =>
  AiError.isAiError(error) && error._tag === "MalformedOutput";

export const attemptShortMemo = ({ name, value, prepared, run }: MemoCaseRun) =>
  Option.match(shortMemoSummary(prepared.transcript), {
    onNone: (): MemoSummaryAttempt => ({
      fixture: name,
      slice: value.slice,
      run,
      path: "short",
      status: "failed",
      error: "The short memo has no words to summarise",
    }),
    onSome: (summary): MemoSummaryAttempt => {
      const answer = { ...summary, resolved: [] };

      return {
        fixture: name,
        slice: value.slice,
        run,
        path: "short",
        status: "completed",
        latencyMs: 0,
        usage: MEMORY_EVAL_ZERO_USAGE,
        output: answer,
        score: scoreMemoSummary({ fixture: value, prepared, answer, path: "short" }),
        judge: null,
      };
    },
  });

export const attemptModelMemo = ({ name, value, prepared, run, model, judge }: MemoCaseRun) => {
  const base = { fixture: name, slice: value.slice, run, path: "model" as const };

  return memoSummaryRequest({
    model,
    request: prepared.request,
    observability: {
      spanName: "evals.voice.memo_summary",
      properties: { feature: "voice_memo_summary_eval", fixture: name },
    },
  }).pipe(
    Effect.timed,
    Effect.matchEffect({
      onFailure: (error) =>
        Effect.succeed<MemoSummaryAttempt>({
          ...base,
          status: isMalformedOutput(error) ? "invalid" : "failed",
          error: String(error),
        }),
      onSuccess: ([duration, response]) =>
        Effect.if(judge, {
          onTrue: () =>
            judgeMemoGist({
              prepared,
              headline: response.value.headline,
              gist: response.value.gist,
            }),
          onFalse: () => Effect.succeed(null),
        }).pipe(
          Effect.map(
            (judgement): MemoSummaryAttempt => ({
              ...base,
              status: "completed",
              latencyMs: Duration.toMillis(duration),
              usage: memoryEvalModelUsage(response.usage, response.costUsd),
              output: response.value,
              score: scoreMemoSummary({
                fixture: value,
                prepared,
                answer: response.value,
                path: "model",
              }),
              judge: judgement,
            }),
          ),
        ),
    }),
  );
};
