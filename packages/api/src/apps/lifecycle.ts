import { Schema } from "effect";
import {
  ReintersectCircleIdSchema,
  ReintersectConversationIdSchema,
  ReintersectDateSchema,
  ReintersectHttpUrlSchema,
  ReintersectMemberIdSchema,
  ReintersectReplyIdSchema,
} from "#schemas/primitives";
import { reintersectAppDeliverySchema } from "./delivery";
import {
  ReintersectAppEventTextSchema as eventText,
  ReintersectAppEventTitleSchema as eventTitle,
} from "./eventLimits";
import {
  openLiteral,
  ReintersectAppBlockIdSchema,
  ReintersectAppBlockTypeSchema,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppOpenEventTypeSchema,
  ReintersectAppOpenScopeSchema,
  ReintersectAppReferenceKindSchema,
  ReintersectAppRevisionSchema,
  ReintersectAppVersionNumberSchema,
} from "./primitives";
import { ReintersectAppExternalIdSchema } from "./rendered";
import {
  ReintersectAppConversationAgreedDataSchema,
  ReintersectAppConversationUpdatedDataSchema,
  ReintersectAppMessageFiledDataSchema,
} from "./structureEvents";

export const REINTERSECT_APP_ACCESS_CATEGORIES = [
  "scopes",
  "egress_hosts",
  "domains",
  "events",
  "mcp",
  "actions",
  "message_actions",
] as const;

export const ReintersectAppOpenAccessCategorySchema = openLiteral(
  ...REINTERSECT_APP_ACCESS_CATEGORIES,
);

const location = {
  circleId: Schema.NullOr(ReintersectCircleIdSchema),
  conversationId: Schema.NullOr(ReintersectConversationIdSchema),
  replyId: Schema.NullOr(ReintersectReplyIdSchema),
} as const;

const circle = {
  circleId: ReintersectCircleIdSchema,
  circleName: eventTitle,
} as const;

export const ReintersectAppEventAuthorSchema = Schema.Struct({
  id: ReintersectMemberIdSchema,
  kind: openLiteral("member", "app", "imported", "agent", "external"),
  memberId: Schema.NullOr(ReintersectMemberIdSchema),
  displayName: eventTitle,
});

export const ReintersectAppInstalledDataSchema = Schema.Struct({
  scopes: Schema.Array(ReintersectAppOpenScopeSchema),
  config: ReintersectAppJsonObjectSchema,
  version: ReintersectAppVersionNumberSchema,
});

export const ReintersectAppUninstalledDataSchema = Schema.Struct({
  reason: openLiteral("uninstalled", "revoked"),
});

export const ReintersectAppReconsentRequiredDataSchema = Schema.Struct({
  currentVersion: ReintersectAppVersionNumberSchema,
  pendingVersion: ReintersectAppVersionNumberSchema,
  addedScopes: Schema.Array(ReintersectAppOpenScopeSchema),
  addedHosts: Schema.Array(Schema.String),
  addedEvents: Schema.Array(ReintersectAppOpenEventTypeSchema),
  widened: Schema.Array(ReintersectAppOpenAccessCategorySchema),
});

export const ReintersectAppBlockCreatedDataSchema = Schema.Struct({
  block: Schema.Struct({
    id: ReintersectAppBlockIdSchema,
    type: ReintersectAppBlockTypeSchema,
    props: ReintersectAppJsonObjectSchema,
    state: ReintersectAppJsonObjectSchema,
    version: ReintersectAppRevisionSchema,
    ...location,
  }),
  origin: openLiteral("insert", "clone", "agent"),
});

export const ReintersectAppBlockRemovedDataSchema = Schema.Struct({
  block: Schema.Struct({
    id: ReintersectAppBlockIdSchema,
    type: ReintersectAppBlockTypeSchema,
    version: ReintersectAppRevisionSchema,
  }),
});

export const ReintersectAppReferenceOccurrenceDataSchema = Schema.Struct({
  reference: Schema.Struct({
    kind: ReintersectAppReferenceKindSchema,
    externalId: ReintersectAppExternalIdSchema,
    url: ReintersectAppHttpsUrlSchema,
    version: ReintersectAppRevisionSchema,
    ...location,
  }),
});

