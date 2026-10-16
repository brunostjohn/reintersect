import { Schema } from "effect";
import { ReintersectJsonValueSchema } from "#schemas/documents";
import { ReintersectNonBlankStringSchema } from "#schemas/primitives";

export const REINTERSECT_APP_URL_MAX_LENGTH = 2048;

export const REINTERSECT_APP_SCOPES = [
  "replies:write",
  "conversations:read",
  "decisions:read",
  "decisions:write",
  "calls:read",
  "notifications:write",
  "memories:write",
  "search:write",
  "blocks:write",
  "references:write",
] as const;

export const REINTERSECT_APP_EVENT_TYPES = [
  "app.installed",
  "app.uninstalled",
  "app.reconsentRequired",
  "block.created",
  "block.removed",
  "reference.created",
  "reference.removed",
  "decision.published",
  "decision.updated",
  "call.recapReady",
  "post.created",
  "reply.created",
  "app.mentioned",
  "message.filed",
  "conversation.updated",
  "conversation.agreed",
] as const;

export const REINTERSECT_APP_TONES = ["neutral", "info", "success", "warning", "danger"] as const;

export const REINTERSECT_APP_STATUS_STATES = [
  "neutral",
  "queued",
  "running",
  "success",
  "warning",
  "failure",
  "done",
  "cancelled",
  "skipped",
  "blocked",
] as const;

export const ReintersectAppUnrecognizedLiteralSchema = Schema.String.pipe(
  Schema.brand("ReintersectAppUnrecognizedLiteral"),
);

export const openLiteral = <const Literals extends readonly [string, ...Array<string>]>(
  ...literals: Literals
) => Schema.Union(Schema.Literal(...literals), ReintersectAppUnrecognizedLiteralSchema);

const identifier = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const ReintersectAppIdSchema = identifier;
export const ReintersectAppInstallIdSchema = identifier;
export const ReintersectAppVersionIdSchema = identifier;
export const ReintersectAppBlockIdSchema = identifier;
export const ReintersectAppAssetIdSchema = identifier;
export const ReintersectAppSlugSchema = Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{3,32}$/));
export const ReintersectAppBlockTypeSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z0-9-]{1,48}$/),
);
export const ReintersectAppReferenceKindSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z0-9-]{1,48}$/),
);
export const ReintersectAppActionNameSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z0-9_.-]{1,64}$/),
);
export const ReintersectAppKeySchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_.-]{1,64}$/));
export const ReintersectAppActionRefSchema = Schema.String.pipe(Schema.pattern(/^a[0-9]{1,4}$/));
export const ReintersectAppIconNameSchema = Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{1,64}$/));
export const ReintersectAppEnvKeySchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/),
);
export const ReintersectAppVersionNumberSchema = Schema.Number.pipe(
  Schema.int(),
  Schema.positive(),
);
export const ReintersectAppRevisionSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

export const ReintersectAppTitleSchema = ReintersectNonBlankStringSchema.pipe(Schema.maxLength(80));
export const ReintersectAppDescriptionSchema = ReintersectNonBlankStringSchema.pipe(
  Schema.maxLength(500),
);
export const ReintersectAppSummarySchema = ReintersectNonBlankStringSchema.pipe(
  Schema.maxLength(280),
);

export const ReintersectAppHttpsUrlSchema = Schema.String.pipe(
  Schema.maxLength(REINTERSECT_APP_URL_MAX_LENGTH),
  Schema.pattern(/^https:\/\/[^\s/?#][^\s]*$/),
);

export const REINTERSECT_APP_DOMAIN_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

export const ReintersectAppDomainSchema = Schema.String.pipe(
  Schema.maxLength(253),
  Schema.pattern(REINTERSECT_APP_DOMAIN_PATTERN),
);
export const ReintersectAppEgressHostSchema = Schema.String.pipe(
  Schema.maxLength(255),
  Schema.filter(
    (host) => REINTERSECT_APP_DOMAIN_PATTERN.test(host.startsWith("*.") ? host.slice(2) : host),
    {
      message: () => 'Expected a lowercase domain name, optionally prefixed with "*."',
    },
  ),
);

export const ReintersectAppScopeSchema = Schema.Literal(...REINTERSECT_APP_SCOPES);
export const ReintersectAppOpenScopeSchema = openLiteral(...REINTERSECT_APP_SCOPES);
export const ReintersectAppEventTypeSchema = Schema.Literal(...REINTERSECT_APP_EVENT_TYPES);
export const ReintersectAppOpenEventTypeSchema = openLiteral(...REINTERSECT_APP_EVENT_TYPES);
export const ReintersectAppToneSchema = Schema.Literal(...REINTERSECT_APP_TONES);
export const ReintersectAppStatusStateSchema = Schema.Literal(...REINTERSECT_APP_STATUS_STATES);

export const ReintersectAppJsonObjectSchema = Schema.Record({
  key: Schema.String,
  value: ReintersectJsonValueSchema,
});

const jsonSchemaTypeName = Schema.Literal(
  "object",
  "array",
  "string",
  "number",
  "integer",
  "boolean",
  "null",
);

export const ReintersectAppJsonSchemaSchema = Schema.Struct(
  {
    type: Schema.optional(Schema.Union(jsonSchemaTypeName, Schema.Array(jsonSchemaTypeName))),
    properties: Schema.optional(
      Schema.Record({ key: Schema.String, value: ReintersectAppJsonObjectSchema }),
    ),
    required: Schema.optional(Schema.Array(Schema.String)),
  },
  Schema.Record({ key: Schema.String, value: ReintersectJsonValueSchema }),
);

export const ReintersectAppBlockTreeSchema = Schema.Struct({
  type: Schema.Literal("uiBlock"),
  attrs: Schema.Struct({
    catalog: ReintersectAppVersionNumberSchema,
    summary: ReintersectAppSummarySchema,
  }),
  content: Schema.Array(ReintersectAppJsonObjectSchema).pipe(Schema.maxItems(250)),
});

export const ReintersectAppActionCallSchema = Schema.Struct({
  name: ReintersectAppActionNameSchema,
  args: Schema.optional(ReintersectAppJsonObjectSchema),
});

export const ReintersectAppStatusSchema = Schema.Struct({
  state: ReintersectAppStatusStateSchema,
  label: ReintersectNonBlankStringSchema.pipe(Schema.maxLength(60)),
});
