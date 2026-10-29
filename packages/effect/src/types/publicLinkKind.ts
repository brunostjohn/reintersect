import { Schema } from "effect";

export const PublicLinkKindSchema = Schema.Literal(
  "post",
  "decision",
  "agentChat",
  "passport",
  "chatMessage",
  "chatConversation",
  "story",
);

export type PublicLinkKind = typeof PublicLinkKindSchema.Type;

export const PublicLinkShapeSchema = Schema.Literal("whole", "outcome");

export type PublicLinkShape = typeof PublicLinkShapeSchema.Type;
