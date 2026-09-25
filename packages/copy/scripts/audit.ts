import process from "node:process";
import { FileSystem, Path } from "@effect/platform";
import { NodeContext, NodeRuntime } from "@effect/platform-node";
import { Cause, Clock, Console, Effect, Either, Exit, Option, Schema } from "effect";
import { validateCatalog } from "#audit/catalog";
import { parseArguments } from "#audit/cli";
import { isWithin, REFERENCE_ONLY_FILES } from "#audit/files";
import { listSources, loadCatalog, readReferences, scanFile } from "#audit/load";
import { formatFrequency, formatReport, frequencyOf, isFailure } from "#audit/report";

class UsageError extends Schema.TaggedError<UsageError>()("UsageError", {
  message: Schema.String,
}) {}

class AuditFailed extends Schema.TaggedError<AuditFailed>()("AuditFailed", {
  failures: Schema.Number,
}) {}

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const options = yield* Either.match(parseArguments(process.argv.slice(2)), {
    onLeft: (message) => Effect.fail(new UsageError({ message })),
    onRight: Effect.succeed,
  });
  const repoRoot = path.resolve(import.meta.dirname, "..", "..", "..");
  const roots = options.roots.map((root) => path.relative(repoRoot, path.resolve(repoRoot, root)));
  const started = yield* Clock.currentTimeMillis;

  const sources = (yield* listSources(repoRoot)).filter((file) => isWithin(file, roots));
  const scans = yield* Effect.forEach(sources, (file) => scanFile(repoRoot, file), {
    concurrency: 16,
  });
  const configReferences = yield* readReferences(repoRoot, REFERENCE_ONLY_FILES);
  const catalog = yield* loadCatalog(repoRoot);
  const references =
    roots.length === 0
      ? new Set([...scans.flatMap((scan) => scan.references), ...configReferences])
      : undefined;
  const findings = [
    ...scans.flatMap((scan) => scan.findings),
    ...validateCatalog({ ...catalog, references }),
  ];
  const elapsed = (yield* Clock.currentTimeMillis) - started;
  const failures = findings.filter(isFailure).length;

  yield* Option.match(Option.fromNullable(options.json), {
    onNone: () => Effect.void,
    onSome: (json) => fs.writeFileString(path.resolve(json), JSON.stringify(findings, null, 2)),
  });
  yield* Console.log(formatReport(findings, options.verbose));
  yield* Effect.when(
    Console.log(`\n${formatFrequency(frequencyOf(findings))}`),
    () => options.frequency,
  );
  yield* Console.log(`\nscanned ${sources.length} files in ${elapsed} ms`);
  yield* Effect.when(Effect.fail(new AuditFailed({ failures })), () => failures > 0);
});

const reportUnexpected = (cause: Cause.Cause<unknown>) =>
  Option.match(
    Cause.failureOption(cause).pipe(
      Option.filter((error) => error instanceof AuditFailed || error instanceof UsageError),
    ),
    {
      onNone: () => Console.error(Cause.pretty(cause)),
      onSome: () => Effect.void,
    },
  );

program.pipe(
  Effect.tapErrorTag("UsageError", (error) => Console.error(error.message)),
  Effect.tapErrorCause(reportUnexpected),
  Effect.provide(NodeContext.layer),
  NodeRuntime.runMain({
    disableErrorReporting: true,
    teardown: (exit, onExit) => {
      process.exitCode = Exit.isSuccess(exit) ? 0 : 1;
      onExit(Exit.isInterrupted(exit) ? 130 : 0);
    },
  }),
);
