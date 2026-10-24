import type { DecodedFile, LabelledRows, LineFailure } from "#evals/structuring/replay/types";
import { createHash } from "node:crypto";
import { FileSystem } from "@effect/platform";
import { Array, Effect, Either, HashSet, Option, ParseResult, pipe, Record, Schema } from "effect";
import { IdOnlySchema } from "#evals/structuring/replay/schema";

const issueText = ({ _tag, path }: ParseResult.ArrayFormatterIssue) =>
  `${_tag} at ${Array.isNonEmptyReadonlyArray(path) ? Array.join(Array.map(path, String), ".") : "(root)"}`;

const lineIdOf = (line: string) =>
  Option.getOrNull(
    Option.map(Schema.decodeUnknownOption(Schema.parseJson(IdOnlySchema))(line), ({ id }) => id),
  );

export interface DecodeLinesOptions<A, I> {
  readonly text: string;
  readonly schema: Schema.Schema<A, I>;
}

export const decodeLines = <A, I>({ text, schema }: DecodeLinesOptions<A, I>) => {
  const decode = Schema.decodeUnknownEither(Schema.parseJson(schema), { errors: "all" });
  const numbered = Array.filterMap(text.split("\n"), (line, index) =>
    Option.liftPredicate({ line: line.trim(), number: index + 1 }, ({ line: kept }) => kept !== ""),
  );
  const decoded = Array.map(numbered, ({ line, number }) =>
    Either.mapLeft(
      decode(line),
      (error): LineFailure => ({
        line: number,
        id: lineIdOf(line),
        reason: Array.join(
          Array.dedupe(Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), issueText)),
          "; ",
        ),
      }),
    ),
  );

  return {
    lines: numbered.length,
    rows: Array.getRights(decoded),
    failures: Array.getLefts(decoded),
  };
};

export interface ReadJsonlOptions<A, I> {
  readonly path: string;
  readonly schema: Schema.Schema<A, I>;
}

export const readJsonl = <A, I>({ path, schema }: ReadJsonlOptions<A, I>) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;

    const bytes = yield* fileSystem.readFile(path);

    return {
      path,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      ...decodeLines({ text: new TextDecoder().decode(bytes), schema }),
    } satisfies DecodedFile<A>;
  }).pipe(Effect.withSpan("evals.structuring.replay.readJsonl"));

interface Identified {
  readonly id: string;
}

export interface JoinLabelsOptions<R extends Identified, L extends Identified> {
  readonly inputs: DecodedFile<R>;
  readonly labels: DecodedFile<L>;
}

export const joinLabels = <R extends Identified, L extends Identified>({
  inputs,
  labels,
}: JoinLabelsOptions<R, L>): LabelledRows<R, L> => {
  const duplicatesOf = (ids: ReadonlyArray<string>) =>
    pipe(
      Array.groupBy(ids, (id) => id),
      Record.filter((group) => group.length > 1),
      Record.keys,
    );
  const unique = Array.dedupeWith(inputs.rows, (left, right) => left.id === right.id);
  const byId = new Map(Array.map(labels.rows, (label) => [label.id, label] as const));
  const rowIds = HashSet.fromIterable(Array.map(unique, ({ id }) => id));
  const failedIds = HashSet.fromIterable(
    Array.filterMap(inputs.failures, ({ id }) => Option.fromNullable(id)),
  );
  const pairs = Array.filterMap(unique, (row) =>
    Option.map(Option.fromNullable(byId.get(row.id)), (label) => ({ row, label })),
  );
  const unmatched = Array.filter(labels.rows, ({ id }) => !HashSet.has(rowIds, id));

  return {
    pairs,
    unlabelled: unique.length - pairs.length,
    orphanLabels: Array.map(
      Array.filter(unmatched, ({ id }) => !HashSet.has(failedIds, id)),
      ({ id }) => id,
    ),
    labelsOnUndecodedRows: Array.filter(unmatched, ({ id }) => HashSet.has(failedIds, id)).length,
    duplicateIds: duplicatesOf(Array.map(inputs.rows, ({ id }) => id)),
    duplicateLabelIds: duplicatesOf(Array.map(labels.rows, ({ id }) => id)),
  };
};
