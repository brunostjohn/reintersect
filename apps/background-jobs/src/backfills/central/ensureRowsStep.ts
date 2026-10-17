import type { JsonObject, ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

export const ENSURE_ROWS_PER_STEP = 500;

const EnsureRowsCheckpointSchema = Schema.Struct({
  after: Schema.NullOr(Schema.String),
  created: Schema.Number,
});

export type EnsureRowsCheckpoint = typeof EnsureRowsCheckpointSchema.Type;

const UNSTARTED: EnsureRowsCheckpoint = { after: null, created: 0 };

export const decodeEnsureRowsCheckpoint = (checkpoint: JsonObject | null) =>
  Schema.decodeUnknown(Schema.NullOr(EnsureRowsCheckpointSchema))(checkpoint).pipe(
    Effect.map((decoded) => decoded ?? UNSTARTED),
  );

interface EnsureRowsOutcomeOptions {
  readonly checkpoint: EnsureRowsCheckpoint;
  readonly ids: ReadonlyArray<string>;
  readonly created: number;
}

export const ensureRowsOutcome = ({ checkpoint, ids, created }: EnsureRowsOutcomeOptions) => {
  const total = checkpoint.created + created;

  if (ids.length === ENSURE_ROWS_PER_STEP) {
    return {
      status: "pending",
      checkpoint: { after: Option.getOrNull(Array.last(ids)), created: total },
    } as const;
  }

  if (total === 0) return { status: "skipped", reason: "already_complete" } as const;

  return { status: "succeeded", metrics: { created: total } } as const;
};

export interface WorkspaceRowsPage {
  readonly organizationId: string;
  readonly cutoff: Date;
  readonly afterId: { readonly gt: string } | undefined;
}

interface EnsureWorkspaceRowsStepOptions<PE, PR, EE, ER> {
  readonly request: ProcessBackfillOptions;
  readonly page: (
    page: WorkspaceRowsPage,
  ) => Effect.Effect<ReadonlyArray<{ readonly id: string }>, PE, PR>;
  readonly ensure: (ids: ReadonlyArray<string>) => Effect.Effect<number, EE, ER>;
}

export const ensureWorkspaceRowsStep = <PE, PR, EE, ER>({
  request,
  page,
  ensure,
}: EnsureWorkspaceRowsStepOptions<PE, PR, EE, ER>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("organizationId", request.target.id);

    const checkpoint = yield* decodeEnsureRowsCheckpoint(request.checkpoint);
    const workspace = yield* db.organization
      .findFirst({
        where: { AND: [{ id: request.target.id }, { id: workspaceFilter(request.scope) }] },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(workspace)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    const rows = yield* page({
      organizationId: workspace.value.id,
      cutoff: request.cutoff,
      afterId: checkpoint.after === null ? undefined : { gt: checkpoint.after },
    });
    const ids = Array.map(rows, ({ id }) => id);
    const created = yield* ensure(ids);

    return ensureRowsOutcome({ checkpoint, ids, created });
  });
