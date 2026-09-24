import { Schema } from "effect";

export const PostNotificationPreferenceSchema = Schema.Literal("default", "following", "muted");
export type PostNotificationPreference = typeof PostNotificationPreferenceSchema.Type;

export const PostNotificationPreferenceActionSchema = Schema.Literal("following", "muted");
export type PostNotificationPreferenceAction = typeof PostNotificationPreferenceActionSchema.Type;

export type PostResourceDismissalGroup = "linked" | "related";
