export type SendKey = "enter" | "mod-enter";

export interface SendKeyPreferences {
  messages: SendKey;
  replies: SendKey;
}

export type AgentNoun = "agent" | "clanker";

export interface AgentNounForms {
  lower: string;
  lowerPlural: string;
  title: string;
  titlePlural: string;
}
