import type { BackfillOutcome, ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { narrowSourceMemoryPages } from "#memory/sourceNarrowing/run";
import { workspaceFilter } from "./mediaDiscovery";

const CheckpointSchema = Schema.Struct({
  after: Schema.optional(Schema.NonEmptyString),
  narrowed: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  retired: Schema.optionalWith(Schema.Number, { default: () => 0 }),
});

export const processPrivateCircleMemoryScopes = Effect.fn(
  "backfills.privateCircleMemoryScopes.process",
)(function* (request: ProcessBackfillOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("teamId", request.target.id);

  const checkpoint = yield* Schema.decodeUnknown(CheckpointSchema, { onExcessProperty: "error" })(
    request.checkpoint ?? {},
  );
  const circle = yield* db.team
    .findFirst({
      where: { AND: [{ id: request.target.id }, { orgId: workspaceFilter(request.scope) }] },
      select: { id: true, orgId: true, visibility: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(circle)) {
    return { status: "skipped", reason: "missing_or_out_of_scope" } satisfies BackfillOutcome;
  }
  if (circle.value.visibility !== "private") {
    return { status: "skipped", reason: "not_private" } satisfies BackfillOutcome;
  }

  const finished = yield* narrowSourceMemoryPages({
    organizationId: circle.value.orgId,
    source: "circle",
    id: circle.value.id,
    after: checkpoint.after,
  });
  const narrowed = checkpoint.narrowed + finished.narrowed;
  const retired = checkpoint.retired + finished.retired;

  return Option.match(
    Option.filter(finished.after, () => !finished.done),
    {
      onNone: (): BackfillOutcome => ({ status: "succeeded", metrics: { narrowed, retired } }),
      onSome: (after): BackfillOutcome => ({
        status: "pending",
        checkpoint: { after, narrowed, retired },
      }),
    },
  );
});
