import type { Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "./viewContext";
import type { BlockPlacement } from "./viewIntegrationBlockTree";
import { PrismaService } from "@reintersect/database";
import { isIntegrationBlockMirrorId } from "@reintersect/tiptap/isomorphic";
import { blockTreeAssetIds, sharedBlockTree } from "@reintersect/tiptap/server";
import { Array, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { integrationBlockIdsOf, isHostedBy } from "./viewIntegrationBlockTree";

const ORIGIN_BLOCK_SELECT = {
  id: true,
  postId: true,
  commentId: true,
  tree: true,
  summary: true,
  revision: true,
  final: true,
  app: { select: { id: true, name: true, iconAssetId: true, system: true } },
  tallies: { select: { input: true, value: true, count: true } },
} satisfies Prisma.IntegrationBlockSelect;

const MIRROR_SELECT = {
  id: true,
  postId: true,
  commentId: true,
  tree: true,
  summary: true,
  revision: true,
  final: true,
  appId: true,
  appName: true,
  appIconKey: true,
  appSystem: true,
  originWorkspaceName: true,
} satisfies Prisma.IntegrationBlockMirrorSelect;

export type ViewBlockLocation = "IntegrationBlock" | "IntegrationBlockMirror";

export interface ViewBlockTally {
  readonly input: string;
  readonly value: string;
  readonly count: number;
}

export interface ShownViewApp {
  readonly id: string;
  readonly name: string;
  readonly iconKey: string | null;
  readonly workspaceName: string | null;
  readonly system: boolean;
}

export interface ShownViewBlock {
  readonly id: string;
  readonly location: ViewBlockLocation;
  readonly app: ShownViewApp;
  readonly tree: JSONContent;
  readonly summary: string;
  readonly revision: number;
  readonly final: boolean;
  readonly tallies: ReadonlyArray<ViewBlockTally>;
  readonly assetIds: ReadonlyArray<string>;
}

export interface ViewIntegrationBlockItem {
  readonly id: string;
  readonly content: JSONContent;
}

interface BlockHost {
  readonly blockId: string;
  readonly itemId: string;
}

const blocksFailure = () => new DbError({ message: "Failed to load the shared blocks" });

const hostsOf = (items: ReadonlyArray<ViewIntegrationBlockItem>) =>
  Array.flatMap(items, ({ id, content }) =>
    Array.map(integrationBlockIdsOf(content), (blockId) => ({ blockId, itemId: id })),
  );

interface PlacedRow extends BlockPlacement {
  readonly id: string;
}

const placedIn = (hosts: ReadonlyArray<BlockHost>) => (row: PlacedRow) =>
  Array.some(hosts, ({ blockId, itemId }) => blockId === row.id && isHostedBy(row, itemId));

interface ShownTreeOptions {
  readonly teamId: string;
  readonly tree: unknown;
}

const shownTree = ({ teamId, tree }: ShownTreeOptions) =>
  Option.map(sharedBlockTree({ teamId, tree }), (shared) => ({
    tree: shared,
    assetIds: blockTreeAssetIds(shared),
  }));

export interface LoadShownViewBlocksOptions {
  readonly context: ViewContext;
  readonly items: ReadonlyArray<ViewIntegrationBlockItem>;
}

export const loadShownViewBlocks = Effect.fn("connect.view.shownBlocks")(function* ({
  context,
  items,
}: LoadShownViewBlocksOptions) {
  const db = yield* PrismaService;

  const hosts = hostsOf(items);

  if (!Array.isNonEmptyReadonlyArray(hosts)) return [];

  const [blockIds, mirrorIds] = Array.partition(
    Array.dedupe(Array.map(hosts, ({ blockId }) => blockId)),
    isIntegrationBlockMirrorId,
  );
  const scope = {
    organizationId: context.circle.orgId,
    teamId: context.visibility.teamId,
  };
  const [blocks, mirrors] = yield* Effect.all(
    [
      db.integrationBlock.findMany({
        where: { id: { in: blockIds }, ...scope, removedAt: null, messageId: null },
        select: ORIGIN_BLOCK_SELECT,
      }),
      db.integrationBlockMirror.findMany({
        where: { id: { in: mirrorIds }, ...scope },
        select: MIRROR_SELECT,
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(blocksFailure));

  return [
    ...Array.filterMap(Array.filter(blocks, placedIn(hosts)), (row) =>
      Option.map(
        shownTree({ teamId: scope.teamId, tree: row.tree }),
        ({ tree, assetIds }): ShownViewBlock => ({
          id: row.id,
          location: "IntegrationBlock",
          app: {
            id: row.app.id,
            name: row.app.name,
            iconKey: row.app.iconAssetId,
            workspaceName: null,
            system: row.app.system,
          },
          tree,
          summary: row.summary,
          revision: row.revision,
          final: row.final,
          tallies: row.tallies,
          assetIds,
        }),
      ),
    ),
    ...Array.filterMap(Array.filter(mirrors, placedIn(hosts)), (row) =>
      Option.map(
        shownTree({ teamId: scope.teamId, tree: row.tree }),
        ({ tree, assetIds }): ShownViewBlock => ({
          id: row.id,
          location: "IntegrationBlockMirror",
          app: {
            id: row.appId,
            name: row.appName,
            iconKey: row.appIconKey,
            workspaceName: row.originWorkspaceName,
            system: row.appSystem,
          },
          tree,
          summary: row.summary,
          revision: row.revision,
          final: row.final,
          tallies: [],
          assetIds,
        }),
      ),
    ),
  ];
});
