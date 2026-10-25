import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

interface WhyRow {
  readonly id: string;
  readonly toPhase: string;
  readonly cause: string | null;
  readonly cardTask: string | null;
}

const keepsWrittenWhy = ({ toPhase, cause, cardTask }: WhyRow) =>
  toPhase === "agreed" &&
  (cardTask === "settled" || cause === "call_agreed" || cause === "memo_agreed");

export const clearCopiedWhys = Effect.fn("backfills.statusChangeWhyCopies.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("teamId", request.target.id);

  const circle = yield* db.team
    .findFirst({
      where: { AND: [{ id: request.target.id }, { orgId: workspaceFilter(request.scope) }] },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(circle)) {
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
  }

  const rows = yield* db.conversationStatusChange.findMany({
    where: { teamId: circle.value.id, why: { not: null }, createdAt: { lte: request.cutoff } },
    select: { id: true, toPhase: true, cause: true, cardTask: true },
  });
  const copied = Array.map(
    Array.filter(rows, (row) => !keepsWrittenWhy(row)),
    ({ id }) => id,
  );

  if (!Array.isNonEmptyReadonlyArray(copied)) {
    return { status: "skipped", reason: "nothing_copied" } as const;
  }

  const { count } = yield* db.conversationStatusChange.updateMany({
    where: { id: { in: copied }, why: { not: null } },
    data: { why: null },
  });

  return {
    status: "succeeded",
    metrics: { cleared: count, kept: rows.length - copied.length },
  } as const;
});
