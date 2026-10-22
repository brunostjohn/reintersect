import type {
  AgentResealError,
  AppResealError,
  BackfillWorkspaceFilter,
  SealedRowOptions,
  SealedRowResult,
} from "./types";
import { Array, Effect, Match, Option, Record } from "effect";

export const SEALED_ROWS_PER_STEP = 100;

export const AGENT_ENCRYPTION_KEY = "AGENT_ENV_VARIABLE_ENCRYPTION_KEY";

export const APP_ENCRYPTION_KEY = "APP_SECRETS_ENCRYPTION_KEY";

export const afterRow = (after: string | null) => (after === null ? undefined : { gt: after });

export const inWorkspaces = <W>(
  workspaces: BackfillWorkspaceFilter,
  where: (organizationId: NonNullable<BackfillWorkspaceFilter>) => W,
) => (workspaces === undefined ? {} : where(workspaces));

export const resealOptional = <E, R>(
  envelope: string | null,
  reseal: (envelope: string) => Effect.Effect<Option.Option<string>, E, R>,
): Effect.Effect<Option.Option<string>, E, R> =>
  Option.match(Option.fromNullable(envelope), {
    onNone: () => Effect.succeedNone,
    onSome: reseal,
  });

export const changedColumns = <Patch extends Record.ReadonlyRecord<string, Option.Option<unknown>>>(
  patch: Patch,
) => Option.liftPredicate(patch, (columns) => Record.some(columns, Option.isSome));

const settleReadable = <Patch, WE, WR>(
  write: (patch: Patch) => Effect.Effect<{ readonly count: number }, WE, WR>,
) =>
  Option.match({
    onNone: () => Effect.succeed<SealedRowResult>("unreadable"),
    onSome: Option.match({
      onNone: () => Effect.succeed<SealedRowResult>("current"),
      onSome: (patch: Patch) =>
        write(patch).pipe(
          Effect.map(({ count }): SealedRowResult => (count === 1 ? "resealed" : "raced")),
        ),
    }),
  });

export const agentSealedRow = <Patch, R, WE, WR>({
  reseal,
  write,
}: SealedRowOptions<Patch, AgentResealError, R, WE, WR>) =>
  reseal.pipe(
    Effect.asSome,
    Effect.catchTags({
      AgentEnvironmentDecryptionError: () => Effect.succeedNone,
      AgentEnvironmentAuthenticationError: () => Effect.succeedNone,
    }),
    Effect.flatMap(settleReadable(write)),
  );

export const appSealedRow = <Patch, R, WE, WR>({
  reseal,
  write,
}: SealedRowOptions<Patch, AppResealError, R, WE, WR>) =>
  reseal.pipe(
    Effect.asSome,
    Effect.catchTags({
      SecretEnvelopeDecryptionError: () => Effect.succeedNone,
      SecretEnvelopeAuthenticationError: () => Effect.succeedNone,
    }),
    Effect.flatMap(settleReadable(write)),
  );

interface RotateSealedRowsOptions<Row, E, R> {
  readonly table: string;
  readonly rows: ReadonlyArray<Row>;
  readonly id: (row: Row) => string;
  readonly rotate: (row: Row) => Effect.Effect<SealedRowResult, E, R>;
}

const countOf = (results: ReadonlyArray<SealedRowResult>, wanted: SealedRowResult) =>
  Array.filter(results, (result) => result === wanted).length;

export const rotateSealedRows = <Row, E, R>({
  table,
  rows,
  id,
  rotate,
}: RotateSealedRowsOptions<Row, E, R>) =>
  Effect.forEach(rows, (row) =>
    rotate(row).pipe(
      Effect.tap((result) =>
        Match.value(result).pipe(
          Match.when("unreadable", () =>
            Effect.logWarning("A stored secret opens with no configured key", {
              table,
              rowId: id(row),
            }),
          ),
          Match.when("unscoped", () =>
            Effect.logWarning("A stored secret has no owner scope", { table, rowId: id(row) }),
          ),
          Match.orElse(() => Effect.void),
        ),
      ),
    ),
  ).pipe(
    Effect.map((results) => ({
      tally: {
        resealed: countOf(results, "resealed"),
        raced: countOf(results, "raced"),
        current: countOf(results, "current"),
        unreadable: countOf(results, "unreadable") + countOf(results, "unscoped"),
      },
      after: Option.getOrNull(Option.map(Array.last(rows), id)),
      full: rows.length === SEALED_ROWS_PER_STEP,
    })),
  );
