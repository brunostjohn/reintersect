import type { ConnectorSearchTuning } from "@reintersect/effect/services";
import type { ComposioBaseline, EvalQuery } from "./fixtures";
import type { QueryOutcome } from "./metrics";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Console, DateTime, Effect, HashSet, Option, Record } from "effect";
import {
  ConnectedToolsEvalError,
  catalogToolkits,
  evalMcpConnector,
  evalScope,
  missingGold,
} from "./catalog";
import { composioBaselines } from "./composioBaseline";
import { loadConnectedToolsFixtures } from "./fixtures";
import { ConnectedToolsEvalGateError, evaluateGates } from "./gates";
import { isWebGold, summarize, summarizeByToolkit } from "./metrics";
import { renderGates, renderSummaryTable, renderToolkitTable } from "./report";
import { runQuerySet } from "./run";

const DEFAULT_ARTIFACT_DIRECTORY = "../../.claude/experiments/connected-tools";

export type EvalSet = "real" | "synthetic" | "all";

export interface ConnectedToolsEvalOptions {
  readonly directory: string;
  readonly set: EvalSet;
  readonly composioBaseline: boolean;
  readonly connectedToolkits: Option.Option<ReadonlyArray<string>>;
  readonly tuning: Partial<ConnectorSearchTuning>;
  readonly rerank: boolean;
  readonly out: Option.Option<string>;
}

const includes = (set: EvalSet, part: "real" | "synthetic") => set === "all" || set === part;

const goldPresent = (missing: HashSet.HashSet<string>) => (query: EvalQuery) =>
  Array.some(query.gold, (slug) => !HashSet.has(missing, slug));

