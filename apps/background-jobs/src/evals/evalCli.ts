import {
  FetchHttpClient,
  type FileSystem,
  type HttpClient,
  type KeyValueStore,
  type Path,
} from "@effect/platform";
import { BunFileSystem, BunPath, BunRuntime } from "@effect/platform-bun";
import {
  type AiObservability,
  AiObservabilityDisabled,
  type RedisClientService,
  type UserModelCredentialsProvider,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe, Schema } from "effect";
import { OpenRouterLive } from "#ai";
import { APP_BUILDER_EVAL_USAGE, appBuilderCommandWithoutModel } from "#evals/appBuilder/commands";
import { EvalBenchmarkLive, type WithBenchmarkRequirements } from "#evals/benchmarkLayer";
import {
  CALL_DEBRIEF_EVAL_USAGE,
  callDebriefCommandWithModel,
  callDebriefCommandWithoutModel,
} from "#evals/callDebrief/index";
import {
  CALLS_EVAL_USAGE,
  callsCommandWithModel,
  callsCommandWithoutModel,
} from "#evals/calls/index";
import {
  CHAT_IMPORT_EVAL_USAGE,
  chatImportCommandWithModel,
  chatImportCommandWithoutModel,
} from "#evals/chatImport/commands/cli";
import {
  CIRCLE_AGENT_EVAL_USAGE,
  circleAgentCommandWithoutModel,
  circleAgentCommandWithSubscription,
} from "#evals/circleAgent/commands/cli";
import {
  CONNECTED_TOOLS_EVAL_USAGE,
  connectedToolsCommandWithModel,
  connectedToolsCommandWithoutModel,
} from "#evals/connectedTools/commands";
import {
  DECISIONS_EVAL_USAGE,
  decisionsCommandWithModel,
  decisionsCommandWithoutModel,
} from "#evals/decisions/commands/cli";
import {
  DOCUMENTS_EVAL_USAGE,
  documentsCommandWithModel,
  documentsCommandWithoutModel,
} from "#evals/documents/commands/cli";
import {
  HOME_BRIEF_EVAL_USAGE,
  homeBriefCommandWithoutModel,
  homeBriefCommandWithSubscription,
} from "#evals/homeBrief/commands";
import {
  LINKS_EVAL_USAGE,
  linksCommandWithModel,
  linksCommandWithoutModel,
} from "#evals/links/commands/cli";
import {
  MEMORY_EVAL_USAGE,
  memoryCommandWithBenchmark,
  memoryCommandWithModel,
  memoryCommandWithoutModel,
} from "#evals/memory/commands/cli";
import {
  SLACK_EVAL_USAGE,
  slackCommandWithModel,
  slackCommandWithoutModel,
} from "#evals/slack/commands/cli";
import { STORIES_EVAL_USAGE, storiesCommandWithoutModel } from "#evals/stories/commands/cli";
import { storySubscriptionCommand } from "#evals/stories/suites";
import {
  STRUCTURING_EVAL_USAGE,
  structuringCommandWithModel,
  structuringCommandWithoutModel,
} from "#evals/structuring/commands/cli";
import { EvalSubscriptionLive } from "#evals/subscriptionLayer";
import {
  VOICE_EVAL_USAGE,
  voiceCommandWithModel,
  voiceCommandWithoutModel,
} from "#evals/voice/index";
import {
  ACTIVITY_SUMMARY_EVAL_USAGE,
  activitySummaryCommandWithModel,
  activitySummaryCommandWithoutModel,
} from "./activitySummary";

type WithoutModelRequirements = FileSystem.FileSystem | Path.Path | HttpClient.HttpClient;
type WithModelRequirements =
  | WithoutModelRequirements
  | Layer.Layer.Success<typeof OpenRouterLive>
  | AiObservability;
type WithSubscriptionRequirements =
  | WithModelRequirements
  | RedisClientService
  | KeyValueStore.KeyValueStore
  | UserModelCredentialsProvider;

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
  withSubscription: (
    command: string,
    paths: readonly string[],
  ) => Option.Option<Effect.Effect<unknown, unknown, WithSubscriptionRequirements>>;
  withBenchmark: (
    command: string,
    paths: readonly string[],
  ) => Option.Option<Effect.Effect<unknown, unknown, WithBenchmarkRequirements>>;
}

