import { Array, Console, Effect, Option, pipe, Schema } from "effect";
import { readDocumentsArtifact, writeDocumentsJson } from "#evals/documents/artifact";
import {
  catalogPrices,
  documentsSummaryCandidates,
  loadOpenRouterCatalog,
} from "#evals/documents/catalog";
import { compareDocumentsArtifacts } from "#evals/documents/compare";
import { validateDocumentsCorpus } from "#evals/documents/fixtures";
import { judgeDocumentsRun } from "#evals/documents/judge";
import { renderDocumentsComparison } from "#evals/documents/render";
import { runDocumentsSummaries } from "#evals/documents/run";
import { DocumentsReasoningSchema } from "#evals/documents/types";
import { parseEvalFlags } from "#evals/flags";

export const DOCUMENTS_EVAL_USAGE =
  "documents: validate <directory> | candidates --catalog=<file> [--limit=<n>] | run <directory> --model=<openrouterId> --out=<run.json> [--reasoning=none|minimal|low|medium|high|xhigh] | judge <run.json> --judge=<openrouterId> --out=<judge.json> [--reasoning=<effort>] | compare <artifact.json...> [--catalog=<file>] [--out=<comparison.json>]";

const DEFAULT_CANDIDATE_LIMIT = 40;

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const parseLimit = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 500)),
);

const parseReasoning = (value: string | undefined) =>
  value === undefined
    ? Option.some(Option.none<typeof DocumentsReasoningSchema.Type>())
    : Option.map(Schema.decodeUnknownOption(DocumentsReasoningSchema)(value), Option.some);

const listCandidates = (catalogPath: string, limit: number) =>
  loadOpenRouterCatalog(Option.some(catalogPath)).pipe(
    Effect.map((catalog) => {
      const candidates = documentsSummaryCandidates(catalog);

      return {
        mode: "candidates" as const,
        catalog: catalogPath,
        diagnostic: { modelCalls: 0 as const, undecodedModels: catalog.undecodedModels },
        eligible: candidates.length,
        candidates: Array.take(candidates, limit),
      };
    }),
  );

interface CompareOptions {
  readonly artifactPaths: ReadonlyArray<string>;
  readonly catalogPath: Option.Option<string>;
  readonly out: Option.Option<string>;
}

const compareArtifacts = Effect.fn("evals.documents.compare")(function* ({
  artifactPaths,
  catalogPath,
  out,
}: CompareOptions) {
  const artifacts = yield* Effect.forEach(artifactPaths, readDocumentsArtifact);
  const catalog = yield* loadOpenRouterCatalog(catalogPath);
  const comparison = compareDocumentsArtifacts(artifacts, catalogPrices(catalog));

  yield* Console.log(renderDocumentsComparison(comparison));
  yield* Option.match(out, {
    onNone: () => Effect.void,
    onSome: (destination) => writeDocumentsJson(destination, { artifactPaths, ...comparison }),
  });
});

export const documentsCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [first] = positionals;
  const catalog = Option.fromNullable(flags.get("catalog"));

  if (command === "validate" && first !== undefined) {
    return Option.some(validateDocumentsCorpus(first).pipe(Effect.flatMap(printJson)));
  }
  if (command === "candidates" && Option.isSome(catalog)) {
    return pipe(
      Option.fromNullable(flags.get("limit")),
      Option.match({
        onNone: () => Option.some(DEFAULT_CANDIDATE_LIMIT),
        onSome: parseLimit,
      }),
      Option.map((limit) => listCandidates(catalog.value, limit).pipe(Effect.flatMap(printJson))),
    );
  }
  if (command === "compare" && Array.isNonEmptyReadonlyArray(positionals)) {
    return Option.some(
      compareArtifacts({
        artifactPaths: positionals,
        catalogPath: catalog,
        out: Option.fromNullable(flags.get("out")),
      }),
    );
  }

  return Option.none();
};

export const documentsCommandWithModel = (command: string, paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [first] = positionals;
  const out = flags.get("out");
  const reasoning = parseReasoning(flags.get("reasoning"));

  if (first === undefined || out === undefined || Option.isNone(reasoning)) {
    return Option.none();
  }
  if (command === "run") {
    return Option.map(Option.fromNullable(flags.get("model")), (model) =>
      runDocumentsSummaries({ directory: first, model, out, reasoning: reasoning.value }).pipe(
        Effect.flatMap(printJson),
      ),
    );
  }
  if (command === "judge") {
    return Option.map(Option.fromNullable(flags.get("judge")), (model) =>
      judgeDocumentsRun({ runPath: first, model, out, reasoning: reasoning.value }).pipe(
        Effect.flatMap(printJson),
      ),
    );
  }

  return Option.none();
};
