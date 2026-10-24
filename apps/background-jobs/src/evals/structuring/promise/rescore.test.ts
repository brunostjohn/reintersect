import type { PromiseAnswer, PromiseTarget } from "#dmExtras/promises/prompt";
import type { PromiseRunRow } from "#evals/structuring/promise/artifact";
import type { PromiseExample, PromiseSet } from "#evals/structuring/promise/types";
import { FetchHttpClient, FileSystem, type HttpClient, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Array, Cause, Effect, Exit, Layer, Option } from "effect";
import { PROMISE_MIN_CONFIDENCE, PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { structuringCommandWithoutModel } from "#evals/structuring/commands/cli";
import { EMPTY_SETTLED, PROMISE_RUN_MODE } from "#evals/structuring/promise/artifact";
import { PROMISE_SET_VERSION, promiseExamples } from "#evals/structuring/promise/examples";
import { PromiseGateFailedError } from "#evals/structuring/promise/gate";
import { promiseInputOf } from "#evals/structuring/promise/input";
import { settledAt } from "#evals/structuring/promise/outcome";

const PERFECT_READER = "perfect-reader";

const PERFECT_CONFIDENCE = 0.9;

type Entry = Omit<PromiseAnswer["promises"][number], "key" | "confidence">;

const targetOf = (targets: ReadonlyArray<PromiseTarget>, messageId: string) =>
  Array.findFirst(targets, ({ message }) => message.id === messageId);

const standingEntries = (example: PromiseExample, targets: ReadonlyArray<PromiseTarget>) =>
  Array.filterMap(example.gold, (gold) =>
    Option.map(
      Array.findFirst([gold.messageId, ...gold.alternateMessageIds], (anchor) =>
        Option.isSome(targetOf(targets, anchor)),
      ),
      (messageId): Entry => ({
        messageId,
        ownerId: gold.ownerId,
        counterpartIds: gold.counterpartIds,
        text: gold.text,
        due: gold.due,
        replaces: null,
      }),
    ),
  );

const revisingEntries = (example: PromiseExample, targets: ReadonlyArray<PromiseTarget>) =>
  Array.filterMap(example.stored, ({ alias, ownerId, counterpartIds, text, expected }) =>
    Option.map(
      Option.filter(
        Option.fromNullable(expected),
        ({ kind, messageId }) =>
          (kind === "redate" || kind === "reword") &&
          Option.exists(targetOf(targets, messageId), ({ canChange }) =>
            Array.contains(canChange, alias),
          ),
      ),
      ({ messageId, dueDate }): Entry => ({
        messageId,
        ownerId,
        counterpartIds,
        text,
        due: dueDate === null ? null : { date: dueDate, time: null },
        replaces: alias,
      }),
    ),
  );

const closingEntries = (example: PromiseExample, targets: ReadonlyArray<PromiseTarget>) =>
  Array.filterMap(example.stored, ({ alias, expected }) =>
    Option.map(
      Option.filter(
        Option.fromNullable(expected),
        ({ kind, messageId }) =>
          (kind === "close" || kind === "done") &&
          Option.exists(targetOf(targets, messageId), ({ canChange, canRelease }) =>
            Array.contains([...canChange, ...canRelease], alias),
          ),
      ),
      ({ messageId }) => ({ messageId, promise: alias, confidence: PERFECT_CONFIDENCE }),
    ),
  );

const perfectAnswer = (
  example: PromiseExample,
  targets: ReadonlyArray<PromiseTarget>,
): PromiseAnswer => ({
  promises: Array.map(
    [...standingEntries(example, targets), ...revisingEntries(example, targets)],
    (entry, index) => ({ ...entry, key: `N${index + 1}`, confidence: PERFECT_CONFIDENCE }),
  ),
  withdrawals: closingEntries(example, targets),
});

const perfectRow = (example: PromiseExample): PromiseRunRow =>
  Option.match(promiseInputOf(example), {
    onNone: (): PromiseRunRow => ({
      exampleId: example.id,
      outcome: "noTargets",
      failure: null,
      targetIds: [],
      doorFlagged: example.doorFlagged,
      calls: [],
      settled: EMPTY_SETTLED,
    }),
    onSome: ({ targets }): PromiseRunRow => {
      const answer = perfectAnswer(example, targets);

      return {
        exampleId: example.id,
        outcome: "ran",
        failure: null,
        targetIds: Array.map(targets, ({ message }) => message.id),
        doorFlagged: example.doorFlagged,
        calls: [
          {
            call: "initial",
            pass: "promise",
            unclear: [],
            provider: "openrouter",
            model: PERFECT_READER,
            reasoning: "low",
            costUsd: 0,
            latencyMs: 1,
            promptChars: 4,
            answer,
          },
        ],
        settled: settledAt({
          example,
          answer: Option.some(answer),
          minConfidence: PROMISE_MIN_CONFIDENCE,
        }),
      };
    },
  });

const artifactJson = (set: PromiseSet, rows: ReadonlyArray<PromiseRunRow>) =>
  JSON.stringify({
    mode: PROMISE_RUN_MODE,
    identity: {
      set,
      examplesVersion: PROMISE_SET_VERSION,
      promptVersion: PROMISE_PROMPT_VERSION,
      contract: STRUCTURING_CONTRACT_VERSION,
      minConfidence: PROMISE_MIN_CONFIDENCE,
      route: { provider: "openrouter", model: PERFECT_READER, reasoning: "low" },
    },
    rows,
  });

const exitOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.match(exit, {
    onSuccess: () => "exit 0",
    onFailure: (cause) =>
      Option.match(Cause.failureOption(cause), {
        onNone: () => "defect",
        onSome: (error) =>
          error instanceof PromiseGateFailedError ? `gate ${error.status}` : "other failure",
      }),
  });

const rescoreLayer = Layer.mergeAll(BunContext.layer, FetchHttpClient.layer);

type CommandWithoutModel = Effect.Effect<
  unknown,
  unknown,
  FileSystem.FileSystem | Path.Path | HttpClient.HttpClient
>;

const rescoreCommand = (
  artifact: string,
  flags: ReadonlyArray<string>,
): Option.Option<CommandWithoutModel> =>
  structuringCommandWithoutModel("promise", ["rescore", `--artifact=${artifact}`, ...flags]);

describe("promise rescore through the eval CLI", () => {
  it.scoped(
    "exits non-zero when the held-out gate fails or the run can't be judged, and zero for a pass or a tuning run",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        const directory = yield* fileSystem.makeTempDirectoryScoped();
        const heldoutRows = Array.map(promiseExamples("heldout"), perfectRow);
        const tuningRows = Array.map(promiseExamples("tuning"), perfectRow);
        const artifacts = [
          ["heldout", artifactJson("heldout", heldoutRows)],
          ["tuning", artifactJson("tuning", tuningRows)],
          ["heldout-partial", artifactJson("heldout", Array.drop(heldoutRows, 1))],
          ["tuning-partial", artifactJson("tuning", Array.drop(tuningRows, 1))],
        ] as const;
        const rescore = (name: string, flags: ReadonlyArray<string> = []) =>
          Effect.map(
            Effect.exit(
              Option.getOrThrow(rescoreCommand(path.join(directory, `${name}.json`), flags)),
            ),
            exitOf,
          );

        yield* Effect.forEach(
          artifacts,
          ([name, json]) => fileSystem.writeFileString(path.join(directory, `${name}.json`), json),
          { discard: true },
        );

        expect(yield* rescore("heldout")).toBe("exit 0");
        expect(yield* rescore("tuning")).toBe("exit 0");
        expect(yield* rescore("heldout", ["--min-confidence=0.95"])).toBe("gate fail");
        expect(yield* rescore("tuning", ["--min-confidence=0.95"])).toBe("exit 0");
        expect(yield* rescore("heldout-partial")).toBe("gate noVerdict");
        expect(yield* rescore("tuning-partial")).toBe("gate noVerdict");
      }).pipe(Effect.provide(rescoreLayer)),
    { timeout: 60_000 },
  );
});
