import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppQueryBlocksPayloadSchema,
  ReintersectAppUpdateBlocksWherePayloadSchema,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  loadBlockInstall,
  queryInstallBlocks,
  requireBlockDefinition,
  updateInstallBlocksWhere,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { internalError, invalidCursor } from "#public/errors";
import { REINTERSECT_API_DEFAULT_PAGE_SIZE } from "#public/pagination";
import { blockTypeUnknown } from "./blockErrors";
import { requireAppScope } from "./scopes";

const requireDeclaredBlockType = (principal: ReintersectAppInstallPrincipal, blockType: string) =>
  loadBlockInstall(principal.installId).pipe(
    Effect.flatMap((install) =>
      requireBlockDefinition({
        appId: install.appId,
        manifest: install.version.manifest,
        blockType,
      }),
    ),
    Effect.catchTags({ IntegrationBlockTypeUnknownError: blockTypeUnknown }),
  );

interface QueryCursorOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly blockType: string;
  readonly cursor: string;
}

const requireQueryCursor = Effect.fn("appBlocks.requireCursor")(function* ({
  principal,
  blockType,
  cursor,
}: QueryCursorOptions) {
  const db = yield* PrismaService;

  const anchor = yield* db.integrationBlock.findFirst({
    where: { id: cursor, installId: principal.installId, blockType },
    select: { id: true },
  });

  if (anchor === null) return yield* invalidCursor(cursor);
});

const listedBlockChanged = () => internalError("A block changed while it was listed.");

export interface QueryAppBlocksOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppQueryBlocksPayloadSchema.Type;
}

export const queryAppBlocks = Effect.fn("appBlocks.query")(function* ({
  principal,
  payload,
}: QueryAppBlocksOptions) {
  const cursor = Option.fromNullable(payload.cursor);

  yield* requireDeclaredBlockType(principal, payload.type);
  yield* Effect.transposeMapOption(cursor, (anchor) =>
    requireQueryCursor({ principal, blockType: payload.type, cursor: anchor }),
  );

  return yield* queryInstallBlocks({
    installId: principal.installId,
    blockType: payload.type,
    stateMatch: payload.stateMatch,
    cursor,
    limit: payload.limit ?? REINTERSECT_API_DEFAULT_PAGE_SIZE,
  }).pipe(
    Effect.map(({ items, nextCursor }) => ({ items, nextCursor: Option.getOrNull(nextCursor) })),
    Effect.catchTags({
      IntegrationBlockUnavailableError: listedBlockChanged,
      IntegrationBlockTypeUnknownError: blockTypeUnknown,
    }),
  );
});

export interface UpdateAppBlocksWhereOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppUpdateBlocksWherePayloadSchema.Type;
}

export const updateAppBlocksWhere = Effect.fn("appBlocks.updateWhere")(function* ({
  principal,
  payload,
}: UpdateAppBlocksWhereOptions) {
  yield* requireAppScope(principal, "blocks:write");
  yield* requireDeclaredBlockType(principal, payload.type);

  return yield* updateInstallBlocksWhere({
    installId: principal.installId,
    blockType: payload.type,
    stateMatch: payload.stateMatch,
    state: payload.state,
  });
});
