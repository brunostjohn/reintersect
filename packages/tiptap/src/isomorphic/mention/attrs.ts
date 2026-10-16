import type { JSONContent } from "@tiptap/core";
import type { MentionId } from "./schema.ts";
import { Schema } from "effect";
import {
  MentionIdSchema,
  mentionAttrFields,
  REINTERSECT_MENTION_ID,
  REINTERSECT_MENTION_TEXT,
} from "./schema.ts";

export * from "./schema.ts";

interface PersonMentionNodeOptions {
  itemType: "person";
  id: MentionId;
  text: string;
}

interface CircleMentionNodeOptions {
  itemType: "circle";
  id: MentionId;
  text: string;
  emoji: string | null;
}

interface PostMentionNodeOptions {
  itemType: "post";
  id: MentionId;
  text: string;
  emoji: string | null;
  contextLabel: string | null;
}

interface AgentConversationMentionNodeOptions {
  itemType: "agentConversation";
  id: MentionId;
  text: string;
  contextLabel: string | null;
}

interface ReintersectMentionNodeOptions {
  itemType: "reintersect";
  id: MentionId;
  text: string;
}

interface AppMentionNodeOptions {
  itemType: "app";
  id: MentionId;
  text: string;
}

type MentionNodeOptions =
  | PersonMentionNodeOptions
  | CircleMentionNodeOptions
  | PostMentionNodeOptions
  | AgentConversationMentionNodeOptions
  | ReintersectMentionNodeOptions
  | AppMentionNodeOptions;

const MentionNodeAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("person", "circle", "post", "agentConversation", "reintersect", "app"),
  ...mentionAttrFields,
});

const encodeMentionAttrs = Schema.encodeSync(MentionNodeAttrsSchema);

export const makeMentionNode = (options: MentionNodeOptions): JSONContent => ({
  type: "mention",
  attrs: encodeMentionAttrs({
    itemType: options.itemType,
    id: options.id,
    text: options.text,
    emoji: options.itemType === "circle" || options.itemType === "post" ? options.emoji : null,
    contextLabel:
      options.itemType === "post" || options.itemType === "agentConversation"
        ? options.contextLabel
        : null,
  }),
});

export const personMentionNode = (id: string, text: string): JSONContent =>
  makeMentionNode({ itemType: "person", id: MentionIdSchema.make(id), text });

export const appMentionNode = (installId: string, name: string): JSONContent =>
  makeMentionNode({ itemType: "app", id: MentionIdSchema.make(installId), text: name });

export const reintersectMentionNode = () =>
  makeMentionNode({
    itemType: "reintersect",
    id: MentionIdSchema.make(REINTERSECT_MENTION_ID),
    text: REINTERSECT_MENTION_TEXT,
  });
