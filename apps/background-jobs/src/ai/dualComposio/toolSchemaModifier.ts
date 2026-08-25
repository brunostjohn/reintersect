import type { JSONSchemaProperty, Tool, TransformToolSchemaModifier } from "@composio/core";
import { Option } from "effect";
import { MULTI_EXECUTE_SLUG, SEARCH_SLUG } from "#ai/dualComposio/routing";

const AUTH_PROPERTY = {
  type: "string",
  enum: ["user", "workspace"],
  description:
    'Which credential runs this tool. Required whenever the toolkit has BOTH a personal and a workspace connection (auth_type "both" in search results or CheckConnections): "user" runs with your personal connection, "workspace" runs with the workspace-wide connection. Omit it when only one connection exists.',
} satisfies JSONSchemaProperty;

const MULTI_EXECUTE_NOTE =
  ' Some toolkits are connected twice: once personally and once for the whole workspace. When a toolkit reports auth_type "both", every tools[] item for it MUST include auth: "user" or auth: "workspace"; the call fails with instructions otherwise.';

const SEARCH_NOTE =
  ' Each toolkit_connection_statuses entry may carry auth_type: "user" (personal connection), "workspace" (workspace-wide connection — pass auth: "workspace" when executing), or "both" (you must choose an auth per executed tool).';

const withNote = (description: string | undefined, note: string) => `${description ?? ""}${note}`;

const withAuthItemProperty = (schema: Tool): Tool =>
  Option.all({
    inputParameters: Option.fromNullable(schema.inputParameters),
    tools: Option.fromNullable(schema.inputParameters?.properties?.tools),
    items: Option.fromNullable(schema.inputParameters?.properties?.tools?.items).pipe(
      Option.filter((value): value is JSONSchemaProperty => !Array.isArray(value)),
    ),
  }).pipe(
    Option.match({
      onNone: () => schema,
      onSome: ({ inputParameters, tools, items }) => ({
        ...schema,
        description: withNote(schema.description, MULTI_EXECUTE_NOTE),
        inputParameters: {
          ...inputParameters,
          properties: {
            ...inputParameters.properties,
            tools: {
              ...tools,
              items: { ...items, properties: { ...items.properties, auth: AUTH_PROPERTY } },
            },
          },
        },
      }),
    }),
  );

const withSearchNote = (schema: Tool): Tool => ({
  ...schema,
  description: withNote(schema.description, SEARCH_NOTE),
});

export const dualSessionModifySchema: TransformToolSchemaModifier = ({ toolSlug, schema }) => {
  if (toolSlug === MULTI_EXECUTE_SLUG) return withAuthItemProperty(schema);

  if (toolSlug === SEARCH_SLUG) return withSearchNote(schema);

  return schema;
};
