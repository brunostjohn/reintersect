import { Schema } from "effect";

export const ShareViewerSchema = Schema.Struct({
  userId: Schema.String,
  workspaceId: Schema.NullOr(Schema.String),
});

export const ShareViewerCallSchema = Schema.Union(
  Schema.Struct({ member: Schema.Literal(false) }),
  Schema.Struct({
    member: Schema.Literal(true),
    url: Schema.String,
    circle: Schema.Struct({ name: Schema.String, emoji: Schema.String }),
    workspace: Schema.NullOr(Schema.Struct({ name: Schema.String })),
  }),
);

export type ShareViewerCall = typeof ShareViewerCallSchema.Type;
