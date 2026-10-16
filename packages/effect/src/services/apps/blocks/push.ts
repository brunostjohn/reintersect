import type { LoadedIntegrationBlock } from "./access";
import type { IntegrationBlockJsonObject } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Record } from "effect";
import { INTEGRATION_BLOCK_SELECT, loadIntegrationBlock } from "./access";
import { IntegrationBlockNotFoundError, IntegrationBlockVersionConflictError } from "./errors";
import { assertOpen, blockDataOf, rerenderIntegrationBlock } from "./rerender";

const UPDATE_WHERE_MAX_BLOCKS = 100;
const UPDATE_WHERE_CONCURRENCY = 4;

export type IntegrationBlockStateMatch = {
  readonly [key: string]: string | number | boolean | null;
};

export const loadInstallBlock = Effect.fn("integrationBlocks.loadInstallBlock")(function* (
  installId: string,
  blockId: string,
) {
  const block = yield* loadIntegrationBlock(blockId);

  if (block.installId !== installId) return yield* new IntegrationBlockNotFoundError({ blockId });

  return block;
});

export const appBlockView = Effect.fn("integrationBlocks.appView")(function* (
  block: LoadedIntegrationBlock,
) {
  const { props, state } = yield* blockDataOf(block);

  return {
    id: block.id,
    appId: block.appId,
    type: block.blockType,
    props,
    state,
    version: block.revision,
    final: block.final,
    summary: block.summary,
    circleId: block.teamId,
    conversationId: block.postId,
    replyId: block.commentId,
    createdAt: block.createdAt,
    updatedAt: block.updatedAt,
  };
});

export interface UpdateInstallBlockStateOptions {
  readonly installId: string;
  readonly blockId: string;
  readonly state: IntegrationBlockJsonObject;
  readonly expectedVersion: Option.Option<number>;
  readonly mode: "merge" | "replace";
}

export const updateInstallBlockState = Effect.fn("integrationBlocks.updateState")(function* ({
  installId,
  blockId,
  state,
  expectedVersion,
  mode,
}: UpdateInstallBlockStateOptions) {
  const block = yield* loadInstallBlock(installId, blockId);

  yield* assertOpen(block);

  if (Option.exists(expectedVersion, (version) => version !== block.revision)) {
    return yield* new IntegrationBlockVersionConflictError({
      blockId,
      expectedRevision: Option.getOrElse(expectedVersion, () => block.revision),
      currentRevision: block.revision,
    });
  }

  const current = yield* blockDataOf(block);
  const nextState = mode === "merge" ? { ...current.state, ...state } : state;

  yield* rerenderIntegrationBlock({
    block,
    state: Option.some(nextState),
    actorMemberId: Option.none(),
  });

  return yield* loadIntegrationBlock(blockId).pipe(Effect.flatMap(appBlockView));
});

export const revalidateInstallBlock = Effect.fn("integrationBlocks.revalidate")(function* (
  installId: string,
  blockId: string,
) {
  const block = yield* loadInstallBlock(installId, blockId);

  return yield* rerenderIntegrationBlock({
    block,
    state: Option.none(),
    actorMemberId: Option.none(),
  });
});

interface StateMatchOptions {
  readonly installId: string;
  readonly blockType: string;
  readonly stateMatch: IntegrationBlockStateMatch;
}

const matchingBlocksWhere = ({ installId, blockType, stateMatch }: StateMatchOptions) => ({
  installId,
  blockType,
  removedAt: null,
  AND: Array.map(Record.toEntries(stateMatch), ([key, value]) => ({
    data: { is: { state: { path: [key], equals: value ?? Prisma.JsonNull } } },
  })),
});

export interface QueryInstallBlocksOptions extends StateMatchOptions {
  readonly cursor: Option.Option<string>;
  readonly limit: number;
}

export const queryInstallBlocks = Effect.fn("integrationBlocks.query")(function* ({
  cursor,
  limit,
  ...match
}: QueryInstallBlocksOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.integrationBlock.findMany({
    where: {
      ...matchingBlocksWhere(match),
      ...Option.match(cursor, { onNone: () => ({}), onSome: (id) => ({ id: { gt: id } }) }),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
    select: INTEGRATION_BLOCK_SELECT,
  });
  const items = yield* Effect.forEach(Array.take(rows, limit), appBlockView);

  return {
    items,
    nextCursor: rows.length > limit ? Option.fromNullable(items.at(-1)?.id) : Option.none(),
  };
});

export interface UpdateInstallBlocksWhereOptions extends StateMatchOptions {
  readonly state: IntegrationBlockJsonObject;
}

export const updateInstallBlocksWhere = Effect.fn("integrationBlocks.updateWhere")(function* ({
  state,
  ...match
}: UpdateInstallBlocksWhereOptions) {
  const db = yield* PrismaService;

  const blocks = yield* db.integrationBlock.findMany({
    where: { ...matchingBlocksWhere(match), final: false },
    orderBy: { id: "asc" },
    take: UPDATE_WHERE_MAX_BLOCKS,
    select: INTEGRATION_BLOCK_SELECT,
  });
  const updated = yield* Effect.forEach(
    blocks,
    (block) =>
      blockDataOf(block).pipe(
        Effect.flatMap((current) =>
          rerenderIntegrationBlock({
            block,
            state: Option.some({ ...current.state, ...state }),
            actorMemberId: Option.none(),
          }),
        ),
        Effect.as(true),
        Effect.catchAll((error) =>
          Effect.logWarning("Skipped a block in a bulk state update", {
            blockId: block.id,
            reason: error._tag,
          }).pipe(Effect.as(false)),
        ),
      ),
    { concurrency: UPDATE_WHERE_CONCURRENCY },
  );

  return { updatedCount: Array.length(Array.filter(updated, Boolean)) };
});
