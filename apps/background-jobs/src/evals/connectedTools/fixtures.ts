import { Path } from "@effect/platform";
import { Effect, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";

const ComposioBaseline = Schema.Struct({
  primary: Schema.Array(Schema.String),
  related: Schema.Array(Schema.String),
});

export type ComposioBaseline = typeof ComposioBaseline.Type;

export const EvalQuery = Schema.Struct({
  id: Schema.String,
  toolkit: Schema.String,
  useCase: Schema.String,
  knownFields: Schema.optional(Schema.String),
  gold: Schema.NonEmptyArray(Schema.String),
  composio: Schema.optional(Schema.NullOr(ComposioBaseline)),
  baselineExcludedReason: Schema.optional(Schema.Literal("output-aged-out", "no-output-content")),
});

export type EvalQuery = typeof EvalQuery.Type;

export const RealCorpus = Schema.Struct({
  corpusVersion: Schema.String,
  source: Schema.String,
  window: Schema.Struct({ from: Schema.String, to: Schema.String }),
  queries: Schema.Array(EvalQuery),
});

export const SyntheticCorpus = Schema.Struct({
  corpusVersion: Schema.String,
  queries: Schema.Array(EvalQuery),
});

export const EvalMcpConnector = Schema.Struct({
  connectorSlug: Schema.String,
  connectorName: Schema.String,
  tools: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      title: Schema.optional(Schema.String),
      description: Schema.optional(Schema.String),
      inputSchema: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
      annotations: Schema.Struct({
        readOnlyHint: Schema.optional(Schema.Boolean),
        destructiveHint: Schema.optional(Schema.Boolean),
        idempotentHint: Schema.optional(Schema.Boolean),
        openWorldHint: Schema.optional(Schema.Boolean),
      }),
    }),
  ),
});

export type EvalMcpConnector = typeof EvalMcpConnector.Type;

export const CONNECTED_TOOLS_FIXTURES_DIRECTORY = "src/evals/connectedTools/fixtures";

export const loadConnectedToolsFixtures = Effect.fn("evals.connectedTools.loadFixtures")(function* (
  directory: string,
) {
  const path = yield* Path.Path;

  const [real, synthetic, mcpConnector] = yield* Effect.all([
    readJsonFixture(path.join(directory, "real.json"), RealCorpus),
    readJsonFixture(path.join(directory, "synthetic.json"), SyntheticCorpus),
    readJsonFixture(path.join(directory, "mcpConnector.json"), EvalMcpConnector),
  ]);

  return { real, synthetic, mcpConnector };
});
