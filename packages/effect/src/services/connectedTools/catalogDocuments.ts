import type { McpClientConnector } from "#services/mcp/client/types";
import type { ConnectorToolsIndexDocument } from "#types/index";
import type { CatalogTool } from "./catalogComposio";
import { createHash } from "node:crypto";
import { Array, Option, pipe, Record, Schema } from "effect";
import { isWebSearchToolkit } from "#schema/integrations";
import { toolPolicyOf } from "#services/mcp/client/policy";
import { modelInputSchema } from "#services/mcp/client/results";
import { mcpToolKey } from "#services/mcp/client/toolKey";

const READ_ONLY_TAG = "readOnlyHint";

const DESTRUCTIVE_TAG = "destructiveHint";

const DOCUMENT_DESCRIPTION_MAX_CHARS = 600;

const ARGUMENT_DESCRIPTION_MAX_CHARS = 160;

const ARGUMENT_TEXT_MAX_CHARS = 600;

const DOCUMENT_ID_MAX_LENGTH = 200;

const DOCUMENT_ID_DIGEST_LENGTH = 12;

const UNSAFE_ID_CHARACTERS = /[^a-zA-Z0-9_-]/g;

const WEB_SEARCH_TOOLKIT_NAME = "Web search";

const ELLIPSIS = "…";

const JsonObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const DescribedProperty = Schema.Struct({ description: Schema.Trim.pipe(Schema.nonEmptyString()) });

const flatten = (text: string) => text.replaceAll(/\s+/g, " ").trim();

const cutAt = (text: string, maxChars: number) => {
  const cut = text.slice(0, maxChars - 1);
  const sentenceEnd = cut.lastIndexOf(". ");
  const wordEnd = cut.lastIndexOf(" ");

  if (sentenceEnd >= maxChars / 2) return cut.slice(0, sentenceEnd + 1);

  return `${cut.slice(0, wordEnd > 0 ? wordEnd : cut.length).trimEnd()}${ELLIPSIS}`;
};

export const compactDescription = (text: string, maxChars: number) => {
  const flat = flatten(text);

  return flat.length <= maxChars ? flat : cutAt(flat, maxChars);
};

export const firstSentence = (text: string, maxChars: number) => {
  const flat = flatten(text);
  const end = flat.search(/[.!?](\s|$)/);
  const sentence = end < 0 ? flat : flat.slice(0, end + 1);

  return compactDescription(sentence, maxChars);
};

export const connectorToolDocumentId = (parts: ReadonlyArray<string>) => {
  const raw = Array.join(parts, "-");
  const safe = raw.replace(UNSAFE_ID_CHARACTERS, "_");

  if (safe === raw && safe.length <= DOCUMENT_ID_MAX_LENGTH) return safe;

  const digest = createHash("sha256").update(raw).digest("hex").slice(0, DOCUMENT_ID_DIGEST_LENGTH);

  return `${safe.slice(0, DOCUMENT_ID_MAX_LENGTH - DOCUMENT_ID_DIGEST_LENGTH - 1)}_${digest}`;
};

export const composioDocumentId = (slug: string) => connectorToolDocumentId(["composio", slug]);

export interface McpDocumentIdOptions {
  readonly connectorId: string;
  readonly slug: string;
}

export const mcpDocumentId = ({ connectorId, slug }: McpDocumentIdOptions) =>
  connectorToolDocumentId(["mcp", connectorId, slug]);

export const argumentNamesOf = (schema: Readonly<Record<string, unknown>>) =>
  pipe(
    Schema.decodeUnknownOption(Schema.Struct({ properties: JsonObject }))(schema),
    Option.map(({ properties }) => Record.keys(properties)),
    Option.getOrElse(() => Array.empty<string>()),
  );

export const argumentTextOf = (schema: Readonly<Record<string, unknown>>) =>
  pipe(
    Schema.decodeUnknownOption(Schema.Struct({ properties: JsonObject }))(schema),
    Option.map(({ properties }) =>
      Array.map(Record.toEntries(properties), ([name, property]) =>
        Option.match(Schema.decodeUnknownOption(DescribedProperty)(property), {
          onNone: () => name,
          onSome: ({ description }) =>
            `${name}: ${compactDescription(description, ARGUMENT_DESCRIPTION_MAX_CHARS)}`,
        }),
      ),
    ),
    Option.map((parts) => compactDescription(Array.join(parts, "; "), ARGUMENT_TEXT_MAX_CHARS)),
    Option.getOrElse(() => ""),
  );

export const parseInputSchema = (inputSchemaJson: string) =>
  pipe(
    Schema.decodeUnknownOption(Schema.parseJson(JsonObject))(inputSchemaJson),
    Option.getOrElse((): Readonly<Record<string, unknown>> => ({})),
  );

export const composioToolDocument = (tool: CatalogTool): ConnectorToolsIndexDocument => {
  const toolkit = tool.toolkit.slug.toLowerCase();
  const readOnly = Array.contains(tool.tags, READ_ONLY_TAG);

  return {
    id: composioDocumentId(tool.slug),
    slug: tool.slug,
    source: "composio",
    toolkit,
    toolkitName: isWebSearchToolkit({ slug: toolkit, name: tool.toolkit.name })
      ? WEB_SEARCH_TOOLKIT_NAME
      : tool.toolkit.name,
    name: tool.name,
    description: compactDescription(tool.description, DOCUMENT_DESCRIPTION_MAX_CHARS),
    argumentNames: argumentNamesOf(tool.input_parameters),
    argumentText: argumentTextOf(tool.input_parameters),
    tags: tool.tags,
    readOnly,
    destructive: !readOnly && Array.contains(tool.tags, DESTRUCTIVE_TAG),
    deprecated: tool.is_deprecated,
    version: tool.version,
    noAuth: tool.no_auth,
    organizationId: null,
    connectorId: null,
    requiresApproval: false,
    inputSchemaJson: JSON.stringify(tool.input_parameters),
  };
};

type McpDocumentConnector = Pick<
  McpClientConnector,
  "id" | "organizationId" | "slug" | "name" | "allowlist" | "tools"
>;

const annotationTags = (annotations: Readonly<Record<string, boolean | undefined>>) =>
  Array.filterMap(Record.toEntries(annotations), ([hint, value]) =>
    value === true ? Option.some(hint) : Option.none(),
  );

export const mcpToolDocuments = (connector: McpDocumentConnector) =>
  pipe(
    connector.tools,
    Array.map((tool): ConnectorToolsIndexDocument => {
      const policy = toolPolicyOf(connector, tool);
      const slug = mcpToolKey({ connectorSlug: connector.slug, toolName: tool.name });
      const inputSchema = modelInputSchema(tool.inputSchema);

      return {
        id: mcpDocumentId({ connectorId: connector.id, slug }),
        slug,
        source: "mcp",
        toolkit: connector.slug,
        toolkitName: connector.name,
        name: tool.title ?? tool.name,
        description: compactDescription(
          tool.description ?? tool.title ?? tool.name,
          DOCUMENT_DESCRIPTION_MAX_CHARS,
        ),
        argumentNames: argumentNamesOf(inputSchema),
        argumentText: argumentTextOf(inputSchema),
        tags: annotationTags(tool.annotations),
        readOnly: policy.readOnly,
        destructive: policy.destructive,
        deprecated: false,
        version: "",
        noAuth: false,
        organizationId: connector.organizationId,
        connectorId: connector.id,
        requiresApproval: policy.requiresApproval,
        inputSchemaJson: JSON.stringify(inputSchema),
      };
    }),
    Array.dedupeWith((left, right) => left.slug === right.slug),
  );
