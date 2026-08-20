import { Schema } from "effect";

export type SendKey = "enter" | "mod-enter";

export interface SendKeyPreferences {
  messages: SendKey;
  replies: SendKey;
}

export const AgentNounSchema = Schema.Literal("agent", "clanker", "meeseeks");

export type AgentNoun = Schema.Schema.Type<typeof AgentNounSchema>;

export interface AgentNounForms {
  lower: string;
  lowerPlural: string;
  title: string;
  titlePlural: string;
}
