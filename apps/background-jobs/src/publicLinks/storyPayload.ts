import { PublicStoryPayloadSchema } from "@reintersect/effect/types";
import { PurgeEvidenceRefSchema } from "@reintersect/story-doc";
import { Schema } from "effect";

export const StoredStoryPayloadSchema = Schema.Struct({
  ...PublicStoryPayloadSchema.fields,
  mastheadCites: Schema.Array(PurgeEvidenceRefSchema),
});

export type StoredStoryPayload = typeof StoredStoryPayloadSchema.Type;

export type StoredStoryBlock = StoredStoryPayload["blocks"][number];
