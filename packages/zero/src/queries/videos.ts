import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isMember, type SessionCtx } from "#helpers/index";

const ByFileUploadIdArgs = Schema.Struct({ fileUploadId: Schema.String });

const isCallerOrganization =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    organization: Query<"organization", LiveSchema, TReturn, TPinned>,
  ) =>
    organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isMember(ctx), { scalar: true });

export const videoAssetQueries = {
  byFileUploadId: defineQuery(ByFileUploadIdArgs, ({ args: { fileUploadId }, ctx }) =>
    builder.videoAsset
      .where("fileUploadId", "=", fileUploadId)
      .where("orgId", "=", ctx.orgId)
      .whereExists("organization", isCallerOrganization(ctx), { scalar: true })
      .related("fileUpload")
      .one(),
  ),
};

export const videoMomentReactionQueries = {
  byFileUploadId: defineQuery(ByFileUploadIdArgs, ({ args: { fileUploadId }, ctx }) =>
    builder.videoMomentReaction
      .where("fileUploadId", "=", fileUploadId)
      .where("orgId", "=", ctx.orgId)
      .whereExists("organization", isCallerOrganization(ctx), { scalar: true })
      .related("member", (member) => member.related("user"))
      .orderBy("timeMs", "asc")
      .orderBy("id", "asc"),
  ),
};

export type VideoAssetByFileUploadIdResult = QueryResultType<
  typeof videoAssetQueries.byFileUploadId
>;
export type VideoMomentReactionsByFileUploadIdResult = QueryResultType<
  typeof videoMomentReactionQueries.byFileUploadId
>;
