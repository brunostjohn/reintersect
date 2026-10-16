import type { NextSteps, RunOptions } from "./types";
import { NodeContext } from "@effect/platform-node";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { CreateOutput, Prompter } from "#ui/output";
import { CreateEnvironment, type CreateEnvironmentShape } from "./environment";
import { CreatePromptCancelledError } from "./errors";
import { ProcessRunner } from "./runner";

export interface PromptScript {
  readonly texts?: ReadonlyArray<string>;
  readonly selects?: ReadonlyArray<string>;
  readonly confirms?: ReadonlyArray<boolean>;
}

export interface TestRecord {
  readonly asked: Ref.Ref<ReadonlyArray<string>>;
  readonly runs: Ref.Ref<ReadonlyArray<RunOptions>>;
  readonly skipped: Ref.Ref<ReadonlyArray<string>>;
  readonly notes: Ref.Ref<ReadonlyArray<string>>;
  readonly nextSteps: Ref.Ref<Option.Option<NextSteps>>;
}

export interface TestLayerOptions {
  readonly environment: Partial<CreateEnvironmentShape>;
  readonly script?: PromptScript;
  readonly exitCodeOf?: (options: RunOptions) => number;
}

const takeFrom = <A>(queue: Ref.Ref<ReadonlyArray<A>>) =>
  Ref.modify(queue, (items) => [Array.head(items), Array.drop(items, 1)] as const).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new CreatePromptCancelledError()),
        onSome: Effect.succeed,
      }),
    ),
  );

export const makeTestLayers = Effect.fn("test.makeTestLayers")(function* (
  options: TestLayerOptions,
) {
  const record: TestRecord = {
    asked: yield* Ref.make<ReadonlyArray<string>>([]),
    runs: yield* Ref.make<ReadonlyArray<RunOptions>>([]),
    skipped: yield* Ref.make<ReadonlyArray<string>>([]),
    notes: yield* Ref.make<ReadonlyArray<string>>([]),
    nextSteps: yield* Ref.make(Option.none<NextSteps>()),
  };
  const texts = yield* Ref.make(options.script?.texts ?? []);
  const selects = yield* Ref.make(options.script?.selects ?? []);
  const confirms = yield* Ref.make(options.script?.confirms ?? []);

  const ask = (message: string) => Ref.update(record.asked, Array.append(message));

  const prompter = Layer.succeed(Prompter, {
    text: (prompt) => ask(prompt.message).pipe(Effect.zipRight(takeFrom(texts))),
    select: (prompt) =>
      ask(prompt.message).pipe(
        Effect.zipRight(takeFrom(selects)),
        Effect.flatMap((value) =>
          Array.findFirst(prompt.choices, (choice) => choice.value === value).pipe(
            Option.match({
              onNone: () => Effect.fail(new CreatePromptCancelledError()),
              onSome: (choice) => Effect.succeed(choice.value),
            }),
          ),
        ),
      ),
    confirm: (prompt) => ask(prompt.message).pipe(Effect.zipRight(takeFrom(confirms))),
    session: (effect) => effect,
  });
  const output = Layer.succeed(CreateOutput, {
    intro: () => Effect.void,
    tasks: (_specs, run) =>
      run({
        run: (_id, effect) => effect,
        skip: (id) => Ref.update(record.skipped, Array.append(id)),
      }),
    nextSteps: (steps) => Ref.set(record.nextSteps, Option.some(steps)),
    note: (text) => Ref.update(record.notes, Array.append(text)),
    failure: (text) => Ref.update(record.notes, Array.append(text)),
  });
  const runner = Layer.succeed(ProcessRunner, {
    run: (run) =>
      Ref.update(record.runs, Array.append(run)).pipe(
        Effect.as({ exitCode: options.exitCodeOf?.(run) ?? 0, output: "" }),
      ),
  });
  const environment = Layer.succeed(CreateEnvironment, {
    argv: [],
    cwd: ".",
    interactive: false,
    windows: false,
    userAgent: Option.none(),
    ...options.environment,
  });

  return {
    record,
    layer: Layer.mergeAll(prompter, output, runner, environment, NodeContext.layer),
  };
});
