import type { JevThresholdOverrides } from "#evals/structuring/settled/jevGrid";
import { Array, Console, Effect, Schema } from "effect";
import { AGREED_JEV_QUESTIONS_VERSION } from "#circleChat/agreed/questions";
import { readJsonFixture } from "#evals/corpus";
import { JevRecordSchema } from "#evals/structuring/frontier/jev";
import { JevThresholdsSchema, resolveJevThresholds } from "#evals/structuring/settled/jevGrid";
import { regateSettledRows, renderRegated } from "#evals/structuring/settled/regate";
import { renderSettledJev, summarizeSettledJev } from "#evals/structuring/settled/rescore";
import { loadSettledExamples } from "#evals/structuring/settled/run";

export const JevIdentitySchema = Schema.Struct({
  model: Schema.String,
  questionsVersion: Schema.String,
  thresholds: JevThresholdsSchema,
});

const SettledJevArtifactSchema = Schema.Struct({
  mode: Schema.Literal("structuring-settled-run"),
  identity: Schema.Struct({
    corpus: Schema.String,
    heldout: Schema.String,
    rules: Schema.optional(Schema.String),
    jev: JevIdentitySchema,
  }),
  rows: Schema.Array(
    Schema.Struct({
      example: Schema.Struct({
        id: Schema.String,
        source: Schema.Literal("decision", "corpus", "heldout", "blind"),
        kind: Schema.String,
        expected: Schema.Boolean,
      }),
      verdict: Schema.Struct({
        agreed: Schema.Boolean,
        evidenceMessageIds: Schema.optional(Schema.Array(Schema.String)),
      }),
      trace: Schema.Struct({
        gated: Schema.Boolean,
        trigger: Schema.optional(Schema.NullOr(Schema.Literal("candidate", "signal"))),
        agreed: Schema.optional(Schema.Boolean),
        confidence: Schema.optional(Schema.Number),
      }),
      jev: Schema.NullOr(JevRecordSchema),
    }),
  ),
});

export const questionsWarning = (questionsVersion: string) =>
  questionsVersion === AGREED_JEV_QUESTIONS_VERSION
    ? []
    : [
        `warning: the run asked Jev questions ${questionsVersion}, the code now has ${AGREED_JEV_QUESTIONS_VERSION}; these numbers describe the old questions`,
      ];

export interface RescoreRunOptions {
  readonly path: string;
  readonly thresholds: JevThresholdOverrides;
}

export const rescoreSettledRun = Effect.fn("evals.structuring.settled.rescore")(function* ({
  path,
  thresholds,
}: RescoreRunOptions) {
  const artifact = yield* readJsonFixture(path, SettledJevArtifactSchema);
  const examples = yield* loadSettledExamples;

  const { corpus, heldout, rules = "unknown", jev } = artifact.identity;
  const regated = regateSettledRows(artifact.rows, examples);

  yield* Console.log(
    Array.join(
      [
        `structuring settled rescore ${path}: corpus ${corpus}, heldout ${heldout}, ${jev.model}, questions ${jev.questionsVersion}`,
        ...questionsWarning(jev.questionsVersion),
        ...renderRegated(regated, rules),
        renderSettledJev(
          summarizeSettledJev(regated.rows, resolveJevThresholds(thresholds, jev.thresholds)),
        ),
      ],
      "\n",
    ),
  );

  return regated;
});
