import { Schema } from "effect";
import {
  ReintersectCircleIdSchema,
  ReintersectConversationIdSchema,
  ReintersectDateSchema,
  ReintersectMemberIdSchema,
  ReintersectNonNegativeIntegerSchema,
} from "#schemas/primitives";
import { reintersectAppDeliverySchema } from "./delivery";
import { ReintersectAppEventAuthorSchema } from "./lifecycle";
import {
  ReintersectAppCommandNameSchema,
  ReintersectAppMessageActionContextSchema,
} from "./manifest";
import {
  openLiteral,
  REINTERSECT_APP_URL_MAX_LENGTH,
  ReintersectAppActionCallSchema,
  ReintersectAppBlockIdSchema,
  ReintersectAppBlockTypeSchema,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppKeySchema,
  ReintersectAppReferenceKindSchema,
  ReintersectAppRevisionSchema,
} from "./primitives";

export const REINTERSECT_APP_INTERACTIVE_TYPES = [
  "block.render",
  "block.action",
  "block.insert",
  "select.search",
  "reference.resolve",
  "reference.search",
  "messageAction.run",
  "command.run",
] as const;

export const ReintersectAppDeliveredBlockSchema = Schema.Struct({
  id: ReintersectAppBlockIdSchema,
  type: ReintersectAppBlockTypeSchema,
  props: ReintersectAppJsonObjectSchema,
  state: ReintersectAppJsonObjectSchema,
  revision: ReintersectAppRevisionSchema,
});

export const ReintersectAppTalliesSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Record({ key: Schema.String, value: ReintersectNonNegativeIntegerSchema }),
});

export const ReintersectAppBlockRenderDataSchema = Schema.Struct({
  block: ReintersectAppDeliveredBlockSchema,
  mode: openLiteral("interactive"),
});

export const ReintersectAppBlockActionDataSchema = Schema.Struct({
  block: ReintersectAppDeliveredBlockSchema,
  action: ReintersectAppActionCallSchema,
  input: Schema.optional(ReintersectAppJsonObjectSchema),
  tallies: ReintersectAppTalliesSchema,
  invocationId: Schema.String,
  interactionToken: Schema.String,
});

export const ReintersectAppBlockInsertDataSchema = Schema.Struct({
  type: ReintersectAppBlockTypeSchema,
  props: ReintersectAppJsonObjectSchema,
  target: Schema.Struct({
    conversationId: Schema.optional(ReintersectConversationIdSchema),
    circleId: Schema.optional(ReintersectCircleIdSchema),
  }),
});

export const ReintersectAppSelectSearchDataSchema = Schema.Struct({
  block: ReintersectAppDeliveredBlockSchema,
  action: ReintersectAppActionCallSchema,
  query: Schema.String,
});

export const ReintersectAppReferenceResolveItemSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  patternId: ReintersectAppKeySchema,
  params: Schema.Record({ key: Schema.String, value: Schema.String }),
  url: ReintersectAppHttpsUrlSchema,
});

export const ReintersectAppReferenceResolveDataSchema = Schema.Struct({
  items: Schema.Array(ReintersectAppReferenceResolveItemSchema).pipe(Schema.maxItems(20)),
});

export const ReintersectAppReferenceSearchDataSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  query: Schema.String,
  limit: Schema.Number.pipe(Schema.int(), Schema.between(1, 50)),
});

export const ReintersectAppInvocationSurfaceSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("circle"),
    circleId: ReintersectCircleIdSchema,
    conversationId: Schema.NullOr(ReintersectConversationIdSchema),
  }),
  Schema.Struct({
    kind: Schema.Literal("dm"),
    partnerMemberId: ReintersectMemberIdSchema,
  }),
);

const invocationFields = {
  surface: ReintersectAppInvocationSurfaceSchema,
  invocationId: Schema.String,
  interactionToken: Schema.String,
} as const;

export const ReintersectAppContextMessageSchema = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  author: ReintersectAppEventAuthorSchema,
  createdAt: ReintersectDateSchema,
});

