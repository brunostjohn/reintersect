import { Schema } from "effect";
import { ReintersectDocumentSchema } from "#schemas/documents";
import { ReintersectPublicAuthorSchema } from "#schemas/dtos";
import {
  ReintersectCircleIdSchema,
  ReintersectConversationIdSchema,
  ReintersectCursorSchema,
  ReintersectDateSchema,
  ReintersectMemberIdSchema,
  ReintersectNonBlankStringSchema,
  ReintersectNonNegativeIntegerSchema,
  ReintersectReplyIdSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import {
  ReintersectAppBlockIdSchema,
  ReintersectAppBlockTypeSchema,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppIdSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppKeySchema,
  ReintersectAppReferenceKindSchema,
  ReintersectAppRevisionSchema,
} from "./primitives";
import { ReintersectAppExternalIdSchema, ReintersectAppReferenceFieldsSchema } from "./rendered";

export const REINTERSECT_APP_MAX_STATE_MATCH_KEYS = 8;

export const ReintersectAppBlockPathSchema = Schema.Struct({
  blockId: ReintersectAppBlockIdSchema,
}).annotations(reintersectApiStrictAnnotations);

const blockContent = {
  type: ReintersectAppBlockTypeSchema,
  props: ReintersectAppJsonObjectSchema,
} as const;

export const ReintersectAppInsertBlockPayloadSchema = Schema.Union(
  Schema.Struct({ ...blockContent, conversationId: ReintersectConversationIdSchema }).annotations(
    reintersectApiStrictAnnotations,
  ),
  Schema.Struct({ ...blockContent, replyTo: ReintersectReplyIdSchema }).annotations(
    reintersectApiStrictAnnotations,
  ),
  Schema.Struct({ ...blockContent, circleId: ReintersectCircleIdSchema }).annotations(
    reintersectApiStrictAnnotations,
  ),
);

export const ReintersectAppUpdateBlockPayloadSchema = Schema.Struct({
  state: ReintersectAppJsonObjectSchema,
  expectedVersion: Schema.optional(ReintersectAppRevisionSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppStateMatchSchema = Schema.Record({
  key: ReintersectAppKeySchema,
  value: Schema.Union(Schema.String, Schema.JsonNumber, Schema.Boolean, Schema.Null),
}).pipe(
  Schema.filter((match) => Object.keys(match).length <= REINTERSECT_APP_MAX_STATE_MATCH_KEYS, {
    message: () => `Expected at most ${REINTERSECT_APP_MAX_STATE_MATCH_KEYS} state keys`,
  }),
);

export const ReintersectAppQueryBlocksPayloadSchema = Schema.Struct({
  type: ReintersectAppBlockTypeSchema,
  stateMatch: ReintersectAppStateMatchSchema,
  cursor: Schema.optional(ReintersectCursorSchema),
  limit: Schema.optional(Schema.Number.pipe(Schema.int(), Schema.between(1, 100))),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppUpdateBlocksWherePayloadSchema = Schema.Struct({
  type: ReintersectAppBlockTypeSchema,
  stateMatch: ReintersectAppStateMatchSchema,
  state: ReintersectAppJsonObjectSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppBlockSchema = Schema.Struct({
  id: ReintersectAppBlockIdSchema,
  appId: ReintersectAppIdSchema,
  type: ReintersectAppBlockTypeSchema,
  props: ReintersectAppJsonObjectSchema,
  state: ReintersectAppJsonObjectSchema,
  version: ReintersectAppRevisionSchema,
  final: Schema.Boolean,
  summary: Schema.String,
  circleId: Schema.NullOr(ReintersectCircleIdSchema),
  conversationId: Schema.NullOr(ReintersectConversationIdSchema),
  replyId: Schema.NullOr(ReintersectReplyIdSchema),
  createdAt: ReintersectDateSchema,
  updatedAt: ReintersectDateSchema,
});

export const ReintersectAppBlockPageSchema = Schema.Struct({
  items: Schema.Array(ReintersectAppBlockSchema),
  nextCursor: Schema.NullOr(ReintersectCursorSchema),
});

export const ReintersectAppBlocksUpdatedSchema = Schema.Struct({
  updatedCount: ReintersectNonNegativeIntegerSchema,
});

export const ReintersectAppRevalidateReferencePayloadSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  externalId: ReintersectAppExternalIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppPushReferencePayloadSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  externalId: ReintersectAppExternalIdSchema,
  fields: ReintersectAppReferenceFieldsSchema,
  version: ReintersectAppRevisionSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppReferencePushResultSchema = Schema.Struct({
  applied: Schema.Boolean,
  version: ReintersectAppRevisionSchema,
});

export const ReintersectAppSendNotificationPayloadSchema = Schema.Struct({
  memberId: ReintersectMemberIdSchema,
  text: ReintersectNonBlankStringSchema.pipe(Schema.maxLength(280)),
  link: Schema.optional(ReintersectAppHttpsUrlSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppCreateReplyPayloadSchema = Schema.Union(
  Schema.Struct({
    conversationId: ReintersectConversationIdSchema,
    content: ReintersectDocumentSchema,
  }).annotations(reintersectApiStrictAnnotations),
  Schema.Struct({
    replyTo: ReintersectReplyIdSchema,
    content: ReintersectDocumentSchema,
  }).annotations(reintersectApiStrictAnnotations),
  Schema.Struct({
    circleId: ReintersectCircleIdSchema,
    content: ReintersectDocumentSchema,
  }).annotations(reintersectApiStrictAnnotations),
);

export const ReintersectAppReplySchema = Schema.Struct({
  id: ReintersectReplyIdSchema,
  circleId: ReintersectCircleIdSchema,
  conversationId: Schema.NullOr(ReintersectConversationIdSchema),
  parentReplyId: Schema.NullOr(ReintersectReplyIdSchema),
  content: ReintersectDocumentSchema,
  author: ReintersectPublicAuthorSchema,
  createdAt: ReintersectDateSchema,
  updatedAt: ReintersectDateSchema,
});
