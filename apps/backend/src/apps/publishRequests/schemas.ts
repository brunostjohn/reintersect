import {
  ReintersectAppJsonObjectSchema,
  ReintersectAppJsonSchemaSchema,
} from "@reintersect/api/apps";
import { Schema } from "effect";
import { AppConsentAccessSchema, AppConsentAppSchema } from "#apps/install/schemas";

const RequestIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

export const AppPublishRequestStatusSchema = Schema.Literal(
  "pending",
  "approved",
  "declined",
  "superseded",
);

export const AppPublishRequestPayload = Schema.Struct({ requestId: RequestIdSchema });

export const ApproveAppPublishRequestPayload = Schema.Struct({
  requestId: RequestIdSchema,
  config: Schema.optional(ReintersectAppJsonObjectSchema),
});

const PersonSchema = Schema.Struct({ memberId: Schema.String, name: Schema.String });

export const AppPublishRequestViewSchema = Schema.Struct({
  requestId: Schema.String,
  status: AppPublishRequestStatusSchema,
  createdAt: Schema.Date,
  app: AppConsentAppSchema,
  version: Schema.Struct({ id: Schema.String, number: Schema.Int, playgroundUrl: Schema.String }),
  published: Schema.NullOr(Schema.Struct({ id: Schema.String, number: Schema.Int })),
  requester: PersonSchema,
  decision: Schema.NullOr(
    Schema.Struct({
      by: PersonSchema,
      at: Schema.Date,
      publishedVersionNumber: Schema.NullOr(Schema.Int),
    }),
  ),
  access: AppConsentAccessSchema,
  added: AppConsentAccessSchema,
  removed: AppConsentAccessSchema,
  installConfig: Schema.NullOr(ReintersectAppJsonSchemaSchema),
  configuredKeys: Schema.Array(Schema.String),
  missingEnv: Schema.Array(Schema.String),
  workspaceInstall: Schema.Literal("none", "active", "awaitingReconsent", "suspended"),
  canDecide: Schema.Boolean,
});

export type AppPublishRequestView = typeof AppPublishRequestViewSchema.Type;
