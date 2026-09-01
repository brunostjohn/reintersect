import type { FileSystem, Path } from "@effect/platform";
import { BunFileSystem, BunPath, BunRuntime } from "@effect/platform-bun";
import { createId } from "@paralleldrive/cuid2";
import {
  type AiObservability,
  AiObservabilityFromConfig,
  CurrentAiTrace,
  makeAiTraceContext,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe, Schema } from "effect";
import { OpenRouterLive } from "#ai";
import {
  DECISIONS_EVAL_USAGE,
  decisionsCommandWithModel,
  decisionsCommandWithoutModel,
} from "#evals/decisions/commands/cli";

type WithoutModelRequirements = FileSystem.FileSystem | Path.Path;
type WithModelRequirements =
  | WithoutModelRequirements
  | Layer.Layer.Success<typeof OpenRouterLive>
  | AiObservability;

interface EvalDomain {
  name: string;
  usage: string;
  withoutModel: (
    command: string,
    paths: readonly string[],
  ) => Option.Option<Effect.Effect<unknown, unknown, WithoutModelRequirements>>;
  withModel: (
    command: string,
    paths: readonly string[],
    options: { readonly onlyFlagPresent: boolean },
  ) => Option.Option<Effect.Effect<unknown, unknown, WithModelRequirements>>;
}

const domains: readonly EvalDomain[] = [
  {
    name: "decisions",
    usage: DECISIONS_EVAL_USAGE,
    withoutModel: decisionsCommandWithoutModel,
    withModel: decisionsCommandWithModel,
  },
];

class EvalCliError extends Schema.TaggedError<EvalCliError>()("EvalCliError", {
  message: Schema.String,
}) {}

const usageMessage = () =>
  `Usage: evals [domain] <command> <paths...>\n${Array.join(
    Array.map(domains, (domain) => domain.usage),
    "\n",
  )}`;

const rawArgv = Bun.argv.slice(2);
const onlyFlag = Array.findFirst(
  rawArgv,
  (value) => value === "--only" || value.startsWith("--only="),
);

if (Option.isSome(onlyFlag) && onlyFlag.value.startsWith("--only=")) {
  process.env.DECISION_EVAL_ONLY = onlyFlag.value.slice("--only=".length);
}

const onlyFlagPresent = Option.isSome(onlyFlag);
const argv = Array.filter(rawArgv, (value) => value !== "--only" && !value.startsWith("--only="));
const domainFilter = Array.findFirst(domains, (domain) => domain.name === argv[0]);
const candidates = Option.isSome(domainFilter) ? [domainFilter.value] : domains;
const [command = "", ...paths] = Option.isSome(domainFilter) ? argv.slice(1) : argv;

const withoutModelMatches = pipe(
  candidates,
  Array.filterMap((domain) =>
    Option.map(domain.withoutModel(command, paths), (run) => ({ domain: domain.name, run })),
  ),
);
const withModelMatches = pipe(
  candidates,
  Array.filterMap((domain) =>
    Option.map(domain.withModel(command, paths, { onlyFlagPresent }), (run) => ({
      domain: domain.name,
      run,
    })),
  ),
);
const matchedDomains = [
  ...Array.map(withoutModelMatches, (match) => match.domain),
  ...Array.map(withModelMatches, (match) => match.domain),
];

const baseLayers = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);
const evalRunId = createId();
const EvalTraceContextLive = Layer.effect(
  CurrentAiTrace,
  makeAiTraceContext({
    name: "eval_run",
    traceId: evalRunId,
    sessionId: evalRunId,
    source: "eval",
    defaultSource: "eval",
    properties: { eval_run_id: evalRunId, eval_command: command },
  }),
);

if (matchedDomains.length > 1) {
  Effect.fail(
    new EvalCliError({
      message: `Command "${command}" exists in multiple domains (${Array.join(matchedDomains, ", ")}). Prefix it with the domain name.`,
    }),
  ).pipe(BunRuntime.runMain);
} else if (withoutModelMatches[0] !== undefined) {
  withoutModelMatches[0].run.pipe(Effect.provide(baseLayers), BunRuntime.runMain);
} else if (withModelMatches[0] !== undefined) {
  withModelMatches[0].run.pipe(
    Effect.provide(
      Layer.mergeAll(baseLayers, OpenRouterLive, AiObservabilityFromConfig, EvalTraceContextLive),
    ),
    Effect.scoped,
    BunRuntime.runMain,
  );
} else {
  Effect.fail(new EvalCliError({ message: usageMessage() })).pipe(BunRuntime.runMain);
}
