import type { DmTaskResult } from "#dmExtras/task";
import type { DmTaskScopeIds } from "#dmExtras/types";
import type { PromiseAnswer, PromisePromptInput } from "./prompt.ts";
import { Array, Effect, Option, pipe } from "effect";
import { PROMISE_MIN_CONFIDENCE, PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { runDmTask } from "#dmExtras/task";
import { runLoggedDmTask } from "#dmExtras/taskLog";
import { promiseProblems } from "./problems.ts";
import { PromiseAnswerSchema, promisePrompt } from "./prompt.ts";
import { EMPTY_PROMISE_SETTLEMENT, settlePromises } from "./settle.ts";

export interface ExtractPromisesOptions {
  readonly input: PromisePromptInput;
  readonly organizationId: string;
  readonly requestKey: string;
  readonly privacy: boolean;
}

const promiseTask = ({ input, organizationId, requestKey, privacy }: ExtractPromisesOptions) => ({
  spec: {
    schema: PromiseAnswerSchema,
    prompt: promisePrompt(input),
    promptName: "dm_extras_promise",
    promptVersion: PROMISE_PROMPT_VERSION,
    problems: promiseProblems(input),
  },
  context: {
    organizationId,
    task: "promise" as const,
    scope: input.source,
    pass: "promise",
    privacy,
  },
  requestKey,
});

interface SettleExtractionOptions {
  readonly input: PromisePromptInput;
  readonly result: DmTaskResult<PromiseAnswer>;
  readonly requestKey: string;
}

const settledExtraction = Effect.fn("dmExtras.promises.settleExtraction")(function* ({
  input,
  result,
  requestKey,
}: SettleExtractionOptions) {
  const settlement = pipe(
    result.answer,
    Option.map((answer) =>
      settlePromises({ input, answer, minConfidence: PROMISE_MIN_CONFIDENCE }),
    ),
    Option.getOrElse(() => EMPTY_PROMISE_SETTLEMENT),
  );

  yield* Effect.logInfo("Left a promise as it was: the change was under the confidence cut-off", {
    requestKey,
    source: input.source,
    changes: settlement.ignored,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(settlement.ignored)));

  return settlement;
});

export const extractPromises = Effect.fn("dmExtras.promises.extract")(function* (
  options: ExtractPromisesOptions,
) {
  const result = yield* runDmTask(promiseTask(options));

  return yield* settledExtraction({
    input: options.input,
    result,
    requestKey: options.requestKey,
  });
});

export interface ExtractLoggedPromisesOptions extends ExtractPromisesOptions {
  readonly scope: DmTaskScopeIds;
}

const promiseMessageIds = (input: PromisePromptInput) =>
  Array.dedupe(
    Array.flatMap(input.targets, ({ message, context }) => [
      ...Array.map(context, ({ id }) => id),
      message.id,
    ]),
  );

export const extractLoggedPromises = Effect.fn("dmExtras.promises.extractLogged")(function* ({
  scope,
  ...options
}: ExtractLoggedPromisesOptions) {
  const { logId, result } = yield* runLoggedDmTask({
    ...promiseTask(options),
    subject: { ...scope, input: options.input, messageIds: promiseMessageIds(options.input) },
  });
  const settlement = yield* settledExtraction({
    input: options.input,
    result,
    requestKey: options.requestKey,
  });

  return { logId, settlement, answer: result.answer };
});
