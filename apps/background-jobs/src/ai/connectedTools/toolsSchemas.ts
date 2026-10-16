import type { JSONSchema7 } from "@ai-sdk/provider";
import { TypeValidationError } from "@ai-sdk/provider";
import { SCHEMAS_MAX_SLUGS, SEARCH_MAX_QUERIES } from "@reintersect/effect/services";
import { jsonSchema } from "ai";
import { Either, JSONSchema, Schema } from "effect";
import { EXECUTE_MAX_ITEMS } from "./executeConstants";

const Extras = { key: Schema.String, value: Schema.Unknown };

const JsonObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const AdvertisedSearchQuery = Schema.Struct({
  use_case: Schema.String.annotations({
    description:
      'One task in plain words, for example "list my open Linear issues" or "search the web for this week\'s Bun release notes".',
  }),
  known_fields: Schema.optional(Schema.String).annotations({
    description:
      'Details you already know, as comma-separated key: value pairs, for example "channel: #launch, date: 2026-10-15".',
  }),
});

const AdvertisedSearchInput = Schema.Struct({
  queries: Schema.Array(AdvertisedSearchQuery)
    .pipe(Schema.minItems(1), Schema.maxItems(SEARCH_MAX_QUERIES))
    .annotations({ description: "One to five separate tasks to find tools for." }),
  toolkits: Schema.optional(
    Schema.Array(
      Schema.String.annotations({
        description: 'One app slug, lowercase, such as "linear", "slack" or "web_search".',
      }),
    ),
  ).annotations({ description: "Optional app slugs to search within. Omit to search every app." }),
});

export const SearchConnectorToolsInput = Schema.Struct(
  {
    queries: Schema.Array(
      Schema.Struct(
        {
          use_case: Schema.String,
          known_fields: Schema.optionalWith(Schema.String, { nullable: true }),
        },
        Extras,
      ),
    ),
    toolkits: Schema.optionalWith(Schema.Array(Schema.String), { nullable: true }),
  },
  Extras,
);

export type SearchConnectorToolsInput = typeof SearchConnectorToolsInput.Type;

const AdvertisedSchemasInput = Schema.Struct({
  tool_slugs: Schema.Array(
    Schema.String.annotations({ description: "One exact tool slug from SearchConnectorTools." }),
  )
    .pipe(Schema.minItems(1), Schema.maxItems(SCHEMAS_MAX_SLUGS))
    .annotations({ description: "The tool slugs to get input schemas for." }),
});

export const GetConnectorToolSchemasInput = Schema.Struct(
  { tool_slugs: Schema.Array(Schema.String) },
  Extras,
);

export type GetConnectorToolSchemasInput = typeof GetConnectorToolSchemasInput.Type;

const AdvertisedExecuteItem = Schema.Struct({
  tool_slug: Schema.String.annotations({
    description: "The exact tool slug from SearchConnectorTools.",
  }),
  arguments: JsonObject.annotations({
    description: "Arguments that match the tool's input schema. Pass {} when it takes none.",
  }),
  auth: Schema.optional(Schema.Literal("user", "workspace")).annotations({
    description:
      'Which connection runs this tool: "user" for the member\'s personal one, "workspace" for the workspace-wide one. Required only when the app reports auth_type "both".',
  }),
});

const AdvertisedExecuteInput = Schema.Struct({
  tools: Schema.Array(AdvertisedExecuteItem)
    .pipe(Schema.minItems(1), Schema.maxItems(EXECUTE_MAX_ITEMS))
    .annotations({ description: "The tools to run, in parallel." }),
  thought: Schema.optional(Schema.String).annotations({
    description: "Optional one-line reason for this call.",
  }),
});

export const ExecuteConnectorToolsInput = Schema.Struct(
  {
    tools: Schema.Array(
      Schema.Struct(
        {
          tool_slug: Schema.String,
          arguments: Schema.optionalWith(JsonObject, { nullable: true, default: () => ({}) }),
          auth: Schema.optional(Schema.Unknown),
        },
        Extras,
      ),
    ),
    thought: Schema.optional(Schema.Unknown),
  },
  Extras,
);

export type ExecuteConnectorToolsInput = typeof ExecuteConnectorToolsInput.Type;

const LegacyMcpToolInput = JsonObject;

interface LenientInputSchemaOptions<A, I> {
  readonly advertised: Schema.Schema.AnyNoContext;
  readonly accepted: Schema.Schema<A, I>;
}

const lenientInputSchema = <A, I>({ advertised, accepted }: LenientInputSchemaOptions<A, I>) =>
  jsonSchema<A>(JSONSchema.make(advertised) as JSONSchema7, {
    validate: (value) =>
      Either.match(Schema.decodeUnknownEither(accepted)(value), {
        onLeft: (cause) => ({
          success: false as const,
          error: new TypeValidationError({ value, cause }),
        }),
        onRight: (decoded) => ({ success: true as const, value: decoded }),
      }),
  });

export const searchInputSchema = lenientInputSchema({
  advertised: AdvertisedSearchInput,
  accepted: SearchConnectorToolsInput,
});

export const schemasInputSchema = lenientInputSchema({
  advertised: AdvertisedSchemasInput,
  accepted: GetConnectorToolSchemasInput,
});

export const executeInputSchema = lenientInputSchema({
  advertised: AdvertisedExecuteInput,
  accepted: ExecuteConnectorToolsInput,
});

export const legacyMcpInputSchema = lenientInputSchema({
  advertised: Schema.Struct({}, Extras),
  accepted: LegacyMcpToolInput,
});
