import { CallToolResult } from "@effect/ai/McpSchema";
import { Option, Schema } from "effect";
import { StructuredContentSchema } from "#mcp/schema/index";

const structuredContent = (value: unknown) =>
  Schema.decodeUnknownOption(StructuredContentSchema)(value).pipe(Option.getOrUndefined);

export const errorResult = (error: unknown) =>
  new CallToolResult({
    isError: true,
    structuredContent: structuredContent(error),
    content: [{ type: "text", text: JSON.stringify(error) }],
  });

export const successResult = (encodedResult: unknown) =>
  new CallToolResult({
    isError: false,
    structuredContent: structuredContent(encodedResult),
    content: [{ type: "text", text: JSON.stringify(encodedResult) }],
  });
