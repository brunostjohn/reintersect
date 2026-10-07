import type { TextUIPart } from "ai";
import { Schema } from "effect";

export const MAIN_AGENT_MESSAGE_AUTHOR = "mainAgent";

const MainAgentMessagePart = Schema.Struct({
  type: Schema.Literal("text"),
  text: Schema.String,
  providerMetadata: Schema.Struct({
    reintersect: Schema.Struct({ author: Schema.Literal(MAIN_AGENT_MESSAGE_AUTHOR) }),
  }),
});

export const mainAgentMessagePart = (text: string): TextUIPart => ({
  type: "text",
  text,
  state: "done",
  providerMetadata: { reintersect: { author: MAIN_AGENT_MESSAGE_AUTHOR } },
});

export const isMainAgentMessagePart = Schema.is(MainAgentMessagePart);
