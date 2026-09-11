import type { JsonObject } from "#ai/adapters/claudeCode/types";
import { Option } from "effect";
import { isJsonObject } from "#ai/adapters/claudeCode/utils";

export const SUMMARIZED_THINKING_DISPLAY = "summarized";

const adaptiveThinkingWithoutDisplay = (body: JsonObject) =>
  Option.fromNullable(body.thinking).pipe(
    Option.filter(isJsonObject),
    Option.filter((thinking) => thinking.type === "adaptive" && !("display" in thinking)),
  );

export const applyThinkingDisplay = (body: JsonObject): JsonObject =>
  Option.match(adaptiveThinkingWithoutDisplay(body), {
    onNone: () => body,
    onSome: (thinking) => ({
      ...body,
      thinking: { ...thinking, display: SUMMARIZED_THINKING_DISPLAY },
    }),
  });
