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
  readonly indefinite: string;
}

export const SIDEBAR_SECTION_KEYS = ["favourites", "circles", "agents", "people"] as const;

export type SidebarSectionKey = (typeof SIDEBAR_SECTION_KEYS)[number];

export const SidebarSectionsSchema = Schema.partial(
  Schema.Struct({
    favourites: Schema.Boolean,
    circles: Schema.Boolean,
    agents: Schema.Boolean,
    people: Schema.Boolean,
  }),
);

export type SidebarSectionsState = typeof SidebarSectionsSchema.Type;

export const ConversationPanelPreferencesSchema = Schema.Struct({
  openConversationIds: Schema.Array(Schema.String),
  size: Schema.Number,
  activeTabs: Schema.Record({ key: Schema.String, value: Schema.String }),
});

export type ConversationPanelPreferences = typeof ConversationPanelPreferencesSchema.Type;
