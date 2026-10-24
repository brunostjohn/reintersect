import { SettledOutputSchema } from "@reintersect/chat-structuring/contract";
import { Array, Console, Effect, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { regateSettledRows, renderRegated } from "#evals/structuring/settled/regate";
import { renderSettledGate, summarizeSettledGate } from "#evals/structuring/settled/rescore";
import { loadSettledExamples } from "#evals/structuring/settled/run";

const SettledRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal("structuring-settled-run"),
  identity: Schema.Struct({
    corpus: Schema.String,
    heldout: Schema.String,
    rules: Schema.optional(Schema.String),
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
        answer: Schema.optional(SettledOutputSchema),
      }),
    }),
  ),
});

export interface RescoreRunOptions {
  readonly path: string;
}

export const rescoreSettledRun = Effect.fn("evals.structuring.settled.rescore")(function* ({
  path,
}: RescoreRunOptions) {
  const artifact = yield* readJsonFixture(path, SettledRunArtifactSchema);
  const examples = yield* loadSettledExamples;

  const { corpus, heldout, rules = "unknown" } = artifact.identity;
  const regated = regateSettledRows(artifact.rows, examples);

  yield* Console.log(
    Array.join(
      [
        `structuring settled rescore ${path}: corpus ${corpus}, heldout ${heldout}`,
        ...renderRegated(regated, rules),
        renderSettledGate(summarizeSettledGate(regated.rows)),
      ],
      "\n",
    ),
  );

  return regated;
});
