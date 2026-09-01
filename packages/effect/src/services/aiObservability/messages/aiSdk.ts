import type {
  AssistantModelMessage,
  ModelMessage,
  SystemModelMessage,
  ToolModelMessage,
  ToolResultOutput,
  UserModelMessage,
} from "@ai-sdk/provider-utils";
import type { ContentPart, ToolSet } from "ai";
import { Array, Match, Option, Predicate } from "effect";
import {
  assistantMessage,
  filePlaceholderPart,
  functionPart,
  imagePart,
  type PostHogContentPart,
  type PostHogMessage,
  safeJson,
  systemMessage,
  textPart,
  toolResultMessage,
  userMessage,
  userText,
} from "#services/aiObservability/messages/postHog";

export type AiSdkInstructions = string | SystemModelMessage | ReadonlyArray<SystemModelMessage>;

const HTTP_URL = /^https?:\/\//u;

const urlString = (value: unknown) => {
  if (typeof value === "string") return value;
  return value instanceof URL ? value.toString() : undefined;
};

const httpUrl = (value: unknown) => {
  const url = urlString(value);
  return url !== undefined && HTTP_URL.test(url) ? Option.some(url) : Option.none();
};

const imageToPart = (image: unknown, mediaType: string | undefined): PostHogContentPart =>
  Option.match(httpUrl(image), {
    onNone: () => filePlaceholderPart({ mediaType: mediaType ?? "image" }),
    onSome: imagePart,
  });

const contentItemToText = (item: { readonly type: string }) => {
  if (Predicate.hasProperty(item, "text") && typeof item.text === "string") return item.text;
  const mediaType =
    Predicate.hasProperty(item, "mediaType") && typeof item.mediaType === "string"
      ? item.mediaType
      : undefined;
  return `[${item.type} ${mediaType ?? ""} redacted]`;
};

export const toolResultOutputToText = (output: ToolResultOutput): string =>
  Match.value(output).pipe(
    Match.when({ type: "text" }, (result) => result.value),
    Match.when({ type: "error-text" }, (result) => result.value),
    Match.when({ type: "json" }, (result) => safeJson(result.value)),
    Match.when({ type: "error-json" }, (result) => safeJson({ error: result.value })),
    Match.when({ type: "execution-denied" }, (result) =>
      result.reason === undefined ? "[execution denied]" : `[execution denied: ${result.reason}]`,
    ),
    Match.when({ type: "content" }, (result) => result.value.map(contentItemToText).join("\n")),
    Match.orElse((result) => safeJson(result)),
  );

const isErrorOutput = (output: ToolResultOutput) =>
  output.type === "error-text" || output.type === "error-json";

export const instructionsToPostHog = (
  instructions: AiSdkInstructions | undefined,
): ReadonlyArray<PostHogMessage> =>
  Match.value(instructions).pipe(
    Match.when(Match.undefined, (): ReadonlyArray<PostHogMessage> => []),
    Match.when(Match.string, (text): ReadonlyArray<PostHogMessage> => [systemMessage(text)]),
    Match.orElse((messages) =>
      Array.ensure(messages).map((message) => systemMessage(message.content)),
    ),
  );

const userToPostHog = (message: UserModelMessage): ReadonlyArray<PostHogMessage> =>
  typeof message.content === "string"
    ? [userText(message.content)]
    : [
        userMessage(
          message.content.map((part) =>
            Match.value(part).pipe(
              Match.when({ type: "text" }, (text) => textPart(text.text)),
              Match.when({ type: "image" }, (image) => imageToPart(image.image, image.mediaType)),
              Match.orElse((file) =>
                filePlaceholderPart({ mediaType: file.mediaType, fileName: file.filename }),
              ),
            ),
          ),
        ),
      ];

