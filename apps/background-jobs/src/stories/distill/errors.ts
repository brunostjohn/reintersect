import { Schema } from "effect";

export class StoryDistillConflictError extends Schema.TaggedError<StoryDistillConflictError>()(
  "StoryDistillConflictError",
  { storyId: Schema.String, gateKey: Schema.String },
) {}
