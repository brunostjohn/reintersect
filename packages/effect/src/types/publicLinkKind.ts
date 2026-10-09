import { Schema } from "effect";

export const PublicLinkKindSchema = Schema.Literal("post", "decision", "agentChat", "passport");

export type PublicLinkKind = typeof PublicLinkKindSchema.Type;