const assistantToPostHog = (message: AssistantModelMessage): ReadonlyArray<PostHogMessage> => {
  if (typeof message.content === "string") return [assistantMessage([textPart(message.content)])];

  const parts = Array.filterMap(message.content, (part) =>
    Match.value(part).pipe(
      Match.when({ type: "text" }, (text) => Option.some(textPart(text.text))),
      Match.when({ type: "tool-call" }, (call) =>
        Option.some(
          functionPart({ id: call.toolCallId, name: call.toolName, arguments: call.input }),
        ),
      ),
      Match.when({ type: "file" }, (file) =>
        Option.some(filePlaceholderPart({ mediaType: file.mediaType, fileName: file.filename })),
      ),
      Match.orElse(() => Option.none()),
    ),
  );
  const results = Array.filterMap(message.content, (part) =>
    part.type === "tool-result"
      ? Option.some(
          toolResultMessage({
            toolCallId: part.toolCallId,
            name: part.toolName,
            result: toolResultOutputToText(part.output),
            isError: isErrorOutput(part.output),
          }),
        )
      : Option.none(),
  );

  return [assistantMessage(parts), ...results];
};

const toolToPostHog = (message: ToolModelMessage): ReadonlyArray<PostHogMessage> =>
  Array.filterMap(message.content, (part) =>
    part.type === "tool-result"
      ? Option.some(
          toolResultMessage({
            toolCallId: part.toolCallId,
            name: part.toolName,
            result: toolResultOutputToText(part.output),
            isError: isErrorOutput(part.output),
          }),
        )
      : Option.none(),
  );

export const modelMessageToPostHog = (message: ModelMessage): ReadonlyArray<PostHogMessage> =>
  Match.value(message).pipe(
    Match.when(
      { role: "system" },
      (system): ReadonlyArray<PostHogMessage> => [systemMessage(system.content)],
    ),
    Match.when({ role: "user" }, userToPostHog),
    Match.when({ role: "assistant" }, assistantToPostHog),
    Match.when({ role: "tool" }, toolToPostHog),
    Match.exhaustive,
  );

interface ModelMessagesToPostHogOptions {
  readonly instructions?: AiSdkInstructions | undefined;
  readonly messages: ReadonlyArray<ModelMessage>;
}

export const modelMessagesToPostHog = ({
  instructions,
  messages,
}: ModelMessagesToPostHogOptions): ReadonlyArray<PostHogMessage> => [
  ...instructionsToPostHog(instructions),
  ...Array.flatMap(messages, modelMessageToPostHog),
];

export const contentPartsToPostHogChoices = (
  content: ReadonlyArray<ContentPart<ToolSet>>,
): ReadonlyArray<PostHogMessage> => {
  const parts = Array.filterMap(content, (part) =>
    Match.value(part).pipe(
      Match.when({ type: "text" }, (text) => Option.some(textPart(text.text))),
      Match.when({ type: "tool-call" }, (call) =>
        Option.some(
          functionPart({ id: call.toolCallId, name: call.toolName, arguments: call.input }),
        ),
      ),
      Match.when({ type: "file" }, (file) =>
        Option.some(filePlaceholderPart({ mediaType: file.file.mediaType })),
      ),
      Match.orElse(() => Option.none()),
    ),
  );
  const results = Array.filterMap(content, (part) =>
    Match.value(part).pipe(
      Match.when({ type: "tool-result" }, (result) =>
        Option.some(
          toolResultMessage({
            toolCallId: result.toolCallId,
            name: result.toolName,
            result: result.output,
          }),
        ),
      ),
      Match.when({ type: "tool-error" }, (failure) =>
        Option.some(
          toolResultMessage({
            toolCallId: failure.toolCallId,
            name: failure.toolName,
            result: failure.error,
            isError: true,
          }),
        ),
      ),
      Match.orElse(() => Option.none()),
    ),
  );

  return [assistantMessage(parts), ...results];
};

export const contentPartsReasoningText = (content: ReadonlyArray<ContentPart<ToolSet>>) => {
  const text = Array.filterMap(content, (part) =>
    part.type === "reasoning" ? Option.some(part.text) : Option.none(),
  ).join("\n");

  return text.length === 0 ? undefined : text;
};
