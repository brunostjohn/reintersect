import type { FileLocationAccessPolicy } from "#services/fileAccess";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match } from "effect";
import { GenericError, NotFoundError } from "#errors/index";
import { assertBlockAssetAudience } from "./access";
import { treeAssetIds } from "./tree";

export interface BlockFileAccessOptions {
  readonly id: string;
  readonly fileId: string;
  readonly policy: FileLocationAccessPolicy;
}

const blockFileNotFound = () =>
  new NotFoundError({ message: "Block not found, or you don't have access to it" });

const internalOnDbError = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
    Effect.mapError(() => new GenericError({ message: "Internal server error" })),
  );

export const hasAccessToIntegrationBlock = Effect.fn("files.hasAccessToIntegrationBlock")(
  function* ({ id, fileId, policy }: BlockFileAccessOptions) {
    const db = yield* PrismaService;

    yield* Match.value(policy).pipe(
      Match.when({ kind: "live" }, () =>
        db.integrationBlock.findFirst({ where: { id }, select: { id: true } }).pipe(
          internalOnDbError,
          Effect.filterOrFail((block) => block !== null, blockFileNotFound),
        ),
      ),
      Match.when({ kind: "circles" }, ({ circleIds }) =>
        db.integrationBlock
          .findFirst({
            where: {
              id,
              teamId: { in: [...circleIds] },
              OR: [{ postId: { not: null } }, { commentId: { not: null } }],
            },
            select: { tree: true },
          })
          .pipe(
            internalOnDbError,
            Effect.filterOrFail(
              (block) => block !== null && Array.contains(treeAssetIds(block.tree), fileId),
              blockFileNotFound,
            ),
          ),
      ),
      Match.when({ kind: "member" }, ({ memberId }) =>
        assertBlockAssetAudience({ blockId: id, assetId: fileId, memberId }).pipe(
          Effect.catchTags({
            IntegrationBlockNotFoundError: () => Effect.fail(blockFileNotFound()),
            IntegrationBlockForbiddenError: () => Effect.fail(blockFileNotFound()),
            IntegrationBlockStaleError: () => Effect.fail(blockFileNotFound()),
            PrismaConnectionError: () =>
              Effect.annotateCurrentSpan({ "db.error": true }).pipe(
                Effect.zipRight(
                  Effect.fail(new GenericError({ message: "Internal server error" })),
                ),
              ),
          }),
        ),
      ),
      Match.exhaustive,
    );

    return true;
  },
);

export const hasAccessToIntegrationBlockMirror = Effect.fn(
  "files.hasAccessToIntegrationBlockMirror",
)(function* ({ id, policy }: Omit<BlockFileAccessOptions, "fileId">) {
  const db = yield* PrismaService;

  const mirror = yield* Match.value(policy).pipe(
    Match.when({ kind: "live" }, () =>
      db.integrationBlockMirror.findFirst({ where: { id }, select: { id: true } }),
    ),
    Match.when({ kind: "member" }, ({ memberId }) =>
      db.integrationBlockMirror.findFirst({
        where: {
          id,
          organization: { members: { some: { id: memberId, deactivated: false } } },
          team: { teamMembers: { some: { memberId, disabled: false } } },
        },
        select: { id: true },
      }),
    ),
    Match.when({ kind: "circles" }, ({ circleIds }) =>
      db.integrationBlockMirror.findFirst({
        where: { id, teamId: { in: [...circleIds] } },
        select: { id: true },
      }),
    ),
    Match.exhaustive,
    internalOnDbError,
  );

  yield* Effect.fromNullable(mirror).pipe(Effect.mapError(blockFileNotFound));

  return true;
});
