import type { Response } from "@effect/ai";
import { Prompt } from "@effect/ai";
import { Array, Match, Option } from "effect";
import {
  assistantMessage,
  filePlaceholderPart,
  functionPart,
  imagePart,
  type PostHogContentPart,
  type PostHogMessage,
  systemMessage,
  textPart,
  toolResultMessage,
  userMessage,
} from "#services/aiObservability/messages/postHog";

const HTTP_URL = /^https?:\/\//u;

const urlString = (data: string | Uint8Array | URL) => {
  if (typeof data === "string") return data;
  return data instanceof URL ? data.toString() : undefined;
};

const httpImageUrl = (data: string | Uint8Array | URL, mediaType: string) => {
  const url = urlString(data);
  return url !== undefined && HTTP_URL.test(url) && mediaType.startsWith("image/")
    ? Option.some(url)
    : Option.none();
};

const promptFilePart = (part: Prompt.FilePart): PostHogContentPart =>
  Option.match(httpImageUrl(part.data, part.mediaType), {
    onNone: () => filePlaceholderPart({ mediaType: part.mediaType, fileName: part.fileName }),
    onSome: imagePart,
  });

const userPartToPostHog = (part: Prompt.UserMessagePart): PostHogContentPart =>
  part.type === "text" ? textPart(part.text) : promptFilePart(part);

interface ToolResultLike {
  readonly id: string;
  readonly name: string;
  readonly result: unknown;
  readonly isFailure: boolean;
}

const toolResultToMessage = (part: ToolResultLike) =>
  toolResultMessage({
    toolCallId: part.id,
    name: part.name,
    result: part.result,
    isError: part.isFailure,
  });

const assistantToPostHog = (message: Prompt.AssistantMessage): ReadonlyArray<PostHogMessage> => {
  const parts = Array.filterMap(message.content, (part) =>
    Match.value(part).pipe(
      Match.when({ type: "text" }, (text) => Option.some(textPart(text.text))),
      Match.when({ type: "tool-call" }, (call) =>
        Option.some(functionPart({ id: call.id, name: call.name, arguments: call.params })),
      ),
      Match.when({ type: "file" }, (file) => Option.some(promptFilePart(file))),
      Match.orElse(() => Option.none()),
    ),
  );
  const results = Array.filterMap(message.content, (part) =>
    part.type === "tool-result" ? Option.some(toolResultToMessage(part)) : Option.none(),
  );

  return [assistantMessage(parts), ...results];
};

export const promptMessageToPostHog = (message: Prompt.Message): ReadonlyArray<PostHogMessage> =>
  Match.value(message).pipe(
    Match.when(
      { role: "system" },
      (system): ReadonlyArray<PostHogMessage> => [systemMessage(system.content)],
    ),
    Match.when(
      { role: "user" },
      (user): ReadonlyArray<PostHogMessage> => [userMessage(user.content.map(userPartToPostHog))],
    ),
    Match.when({ role: "assistant" }, assistantToPostHog),
    Match.when(
      { role: "tool" },
      (tool): ReadonlyArray<PostHogMessage> => tool.content.map(toolResultToMessage),
    ),
    Match.exhaustive,
  );

export const promptToPostHogMessages = (input: Prompt.RawInput): ReadonlyArray<PostHogMessage> =>
  Array.flatMap(Prompt.make(input).content, promptMessageToPostHog);

export const responsePartsToPostHogChoices = (
  parts: ReadonlyArray<Response.AnyPart>,
): ReadonlyArray<PostHogMessage> => {
  const content = Array.filterMap(parts, (part) =>
    Match.value(part).pipe(
      Match.when({ type: "text" }, (text) => Option.some(textPart(text.text))),
      Match.when({ type: "tool-call" }, (call) =>
        Option.some(functionPart({ id: call.id, name: call.name, arguments: call.params })),
      ),
      Match.when({ type: "file" }, (file) =>
        Option.some(filePlaceholderPart({ mediaType: file.mediaType })),
      ),
      Match.orElse(() => Option.none()),
    ),
  );
  const results = Array.filterMap(parts, (part) =>
    part.type === "tool-result" ? Option.some(toolResultToMessage(part)) : Option.none(),
  );

  return [assistantMessage(content), ...results];
};

export const responseReasoningText = (parts: ReadonlyArray<Response.AnyPart>) => {
  const text = Array.filterMap(parts, (part) =>
    part.type === "reasoning" ? Option.some(part.text) : Option.none(),
  ).join("\n");

  return text.length === 0 ? undefined : text;
};

export const responseFinish = (parts: ReadonlyArray<Response.AnyPart>) =>
  Array.findFirst(parts, (part): part is Response.FinishPart => part.type === "finish");
