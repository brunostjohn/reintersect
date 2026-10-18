import { Duration, Schema } from "effect";
import { ReintersectNonBlankStringSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppEgressHostSchema } from "./egress";
import {
  REINTERSECT_APP_EVENT_TYPES,
  REINTERSECT_APP_SCOPES,
  ReintersectAppActionNameSchema,
  ReintersectAppAssetIdSchema,
  ReintersectAppBlockTypeSchema,
  ReintersectAppDescriptionSchema,
  ReintersectAppDomainSchema,
  ReintersectAppEnvKeySchema,
  ReintersectAppEventTypeSchema,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppIconNameSchema,
  ReintersectAppJsonSchemaSchema,
  ReintersectAppKeySchema,
  ReintersectAppReferenceKindSchema,
  ReintersectAppScopeSchema,
  ReintersectAppSlugSchema,
  ReintersectAppTitleSchema,
} from "./primitives";

export const REINTERSECT_APP_BLOCK_STALE_AFTER_MIN = Duration.minutes(1);
export const REINTERSECT_APP_BLOCK_STALE_AFTER_MAX = Duration.days(30);

export const ReintersectAppBlockStaleAfterSchema = Schema.Number.pipe(
  Schema.int(),
  Schema.between(
    Duration.toSeconds(REINTERSECT_APP_BLOCK_STALE_AFTER_MIN),
    Duration.toSeconds(REINTERSECT_APP_BLOCK_STALE_AFTER_MAX),
  ),
);

export const ReintersectAppActionHintsSchema = Schema.Struct({
  readOnly: Schema.Boolean,
  destructive: Schema.Boolean,
  idempotent: Schema.Boolean,
});

export const ReintersectAppManifestActionSchema = Schema.Struct({
  name: ReintersectAppActionNameSchema,
  description: Schema.optional(ReintersectAppDescriptionSchema),
  args: Schema.optional(ReintersectAppJsonSchemaSchema),
  input: Schema.optional(ReintersectAppJsonSchemaSchema),
  hints: ReintersectAppActionHintsSchema,
  scopes: Schema.Array(ReintersectAppScopeSchema),
  agent: Schema.Boolean,
});

export const ReintersectAppManifestInputSchema = Schema.Struct({
  kind: Schema.Literal("choice"),
  values: Schema.Array(ReintersectAppKeySchema).pipe(Schema.minItems(1), Schema.maxItems(20)),
  multiple: Schema.optional(Schema.Boolean),
  anonymous: Schema.optional(Schema.Boolean),
});

export const ReintersectAppManifestBlockSchema = Schema.Struct({
  type: ReintersectAppBlockTypeSchema,
  title: ReintersectAppTitleSchema,
  description: Schema.optional(ReintersectAppDescriptionSchema),
  icon: Schema.optional(ReintersectAppIconNameSchema),
  insertable: Schema.Boolean,
  reopenable: Schema.Boolean,
  staleAfter: Schema.optional(ReintersectAppBlockStaleAfterSchema),
  props: ReintersectAppJsonSchemaSchema,
  state: ReintersectAppJsonSchemaSchema,
  inputs: Schema.Record({ key: ReintersectAppKeySchema, value: ReintersectAppManifestInputSchema }),
  sections: Schema.Array(ReintersectAppKeySchema).pipe(Schema.maxItems(32)),
  actions: Schema.Array(ReintersectAppManifestActionSchema).pipe(Schema.maxItems(64)),
});

export const ReintersectAppManifestPatternSchema = Schema.Struct({
  id: ReintersectAppKeySchema,
  pattern: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(8192)),
});

export const ReintersectAppManifestReferenceSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  title: ReintersectAppTitleSchema,
  patterns: Schema.Array(ReintersectAppManifestPatternSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(50),
  ),
  searchable: Schema.Boolean,
  hasBlock: Schema.Boolean,
});

export const REINTERSECT_APP_MESSAGE_ACTION_CONTEXTS = [
  "message",
  "thread",
  "conversation",
] as const;

export const ReintersectAppMessageActionContextSchema = Schema.Literal(
  ...REINTERSECT_APP_MESSAGE_ACTION_CONTEXTS,
);

