import type { JSONContent } from "@tiptap/core";
import type { BlockLocation } from "#connect/blocks/summaries";
import type { CopySet } from "#connect/copies/types";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { blockTreeAssetIds, sharedBlockTree } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { blockAtomsOf, blockHostWhere } from "#connect/blocks/summaries";
import { stageUploadCopies } from "#connect/copies/stage";

export interface LoadHostedBlocksOptions extends BlockLocation {
  readonly content: JSONContent;
}

export const loadHostedBlocks = Effect.fn("connect.loadHostedBlocks")(function* ({
  postId,
  commentId,
  content,
}: LoadHostedBlocksOptions) {
  const db = yield* PrismaService;

  const atoms = blockAtomsOf(content);

  if (!Array.isNonEmptyReadonlyArray(atoms)) return [];

  const rows = yield* db.integrationBlock.findMany({
    where: {
      id: { in: Array.map(atoms, ({ blockId }) => blockId) },
      ...blockHostWhere({ postId, commentId }),
      removedAt: null,
    },
    orderBy: { id: "asc" },
    select: {
      id: true,
      appId: true,
      blockType: true,
      tree: true,
      summary: true,
      revision: true,
      final: true,
      app: { select: { name: true, iconAssetId: true, system: true } },
    },
  });

  return Array.filterMap(rows, (row) =>
    Option.map(
      Array.findFirst(atoms, ({ blockId }) => blockId === row.id),
      ({ title }) => ({ ...row, title }),
    ),
  );
});

export interface StageBlockCopiesOptions extends LoadHostedBlocksOptions {
  readonly context: ApplyBase;
}

export const stageBlockCopies = Effect.fn("connect.stageBlockCopies")(function* ({
  context,
  ...host
}: StageBlockCopiesOptions) {
  const blocks = yield* loadHostedBlocks(host);

  const staged = yield* Effect.forEach(blocks, (block) =>
    stageUploadCopies({
      targetPeer: context.targetPeer,
      createdByMemberId: context.connection.createdByMemberId,
      source: { uploadLocation: "IntegrationBlock", locationId: block.id },
      uploadIds: Option.match(
        sharedBlockTree({ teamId: context.sourcePeer.teamId, tree: block.tree }),
        { onNone: () => [], onSome: blockTreeAssetIds },
      ),
    }).pipe(Effect.map((copies): readonly [string, CopySet] => [block.id, copies])),
  );

  return HashMap.fromIterable(staged);
});
