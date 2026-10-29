import type { HomeBriefEvalFixture } from "./fixture";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { Array, Console, Effect, Either, Option, Schema } from "effect";
import { evalCorpusConcurrency, readJsonFixture, readNumberedFixtures } from "#evals/corpus";
import { parseEvalFlags } from "#evals/flags";
import { decodeFlags } from "#evals/stories/commands/args";
import { parseRouteChoice, StoryRouteFlagsSchema } from "#evals/stories/commands/suiteArgs";
import { StoryRouteChoice } from "#evals/stories/routes/types";
import { HomeBriefModel } from "#home/briefModel";
import { HOME_BRIEF_PROMPT_VERSION, homeBriefPrompt } from "#home/briefPrompt";
import { HomeBriefEvalError } from "./errors";
import { fixtureBriefEvents, HomeBriefEvalFixtureSchema } from "./fixture";
import { gateHomeBriefOpenRouter, homeBriefSubscriptionModel } from "./route";
import { aggregateHomeBriefScores, scoreHomeBrief } from "./score";

export const HOME_BRIEF_EVAL_USAGE =
  "home-brief: validate <directory> | run <directory> [--runs=1..5] [--out=<run.json>] [--provider=AnthropicClaudeCode|OpenAICodex|OpenRouter] [--cap=<usd> --allow-paid, OpenRouter only] [--catalog=<file>] (run inside pnpm stack exec)";

const MAX_RUNS = 5;

const CHARS_PER_TOKEN = 4;

const EVAL_MEMBER_ID = "member-eval";

const EVAL_ORGANIZATION_ID = "org-eval";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

export const readHomeBriefFixtures = (directory: string) =>
  readNumberedFixtures(directory, (path) => readJsonFixture(path, HomeBriefEvalFixtureSchema));

const check = (failed: boolean, message: string) => (failed ? [message] : []);

interface NamedFixture {
  readonly name: string;
  readonly value: HomeBriefEvalFixture;
}

export const validateHomeBriefFixture = ({ name, value }: NamedFixture) => {
  const events = fixtureBriefEvents(value);
  const selected = Array.filterMap(events, (event) =>
    event._tag === "story" ? Option.some(event.storyId) : Option.none(),
  );
  const storyIds = Array.map(value.stories, ({ id }) => id);
  const changeIds = Array.flatMap(value.stories, ({ changes }) =>
    Array.map(changes, ({ id }) => id),
  );
  const { cited, absent } = value.expected;
  const prompt = homeBriefPrompt(events, value.contexts);
  const problems = [
    ...check(Array.dedupe(storyIds).length !== storyIds.length, "repeats a story id"),
    ...check(Array.dedupe(changeIds).length !== changeIds.length, "repeats a change id"),
    ...Array.map(
      Array.difference(cited, selected),
      (id) => `expects ${id} cited, but the production selection leaves it out`,
    ),
    ...Array.map(
      Array.intersection(absent, selected),
      (id) => `expects ${id} absent, but the production selection keeps it`,
    ),
    ...Array.map(
      Array.difference([...cited, ...absent], storyIds),
      (id) => `expects ${id}, which the fixture doesn't hold`,
    ),
    ...Array.map(
      Array.difference(storyIds, [...cited, ...absent]),
      (id) => `doesn't say whether ${id} is cited or absent`,
    ),
    ...Array.map(
      Array.filter([...storyIds, ...changeIds], (id) => prompt.includes(id)),
      (id) => `the prompt shows the id ${id}`,
    ),
  ];

  return {
    fixture: name,
    events: events.length,
    storyEvents: selected.length,
    tokenEstimate: Math.ceil(prompt.length / CHARS_PER_TOKEN),
    problems: Array.map(problems, (problem) => `${name}: ${problem}`),
  };
};

export const validateHomeBriefCorpus = Effect.fn("evals.homeBrief.validate")(function* (
  directory: string,
) {
  const fixtures = yield* readHomeBriefFixtures(directory);

  const checked = Array.map(fixtures, validateHomeBriefFixture);

  return {
    mode: "validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    fixtures: checked,
    problems: Array.flatMap(checked, ({ problems }) => problems),
  };
});

interface RunFixtureOptions extends NamedFixture {
  readonly run: number;
}

const runFixture = Effect.fn("evals.homeBrief.fixture")(function* ({
  name,
  value,
  run,
}: RunFixtureOptions) {
  const writer = yield* HomeBriefModel;

  const events = fixtureBriefEvents(value);
  const written = yield* writer
    .write({
      memberId: EVAL_MEMBER_ID,
      organizationId: EVAL_ORGANIZATION_ID,
      briefId: `eval-${name}-${run}`,
      events,
      context: value.contexts,
    })
    .pipe(Effect.either);

  return Either.match(written, {
    onLeft: () => ({ fixture: name, run, completed: false as const }),
    onRight: ({ output, costUsd }) => ({
      fixture: name,
      run,
      completed: true as const,
      costUsd: Option.getOrNull(costUsd),
      output,
      score: scoreHomeBrief({ fixture: value, events, output }),
    }),
  });
});