export const ReintersectAppDecisionDataSchema = Schema.Struct({
  decision: Schema.Struct({
    id: Schema.String,
    conversationId: ReintersectConversationIdSchema,
    ...circle,
    title: eventTitle,
    summary: eventText,
    url: ReintersectHttpUrlSchema,
    version: ReintersectAppRevisionSchema,
    publishedAt: ReintersectDateSchema,
  }),
});

export const ReintersectAppCallRecapReadyDataSchema = Schema.Struct({
  call: Schema.Struct({
    id: Schema.String,
    conversationId: ReintersectConversationIdSchema,
    ...circle,
    title: eventTitle,
    recap: eventText,
    url: ReintersectHttpUrlSchema,
    version: ReintersectAppRevisionSchema,
    startedAt: Schema.NullOr(ReintersectDateSchema),
    endedAt: Schema.NullOr(ReintersectDateSchema),
  }),
});

const authoredText = {
  ...circle,
  text: eventText,
  author: ReintersectAppEventAuthorSchema,
  url: ReintersectHttpUrlSchema,
  version: ReintersectAppRevisionSchema,
  createdAt: ReintersectDateSchema,
} as const;

export const ReintersectAppPostCreatedDataSchema = Schema.Struct({
  post: Schema.Struct({
    id: ReintersectConversationIdSchema,
    title: eventTitle,
    ...authoredText,
  }),
});

export const ReintersectAppReplyCreatedDataSchema = Schema.Struct({
  reply: Schema.Struct({
    id: ReintersectReplyIdSchema,
    conversationId: Schema.NullOr(ReintersectConversationIdSchema),
    conversationTitle: Schema.NullOr(eventTitle),
    parentReplyId: Schema.NullOr(ReintersectReplyIdSchema),
    ...authoredText,
  }),
});

export const ReintersectAppMentionedDataSchema = Schema.Struct({
  message: Schema.Struct({
    id: Schema.String,
    conversationId: Schema.NullOr(ReintersectConversationIdSchema),
    replyId: Schema.NullOr(ReintersectReplyIdSchema),
    ...authoredText,
  }),
});

export const ReintersectAppLifecycleDeliverySchema = Schema.Union(
  reintersectAppDeliverySchema("app.installed", ReintersectAppInstalledDataSchema),
  reintersectAppDeliverySchema("app.uninstalled", ReintersectAppUninstalledDataSchema),
  reintersectAppDeliverySchema("app.reconsentRequired", ReintersectAppReconsentRequiredDataSchema),
  reintersectAppDeliverySchema("block.created", ReintersectAppBlockCreatedDataSchema),
  reintersectAppDeliverySchema("block.removed", ReintersectAppBlockRemovedDataSchema),
  reintersectAppDeliverySchema("reference.created", ReintersectAppReferenceOccurrenceDataSchema),
  reintersectAppDeliverySchema("reference.removed", ReintersectAppReferenceOccurrenceDataSchema),
  reintersectAppDeliverySchema("decision.published", ReintersectAppDecisionDataSchema),
  reintersectAppDeliverySchema("decision.updated", ReintersectAppDecisionDataSchema),
  reintersectAppDeliverySchema("call.recapReady", ReintersectAppCallRecapReadyDataSchema),
  reintersectAppDeliverySchema("post.created", ReintersectAppPostCreatedDataSchema),
  reintersectAppDeliverySchema("reply.created", ReintersectAppReplyCreatedDataSchema),
  reintersectAppDeliverySchema("app.mentioned", ReintersectAppMentionedDataSchema),
  reintersectAppDeliverySchema("message.filed", ReintersectAppMessageFiledDataSchema),
  reintersectAppDeliverySchema("conversation.updated", ReintersectAppConversationUpdatedDataSchema),
  reintersectAppDeliverySchema("conversation.agreed", ReintersectAppConversationAgreedDataSchema),
);