const domains: readonly EvalDomain[] = [
  {
    name: "decisions",
    usage: DECISIONS_EVAL_USAGE,
    withoutModel: decisionsCommandWithoutModel,
    withModel: decisionsCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "memory",
    usage: MEMORY_EVAL_USAGE,
    withoutModel: memoryCommandWithoutModel,
    withModel: memoryCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: memoryCommandWithBenchmark,
  },
  {
    name: "calls",
    usage: CALLS_EVAL_USAGE,
    withoutModel: callsCommandWithoutModel,
    withModel: callsCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "activity-summary",
    usage: ACTIVITY_SUMMARY_EVAL_USAGE,
    withoutModel: activitySummaryCommandWithoutModel,
    withModel: activitySummaryCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "call-debrief",
    usage: CALL_DEBRIEF_EVAL_USAGE,
    withoutModel: callDebriefCommandWithoutModel,
    withModel: callDebriefCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "documents",
    usage: DOCUMENTS_EVAL_USAGE,
    withoutModel: documentsCommandWithoutModel,
    withModel: documentsCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "links",
    usage: LINKS_EVAL_USAGE,
    withoutModel: linksCommandWithoutModel,
    withModel: linksCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "slack",
    usage: SLACK_EVAL_USAGE,
    withoutModel: slackCommandWithoutModel,
    withModel: slackCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "app-builder",
    usage: APP_BUILDER_EVAL_USAGE,
    withoutModel: appBuilderCommandWithoutModel,
    withModel: () => Option.none(),
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "circle-agent",
    usage: CIRCLE_AGENT_EVAL_USAGE,
    withoutModel: circleAgentCommandWithoutModel,
    withModel: () => Option.none(),
    withSubscription: circleAgentCommandWithSubscription,
    withBenchmark: () => Option.none(),
  },
  {
    name: "chat-import",
    usage: CHAT_IMPORT_EVAL_USAGE,
    withoutModel: chatImportCommandWithoutModel,
    withModel: chatImportCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "connected-tools",
    usage: CONNECTED_TOOLS_EVAL_USAGE,
    withoutModel: connectedToolsCommandWithoutModel,
    withModel: connectedToolsCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "structuring",
    usage: STRUCTURING_EVAL_USAGE,
    withoutModel: structuringCommandWithoutModel,
    withModel: structuringCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "voice",
    usage: VOICE_EVAL_USAGE,
    withoutModel: voiceCommandWithoutModel,
    withModel: voiceCommandWithModel,
    withSubscription: () => Option.none(),
    withBenchmark: () => Option.none(),
  },
  {
    name: "stories",
    usage: STORIES_EVAL_USAGE,
    withoutModel: storiesCommandWithoutModel,
    withModel: () => Option.none(),
    withSubscription: storySubscriptionCommand,
    withBenchmark: () => Option.none(),
  },
  {
    name: "home-brief",
    usage: HOME_BRIEF_EVAL_USAGE,
    withoutModel: homeBriefCommandWithoutModel,
    withModel: () => Option.none(),
    withSubscription: homeBriefCommandWithSubscription,
    withBenchmark: () => Option.none(),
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

const baseLayers = Layer.mergeAll(BunFileSystem.layer, BunPath.layer, FetchHttpClient.layer);
const modelLayers = Layer.mergeAll(baseLayers, OpenRouterLive, AiObservabilityDisabled);
const subscriptionLayers = Layer.mergeAll(modelLayers, EvalSubscriptionLive);
const benchmarkLayers = Layer.mergeAll(modelLayers, EvalBenchmarkLive);

interface EvalCommandClass {
  readonly resolve: (domain: EvalDomain) => Option.Option<Effect.Effect<unknown, unknown>>;
}

const commandClasses: readonly EvalCommandClass[] = [
  {
    resolve: (domain) =>
      Option.map(domain.withoutModel(command, paths), (run) =>
        run.pipe(Effect.provide(baseLayers)),
      ),
  },
  {
    resolve: (domain) =>
      Option.map(domain.withModel(command, paths, { onlyFlagPresent }), (run) =>
        run.pipe(Effect.provide(modelLayers), Effect.scoped),
      ),
  },
  {
    resolve: (domain) =>
      Option.map(domain.withSubscription(command, paths), (run) =>
        run.pipe(Effect.provide(subscriptionLayers), Effect.scoped),
      ),
  },
  {
    resolve: (domain) =>
      Option.map(domain.withBenchmark(command, paths), (run) =>
        run.pipe(Effect.provide(benchmarkLayers), Effect.scoped),
      ),
  },
];

const matches = pipe(
  commandClasses,
  Array.flatMap((commandClass) =>
    Array.filterMap(candidates, (domain) =>
      Option.map(commandClass.resolve(domain), (run) => ({ domain: domain.name, run })),
    ),
  ),
);
const [matched] = matches;

if (matches.length > 1) {
  Effect.fail(
    new EvalCliError({
      message: `Command "${command}" exists in multiple domains (${Array.join(
        Array.map(matches, (match) => match.domain),
        ", ",
      )}). Prefix it with the domain name.`,
    }),
  ).pipe(BunRuntime.runMain);
} else if (matched !== undefined) {
  matched.run.pipe(BunRuntime.runMain);
} else {
  Effect.fail(new EvalCliError({ message: usageMessage() })).pipe(BunRuntime.runMain);
}
