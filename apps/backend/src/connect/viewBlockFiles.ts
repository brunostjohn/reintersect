import type { Prisma } from "@reintersect/database/generatedClient";
import type { LoadVisibleFilesOptions, ViewFileLocation, VisibleViewFile } from "./viewFiles";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { blockTreeAssetIds } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { VIEW_FILE_INCLUDE } from "./viewFiles";
import { integrationBlockIdsOf } from "./viewIntegrationBlockTree";
import { visiblePostsWhere, visibleReplyWhere } from "./viewVisibility";

const HOST_SELECT = { content: true, author: { select: ACTOR_IDENTITY_SELECT } } as const;

const PLACED_SELECT = {
  id: true,
  tree: true,
  commentId: true,
  post: { select: { id: true, ...HOST_SELECT } },
  comment: { select: { postId: true, ...HOST_SELECT } },
} satisfies Prisma.IntegrationBlockSelect & Prisma.IntegrationBlockMirrorSelect;

type PlacedRow = Prisma.IntegrationBlockGetPayload<{ select: typeof PLACED_SELECT }>;

interface PlacedBlock {
  readonly location: ViewFileLocation;
  readonly assets: ReadonlyArray<string>;
}

const BLOCK_FILE_LOCATIONS = ["IntegrationBlock", "IntegrationBlockMirror"] as const;

const blockFilesFailure = () => new DbError({ message: "Failed to load the shared block images" });

const placementOf = (row: PlacedRow) =>
  Option.orElse(
    Option.map(Option.fromNullable(row.comment), (comment) => ({
      content: comment.content,
      location: { postId: comment.postId, replyId: row.commentId, author: comment.author },
    })),
    () =>
      Option.map(Option.fromNullable(row.post), (post) => ({
        content: post.content,
        location: { postId: post.id, replyId: row.commentId, author: post.author },
      })),
  );

const placedBlocks = (rows: ReadonlyArray<PlacedRow>) =>
  Array.filterMap(rows, (row) =>
    pipe(
      placementOf(row),
      Option.filter(({ content }) => Array.contains(integrationBlockIdsOf(content), row.id)),
      Option.map(({ location }): readonly [string, PlacedBlock] => [
        row.id,
        { location, assets: blockTreeAssetIds(row.tree) },
      ]),
    ),
  );

export const loadVisibleBlockFiles = Effect.fn("connect.view.visibleBlockFiles")(function* ({
  visibility,
  orgId,
  fileIds,
}: LoadVisibleFilesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(fileIds)) return HashMap.empty<string, VisibleViewFile>();

  const files = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: Array.dedupe(fileIds) },
        status: "Uploaded",
        uploadLocation: { in: [...BLOCK_FILE_LOCATIONS] },
      },
      include: VIEW_FILE_INCLUDE,
    })
    .pipe(Effect.mapError(blockFilesFailure));
  const locationIds = Array.dedupe(
    Array.filterMap(files, ({ locationId }) => Option.fromNullable(locationId)),
  );

  if (!Array.isNonEmptyReadonlyArray(locationIds)) {
    return HashMap.empty<string, VisibleViewFile>();
  }

  const where = {
    id: { in: locationIds },
    organizationId: orgId,
    teamId: visibility.teamId,
    OR: [
      { commentId: null, post: visiblePostsWhere(visibility) },
      { comment: visibleReplyWhere(visibility) },
    ],
  };
  const [blocks, mirrors] = yield* Effect.all(
    [
      db.integrationBlock.findMany({
        where: { ...where, removedAt: null, messageId: null },
        select: PLACED_SELECT,
      }),
      db.integrationBlockMirror.findMany({ where, select: PLACED_SELECT }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(blockFilesFailure));
  const placed = HashMap.fromIterable<string, PlacedBlock>([
    ...Array.map(placedBlocks(blocks), ([id, block]) => [`IntegrationBlock:${id}`, block] as const),
    ...Array.map(
      placedBlocks(mirrors),
      ([id, block]) => [`IntegrationBlockMirror:${id}`, block] as const,
    ),
  ]);

  return HashMap.fromIterable(
    Array.filterMap(files, (file) =>
      pipe(
        Option.fromNullable(file.locationId),
        Option.flatMap((id) => HashMap.get(placed, `${file.uploadLocation}:${id}`)),
        Option.filter(({ assets }) => Array.contains(assets, file.id)),
        Option.map(({ location }) => [file.id, { file, location }] as const),
      ),
    ),
  );
});
