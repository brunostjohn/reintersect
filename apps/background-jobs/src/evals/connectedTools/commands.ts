import type { EvalSet } from "./evaluate";
import {
  Composio,
  ConnectorCatalogComposio,
  MeilisearchService,
  RedisClientService,
  syncComposioToolCatalog,
} from "@reintersect/effect/services";
import { Array, Console, Effect, Layer, Option, Schema, String } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { ConnectedToolsEvalError, evalMcpConnector, seedEvalMcpConnector } from "./catalog";
import { runConnectedToolsEval } from "./evaluate";
import { CONNECTED_TOOLS_FIXTURES_DIRECTORY, loadConnectedToolsFixtures } from "./fixtures";

export const CONNECTED_TOOLS_EVAL_USAGE =
  "connected-tools: sync [fixtures] | run [fixtures] [--set=real|synthetic|all] [--baseline=composio] [--connected=<toolkit,...>] [--semantic-ratio=<0..1>] [--inline-schemas=<0..5>] [--rerank=on|off] [--out=<run.json>]";

const SearchLayers = Layer.mergeAll(
  MeilisearchService.Default,
  RedisClientService.Default,
  ConnectorCatalogComposio.Default,
  Composio.Default,
);

const syncCatalog = Effect.fn("evals.connectedTools.sync")(function* (directory: string) {
  const { mcpConnector } = yield* loadConnectedToolsFixtures(directory);

  const composio = yield* syncComposioToolCatalog({ onlyWhenEmpty: false });
  const mcpBatches = yield* seedEvalMcpConnector(evalMcpConnector(mcpConnector));

  yield* Console.log(JSON.stringify({ composio, mcpBatches }, null, 2));
});

const parseSet = Schema.decodeUnknownOption(Schema.Literal("real", "synthetic", "all"));

const parseRatio = Schema.decodeUnknownOption(Schema.NumberFromString.pipe(Schema.between(0, 1)));

const parseRerank = Schema.decodeUnknownOption(Schema.Literal("on", "off"));

const parseInlineSchemas = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(0, 5)),
);

const optionalFlag = <A>(value: string | undefined, parse: (raw: string) => Option.Option<A>) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => Option.some(Option.none<A>()),
    onSome: (raw) => Option.map(parse(raw), Option.some),
  });

const toolkitList = (raw: string) =>
  Option.some(
    Array.filter(
      Array.map(String.split(raw, ","), (toolkit) => toolkit.trim().toLowerCase()),
      String.isNonEmpty,
    ),
  );

const usageFailure = Effect.fail(
  new ConnectedToolsEvalError({ message: CONNECTED_TOOLS_EVAL_USAGE }),
);

const runCommand = (flags: ReadonlyMap<string, string>, directory: string) => {
  const parsed = Option.all({
    set: Option.getOrElse(Option.map(Option.fromNullable(flags.get("set")), parseSet), () =>
      Option.some<EvalSet>("all"),
    ),
    semanticRatio: optionalFlag(flags.get("semantic-ratio"), parseRatio),
    inlineSchemas: optionalFlag(flags.get("inline-schemas"), parseInlineSchemas),
    connected: optionalFlag(flags.get("connected"), toolkitList),
    rerank: Option.getOrElse(
      Option.map(Option.fromNullable(flags.get("rerank")), parseRerank),
      () => Option.some("on" as const),
    ),
  });

  return Option.map(parsed, ({ set, semanticRatio, inlineSchemas, connected, rerank }) => ({
    rerank: rerank === "on",
    run: runConnectedToolsEval({
      directory,
      set,
      composioBaseline: flags.get("baseline") === "composio",
      connectedToolkits: connected,
      tuning: {
        ...Option.match(semanticRatio, {
          onNone: () => ({}),
          onSome: (value) => ({ semanticRatio: value }),
        }),
        ...Option.match(inlineSchemas, {
          onNone: () => ({}),
          onSome: (value) => ({ inlineSchemas: value }),
        }),
      },
      rerank: rerank === "on",
      out: Option.fromNullable(flags.get("out")),
    }).pipe(Effect.provide(SearchLayers)),
  }));
};

export const connectedToolsCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const { flags, positionals } = parseEvalFlags(paths);
  const directory = positionals[0] ?? CONNECTED_TOOLS_FIXTURES_DIRECTORY;

  if (command === "sync") {
    return Option.some(syncCatalog(directory).pipe(Effect.provide(SearchLayers)));
  }

  if (command !== "run") return Option.none();

  return Option.match(runCommand(flags, directory), {
    onNone: () => Option.some(usageFailure),
    onSome: ({ rerank, run }) => (rerank ? Option.none() : Option.some(run)),
  });
};

export const connectedToolsCommandWithModel = (command: string, paths: readonly string[]) => {
  const { flags, positionals } = parseEvalFlags(paths);

  if (command !== "run") return Option.none();

  return Option.flatMap(
    runCommand(flags, positionals[0] ?? CONNECTED_TOOLS_FIXTURES_DIRECTORY),
    ({ rerank, run }) => (rerank ? Option.some(run) : Option.none()),
  );
};
