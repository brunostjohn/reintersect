import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleIntegrationBlockMirror } from "#helpers/index";

export const integrationBlockMirrorQueries = {
  byId: defineQuery(Schema.Struct({ mirrorId: Schema.String }), ({ args: { mirrorId }, ctx }) =>
    accessibleIntegrationBlockMirror(ctx)(builder.integrationBlockMirror)
      .where("id", "=", mirrorId)
      .one(),
  ),
};

export type IntegrationBlockMirrorResult = QueryResultType<
  typeof integrationBlockMirrorQueries.byId
>;
