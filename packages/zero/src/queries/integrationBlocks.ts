import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleIntegrationBlock,
  type SessionCtx,
  visibleAudienceSlots,
  visibleTallies,
} from "#helpers/index";

const BlockIdArgs = Schema.Struct({ blockId: Schema.String });

const accessibleBlocks = (ctx: SessionCtx) =>
  accessibleIntegrationBlock(ctx)(builder.integrationBlock)
    .related("audienceSlots", (slot) => visibleAudienceSlots(ctx)(slot).orderBy("slot", "asc"))
    .related("app")
    .related("install");

const accessibleBlockById =
  (ctx: SessionCtx, blockId: string) =>
  <T extends Query<"integrationBlock", LiveSchema>>(block: T) =>
    accessibleIntegrationBlock(ctx)(block).where("id", "=", blockId);

export const integrationBlockQueries = {
  byId: defineQuery(BlockIdArgs, ({ args: { blockId }, ctx }) =>
    accessibleBlocks(ctx).where("id", "=", blockId).one(),
  ),
  viewerValues: defineQuery(BlockIdArgs, ({ args: { blockId }, ctx }) =>
    builder.integrationBlockViewerValue
      .where("blockId", "=", blockId)
      .where("memberId", "=", ctx.memberId)
      .whereExists("block", accessibleBlockById(ctx, blockId), { scalar: true }),
  ),
  tallies: defineQuery(BlockIdArgs, ({ args: { blockId }, ctx }) =>
    visibleTallies(ctx)(builder.integrationBlockTally)
      .where("blockId", "=", blockId)
      .whereExists("block", accessibleBlockById(ctx, blockId), { scalar: true })
      .orderBy("input", "asc")
      .orderBy("value", "asc"),
  ),
};

export type IntegrationBlockResult = QueryResultType<typeof integrationBlockQueries.byId>;
export type IntegrationBlockViewerValuesResult = QueryResultType<
  typeof integrationBlockQueries.viewerValues
>;
export type IntegrationBlockTalliesResult = QueryResultType<typeof integrationBlockQueries.tallies>;
