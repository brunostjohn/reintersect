import { Console, Effect, Layer, Option, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { replayContextRun } from "#evals/links/context/replay";
import { runContextCorpus, runContextCorpusGraded } from "#evals/links/context/run";
import { LinkContextJudge } from "#evals/links/judge/semantic";
import { GIT_REVISION, recordContextBaseline } from "#evals/links/runs/baseline";
import { ContextGenerationLive, linksEvalConcurrency } from "#evals/links/runs/budget";
import { LINK_CONTEXT_MAX_RUNS, runContextCorpusRuns } from "#evals/links/runs/multiRun";
import { defaultStateLineFixtureDirectory, replayStateLines } from "#evals/links/stateLines/replay";
import { LinksEvalError } from "#evals/links/types";
import { replayUnfurlCorpus } from "#evals/links/unfurl/replay";
import { validateLinksCorpus } from "#evals/links/validate";

export const LINKS_EVAL_USAGE =
  "links: validate <fixturesRoot> | unfurl-replay <directory> | state-lines-replay [directory] | context-replay <run.json> <directory> | context-corpus|context-corpus-graded <directory> --out=<run.json> [--revision=<sha>] | context-corpus-runs <directory> <1..5> --out=<run.json> [--revision=<sha>] | record-baseline <directory> <40-char sha> --out=<run.json>";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const printThenRequire =
  <A>(check: (report: A) => number, label: string) =>
  (report: A) => {
    const failures = check(report);

    return printJson(report).pipe(
      Effect.zipRight(
        failures === 0
          ? Effect.void
          : Effect.fail(new LinksEvalError({ message: `${failures} ${label}` })),
      ),
    );
  };

export const linksCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [first, second] = paths;

  if (command === "validate" && first !== undefined) {
    return Option.some(
      validateLinksCorpus(first).pipe(
        Effect.flatMap(
          printThenRequire(({ problems }) => problems.length, "fixture invariants failed"),
        ),
      ),
    );
  }
  if (command === "unfurl-replay" && first !== undefined) {
    return Option.some(
      replayUnfurlCorpus(first).pipe(
        Effect.flatMap(printThenRequire(({ summary }) => summary.failed, "unfurl fixtures failed")),
      ),
    );
  }
  if (command === "state-lines-replay") {
    return Option.some(
      Option.match(Option.fromNullable(first), {
        onNone: () => defaultStateLineFixtureDirectory,
        onSome: Effect.succeed,
      }).pipe(
        Effect.flatMap(replayStateLines),
        Effect.flatMap(
          printThenRequire(({ summary }) => summary.failed, "state line fixtures failed"),
        ),
      ),
    );
  }
  if (command === "context-replay" && first !== undefined && second !== undefined) {
    return Option.some(
      replayContextRun({ runPath: first, directory: second }).pipe(Effect.flatMap(printJson)),
    );
  }

  return Option.none();
};

const parseRunCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, LINK_CONTEXT_MAX_RUNS)),
);

interface PrintedRun {
  readonly identity: unknown;
  readonly integrity: unknown;
}

const printRun = (out: string, { identity, integrity }: PrintedRun) =>
  printJson({ out, identity, integrity });

const withConcurrency = <A, E, R>(run: (concurrency: number) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(linksEvalConcurrency, run);

const gradedLayers = Layer.mergeAll(ContextGenerationLive, LinkContextJudge.Default);

export const linksCommandWithModel = (command: string, paths: readonly string[]) => {
  const { flags, positionals } = parseEvalFlags(paths);
  const [directory, second] = positionals;
  const out = flags.get("out");
  const revision = Option.fromNullable(flags.get("revision"));

  if (
    directory === undefined ||
    out === undefined ||
    Option.exists(revision, (value) => !GIT_REVISION.test(value))
  ) {
    return Option.none();
  }

  const codeRevision = Option.getOrNull(revision);

  switch (command) {
    case "context-corpus":
      return Option.some(
        withConcurrency((concurrency) =>
          runContextCorpus({ codeRevision, concurrency, directory, out }),
        ).pipe(
          Effect.flatMap((artifact) => printRun(out, artifact)),
          Effect.provide(ContextGenerationLive),
        ),
      );
    case "context-corpus-graded":
      return Option.some(
        withConcurrency((concurrency) =>
          runContextCorpusGraded({ codeRevision, concurrency, directory, out }),
        ).pipe(
          Effect.flatMap((artifact) => printRun(out, artifact)),
          Effect.provide(gradedLayers),
        ),
      );
    case "context-corpus-runs":
      return Option.map(parseRunCount(second), (runs) =>
        withConcurrency((concurrency) =>
          runContextCorpusRuns({ codeRevision, concurrency, directory, out, runs }),
        ).pipe(
          Effect.flatMap((artifact) => printRun(out, artifact)),
          Effect.provide(gradedLayers),
        ),
      );
    case "record-baseline":
      return Option.map(
        Option.filter(Option.fromNullable(second), (sha) => GIT_REVISION.test(sha)),
        (sha) =>
          withConcurrency((concurrency) =>
            recordContextBaseline({ codeRevision: sha, concurrency, directory, out }),
          ).pipe(Effect.flatMap(printJson), Effect.provide(gradedLayers)),
      );
    default:
      return Option.none();
  }
};
