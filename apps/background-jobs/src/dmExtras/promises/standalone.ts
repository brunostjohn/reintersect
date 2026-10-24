import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import type { ProviderRoute, TaskRoute } from "#circleChat/route/types";
import type { PromiseAnswer } from "./prompt.ts";
import { Array, Cause, Effect, Option, Schema } from "effect";
import { STRUCTURING_FRONTIER_MODEL } from "#circleChat/route/config";
import { PROMISE_STANDALONE_PROMPT_VERSION } from "#dmExtras/constants";
import { runDmTask } from "#dmExtras/task";

export const STANDALONE_PASS = "standalone";

const STANDALONE_MODEL: ProviderRoute = {
  provider: "openrouter",
  model: STRUCTURING_FRONTIER_MODEL,
  reasoning: "low",
};

export const PROMISE_STANDALONE_ROUTE: TaskRoute = {
  task: "promise",
  primary: STANDALONE_MODEL,
  shadow: Option.none(),
  fallback: STANDALONE_MODEL,
};

export const PromiseLinesAnswerSchema = Schema.Struct({
  lines: Schema.Array(
    Schema.Struct({
      key: Schema.String.annotations({ description: "The key of the line, such as N1" }),
      missing: Schema.String.annotations({
        description: "The stand-in that only the chat can fill, or an empty string",
      }),
      clear: Schema.Boolean.annotations({
        description:
          "true when someone reading only this line knows what will be done and what it is about",
      }),
    }),
  ).annotations({ description: "One entry per line, in the order given" }),
});

export type PromiseLinesAnswer = typeof PromiseLinesAnswerSchema.Type;

export interface PromiseLine {
  readonly key: string;
  readonly text: string;
}

export const standalonePrompt = (lines: ReadonlyArray<PromiseLine>) =>
  Array.join(
    [
      "Each line below is a promise someone made to a teammate. It is shown on its own in a list of open promises, without the chat it came from. For each line, decide whether a teammate who reads only that line knows what the work is.",
      'A line is unclear only when the person or thing it is about is a stand-in that only the chat can fill: a pronoun or "this", "that" or "it" ("Reply to her", "Send it over", "Have a look at that", "Sort this out"), "the other one", a word so general it could be anything the team works on ("Check the thing", "Handle the stuff"), or a catch-all word every piece of work has, such as the bug, the doc, the link or the setting, with nothing in the line to say which one ("Fix the bug", "Update the doc", "Send the link"). A pronoun for someone or something the line itself names is fine: "Call Priya and walk her through the rota".',
      'Anything the team would know by its name is clear, with or without "the", even when the name means nothing to you: "Fix the checkout page", "Update the pricing doc", "Ship the login fix", "Send Kai the launch deck", "Email Northwind about the late invoice". Short lines are fine. When in doubt, the line is clear.',
      "Return one entry per line with its key.",
      "",
      "Lines:",
      ...Array.map(lines, ({ key, text }) => `${key}: ${text}`),
    ],
    "\n",
  );

const lineProblems = (keys: ReadonlyArray<string>) => (answer: PromiseLinesAnswer) => {
  const answered = Array.map(answer.lines, ({ key }) => key);

  return [
    ...Array.filterMap(keys, (key) =>
      Option.liftPredicate(
        `Line ${key} needs exactly one entry`,
        () => Array.filter(answered, (other) => other === key).length !== 1,
      ),
    ),
    ...Array.filterMap(Array.dedupe(answered), (key) =>
      Option.liftPredicate(`${key} isn't one of the lines`, () => !Array.contains(keys, key)),
    ),
  ];
};

export const unclearKeysOf = (answer: PromiseLinesAnswer) =>
  Array.filterMap(answer.lines, ({ key, clear }) => Option.liftPredicate(key, () => !clear));

export const withoutPromises = (
  answer: PromiseAnswer,
  keys: ReadonlyArray<string>,
): PromiseAnswer => ({
  ...answer,
  promises: Array.filter(answer.promises, ({ key }) => !Array.contains(keys, key)),
});

export interface UnclearPromisesOptions {
  readonly lines: ReadonlyArray<PromiseLine>;
  readonly source: PromiseSource;
  readonly organizationId: string;
  readonly requestKey: string;
  readonly privacy: boolean;
}

export const readPromiseLines = Effect.fn("dmExtras.promises.readLines")(function* ({
  lines,
  source,
  organizationId,
  requestKey,
  privacy,
}: UnclearPromisesOptions) {
  if (!Array.isNonEmptyReadonlyArray(lines)) return Option.some(Array.empty<string>());

  const result = yield* runDmTask({
    spec: {
      schema: PromiseLinesAnswerSchema,
      prompt: standalonePrompt(lines),
      promptName: "dm_extras_promise_standalone",
      promptVersion: PROMISE_STANDALONE_PROMPT_VERSION,
      problems: lineProblems(Array.map(lines, ({ key }) => key)),
    },
    context: { organizationId, task: "promise", scope: source, pass: STANDALONE_PASS, privacy },
    requestKey: `${requestKey}-standalone`,
    route: PROMISE_STANDALONE_ROUTE,
  });

  return Option.map(result.answer, unclearKeysOf);
});

export const unclearPromises = (options: UnclearPromisesOptions) =>
  readPromiseLines(options).pipe(
    Effect.map(Option.getOrElse(() => Array.empty<string>())),
    Effect.catchAll((error) =>
      Effect.logWarning("Kept promise lines unread: the standalone read failed", {
        requestKey: options.requestKey,
        source: options.source,
        cause: Cause.pretty(Cause.fail(error)),
      }).pipe(Effect.as(Array.empty<string>())),
    ),
  );
