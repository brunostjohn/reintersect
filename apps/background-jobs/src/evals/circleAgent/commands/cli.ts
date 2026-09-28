import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Console, Effect, Option, Schema } from "effect";
import { CIRCLE_AGENT_EVAL_MAX_RUNS, runCircleAgentEval } from "#evals/circleAgent/run";
import { CircleAgentEvalError } from "#evals/circleAgent/types";
import { validateCircleAgentCorpus } from "#evals/circleAgent/validate";
import { parseEvalFlags } from "#evals/flags";

export const CIRCLE_AGENT_EVAL_USAGE = `circle-agent: validate <directory> | run <directory> --out=<run.json> [--runs=1..${CIRCLE_AGENT_EVAL_MAX_RUNS}] [--provider=AnthropicClaudeCode|OpenAICodex] [--revision=<40-char sha>]`;

const GIT_REVISION = /^[0-9a-f]{40}$/;

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

export const circleAgentCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command !== "validate" || directory === undefined) return Option.none();

  return Option.some(
    validateCircleAgentCorpus(directory).pipe(
      Effect.tap(printJson),
      Effect.flatMap(({ problems }) =>
        problems.length === 0
          ? Effect.void
          : Effect.fail(
              new CircleAgentEvalError({ message: `${problems.length} fixture checks failed` }),
            ),
      ),
    ),
  );
};

const parseRunCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, CIRCLE_AGENT_EVAL_MAX_RUNS)),
);

const parseProvider = Schema.decodeUnknownOption(ModelProviderSchema);

const optionalFlag = <A>(value: string | undefined, parse: (raw: string) => Option.Option<A>) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => Option.some(Option.none<A>()),
    onSome: (raw) => Option.map(parse(raw), Option.some),
  });

export const circleAgentCommandWithSubscription = (command: string, paths: readonly string[]) => {
  const { flags, positionals } = parseEvalFlags(paths);
  const [directory] = positionals;

  if (command !== "run" || directory === undefined) return Option.none();

  return Option.map(
    Option.all({
      out: Option.fromNullable(flags.get("out")),
      runs: Option.getOrElse(
        Option.map(Option.fromNullable(flags.get("runs")), parseRunCount),
        () => Option.some(1),
      ),
      provider: optionalFlag(flags.get("provider"), parseProvider),
      revision: optionalFlag(flags.get("revision"), (raw) =>
        GIT_REVISION.test(raw) ? Option.some(raw) : Option.none(),
      ),
    }),
    ({ out, runs, provider, revision }) =>
      runCircleAgentEval({
        directory,
        out,
        runs,
        provider,
        codeRevision: Option.getOrNull(revision),
      }).pipe(
        Effect.flatMap(({ identity, integrity, aggregate }) =>
          printJson({ out, identity, integrity, aggregate }),
        ),
      ),
  );
};