export const runConnectedToolsEval = Effect.fn("evals.connectedTools.run")(function* (
  options: ConnectedToolsEvalOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const startedAt = yield* Clock.currentTimeMillis;
  const { real, synthetic, mcpConnector } = yield* loadConnectedToolsFixtures(options.directory);
  const connector = evalMcpConnector(mcpConnector);
  const syntheticMissing = yield* missingGold({ queries: synthetic.queries, connector });

  if (includes(options.set, "synthetic") && Array.isNonEmptyReadonlyArray(syntheticMissing)) {
    return yield* new ConnectedToolsEvalError({
      message: `Synthetic gold slugs missing from the synced catalog: ${Array.join(syntheticMissing, ", ")}`,
    });
  }

  const realMissing = HashSet.fromIterable(
    yield* missingGold({ queries: real.queries, connector }),
  );
  const realUnresolvable = Array.filter(real.queries, (query) => !goldPresent(realMissing)(query));
  const toolkits = yield* Option.match(options.connectedToolkits, {
    onNone: () => catalogToolkits,
    onSome: Effect.succeed,
  });
  const scope = evalScope({ connectedToolkits: toolkits, connector });
  const syntheticComposio = Array.filter(
    synthetic.queries,
    (query) => query.toolkit !== mcpConnector.connectorSlug,
  );
  const baselines = yield* Effect.if(
    options.composioBaseline && includes(options.set, "synthetic"),
    {
      onTrue: () => composioBaselines(syntheticComposio),
      onFalse: () => Effect.succeed(new Map<string, Option.Option<ComposioBaseline>>()),
    },
  );
  const realOutcomes = yield* Effect.if(includes(options.set, "real"), {
    onTrue: () =>
      runQuerySet({
        queries: real.queries,
        subsetOf: (query) => (isWebGold(query.gold) ? "web" : "app"),
        baselineOf: (query) => Option.fromNullable(query.composio),
        scope,
        tuning: options.tuning,
        rerank: options.rerank,
      }),
    onFalse: () => Effect.succeed(Array.empty<QueryOutcome>()),
  });
  const syntheticOutcomes = yield* Effect.if(includes(options.set, "synthetic"), {
    onTrue: () =>
      runQuerySet({
        queries: synthetic.queries,
        subsetOf: (query) => (query.toolkit === mcpConnector.connectorSlug ? "mcp" : "synthetic"),
        baselineOf: (query) => Option.flatten(Option.fromNullable(baselines.get(query.id))),
        scope,
        tuning: options.tuning,
        rerank: options.rerank,
      }),
    onFalse: () => Effect.succeed(Array.empty<QueryOutcome>()),
  });
  const subset = (outcomes: ReadonlyArray<QueryOutcome>, name: QueryOutcome["subset"]) =>
    Option.liftPredicate(
      Array.filter(outcomes, (outcome) => outcome.subset === name),
      Array.isNonEmptyReadonlyArray,
    ).pipe(Option.map(summarize));
  const all = [...realOutcomes, ...syntheticOutcomes];
  const summaries = {
    web: subset(realOutcomes, "web"),
    app: subset(realOutcomes, "app"),
    synthetic: subset(syntheticOutcomes, "synthetic"),
    mcp: subset(syntheticOutcomes, "mcp"),
    all: summarize(all),
  };
  const gates = [
    ...evaluateGates({
      web: summaries.web,
      app: summaries.app,
      synthetic: Option.filter(summaries.synthetic, () => options.composioBaseline),
      all: summaries.all,
    }),
    ...Option.match(
      Option.liftPredicate(options.set, (set) => includes(set, "real")),
      {
        onNone: () => [],
        onSome: () => [
          {
            name: "real gold tools present in the synced catalog",
            passed: realUnresolvable.length === 0,
            detail: `${realUnresolvable.length} of ${real.queries.length} real queries name a tool the catalog lacks; they count as misses`,
          },
        ],
      },
    ),
  ];
  const rerankOutcomes = Record.map(
    Array.groupBy(all, (outcome) => outcome.rerank),
    (group) => group.length,
  );
  const integrity = {
    realQueries: real.queries.length,
    realGoldNotInCatalogScoredAsMisses: Array.map(realUnresolvable, (query) => query.id),
    realWithoutBaseline: Array.filter(real.queries, (query) =>
      Option.isNone(Option.fromNullable(query.composio)),
    ).length,
    syntheticQueries: synthetic.queries.length,
    syntheticComposioBaselineMissing: Array.filter(syntheticComposio, (query) =>
      Option.isNone(Option.flatten(Option.fromNullable(baselines.get(query.id)))),
    ).length,
    connectedToolkits: toolkits,
  };
  const artifact = {
    mode: "connected-tools-run",
    createdAt: DateTime.formatIso(DateTime.unsafeMake(startedAt)),
    identity: {
      real: real.corpusVersion,
      synthetic: synthetic.corpusVersion,
      set: options.set,
      composioBaseline: options.composioBaseline,
      tuning: options.tuning,
      rerank: options.rerank,
    },
    integrity,
    rerankOutcomes,
    summaries,
    perToolkit: {
      real: summarizeByToolkit(realOutcomes),
      synthetic: summarizeByToolkit(syntheticOutcomes),
    },
    gates,
    outcomes: all,
  };
  const artifactPath = Option.getOrElse(options.out, () =>
    path.join(DEFAULT_ARTIFACT_DIRECTORY, `run-${startedAt}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(
    Array.join(
      [
        renderSummaryTable([
          ["real web", summaries.web],
          ["real app", summaries.app],
          ["synthetic", summaries.synthetic],
          ["mcp", summaries.mcp],
          ["all", Option.some(summaries.all)],
        ]),
        renderToolkitTable("real per toolkit", artifact.perToolkit.real),
        renderToolkitTable("synthetic per toolkit", artifact.perToolkit.synthetic),
        JSON.stringify(integrity, null, 2),
        `rerank ${options.rerank ? "on" : "off"}: ${JSON.stringify(rerankOutcomes)}`,
        renderGates(gates),
        `artifact: ${artifactPath}`,
      ],
      "\n\n",
    ),
  );

  const failed = Array.filterMap(gates, (gate) =>
    gate.passed ? Option.none() : Option.some(gate.name),
  );

  if (Array.isNonEmptyReadonlyArray(failed))
    return yield* new ConnectedToolsEvalGateError({ failed });

  return artifactPath;
});
