import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import type {
  ShownViewBlock,
  ViewBlockLocation,
  ViewIntegrationBlockItem,
} from "./viewIntegrationBlockRows";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, Record } from "effect";
import { DbError } from "#errors/index";
import { loadShownViewBlocks } from "./viewIntegrationBlockRows";
import { hostTallyInputs } from "./viewIntegrationBlockTree";

type ViewIntegrationBlock = ConnectViewResources["integrationBlocks"][string];

const assetsFailure = () => new DbError({ message: "Failed to load the shared block images" });

const blocksAt = (blocks: ReadonlyArray<ShownViewBlock>, location: ViewBlockLocation) =>
  Array.filterMap(blocks, (block) =>
    Option.liftPredicate(block.id, () => block.location === location),
  );

const loadBlockAssets = Effect.fn("connect.view.integrationBlockAssets")(function* (
  blocks: ReadonlyArray<ShownViewBlock>,
) {
  const db = yield* PrismaService;

  const assetIds = Array.dedupe(Array.flatMap(blocks, ({ assetIds: ids }) => ids));

  if (!Array.isNonEmptyReadonlyArray(assetIds)) return HashMap.empty<string, string>();

  const files = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: assetIds },
        status: "Uploaded",
        OR: [
          {
            uploadLocation: "IntegrationBlock",
            locationId: { in: blocksAt(blocks, "IntegrationBlock") },
          },
          {
            uploadLocation: "IntegrationBlockMirror",
            locationId: { in: blocksAt(blocks, "IntegrationBlockMirror") },
          },
        ],
      },
      select: { id: true, locationId: true },
    })
    .pipe(Effect.mapError(assetsFailure));

  return HashMap.fromIterable(
    Array.filterMap(files, ({ id, locationId }) =>
      Option.map(Option.fromNullable(locationId), (blockId) => [id, blockId] as const),
    ),
  );
});

const loadIconUrls = Effect.fn("connect.view.integrationAppIcons")(function* (
  blocks: ReadonlyArray<ShownViewBlock>,
) {
  const { getFile } = yield* S3Service;

  const keys = Array.dedupe(Array.filterMap(blocks, ({ app }) => Option.fromNullable(app.iconKey)));
  const urls = yield* Effect.forEach(keys, (key) =>
    getFile({ key, cdn: "apollo" }).pipe(
      Effect.map((url) => Option.some([key, url] as const)),
      Effect.catchTag("S3Error", (error) =>
        Effect.logWarning("Could not resolve a shared app icon", error).pipe(
          Effect.as(Option.none()),
        ),
      ),
    ),
  );

  return HashMap.fromIterable(Array.getSomes(urls));
});

interface ToViewBlockOptions {
  readonly context: ViewContext;
  readonly block: ShownViewBlock;
  readonly owners: HashMap.HashMap<string, string>;
  readonly icons: HashMap.HashMap<string, string>;
}

const toViewBlock = ({
  context,
  block,
  owners,
  icons,
}: ToViewBlockOptions): ViewIntegrationBlock => {
  const inputs = hostTallyInputs(block.tree);

  return {
    app: {
      id: block.app.id,
      name: block.app.name,
      iconUrl: Option.getOrNull(
        Option.flatMap(Option.fromNullable(block.app.iconKey), (key) => HashMap.get(icons, key)),
      ),
      workspaceName: block.app.workspaceName,
      system: block.app.system,
    },
    tree: block.tree,
    summary: block.summary,
    revision: block.revision,
    final: block.final,
    tallies: Array.filter(block.tallies, ({ input }) => Array.contains(inputs, input)),
    assets: Record.fromEntries(
      Array.filterMap(block.assetIds, (fileId) =>
        Option.map(
          Option.filter(HashMap.get(owners, fileId), (blockId) => blockId === block.id),
          () => [fileId, context.links.assetPath(fileId)] as const,
        ),
      ),
    ),
  };
};

export interface LoadViewIntegrationBlocksOptions {
  readonly context: ViewContext;
  readonly items: ReadonlyArray<ViewIntegrationBlockItem>;
}

export const loadViewIntegrationBlocks = Effect.fn("connect.view.integrationBlocks")(function* ({
  context,
  items,
}: LoadViewIntegrationBlocksOptions) {
  const blocks = yield* loadShownViewBlocks({ context, items });

  const [owners, icons] = yield* Effect.all([loadBlockAssets(blocks), loadIconUrls(blocks)], {
    concurrency: 2,
  });

  return Record.fromEntries(
    Array.map(
      blocks,
      (block) => [block.id, toViewBlock({ context, block, owners, icons })] as const,
    ),
  );
});
