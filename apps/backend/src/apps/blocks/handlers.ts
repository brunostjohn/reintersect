import type { OrgAndMember } from "#middleware/org/definition";
import { PrismaService } from "@reintersect/database";
import {
  dispatchFailureReason,
  dispatchIntegrationBlockAction,
  insertIntegrationBlock,
  memberDispatchFailureReason,
  refreshIntegrationBlock,
  searchIntegrationBlockOptions,
  toBlockJson,
} from "@reintersect/effect/services";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Option, Schema } from "effect";
import { requireAppsAccess } from "#apps/registry/access";
import { IntegrationBlockInsertFailedError } from "./errors";
import { integrationBlockPlaygroundHandlers } from "./playgroundHandlers";
import { IntegrationBlockInsertRejection, IntegrationBlocksRPC } from "./rpc";
import { resolveInsertTarget } from "./target";

const actorOf = ({ member, user, org }: OrgAndMember) => ({
  memberId: member.id,
  userId: user.id,
  orgId: org.id,
});

const logRejection = (operation: string, blockId: string) => (error: { readonly _tag: string }) =>
  Effect.logInfo(`Rejected integrationBlocks.${operation}`, { blockId, reason: error._tag });

const assertBlockWritable = Effect.fn("integrationBlocks.assertWritable")(function* (
  blockId: string,
) {
  const db = yield* PrismaService;

  const block = yield* db.integrationBlock.findUnique({
    where: { id: blockId },
    select: { teamId: true },
  });

  yield* Effect.transposeMapOption(
    Option.fromNullable(block?.teamId),
    assertCircleWritableViaPrisma,
  );
});

const toInsertRpcError = (error: {
  readonly _tag: string;
}): Effect.Effect<
  never,
  typeof IntegrationBlockInsertRejection.Type | IntegrationBlockInsertFailedError
> =>
  Schema.is(IntegrationBlockInsertRejection)(error)
    ? Effect.fail(error)
    : Effect.logWarning("Inserting an integration block failed", { reason: error._tag }).pipe(
        Effect.andThen(
          Effect.fail(
            new IntegrationBlockInsertFailedError({
              reason: dispatchFailureReason(error) === "unavailable" ? "unavailable" : "failed",
            }),
          ),
        ),
      );

export const IntegrationBlocksRPCLive = IntegrationBlocksRPC.toLayer({
  ...integrationBlockPlaygroundHandlers,
  InsertIntegrationBlock: ({ installId, blockType, props, target }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      const actor = actorOf(current);
      const resolved = yield* resolveInsertTarget({ target, ...actor });
      const inserted = yield* insertIntegrationBlock({
        organizationId: actor.orgId,
        installId,
        blockType,
        props,
        teamId: resolved.teamId,
        target: resolved.appTarget,
        creatorMemberId: Option.some(actor.memberId),
        insertSource: "Slash",
        requireInsertable: true,
      });

      return {
        attrs: {
          blockId: inserted.id,
          appId: inserted.appId,
          blockType: inserted.blockType,
          title: inserted.title,
          summary: inserted.summary,
        },
        revision: inserted.revision,
        tree: yield* toBlockJson(inserted.tree),
      };
    }).pipe(Effect.catchAll(toInsertRpcError)),
  DispatchIntegrationBlockAction: ({ blockId, revision, ref, input }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      return yield* assertBlockWritable(blockId).pipe(
        Effect.andThen(
          dispatchIntegrationBlockAction({
            blockId,
            revision,
            ref,
            input: Option.fromNullable(input),
            actor: actorOf(current),
            actorKind: "member",
          }),
        ),
        Effect.catchAll((error) =>
          logRejection(
            "dispatch",
            blockId,
          )(error).pipe(
            Effect.as({ status: "failed" as const, reason: memberDispatchFailureReason(error) }),
          ),
        ),
      );
    }),
  RefreshIntegrationBlock: ({ blockId }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      return yield* refreshIntegrationBlock({ blockId, actor: actorOf(current) }).pipe(
        Effect.catchAll((error) =>
          logRejection("refresh", blockId)(error).pipe(Effect.as({ refreshed: false })),
        ),
      );
    }),
  SearchIntegrationBlockOptions: ({ blockId, revision, ref, query }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      return yield* searchIntegrationBlockOptions({
        blockId,
        revision,
        ref,
        query,
        actor: actorOf(current),
      }).pipe(
        Effect.map((options) => ({ status: "completed" as const, options })),
        Effect.catchAll((error) =>
          logRejection(
            "searchOptions",
            blockId,
          )(error).pipe(Effect.as({ status: "failed" as const })),
        ),
      );
    }),
});
