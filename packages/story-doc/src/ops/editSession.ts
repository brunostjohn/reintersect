import { StoryGateSchema } from "@reintersect/effect/schema";
import { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Schema } from "effect";
import { StoryBlockRegionSchema } from "./schema.ts";

export const StoryEditAttributionSchema = Schema.Literal("exact", "viewWindow");

export const StoryHumanEditSessionSchema = Schema.Struct({
  storyId: Schema.NonEmptyString,
  blockId: Schema.NonEmptyString,
  memberIds: Schema.NonEmptyArray(Schema.NonEmptyString),
  attribution: StoryEditAttributionSchema,
  sigHash: Schema.NonEmptyString,
  gate: Schema.NullOr(StoryGateSchema),
  region: Schema.NullOr(StoryBlockRegionSchema),
  startedAt: Schema.NonNegativeInt,
  endedAt: Schema.NonNegativeInt,
  before: Schema.NullOr(StoryNodeJsonSchema),
  after: Schema.NullOr(StoryNodeJsonSchema),
  createdFromScratch: Schema.Boolean,
}).pipe(
  Schema.filter((session) => session.endedAt >= session.startedAt, {
    message: () => "An edit session ends at or after it starts",
  }),
);

export type StoryEditAttribution = typeof StoryEditAttributionSchema.Type;

export type StoryHumanEditSession = typeof StoryHumanEditSessionSchema.Type;
