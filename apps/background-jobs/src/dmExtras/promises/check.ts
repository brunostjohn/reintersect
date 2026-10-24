import type { DmTaskScopeIds } from "#dmExtras/types";
import type { PromiseCheckAnswer, PromiseCheckPromptInput } from "./checkPrompt.ts";
import type { PromiseCheckVerdict } from "./checkVerdict.ts";
import { Array, Effect, Option } from "effect";
import { PROMISE_CHECK_CUTOFFS, PROMISE_CHECK_PROMPT_VERSION } from "#dmExtras/constants";
import { runLoggedDmTask } from "#dmExtras/taskLog";
import { PromiseCheckAnswerSchema, promiseCheckPrompt } from "./checkPrompt.ts";
import { promiseCheckProblems, settlePromiseCheck } from "./checkVerdict.ts";

export interface JudgePromiseOptions {
  readonly input: PromiseCheckPromptInput;
  readonly organizationId: string;
  readonly requestKey: string;
  readonly scope: DmTaskScopeIds;
}

export type PromiseReading =
  | { readonly _tag: "Invalid"; readonly logId: string }
  | {
      readonly _tag: "Judged";
      readonly logId: string;
      readonly verdict: PromiseCheckVerdict;
      readonly answer: PromiseCheckAnswer;
    };

export const promiseCheckTask = (input: PromiseCheckPromptInput, organizationId: string) => ({
  spec: {
    schema: PromiseCheckAnswerSchema,
    prompt: promiseCheckPrompt(input),
    promptName: "dm_extras_promise_check",
    promptVersion: PROMISE_CHECK_PROMPT_VERSION,
    problems: promiseCheckProblems(input),
  },
  context: {
    organizationId,
    task: "promise_check" as const,
    scope: input.source,
    pass: "promise_check",
    privacy: true,
  },
});

export const readPromise = Effect.fn("dmExtras.promises.read")(function* ({
  input,
  organizationId,
  requestKey,
  scope,
}: JudgePromiseOptions) {
  const { logId, result } = yield* runLoggedDmTask({
    ...promiseCheckTask(input, organizationId),
    requestKey,
    subject: { ...scope, input, messageIds: Array.map(input.messages, ({ id }) => id) },
  });

  const { answer, problems } = result;
  const reading = Option.match(answer, {
    onNone: (): PromiseReading => ({ _tag: "Invalid", logId }),
    onSome: (valid): PromiseReading => ({
      _tag: "Judged",
      logId,
      verdict: settlePromiseCheck({ input, answer: valid, cutoffs: PROMISE_CHECK_CUTOFFS }),
      answer: valid,
    }),
  });

  yield* Effect.logWarning("A promise re-read gave no usable answer, so the promise stands", {
    requestKey,
    source: input.source,
    problems: problems.length,
  }).pipe(Effect.when(() => reading._tag === "Invalid"));
  yield* Effect.annotateCurrentSpan({
    "promise_check.source": input.source,
    "promise_check.messages": input.messages.length,
    "promise_check.omitted": input.omitted,
    "promise_check.reading": reading._tag,
  });

  return reading;
});
