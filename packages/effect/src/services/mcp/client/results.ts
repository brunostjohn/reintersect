import type { CallToolResult, ContentBlock } from "@modelcontextprotocol/client";
import type { McpToolCompletedOutput, McpToolOutput } from "./schemas";
import { Array, Match, Option, pipe, Record, String } from "effect";
import { untrustedContent, untrustedStructuredContent } from "#utils/untrustedContent";

const META_MAX_CHARS = 8000;

const OMITTED_SCHEMA_KEYWORDS: ReadonlyArray<string> = ["$schema", "$id", "$comment"];

const EMPTY_INPUT_SCHEMA = { type: "object", properties: {} } as const;

const blockText = (block: ContentBlock) =>
  Match.value(block).pipe(
    Match.when({ type: "text" }, ({ text }) => text),
    Match.when({ type: "resource_link" }, ({ name, uri }) => `${name}: ${uri}`),
    Match.when({ type: "resource" }, ({ resource }) =>
      "text" in resource ? resource.text : `[Binary resource ${resource.uri} omitted]`,
    ),
    Match.when({ type: "image" }, () => "[Image omitted]"),
    Match.when({ type: "audio" }, () => "[Audio omitted]"),
    Match.orElse(() => ""),
  );

const withinChars =
  (limit: number) =>
  <A>(value: A) =>
    Option.liftPredicate(value, (candidate) => JSON.stringify(candidate).length <= limit);

export const completedOutputOf = (result: CallToolResult): McpToolCompletedOutput => {
  const blocks = pipe(
    result.content,
    Array.map(blockText),
    Array.filter((text) => text.length > 0),
  );
  const fullText = Array.isNonEmptyReadonlyArray(blocks)
    ? Array.join(blocks, "\n\n")
    : JSON.stringify(result.structuredContent ?? null);

  return {
    status: "completed",
    isError: result.isError === true,
    text: fullText,
    truncated: false,
    structuredContent: result.structuredContent,
    meta: pipe(
      Option.fromNullable(result._meta),
      Option.flatMap(withinChars(META_MAX_CHARS)),
      Option.map((meta) => ({ ...meta })),
      Option.getOrUndefined,
    ),
  };
};

const scopeNote = (requiredScope: string) =>
  String.isNonEmpty(requiredScope) ? ` (${JSON.stringify(requiredScope)})` : "";

export const modelOutputOf = (output: McpToolOutput, source: string) =>
  Match.value(output).pipe(
    Match.when({ status: "completed" }, ({ isError, text, structuredContent }) => ({
      type: isError ? ("error-text" as const) : ("text" as const),
      value: Array.join(
        [
          untrustedContent({ source, text }),
          ...Option.toArray(
            Option.flatMap(Option.fromNullable(structuredContent), (structured) =>
              untrustedStructuredContent({ source, text, structured }),
            ),
          ),
        ],
        "\n",
      ),
    })),
    Match.when({ status: "connection-required" }, () => ({
      type: "error-text" as const,
      value:
        "The member has not connected this integration yet, so the tool did not run. Ask them to connect it, then try again.",
    })),
    Match.when({ status: "scope-required" }, ({ requiredScope }) => ({
      type: "error-text" as const,
      value: `The member's connection needs more access${scopeNote(requiredScope)} before this tool can run. Ask them to grant it, then try again.`,
    })),
    Match.when({ status: "input-required" }, () => ({
      type: "error-text" as const,
      value:
        "The integration asked the member for more input, so the tool did not finish. Ask the member to answer it, then try again.",
    })),
    Match.when({ status: "failed" }, ({ reason }) => ({
      type: "error-text" as const,
      value: `The integration could not run this tool (${reason}). You may retry once or continue without it.`,
    })),
    Match.exhaustive,
  );

export const modelInputSchema = (
  schema: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> =>
  schema.type === "object"
    ? Record.filter(schema, (_, keyword) => !Array.contains(OMITTED_SCHEMA_KEYWORDS, keyword))
    : EMPTY_INPUT_SCHEMA;