interface RunHomeBriefEvalOptions {
  readonly directory: string;
  readonly runs: number;
  readonly out: Option.Option<string>;
}

const runHomeBriefEval = Effect.fn("evals.homeBrief.run")(function* ({
  directory,
  runs,
  out,
}: RunHomeBriefEvalOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const writer = yield* HomeBriefModel;

  const fixtures = yield* readHomeBriefFixtures(directory);
  const problems = Array.flatMap(fixtures, (fixture) => validateHomeBriefFixture(fixture).problems);

  if (Array.isNonEmptyReadonlyArray(problems)) {
    return yield* new HomeBriefEvalError({
      message: `fixtures fail validation, so nothing ran: ${problems.join("; ")}`,
    });
  }

  const concurrency = yield* evalCorpusConcurrency;
  const plan = Array.flatMap(fixtures, (fixture) =>
    Array.makeBy(runs, (index) => ({ ...fixture, run: index + 1 })),
  );
  const results = yield* Effect.forEach(plan, runFixture, { concurrency });
  const completed = Array.filterMap(results, (result) =>
    result.completed ? Option.some(result) : Option.none(),
  );
  const artifact = {
    mode: "run" as const,
    identity: {
      promptVersion: HOME_BRIEF_PROMPT_VERSION,
      model: writer.model,
      corpusHash: createHash("sha256").update(JSON.stringify(fixtures)).digest("hex"),
      fixtures: Array.map(fixtures, ({ name }) => name),
      runs,
    },
    integrity: {
      planned: plan.length,
      completed: completed.length,
      failed: results.length - completed.length,
    },
    summary: {
      ...aggregateHomeBriefScores(Array.map(completed, ({ score }) => score)),
      costUsd: Array.reduce(completed, 0, (total, { costUsd }) => total + (costUsd ?? 0)),
    },
    results,
  };

  yield* Effect.transposeMapOption(out, (file) =>
    fileSystem
      .makeDirectory(path.dirname(file), { recursive: true })
      .pipe(
        Effect.zipRight(fileSystem.writeFileString(file, `${JSON.stringify(artifact, null, 2)}\n`)),
      ),
  );

  return artifact;
});

export const homeBriefCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command !== "validate" || directory === undefined) return Option.none();

  return Option.some(
    validateHomeBriefCorpus(directory).pipe(
      Effect.tap(printJson),
      Effect.flatMap(({ problems }) =>
        Array.isEmptyReadonlyArray(problems)
          ? Effect.void
          : Effect.fail(
              new HomeBriefEvalError({ message: `${problems.length} fixture checks failed` }),
            ),
      ),
    ),
  );
};

const HomeBriefRunFlagsSchema = Schema.Struct({
  runs: Schema.optionalWith(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, MAX_RUNS)),
    { default: () => 1 },
  ),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  ...StoryRouteFlagsSchema.fields,
});

const homeBriefRunOptions = (flags: ReadonlyMap<string, string>) =>
  Either.flatMap(decodeFlags(HomeBriefRunFlagsSchema, flags), (decoded) =>
    Either.map(parseRouteChoice(decoded), (route) => ({
      route,
      runs: decoded.runs,
      out: decoded.out,
      catalogPath: decoded.catalog,
    })),
  );

interface OpenRouterGateOptions {
  readonly directory: string;
  readonly runs: number;
  readonly capUsd: number;
  readonly allowPaid: boolean;
  readonly catalogPath: Option.Option<string>;
}

const openRouterGate = ({ directory, runs, ...spend }: OpenRouterGateOptions) =>
  Effect.flatMap(readHomeBriefFixtures(directory), (fixtures) =>
    gateHomeBriefOpenRouter({
      ...spend,
      calls: fixtures.length * runs,
      inputTokens:
        runs *
        Array.reduce(
          fixtures,
          0,
          (total, fixture) => total + validateHomeBriefFixture(fixture).tokenEstimate,
        ),
    }),
  );

export const homeBriefCommandWithSubscription = (command: string, paths: readonly string[]) => {
  const { flags, positionals } = parseEvalFlags(paths);
  const [directory] = positionals;

  if (command !== "run" || directory === undefined) return Option.none();

  return Option.some(
    Either.match(homeBriefRunOptions(flags), {
      onLeft: (message) => Effect.fail(new HomeBriefEvalError({ message })),
      onRight: ({ route, runs, out, catalogPath }) => {
        const run = runHomeBriefEval({ directory, runs, out }).pipe(
          Effect.flatMap(({ identity, integrity, summary }) =>
            printJson({ identity, integrity, summary }),
          ),
        );

        return StoryRouteChoice.$match(route, {
          Subscription: ({ provider }) =>
            run.pipe(Effect.provide(homeBriefSubscriptionModel(provider))),
          OpenRouter: ({ capUsd, allowPaid }) =>
            openRouterGate({ directory, runs, capUsd, allowPaid, catalogPath }).pipe(
              Effect.andThen(run),
              Effect.provide(HomeBriefModel.Default),
            ),
        });
      },
    }),
  );
};
