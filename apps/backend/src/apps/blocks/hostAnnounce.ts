import type { SessionCtx } from "@reintersect/zero/helpers";
import type { BlockRow, HostColumns } from "./hostPlan";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  AnalyticsService,
  announceAttachedIntegrationBlock,
  announceRemovedIntegrationBlock,
  blockHostKind,
  blockInsertAnalyticsSource,
  completeClonedIntegrationBlock,
  installAnalyticsKind,
  recordAppCircleInvitations,
} from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Effect, HashMap, Option } from "effect";

export interface RemovedBlock {
  readonly id: string;
  readonly installId: string;
  readonly blockType: string;
  readonly revision: number;
}

export const deferRemovals = (removed: ReadonlyArray<RemovedBlock>) =>
  Effect.forEach(
    removed,
    ({ id, installId, blockType, revision }) =>
      defer(
        announceRemovedIntegrationBlock({ blockId: id, installId, blockType, revision }).pipe(
          logAndIgnoreFailure({
            label: "Announcing a removed block failed",
            context: { blockId: id },
          }),
        ),
      ),
    { discard: true },
  );

const placedInvitations = (columns: HostColumns, placed: ReadonlyArray<BlockRow>) =>
  Option.match(Option.fromNullable(columns.teamId), {
    onNone: () => [],
    onSome: (circleId) => Array.map(placed, ({ installId }) => ({ installId, circleId })),
  });

const placedInstallKinds = Effect.fn("integrationBlocks.placedInstallKinds")(function* (
  placed: ReadonlyArray<BlockRow>,
) {
  const tx = yield* TransactionService;

  const installIds = Array.dedupe(Array.map(placed, ({ installId }) => installId));
  const installs = yield* Effect.if(Array.isNonEmptyReadonlyArray(installIds), {
    onTrue: () => tx.run(builder.appInstall.where("id", "IN", [...installIds])),
    onFalse: () => Effect.succeed([]),
  });

  return HashMap.fromIterable(
    Array.map(installs, ({ id, kind }) => [id, installAnalyticsKind(kind)] as const),
  );
});

export interface DeferHostLifecycleOptions {
  readonly ctx: SessionCtx;
  readonly columns: HostColumns;
  readonly claimed: ReadonlyArray<BlockRow>;
  readonly cloned: ReadonlyArray<{ readonly id: string; readonly source: BlockRow }>;
  readonly removed: ReadonlyArray<BlockRow>;
}

export const deferHostLifecycle = Effect.fn("integrationBlocks.deferHostLifecycle")(function* ({
  ctx,
  columns,
  claimed,
  cloned,
  removed,
}: DeferHostLifecycleOptions) {
  const analytics = yield* AnalyticsService;

  const session = analytics.sessionFromCtx(ctx, { circleId: columns.teamId ?? undefined });
  const host = blockHostKind(columns);
  const placed = [...claimed, ...Array.map(cloned, ({ source }) => source)];
  const installKinds = yield* placedInstallKinds(placed);
  const inserted = (row: BlockRow, blockId: string, asClone: boolean) =>
    Option.match(HashMap.get(installKinds, row.installId), {
      onNone: () => Effect.void,
      onSome: (installKind) =>
        session.capture("integration_block_inserted", {
          app_id: row.appId,
          block_id: blockId,
          block_type: row.blockType,
          install_kind: installKind,
          source: asClone ? "clone" : blockInsertAnalyticsSource(row.insertSource),
          host,
          ...(asClone ? { cloned_from_source: blockInsertAnalyticsSource(row.insertSource) } : {}),
        }),
    });
  const quietly = (label: string, blockId: string) =>
    logAndIgnoreFailure({ label, context: { blockId } });
  const invitations = placedInvitations(columns, placed);

  yield* defer(
    recordAppCircleInvitations(invitations).pipe(
      logAndIgnoreFailure({
        label: "Recording app circle invitations failed",
        context: { circleId: columns.teamId },
      }),
    ),
  ).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(invitations)));
  yield* Effect.forEach(
    claimed,
    (row) =>
      defer(
        announceAttachedIntegrationBlock(row.id).pipe(
          quietly("Announcing an attached block failed", row.id),
        ),
        inserted(row, row.id, false),
      ),
    { discard: true },
  );
  yield* Effect.forEach(
    cloned,
    ({ id, source }) =>
      defer(
        completeClonedIntegrationBlock({ blockId: id, sourceBlockId: source.id }).pipe(
          quietly("Completing a cloned block failed", id),
        ),
        inserted(source, id, true),
      ),
    { discard: true },
  );
  yield* deferRemovals(removed);
});
