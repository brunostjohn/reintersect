import type {
  AssistantContent,
  LanguageModelUsage,
  ModelMessage,
  ToolContent,
  ToolResultPart,
  UserContent,
} from "ai";
import type { AgentMessageUsage, AgentUIMessage } from "#exports/ai/index";
import { Array, Option, pipe } from "effect";

export const CHARS_PER_TOKEN = 4;
export const NATIVE_IMAGE_PART_TOKENS = 1600;
export const NATIVE_FILE_PART_TOKENS = 4000;

type MessagePart =
  | Exclude<UserContent, string>[number]
  | Exclude<AssistantContent, string>[number]
  | ToolContent[number];

type ToolResultOutput = ToolResultPart["output"];

type ToolResultContent = Extract<ToolResultOutput, { type: "content" }>["value"][number];

interface PartEstimate {
  readonly serializable: unknown;
  readonly nativeTokens: number;
}

const nativeMediaTokens = (mediaType: string | undefined) =>
  mediaType?.startsWith("image") === true ? NATIVE_IMAGE_PART_TOKENS : NATIVE_FILE_PART_TOKENS;

const totalNativeTokens = (estimates: readonly PartEstimate[]) =>
  estimates.reduce((total, { nativeTokens }) => total + nativeTokens, 0);

const toolResultContentEstimate = (entry: ToolResultContent): PartEstimate =>
  entry.type === "file"
    ? {
        serializable: { type: entry.type, mediaType: entry.mediaType },
        nativeTokens: nativeMediaTokens(entry.mediaType),
      }
    : { serializable: entry, nativeTokens: 0 };

const toolResultOutputEstimate = (output: ToolResultOutput): PartEstimate => {
  if (output.type !== "content") return { serializable: output, nativeTokens: 0 };

  const entries = output.value.map(toolResultContentEstimate);

  return {
    serializable: { ...output, value: entries.map(({ serializable }) => serializable) },
    nativeTokens: totalNativeTokens(entries),
  };
};

const partEstimate = (part: MessagePart): PartEstimate => {
  if (part.type === "image") {
    return {
      serializable: { type: part.type, mediaType: part.mediaType },
      nativeTokens: NATIVE_IMAGE_PART_TOKENS,
    };
  }
  if (part.type === "file") {
    return {
      serializable: { type: part.type, mediaType: part.mediaType, filename: part.filename },
      nativeTokens: nativeMediaTokens(part.mediaType),
    };
  }
  if (part.type === "tool-result") {
    const output = toolResultOutputEstimate(part.output);

    return {
      serializable: { ...part, output: output.serializable },
      nativeTokens: output.nativeTokens,
    };
  }

  return { serializable: part, nativeTokens: 0 };
};

const messageEstimate = (message: ModelMessage): PartEstimate => {
  if (typeof message.content === "string") return { serializable: message, nativeTokens: 0 };

  const parts: readonly MessagePart[] = message.content;
  const estimates = parts.map(partEstimate);

  return {
    serializable: { ...message, content: estimates.map(({ serializable }) => serializable) },
    nativeTokens: totalNativeTokens(estimates),
  };
};

const usageTokens = (usage: AgentMessageUsage | LanguageModelUsage | undefined) =>
  pipe(
    Option.fromNullable(usage),
    Option.flatMap((found) =>
      Option.orElse(Option.fromNullable(found.totalTokens), () =>
        found.inputTokens === undefined && found.outputTokens === undefined
          ? Option.none()
          : Option.some((found.inputTokens ?? 0) + (found.outputTokens ?? 0)),
      ),
    ),
  );

export const estimateSerializedTokens = (messages: readonly ModelMessage[]) => {
  const estimates = messages.map(messageEstimate);
  const serialized = JSON.stringify(estimates.map(({ serializable }) => serializable));

  return Math.ceil(serialized.length / CHARS_PER_TOKEN) + totalNativeTokens(estimates);
};

const lastPersistedUsageTokens = (uiMessages: readonly AgentUIMessage[]) =>
  pipe(
    uiMessages,
    Array.findLast((message) => message.role === "assistant"),
    Option.flatMapNullable((message) => message.metadata?.usage),
    Option.flatMap(usageTokens),
  );

export interface ContextTokensOptions {
  readonly messages: readonly ModelMessage[];
  readonly uiMessages: readonly AgentUIMessage[];
  readonly lastStepUsage?: LanguageModelUsage;
}

export const estimateContextTokens = ({
  messages,
  uiMessages,
  lastStepUsage,
}: ContextTokensOptions) =>
  pipe(
    usageTokens(lastStepUsage),
    Option.getOrElse(() =>
      Math.max(
        Option.getOrElse(lastPersistedUsageTokens(uiMessages), () => 0),
        estimateSerializedTokens(messages),
      ),
    ),
  );