export const ReintersectAppContextConversationSchema = Schema.Struct({
  id: ReintersectConversationIdSchema,
  title: Schema.String,
  status: Schema.NullOr(Schema.String),
  agreed: Schema.NullOr(Schema.String),
  participants: Schema.Array(ReintersectAppEventAuthorSchema),
  messages: Schema.Array(ReintersectAppContextMessageSchema),
});

export const ReintersectAppMessageActionContextDataSchema = Schema.Struct({
  level: ReintersectAppMessageActionContextSchema,
  message: ReintersectAppContextMessageSchema,
  thread: Schema.optional(Schema.Array(ReintersectAppContextMessageSchema)),
  conversation: Schema.optional(ReintersectAppContextConversationSchema),
  surrounding: Schema.optional(Schema.Array(ReintersectAppContextMessageSchema)),
});

export const ReintersectAppMessageActionRunDataSchema = Schema.Struct({
  id: ReintersectAppKeySchema,
  message: Schema.Struct({
    id: Schema.String,
    conversationId: Schema.NullOr(ReintersectConversationIdSchema),
    text: Schema.String,
    author: ReintersectAppEventAuthorSchema,
  }),
  context: ReintersectAppMessageActionContextDataSchema,
  ...invocationFields,
});

export const ReintersectAppCommandOptionValueSchema = Schema.Union(
  Schema.String,
  Schema.Number,
  Schema.Boolean,
  Schema.Struct({
    kind: Schema.Literal("member"),
    memberId: ReintersectMemberIdSchema,
    name: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("circle"),
    circleId: ReintersectCircleIdSchema,
    name: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("appObject"),
    id: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(REINTERSECT_APP_URL_MAX_LENGTH)),
    title: Schema.String.pipe(Schema.maxLength(200)),
  }),
);

export const ReintersectAppCommandRunDataSchema = Schema.Struct({
  command: ReintersectAppCommandNameSchema,
  options: Schema.Record({
    key: ReintersectAppKeySchema,
    value: ReintersectAppCommandOptionValueSchema,
  }),
  ...invocationFields,
});

export const ReintersectAppBlockRenderDeliverySchema = reintersectAppDeliverySchema(
  "block.render",
  ReintersectAppBlockRenderDataSchema,
);
export const ReintersectAppBlockActionDeliverySchema = reintersectAppDeliverySchema(
  "block.action",
  ReintersectAppBlockActionDataSchema,
);
export const ReintersectAppBlockInsertDeliverySchema = reintersectAppDeliverySchema(
  "block.insert",
  ReintersectAppBlockInsertDataSchema,
);
export const ReintersectAppSelectSearchDeliverySchema = reintersectAppDeliverySchema(
  "select.search",
  ReintersectAppSelectSearchDataSchema,
);
export const ReintersectAppReferenceResolveDeliverySchema = reintersectAppDeliverySchema(
  "reference.resolve",
  ReintersectAppReferenceResolveDataSchema,
);
export const ReintersectAppReferenceSearchDeliverySchema = reintersectAppDeliverySchema(
  "reference.search",
  ReintersectAppReferenceSearchDataSchema,
);
export const ReintersectAppMessageActionRunDeliverySchema = reintersectAppDeliverySchema(
  "messageAction.run",
  ReintersectAppMessageActionRunDataSchema,
);

export const ReintersectAppCommandRunDeliverySchema = reintersectAppDeliverySchema(
  "command.run",
  ReintersectAppCommandRunDataSchema,
);

export const ReintersectAppInteractiveDeliverySchema = Schema.Union(
  ReintersectAppBlockRenderDeliverySchema,
  ReintersectAppBlockActionDeliverySchema,
  ReintersectAppBlockInsertDeliverySchema,
  ReintersectAppSelectSearchDeliverySchema,
  ReintersectAppReferenceResolveDeliverySchema,
  ReintersectAppReferenceSearchDeliverySchema,
  ReintersectAppMessageActionRunDeliverySchema,
  ReintersectAppCommandRunDeliverySchema,
);
