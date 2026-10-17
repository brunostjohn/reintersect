import type { ConversationType } from "@reintersect/database/browser";
import { Schema } from "effect";

export type SendKey = "enter" | "mod-enter";

export type AgentAvailability = "ready" | "connect" | "reconnect";

export type AgentAvailabilityByKind = Readonly<Record<ConversationType, AgentAvailability>>;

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

export const SIDEBAR_SECTION_KEYS = [
  "favourites",
  "circles",
  "external",
  "agents",
  "people",
] as const;

export type SidebarSectionKey = (typeof SIDEBAR_SECTION_KEYS)[number];

export const SidebarSectionKeySchema = Schema.Literal(...SIDEBAR_SECTION_KEYS);

export const SidebarSectionsSchema = Schema.partial(
  Schema.Struct({
    favourites: Schema.Boolean,
    circles: Schema.Boolean,
    external: Schema.Boolean,
    agents: Schema.Boolean,
    people: Schema.Boolean,
  }),
);

export type SidebarSectionsState = typeof SidebarSectionsSchema.Type;

export const SidebarSectionOrderSchema = Schema.Array(Schema.String);

export type SidebarSectionEdge = "before" | "after";

export type SidebarMoveDirection = "up" | "down";

export const ConversationPanelPreferencesSchema = Schema.Struct({
  openConversationIds: Schema.Array(Schema.String),
  size: Schema.Number,
  activeTabs: Schema.Record({ key: Schema.String, value: Schema.String }),
  appTabConversationIds: Schema.optional(Schema.Array(Schema.String)),
});

export type ConversationPanelPreferences = typeof ConversationPanelPreferencesSchema.Type;
