import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { runContext, runCursor, type StoredBackfillRun } from "./persistence";
import { findBackfill } from "./registry";
import { BackfillTargetSchema } from "./types";

export const discoverRun = Effect.fn("backfill.discover")(function* (run: StoredBackfillRun) {
  const db = yield* PrismaService;

  const context = yield* runContext(run);
  const cursor = yield* runCursor(run);
  const definition = yield* findBackfill(run.definitionId);
  const retryItems = run.retryOfId
    ? yield* db.backfillRunItem.findMany({
        where: {
          runId: run.retryOfId,
          status: "failed",
          ...(cursor?.after ? { id: { gt: cursor.after } } : {}),
        },
        orderBy: { id: "asc" },
        take: 100,
      })
    : null;
  const page =
    retryItems === null
      ? yield* definition.discover({ ...context, cursor })
      : {
          items: yield* Effect.forEach(retryItems, (item) =>
            Schema.decodeUnknown(BackfillTargetSchema)(item.target),
          ),
          nextCursor:
            retryItems.length === 100
              ? { phase: 0, after: retryItems[retryItems.length - 1].id }
              : null,
        };

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.backfillRunItem.createMany({
        data: Array.map(page.items, (target, index) => {
          const skipReason = Schema.decodeUnknownOption(Schema.String)(
            target.attributes.skipReason,
          );
          const preview = run.mode === "preview";

          return {
            id: createId(),
            runId: run.id,
            key: `${target.kind}:${target.id}`,
            target,
            workspaceIds: [...target.workspaceIds],
            checkpoint: retryItems?.[index]?.checkpoint ?? undefined,
            status: preview
              ? Option.match(skipReason, { onNone: () => "succeeded", onSome: () => "skipped" })
              : "pending",
            errorCode: preview ? Option.getOrNull(skipReason) : null,
            metrics: preview && Option.isNone(skipReason) ? { candidates: 1 } : undefined,
          };
        }),
        skipDuplicates: true,
      });
      yield* db.backfillRun.update({
        where: { id: run.id },
        data: { cursor: page.nextCursor ?? undefined, discoveryComplete: page.nextCursor === null },
      });
    }),
  );
});
