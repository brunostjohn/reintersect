import { Tool } from "@effect/ai";
import { ToolAnnotations } from "@effect/ai/McpSchema";
import { Context, Option, Schema } from "effect";

const VIRTUAL_TOOL_ANNOTATIONS = new ToolAnnotations({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
});

export const toolTitle = (tool: Tool.Any) =>
  Context.getOption(tool.annotations, Tool.Title).pipe(Option.getOrUndefined);

export const toolAnnotations = (tool: Tool.Any) =>
  new ToolAnnotations({
    title: toolTitle(tool),
    readOnlyHint: Context.get(tool.annotations, Tool.Readonly),
    destructiveHint: Context.get(tool.annotations, Tool.Destructive),
    idempotentHint: Context.get(tool.annotations, Tool.Idempotent),
    openWorldHint: Context.get(tool.annotations, Tool.OpenWorld),
  });

export const advertisedAnnotations = (annotations: unknown) =>
  Schema.decodeUnknownOption(ToolAnnotations)(annotations).pipe(
    Option.getOrElse(() => VIRTUAL_TOOL_ANNOTATIONS),
  );