export const ReintersectAppManifestMessageActionSchema = Schema.Struct({
  id: ReintersectAppKeySchema,
  label: ReintersectAppTitleSchema,
  icon: Schema.optional(ReintersectAppIconNameSchema),
  context: Schema.optional(ReintersectAppMessageActionContextSchema),
});

export const REINTERSECT_APP_COMMAND_OPTION_TYPES = [
  "string",
  "integer",
  "number",
  "boolean",
  "choice",
  "member",
  "circle",
  "appObject",
] as const;

export const REINTERSECT_APP_MAX_COMMANDS = 25;
export const REINTERSECT_APP_MAX_COMMAND_OPTIONS = 25;
export const REINTERSECT_APP_MAX_COMMAND_CHOICES = 25;

const commandText = ReintersectNonBlankStringSchema.pipe(Schema.maxLength(100));

export const ReintersectAppCommandNameSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z][a-z0-9-]{0,31}$/),
);

export const ReintersectAppCommandOptionTypeSchema = Schema.Literal(
  ...REINTERSECT_APP_COMMAND_OPTION_TYPES,
);

export const ReintersectAppCommandChoiceSchema = Schema.Struct({
  value: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(100)),
  label: commandText,
});

export const ReintersectAppManifestCommandOptionSchema = Schema.Struct({
  name: ReintersectAppKeySchema,
  description: commandText,
  type: ReintersectAppCommandOptionTypeSchema,
  required: Schema.Boolean,
  choices: Schema.optional(
    Schema.Array(ReintersectAppCommandChoiceSchema).pipe(
      Schema.minItems(1),
      Schema.maxItems(REINTERSECT_APP_MAX_COMMAND_CHOICES),
    ),
  ),
  objectKind: Schema.optional(ReintersectAppReferenceKindSchema),
});

export const ReintersectAppManifestCommandSchema = Schema.Struct({
  name: ReintersectAppCommandNameSchema,
  description: commandText,
  options: Schema.Array(ReintersectAppManifestCommandOptionSchema).pipe(
    Schema.maxItems(REINTERSECT_APP_MAX_COMMAND_OPTIONS),
  ),
});

export const ReintersectAppManifestEnvSchema = Schema.Struct({
  key: ReintersectAppEnvKeySchema,
  secret: Schema.Boolean,
  required: Schema.Boolean,
});

export const ReintersectAppManifestMcpSchema = Schema.Struct({
  url: ReintersectAppHttpsUrlSchema,
  auth: Schema.Literal("oauth", "reintersect", "none"),
});

export const ReintersectAppManifestSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  name: ReintersectAppTitleSchema,
  slug: ReintersectAppSlugSchema,
  description: Schema.optional(ReintersectAppDescriptionSchema),
  icon: Schema.optional(ReintersectAppAssetIdSchema),
  hosting: Schema.Literal("self", "reintersect"),
  endpoint: Schema.optional(Schema.Struct({ url: ReintersectAppHttpsUrlSchema })),
  scopes: Schema.Array(ReintersectAppScopeSchema).pipe(
    Schema.maxItems(REINTERSECT_APP_SCOPES.length),
  ),
  egressHosts: Schema.Array(ReintersectAppEgressHostSchema).pipe(Schema.maxItems(50)),
  domains: Schema.Array(ReintersectAppDomainSchema).pipe(Schema.maxItems(20)),
  env: Schema.Array(ReintersectAppManifestEnvSchema).pipe(Schema.maxItems(128)),
  installConfig: Schema.optional(ReintersectAppJsonSchemaSchema),
  blocks: Schema.Array(ReintersectAppManifestBlockSchema).pipe(Schema.maxItems(50)),
  references: Schema.Array(ReintersectAppManifestReferenceSchema).pipe(Schema.maxItems(50)),
  messageActions: Schema.Array(ReintersectAppManifestMessageActionSchema).pipe(Schema.maxItems(10)),
  commands: Schema.optional(
    Schema.Array(ReintersectAppManifestCommandSchema).pipe(
      Schema.maxItems(REINTERSECT_APP_MAX_COMMANDS),
    ),
  ),
  events: Schema.Array(ReintersectAppEventTypeSchema).pipe(
    Schema.maxItems(REINTERSECT_APP_EVENT_TYPES.length),
  ),
  mcp: Schema.optional(ReintersectAppManifestMcpSchema),
}).annotations(reintersectApiStrictAnnotations);
