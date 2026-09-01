import { Schema } from "effect";

export const PostHogTextPart = Schema.Struct({
  type: Schema.Literal("text"),
  text: Schema.String,
});

export const PostHogImagePart = Schema.Struct({
  type: Schema.Literal("image"),
  image: Schema.String,
});

export const PostHogFunctionPart = Schema.Struct({
  type: Schema.Literal("function"),
  id: Schema.optional(Schema.String),
  function: Schema.Struct({
    name: Schema.String,
    arguments: Schema.Unknown,
  }),
});

export const PostHogContentPart = Schema.Union(
  PostHogTextPart,
  PostHogImagePart,
  PostHogFunctionPart,
);

export const PostHogMessage = Schema.Struct({
  role: Schema.Literal("system", "user", "assistant", "tool"),
  content: Schema.Union(Schema.String, Schema.Array(PostHogContentPart)),
  name: Schema.optional(Schema.String),
  tool_call_id: Schema.optional(Schema.String),
});

export type PostHogContentPart = typeof PostHogContentPart.Type;
export type PostHogMessage = typeof PostHogMessage.Type;
export type PostHogRole = PostHogMessage["role"];

export const UNSERIALIZABLE_PLACEHOLDER = "[unserializable]";

export const safeJson = (value: unknown): string => {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : json;
  } catch {
    return UNSERIALIZABLE_PLACEHOLDER;
  }
};

export const textPart = (text: string): PostHogContentPart => ({ type: "text", text });

export const imagePart = (image: string): PostHogContentPart => ({ type: "image", image });

interface FunctionPartOptions {
  readonly id: string;
  readonly name: string;
  readonly arguments: unknown;
}

export const functionPart = (options: FunctionPartOptions): PostHogContentPart => ({
  type: "function",
  id: options.id,
  function: { name: options.name, arguments: options.arguments },
});

interface FilePlaceholderOptions {
  readonly mediaType?: string | undefined;
  readonly fileName?: string | undefined;
}

export const filePlaceholderPart = (options: FilePlaceholderOptions): PostHogContentPart =>
  textPart(`[file ${[options.mediaType, options.fileName].filter(Boolean).join(" ")} redacted]`);

export const systemMessage = (content: string): PostHogMessage => ({ role: "system", content });

export const userText = (text: string): PostHogMessage => ({ role: "user", content: text });

export const userMessage = (parts: ReadonlyArray<PostHogContentPart>): PostHogMessage => ({
  role: "user",
  content: parts,
});

export const assistantMessage = (parts: ReadonlyArray<PostHogContentPart>): PostHogMessage => ({
  role: "assistant",
  content: parts,
});

interface ToolResultMessageOptions {
  readonly toolCallId: string;
  readonly name: string;
  readonly result: unknown;
  readonly isError?: boolean | undefined;
}

export const toolResultMessage = (options: ToolResultMessageOptions): PostHogMessage => ({
  role: "tool",
  tool_call_id: options.toolCallId,
  name: options.name,
  content:
    typeof options.result === "string"
      ? options.result
      : safeJson(options.isError ? { error: options.result } : options.result),
});
