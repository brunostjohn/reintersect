import { Duration, Schema } from "effect";
import { ReintersectJsonValueSchema } from "#schemas/documents";
import {
  ReintersectDateSchema,
  ReintersectMemberIdSchema,
  ReintersectWorkspaceIdSchema,
} from "#schemas/primitives";
import {
  openLiteral,
  ReintersectAppIdSchema,
  ReintersectAppInstallIdSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppSlugSchema,
  ReintersectAppVersionNumberSchema,
} from "./primitives";

export const REINTERSECT_APP_WEBHOOK_ID_HEADER = "webhook-id";
export const REINTERSECT_APP_WEBHOOK_TIMESTAMP_HEADER = "webhook-timestamp";
export const REINTERSECT_APP_WEBHOOK_SIGNATURE_HEADER = "webhook-signature";
export const REINTERSECT_APP_DELIVERY_CLASS_HEADER = "reintersect-delivery";
export const REINTERSECT_APP_INSTALL_HEADER = "reintersect-install";
export const REINTERSECT_APP_SIGNATURE_VERSION = "v1";
export const REINTERSECT_APP_DEFERRED_STATUS = 202;
export const REINTERSECT_APP_TIMESTAMP_TOLERANCE = Duration.minutes(5);
export const REINTERSECT_APP_INTERACTIVE_DEADLINE = Duration.seconds(5);
export const REINTERSECT_APP_INTERACTION_TOKEN_TTL = Duration.minutes(15);

export const ReintersectAppDeliveryClassSchema = openLiteral("interactive", "lifecycle");

export const ReintersectAppDeliveryMetadataSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  timestamp: ReintersectDateSchema,
  app: Schema.Struct({
    id: ReintersectAppIdSchema,
    slug: ReintersectAppSlugSchema,
    version: ReintersectAppVersionNumberSchema,
  }),
  install: Schema.Struct({
    id: ReintersectAppInstallIdSchema,
    workspaceId: ReintersectWorkspaceIdSchema,
    kind: openLiteral("workspace", "dev"),
    config: Schema.optional(ReintersectAppJsonObjectSchema),
  }),
  installToken: Schema.Struct({
    token: Schema.String,
    expiresAt: ReintersectDateSchema,
  }),
  actor: Schema.optional(
    Schema.Struct({
      memberId: ReintersectMemberIdSchema,
      name: Schema.String,
    }),
  ),
  locale: Schema.String,
  timeZone: Schema.String,
});

export const reintersectAppDeliverySchema = <
  const Type extends string,
  Data extends Schema.Schema.Any,
>(
  type: Type,
  data: Data,
) =>
  Schema.Struct({
    ...ReintersectAppDeliveryMetadataSchema.fields,
    type: Schema.Literal(type),
    data,
  });

export const ReintersectAppDeliveryEnvelopeSchema = Schema.Struct({
  ...ReintersectAppDeliveryMetadataSchema.fields,
  type: Schema.String,
  data: ReintersectJsonValueSchema,
});
