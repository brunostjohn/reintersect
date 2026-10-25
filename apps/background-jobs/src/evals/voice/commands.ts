import type { VoiceEvalCommand } from "#evals/voice/memoSummary/types";
import { Effect, Either, Match, Option, Schema } from "effect";
import {
  MEMO_SUMMARY_COMMAND,
  MEMO_SUMMARY_EVAL_USAGE,
  parseMemoSummaryCommand,
} from "#evals/voice/memoSummary/args";
import { rescoreMemoSummaryReport } from "#evals/voice/memoSummary/rescore";
import { estimateMemoSummaryRun, runMemoSummaryEval } from "#evals/voice/memoSummary/run";
import { validateMemoSummaryCorpus } from "#evals/voice/memoSummary/validate";

export const VOICE_EVAL_USAGE = MEMO_SUMMARY_EVAL_USAGE;

export class VoiceEvalArgsError extends Schema.TaggedError<VoiceEvalArgsError>()(
  "VoiceEvalArgsError",
  { message: Schema.String },
) {}

type MemoSummaryRunCommand = Extract<VoiceEvalCommand, { readonly _tag: "memoSummaryRun" }>;

const isPaidRun = (parsed: VoiceEvalCommand): parsed is MemoSummaryRunCommand =>
  parsed._tag === "memoSummaryRun" && parsed.options.allowPaid;

export const voiceCommandWithoutModel = (command: string, paths: readonly string[]) => {
  if (command !== MEMO_SUMMARY_COMMAND) return Option.none();

  return Either.match(parseMemoSummaryCommand(paths), {
    onLeft: (message) => Option.some(Effect.fail(new VoiceEvalArgsError({ message }))),
    onRight: (parsed) =>
      Match.value(parsed).pipe(
        Match.tagsExhaustive({
          memoSummaryValidate: ({ directory }) => Option.some(validateMemoSummaryCorpus(directory)),
          memoSummaryRun: ({ options }) =>
            options.allowPaid ? Option.none() : Option.some(estimateMemoSummaryRun(options)),
          memoSummaryRescore: ({ options }) => Option.some(rescoreMemoSummaryReport(options)),
        }),
      ),
  });
};

export const voiceCommandWithModel = (command: string, paths: readonly string[]) => {
  if (command !== MEMO_SUMMARY_COMMAND) return Option.none();

  return Option.map(
    Option.filter(Either.getRight(parseMemoSummaryCommand(paths)), isPaidRun),
    ({ options }) => runMemoSummaryEval(options),
  );
};
